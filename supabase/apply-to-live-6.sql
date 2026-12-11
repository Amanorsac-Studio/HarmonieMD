-- HarmonieMD: security fixes before the public launch (014).
-- RUN THIS ONLY AFTER the new web app is live (its join screen uses hmd_find_team).
-- Paste into the SQL editor and press Run:
-- https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new
-- Safe to re-run.

-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD — Security fixes before the public launch
-- Safe to re-run. Run AFTER the web app with the new join flow is live
-- (the join screen now calls hmd_find_team instead of reading teams).
-- ═══════════════════════════════════════════════════════════════════

-- ── 1. Memberships can't move between teams ─────────────────────────
-- 011 let the MD of ANY team change their own row, including team_id, so an MD
-- of a team they created could move themselves into another church's team as an
-- approved MD. Now nobody (but the dashboard / service role) changes team_id or
-- user_id, and only the MD of the row's own team changes role or approval.
create or replace function public.hmd_guard_member_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;               -- dashboard / service role
  if new.team_id is distinct from old.team_id or new.user_id is distinct from old.user_id then
    raise exception 'NOT_ALLOWED: a membership cannot move to another team or person';
  end if;
  if public.hmd_is_md(old.team_id) then return new; end if;     -- this team's music director
  if new.role is distinct from old.role or new.status is distinct from old.status then
    raise exception 'NOT_ALLOWED: only the music director can change role or approval';
  end if;
  return new;
end $$;

-- The MD approves, changes and removes members (stated here so it no longer
-- depends on a rule kept only in the dashboard); people can also leave a team.
drop policy if exists "the MD manages members" on team_members;
create policy "the MD manages members" on team_members
  for update to authenticated
  using (public.hmd_is_md(team_id)) with check (public.hmd_is_md(team_id));
drop policy if exists "the MD removes members, people can leave" on team_members;
create policy "the MD removes members, people can leave" on team_members
  for delete to authenticated
  using (public.hmd_is_md(team_id) or user_id = auth.uid());

-- Teams remember who made them, so only the maker can become the first MD.
alter table teams add column if not exists created_by uuid default auth.uid();

create or replace function public.hmd_guard_member_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if public.hmd_is_md(new.team_id) then return new; end if;     -- an MD adding someone
  -- the person who just made this team, and nobody is in it yet: they become its MD
  if exists (select 1 from teams where id = new.team_id and created_by = auth.uid())
     and not exists (select 1 from team_members where team_id = new.team_id) then
    new.user_id := auth.uid();
    return new;
  end if;
  -- everyone else asks to join and waits for approval as a singer
  new.user_id := auth.uid();
  new.role := 'choir';
  new.status := 'pending';
  return new;
end $$;

-- ── 2. Service attendance rows stay in their service ─────────────────
create or replace function public.hmd_guard_attendance_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.member_id is distinct from old.member_id
     or new.setlist_id is distinct from old.setlist_id
     or new.team_id is distinct from old.team_id then
    raise exception 'NOT_ALLOWED: an invitation cannot move to another service or person';
  end if;
  if public.hmd_is_md(old.team_id) then return new; end if;
  if new.position is distinct from old.position then
    raise exception 'NOT_ALLOWED: only the music director can change positions';
  end if;
  return new;
end $$;

-- ── 3. Teams: members see their own team; joining asks by code ───────
-- Reading every team (to find one by join code) exposed all join codes and
-- billing ids. Now a team is visible to the people in it (any status) and its
-- maker; joining looks a code up through hmd_find_team, which returns id + name.
create or replace function public.hmd_find_team(code text)
returns table (id uuid, name text)
language sql stable security definer set search_path = public as $$
  select t.id, t.name from teams t where t.join_code = upper(trim(code)) limit 1;
$$;
revoke all on function public.hmd_find_team(text) from public;
grant execute on function public.hmd_find_team(text) to authenticated;

do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname = 'public' and tablename = 'teams' loop
    execute format('drop policy %I on public.teams', pol.policyname);
  end loop;
end $$;
alter table teams enable row level security;

create policy "people in a team can read it" on teams
  for select to authenticated
  using (created_by = auth.uid()
         or exists (select 1 from team_members m where m.team_id = teams.id and m.user_id = auth.uid()));

create policy "signed-in people can create a team" on teams
  for insert to authenticated
  with check (created_by = auth.uid());

create policy "the MD can rename the team" on teams
  for update to authenticated
  using (public.hmd_is_md(id)) with check (public.hmd_is_md(id));

-- Plan and billing columns change only through Stripe (service role).
create or replace function public.hmd_guard_team_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if new.plan is distinct from old.plan
     or new.stripe_customer_id is distinct from old.stripe_customer_id
     or new.stripe_subscription_id is distinct from old.stripe_subscription_id
     or new.join_code is distinct from old.join_code
     or new.created_by is distinct from old.created_by then
    raise exception 'NOT_ALLOWED: plan, billing and join code are managed by HarmonieMD';
  end if;
  return new;
end $$;
drop trigger if exists hmd_guard_team_update on teams;
create trigger hmd_guard_team_update before update on teams
  for each row execute function public.hmd_guard_team_update();

-- ── 4. Plan limit: fixed search path, and no race between two approvals ─
create or replace function public.enforce_member_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  cap int;
  cnt int;
  team_plan text;
begin
  if (tg_op = 'INSERT' and new.status = 'approved')
     or (tg_op = 'UPDATE' and new.status = 'approved' and old.status is distinct from 'approved') then
    select plan into team_plan from teams where id = new.team_id for update;   -- one approval at a time per team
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

-- ── 5. "Mark practised" for singers ──────────────────────────────────
-- setlist_songs is MD-write only, so a singer's update silently changed nothing.
create or replace function public.hmd_mark_practiced(p_setlist uuid, p_song uuid)
returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update setlist_songs ss set practiced_count = ss.practiced_count + 1
   where ss.setlist_id = p_setlist and ss.song_library_id = p_song
     and exists (select 1 from team_members m
                  where m.team_id = ss.team_id and m.user_id = auth.uid() and m.status = 'approved')
  returning ss.practiced_count into n;
  if n is null then raise exception 'NOT_FOUND: that song is not on a setlist of your team'; end if;
  return n;
end $$;
revoke all on function public.hmd_mark_practiced(uuid, uuid) from public;
grant execute on function public.hmd_mark_practiced(uuid, uuid) to authenticated;

-- ── 6. Assistant MDs record voice parts, not the Song track or stems ──
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies where schemaname = 'public' and tablename = 'audio_clips'
    and policyname not in ('read clips of public songs', 'team members can read own song clips') loop
    execute format('drop policy %I on public.audio_clips', pol.policyname);
  end loop;
end $$;

create or replace function public.hmd_can_write_track(song uuid, track text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from song_library s join team_members m on m.team_id = s.team_id
     where s.id = song and m.user_id = auth.uid() and m.status = 'approved'
       and (m.role = 'md'
            or (m.role = 'amd' and track not in ('song', 'instrumental', 'lead_vocal', 'backing_vocals'))));
$$;
grant execute on function public.hmd_can_write_track(uuid, text) to authenticated;

create policy "MDs and Asst MDs manage song clips" on audio_clips
  for all to authenticated
  using (public.hmd_can_write_track(song_id, track_key))
  with check (public.hmd_can_write_track(song_id, track_key));

-- ── 7. Audio files: only the song's own team ─────────────────────────
-- Files live at "<song id>/<track>-<time>.<ext>". Any older dashboard policy
-- for this bucket is replaced; guests keep reading public songs (009).
create or replace function public.hmd_song_member(folder text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from song_library s join team_members m on m.team_id = s.team_id
                  where s.id::text = folder and m.user_id = auth.uid() and m.status = 'approved');
$$;
create or replace function public.hmd_song_recorder(folder text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from song_library s join team_members m on m.team_id = s.team_id
                  where s.id::text = folder and m.user_id = auth.uid() and m.status = 'approved'
                    and m.role in ('md', 'amd'));
$$;
grant execute on function public.hmd_song_member(text), public.hmd_song_recorder(text) to authenticated;

do $$
declare pol record;
begin
  for pol in select policyname from pg_policies
              where schemaname = 'storage' and tablename = 'objects'
                and (coalesce(qual, '') || coalesce(with_check, '')) like '%audio-tracks%'
                and policyname <> 'anyone can read public song audio' loop
    execute format('drop policy %I on storage.objects', pol.policyname);
  end loop;
end $$;

create policy "team reads its song audio" on storage.objects
  for select to authenticated
  using (bucket_id = 'audio-tracks' and public.hmd_song_member((storage.foldername(name))[1]));
create policy "MDs upload song audio" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'audio-tracks' and public.hmd_song_recorder((storage.foldername(name))[1]));
create policy "MDs replace song audio" on storage.objects
  for update to authenticated
  using (bucket_id = 'audio-tracks' and public.hmd_song_recorder((storage.foldername(name))[1]))
  with check (bucket_id = 'audio-tracks' and public.hmd_song_recorder((storage.foldername(name))[1]));
create policy "MDs delete song audio" on storage.objects
  for delete to authenticated
  using (bucket_id = 'audio-tracks' and public.hmd_song_recorder((storage.foldername(name))[1]));

-- ── 8. Covers: only the team's MD changes them ───────────────────────
create or replace function public.hmd_is_md_text(team text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members m where m.team_id::text = team and m.user_id = auth.uid()
                  and m.status = 'approved' and m.role = 'md');
$$;
grant execute on function public.hmd_is_md_text(text) to authenticated;

drop policy if exists "team can upload cover images" on storage.objects;
create policy "team can upload cover images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'song-covers' and public.hmd_is_md_text((storage.foldername(name))[1]));
drop policy if exists "team can update own cover images" on storage.objects;
create policy "team can update own cover images" on storage.objects
  for update to authenticated
  using (bucket_id = 'song-covers' and public.hmd_is_md_text((storage.foldername(name))[1]));
drop policy if exists "team can delete own cover images" on storage.objects;
create policy "team can delete own cover images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'song-covers' and public.hmd_is_md_text((storage.foldername(name))[1]));

-- ── 9. Ratings: your own, and only for songs on Explore ──────────────
-- Explore shows the average through the public_songs view; nobody needs to read
-- other people's rows (which carried their user ids).
drop policy if exists "anyone can read ratings" on song_ratings;
drop policy if exists "people read their own ratings" on song_ratings;
create policy "people read their own ratings" on song_ratings
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "users can rate" on song_ratings;
create policy "users can rate" on song_ratings
  for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from song_library s where s.id = song_id and s.is_public));

notify pgrst, 'reload schema';
