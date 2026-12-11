-- HarmonieMD: apply to live (8)
-- Paste into Supabase → SQL Editor → New query → Run. Safe to run twice.
-- Lets WhatsApp show the title and date of a shared set list link.

-- ════════════════════════════════════════════════════════════════════
-- HarmonieMD 016: set lists shared on WhatsApp
--
-- An MD shares https://harmoniemd.amanorsac.studio/s/<set list id>.
-- When the link is posted in a chat, WhatsApp asks the website for a
-- preview. The website (the harmoniemd Worker) calls this function with
-- the public key to fill in the title, date and team name. It returns
-- nothing else: no songs, notes, members or links to audio. Opening the
-- set list itself still needs a signed-in, approved team member.
-- Safe to run twice.
-- ════════════════════════════════════════════════════════════════════
create or replace function public.hmd_setlist_preview(p_id uuid)
returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'title', s.title,
    'service_date', s.service_date,
    'date_text', s.date,
    'service_times', s.service_times,
    'location', s.location,
    'team', t.name,
    'songs', (select count(*) from setlist_songs ss where ss.setlist_id = s.id))
  from setlists s join teams t on t.id = s.team_id
  where s.id = p_id;
$$;
revoke execute on function public.hmd_setlist_preview(uuid) from public;
grant execute on function public.hmd_setlist_preview(uuid) to anon, authenticated;
