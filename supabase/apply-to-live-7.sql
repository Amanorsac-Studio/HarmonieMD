-- HarmonieMD: apply to live (7)
-- Paste all of this into Supabase → SQL Editor → New query → Run.
-- https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new
-- Needs apply-to-live-6.sql first (already run). Safe to run twice.
-- Adds the free month, yearly plans, storage limits and payment records.

-- ════════════════════════════════════════════════════════════════════
-- HarmonieMD 015: one-month trial, yearly plans, storage limits
--
-- Same member tiers as the HarmonieMD page on amanorsac.studio
-- (Free 5, Pro 15, Team 30). New here:
--   • every team gets 30 days of the Team plan, no card needed
--   • a plan paid by mobile money (Paystack) or by hand (MTN MoMo) runs
--     for a year: plan_paid_until. A Stripe subscription leaves it empty.
--   • storage per plan, plus add-on storage in whole GB
--       free 1 GB · pro 10 GB · team 25 GB · trial 25 GB
--   • when the trial or a paid year ends the team falls back to Free.
--     Nobody is removed and nothing is deleted; the team just cannot
--     approve new members or upload past the Free limits until it pays.
--
-- Safe to run twice.
-- ════════════════════════════════════════════════════════════════════

-- ── 1. Columns ──────────────────────────────────────────────────────
alter table teams add column if not exists trial_ends_at   timestamptz default (now() + interval '30 days');
alter table teams add column if not exists plan_paid_until timestamptz;
alter table teams add column if not exists extra_storage_gb int not null default 0;
alter table teams add column if not exists last_payment_ref text;

-- Teams that already exist get their month from launch day.
update teams set trial_ends_at = now() + interval '30 days' where trial_ends_at is null;

-- One payment reference is used once (Paystack and MoMo grants).
create table if not exists plan_payments (
  ref         text primary key,
  team_id     uuid not null references teams(id) on delete cascade,
  provider    text not null,            -- paystack | stripe | momo
  tier        text not null,            -- pro | team | storage
  amount      bigint not null,          -- smallest unit of the currency
  currency    text not null,
  created_at  timestamptz not null default now()
);
alter table plan_payments enable row level security;
drop policy if exists "the MD reads the team's payments" on plan_payments;
create policy "the MD reads the team's payments" on plan_payments
  for select to authenticated using (public.hmd_is_md_text(team_id::text));

-- ── 2. The plan a team actually has right now ───────────────────────
create or replace function public.hmd_effective_plan(t teams)
returns text
language sql stable set search_path = public as $$
  select case
    when t.plan in ('pro', 'team') and (t.plan_paid_until is null or t.plan_paid_until > now()) then t.plan
    when t.trial_ends_at > now() then 'trial'
    else 'free'
  end;
$$;

create or replace function public.hmd_member_cap(p text)
returns int language sql immutable as $$
  select case p when 'team' then 30 when 'trial' then 30 when 'pro' then 15 else 5 end;
$$;

create or replace function public.hmd_storage_cap_bytes(p text, extra_gb int)
returns bigint language sql immutable as $$
  select (case p when 'team' then 25 when 'trial' then 25 when 'pro' then 10 else 1 end
          + greatest(coalesce(extra_gb, 0), 0))::bigint * 1024 * 1024 * 1024;
$$;

-- Bytes the team's songs take in the audio bucket.
create or replace function public.hmd_team_storage_used(team uuid)
returns bigint
language sql stable security definer set search_path = public, storage as $$
  select coalesce(sum((o.metadata->>'size')::bigint), 0)::bigint
    from storage.objects o
    join public.song_library s on s.id::text = (storage.foldername(o.name))[1]
   where o.bucket_id = 'audio-tracks' and s.team_id = team;
$$;
revoke execute on function public.hmd_team_storage_used(uuid) from public, anon;

-- ── 3. What the app shows on the Team page ──────────────────────────
create or replace function public.hmd_team_plan(team uuid)
returns json
language plpgsql stable security definer set search_path = public as $$
declare t teams; eff text;
begin
  if not exists (select 1 from team_members m where m.team_id = team and m.user_id = auth.uid()
                  and m.status = 'approved') then
    raise exception 'NOT_A_MEMBER';
  end if;
  select * into t from teams where id = team;
  eff := public.hmd_effective_plan(t);
  return json_build_object(
    'plan', t.plan,
    'effective', eff,
    'trial_ends_at', t.trial_ends_at,
    'paid_until', t.plan_paid_until,
    'members', (select count(*) from team_members m where m.team_id = team and m.status = 'approved'),
    'member_cap', public.hmd_member_cap(eff),
    'storage_used', public.hmd_team_storage_used(team),
    'storage_cap', public.hmd_storage_cap_bytes(eff, t.extra_storage_gb),
    'extra_storage_gb', t.extra_storage_gb);
end $$;
revoke execute on function public.hmd_team_plan(uuid) from public, anon;
grant execute on function public.hmd_team_plan(uuid) to authenticated;

-- ── 4. Member cap uses the plan the team has now ────────────────────
create or replace function public.enforce_member_limit()
returns trigger
language plpgsql security definer set search_path = public as $$
declare
  t teams; cap int; n int;
begin
  if new.status = 'approved' and (tg_op = 'INSERT' or old.status is distinct from 'approved') then
    select * into t from teams where id = new.team_id for update;   -- one approval at a time per team
    cap := public.hmd_member_cap(public.hmd_effective_plan(t));
    select count(*) into n from team_members
     where team_id = new.team_id and status = 'approved' and id is distinct from new.id;
    if n >= cap then
      raise exception 'MEMBER_LIMIT_REACHED plan=% cap=%', public.hmd_effective_plan(t), cap;
    end if;
  end if;
  return new;
end $$;

-- ── 5. Uploads stop at the storage limit ────────────────────────────
-- Checked before each new file. A file that starts under the limit is
-- allowed to finish, so a team can go over by at most one file.
create or replace function public.hmd_song_has_room(folder text)
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select public.hmd_team_storage_used(t.id) < public.hmd_storage_cap_bytes(public.hmd_effective_plan(t), t.extra_storage_gb)
      from song_library s join teams t on t.id = s.team_id
     where s.id::text = folder), false);
$$;
grant execute on function public.hmd_song_has_room(text) to authenticated;

drop policy if exists "MDs upload song audio" on storage.objects;
create policy "MDs upload song audio" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'audio-tracks'
              and public.hmd_song_recorder((storage.foldername(name))[1])
              and public.hmd_song_has_room((storage.foldername(name))[1]));

-- ── 6. Billing columns stay out of reach of the app ─────────────────
create or replace function public.hmd_guard_team_update()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and (
        new.plan is distinct from old.plan
     or new.stripe_customer_id is distinct from old.stripe_customer_id
     or new.stripe_subscription_id is distinct from old.stripe_subscription_id
     or new.join_code is distinct from old.join_code
     or new.created_by is distinct from old.created_by
     or new.trial_ends_at is distinct from old.trial_ends_at
     or new.plan_paid_until is distinct from old.plan_paid_until
     or new.extra_storage_gb is distinct from old.extra_storage_gb
     or new.last_payment_ref is distinct from old.last_payment_ref) then
    raise exception 'NOT_ALLOWED: plan, billing and join code are managed by HarmonieMD';
  end if;
  return new;
end $$;

-- A team made through the app cannot pick its own trial date.
create or replace function public.hmd_team_insert_defaults()
returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.plan := 'free';
    new.trial_ends_at := now() + interval '30 days';
    new.plan_paid_until := null;
    new.extra_storage_gb := 0;
    new.last_payment_ref := null;
    new.stripe_customer_id := null;
    new.stripe_subscription_id := null;
  end if;
  return new;
end $$;
drop trigger if exists hmd_team_insert_defaults on teams;
create trigger hmd_team_insert_defaults before insert on teams
  for each row execute function public.hmd_team_insert_defaults();

drop function if exists public.hmd_grant_plan(uuid, text, text, text, bigint, text);
-- ── 7. Recording a payment (service role only) ──────────────────────
-- Used by paystack-webhook, and by you in the SQL editor for MTN MoMo
-- paid by hand:
--   select hmd_grant_plan('<team id>', 'team', 'momo', 'MOMO-<txn id>', 119000, 'GHS');
-- A ref already used does nothing, so a webhook sent twice is harmless.
-- A plan adds a year from today, or from the end of the year already paid.
-- 'storage' adds 10 GB to the team for good.
create or replace function public.hmd_grant_plan(p_team uuid, p_tier text, p_provider text, p_ref text,
                                                 p_amount bigint, p_currency text)
returns text
language plpgsql security definer set search_path = public as $$
begin
  if p_tier not in ('pro', 'team', 'storage') then raise exception 'BAD_TIER %', p_tier; end if;
  if not exists (select 1 from teams where id = p_team) then raise exception 'NO_SUCH_TEAM %', p_team; end if;
  insert into plan_payments(ref, team_id, provider, tier, amount, currency)
  values (p_ref, p_team, p_provider, p_tier, p_amount, p_currency)
  on conflict on constraint plan_payments_pkey do nothing;
  if not found then return 'already recorded'; end if;

  if p_tier = 'storage' then
    update teams set extra_storage_gb = extra_storage_gb + 10, last_payment_ref = p_ref where id = p_team;
  else
    update teams
       set plan = p_tier,
           plan_paid_until = greatest(coalesce(plan_paid_until, now()), now()) + interval '1 year',
           last_payment_ref = p_ref
     where id = p_team;
  end if;
  return 'ok';
end $$;
revoke execute on function public.hmd_grant_plan(uuid, text, text, text, bigint, text) from public, anon, authenticated;
