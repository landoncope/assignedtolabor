#!/bin/bash
# Checks the database rules behind parental consent for minors (2026-12-18,
# supabase/migrations/20261218100000_parent_consent.sql, 20261218100200_consent_holds_processing.sql
# and 20261218100500_require_age.sql):
# declaring a birth date (an account's stands, an anonymous session's last answer counts,
# under 13 is blocked and nothing kept), who can read what (nobody with a browser reads a
# birth date or a parent's address), the minor stamp on an upload, the lock that holds a
# minor's video for EVERY caller until a parent signs, and the sign / decline / take back /
# expire / "looks under 18" transitions, and the hold that keeps a minor's video from the
# transcription and AI services until a parent has signed.
# Throwaway users inside ONE transaction that is rolled back at the end: nothing is left
# behind, safe against the live project, no captcha changes.
#   scripts/dev/consent-sql-check.sh                                # against the applied schema
#   scripts/dev/consent-sql-check.sh --with-migration <file.sql>    # apply a migration inside the transaction first (may be repeated)
#   scripts/dev/consent-sql-check.sh --with-enforcement             # also apply the "birth date required" one, which production gets after the deploy
set -euo pipefail
cd "$(dirname "$0")/../.."
DBURL=$(grep '^SUPABASE_DB_URL=' .env.local | cut -d= -f2-)
MIG=""; ENF=""
while [ $# -gt 0 ]; do
  case "$1" in
    --with-migration) MIG="$MIG
\\i ${2:?give the migration file}"; shift 2;;
    --with-enforcement) ENF="\\i supabase/migrations/20261218100500_require_age.sql"; shift;;
    *) echo "unknown option: $1" >&2; exit 2;;
  esac
done

psql "$DBURL" -X -q -v ON_ERROR_STOP=1 -P pager=off <<SQL
begin;
$MIG
$ENF
set local client_min_messages = notice;

-- Throwaway people: an adult, a teenager, a child, a lead, someone never asked, an admin, an anonymous session.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, is_anonymous, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', '77777777-7777-4777-8777-777777777771', 'authenticated', 'authenticated', 'consent-sqlcheck-a@example.com',   now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '77777777-7777-4777-8777-777777777772', 'authenticated', 'authenticated', 'consent-sqlcheck-t@example.com',   now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '77777777-7777-4777-8777-777777777773', 'authenticated', 'authenticated', 'consent-sqlcheck-k@example.com',   now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '77777777-7777-4777-8777-777777777774', 'authenticated', 'authenticated', 'consent-sqlcheck-l@example.com',   now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '77777777-7777-4777-8777-777777777775', 'authenticated', 'authenticated', 'consent-sqlcheck-o@example.com',   now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '77777777-7777-4777-8777-777777777776', 'authenticated', 'authenticated', 'consent-sqlcheck-adm@example.com', now(), false, '{}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '77777777-7777-4777-8777-777777777777', 'authenticated', 'authenticated', null,                               null,  true,  '{}', '{}', now(), now());
update public.profiles set role = 'admin' where id = '77777777-7777-4777-8777-777777777776';
update public.profiles set is_anonymous = true where id = '77777777-7777-4777-8777-777777777777';

create function pg_temp.act_as(uid uuid) returns void language plpgsql as \$\$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', uid::text, true);
end \$\$;
create function pg_temp.nobody() returns void language plpgsql as \$\$
begin
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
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
  a uuid := '77777777-7777-4777-8777-777777777771'; t uuid := '77777777-7777-4777-8777-777777777772'; k uuid := '77777777-7777-4777-8777-777777777773';
  l uuid := '77777777-7777-4777-8777-777777777774'; o uuid := '77777777-7777-4777-8777-777777777775'; adm uuid := '77777777-7777-4777-8777-777777777776';
  an uuid := '77777777-7777-4777-8777-777777777777';
  adult_born date := (current_date - interval '30 years')::date;
  teen_born date := (current_date - interval '16 years')::date;
  child_born date := (current_date - interval '10 years')::date;
  enforced boolean := position('Reload this page' in (select prosrc from pg_proc where proname = 'guard_video_insert' and pronamespace = 'public'::regnamespace)) > 0;
  team uuid; va uuid; vt uuid; vt2 uuid; vt3 uuid; vt4 uuid; vt5 uuid; vt6 uuid; vo uuid; out text; j jsonb; n int; nonce1 text;
  v public.videos%rowtype; c public.video_consents%rowtype; ua public.uploader_ages%rowtype;
begin
  insert into public.areas (name, language, sort_order) values ('Qo''noS Consent', 'Klingon', 999) returning id into team;
  insert into public.area_managers (area_id, user_id, notified_at) values (team, l, now());
  raise notice 'INFO  the "birth date required" rule is %', case when enforced then 'ON' else 'off (uploads with no age on file still go in)' end;

  -- Declaring a birth date
  set local role authenticated;
  perform pg_temp.act_as(a);
  perform pg_temp.ok('someone never asked has no age on file', public.my_age_status() = 'unknown');
  perform pg_temp.ok('an adult birth date answers adult', public.declare_birth_date(adult_born) = 'adult' and public.my_age_status() = 'adult');
  perform pg_temp.fails('a date in the future is refused', format('select public.declare_birth_date(%L)', current_date + 1), 'does not look right');
  perform pg_temp.fails('a date 130 years back is refused', format('select public.declare_birth_date(%L)', (current_date - interval '130 years')::date), 'does not look right');
  perform pg_temp.fails('a person cannot read the table of birth dates, not even their own row', 'select count(*) from public.uploader_ages', 'permission denied');
  perform pg_temp.act_as(t);
  perform pg_temp.ok('a birth date 16 years back answers minor', public.declare_birth_date(teen_born) = 'minor' and public.my_age_status() = 'minor');
  perform pg_temp.ok('an account''s date stands: asking again with an adult date is still a minor', public.declare_birth_date(adult_born) = 'minor' and public.my_age_status() = 'minor');
  perform pg_temp.act_as(an);
  perform pg_temp.ok('an anonymous session is taken at its last answer (minor, then adult)', public.declare_birth_date(teen_born) = 'minor' and public.declare_birth_date(adult_born) = 'adult');
  perform pg_temp.act_as(k);
  perform pg_temp.ok('a birth date 10 years back answers under13', public.declare_birth_date(child_born) = 'under13' and public.my_age_status() = 'under13');
  perform pg_temp.ok('and going back with an adult date does not get past it', public.declare_birth_date(adult_born) = 'under13');
  perform pg_temp.fails('their upload is refused by the database too', format('insert into public.videos (user_id, area_id, storage_path) values (%L, %L, %L)', k, team, k::text || '/k.mp4'), '13 or older');
  reset role;
  select * into ua from public.uploader_ages where user_id = k;
  perform pg_temp.ok('for an under-13 answer no birth date is kept, only a 24-hour block', ua.birth_date is null and ua.blocked_until > now() + interval '23 hours' and ua.blocked_until < now() + interval '25 hours');
  select * into ua from public.uploader_ages where user_id = t;
  perform pg_temp.ok('the teenager''s row still holds the first date', ua.birth_date = teen_born);

  -- What an upload carries
  set local role authenticated;
  perform pg_temp.act_as(a);
  insert into public.videos (user_id, area_id, storage_path, uploader_instagram, release_version) values (a, team, a::text || '/a.mp4', 'adult.account', '2026-12-18') returning id into va;
  select * into v from public.videos where id = va;
  perform pg_temp.ok('an adult''s upload: not a minor''s, nothing to ask a parent, the declaration''s time on the row, the handle kept', not v.minor and v.parent_consent is null and v.age_declared_at is not null and v.uploader_instagram = 'adult.account');
  perform pg_temp.ok('and it is open to the caption sweep at once', v.caption_state is null);
  perform pg_temp.act_as(t);
  insert into public.videos (user_id, area_id, storage_path, uploader_name, uploader_instagram, release_version, minor, parent_consent, parent_signed_name, status)
    values (t, team, t::text || '/t.mp4', 'Tess', 'teen.account', '2026-12-18', false, 'signed', 'Forged Parent', 'approved') returning id into vt;
  select * into v from public.videos where id = vt;
  perform pg_temp.ok('a teenager''s upload is stamped a minor''s, waiting for a parent, whatever the browser sent', v.minor and v.parent_consent = 'needed' and v.parent_signed_name is null and v.status = 'pending');
  perform pg_temp.ok('and carries no personal Instagram handle', v.uploader_instagram is null);
  perform pg_temp.ok('it is held back from the transcription and AI services until a parent agrees', v.caption_state = 'skipped' and v.caption_error like 'Waiting for a parent%');
  insert into public.videos (user_id, area_id, storage_path, uploader_name) values (t, team, t::text || '/t2.mp4', 'Tess') returning id into vt2;
  insert into public.videos (user_id, area_id, storage_path, uploader_name) values (t, team, t::text || '/t3.mp4', 'Tess') returning id into vt3;
  insert into public.videos (user_id, area_id, storage_path, uploader_name) values (t, team, t::text || '/t4.mp4', 'Tess') returning id into vt4;
  insert into public.videos (user_id, area_id, storage_path, uploader_name) values (t, team, t::text || '/t5.mp4', 'Tess') returning id into vt5;
  insert into public.videos (user_id, area_id, storage_path, uploader_name) values (t, team, t::text || '/t6.mp4', 'Tess') returning id into vt6;
  perform pg_temp.fails('the teenager cannot read the consent records', 'select count(*) from public.video_consents', 'permission denied');
  perform pg_temp.act_as(o);
  if enforced then
    perform pg_temp.fails('an upload with no birth date on file is refused', format('insert into public.videos (user_id, area_id, storage_path) values (%L, %L, %L)', o, team, o::text || '/o.mp4'), 'date of birth');
    reset role; perform pg_temp.nobody();
    insert into public.videos (user_id, area_id, storage_path, status) values (o, team, o::text || '/o.mp4', 'pending') returning id into vo;
  else
    insert into public.videos (user_id, area_id, storage_path) values (o, team, o::text || '/o.mp4') returning id into vo;
    select * into v from public.videos where id = vo;
    perform pg_temp.ok('an upload with no birth date on file still goes in for now, as an adult''s with no declaration', not v.minor and v.parent_consent is null and v.age_declared_at is null);
  end if;
  reset role; perform pg_temp.nobody();
  select * into c from public.video_consents where video_id = va;
  perform pg_temp.ok('the adult''s upload has its private record of the birth date declared', c.birth_date = adult_born and c.status is null and c.declared_by = a);
  select * into c from public.video_consents where video_id = vt;
  perform pg_temp.ok('so has the teenager''s, marked as needing a parent', c.birth_date = teen_born and c.status = 'needed');
  perform pg_temp.ok('a video sent without a declaration has no record', not exists (select 1 from public.video_consents where video_id = vo));
  if enforced then
    update public.uploader_ages set declared_at = now() - interval '7 hours' where user_id = an;
    set local role authenticated;
    perform pg_temp.act_as(an);
    perform pg_temp.fails('an anonymous session''s declaration from seven hours ago is not accepted', format('insert into public.videos (user_id, storage_path) values (%L, %L)', an, an::text || '/an.mp4'), 'date of birth');
    reset role; perform pg_temp.nobody();
  end if;

  -- The lock, for every caller
  set local role authenticated;
  perform pg_temp.act_as(t);
  update public.videos set parent_consent = 'signed', minor = false, uploader_name = 'Tessa' where id = vt;
  select * into v from public.videos where id = vt;
  perform pg_temp.ok('the uploader can fix their name but not the consent state', v.uploader_name = 'Tessa' and v.minor and v.parent_consent = 'needed');
  perform pg_temp.act_as(l);
  perform pg_temp.ok('the lead sees the video and its state', (select count(*) from public.videos where id = vt and minor and parent_consent = 'needed') = 1);
  perform pg_temp.fails('the lead cannot read the consent records (birth date, parent''s address)', 'select count(*) from public.video_consents', 'permission denied');
  perform pg_temp.fails('the lead cannot approve it', format('update public.videos set status = ''approved'' where id = %L', vt), 'waiting for a parent');
  perform pg_temp.fails('nor queue it for Instagram', format('update public.videos set publish_state = ''queued'' where id = %L', vt), 'waiting for a parent');
  perform pg_temp.fails('nor write the consent state and approve in one go', format('update public.videos set parent_consent = ''signed'', minor = false, status = ''approved'' where id = %L', vt), 'waiting for a parent');
  update public.videos set parent_consent = 'signed', rejection_note = 'x' where id = vt;
  select * into v from public.videos where id = vt;
  perform pg_temp.ok('a lead''s direct write to the consent state changes nothing', v.parent_consent = 'needed' and v.rejection_note = 'x');
  perform pg_temp.act_as(adm);
  perform pg_temp.fails('an admin cannot approve it either', format('update public.videos set status = ''approved'' where id = %L', vt), 'waiting for a parent');
  perform pg_temp.fails('nobody with a browser can call the signing function', 'select public.consent_sign(''x'', ''A Parent'', ''2026-12-18'')', 'permission denied');
  perform pg_temp.fails('nor the one that prepares the email', format('select public.consent_prepare(%L, %L, ''P'', ''p@example.com'', ''n'', ''h'')', vt, t), 'permission denied');
  perform pg_temp.fails('nor the one that gives a reserved send back', format('select public.consent_release(%L)', vt), 'permission denied');
  reset role;
  perform pg_temp.nobody();
  perform pg_temp.fails('the server (service role, crons) cannot approve it', format('update public.videos set status = ''approved'' where id = %L', vt), 'waiting for a parent');
  perform pg_temp.fails('nor mark it posted', format('update public.videos set status = ''posted'' where id = %L', vt), 'waiting for a parent');
  perform pg_temp.fails('nor insert a minor''s video already approved', format('insert into public.videos (user_id, storage_path, status, minor, parent_consent) values (%L, ''x/y.mp4'', ''approved'', true, ''sent'')', t), 'waiting for a parent');

  -- Asking the parent
  perform pg_temp.ok('asking for someone else''s video is refused', public.consent_prepare(vt, a, 'Pat Parent', 'pat@example.com', 'n1', 'h1')->>'code' = 'not_yours');
  perform pg_temp.ok('asking for an adult''s video is refused', public.consent_prepare(va, a, 'Pat Parent', 'pat@example.com', 'n1', 'h1')->>'code' = 'not_waiting');
  perform pg_temp.ok('something that is not an address is refused', public.consent_prepare(vt, t, 'Pat Parent', 'not an address', 'n1', 'h1')->>'code' = 'bad_email');
  perform pg_temp.ok('the uploader''s own address is refused', public.consent_prepare(vt, t, 'Pat Parent', ' Consent-SQLcheck-T@example.com ', 'n1', 'h1')->>'code' = 'own_email');
  j := public.consent_prepare(vt, t, '  Pat Parent ', ' Pat@Example.com ', 'n1', 'h1');
  perform pg_temp.ok('a parent''s address is stored tidied, with the link''s token', j->>'code' = 'ok' and j->>'nonce' = 'n1' and j->>'email' = 'pat@example.com' and j->>'name' = 'Pat Parent' and (j->>'sends')::int = 0);
  select * into v from public.videos where id = vt;
  perform pg_temp.ok('until the email is out the video still says "needed"', v.parent_consent = 'needed' and v.parent_asked_at is null);
  perform public.consent_mark_sent(vt);
  select * into v from public.videos where id = vt; select * into c from public.video_consents where video_id = vt;
  perform pg_temp.ok('once sent: the state, the day asked, one send counted', v.parent_consent = 'sent' and v.parent_asked_at is not null and c.status = 'sent' and c.sends = 1 and c.first_sent_at is not null);
  perform pg_temp.ok('a second send inside a minute is refused', public.consent_prepare(vt, t, null, '', 'n2', 'h2')->>'code' = 'too_soon');
  update public.video_consents set sent_at = now() - interval '2 minutes' where video_id = vt;
  j := public.consent_prepare(vt, t, null, '', 'n2', 'h2');
  perform pg_temp.ok('"send it again" keeps the address and the same link', j->>'code' = 'ok' and j->>'nonce' = 'n1' and j->>'email' = 'pat@example.com');
  perform public.consent_mark_sent(vt);
  update public.video_consents set sent_at = now() - interval '2 minutes' where video_id = vt;
  j := public.consent_prepare(vt, t, 'Sam Guardian', 'sam@example.com', 'n3', 'h3');
  perform pg_temp.ok('a different address gets a new link, and the old one stops working', j->>'code' = 'ok' and j->>'nonce' = 'n3' and not exists (select 1 from public.video_consents where token_hash = 'h1'));
  perform public.consent_mark_sent(vt);
  update public.video_consents set sent_at = now() - interval '2 minutes' where video_id = vt;
  perform pg_temp.ok('after three sends for one video, no more', public.consent_prepare(vt, t, null, '', 'n4', 'h4')->>'code' = 'too_many');

  -- A send is reserved before the email goes, so requests made at the same moment cannot each pass the limits
  j := public.consent_prepare(vt2, t, 'Pat Parent', 'pat@example.com', 'n5', 'h5');
  select * into c from public.video_consents where video_id = vt2;
  perform pg_temp.ok('asking reserves the send before any email goes', j->>'code' = 'ok' and c.asking_at is not null and c.sends = 0);
  perform pg_temp.ok('so a second request for that video at the same moment is refused', public.consent_prepare(vt2, t, null, '', 'n5b', 'h5b')->>'code' = 'too_soon');
  perform public.consent_release(vt2);
  perform pg_temp.ok('a send the mail service refused is given back: asked again at once, and none of the three is spent', public.consent_prepare(vt2, t, null, '', 'n5c', 'h5c')->>'code' = 'ok' and (select sends from public.video_consents where video_id = vt2) = 0);
  update public.video_consents set sends = 5 where video_id = vt;
  perform pg_temp.ok('one on its way counts toward the uploader''s six a day, whichever video the next is for', public.consent_prepare(vt3, t, 'Pat Parent', 'pat@example.com', 'n6', 'h6')->>'code' = 'day_limit');
  perform public.consent_release(vt2);
  perform pg_temp.ok('and without it there is room for one more', public.consent_prepare(vt3, t, 'Pat Parent', 'pat@example.com', 'n6', 'h6')->>'code' = 'ok');
  perform public.consent_release(vt3);
  update public.video_consents set sends = 3, sent_at = now() - interval '2 days' where video_id = vt;
  update public.video_consents set sends = 30, sent_at = now() where video_id = va;
  perform pg_temp.ok('thirty in an hour across the whole site and the next is told to wait', public.consent_prepare(vt3, t, 'Pat Parent', 'pat@example.com', 'n6', 'h6')->>'code' = 'busy');
  update public.video_consents set sends = 0, sent_at = null where video_id = va;

  -- The parent signs
  perform pg_temp.ok('a link nobody issued finds nothing', public.consent_sign('h1', 'Pat Parent', '2026-12-18') = 'not_found');
  perform pg_temp.ok('a name is required', public.consent_sign('h3', ' ', '2026-12-18') = 'name');
  update public.videos set managers_notified_at = now() where id = vt;
  perform pg_temp.ok('the parent agrees', public.consent_sign('h3', ' Sam Guardian ', '2026-12-18', '203.0.113.7', 'TestAgent/1.0') = 'ok');
  select * into v from public.videos where id = vt; select * into c from public.video_consents where video_id = vt;
  perform pg_temp.ok('the video row says who signed and when, and the leads'' email will count it now', v.parent_consent = 'signed' and v.parent_signed_name = 'Sam Guardian' and v.parent_signed_at > now() - interval '1 minute' and v.managers_notified_at is null and v.status = 'pending');
  perform pg_temp.ok('and the caption sweep may take it now', v.caption_state is null and v.caption_error is null);
  perform pg_temp.ok('the private record keeps the name, the wording agreed to, and where it came from', c.status = 'signed' and c.signed_name = 'Sam Guardian' and c.release_version = '2026-12-18' and c.signed_ip = '203.0.113.7' and c.parent_email = 'sam@example.com');
  perform pg_temp.ok('signing twice changes nothing', public.consent_sign('h3', 'Someone Else', '2026-12-18') = 'signed' and (select parent_signed_name from public.videos where id = vt) = 'Sam Guardian');
  set local role authenticated;
  perform pg_temp.act_as(l);
  update public.videos set status = 'approved', reviewed_by = l, reviewed_at = now() where id = vt;
  perform pg_temp.ok('now the lead can approve it', (select status from public.videos where id = vt) = 'approved');
  reset role; perform pg_temp.nobody();

  -- The parent takes a yes back before it is posted
  perform pg_temp.ok('a parent who agreed can take it back before the post', public.consent_decline('h3') = 'declined');
  select * into v from public.videos where id = vt; select * into c from public.video_consents where video_id = vt;
  perform pg_temp.ok('the video is withdrawn and the address forgotten', v.status = 'rejected' and v.parent_consent = 'declined' and v.removal_requested_at is not null and v.publish_state is null and c.status = 'declined' and c.revoked_at is not null and c.parent_email is null);

  -- The parent says no
  perform public.consent_prepare(vt2, t, 'Pat Parent', 'pat@example.com', 'n5', 'h5');
  perform public.consent_mark_sent(vt2);
  update public.videos set thumbnail = 'data:image/jpeg;base64,AAAA' where id = vt2;
  perform pg_temp.ok('the parent says no', public.consent_decline('h5') = 'declined');
  perform pg_temp.ok('and no picture of the child is kept: the still frame goes with the files', (select thumbnail is null and transcript is null and ai_summary is null and caption_state = 'skipped' and ai_review_state = 'skipped' from public.videos where id = vt2));
  select * into v from public.videos where id = vt2; select * into c from public.video_consents where video_id = vt2;
  perform pg_temp.ok('the video is withdrawn like an uploader''s own: not selected, its own note, no "not selected" email', v.status = 'rejected' and v.parent_consent = 'declined' and v.rejection_note like 'A parent or guardian did not give permission%' and v.removal_requested_at is not null and v.removed_at is not null and v.uploader_notified_status = 'rejected');
  perform pg_temp.ok('and the parent''s address is not kept', c.status = 'declined' and c.parent_email is null);
  perform pg_temp.ok('the link then says it is closed', public.consent_sign('h5', 'Pat Parent', '2026-12-18') = 'declined' and public.consent_decline('h5') = 'closed');
  set local role authenticated;
  perform pg_temp.act_as(l);
  perform pg_temp.fails('a lead cannot approve it afterwards', format('update public.videos set status = ''approved'' where id = %L', vt2), 'waiting for a parent');
  reset role; perform pg_temp.nobody();

  -- A yes taken back after the post
  perform public.consent_prepare(vt3, t, 'Pat Parent', 'pat@example.com', 'n6', 'h6');
  perform public.consent_mark_sent(vt3);
  perform public.consent_sign('h6', 'Pat Parent', '2026-12-18');
  update public.videos set status = 'approved' where id = vt3;
  update public.videos set publish_state = 'queued' where id = vt3;
  perform pg_temp.ok('while it is on its way to Instagram the parent is asked to wait', public.consent_decline('h6') = 'busy');
  update public.videos set status = 'posted', posted_at = now(), publish_state = 'published', post_url = 'https://example.com/reel', uploader_notified_status = 'posted' where id = vt3;
  perform pg_temp.ok('after the post it becomes a request to the team''s leads', public.consent_decline('h6') = 'takedown');
  select * into v from public.videos where id = vt3;
  perform pg_temp.ok('recorded like the uploader''s own request, with the reason', v.status = 'posted' and v.removal_requested_at is not null and v.removed_at is null and v.removal_reason like 'A parent or guardian withdrew%' and v.parent_consent = 'signed');

  -- Nobody answers
  perform pg_temp.ok('an adult''s video never expires for want of a parent', public.consent_expire(va) = false);
  perform public.consent_prepare(vt4, t, 'Pat Parent', 'pat@example.com', 'n7', 'h7');
  perform public.consent_mark_sent(vt4);
  perform pg_temp.ok('a video nobody answered for is withdrawn', public.consent_expire(vt4) = true);
  select * into v from public.videos where id = vt4; select * into c from public.video_consents where video_id = vt4;
  perform pg_temp.ok('with its own state and note, the address and the link gone', v.status = 'rejected' and v.parent_consent = 'expired' and v.rejection_note like 'No parent or guardian%' and v.removal_requested_at is not null and c.status = 'expired' and c.parent_email is null and c.token_hash is null);
  perform pg_temp.ok('expiring twice does nothing', public.consent_expire(vt4) = false);

  -- The uploader withdraws a video that is waiting
  perform public.consent_prepare(vt5, t, 'Pat Parent', 'pat@example.com', 'n8', 'h8');
  perform public.consent_mark_sent(vt5);
  set local role authenticated;
  perform pg_temp.act_as(t);
  perform pg_temp.ok('the teenager can still take their own video back', public.request_video_removal(vt5, null) = 'withdrawn');
  reset role; perform pg_temp.nobody();
  select * into c from public.video_consents where video_id = vt5;
  perform pg_temp.ok('which forgets the parent''s address and kills the link', c.parent_email is null and c.token_hash is null and public.consent_sign('h8', 'Pat Parent', '2026-12-18') = 'not_found');

  -- A lead's door: "this person looks under 18"
  set local role authenticated;
  perform pg_temp.act_as(o);
  perform pg_temp.fails('someone who does not lead the team cannot hold a video for a parent', format('select public.consent_flag(%L)', va), 'not allowed');
  perform pg_temp.act_as(l);
  perform pg_temp.ok('the lead can: an adult''s pending video moves to waiting for a parent', public.consent_flag(va) = 'flagged');
  select * into v from public.videos where id = va;
  perform pg_temp.ok('and is locked like any minor''s, held from the caption sweep if that had not started', v.minor and v.parent_consent = 'needed' and v.caption_state = 'skipped');
  perform pg_temp.fails('so it cannot be approved', format('update public.videos set status = ''approved'' where id = %L', va), 'waiting for a parent');
  out := public.consent_unflag(va);
  select * into v from public.videos where id = va;
  perform pg_temp.ok('the lead can undo it, which lifts the hold', out = 'cleared' and not v.minor and v.parent_consent is null and v.caption_state is null);
  reset role; perform pg_temp.nobody();
  update public.videos set publish_state = 'failed', publish_error = 'Instagram refused it' where id = va;
  set local role authenticated;
  perform pg_temp.act_as(l);
  out := public.consent_flag(va);
  select * into v from public.videos where id = va;
  perform pg_temp.ok('a video back in review with a failed post''s leftovers can still be held, and the leftovers go', out = 'flagged' and v.minor and v.publish_state is null and v.publish_error is null);
  out := public.consent_unflag(va);
  reset role; perform pg_temp.nobody();
  update public.videos set publish_state = 'queued' where id = va;
  set local role authenticated;
  perform pg_temp.act_as(l);
  perform pg_temp.fails('one on its way to Instagram cannot be held', format('select public.consent_flag(%L)', va), 'being posted right now');
  reset role; perform pg_temp.nobody();
  update public.videos set publish_state = null where id = va;
  set local role authenticated;
  perform pg_temp.act_as(l);
  update public.videos set status = 'approved' where id = va;
  perform pg_temp.ok('and then approve as usual', (select status from public.videos where id = va) = 'approved');
  perform pg_temp.fails('an approved video cannot be held any more', format('select public.consent_flag(%L)', va), 'still waiting for review');
  perform pg_temp.fails('a birth date the uploader gave themselves is not a lead''s to overrule', format('select public.consent_unflag(%L)', vt6), 'not something a team lead can change');
  perform pg_temp.ok('undoing a hold that was never placed does nothing', public.consent_unflag(vo) = 'nothing');
  reset role; perform pg_temp.nobody();
  select count(*) into n from public.video_consents where video_id = va and birth_date = adult_born and status is null and flagged_at is null;
  perform pg_temp.ok('the undone hold leaves the adult''s record as it was', n = 1);

end \$\$;

rollback;
SQL
echo "rolled back; nothing was kept"
