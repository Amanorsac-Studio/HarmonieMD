-- HarmonieMD: choir notes (010) + members can no longer promote or approve themselves (011).
-- Paste into the Supabase SQL editor and press Run:
-- https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new
-- Safe to re-run.

-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD — Choir notes (rehearsal sheet per song)
-- Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════

-- One rehearsal sheet per song, stored with the song so every team member (web and
-- desktop) reads the same thing. Shape:
--   {"lead":"","artist":"","rows":[{"sec":"Verse","times":2,"half":false,"parts":"Lead","notes":""}]}
-- Key, BPM, time signature and title stay in the song's own columns.
-- Reading follows song_library's member read policy; writing its MD-only write policy.
alter table song_library add column if not exists choir_notes jsonb;

notify pgrst, 'reload schema';

-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD — Members can no longer promote or approve themselves
-- Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════

-- 001 let every member update their own team_members row (for name, bio, avatar)
-- but a policy can't limit WHICH columns, so any member (even one still waiting for
-- approval) could send { role: 'md', status: 'approved' } for themselves. These two
-- guards close that: only the team's music director can change role, status or team,
-- and anyone else who adds themselves to a team that already has an MD joins as a
-- pending choir member whatever they ask for.

create or replace function public.hmd_guard_member_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;               -- dashboard / service role
  if public.hmd_is_md(old.team_id) then return new; end if;     -- the music director
  if new.role is distinct from old.role
     or new.status is distinct from old.status
     or new.team_id is distinct from old.team_id
     or new.user_id is distinct from old.user_id then
    raise exception 'NOT_ALLOWED: only the music director can change role, approval or team';
  end if;
  return new;
end $$;

drop trigger if exists hmd_guard_member_update on team_members;
create trigger hmd_guard_member_update before update on team_members
  for each row execute function public.hmd_guard_member_update();

create or replace function public.hmd_guard_member_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if public.hmd_is_md(new.team_id) then return new; end if;
  -- the creator of a brand-new team (no MD yet) becomes its MD
  if not exists (select 1 from team_members where team_id = new.team_id and role = 'md') then return new; end if;
  new.role := 'choir';
  new.status := 'pending';
  return new;
end $$;

drop trigger if exists hmd_guard_member_insert on team_members;
create trigger hmd_guard_member_insert before insert on team_members
  for each row execute function public.hmd_guard_member_insert();

notify pgrst, 'reload schema';
