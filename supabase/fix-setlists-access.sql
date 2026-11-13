-- HarmonieMD: close public read access to setlists.
-- On the live project, anyone without signing in could read every setlist (titles, dates, MD notes).
-- This is only section 1 of migrations/006_security_hardening.sql: it removes every policy on
-- setlists and puts back 'approved team members read, the MD writes'. Nothing else is touched.
-- Paste into https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new and press Run. Safe to re-run.

do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname='public' and tablename='setlists' loop
    execute format('drop policy %I on public.setlists', pol.policyname);
  end loop;
end $$;
alter table setlists enable row level security;

create policy "team members can read setlists" on setlists
  for select to authenticated
  using (exists (
    select 1 from team_members
    where team_members.team_id = setlists.team_id
    and team_members.user_id = auth.uid()
    and team_members.status = 'approved'
  ));

create policy "MDs manage setlists" on setlists
  for all to authenticated
  using (exists (
    select 1 from team_members
    where team_members.team_id = setlists.team_id
    and team_members.user_id = auth.uid()
    and team_members.role = 'md'
    and team_members.status = 'approved'
  ))
  with check (exists (
    select 1 from team_members
    where team_members.team_id = setlists.team_id
    and team_members.user_id = auth.uid()
    and team_members.role = 'md'
    and team_members.status = 'approved'
  ));

notify pgrst, 'reload schema';
