-- HarmonieMD: positions for each service (013).
-- Paste into the SQL editor and press Run:
-- https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new
-- Safe to re-run.

-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD — Positions: who plays or sings what at each service
-- Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════

-- One line of free text per person per service: "Keys", "Soprano", "Worship leader",
-- "Drums, BGV". The music director sets it; the member sees it with their invitation.
alter table setlist_attendance add column if not exists position text;

-- Members may update their own row (to confirm or decline), but a policy can't limit
-- WHICH columns, so this guard keeps everything except the answer in the MD's hands.
create or replace function public.hmd_guard_attendance_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;               -- dashboard / service role
  if public.hmd_is_md(old.team_id) then return new; end if;     -- the music director
  if new.position is distinct from old.position
     or new.member_id is distinct from old.member_id
     or new.setlist_id is distinct from old.setlist_id
     or new.team_id is distinct from old.team_id then
    raise exception 'NOT_ALLOWED: only the music director can change positions';
  end if;
  return new;
end $$;

drop trigger if exists hmd_guard_attendance_update on setlist_attendance;
create trigger hmd_guard_attendance_update before update on setlist_attendance
  for each row execute function public.hmd_guard_attendance_update();

notify pgrst, 'reload schema';
