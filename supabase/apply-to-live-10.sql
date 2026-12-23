-- HarmonieMD: apply to live (10)
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run twice.
-- Needs apply-to-live-6.sql. Reports, blocks and takedowns for songs on Explore.
-- After it runs, make yourself the admin (use the email you sign in to HarmonieMD with):
--   insert into app_admins (user_id) select id from auth.users where email = 'YOUR-EMAIL' on conflict do nothing;

-- ════════════════════════════════════════════════════════════════════
-- HarmonieMD 018: safety for songs shared on Explore
--
-- Anyone can report a shared song. Signed-in people can block a team, so its
-- songs no longer show for them. HarmonieMD admins see the reports in the app
-- and can take a song down or stop a team from sharing.
-- Adds tables, columns and checks. Changes and deletes no existing rows.
-- Safe to run twice. Needs 014.
-- ════════════════════════════════════════════════════════════════════

-- ── 1. Who runs HarmonieMD (added by hand in the SQL editor, never by the app)
create table if not exists app_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table app_admins enable row level security;   -- no policies: the app can't read or change it
revoke all on app_admins from anon, authenticated;

create or replace function public.hmd_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from app_admins where user_id = auth.uid());
$$;
revoke execute on function public.hmd_is_admin() from public, anon;
grant execute on function public.hmd_is_admin() to authenticated;

-- ── 2. Blocked teams, one person's own list
create table if not exists team_blocks (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  team_id    uuid not null references teams(id) on delete cascade,
  team_name  text check (char_length(team_name) <= 200),
  created_at timestamptz not null default now(),
  primary key (user_id, team_id)
);
alter table team_blocks enable row level security;
drop policy if exists "people manage their own blocks" on team_blocks;
create policy "people manage their own blocks" on team_blocks
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on team_blocks from anon;
grant select, insert, update, delete on team_blocks to authenticated;

-- ── 3. Reports: sent and read only through the functions below
create table if not exists song_reports (
  id         uuid primary key default gen_random_uuid(),
  song_id    uuid references song_library(id) on delete set null,
  team_id    uuid references teams(id) on delete set null,
  song_title text,
  team_name  text,
  reason     text not null check (reason in ('copyright', 'offensive', 'spam', 'other')),
  details    text check (char_length(details) <= 1000),
  reporter   uuid references auth.users(id) on delete set null,
  status     text not null default 'open' check (status in ('open', 'removed', 'dismissed')),
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
create index if not exists song_reports_status_idx on song_reports(status, created_at desc);
create index if not exists song_reports_song_idx on song_reports(song_id);
create unique index if not exists song_reports_once_idx on song_reports(song_id, reporter) where status = 'open';
alter table song_reports enable row level security;
revoke all on song_reports from anon, authenticated;

create or replace function public.hmd_report_song(p_song uuid, p_reason text, p_details text default null)
returns json language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select l.id, l.title, l.team_id, t.name as team_name into s
    from song_library l join teams t on t.id = l.team_id
   where l.id = p_song and l.is_public;
  if s.id is null then return json_build_object('ok', false, 'reason', 'NOT_FOUND'); end if;
  if p_reason is null or p_reason not in ('copyright', 'offensive', 'spam', 'other') then
    return json_build_object('ok', false, 'reason', 'BAD_REASON');
  end if;
  -- Stops one person, or guests together, from flooding the list.
  if auth.uid() is null then
    if (select count(*) from song_reports where song_id = p_song and reporter is null and created_at > now() - interval '1 day') >= 5
       or (select count(*) from song_reports where reporter is null and created_at > now() - interval '1 day') >= 200 then
      return json_build_object('ok', true);
    end if;
  elsif (select count(*) from song_reports where reporter = auth.uid() and created_at > now() - interval '1 day') >= 30 then
    return json_build_object('ok', false, 'reason', 'TOO_MANY');
  end if;
  insert into song_reports (song_id, team_id, song_title, team_name, reason, details, reporter)
  values (s.id, s.team_id, s.title, s.team_name, p_reason, nullif(left(trim(coalesce(p_details, '')), 1000), ''), auth.uid())
  on conflict do nothing;                       -- the same person's open report counts once
  return json_build_object('ok', true);
end $$;
revoke execute on function public.hmd_report_song(uuid, text, text) from public;
grant execute on function public.hmd_report_song(uuid, text, text) to anon, authenticated;

-- ── 4. Taking songs down, and stopping a team from sharing
alter table song_library add column if not exists taken_down_at timestamptz;
alter table teams add column if not exists sharing_blocked_at timestamptz;

-- A small list of words that can't appear on Explore (whole words only).
create or replace function public.hmd_text_not_allowed(txt text) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(txt, '') ~* '\m(fuck\w*|motherfuck\w*|shit\w*|bitch\w*|cunt\w*|nigg(er|a)s?|faggots?|whores?|sluts?|porn\w*)\M';
$$;

create or replace function public.hmd_guard_public_song() returns trigger
language plpgsql security definer set search_path = public as $$
declare tm record;
begin
  if auth.uid() is not null and not public.hmd_is_admin() then
    if tg_op = 'INSERT' then new.taken_down_at := null;
    elsif new.taken_down_at is distinct from old.taken_down_at then
      raise exception 'NOT_ALLOWED: only HarmonieMD can change a takedown';
    end if;
  end if;
  if new.is_public then
    if new.taken_down_at is not null then raise exception 'TAKEN_DOWN'; end if;
    select name, sharing_blocked_at into tm from teams where id = new.team_id;
    if tm.sharing_blocked_at is not null then raise exception 'SHARING_BLOCKED'; end if;
    if (tg_op = 'INSERT' or not old.is_public or new.title is distinct from old.title
        or new.created_by_name is distinct from old.created_by_name)
       and public.hmd_text_not_allowed(concat_ws(' ', new.title, new.created_by_name, tm.name)) then
      raise exception 'WORDS_NOT_ALLOWED';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists hmd_guard_public_song on song_library;
create trigger hmd_guard_public_song before insert or update on song_library
  for each row execute function public.hmd_guard_public_song();

create or replace function public.hmd_guard_team_sharing() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.hmd_is_admin() then return new; end if;
  if tg_op = 'INSERT' then new.sharing_blocked_at := null;
  elsif new.sharing_blocked_at is distinct from old.sharing_blocked_at then
    raise exception 'NOT_ALLOWED: only HarmonieMD can change this';
  end if;
  return new;
end $$;
drop trigger if exists hmd_guard_team_sharing on teams;
create trigger hmd_guard_team_sharing before insert or update on teams
  for each row execute function public.hmd_guard_team_sharing();

-- ── 5. The admin's list and actions
create or replace function public.hmd_admin_reports() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.hmd_is_admin() then raise exception 'NOT_ALLOWED'; end if;
  return coalesce((select json_agg(x) from (
    select r.id, r.song_id, r.song_title, r.team_name, r.reason, r.details, r.status, r.created_at,
           l.id is not null as song_exists, coalesce(l.is_public, false) as is_public,
           l.taken_down_at is not null as taken_down, t.sharing_blocked_at is not null as team_blocked
      from song_reports r
      left join song_library l on l.id = r.song_id
      left join teams t on t.id = r.team_id
     order by (r.status = 'open') desc, r.created_at desc limit 200) x), '[]'::json);
end $$;
revoke execute on function public.hmd_admin_reports() from public, anon;
grant execute on function public.hmd_admin_reports() to authenticated;

create or replace function public.hmd_admin_moderate(p_report uuid, p_action text) returns json
language plpgsql security definer set search_path = public as $$
declare r song_reports;
begin
  if not public.hmd_is_admin() then raise exception 'NOT_ALLOWED'; end if;
  select * into r from song_reports where id = p_report;
  if r.id is null then return json_build_object('ok', false, 'reason', 'NOT_FOUND'); end if;
  if p_action = 'take_down' then
    update song_library set is_public = false, taken_down_at = now() where id = r.song_id;
    update song_reports set status = 'removed', handled_at = now()
     where status = 'open' and (id = r.id or song_id = r.song_id);
  elsif p_action = 'dismiss' then
    update song_reports set status = 'dismissed', handled_at = now()
     where status = 'open' and (id = r.id or song_id = r.song_id);
  elsif p_action = 'restore' then               -- the team may publish it again; it doesn't go public by itself
    update song_library set taken_down_at = null where id = r.song_id;
  elsif p_action = 'stop_team' then             -- every shared song comes off Explore; the team keeps its own library
    update song_library set is_public = false where team_id = r.team_id and is_public;
    update teams set sharing_blocked_at = now() where id = r.team_id;
    update song_reports set status = 'removed', handled_at = now() where status = 'open' and (id = r.id or team_id = r.team_id);
  elsif p_action = 'allow_team' then
    update teams set sharing_blocked_at = null where id = r.team_id;
  else
    return json_build_object('ok', false, 'reason', 'BAD_ACTION');
  end if;
  return json_build_object('ok', true);
end $$;
revoke execute on function public.hmd_admin_moderate(uuid, text) from public, anon;
grant execute on function public.hmd_admin_moderate(uuid, text) to authenticated;
