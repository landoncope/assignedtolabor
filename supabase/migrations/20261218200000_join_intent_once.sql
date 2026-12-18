-- Invite links, tightened the day they shipped (2026-12-18, after an independent read
-- of the code).
--
-- The note that an address was typed on a team's invite page (team_join_intents) did two
-- things: it sent that person from their dashboard on to the invite page, and it joined
-- them there without a tap. But anyone holding a team's link could type SOMEONE ELSE'S
-- address, and that person was on the team the next time they opened their dashboard:
-- not their choice, their next upload defaulted to that team, and a lead of it could
-- read their profile. Now the note only forwards, once, and the person taps Join
-- themselves (the app's side is src/lib/join-intents.ts and src/app/join). Here:
--   * used_at: when the note sent someone on. A used note forwards nobody again, and the
--     same address cannot be noted for the same team again for a day, so a script cannot
--     keep bouncing a person off their dashboard.
--   * resetting a team's link forgets the unused notes made under the old one. Until now
--     someone about to be removed could note their own address and be sent on to the NEW
--     link after the reset.
alter table public.team_join_intents add column if not exists used_at timestamptz;

create or replace function public.reset_team_invite(aid uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
begin
  if auth.uid() is null or not public.can_manage_area(aid) then
    raise exception 'Only a lead of this team can reset its invite link';
  end if;
  insert into public.team_invites (area_id, code, reset_at, reset_by) values (aid, c, now(), auth.uid())
  on conflict (area_id) do update set code = excluded.code, reset_at = now(), reset_by = auth.uid();
  delete from public.team_join_intents where area_id = aid and used_at is null;
  return c;
end $$;
