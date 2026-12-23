-- HarmonieMD: apply to live (11)
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run twice.
-- Run apply-to-live-10.sql first. Lets people delete their own account in the app.
-- Running this deletes nothing.

-- ════════════════════════════════════════════════════════════════════
-- HarmonieMD 019: people can delete their own account in the app
--
-- Their sign-in, memberships, ratings, blocks and dates away go. Songs and
-- set lists belong to the team and stay, without the person's name on them.
-- When the person is a team's only music director they hand the team to
-- someone, or the team goes too. Running this file deletes nothing.
-- Safe to run twice. Needs 018.
-- ════════════════════════════════════════════════════════════════════

-- The app must be able to see a file to remove it.
drop policy if exists "people see their own avatar files" on storage.objects;
create policy "people see their own avatar files" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "MDs see their cover files" on storage.objects;
create policy "MDs see their cover files" on storage.objects
  for select to authenticated
  using (bucket_id = 'song-covers' and public.hmd_is_md_text((storage.foldername(name))[1]));

-- The teams where this person is the only music director.
create or replace function public.hmd_my_only_md_teams() returns setof teams
language sql stable security definer set search_path = public as $$
  select t.* from teams t
   where exists (select 1 from team_members m where m.team_id = t.id and m.user_id = auth.uid()
                  and m.role = 'md' and m.status = 'approved')
     and not exists (select 1 from team_members m where m.team_id = t.id and m.user_id <> auth.uid()
                  and m.role = 'md' and m.status = 'approved');
$$;
revoke execute on function public.hmd_my_only_md_teams() from public, anon, authenticated;

-- What the app shows before anything is deleted.
create or replace function public.hmd_delete_account_preview() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', t.id, 'name', t.name,
    'songs', (select count(*) from song_library s where s.team_id = t.id),
    'others', coalesce((select json_agg(json_build_object('id', m.id, 'name', m.name) order by (m.role = 'amd') desc, m.created_at)
                          from team_members m where m.team_id = t.id and m.status = 'approved' and m.user_id <> auth.uid()), '[]'::json)
  ) order by t.created_at), '[]'::json)
  from public.hmd_my_only_md_teams() t;
$$;
revoke execute on function public.hmd_delete_account_preview() from public, anon;
grant execute on function public.hmd_delete_account_preview() to authenticated;

-- p_teams: { "<team id>": "<member id to hand it to>" or "delete" }.
-- p_check true does everything and undoes it, so the app knows it will work
-- before it removes any files.
create or replace function public.hmd_delete_account(p_teams jsonb default '{}'::jsonb, p_check boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); t record; s record; choice text; heir uuid; doomed uuid[] := '{}';
begin
  if me is null then raise exception 'NOT_ALLOWED'; end if;
  begin
    for t in select * from public.hmd_my_only_md_teams() loop
      choice := coalesce(p_teams, '{}'::jsonb) ->> t.id::text;
      if choice is null then
        return json_build_object('ok', false, 'reason', 'CHOOSE', 'team', t.name);
      elsif choice = 'delete' then
        if t.stripe_subscription_id is not null then
          return json_build_object('ok', false, 'reason', 'SUBSCRIPTION', 'team', t.name);
        end if;
        doomed := doomed || t.id;
      else
        select m.id into heir from team_members m
         where m.id::text = choice and m.team_id = t.id and m.status = 'approved' and m.user_id <> me;
        if heir is null then return json_build_object('ok', false, 'reason', 'CHOOSE', 'team', t.name); end if;
        update team_members set role = 'md' where id = heir;
      end if;
    end loop;

    -- The rest is HarmonieMD's own clean-up, not an edit by the person.
    perform set_config('request.jwt.claims', '{}', true), set_config('request.jwt.claim.sub', '', true);

    -- Take their name off the songs that stay.
    for s in select l.id from song_library l
              where l.created_by_name is not null and l.team_id <> all (doomed)
                and exists (select 1 from team_members m where m.team_id = l.team_id and m.user_id = me and m.name = l.created_by_name) loop
      begin
        update song_library set created_by_name = null where id = s.id;
      exception when others then      -- a shared song the Explore rules would now refuse
        update song_library set created_by_name = null, is_public = false where id = s.id;
      end;
    end loop;

    delete from teams where id = any (doomed);
    delete from teams x where x.created_by = me and not exists (select 1 from team_members m where m.team_id = x.id and m.user_id <> me)
      and not exists (select 1 from song_library l where l.team_id = x.id);   -- started and never used
    update teams set created_by = null where created_by = me;
    begin
      update storage.objects set owner = null where owner = me;   -- the team's audio stays
    exception when others then null;
    end;
    delete from auth.users where id = me;
    if p_check then raise exception 'HMD_CHECK_ONLY'; end if;
  exception when others then
    if sqlerrm = 'HMD_CHECK_ONLY' then return json_build_object('ok', true, 'checked', true); end if;
    raise;
  end;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.hmd_delete_account(jsonb, boolean) from public, anon;
grant execute on function public.hmd_delete_account(jsonb, boolean) to authenticated;
