-- HarmonieMD: apply to live (9)
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run twice.
-- Needs apply-to-live-7.sql. Lets the website store songs in HarmonieMD's own R2 bucket.

-- ════════════════════════════════════════════════════════════════════
-- HarmonieMD 017: songs and parts in HarmonieMD's own R2 bucket
--
-- New audio goes to the R2 bucket "harmoniemd-audio" through the
-- harmoniemd Worker (/api/audio/<team>/<song>/<file>). The Worker asks
-- this function, with the person's own sign-in, whether they may write
-- that file and how much room the team has. Files already in Supabase
-- storage stay where they are and keep playing; audio_clips.file_path
-- starting with "r2/" means the file is in R2.
-- Safe to run twice.
-- ════════════════════════════════════════════════════════════════════
create or replace function public.hmd_r2_access(p_team uuid, p_song uuid, p_track text, p_write boolean)
returns json
language plpgsql stable security definer set search_path = public as $$
declare t teams; ok boolean;
begin
  select * into t from teams where id = p_team;
  if t.id is null then return json_build_object('ok', false, 'reason', 'NO_TEAM'); end if;
  if p_song is not null and not exists (select 1 from song_library s where s.id = p_song and s.team_id = p_team) then
    return json_build_object('ok', false, 'reason', 'NOT_THIS_TEAM');
  end if;
  if p_write then
    ok := exists (select 1 from team_members m where m.team_id = p_team and m.user_id = auth.uid()
                   and m.status = 'approved' and m.role in ('md', 'amd'))
          and p_song is not null
          and (p_track is null or public.hmd_can_write_track(p_song, p_track));
  else
    ok := exists (select 1 from team_members m where m.team_id = p_team and m.user_id = auth.uid()
                   and m.status = 'approved');
  end if;
  if not ok then return json_build_object('ok', false, 'reason', 'NOT_ALLOWED'); end if;
  return json_build_object(
    'ok', true,
    'storage_cap', public.hmd_storage_cap_bytes(public.hmd_effective_plan(t), t.extra_storage_gb),
    'legacy_used', public.hmd_team_storage_used(p_team));
end $$;
revoke execute on function public.hmd_r2_access(uuid, uuid, text, boolean) from public, anon;
grant execute on function public.hmd_r2_access(uuid, uuid, text, boolean) to authenticated;
