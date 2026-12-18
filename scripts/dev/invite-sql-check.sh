#!/bin/bash
# Checks the database rules behind team invite links
# (supabase/migrations/20261218110000_team_invites.sql): who gets a team's code, who may
# reset it, what joining with a code does, and that the code table is closed to browsers.
# Throwaway users inside ONE transaction that is rolled back at the end: nothing is left
# behind, safe against the live project, no captcha changes.
#   scripts/dev/invite-sql-check.sh                     # against the applied schema
#   scripts/dev/invite-sql-check.sh --with-migration    # apply the migration inside the transaction first
set -euo pipefail
cd "$(dirname "$0")/../.."
DBURL=$(grep '^SUPABASE_DB_URL=' .env.local | cut -d= -f2-)
MIG=""
if [ "${1:-}" = "--with-migration" ]; then MIG="\\i supabase/migrations/20261218110000_team_invites.sql"; fi

psql "$DBURL" -X -q -v ON_ERROR_STOP=1 -P pager=off <<SQL
begin;
$MIG
set local client_min_messages = notice;

-- Throwaway people: a member, a lead, an outsider, an admin, an anonymous session, a second outsider.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', '99999999-9999-4999-8999-999999999991', 'authenticated', 'authenticated', 'inv-sqlcheck-m@example.com',   now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '99999999-9999-4999-8999-999999999992', 'authenticated', 'authenticated', 'inv-sqlcheck-l@example.com',   now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '99999999-9999-4999-8999-999999999993', 'authenticated', 'authenticated', 'inv-sqlcheck-o@example.com',   now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '99999999-9999-4999-8999-999999999994', 'authenticated', 'authenticated', 'inv-sqlcheck-adm@example.com', now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '99999999-9999-4999-8999-999999999995', 'authenticated', 'authenticated', null,                           null,  true,  '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '99999999-9999-4999-8999-999999999996', 'authenticated', 'authenticated', 'inv-sqlcheck-o2@example.com',  now(), false, '{}', '{}', now(), now());
update public.profiles set role = 'admin' where id = '99999999-9999-4999-8999-999999999994';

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
  m uuid := '99999999-9999-4999-8999-999999999991'; l uuid := '99999999-9999-4999-8999-999999999992';
  o uuid := '99999999-9999-4999-8999-999999999993'; adm uuid := '99999999-9999-4999-8999-999999999994';
  anon uuid := '99999999-9999-4999-8999-999999999995'; o2 uuid := '99999999-9999-4999-8999-999999999996';
  team uuid; other uuid; closed uuid; code text; code2 text; n int; r record; app uuid; app2 uuid;
begin
  insert into public.areas (name, language, sort_order) values ('Qo''noS Invite', 'Klingon', 999) returning id into team;
  insert into public.areas (name, language, sort_order) values ('Vulcan Invite', 'Vulcan', 999) returning id into other;
  insert into public.areas (name, language, sort_order, is_active) values ('Closed Invite', 'Romulan', 999, false) returning id into closed;
  insert into public.area_members (area_id, user_id) values (team, m);
  insert into public.area_managers (area_id, user_id, notified_at) values (team, l, now());
  insert into public.team_applications (user_id, kind, area_id) values (o, 'join', team) returning id into app;
  insert into public.team_applications (user_id, kind, area_id, wants_lead) values (o2, 'join', team, true) returning id into app2;

  set local role authenticated;

  -- Who gets the code
  perform pg_temp.act_as(o);
  perform pg_temp.ok('an outsider gets no code', public.team_invite_code(team) is null);
  select count(*) into n from public.team_invites;
  perform pg_temp.ok('and asking made none', n = 0);
  perform pg_temp.act_as(m);
  code := public.team_invite_code(team);
  perform pg_temp.ok('a member gets the team''s code, made on first use', code ~ '^[a-f0-9]{12}\$');
  perform pg_temp.ok('the same code the next time', public.team_invite_code(team) = code);
  perform pg_temp.ok('no code for a team they are not on', public.team_invite_code(other) is null);
  select count(*) into n from public.team_invites;
  perform pg_temp.ok('a browser cannot read the code table', n = 0);
  perform pg_temp.fails('nor write to it', \$q\$ insert into public.team_invites (area_id, code) values ((select id from public.areas where name = 'Vulcan Invite'), 'abcdefabcdef') \$q\$, 'row-level security');
  perform pg_temp.act_as(l);
  perform pg_temp.ok('a lead gets the same code', public.team_invite_code(team) = code);
  perform pg_temp.act_as(adm);
  perform pg_temp.ok('an admin gets the code of any team', public.team_invite_code(team) = code and public.team_invite_code(other) ~ '^[a-f0-9]{12}\$');
  perform pg_temp.ok('but none for a team that is not active', public.team_invite_code(closed) is null);

  -- Joining
  perform pg_temp.act_as(anon);
  perform pg_temp.fails('an anonymous upload session cannot join', format('select * from public.join_team_by_code(%L)', code), 'account');
  perform pg_temp.act_as(o);
  select count(*) into n from public.join_team_by_code('000000000000');
  perform pg_temp.ok('a wrong code joins nothing', n = 0);
  select * into r from public.join_team_by_code('  ' || upper(code) || ' ');
  perform pg_temp.ok('a signed-in person joins with the code (capitals and spaces forgiven)', r.area_id = team and r.team = 'Qo''noS Invite' and r.joined);
  perform pg_temp.ok('and is a member now', public.is_team_member(team));
  select * into r from public.join_team_by_code(code);
  perform pg_temp.ok('joining twice changes nothing', r.area_id = team and not r.joined);
  perform pg_temp.fails('a member cannot write the membership table directly', format('insert into public.area_members (area_id, user_id) values (%L, %L)', other, o));
  perform pg_temp.fails('a member cannot reset the link', format('select public.reset_team_invite(%L)', team), 'Only a lead');
  perform pg_temp.act_as(o2);
  select * into r from public.join_team_by_code(code);
  perform pg_temp.ok('a second person joins', r.joined);

  reset role;
  select count(*) into n from public.area_members where area_id = team and user_id in (o, o2) and via_invite and lead_notified_at is null;
  perform pg_temp.ok('both are marked as joined by link, the leads not yet told', n = 2);
  select count(*) into n from public.area_members where area_id = team and user_id = m and not via_invite;
  perform pg_temp.ok('a member from before is not', n = 1);
  select count(*) into n from public.team_applications where id = app and status = 'approved' and outcome_notified_at is not null;
  perform pg_temp.ok('a waiting request to join the same team is answered by it', n = 1);
  select count(*) into n from public.team_applications where id = app2 and status = 'pending';
  perform pg_temp.ok('one that also asked to lead stays for an admin', n = 1);

  -- Resetting
  reset role;
  insert into public.team_join_intents (email, area_id) values ('noted-' || team || '@example.test', team), ('sent-on-' || team || '@example.test', team);
  update public.team_join_intents set used_at = now() where email like 'sent-on-%' and area_id = team;
  set local role authenticated;
  perform pg_temp.act_as(l);
  select count(*) into n from public.team_join_intents;
  perform pg_temp.ok('no session can read the addresses noted on an invite page', n = 0);
  code2 := public.reset_team_invite(team);
  reset role;
  select count(*) into n from public.team_join_intents where area_id = team and used_at is null;
  perform pg_temp.ok('resetting forgets the addresses noted under the old link', n = 0);
  select count(*) into n from public.team_join_intents where area_id = team and used_at is not null;
  perform pg_temp.ok('and keeps a note that already sent someone on, so it cannot be made afresh that day', n = 1);
  set local role authenticated;
  perform pg_temp.act_as(l);
  perform pg_temp.ok('a lead resets the link', code2 ~ '^[a-f0-9]{12}\$' and code2 <> code and public.team_invite_code(team) = code2);
  perform pg_temp.act_as(adm);
  delete from public.area_members where area_id = team and user_id = o;
  perform pg_temp.act_as(o);
  select count(*) into n from public.join_team_by_code(code);
  perform pg_temp.ok('the old link no longer works', n = 0);
  select * into r from public.join_team_by_code(code2);
  perform pg_temp.ok('the new one does', r.joined);
  reset role;
  update public.areas set is_active = false where id = team;
  set local role authenticated;
  perform pg_temp.act_as(o2);
  select count(*) into n from public.join_team_by_code(code2);
  perform pg_temp.ok('no joining a team that is no longer active', n = 0);
  reset role;
end \$\$;

rollback;
SQL
echo "rolled back; nothing was kept"
