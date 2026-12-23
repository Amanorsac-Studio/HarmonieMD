-- HarmonieMD: apply to live (12). Paste ALL of this into a new query and press Run.
begin;
-- ════════════════════════════════════════════════════════════════════
-- HarmonieMD 020: people in more than one team see each team properly
--
-- The dashboard-made read rules use get_my_team_id(), which gives one team
-- per person. Someone in several teams could be shown one team by the app
-- while the database only let them read another, so join requests were hidden.
-- These add "approved members can read their team" for every team they are in.
-- Nothing is removed and no rows change. Safe to run twice. Needs 008.
-- ════════════════════════════════════════════════════════════════════
drop policy if exists "approved members see everyone in their teams" on team_members;
create policy "approved members see everyone in their teams" on team_members
  for select to authenticated using (public.hmd_is_member(team_id));
drop policy if exists "approved members read their teams' notices" on announcements;
create policy "approved members read their teams' notices" on announcements
  for select to authenticated using (public.hmd_is_member(team_id));
drop policy if exists "approved members read their teams' song roles" on song_assignments;
create policy "approved members read their teams' song roles" on song_assignments
  for select to authenticated using (public.hmd_is_member(team_id));
drop policy if exists "approved members read their teams' attendance" on setlist_attendance;
create policy "approved members read their teams' attendance" on setlist_attendance
  for select to authenticated using (public.hmd_is_member(team_id));
commit;
