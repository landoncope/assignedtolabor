#!/bin/bash
# Checks the database rules behind Travis's requests of 2026-12-09
# (supabase/migrations/20261209150000_december_requests.sql): the release stamped on a
# profile, "remove my video" (withdraw before posting, a request after), the team board
# (who reads, writes, pins, removes, and who may be @-ed), and the admin-only settings.
# Throwaway users inside ONE transaction that is rolled back at the end: nothing is left
# behind, safe against the live project, no captcha changes.
#   scripts/dev/december-sql-check.sh                     # against the applied schema
#   scripts/dev/december-sql-check.sh --with-migration    # apply the migration inside the transaction first
set -euo pipefail
cd "$(dirname "$0")/../.."
DBURL=$(grep '^SUPABASE_DB_URL=' .env.local | cut -d= -f2-)
MIG=""
if [ "${1:-}" = "--with-migration" ]; then MIG="\\i supabase/migrations/20261209150000_december_requests.sql"; fi

psql "$DBURL" -X -q -v ON_ERROR_STOP=1 -P pager=off <<SQL
begin;
$MIG
set local client_min_messages = notice;

-- Throwaway people: a member, a lead, an outsider, an admin, a second member.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', '88888888-8888-4888-8888-888888888881', 'authenticated', 'authenticated', 'dec-sqlcheck-m@example.com',   now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '88888888-8888-4888-8888-888888888882', 'authenticated', 'authenticated', 'dec-sqlcheck-l@example.com',   now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '88888888-8888-4888-8888-888888888883', 'authenticated', 'authenticated', 'dec-sqlcheck-o@example.com',   now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '88888888-8888-4888-8888-888888888884', 'authenticated', 'authenticated', 'dec-sqlcheck-adm@example.com', now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '88888888-8888-4888-8888-888888888885', 'authenticated', 'authenticated', 'dec-sqlcheck-m2@example.com',  now(), false, '{}', '{}', now(), now());
update public.profiles set role = 'admin' where id = '88888888-8888-4888-8888-888888888884';
update public.profiles set display_name = 'Mia Member' where id = '88888888-8888-4888-8888-888888888881';
update public.profiles set display_name = 'Lena Lead' where id = '88888888-8888-4888-8888-888888888882';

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
  m uuid := '88888888-8888-4888-8888-888888888881'; l uuid := '88888888-8888-4888-8888-888888888882';
  o uuid := '88888888-8888-4888-8888-888888888883'; adm uuid := '88888888-8888-4888-8888-888888888884'; m2 uuid := '88888888-8888-4888-8888-888888888885';
  team uuid; pending uuid; queued uuid; posted uuid; declined uuid; p1 uuid; p2 uuid; n int; out text;
  v public.videos%rowtype; prof public.profiles%rowtype; post public.team_posts%rowtype;
begin
  insert into public.areas (name, language, sort_order) values ('Qo''noS December', 'Klingon', 999) returning id into team;
  insert into public.area_members (area_id, user_id) values (team, m), (team, m2);
  insert into public.area_managers (area_id, user_id, notified_at) values (team, l, now());
  insert into public.videos (user_id, area_id, storage_path, status) values (m, team, m::text || '/p.mp4', 'pending') returning id into pending;
  insert into public.videos (user_id, area_id, storage_path, status, publish_state) values (m, team, m::text || '/q.mp4', 'approved', 'queued') returning id into queued;
  insert into public.videos (user_id, area_id, storage_path, status, posted_at, post_url, uploader_notified_status) values (m, team, m::text || '/x.mp4', 'posted', now(), 'https://example.com/reel', 'posted') returning id into posted;
  insert into public.videos (user_id, area_id, storage_path, status) values (m, team, m::text || '/r.mp4', 'rejected') returning id into declined;

  -- The release on the profile
  set local role authenticated;
  perform pg_temp.act_as(m);
  update public.profiles set release_version = '2026-12-09', release_accepted_at = now() - interval '5 years', instagram_handle = 'mia.member' where id = m;
  select * into prof from public.profiles where id = m;
  perform pg_temp.ok('agreeing to the release is stamped with the server''s time', prof.release_version = '2026-12-09' and prof.release_accepted_at > now() - interval '1 minute' and prof.instagram_handle = 'mia.member');
  update public.profiles set release_accepted_at = now() - interval '5 years' where id = m;
  select * into prof from public.profiles where id = m;
  perform pg_temp.ok('and the moment cannot be moved afterwards', prof.release_accepted_at > now() - interval '1 minute');
  perform pg_temp.fails('a release version that is not a date is refused', format(\$q\$ update public.profiles set release_version = 'whatever' where id = '%s' \$q\$, m), 'check');
  perform pg_temp.fails('an Instagram handle with spaces is refused', format(\$q\$ update public.profiles set instagram_handle = 'Mia Member' where id = '%s' \$q\$, m), 'check');
  perform pg_temp.ok('emails about mentions are on until switched off', prof.mention_emails);

  -- Remove my video
  perform pg_temp.act_as(o);
  perform pg_temp.fails('someone else cannot ask for a video''s removal', format(\$q\$ select public.request_video_removal('%s') \$q\$, posted), 'not yours');
  perform pg_temp.act_as(m);
  perform pg_temp.fails('a video on its way to Instagram cannot be withdrawn mid-post', format(\$q\$ select public.request_video_removal('%s') \$q\$, queued), 'being posted');
  select public.request_video_removal(pending, '  changed my mind  ') into out;
  select * into v from public.videos where id = pending;
  perform pg_temp.ok('a video not yet posted is withdrawn on the spot', out = 'withdrawn' and v.status = 'rejected' and v.rejection_note = 'Withdrawn by the uploader.' and v.removal_reason = 'changed my mind'
    and v.removal_requested_at is not null and v.removed_at is not null and v.removed_by = m and v.uploader_notified_status = 'rejected');
  select public.request_video_removal(posted, null) into out;
  select * into v from public.videos where id = posted;
  perform pg_temp.ok('a posted video gets a request for the leads', out = 'requested' and v.status = 'posted' and v.removal_requested_at is not null and v.removed_at is null and v.removal_notified_at is null and v.post_url is not null);
  select public.request_video_removal(posted, 'again') into out;
  select * into v from public.videos where id = posted;
  perform pg_temp.ok('asking twice changes nothing', out = 'requested' and v.removal_reason is null);
  select public.request_video_removal(declined) into out;
  perform pg_temp.ok('a video that was not selected has nothing to remove', out = 'nothing');
  update public.videos set removed_at = now() where id = posted;
  get diagnostics n = row_count;
  perform pg_temp.ok('the uploader cannot record the removal themselves', n = 0);
  perform pg_temp.act_as(l);
  update public.videos set removed_at = now(), removed_by = l where id = posted;
  select * into v from public.videos where id = posted;
  perform pg_temp.ok('the team''s lead records that the post is gone', v.removed_at is not null and v.removed_by = l);

  -- The team board
  perform pg_temp.act_as(m);
  insert into public.team_posts (area_id, author_id, body, author_name, author_is_lead, mentions, pinned, created_at)
    values (team, m, '  Thanks for the push, sending one tonight  ', 'Somebody Else', true, array[m2], true, now() - interval '1 year') returning id into p1;
  select * into post from public.team_posts where id = p1;
  perform pg_temp.ok('a member posts under their own name', post.author_id = m and post.author_name = 'Mia Member' and post.author_is_lead = false and post.body = 'Thanks for the push, sending one tonight');
  perform pg_temp.ok('and cannot pin, backdate or @ anyone', post.pinned = false and post.mentions = '{}' and post.created_at > now() - interval '1 minute');
  insert into public.team_posts (area_id, author_id, body) values (team, l, 'signed as the lead') returning id into p2;
  select * into post from public.team_posts where id = p2;
  perform pg_temp.ok('a post written in someone else''s name is stamped with the real author', post.author_id = m and post.author_name = 'Mia Member' and not post.author_is_lead);
  delete from public.team_posts where id = p2;
  perform pg_temp.fails('an empty post is refused', format(\$q\$ insert into public.team_posts (area_id, author_id, body) values ('%s', '%s', '   ') \$q\$, team, m), 'check');
  update public.team_posts set pinned = true where id = p1;
  get diagnostics n = row_count;
  perform pg_temp.ok('a member cannot pin a post', n = 0);
  perform pg_temp.act_as(l);
  insert into public.team_posts (area_id, author_id, body, mentions) values (team, l, '@Mia Member great video this week!', array[m, o, l, m]) returning id into p2;
  select * into post from public.team_posts where id = p2;
  perform pg_temp.ok('a lead''s post mentions people on the team only, once, and not the lead', post.author_is_lead and post.author_name = 'Lena Lead' and post.mentions = array[m]);
  update public.team_posts set pinned = true, body = 'rewritten' where id = p1;
  select * into post from public.team_posts where id = p1;
  perform pg_temp.ok('a lead pins a post; its words stay as written', post.pinned and post.body = 'Thanks for the push, sending one tonight' and post.author_id = m);
  perform pg_temp.act_as(m2);
  select count(*) into n from public.team_posts where area_id = team;
  perform pg_temp.ok('everyone on the team reads the board', n = 2);
  delete from public.team_posts where id = p2;
  get diagnostics n = row_count;
  perform pg_temp.ok('a member cannot remove someone else''s post', n = 0);
  perform pg_temp.act_as(o);
  select count(*) into n from public.team_posts where area_id = team;
  perform pg_temp.ok('an outsider sees no posts', n = 0);
  perform pg_temp.fails('and cannot post', format(\$q\$ insert into public.team_posts (area_id, author_id, body) values ('%s', '%s', 'hello') \$q\$, team, o), 'row-level security');
  perform pg_temp.act_as(m);
  delete from public.team_posts where id = p1;
  get diagnostics n = row_count;
  perform pg_temp.ok('an author removes their own post', n = 1);
  perform pg_temp.act_as(l);
  delete from public.team_posts where id = p2;
  get diagnostics n = row_count;
  perform pg_temp.ok('a lead removes any post', n = 1);
  perform pg_temp.act_as(adm);
  insert into public.team_posts (area_id, author_id, body) values (team, adm, 'From an admin') returning id into p1;
  select * into post from public.team_posts where id = p1;
  perform pg_temp.ok('an admin can post on any team''s board', post.author_is_lead and post.author_name = 'Team lead');

  -- Site settings
  insert into public.site_settings (key, value, updated_by) values ('sqlcheck', '{"a":1}', adm);
  select count(*) into n from public.site_settings where key = 'sqlcheck';
  perform pg_temp.ok('an admin keeps site settings', n = 1);
  perform pg_temp.act_as(l);
  select count(*) into n from public.site_settings;
  perform pg_temp.ok('a lead cannot read them', n = 0);
  perform pg_temp.fails('nor write them', \$q\$ insert into public.site_settings (key, value) values ('sqlcheck2', '{}') \$q\$, 'row-level security');
  reset role;
end \$\$;

rollback;
SQL
echo "rolled back; nothing was kept"
