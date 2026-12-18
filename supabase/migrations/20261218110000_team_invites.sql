-- Team invite links (2026-12-18, Travis): "a sharable link that had someone create an
-- account and it would automatically assign them to the correct team."
--
-- One link per team, assignedtolabor.org/join/<code>. Anyone on the team can copy it;
-- whoever opens it and signs in with a real account is on the team at once, with no
-- request and no approval. A lead (or an admin) can reset it, which ends the old link.
--
-- The code is NOT a column of `areas`: every visitor can read that table (the upload
-- flow lists the teams), and the code is what lets a stranger in.

create table public.team_invites (
  area_id    uuid primary key references public.areas(id) on delete cascade,
  code       text not null unique check (code ~ '^[a-f0-9]{12}$'),
  created_at timestamptz not null default now(),
  reset_at   timestamptz,
  reset_by   uuid references public.profiles(id) on delete set null
);
alter table public.team_invites enable row level security;
-- No policies: a browser never reads this table. The functions below hand the code to
-- people on the team, and the join page looks a code up with the service role.

-- How a person came to be on the team, and whether the leads have been told.
alter table public.area_members
  add column via_invite boolean not null default false,
  add column lead_notified_at timestamptz;

-- The team's code for someone on it (member, lead or admin), made on first use.
create or replace function public.team_invite_code(aid uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if auth.uid() is null or not public.is_team_member(aid) then return null; end if;
  if not exists (select 1 from public.areas where id = aid and is_active) then return null; end if;
  select code into c from public.team_invites where area_id = aid;
  if c is null then
    insert into public.team_invites (area_id, code)
    values (aid, substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
    on conflict (area_id) do nothing;
    select code into c from public.team_invites where area_id = aid;
  end if;
  return c;
end $$;

-- A new code, which ends every link shared before. Leads of the team and admins.
create or replace function public.reset_team_invite(aid uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
begin
  if auth.uid() is null or not public.can_manage_area(aid) then
    raise exception 'Only a lead of this team can reset its invite link';
  end if;
  insert into public.team_invites (area_id, code, reset_at, reset_by) values (aid, c, now(), auth.uid())
  on conflict (area_id) do update set code = excluded.code, reset_at = now(), reset_by = auth.uid();
  return c;
end $$;

-- Joining with a code. A real account only (an anonymous upload session signs in first).
-- No row comes back when the code is not a live one. `joined` is false for someone who
-- was on the team already.
create or replace function public.join_team_by_code(invite text)
returns table (area_id uuid, team text, joined boolean)
language plpgsql security definer set search_path = public as $$
declare
  aid uuid; tname text; n integer; me uuid := auth.uid(); anon boolean;
begin
  if me is null then raise exception 'Sign in first'; end if;
  select p.is_anonymous into anon from public.profiles p where p.id = me;
  if coalesce(anon, true) then raise exception 'Sign in with an account first'; end if;
  select i.area_id, a.name into aid, tname
    from public.team_invites i join public.areas a on a.id = i.area_id
   where i.code = lower(btrim(coalesce(invite, ''))) and a.is_active;
  if aid is null then return; end if;
  insert into public.area_members (area_id, user_id, via_invite) values (aid, me, true)
  on conflict do nothing;
  get diagnostics n = row_count;
  -- A plain request to join the same team that was still waiting is answered by this.
  -- One that also asked to lead stays for an admin to decide.
  update public.team_applications t
     set status = 'approved', decided_at = now(), decision_note = 'Joined through the team''s invite link.',
         notified_at = coalesce(t.notified_at, now()), outcome_notified_at = coalesce(t.outcome_notified_at, now())
   where t.user_id = me and t.kind = 'join' and t.area_id = aid and t.status = 'pending' and not t.wants_lead;
  return query select aid, tname, n > 0;
end $$;

revoke all on function public.team_invite_code(uuid) from public;
revoke all on function public.reset_team_invite(uuid) from public;
revoke all on function public.join_team_by_code(text) from public;
grant execute on function public.team_invite_code(uuid) to authenticated;
grant execute on function public.reset_team_invite(uuid) to authenticated;
grant execute on function public.join_team_by_code(text) to authenticated;
