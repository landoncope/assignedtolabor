-- Parental consent, tightened the day it shipped (2026-12-18, after an independent read
-- of the code found no way past the lock but four smaller gaps). All four are here; the
-- app's side is src/app/parent/actions.ts, src/lib/captions.ts, src/lib/render.ts.
--
-- 1. The limits on emails to parents could be beaten by asking in parallel. They were
--    counted from what had been SENT (the app wrote that down after the mail service
--    accepted), so a hundred requests fired at once each saw nought and all went out:
--    our domain mailing addresses a stranger typed, and the day's mail allowance, which
--    sign-in links share, gone. Now consent_prepare takes one lock for the whole site,
--    counts what is sent AND what is being sent this minute, and reserves its own send
--    (asking_at) before it answers. consent_mark_sent turns the reservation into a send;
--    consent_release gives it back when the mail service refuses.
-- 2. When a parent says no, takes a yes back, or never answers, the video's files were
--    deleted but the still frame of the child (videos.thumbnail, kept in the row) and
--    whatever had been transcribed stayed, and the frame went on showing in the leads'
--    "Not selected" list. consent_withdraw_video now clears them.
-- 3. "This person looks under 18" was refused for a video that had come back to review
--    with a failed post's bookkeeping still on it (the lock allows no posting state on a
--    minor's unsigned video). consent_flag clears that bookkeeping; a post in flight is
--    told so.

alter table public.video_consents add column if not exists asking_at timestamptz;

-- ───────── 1. Asking the parent: count and reserve under one lock ─────────
-- Returns {code, nonce, email, name, sends}: code 'ok', or why not ('day_limit' and
-- 'busy' are new: the uploader's six a day and the site's thirty an hour, which the app
-- also checks first from its own log).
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
  mine integer;
  site integer;
begin
  -- One at a time, site-wide (these are rare and take milliseconds): the counts below
  -- and the reservation at the end are then one step that no parallel request can split.
  perform pg_advisory_xact_lock(hashtextextended('atl:parent-request', 0));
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
  if (c.sent_at is not null and c.sent_at > now() - interval '60 seconds')
     or (c.asking_at is not null and c.asking_at > now() - interval '2 minutes') then
    return jsonb_build_object('code', 'too_soon');
  end if;
  -- Sent in the window, plus those on their way (a reservation the app never settled
  -- stops counting after two minutes). A video's earlier sends count with its latest,
  -- which errs on the strict side.
  select coalesce(sum(case when x.sent_at > now() - interval '1 day' then x.sends else 0 end), 0)
       + count(*) filter (where x.asking_at > now() - interval '2 minutes')
    into mine
    from public.video_consents x join public.videos xv on xv.id = x.video_id
   where xv.user_id = uploader;
  if mine >= 6 then return jsonb_build_object('code', 'day_limit'); end if;
  select coalesce(sum(case when x.sent_at > now() - interval '1 hour' then x.sends else 0 end), 0)
       + count(*) filter (where x.asking_at > now() - interval '2 minutes')
    into site
    from public.video_consents x;
  if site >= 30 then return jsonb_build_object('code', 'busy'); end if;
  fresh := c.token_hash is null or c.parent_email is distinct from em;
  if fresh and (coalesce(p_nonce, '') = '' or coalesce(p_token_hash, '') = '') then return jsonb_build_object('code', 'bad_token'); end if;
  update public.video_consents
     set parent_email = em,
         parent_name = coalesce(nm, parent_name),
         token_nonce = case when fresh then p_nonce else token_nonce end,
         token_hash = case when fresh then p_token_hash else token_hash end,
         asking_at = now()
   where video_id = vid
   returning * into c;
  return jsonb_build_object('code', 'ok', 'nonce', c.token_nonce, 'email', c.parent_email, 'name', c.parent_name, 'sends', c.sends);
end;
$$;

-- Step two, once the email is with the mail service: the reservation becomes a send.
create or replace function public.consent_mark_sent(vid uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.video_consents
     set sends = sends + 1, sent_at = now(), first_sent_at = coalesce(first_sent_at, now()), status = 'sent', asking_at = null
   where video_id = vid and status in ('needed', 'sent');
  if not found then
    update public.video_consents set asking_at = null where video_id = vid;
    return;
  end if;
  perform set_config('app.consent', 'on', true);
  update public.videos set parent_consent = 'sent', parent_asked_at = coalesce(parent_asked_at, now())
   where id = vid and minor and parent_consent in ('needed', 'sent');
  perform set_config('app.consent', 'off', true);
end;
$$;

-- Or the mail service refused it: the reservation is given back, so the person can try
-- again at once and a failure costs none of the three sends.
create or replace function public.consent_release(vid uuid)
returns void language sql security definer set search_path = public as $$
  update public.video_consents set asking_at = null where video_id = vid;
$$;
revoke all on function public.consent_release(uuid) from public, anon, authenticated;
grant execute on function public.consent_release(uuid) to service_role;

-- ───────── 2. A withdrawal for want of a parent's permission keeps no picture ─────────
create or replace function public.consent_withdraw_video(vid uuid, state text, note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform set_config('app.consent', 'on', true);
  perform set_config('app.claiming', 'on', true);
  update public.videos
     set status = 'rejected', rejection_note = note, reviewed_at = now(),
         removal_requested_at = coalesce(removal_requested_at, now()), removed_at = coalesce(removed_at, now()),
         publish_state = null, publish_error = null, uploader_notified_status = 'rejected',
         parent_consent = state,
         -- the still frame, and anything made from the recording
         thumbnail = null,
         transcript = null, transcript_words = null, caption_cues = null,
         ai_caption = null, ai_summary = null, ai_headline = null, headline = null,
         caption_state = 'skipped', caption_error = 'Withdrawn: a parent''s permission was not given.',
         ai_review = null, ai_review_state = 'skipped', ai_review_error = null
   where id = vid;
  perform set_config('app.claiming', 'off', true);
  perform set_config('app.consent', 'off', true);
end;
$$;
revoke all on function public.consent_withdraw_video(uuid, text, text) from public, anon, authenticated;

-- ───────── 3. A lead's hold works on a video that came back from a failed post ─────────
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
  if v.publish_state in ('queued', 'processing') then raise exception 'This video is being posted right now. Try again in a few minutes.'; end if;
  insert into public.video_consents (video_id, declared_by, flagged_by, flagged_at, status)
  values (vid, v.user_id, auth.uid(), now(), 'needed')
  on conflict (video_id) do update set flagged_by = auth.uid(), flagged_at = now(), status = 'needed';
  perform set_config('app.consent', 'on', true);
  update public.videos
     set minor = true, parent_consent = 'needed', parent_asked_at = null, parent_notified_state = null,
         -- what a failed post left behind, which the lock does not allow on a minor's unsigned video
         publish_state = null, publish_error = null, publish_container_id = null, publish_requested_at = null, publish_requested_by = null
   where id = vid;
  perform set_config('app.consent', 'off', true);
  return 'flagged';
end;
$$;
