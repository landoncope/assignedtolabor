-- Parental consent for minors (2026-12-18, Travis).
--
-- The rule: nobody under 13 takes part at all; someone of 13 to 17 may send a video, and
-- it stays in review, unapprovable and unpostable, until a parent or guardian signs a
-- release from an emailed link. Every upload asks a birth date.
--
-- What is kept where:
--   * A birth date is never on a row a browser can read. `uploader_ages` holds what a
--     person declared (an account is asked once; an anonymous session at every upload),
--     `video_consents` holds, per video, the birth date declared at that upload and, for
--     a minor, the parent's details and decision. Both have RLS on and no policies, and
--     are written only by the security-definer functions below and the service role.
--   * The video row carries what a lead and the uploader need to see: `minor`, the
--     consent state, and once signed the parent's name and the date.
--   * For someone under 13 no birth date is kept: only that the session is blocked
--     until a time.
--
-- This migration is safe while production still runs the upload flow that asks no birth
-- date: an upload with no age on file goes in as before. 20261218100500_require_age.sql
-- closes that once the new flow is deployed.
-- scripts/dev/consent-sql-check.sh checks the rules in a rolled-back transaction.

-- ───────── 1. What a person said their birth date is ─────────
create table public.uploader_ages (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  birth_date    date,                                   -- null when the answer was under 13: nothing is kept
  declared_at   timestamptz not null default now(),
  blocked_until timestamptz                             -- under 13: no upload from this session until then
);
alter table public.uploader_ages enable row level security;
revoke all on table public.uploader_ages from anon, authenticated;

-- ───────── 2. The record for each video ─────────
create table public.video_consents (
  video_id        uuid primary key references public.videos(id) on delete cascade,
  declared_by     uuid,                                 -- the session that declared the birth date (a claimed upload changes owner; this does not)
  birth_date      date,                                 -- as declared at this upload; null when a lead raised the question
  declared_at     timestamptz,
  flagged_by      uuid references public.profiles(id) on delete set null,   -- a lead: "this person looks under 18"
  flagged_at      timestamptz,
  status          text check (status in ('needed', 'sent', 'signed', 'declined', 'expired')),  -- null: an adult's upload, nothing to ask
  parent_name     text check (parent_name is null or char_length(parent_name) <= 120),
  parent_email    text check (parent_email is null or char_length(parent_email) <= 254),
  token_nonce     text,                                 -- the link's token is derived from this with a server secret (src/lib/parent-consent.ts)
  token_hash      text unique,                          -- sha256 of the token, to find the row from a link
  sends           integer not null default 0,
  first_sent_at   timestamptz,
  sent_at         timestamptz,
  reminded_at     timestamptz,
  decided_at      timestamptz,
  signed_name     text,                                 -- what the parent typed
  signed_ip       text,
  signed_agent    text,
  release_version text,                                 -- the wording they agreed to (src/lib/release.ts)
  revoked_at      timestamptz,                          -- a parent who had agreed took it back
  created_at      timestamptz not null default now()
);
alter table public.video_consents enable row level security;
revoke all on table public.video_consents from anon, authenticated;

alter table public.videos
  add column minor                 boolean not null default false,
  add column age_declared_at       timestamptz,        -- when the uploader gave a birth date (the date itself is not here)
  add column parent_consent        text check (parent_consent in ('needed', 'sent', 'signed', 'declined', 'expired')),
  add column parent_asked_at       timestamptz,        -- the first email to the parent
  add column parent_signed_name    text,
  add column parent_signed_at      timestamptz,
  add column parent_notified_state text;               -- what the uploader was last emailed about: flagged | signed | declined | expired
create index videos_waiting_parent on public.videos (created_at) where minor and parent_consent in ('needed', 'sent');

-- ───────── 3. Declaring a birth date ─────────
-- Returns 'adult', 'minor' or 'under13'. An account's date stands once given (a typo is
-- an admin's to correct), so a 17-year-old cannot turn 18 by asking again; an anonymous
-- session is asked at every upload (shared phones) and its last answer is what counts.
-- Under 13: nothing is kept but a 24-hour block on the session.
create or replace function public.declare_birth_date(born date)
returns text language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  a public.uploader_ages;
  known boolean;
  anon boolean;
  yrs integer;
begin
  if me is null then raise exception 'not allowed'; end if;
  if born is null or born > current_date or born < (current_date - interval '120 years') then
    raise exception 'That date of birth does not look right.';
  end if;
  select * into a from public.uploader_ages where user_id = me;
  known := found;
  if known and a.blocked_until is not null and a.blocked_until > now() then return 'under13'; end if;
  select coalesce(p.is_anonymous, true) into anon from public.profiles p where p.id = me;
  if known and a.birth_date is not null and not coalesce(anon, true) then
    yrs := extract(year from age(current_date, a.birth_date))::int;
    return case when yrs < 18 then 'minor' else 'adult' end;
  end if;
  yrs := extract(year from age(current_date, born))::int;
  if yrs < 13 then
    insert into public.uploader_ages (user_id, birth_date, declared_at, blocked_until)
    values (me, null, now(), now() + interval '24 hours')
    on conflict (user_id) do update set birth_date = null, declared_at = now(), blocked_until = now() + interval '24 hours';
    return 'under13';
  end if;
  insert into public.uploader_ages (user_id, birth_date, declared_at, blocked_until)
  values (me, born, now(), null)
  on conflict (user_id) do update set birth_date = excluded.birth_date, declared_at = now(), blocked_until = null;
  return case when yrs < 18 then 'minor' else 'adult' end;
end;
$$;
revoke all on function public.declare_birth_date(date) from public, anon;
grant execute on function public.declare_birth_date(date) to authenticated;

-- What the upload page needs to know about the caller: 'unknown', 'adult', 'minor' or 'under13' (blocked).
create or replace function public.my_age_status()
returns text language plpgsql security definer set search_path = public as $$
declare a public.uploader_ages; yrs integer;
begin
  if auth.uid() is null then return 'unknown'; end if;
  select * into a from public.uploader_ages where user_id = auth.uid();
  if not found then return 'unknown'; end if;
  if a.blocked_until is not null and a.blocked_until > now() then return 'under13'; end if;
  if a.birth_date is null then return 'unknown'; end if;
  yrs := extract(year from age(current_date, a.birth_date))::int;
  return case when yrs < 13 then 'under13' when yrs < 18 then 'minor' else 'adult' end;
end;
$$;
revoke all on function public.my_age_status() from public, anon;
grant execute on function public.my_age_status() to authenticated;

-- ───────── 4. A video row from a browser ─────────
-- guard_video_insert (20261209150000) now also reads the caller's declared age: under 13
-- is refused, 13 to 17 stamps the row as a minor's waiting for a parent (and drops the
-- "collaborate with my personal account" handle: a minor's own account is not tagged).
-- Security definer because the declaration is in a table no session can read. An upload
-- with no declaration still goes in for now; see the note at the top.
create or replace function public.guard_video_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  clean public.videos;
  a public.uploader_ages;
  yrs integer;
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.storage_path is not null and split_part(new.storage_path, '/', 1) <> auth.uid()::text then
    raise exception 'not allowed: that file is not in your folder';
  end if;
  clean.id := new.id;
  clean.user_id := new.user_id;
  clean.area_id := new.area_id;
  clean.language := new.language;
  clean.storage_path := new.storage_path;
  clean.file_name := new.file_name;
  clean.file_size := new.file_size;
  clean.mime_type := new.mime_type;
  clean.duration_seconds := new.duration_seconds;
  clean.thumbnail := new.thumbnail;
  clean.script := new.script;
  clean.uploader_name := new.uploader_name;
  clean.uploader_note := new.uploader_note;
  clean.capture_meta := new.capture_meta;
  clean.uploader_instagram := new.uploader_instagram;
  clean.release_version := new.release_version;
  clean.release_accepted_at := case when new.release_version is not null then now() end;
  -- the defaults of the NOT NULL columns
  clean.status := 'pending';
  clean.created_at := now();
  clean.publish_attempts := 0;
  clean.caption_attempts := 0;
  clean.render_attempts := 0;
  clean.ai_review_attempts := 0;
  clean.captions_on := true;
  clean.minor := false;
  -- the age the caller declared
  select * into a from public.uploader_ages where user_id = auth.uid();
  if found then
    if a.blocked_until is not null and a.blocked_until > now() then
      raise exception 'You need to be 13 or older to send a video here.';
    end if;
    if a.birth_date is not null then
      yrs := extract(year from age(current_date, a.birth_date))::int;
      if yrs < 13 then raise exception 'You need to be 13 or older to send a video here.'; end if;
      clean.age_declared_at := a.declared_at;
      if yrs < 18 then
        clean.minor := true;
        clean.parent_consent := 'needed';
        clean.uploader_instagram := null;
      end if;
    end if;
  end if;
  return clean;
end;
$$;

-- The per-video record of what was declared (kept even if the person's own row changes later).
create or replace function public.record_video_age()
returns trigger language plpgsql security definer set search_path = public as $$
declare a public.uploader_ages;
begin
  if auth.uid() is null then return null; end if;
  select * into a from public.uploader_ages where user_id = auth.uid();
  if found and a.birth_date is not null then
    insert into public.video_consents (video_id, declared_by, birth_date, declared_at, status)
    values (new.id, auth.uid(), a.birth_date, a.declared_at, case when new.minor then 'needed' end)
    on conflict (video_id) do nothing;
  end if;
  return null;
end;
$$;
create trigger videos_record_age after insert on public.videos
  for each row execute function public.record_video_age();

-- The lock, for EVERY caller (leads, admins, the service role, the crons): a minor's
-- video that no parent has signed for cannot be approved, posted or queued. And for
-- anyone with a user id the consent columns are the database's to write: they change
-- only inside the functions below (which set app.consent) or by the service role.
-- Named to run after videos_guard_insert / videos_guard_update.
create or replace function public.guard_minor_video()
returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and auth.uid() is not null and coalesce(current_setting('app.consent', true), '') <> 'on' then
    new.minor := old.minor;
    new.age_declared_at := old.age_declared_at;
    new.parent_consent := old.parent_consent;
    new.parent_asked_at := old.parent_asked_at;
    new.parent_signed_name := old.parent_signed_name;
    new.parent_signed_at := old.parent_signed_at;
    new.parent_notified_state := old.parent_notified_state;
  end if;
  if new.minor and new.parent_consent is distinct from 'signed'
     and (new.status in ('approved', 'posted') or new.publish_state is not null) then
    raise exception 'This video is waiting for a parent''s permission, so it cannot be approved or posted.';
  end if;
  return new;
end;
$$;
create trigger videos_minor_lock before insert or update on public.videos
  for each row execute function public.guard_minor_video();

-- ───────── 5. Asking the parent (the server calls these with the service role) ─────────
-- Step one: the address is checked and stored, the limits applied. Returns
-- {code, nonce, email, name, sends}: code 'ok', or why not. `p_nonce` / `p_token_hash`
-- are used only for a new address (the old address's link then stops working); for
-- "send it again" the stored ones stay, so every email to one address carries one link.
create or replace function public.consent_prepare(vid uuid, uploader uuid, p_name text, p_email text, p_nonce text, p_token_hash text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v public.videos;
  c public.video_consents;
  nm text := nullif(btrim(left(coalesce(p_name, ''), 120)), '');
  em text := lower(btrim(coalesce(p_email, '')));
  own text;
  own_pending text;
  fresh boolean;
begin
  select * into v from public.videos where id = vid for update;
  if not found or v.user_id is distinct from uploader then return jsonb_build_object('code', 'not_yours'); end if;
  if not v.minor or v.status <> 'pending' or v.parent_consent is null or v.parent_consent not in ('needed', 'sent') then
    return jsonb_build_object('code', 'not_waiting');
  end if;
  select * into c from public.video_consents where video_id = vid for update;
  if not found then
    insert into public.video_consents (video_id, declared_by, status) values (vid, uploader, 'needed') returning * into c;
  end if;
  if em = '' then em := lower(coalesce(c.parent_email, '')); end if;
  if em !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(em) > 254 then return jsonb_build_object('code', 'bad_email'); end if;
  select lower(u.email), lower(u.email_change) into own, own_pending from auth.users u where u.id = uploader;
  if em = own or em = own_pending then return jsonb_build_object('code', 'own_email'); end if;
  if c.sends >= 3 then return jsonb_build_object('code', 'too_many'); end if;
  if c.sent_at is not null and c.sent_at > now() - interval '60 seconds' then return jsonb_build_object('code', 'too_soon'); end if;
  fresh := c.token_hash is null or c.parent_email is distinct from em;
  if fresh and (coalesce(p_nonce, '') = '' or coalesce(p_token_hash, '') = '') then return jsonb_build_object('code', 'bad_token'); end if;
  update public.video_consents
     set parent_email = em,
         parent_name = coalesce(nm, parent_name),
         token_nonce = case when fresh then p_nonce else token_nonce end,
         token_hash = case when fresh then p_token_hash else token_hash end
   where video_id = vid
   returning * into c;
  return jsonb_build_object('code', 'ok', 'nonce', c.token_nonce, 'email', c.parent_email, 'name', c.parent_name, 'sends', c.sends);
end;
$$;

-- Step two, once the email is with the mail service.
create or replace function public.consent_mark_sent(vid uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.video_consents
     set sends = sends + 1, sent_at = now(), first_sent_at = coalesce(first_sent_at, now()), status = 'sent'
   where video_id = vid and status in ('needed', 'sent');
  if not found then return; end if;
  perform set_config('app.consent', 'on', true);
  update public.videos set parent_consent = 'sent', parent_asked_at = coalesce(parent_asked_at, now())
   where id = vid and minor and parent_consent in ('needed', 'sent');
  perform set_config('app.consent', 'off', true);
end;
$$;

-- The parent agrees. Returns 'ok', or the state that stopped it ('not_found', 'closed',
-- 'name', or the consent's own status). The video then joins the review queue: the
-- leads' new-video email counts it from now.
create or replace function public.consent_sign(p_token_hash text, p_name text, p_version text, p_ip text default null, p_agent text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  c public.video_consents;
  v public.videos;
  nm text := btrim(left(coalesce(p_name, ''), 120));
begin
  select * into c from public.video_consents where token_hash = p_token_hash for update;
  if not found then return 'not_found'; end if;
  select * into v from public.videos where id = c.video_id for update;
  if c.status is distinct from 'sent' then return coalesce(c.status, 'closed'); end if;
  if v.status <> 'pending' or not v.minor then return 'closed'; end if;
  if char_length(nm) < 2 then return 'name'; end if;
  update public.video_consents
     set status = 'signed', decided_at = now(), signed_name = nm, signed_ip = left(p_ip, 80), signed_agent = left(p_agent, 300), release_version = p_version
   where video_id = c.video_id;
  perform set_config('app.consent', 'on', true);
  update public.videos
     set parent_consent = 'signed', parent_signed_name = nm, parent_signed_at = now(), managers_notified_at = null
   where id = c.video_id;
  perform set_config('app.consent', 'off', true);
  return 'ok';
end;
$$;

-- What a withdrawal for want of a parent's permission does to the video row: like an
-- uploader's own withdrawal (not selected, cannot be moved back, the caller deletes the
-- files), with its own note, and the uploader hears through the consent email instead
-- of the "not selected" one.
create or replace function public.consent_withdraw_video(vid uuid, state text, note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.consent', 'on', true);
  perform set_config('app.claiming', 'on', true);
  update public.videos
     set status = 'rejected', rejection_note = note, reviewed_at = now(),
         removal_requested_at = coalesce(removal_requested_at, now()), removed_at = coalesce(removed_at, now()),
         publish_state = null, publish_error = null, uploader_notified_status = 'rejected',
         parent_consent = state
   where id = vid;
  perform set_config('app.claiming', 'off', true);
  perform set_config('app.consent', 'off', true);
end;
$$;

-- The parent says no, or takes back a yes. Returns 'declined' (the video is withdrawn;
-- the caller deletes its files), 'takedown' (already posted: it becomes a request to
-- the team's leads, like the uploader's own), 'busy' (it is being posted right now),
-- 'not_found' or 'closed'. The parent's email address is not kept after a no.
create or replace function public.consent_decline(p_token_hash text)
returns text language plpgsql security definer set search_path = public as $$
declare
  c public.video_consents;
  v public.videos;
begin
  select * into c from public.video_consents where token_hash = p_token_hash for update;
  if not found then return 'not_found'; end if;
  select * into v from public.videos where id = c.video_id for update;
  if c.status = 'sent' then
    if v.status <> 'pending' then return 'closed'; end if;
    update public.video_consents set status = 'declined', decided_at = now(), parent_email = null where video_id = c.video_id;
    perform public.consent_withdraw_video(c.video_id, 'declined', 'A parent or guardian did not give permission.');
    return 'declined';
  elsif c.status = 'signed' then
    if v.status = 'posted' then
      if v.removed_at is not null then return 'closed'; end if;
      update public.video_consents set revoked_at = now() where video_id = c.video_id;
      perform set_config('app.claiming', 'on', true);
      update public.videos
         set removal_requested_at = coalesce(removal_requested_at, now()),
             removal_reason = coalesce(removal_reason, 'A parent or guardian withdrew their permission.')
       where id = c.video_id;
      perform set_config('app.claiming', 'off', true);
      return 'takedown';
    end if;
    if v.status = 'rejected' then return 'closed'; end if;
    if v.publish_state in ('queued', 'processing') then return 'busy'; end if;
    update public.video_consents set status = 'declined', decided_at = now(), revoked_at = now(), parent_email = null where video_id = c.video_id;
    perform public.consent_withdraw_video(c.video_id, 'declined', 'A parent or guardian withdrew their permission.');
    return 'declined';
  end if;
  return 'closed';
end;
$$;

-- Nobody answered in time (the notify cron decides when). True when the video was withdrawn.
create or replace function public.consent_expire(vid uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  c public.video_consents;
  v public.videos;
begin
  select * into v from public.videos where id = vid for update;
  if not found or not v.minor or v.status <> 'pending' or v.parent_consent is null or v.parent_consent not in ('needed', 'sent') then return false; end if;
  select * into c from public.video_consents where video_id = vid for update;
  if found then
    update public.video_consents set status = 'expired', decided_at = now(), parent_email = null, token_hash = null, token_nonce = null where video_id = vid;
  else
    insert into public.video_consents (video_id, status, decided_at) values (vid, 'expired', now());
  end if;
  perform public.consent_withdraw_video(vid, 'expired', 'No parent or guardian gave permission within 14 days.');
  return true;
end;
$$;

revoke all on function public.consent_prepare(uuid, uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.consent_mark_sent(uuid) from public, anon, authenticated;
revoke all on function public.consent_sign(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.consent_withdraw_video(uuid, text, text) from public, anon, authenticated;
revoke all on function public.consent_decline(text) from public, anon, authenticated;
revoke all on function public.consent_expire(uuid) from public, anon, authenticated;
grant execute on function public.consent_prepare(uuid, uuid, text, text, text, text) to service_role;
grant execute on function public.consent_mark_sent(uuid) to service_role;
grant execute on function public.consent_sign(text, text, text, text, text) to service_role;
grant execute on function public.consent_decline(text) to service_role;
grant execute on function public.consent_expire(uuid) to service_role;

-- ───────── 6. A lead's door: "this person looks under 18" ─────────
-- For a video still waiting for review whose uploader declared an adult birth date (or
-- was never asked): a lead of its team or an admin moves it to "waiting for a parent".
-- The uploader then adds a parent's email from My videos. The same people can undo it.
create or replace function public.consent_flag(vid uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v public.videos;
begin
  if auth.uid() is null then raise exception 'not allowed'; end if;
  select * into v from public.videos where id = vid for update;
  if not found then raise exception 'Video not found.'; end if;
  if not (public.can_manage_area(v.area_id) or public.is_admin()) then raise exception 'not allowed'; end if;
  if v.minor then return 'already'; end if;
  if v.status <> 'pending' then raise exception 'Only a video still waiting for review can be held for a parent''s permission.'; end if;
  insert into public.video_consents (video_id, declared_by, flagged_by, flagged_at, status)
  values (vid, v.user_id, auth.uid(), now(), 'needed')
  on conflict (video_id) do update set flagged_by = auth.uid(), flagged_at = now(), status = 'needed';
  perform set_config('app.consent', 'on', true);
  update public.videos set minor = true, parent_consent = 'needed', parent_asked_at = null, parent_notified_state = null where id = vid;
  perform set_config('app.consent', 'off', true);
  return 'flagged';
end;
$$;

create or replace function public.consent_unflag(vid uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v public.videos;
  c public.video_consents;
begin
  if auth.uid() is null then raise exception 'not allowed'; end if;
  select * into v from public.videos where id = vid for update;
  if not found then raise exception 'Video not found.'; end if;
  if not (public.can_manage_area(v.area_id) or public.is_admin()) then raise exception 'not allowed'; end if;
  if not v.minor then return 'nothing'; end if;
  select * into c from public.video_consents where video_id = vid for update;
  if not found or c.flagged_at is null then
    raise exception 'This person gave a birth date that makes them under 18. That is not something a team lead can change.';
  end if;
  if v.status <> 'pending' or c.status is null or c.status not in ('needed', 'sent') then
    raise exception 'A parent has already answered for this video.';
  end if;
  update public.video_consents
     set flagged_by = null, flagged_at = null, status = null, parent_name = null, parent_email = null,
         token_nonce = null, token_hash = null, sends = 0, first_sent_at = null, sent_at = null, reminded_at = null
   where video_id = vid;
  perform set_config('app.consent', 'on', true);
  update public.videos set minor = false, parent_consent = null, parent_asked_at = null, parent_notified_state = null where id = vid;
  perform set_config('app.consent', 'off', true);
  return 'cleared';
end;
$$;
revoke all on function public.consent_flag(uuid) from public, anon;
revoke all on function public.consent_unflag(uuid) from public, anon;
grant execute on function public.consent_flag(uuid) to authenticated;
grant execute on function public.consent_unflag(uuid) to authenticated;

-- ───────── 7. An uploader's own withdrawal forgets the parent's address ─────────
-- request_video_removal (20261209150000), unchanged but for one statement: a minor who
-- takes back a video still waiting for a parent leaves no address and no working link.
create or replace function public.request_video_removal(vid uuid, reason text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  v public.videos;
  why text := nullif(btrim(left(coalesce(reason, ''), 500)), '');
begin
  if auth.uid() is null then raise exception 'not allowed'; end if;
  select * into v from public.videos where id = vid and user_id = auth.uid() for update;
  if not found then raise exception 'That video is not yours.'; end if;
  if v.removal_requested_at is not null then
    return case when v.status = 'posted' then 'requested' else 'withdrawn' end;
  end if;
  if v.status = 'rejected' then return 'nothing'; end if;
  if v.status <> 'posted' and v.publish_state in ('queued', 'processing') then
    raise exception 'This video is being posted right now. Try again in a few minutes.';
  end if;
  perform set_config('app.claiming', 'on', true);
  if v.status = 'posted' then
    update public.videos set removal_requested_at = now(), removal_reason = why where id = vid;
  else
    update public.videos
       set status = 'rejected', rejection_note = 'Withdrawn by the uploader.', reviewed_at = now(),
           removal_requested_at = now(), removal_reason = why, removed_at = now(), removed_by = auth.uid(),
           publish_state = null, publish_error = null, uploader_notified_status = 'rejected'
     where id = vid;
    update public.video_consents set parent_email = null, token_hash = null, token_nonce = null
     where video_id = vid and status in ('needed', 'sent');
  end if;
  perform set_config('app.claiming', 'off', true);
  return case when v.status = 'posted' then 'requested' else 'withdrawn' end;
end;
$$;
