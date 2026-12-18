-- Invite links, the email path (2026-12-18). Someone who opens a team's invite link and
-- asks for a sign-in link by email often opens that email in another browser (a mail
-- app's own), and the sign-in link of Supabase's template lands on the dashboard, not
-- back on the invite. So the invite page notes which team the typed address was
-- invited to, and the dashboard sends that person on to finish joining.
--
-- A row means only "this address was typed on this team's invite page a short while
-- ago". It is written and read by the server (service role); it is used for two hours.

create table public.team_join_intents (
  email      text not null check (email = lower(email)),
  area_id    uuid not null references public.areas(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (email, area_id)
);
alter table public.team_join_intents enable row level security;
-- No policies: a browser never reads or writes this table.
