-- ═══════════════════════════════════════════════════════════════════
-- HarmonieMD: keep clip edits
--
-- The editor already writes gain and fades to audio_clips (ClipTools.js), but
-- the columns never existed, so those writes failed silently and every edit
-- was lost on reload. Mute and lock were session-only. This adds all five so
-- an edit made on one device (web or desktop) shows up on the others.
-- Safe to re-run.
-- ═══════════════════════════════════════════════════════════════════

alter table audio_clips add column if not exists gain     double precision not null default 1;
alter table audio_clips add column if not exists fade_in  double precision not null default 0;
alter table audio_clips add column if not exists fade_out double precision not null default 0;
alter table audio_clips add column if not exists muted    boolean not null default false;
alter table audio_clips add column if not exists locked   boolean not null default false;

notify pgrst, 'reload schema';
