-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD — Guest browsing + Explorer ratings + creator name
-- Run this ONCE in the Supabase SQL editor:
-- https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new
-- Safe to re-run (idempotent).
-- ═══════════════════════════════════════════════════════════════════

-- ── 1. Guest browsing: let signed-out visitors read public songs ───
-- (public_songs already runs with security_invoker=off, so it bypasses RLS
-- on the underlying tables — it only needs its own SELECT grant extended.)
grant select on public_songs to anon;

-- Guests also need to read the AUDIO of public songs, not just the listing.
drop policy if exists "read clips of public songs" on audio_clips;
create policy "read clips of public songs" on audio_clips
  for select to authenticated, anon
  using (exists (
    select 1 from song_library s
    where s.id = audio_clips.song_id and s.is_public = true
  ));

-- ── 2. Creator name on songs ─────────────────────────────────────
alter table song_library add column if not exists created_by_name text;

-- ── 3. Ratings ────────────────────────────────────────────────────
create table if not exists song_ratings (
  song_id uuid not null references song_library(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (song_id, user_id)
);
alter table song_ratings enable row level security;

drop policy if exists "anyone can read ratings" on song_ratings;
create policy "anyone can read ratings" on song_ratings
  for select to authenticated, anon using (true);

drop policy if exists "users can rate" on song_ratings;
create policy "users can rate" on song_ratings
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "users can update own rating" on song_ratings;
create policy "users can update own rating" on song_ratings
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "users can delete own rating" on song_ratings;
create policy "users can delete own rating" on song_ratings
  for delete to authenticated
  using (user_id = auth.uid());

-- ── 4. public_songs view: creator name + rating stats ──────────────
drop view if exists public_songs;
create view public_songs
with (security_invoker = off) as
select
  s.id,
  s.title,
  s.song_key,
  s.bpm,
  s.team_id,
  s.category,
  s.cover_image_url,
  s.created_by_name,
  t.name as team_name,
  coalesce(r.avg_rating, 0) as avg_rating,
  coalesce(r.rating_count, 0) as rating_count
from song_library s
join teams t on t.id = s.team_id
left join (
  select song_id, avg(rating)::numeric(3,2) as avg_rating, count(*) as rating_count
  from song_ratings
  group by song_id
) r on r.song_id = s.id
where s.is_public = true;

grant select on public_songs to authenticated, anon;
