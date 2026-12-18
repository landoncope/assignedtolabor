#!/bin/bash
# Checks what a browser session may write to `videos` (2026-12-09): an uploader's insert
# keeps only the descriptive columns and must name a file in their own folder; an
# uploader's update of their own pending video changes descriptive columns only; a
# lead and the server are not restricted. Throwaway users inside ONE transaction that
# is rolled back at the end: nothing is left behind, safe against the live project, no
# captcha changes.
#   scripts/dev/videos-guard-check.sh                              # against the applied schema
#   scripts/dev/videos-guard-check.sh --with-migration <file.sql>  # apply a migration inside the transaction first
set -euo pipefail
cd "$(dirname "$0")/../.."
DBURL=$(grep '^SUPABASE_DB_URL=' .env.local | cut -d= -f2-)
MIG=""
if [ "${1:-}" = "--with-migration" ]; then MIG="\\i ${2:?give the migration file}"; fi

psql "$DBURL" -X -q -v ON_ERROR_STOP=1 -P pager=off <<SQL
begin;
$MIG
set local client_min_messages = notice;

-- Throwaway people: an anonymous uploader, a second uploader, a lead.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', '77777777-7777-4777-8777-777777777771', 'authenticated', 'authenticated', null, null, true, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '77777777-7777-4777-8777-777777777772', 'authenticated', 'authenticated', 'guard-sqlcheck-o@example.com', now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '77777777-7777-4777-8777-777777777773', 'authenticated', 'authenticated', 'guard-sqlcheck-l@example.com', now(), false, '{}', '{}', now(), now());

create function pg_temp.act_as(uid uuid) returns void language plpgsql as \$\$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid::text, true);
end \$\$;
create function pg_temp.ok(label text, cond boolean) returns void language plpgsql as \$\$
begin
  if cond is distinct from true then raise exception 'FAIL  %', label; end if;
  raise notice 'PASS  %', label;
end \$\$;
create function pg_temp.fails(label text, stmt text, expect text default null) returns void language plpgsql as \$\$
begin
  begin
    execute stmt;
  exception when others then
    if expect is not null and position(lower(expect) in lower(sqlerrm)) = 0 then raise exception 'FAIL  % (wrong error: %)', label, sqlerrm; end if;
    raise notice 'PASS  % -> %', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL  % (no error raised)', label;
end \$\$;

do \$\$
declare
  u uuid := '77777777-7777-4777-8777-777777777771'; o uuid := '77777777-7777-4777-8777-777777777772'; l uuid := '77777777-7777-4777-8777-777777777773';
  team uuid; vid uuid; bad uuid; theirs uuid; n int; r public.videos%rowtype;
begin
  insert into public.areas (name, language, sort_order) values ('Qo''noS Guard', 'Klingon', 999) returning id into team;
  insert into public.area_managers (area_id, user_id, notified_at) values (team, l, now());
  insert into public.videos (user_id, area_id, storage_path) values (o, team, o::text || '/theirs.mp4') returning id into theirs;

  -- The upload the site makes (src/lib/upload-video.ts). Since 2026-12-18 it follows a declared
  -- birth date (an adult's here; scripts/dev/consent-sql-check.sh has the rules for minors).
  set local role authenticated;
  perform pg_temp.act_as(u);
  perform public.declare_birth_date((current_date - interval '30 years')::date);
  insert into public.videos (user_id, area_id, language, storage_path, file_name, file_size, mime_type, duration_seconds, thumbnail, script, uploader_name, uploader_note, capture_meta, uploader_instagram, release_version, release_accepted_at)
    values (u, team, 'Klingon', u::text || '/1.mp4', 'a.mp4', 1234, 'video/mp4', 12, 'data:image/jpeg;base64,xx', '{"hook":"h","body":"b","cta":"c"}', 'Worf', 'a note', '{"pipeline":"canvas"}', 'worf.son_of_mogh', '2026-12-09', now() - interval '3 years')
    returning id into vid;
  select * into r from public.videos where id = vid;
  perform pg_temp.ok('an anonymous upload is stored as sent', r.status = 'pending' and r.area_id = team and r.language = 'Klingon' and r.storage_path = u::text || '/1.mp4' and r.file_size = 1234
    and r.duration_seconds = 12 and r.script->>'body' = 'b' and r.uploader_name = 'Worf' and r.uploader_note = 'a note' and r.capture_meta->>'pipeline' = 'canvas' and r.thumbnail is not null);
  perform pg_temp.ok('with the defaults of everything else', r.publish_state is null and r.publish_attempts = 0 and r.caption_attempts = 0 and r.render_attempts = 0 and r.ai_review_attempts = 0 and r.captions_on and r.created_at > now() - interval '1 minute');
  perform pg_temp.ok('with their Instagram handle and the release, stamped by the server', r.uploader_instagram = 'worf.son_of_mogh' and r.release_version = '2026-12-09' and r.release_accepted_at > now() - interval '1 minute');
  perform pg_temp.fails('a handle that is not an Instagram username is refused',
    format(\$q\$ insert into public.videos (user_id, area_id, storage_path, uploader_instagram) values ('%s', '%s', '%s/h.mp4', 'Not A Handle!') \$q\$, u, team, u), 'check');

  -- The same insert with the reviewer's and the server's columns filled in
  insert into public.videos (user_id, area_id, storage_path, status, reviewed_by, reviewed_at, posted_by, posted_at, post_url, publish_state, publish_requested_at, publish_requested_by, post_caption, post_collaborators,
      post_media_id, render_state, render_path, render_key, ai_caption, ai_summary, caption_state, headline, captions_on, managers_notified_at, uploader_notified_status, created_at, publish_attempts, file_purged_at,
      ai_review, ai_review_state, removal_requested_at, removed_at, removal_notified_at)
    values (u, team, u::text || '/2.mp4', 'approved', l, now(), l, now(), 'https://example.com/x', 'queued', now(), l, 'never reviewed', '{someone}',
      '123', 'done', o::text || '/theirs.mp4', 'k', 'a caption', 'a summary', 'done', 'A headline', false, now(), 'posted', now() - interval '90 days', 7, now(),
      '{"verdict":"post"}', 'done', now(), now(), now())
    returning id into bad;
  select * into r from public.videos where id = bad;
  perform pg_temp.ok('an insert cannot approve or queue itself', r.status = 'pending' and r.publish_state is null and r.publish_requested_at is null and r.publish_requested_by is null and r.post_caption is null and r.post_collaborators is null);
  perform pg_temp.ok('nor name its reviewer, its post or its outcome', r.reviewed_by is null and r.reviewed_at is null and r.posted_by is null and r.posted_at is null and r.post_url is null and r.post_media_id is null and r.file_purged_at is null);
  perform pg_temp.ok('nor a rendered file, a caption or a headline', r.render_state is null and r.render_path is null and r.render_key is null and r.ai_caption is null and r.ai_summary is null and r.caption_state is null and r.headline is null and r.captions_on);
  perform pg_temp.ok('nor the bookkeeping', r.managers_notified_at is null and r.uploader_notified_status is null and r.publish_attempts = 0 and r.created_at > now() - interval '1 minute');
  perform pg_temp.ok('nor the AI lead''s recommendation, a release it did not give or a removal', r.ai_review is null and r.ai_review_state is null and r.release_version is null and r.release_accepted_at is null and r.removal_requested_at is null and r.removed_at is null and r.removal_notified_at is null);
  perform pg_temp.fails('an insert naming a file in someone else''s folder is refused',
    format(\$q\$ insert into public.videos (user_id, area_id, storage_path) values ('%s', '%s', '%s/theirs.mp4') \$q\$, u, team, o), 'not in your folder');
  perform pg_temp.fails('an insert for another user is refused',
    format(\$q\$ insert into public.videos (user_id, area_id, storage_path) values ('%s', '%s', '%s/3.mp4') \$q\$, o, team, u), 'row-level security');

  -- The uploader's own pending video
  update public.videos set uploader_note = 'corrected', script = '{"hook":null,"body":"new","cta":null}', publish_state = 'queued', publish_requested_at = now(), post_caption = 'never reviewed',
      post_collaborators = '{someone}', storage_path = o::text || '/theirs.mp4', render_path = o::text || '/theirs.mp4', render_state = 'done', status = 'approved', headline = 'Mine', captions_on = false,
      ai_caption = 'x', managers_notified_at = now(), publish_lock_at = now(), ai_review = '{"verdict":"post"}', ai_review_state = 'done', release_version = null, uploader_instagram = 'someone.else', removed_at = now()
    where id = vid;
  select * into r from public.videos where id = vid;
  perform pg_temp.ok('an uploader corrects the note and the script of a pending video', r.uploader_note = 'corrected' and r.script->>'body' = 'new');
  perform pg_temp.ok('and cannot queue it, re-point it or touch what is drawn on it', r.status = 'pending' and r.publish_state is null and r.publish_requested_at is null and r.post_caption is null and r.post_collaborators is null
    and r.storage_path = u::text || '/1.mp4' and r.render_path is null and r.render_state is null and r.headline is null and r.captions_on and r.ai_caption is null and r.managers_notified_at is null and r.publish_lock_at is null
    and r.ai_review is null and r.ai_review_state is null and r.release_version = '2026-12-09' and r.uploader_instagram = 'worf.son_of_mogh' and r.removed_at is null);
  update public.videos set uploader_note = 'not mine' where id = theirs;
  get diagnostics n = row_count;
  perform pg_temp.ok('someone else''s video is out of reach', n = 0);

  -- The lead reviews as before
  perform pg_temp.act_as(l);
  update public.videos set status = 'approved', reviewed_by = l, reviewed_at = now(), publish_state = 'queued', publish_requested_at = now(), publish_requested_by = l, post_caption = 'reviewed', headline = 'Lead''s headline' where id = vid;
  select * into r from public.videos where id = vid;
  perform pg_temp.ok('the team''s lead approves and queues a post', r.status = 'approved' and r.publish_state = 'queued' and r.post_caption = 'reviewed' and r.reviewed_by = l and r.headline = 'Lead''s headline');
  perform pg_temp.act_as(u);
  update public.videos set uploader_note = 'too late', publish_state = null where id = vid;
  get diagnostics n = row_count;
  perform pg_temp.ok('once approved, the uploader changes nothing', n = 0);

  -- The server (no user id) is not restricted: tests and the crons rely on it
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  insert into public.videos (user_id, area_id, storage_path, status, publish_state, caption_state) values (u, team, o::text || '/other.mp4', 'approved', 'queued', 'skipped') returning id into vid;
  select * into r from public.videos where id = vid;
  perform pg_temp.ok('the service role writes any column', r.status = 'approved' and r.publish_state = 'queued' and r.caption_state = 'skipped');
end \$\$;

rollback;
SQL
echo "rolled back; nothing was kept"
