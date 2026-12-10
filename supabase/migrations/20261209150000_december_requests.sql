-- Travis's requests of 2026-12-09, one section each:
--   1. the uploader's own Instagram account as a collaborator on the post
--   2. a release (the right to use their words, voice, image and likeness) asked once
--   3. "remove my video": a request from My videos
--   4. a team board on the dashboard, where leads can @ people
--   5. the AI lead's recommendation on each video (it posts nothing)
--   6. channel figures read from a shared sheet (Gathering Israel)
-- scripts/dev/december-sql-check.sh and scripts/dev/videos-guard-check.sh check the rules.

-- ───────── 1. Collaborate with the uploader's personal account ─────────
-- A username as Instagram writes it: lowercase letters, digits, periods, underscores.
alter table public.videos
  add column uploader_instagram text check (uploader_instagram is null or uploader_instagram ~ '^[a-z0-9._]{1,30}$');
alter table public.profiles
  add column instagram_handle text check (instagram_handle is null or instagram_handle ~ '^[a-z0-9._]{1,30}$');  -- remembered for the next upload

-- ───────── 2. The release ─────────
-- `release_version` names the wording agreed to (src/lib/release.ts, a date); the moment
-- is stamped by the server. On the video: the release that covers this upload. On the
-- profile: so a person is asked once, not at every upload.
alter table public.videos
  add column release_version     text check (release_version is null or release_version ~ '^\d{4}-\d{2}-\d{2}$'),
  add column release_accepted_at timestamptz;
alter table public.profiles
  add column release_version     text check (release_version is null or release_version ~ '^\d{4}-\d{2}-\d{2}$'),
  add column release_accepted_at timestamptz,
  add column mention_emails      boolean not null default true;  -- section 4: an email when a lead @s them

-- guard_profile_update (20261030120000) also stamps the release: the app writes only
-- `release_version`, and nobody but an admin or the server sets the time directly.
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.upload_goal is distinct from old.upload_goal then
    new.upload_goal_set_at := case when new.upload_goal is null then null else now() end;
    new.goal_reminded_for := null;
  end if;
  if new.release_version is distinct from old.release_version then
    new.release_accepted_at := case when new.release_version is null then null else now() end;
  elsif auth.uid() is not null and not public.is_admin() then
    new.release_accepted_at := old.release_accepted_at;
  end if;
  if auth.uid() is null or public.is_admin() then return new; end if;
  if new.id <> old.id
     or new.role is distinct from old.role
     or new.email is distinct from old.email
     or new.is_anonymous is distinct from old.is_anonymous
     or new.created_at is distinct from old.created_at then
    raise exception 'not allowed';
  end if;
  return new;
end;
$$;

-- ───────── 3. "Remove my video" ─────────
-- Instagram lets only the app delete a post (its API deletes media for Facebook Login
-- apps, not for Instagram Login ones like ours), so for a posted video this is a
-- request: the team's leads are emailed, one of them deletes the Reel in Instagram and
-- records it here. A video not yet posted is simply withdrawn on the spot.
alter table public.videos
  add column removal_requested_at     timestamptz,
  add column removal_reason           text check (removal_reason is null or char_length(removal_reason) <= 500),
  add column removal_notified_at      timestamptz,  -- the leads were emailed
  add column removed_at               timestamptz,  -- withdrawn, or a lead recorded that the post is gone
  add column removed_by               uuid references public.profiles(id) on delete set null,
  add column removal_done_notified_at timestamptz;  -- the uploader was told it is down
create index videos_removal_open on public.videos (removal_requested_at) where removal_requested_at is not null and removed_at is null;

-- The uploader asks. Returns 'withdrawn' (never posted: now not selected, the caller
-- deletes the file), 'requested' (posted: waiting for a lead), or 'nothing' (already
-- not selected). `app.claiming` lets the update past guard_video_update, as for claims.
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
  end if;
  perform set_config('app.claiming', 'off', true);
  return case when v.status = 'posted' then 'requested' else 'withdrawn' end;
end;
$$;
revoke all on function public.request_video_removal(uuid, text) from public, anon;
grant execute on function public.request_video_removal(uuid, text) to authenticated;

-- ───────── 5. The AI lead's recommendation (columns here, before the guards) ─────────
-- One Claude call per video with the transcript and a frame (src/lib/ai-review.ts):
-- {verdict: post | person | no, reason, concerns[], checks{}}. Shown to the team's
-- leads beside their own decision; nothing is approved, declined or posted by it.
alter table public.videos
  add column ai_review          jsonb,
  add column ai_review_state    text check (ai_review_state in ('done', 'failed', 'skipped')),  -- null = waiting
  add column ai_review_attempts integer not null default 0,
  add column ai_review_error    text,
  add column ai_reviewed_at     timestamptz;
create index videos_ai_reviewing on public.videos (created_at desc) where ai_review_state is null;

-- The video guards (20261209100000), with what sections 1 and 2 let an uploader say.
create or replace function public.guard_video_insert()
returns trigger language plpgsql as $$
declare clean public.videos;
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
  return clean;
end;
$$;

-- ───────── 4. The team board ─────────
create table public.team_posts (
  id             uuid primary key default gen_random_uuid(),
  area_id        uuid not null references public.areas(id) on delete cascade,
  author_id      uuid references public.profiles(id) on delete set null,
  author_name    text not null default '',     -- stamped from the profile: teammates cannot read each other's profiles
  author_is_lead boolean not null default false,
  body           text not null check (char_length(body) between 1 and 1500),
  mentions       uuid[] not null default '{}', -- the people a lead @-ed, for the email and the "mentions you" mark
  pinned         boolean not null default false,
  created_at     timestamptz not null default now()
);
create index team_posts_area on public.team_posts (area_id, created_at desc);
alter table public.team_posts enable row level security;
-- Everyone on the team (members, leads, admins) reads and writes; an author removes
-- their own post, a lead removes any and pins.
create policy team_posts_select on public.team_posts for select using (public.is_team_member(area_id));
create policy team_posts_insert on public.team_posts for insert with check (public.is_team_member(area_id) and author_id = auth.uid());
create policy team_posts_update on public.team_posts for update using (public.can_manage_area(area_id)) with check (public.can_manage_area(area_id));
create policy team_posts_delete on public.team_posts for delete using (author_id = auth.uid() or public.can_manage_area(area_id));

-- Who wrote it and whom it mentions are the server's to say. Only a lead's post
-- mentions anyone, and only people on the team.
create or replace function public.stamp_team_post()
returns trigger language plpgsql security definer set search_path = public as $$
declare n text;
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'UPDATE' then
    -- a lead pins or unpins; the words stay as written
    new.area_id := old.area_id; new.author_id := old.author_id; new.author_name := old.author_name; new.author_is_lead := old.author_is_lead;
    new.body := old.body; new.mentions := old.mentions; new.created_at := old.created_at;
    return new;
  end if;
  select nullif(btrim(display_name), '') into n from public.profiles where id = auth.uid();
  new.author_id := auth.uid();
  new.author_is_lead := public.can_manage_area(new.area_id);
  new.author_name := coalesce(n, case when new.author_is_lead then 'Team lead' else 'A team member' end);
  new.pinned := false;
  new.created_at := now();
  new.body := btrim(new.body);
  if new.author_is_lead then
    new.mentions := coalesce((
      select array_agg(distinct m) from unnest(new.mentions) m
       where m <> auth.uid()
         and (exists (select 1 from public.area_members am where am.area_id = new.area_id and am.user_id = m)
           or exists (select 1 from public.area_managers mg where mg.area_id = new.area_id and mg.user_id = m))), '{}');
  else
    new.mentions := '{}';
  end if;
  return new;
end;
$$;
create trigger team_posts_stamp before insert or update on public.team_posts
  for each row execute function public.stamp_team_post();

-- ───────── 6. Channel figures from a shared sheet ─────────
-- Small site-wide settings an admin keeps (today: 'impact_sheet', the link to the sheet
-- of per-channel totals and what the last read found). Admins only; the cron uses the
-- service role.
create table public.site_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);
alter table public.site_settings enable row level security;
create policy site_settings_admin on public.site_settings for all using (public.is_admin()) with check (public.is_admin());
