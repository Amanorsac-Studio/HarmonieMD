-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD — Member profiles (avatar + bio)
-- Run this ONCE in the Supabase SQL editor:
-- https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new
-- Safe to re-run (idempotent).
-- ═══════════════════════════════════════════════════════════════════

alter table team_members add column if not exists avatar_url text;
alter table team_members add column if not exists bio text;

-- Make sure every member can update their OWN row (name/bio/avatar) —
-- additive, doesn't touch whatever policies already govern team_members.
drop policy if exists "members can update own row" on team_members;
create policy "members can update own row" on team_members
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

-- Path convention: {user_id}/avatar-{timestamp}.{ext} — each user may only
-- write inside their own folder.
drop policy if exists "users can upload own avatar" on storage.objects;
create policy "users can upload own avatar" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "users can update own avatar" on storage.objects;
create policy "users can update own avatar" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "users can delete own avatar" on storage.objects;
create policy "users can delete own avatar" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
