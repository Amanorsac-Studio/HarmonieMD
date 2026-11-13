-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD — Explorer (public songs) + Plan tiers
-- Run this ONCE in the Supabase SQL editor:
-- https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new
-- Safe to re-run (idempotent).
-- ═══════════════════════════════════════════════════════════════════

-- ── 1. EXPLORER: public songs ──────────────────────────────────────

-- Songs can be marked public by their team's MD
alter table song_library add column if not exists is_public boolean not null default false;

-- Safe public catalog view: exposes ONLY safe columns (never join codes).
-- security_invoker=off so any signed-in user can read it regardless of team RLS.
drop view if exists public_songs;
create view public_songs
with (security_invoker = off) as
select
  s.id,
  s.title,
  s.song_key,
  s.bpm,
  s.team_id,
  t.name as team_name
from song_library s
join teams t on t.id = s.team_id
where s.is_public = true;

grant select on public_songs to authenticated;

-- Any signed-in user may read the audio clips of public songs (needed to play them)
drop policy if exists "read clips of public songs" on audio_clips;
create policy "read clips of public songs" on audio_clips
  for select to authenticated
  using (exists (
    select 1 from song_library s
    where s.id = audio_clips.song_id and s.is_public = true
  ));

-- ── 2. PLAN TIERS: free (5) / pro $29 (15) / team $49 (30) ────────

alter table teams add column if not exists plan text not null default 'free';
alter table teams add column if not exists stripe_customer_id text;
alter table teams add column if not exists stripe_subscription_id text;

-- Hard enforcement in the database (the app also checks, but this makes the
-- limit impossible to bypass): a team cannot have more APPROVED members than
-- its plan allows.
create or replace function enforce_member_limit() returns trigger
language plpgsql security definer as $$
declare
  cap int;
  cnt int;
  team_plan text;
begin
  if (tg_op = 'INSERT' and new.status = 'approved')
     or (tg_op = 'UPDATE' and new.status = 'approved' and old.status is distinct from 'approved') then
    select plan into team_plan from teams where id = new.team_id;
    cap := case coalesce(team_plan, 'free')
      when 'pro'  then 15
      when 'team' then 30
      else 5
    end;
    select count(*) into cnt from team_members
      where team_id = new.team_id and status = 'approved';
    if cnt >= cap then
      raise exception 'MEMBER_LIMIT_REACHED plan=% cap=%', coalesce(team_plan, 'free'), cap;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists member_limit_trigger on team_members;
create trigger member_limit_trigger
  before insert or update on team_members
  for each row execute function enforce_member_limit();
