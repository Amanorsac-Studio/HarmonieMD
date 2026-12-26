import { SITE } from '../lib/shareLink'
import { canRecordHere } from '../lib/native'
import { create } from 'zustand'
import { supabase } from '../lib/supabase'
import { normaliseNotes } from '../lib/choirNotes'
import { emailReport, shareErrorText, localBlocks, saveLocalBlocks } from '../lib/safety'
import { deleteAccount } from '../lib/deleteAccount'
import { authErrorText } from '../lib/authError'
import { SHOW_PLAN_SALES } from '../lib/plans'

/** song_library.bpm is an integer column: a decimal like 72.4 (tap tempo) is rejected. */
const wholeBpm = (v) => Math.max(0, Math.round(Number(v) || 0))

/** Crops a picture to a square JPEG (at most 800 px) so every app, the desktop one included, can show it. */
async function squareJpeg(file, size = 800) {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error("That file isn't a picture this browser can read."))
      i.src = url
    })
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    const out = Math.min(size, side)
    const canvas = document.createElement('canvas')
    canvas.width = out; canvas.height = out
    const g = canvas.getContext('2d')
    g.imageSmoothingQuality = 'high'
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out)
    return await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86))
  } finally {
    URL.revokeObjectURL(url)
  }
}

function genJoinCode(name) {
  const prefix = name.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'TEAM'
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `${prefix}-${rand}`
}

const TRACK_KEYS = ['song', 'soprano_l', 'soprano_r', 'alto_l', 'alto_r', 'tenor_l', 'tenor_r', 'bass_l', 'bass_r',
  // Made by splitting the Song track into its parts (desktop app, or any upload under these keys).
  'instrumental', 'lead_vocal', 'backing_vocals']

const TRACK_META = {
  song:      { color: '#1F8A55', label: 'Song' },
  soprano_l: { color: '#7C6AC9', label: 'Soprano 1' },
  soprano_r: { color: '#9A8BDB', label: 'Soprano 2' },
  alto_l:    { color: '#0F8C80', label: 'Alto 1' },
  alto_r:    { color: '#3AA79C', label: 'Alto 2' },
  tenor_l:   { color: '#B7791F', label: 'Tenor 1' },
  tenor_r:   { color: '#CF9A47', label: 'Tenor 2' },
  bass_l:    { color: '#C2571A', label: 'Bass 1' },
  bass_r:    { color: '#D97C45', label: 'Bass 2' },
  instrumental:   { color: '#5E6863', label: 'Instrumental' },
  lead_vocal:     { color: '#C2410C', label: 'Lead vocal' },
  backing_vocals: { color: '#2563A8', label: 'Backing vocals' },
}

const CHOIR_META = {
  song:    { color: '#1F8A55', label: 'Song' },
  soprano: { color: '#7C6AC9', label: 'Soprano' },
  alto:    { color: '#0F8C80', label: 'Alto' },
  tenor:   { color: '#B7791F', label: 'Tenor' },
  bass:    { color: '#C2571A', label: 'Bass' },
  // Split-stem channels: the choir key is the track key's first word (see eqFor).
  instrumental: { color: '#5E6863', label: 'Instrumental' },
  lead:         { color: '#C2410C', label: 'Lead vocal' },
  backing:      { color: '#2563A8', label: 'Backing vocals' },
}

function freshTracks() {
  const t = {}
  TRACK_KEYS.forEach(k => {
    // clips: array of { id, startTime, duration, audioBuffer, filePath }
    t[k] = { vol: .85, muted: false, solo: false, armed: false, hasAudio: false, clips: [], ytUrl: k === 'song' ? '' : undefined, ...TRACK_META[k] }
  })
  return t
}

function freshChoir() {
  const c = {}
  Object.keys(CHOIR_META).forEach(k => {
    c[k] = { vol: .85, muted: false, solo: false, bass: 0, mid: 0, treble: 0, hasAudio: false, eqOpen: false, ...CHOIR_META[k] }
  })
  return c
}

function freshSongAudio() {
  return {
    tracks: freshTracks(),
    choir: freshChoir(),
    waveData: {}, // per-track full-resolution waveform, derived from clips
    loaded: false,
    loading: false,
    panAngles: { song: 0, soprano_l: -63, soprano_r: 63, alto_l: -45, alto_r: 45, tenor_l: -54, tenor_r: 54, bass_l: -36, bass_r: 36 },
  }
}

export const useStore = create((set, get) => ({
  // ══════════════════════════ AUTH ══════════════════════════
  authUser: null,
  teamMember: null,
  team: null,
  authLoading: true,
  authError: null,

  initAuth: async () => {
    set({ authLoading: true, authError: null })
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.user) await get().loadTeamMembership(session.user)
    else set({ authUser: null, teamMember: null, team: null, authLoading: false })

    supabase.auth.onAuthStateChange(async (event, session) => {
      // While a password reset is completing, we drive membership loading
      // ourselves in completePasswordReset — ignore the intermediate events
      // (PASSWORD_RECOVERY / USER_UPDATED / SIGNED_IN) to avoid double loads.
      if (get()._resetting) return
      if (session?.user) await get().loadTeamMembership(session.user)
      else set({ authUser: null, teamMember: null, team: null, page: 'explore' })
    })
  },

  _resetting: false,

  loadTeamMembership: async (authUser, opts = {}) => {
    set(opts.quiet ? { authUser } : { authUser, authLoading: true, authError: null })
    // NOTE: fetch ALL memberships rather than .maybeSingle() — that throws when
    // a user has more than one row (e.g. they once clicked "Request to Join"),
    // and the failure looked identical to "has no team", trapping people on the
    // onboarding screen. Prefer an approved membership, else the earliest.
    const { data: rows, error } = await supabase
      .from('team_members')
      .select('*, teams(id, name, join_code, plan)')
      .eq('user_id', authUser.id)
      .order('created_at')

    if (error) {
      console.error('loadTeamMembership failed:', error)
      set({ authLoading: false, authError: error.message })
      return
    }
    const tm = (rows || []).find(r => r.status === 'approved') || (rows || [])[0] || null
    if (!tm) { set({ teamMember: null, team: null, authLoading: false }); return }

    set({
      teamMember: { id: tm.id, team_id: tm.team_id, name: tm.name, initials: tm.initials, part: tm.part, role: tm.role, status: tm.status, bio: tm.bio, avatarUrl: tm.avatar_url },
      team: tm.teams,
      authLoading: false,
      // MDs/Asst MDs land on Setlists (that's their working area); regular
      // choir members land on Explore by default, not wherever the
      // signed-out browsing left off.
      page: (tm.role === 'md' || tm.role === 'amd') ? 'setlists' : 'explore',
    })
    if (tm.status === 'approved') await get().loadDB()
  },

  signUp: async (email, password) => {
    const { data, error } = await supabase.auth.signUp({ email, password })
    if (error) return { error: authErrorText(error, 'signup') }
    // Anti-enumeration: for an email that ALREADY has an account, Supabase
    // returns a success-shaped response with an empty identities array and
    // sends no email. Detect it so we don't send people to a code screen
    // waiting for a message that will never arrive.
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return { alreadyRegistered: true }
    }
    // With "Confirm email" enabled, Supabase returns a user but NO session —
    // the account is real only after the emailed code is entered.
    if (data?.user && !data.session) return { needsConfirmation: true }
    return { data }
  },
  // Email-confirmation flow (real email addresses required)
  verifySignupCode: async (email, code) => {
    const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'signup' })
    if (error) {
      // Older projects use type 'email' for confirmations — try both.
      const { error: e2 } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
      if (e2) return { error: authErrorText(error) }
    }
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.user) await get().loadTeamMembership(session.user)
    return { ok: true }
  },
  resendSignupEmail: async (email) => {
    const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() })
    return error ? { error: authErrorText(error, 'email') } : { ok: true }
  },
  signIn: async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      const notConfirmed = /confirm/i.test(error.message)
      return { error: authErrorText(error, 'signin'), notConfirmed }
    }
    return { data }
  },
  signOut: async () => {
    await supabase.auth.signOut()
    set({ authUser: null, teamMember: null, team: null, page: 'explore', db: { members: [], setlists: [], library: [] }, dbLoaded: false, dbLoading: true, audioBySong: {}, isAdmin: false, adminReports: null, blockedTeams: localBlocks() })
    get()._applyBlocks()
  },

  // For good. choices: { teamId: memberId to hand it to | 'delete' }
  accountDeleted: false,
  dismissDeleted: () => set({ accountDeleted: false }),
  deleteMyAccount: async (choices) => {
    const authUser = get().authUser
    if (!authUser) return { error: 'You are not signed in.' }
    const res = await deleteAccount(authUser.id, choices)
    if (res.error) return res
    try { for (const k of ['hmd.recent.v1', 'hmd-blocked-teams', 'hmd_join_code', 'hmd_pending_paystack']) localStorage.removeItem(k) } catch { /* private window */ }
    set({ accountDeleted: true, myRatings: {}, announcements: [], practicedSongs: {} })
    await get().signOut()
    return { ok: true }
  },

  // Step 1 of password reset: email the user a recovery code (and link).
  sendPasswordReset: async (email) => {
    // In a hosted/browser context we can pass a redirect for the email-link
    // path; in the packaged desktop app (file://) we omit it and rely on the code.
    const origin = (typeof window !== 'undefined' && window.location && String(window.location.origin))
    const opts = origin && origin.startsWith('http') ? { redirectTo: origin } : undefined
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), opts)
    return error ? { error: authErrorText(error, 'email') } : { ok: true }
  },

  // Step 2: verify the emailed code, then set the new password. On success the
  // user is signed in with the new password and their team membership is loaded.
  completePasswordReset: async (email, code, newPassword) => {
    set({ _resetting: true })
    const { error: vErr } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'recovery' })
    if (vErr) { set({ _resetting: false }); return { error: authErrorText(vErr) } }
    const { error: uErr } = await supabase.auth.updateUser({ password: newPassword })
    set({ _resetting: false })
    if (uErr) return { error: authErrorText(uErr) }
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.user) await get().loadTeamMembership(session.user)
    return { ok: true }
  },

  createTeam: async (teamName, yourName, yourPart) => {
    const authUser = get().authUser
    if (!authUser) return { error: 'Not signed in' }
    const joinCode = genJoinCode(teamName)
    const { data: team, error: teamErr } = await supabase.from('teams').insert({ name: teamName, join_code: joinCode }).select().single()
    if (teamErr) return { error: teamErr.message }
    const initials = yourName.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
    const { error: memErr } = await supabase.from('team_members').insert({ team_id: team.id, user_id: authUser.id, name: yourName, initials, part: yourPart || 'Music Director', role: 'md', status: 'approved' })
    if (memErr) return { error: memErr.message }
    await get().loadTeamMembership(authUser)
    return { success: true }
  },

  joinTeam: async (joinCode, yourName, yourPart) => {
    const authUser = get().authUser
    if (!authUser) return { error: 'Not signed in' }
    // Looked up through a function that returns only this team's id and name
    // (teams themselves are visible only to their own members).
    const { data: found, error: teamErr } = await supabase.rpc('hmd_find_team', { code: joinCode.trim().toUpperCase() })
    if (teamErr) return { error: teamErr.message }
    const team = Array.isArray(found) ? found[0] : found
    if (!team) return { error: 'Invalid join code. Double-check with your Music Director.' }
    const initials = yourName.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
    const { error: memErr } = await supabase.from('team_members').insert({ team_id: team.id, user_id: authUser.id, name: yourName, initials, part: yourPart || 'Choir', role: 'choir', status: 'pending' })
    if (memErr) return { error: memErr.message }
    await get().loadTeamMembership(authUser)
    return { success: true }
  },

  // ══════════════════════════ NAVIGATION ══════════════════════════
  // Signed-out visitors land on Explore (browsable with no account); once
  // signed in, loadTeamMembership sends them to Setlists (see below).
  page: 'explore',
  currentSetlistId: null,
  currentSongId: null,
  explorerSongId: null,
  mode: 'md',
  // Where the song player's "Back" button should go — 'setlist' (default)
  // or 'library' when a song was opened directly from the Library page.
  songReturnTo: 'setlist',
  // Plain setPage always resets songReturnTo to 'setlist' — only the explicit
  // Library entry point (openSongFrom) marks it 'library'. That way every
  // normal setlist-based navigation (SetlistDetail, prev/next song, etc.)
  // can keep calling setPage as before with no risk of a stale 'library'
  // value leaking in from an earlier session.
  setPage: (page, setlistId = null, songId = null) => set(s => ({
    page, currentSetlistId: setlistId, currentSongId: songId,
    songReturnTo: page === 'song' ? 'setlist' : s.songReturnTo,
  })),
  openExplorerSong: (songId) => set({ page: 'explore-song', explorerSongId: songId }),
  openSongFrom: (origin, setlistId, songId, mode) => set({ page: 'song', currentSetlistId: setlistId, currentSongId: songId, mode, songReturnTo: origin }),
  setMode: (mode) => set({ mode }),

  // ══════════════════════════ DATABASE ══════════════════════════
  db: { members: [], setlists: [], library: [] },
  dbLoading: true,
  dbLoaded: false,   // the first load finished: later syncs keep the screen, no skeletons
  dbError: null,

  loadDB: async () => {
    const teamId = get().team?.id
    if (!teamId) return
    set({ dbLoading: true, dbError: null })
    try {
      // Refresh the team row too — this is how a plan upgrade (paid in the
      // browser, applied by the Stripe webhook) reaches the running app.
      const { data: teamRow } = await supabase.from('teams').select('id, name, join_code, plan').eq('id', teamId).maybeSingle()
      if (teamRow) {
        const prev = get().team
        if (!prev || prev.plan !== teamRow.plan || prev.name !== teamRow.name) set({ team: teamRow })
      }

      const { data: members, error: mErr } = await supabase.from('team_members').select('*').eq('team_id', teamId).order('created_at')
      if (mErr) throw mErr
      const { data: setlists, error: slErr } = await supabase.from('setlists').select('*').eq('team_id', teamId).order('created_at', { ascending: false })
      if (slErr) throw slErr
      const { data: setlistSongs, error: ssErr } = await supabase.from('setlist_songs').select('*, song_library(*)').eq('team_id', teamId).order('position')
      if (ssErr) throw ssErr
      const { data: library, error: libErr } = await supabase.from('song_library').select('*').eq('team_id', teamId).order('title')
      if (libErr) throw libErr
      // Lightweight preview data (no audio download) for Library waveform thumbnails.
      const { data: clipSummary } = await supabase.from('audio_clips').select('song_id, track_key, peaks').eq('team_id', teamId)
      const previewBySong = {}
      const songsWithAudio = new Set()
      ;(clipSummary || []).forEach(c => {
        songsWithAudio.add(c.song_id)
        const cur = previewBySong[c.song_id]
        // Prefer the main "song" track's peaks; otherwise take the first track we see.
        if (!cur || (c.track_key === 'song' && cur.trackKey !== 'song')) {
          previewBySong[c.song_id] = { trackKey: c.track_key, peaks: c.peaks || null }
        }
      })

      const mappedSetlists = setlists.map(sl => ({
        id: sl.id, title: sl.title, date: sl.date, status: sl.status, desc: sl.description || '', notes: sl.md_notes || '',
        // Worship-team details (migration 008); undefined on older schemas.
        serviceDate: sl.service_date || null, serviceTimes: sl.service_times || [],
        callTime: sl.call_time || '', location: sl.location || '', rehearsalAt: sl.rehearsal_at || null,
        songs: setlistSongs.filter(ss => ss.setlist_id === sl.id).map(ss => ({
          id: ss.song_library_id, setlistSongId: ss.id,
          title: ss.song_library?.title || '', key: ss.song_library?.song_key || '?', bpm: ss.song_library?.bpm || 0,
          chart: ss.song_library?.chart || '', timeSig: ss.song_library?.time_sig || '4/4',
          sequence: ss.song_library?.sequence || '', arrangementNotes: ss.song_library?.arrangement_notes || '',
          choirNotes: normaliseNotes(ss.song_library?.choir_notes),
          coverImageUrl: ss.song_library?.cover_image_url || null,
          harmony: ss.song_library?.harmony || null,
          practiced: ss.practiced_count || 0,
        }))
      }))
      const mappedMembers = members.map(m => ({
        id: m.id, userId: m.user_id, name: m.name, initials: m.initials, part: m.part, role: m.role, status: m.status, isAMD: m.role === 'amd'
      }))
      const mappedLibrary = (library || []).map(s => ({
        id: s.id, title: s.title, key: s.song_key, bpm: s.bpm, isPublic: !!s.is_public, createdAt: s.created_at || null,
        chart: s.chart || '', timeSig: s.time_sig || '4/4', sequence: s.sequence || '', arrangementNotes: s.arrangement_notes || '',
        choirNotes: normaliseNotes(s.choir_notes),
        harmony: s.harmony || null,
        category: s.category || null, coverImageUrl: s.cover_image_url || null,
        hasAudio: songsWithAudio.has(s.id),
        previewPeaks: previewBySong[s.id]?.peaks || null,
      }))
      set({ db: { members: mappedMembers, setlists: mappedSetlists, library: mappedLibrary }, dbLoading: false, dbLoaded: true })
    } catch (err) {
      console.error('Failed to load DB:', err)
      set({ dbError: err.message, dbLoading: false, dbLoaded: true })
    }
  },

  createSetlist: async (title, date, desc) => {
    const teamId = get().team?.id
    const { error } = await supabase.from('setlists').insert({ title, date, description: desc, status: 'draft', team_id: teamId })
    if (error) { console.error(error); return }
    await get().loadDB()
  },
  updateNotes: async (setlistId, notes) => {
    const { error } = await supabase.from('setlists').update({ md_notes: notes }).eq('id', setlistId)
    if (error) { console.error(error); return }
    await get().loadDB()
  },
  updateSetlist: async (id, updates) => {
    const payload = {}
    if (updates.title !== undefined) payload.title = updates.title
    if (updates.date !== undefined) payload.date = updates.date
    if (updates.desc !== undefined) payload.description = updates.desc
    if (updates.status !== undefined) payload.status = updates.status
    const { error } = await supabase.from('setlists').update(payload).eq('id', id)
    if (error) { console.error(error); return }
    await get().loadDB()
  },
  // ── Worship-team planning (migration 008) ──────────────────────────
  // If the tables/columns aren't on the server yet, these record that in
  // `worshipSchemaMissing` and do nothing else, so the rest of the app keeps
  // working and the UI can explain what to run.
  worshipSchemaMissing: false,
  serviceOrder: {},        // setlistId -> items[]
  availability: [],        // this team's blocks: { id, memberId, from, to, note }

  _worshipError: (error) => {
    if (error && /setlist_items|member_availability|service_date|service_times|call_time|location|rehearsal_at|chart|time_sig|sequence|arrangement_notes|schema cache|does not exist/i.test(error.message || '')) {
      set({ worshipSchemaMissing: true })
      return true
    }
    if (error) console.error(error)
    return !!error
  },

  updateSetlistDetails: async (id, { serviceDate, serviceTimes, callTime, location }) => {
    const { error } = await supabase.from('setlists').update({
      service_date: serviceDate || null, service_times: serviceTimes || [], call_time: callTime || null, location: location || null,
    }).eq('id', id)
    if (get()._worshipError(error)) return false
    await get().loadDB()
    return true
  },

  loadServiceOrder: async (setlistId) => {
    const { data, error } = await supabase.from('setlist_items').select('*').eq('setlist_id', setlistId).order('position')
    if (get()._worshipError(error)) return
    set(s => ({ serviceOrder: { ...s.serviceOrder, [setlistId]: (data || []).map(r => ({
      id: r.id, position: r.position, kind: r.kind, title: r.title, who: r.who || '', lengthSec: r.length_sec || 0,
      songId: r.song_library_id || null, key: r.song_key || '', notes: r.notes || '', cues: r.cues || [],
    })) } }))
  },

  saveServiceItem: async (setlistId, item) => {
    const teamId = get().team?.id
    const row = {
      setlist_id: setlistId, team_id: teamId, position: item.position ?? 0, kind: item.kind || 'item',
      title: item.title, who: item.who || null, length_sec: item.lengthSec || 0,
      song_library_id: item.songId || null, song_key: item.key || null, notes: item.notes || null, cues: item.cues || [],
    }
    const { error } = item.id
      ? await supabase.from('setlist_items').update(row).eq('id', item.id)
      : await supabase.from('setlist_items').insert(row)
    if (get()._worshipError(error)) return false
    await get().loadServiceOrder(setlistId)
    return true
  },

  deleteServiceItem: async (setlistId, itemId) => {
    const { error } = await supabase.from('setlist_items').delete().eq('id', itemId)
    if (get()._worshipError(error)) return
    await get().loadServiceOrder(setlistId)
  },

  /** Writes positions 0..n-1 in the given order. */
  reorderServiceItems: async (setlistId, orderedIds) => {
    const items = get().serviceOrder[setlistId] || []
    set(s => ({ serviceOrder: { ...s.serviceOrder, [setlistId]: orderedIds.map((id, i) => ({ ...items.find(x => x.id === id), position: i })) } }))
    for (let i = 0; i < orderedIds.length; i++)
      await supabase.from('setlist_items').update({ position: i }).eq('id', orderedIds[i])
  },

  /** New order of a setlist's songs (ids of setlist_songs rows); shows at once, then saves. */
  reorderSetlistSongs: async (setlistId, orderedSetlistSongIds) => {
    set(s => ({ db: { ...s.db, setlists: s.db.setlists.map(sl => sl.id !== setlistId ? sl
      : { ...sl, songs: orderedSetlistSongIds.map(id => sl.songs.find(x => x.setlistSongId === id)).filter(Boolean) }) } }))
    for (let i = 0; i < orderedSetlistSongIds.length; i++) {
      const { error } = await supabase.from('setlist_songs').update({ position: i + 1 }).eq('id', orderedSetlistSongIds[i])
      if (error) { console.error(error); await get().loadDB(); return }
    }
  },

  updateSongChart: async (songId, { chart, timeSig, sequence, arrangementNotes, key }) => {
    const payload = { chart: chart ?? null, time_sig: timeSig || '4/4', sequence: sequence || null, arrangement_notes: arrangementNotes || null }
    if (key) payload.song_key = key
    const { error } = await supabase.from('song_library').update(payload).eq('id', songId)
    if (get()._worshipError(error)) return false
    await get().loadDB()
    return true
  },

  // Choir notes (migration 010): the rehearsal sheet kept with the song. MD only.
  choirNotesSchemaMissing: false,
  updateChoirNotes: async (songId, notes) => {
    const { data: saved, error } = await supabase.from('song_library').update({ choir_notes: normaliseNotes(notes) }).eq('id', songId).select('id')
    if (!error && !(saved || []).length) { console.error('updateChoirNotes: not allowed (no row changed)'); return false }
    if (error) {
      if (/choir_notes|schema cache/i.test(error.message || '')) set({ choirNotesSchemaMissing: true })
      else console.error('updateChoirNotes failed:', error)
      return false
    }
    // Reflect it straight away so the sheet doesn't flicker, then refresh from the server.
    set(st => ({ db: {
      ...st.db,
      library: st.db.library.map(x => x.id === songId ? { ...x, choirNotes: normaliseNotes(notes) } : x),
      setlists: st.db.setlists.map(sl => ({ ...sl, songs: sl.songs.map(x => x.id === songId ? { ...x, choirNotes: normaliseNotes(notes) } : x) })),
    } }))
    return true
  },

  loadAvailability: async () => {
    const teamId = get().team?.id
    if (!teamId) return
    const { data, error } = await supabase.from('member_availability').select('*').eq('team_id', teamId).order('from_date')
    if (get()._worshipError(error)) return
    set({ availability: (data || []).map(r => ({ id: r.id, memberId: r.member_id, from: r.from_date, to: r.to_date, note: r.note || '' })) })
  },

  addAvailability: async (from, to, note) => {
    const teamId = get().team?.id, memberId = get().teamMember?.id
    if (!teamId || !memberId) return false
    const [a, b] = from <= to ? [from, to] : [to, from]
    const { error } = await supabase.from('member_availability').insert({ team_id: teamId, member_id: memberId, from_date: a, to_date: b, note: note || null })
    if (get()._worshipError(error)) return false
    await get().loadAvailability()
    return true
  },

  removeAvailability: async (id) => {
    const { error } = await supabase.from('member_availability').delete().eq('id', id)
    if (get()._worshipError(error)) return
    await get().loadAvailability()
  },

  /** The block that keeps a member from serving on a date (YYYY-MM-DD), if any. */
  awayOn: (memberId, date) => {
    if (!date) return null
    return get().availability.find(b => b.memberId === memberId && b.from <= date && b.to >= date) || null
  },

  deleteSetlist: async (id) => {
    const { error } = await supabase.from('setlists').delete().eq('id', id)
    if (error) { console.error(error); return }
    await get().loadDB()
  },
  addSong: async (setlistId, title, key, bpm) => {
    const teamId = get().team?.id
    const sl = get().db.setlists.find(s => s.id === setlistId)
    const position = sl ? sl.songs.length + 1 : 1
    const createdByName = get().teamMember?.name || null
    const { data: libSong, error: libErr } = await supabase.from('song_library').insert({ title, song_key: key, bpm: wholeBpm(bpm), team_id: teamId, created_by_name: createdByName }).select().single()
    if (libErr) {
      const msg = `Failed to create song: ${libErr.message || libErr.code || 'Unknown error'}`
      console.error(msg, libErr)
      set({ dbError: msg })
      return { error: msg }
    }
    const { error: ssErr } = await supabase.from('setlist_songs').insert({ setlist_id: setlistId, song_library_id: libSong.id, position, team_id: teamId })
    if (ssErr) {
      const msg = `Failed to add song to setlist: ${ssErr.message || ssErr.code || 'Unknown error'}`
      console.error(msg, ssErr)
      set({ dbError: msg })
      return { error: msg }
    }
    await get().loadDB()
    return { ok: true }
  },
  // Create a song directly in the library (no setlist needed) — used by the
  // Library page's "New Song" flow.
  createLibrarySong: async (title, key, bpm) => {
    const teamId = get().team?.id
    if (!teamId) return { error: 'You are not in a team.' }
    const createdByName = get().teamMember?.name || null
    const { data, error } = await supabase.from('song_library')
      .insert({ title, song_key: key, bpm: wholeBpm(bpm), team_id: teamId, created_by_name: createdByName })
      .select().single()
    if (error) {
      const msg = `Failed to create song: ${error.message || error.code}`
      console.error(msg, error)
      set({ dbError: msg })
      return { error: msg }
    }
    await get().loadDB()
    return { song: data }
  },
  addExistingSongToSetlist: async (setlistId, songLibraryId) => {
    const teamId = get().team?.id
    const sl = get().db.setlists.find(s => s.id === setlistId)
    const position = sl ? sl.songs.length + 1 : 1
    const { error } = await supabase.from('setlist_songs')
      .upsert({ setlist_id: setlistId, song_library_id: songLibraryId, position, team_id: teamId }, { onConflict: 'setlist_id,song_library_id' })
    if (error) { console.error(error); return }
    await get().loadDB()
  },
  updateSong: async (songId, title, key, bpm) => {
    const { error } = await supabase.from('song_library').update({ title, song_key: key, bpm: wholeBpm(bpm) }).eq('id', songId)
    if (error) {
      console.error(error)
      return { error: shareErrorText(error.message) || "Couldn't save the song. Check your connection and try again." }
    }
    await get().loadDB()
    return { ok: true }
  },
  // Removes a song from ONE setlist only — the song_library row (and its
  // audio) is untouched and stays available to add back or use elsewhere.
  deleteSong: async (songId, setlistSongId) => {
    const { data, error } = await supabase.from('setlist_songs').delete().eq('id', setlistSongId).select()
    if (error) {
      const msg = `Failed to remove song: ${error.message || error.code}`
      console.error(msg, error)
      set({ dbError: msg })
      return { error: msg }
    }
    if (!data || data.length === 0) {
      const msg = 'Remove did not go through — you may not have permission, or it was already removed.'
      console.error(msg, { setlistSongId })
      set({ dbError: msg })
      await get().loadDB()
      return { error: msg }
    }
    await get().loadDB()
    return { ok: true }
  },
  deleteSongFromLibrary: async (songId) => {
    // .select() after delete so we can tell "deleted" apart from "RLS quietly
    // matched zero rows" — a DELETE blocked by policy returns success with an
    // empty result, no error, which otherwise looks identical to a real delete.
    const { data, error } = await supabase.from('song_library').delete().eq('id', songId).select()
    if (error) {
      const msg = `Failed to delete song: ${error.message || error.code}`
      console.error(msg, error)
      set({ dbError: msg })
      return { error: msg }
    }
    if (!data || data.length === 0) {
      // Pull a diagnostic snapshot so the mismatch (wrong team, not approved,
      // song already gone, etc.) is visible instead of a dead end.
      const authUser = get().authUser
      const [{ data: memberships }, { data: songRow }] = await Promise.all([
        supabase.from('team_members').select('team_id, role, status').eq('user_id', authUser?.id),
        supabase.from('song_library').select('id, team_id, title').eq('id', songId).maybeSingle(),
      ])
      const diag = {
        yourMemberships: memberships || [],
        songStillExists: !!songRow,
        songTeamId: songRow?.team_id || null,
      }
      console.error('Delete blocked — diagnostic:', diag)
      const msg = `Delete did not go through — you may not have permission, or this song was already removed. [debug: ${JSON.stringify(diag)}]`
      set({ dbError: msg })
      await get().loadDB()
      return { error: msg }
    }
    set(s => { const copy = { ...s.audioBySong }; delete copy[songId]; return { audioBySong: copy } })
    await get().loadDB()
    return { ok: true }
  },

  // ══════════════════════════ PROFILE ══════════════════════════
  updateMyProfile: async ({ name, part, bio, avatarFile }) => {
    const authUser = get().authUser
    const teamMember = get().teamMember
    if (!authUser || !teamMember) return { error: 'Not signed in.' }

    const updates = {}
    if (name !== undefined) updates.name = name
    if (part !== undefined) updates.part = part
    if (bio !== undefined) updates.bio = bio

    if (avatarFile) {
      const ext = (avatarFile.name.split('.').pop() || 'jpg').toLowerCase()
      const path = `${authUser.id}/avatar-${Date.now()}.${ext}`
      const { error: upErr } = await supabase.storage.from('avatars').upload(path, avatarFile, { upsert: true })
      if (upErr) return { error: `Failed to upload photo: ${upErr.message}` }
      const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path)
      updates.avatar_url = pub.publicUrl
    }

    if (name !== undefined) {
      updates.initials = name.trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()
    }

    const { data, error } = await supabase.from('team_members').update(updates).eq('id', teamMember.id).select().single()
    if (error) {
      console.error(error)
      return { error: error.message }
    }
    // Update the local teamMember directly — NOT loadTeamMembership, which
    // also resets the current page and would kick you off the profile page.
    set({ teamMember: { ...teamMember, name: data.name, initials: data.initials, part: data.part, bio: data.bio, avatarUrl: data.avatar_url } })
    return { ok: true }
  },

  changeMyPassword: async (newPassword) => {
    if (newPassword.length < 6) return { error: 'Password must be at least 6 characters.' }
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) return { error: error.message }
    return { ok: true }
  },

  approveMember: async (memberId) => {
    const { error } = await supabase.from('team_members').update({ status: 'approved' }).eq('id', memberId)
    if (error) {
      console.error(error)
      // The database trigger blocks approvals beyond the plan's member cap
      if (/MEMBER_LIMIT_REACHED/i.test(error.message)) return { limitReached: true }
      return { error: error.message }
    }
    await get().loadDB()
    return { ok: true }
  },

  // ══════════════════════════ PLAN / BILLING ══════════════════════════
  // Trial, plan, members and storage, from hmd_team_plan (migration 015).
  // Falls back to the plan column alone on a database without 015.
  planInfo: null,
  planLimits: { free: 5, trial: 30, pro: 15, team: 30 },
  getPlanCap: () => {
    const info = get().planInfo
    if (info?.member_cap && info.team_id === get().team?.id) return info.member_cap
    const plan = get().team?.plan || 'free'
    return get().planLimits[plan] || 5
  },
  loadPlan: async () => {
    const teamId = get().team?.id
    if (!teamId) return null
    try {
      const { data, error } = await supabase.rpc('hmd_team_plan', { team: teamId })
      if (error) return null
      let info = data ? { ...data, team_id: teamId } : null
      // Songs saved in HarmonieMD's R2 bucket are counted by the website.
      if (info) {
        try {
          const { data: sess } = await supabase.auth.getSession()
          const r = await fetch(`${SITE}/api/usage/${teamId}`, { headers: { Authorization: `Bearer ${sess?.session?.access_token || ''}` } })
          if (r.ok) { const u = await r.json(); info = { ...info, storage_used: Number(info.storage_used || 0) + Number(u.r2_bytes || 0) } }
        } catch { /* website not reachable: show what Supabase knows */ }
      }
      set({ planInfo: info })
      return info
    } catch { return null }
  },
  // provider: 'card' (Stripe) | 'momo' (Paystack: mobile money, cedis)
  // tier: 'pro' | 'team' | 'storage' (storage is mobile money only)
  startCheckout: async (tier, provider = 'card') => {
    if (!SHOW_PLAN_SALES) return { error: 'Plans can\'t be bought in this app.' }
    const fn = provider === 'momo' ? 'paystack-checkout' : 'create-checkout'
    try {
      const { data, error } = await supabase.functions.invoke(fn, { body: { tier, team_id: get().team?.id } })
      if (error) {
        // supabase-js hides the response body behind FunctionsHttpError — dig
        // out the real reason instead of showing a generic "non-2xx" message.
        let detail = '', contact = false
        try {
          const body = await error.context?.json()
          if (body?.error) detail = body.error
          contact = !!body?.contact
        } catch {
          try { detail = await error.context?.text() } catch { /* no body */ }
        }
        return { error: detail || 'Checkout did not open. Please try again.', contact }
      }
      if (data?.url) {
        // Remember a mobile-money reference so the app can confirm it when
        // the MD comes back, even if Paystack's return link opens elsewhere.
        if (data.reference) { try { localStorage.setItem('hmd_pending_paystack', data.reference) } catch { /* private mode */ } }
        // In the Android and desktop apps, pay in the real browser; on the web, in this tab.
        const native = !!(window.Capacitor?.isNativePlatform?.() || /Electron/i.test(navigator.userAgent))
        if (native) window.open(data.url, '_blank')
        else window.location.assign(data.url)
        return { ok: true }
      }
      return { error: 'Checkout did not open. Please try again.' }
    } catch {
      return { error: 'Could not reach the payment service. Check your connection and try again.' }
    }
  },
  // Paystack sends the buyer back with ?reference=...; this asks the
  // server to check it with Paystack and switch the plan on.
  confirmPaystack: async (reference) => {
    try {
      const { data, error } = await supabase.functions.invoke('paystack-confirm', { body: { reference } })
      if (error) {
        let detail = ''
        try { detail = (await error.context?.json())?.error || '' } catch { /* no body */ }
        return { error: detail || 'Could not check the payment yet.' }
      }
      if (data?.pending) {
        // A checkout that was closed or failed will never clear; stop checking it.
        if (['abandoned', 'failed', 'reversed'].includes(data.status)) { try { if (localStorage.getItem('hmd_pending_paystack') === reference) localStorage.removeItem('hmd_pending_paystack') } catch { /* private mode */ } }
        return { pending: true, status: data.status }
      }
      try { if (localStorage.getItem('hmd_pending_paystack') === reference) localStorage.removeItem('hmd_pending_paystack') } catch { /* private mode */ }
      await get().loadPlan()
      return { ok: true, tier: data?.tier }
    } catch {
      return { error: 'Could not reach the payment service.' }
    }
  },
  toggleAMD: async (memberId) => {
    const m = get().db.members.find(x => x.id === memberId)
    if (!m) return
    const newRole = m.role === 'amd' ? 'choir' : 'amd'
    const { error } = await supabase.from('team_members').update({ role: newRole }).eq('id', memberId)
    if (error) { console.error(error); return }
    await get().loadDB()
  },
  removeMember: async (memberId) => {
    const { error } = await supabase.from('team_members').delete().eq('id', memberId)
    if (error) { console.error(error); return }
    await get().loadDB()
  },

  // ══════════════════════════ ASSIGNMENTS ══════════════════════════
  assignmentsBySong: {},
  loadAssignments: async (songId) => {
    const { data, error } = await supabase.from('song_assignments').select('*, team_members(name, initials, part)').eq('song_id', songId)
    if (error) { console.error(error); return }
    const mapped = (data || []).map(a => ({
      id: a.id, song_id: a.song_id, member_id: a.member_id, assignment_type: a.assignment_type, part: a.part,
      member_name: a.team_members?.name, member_initials: a.team_members?.initials,
    }))
    set(s => ({ assignmentsBySong: { ...s.assignmentsBySong, [songId]: mapped } }))
  },
  setAssignment: async (songId, memberId, type, part) => {
    const teamId = get().team?.id
    const { error } = await supabase.from('song_assignments')
      .upsert({ song_id: songId, member_id: memberId, assignment_type: type, part: part || null, team_id: teamId }, { onConflict: 'song_id,member_id,assignment_type' })
    if (error) { console.error(error); return }
    await get().loadAssignments(songId)
  },
  removeAssignment: async (assignmentId, songId) => {
    const { error } = await supabase.from('song_assignments').delete().eq('id', assignmentId)
    if (error) { console.error(error); return }
    await get().loadAssignments(songId)
  },

  // ══════════════════════════ ATTENDANCE ══════════════════════════
  attendance: [],
  loadAttendance: async (setlistId) => {
    const { data, error } = await supabase.from('setlist_attendance').select('*, team_members(name, initials, part)').eq('setlist_id', setlistId)
    if (error) { console.error(error); return }
    set({ attendance: (data || []).map(a => ({
      id: a.id, setlist_id: a.setlist_id, member_id: a.member_id, status: a.status, position: a.position || '',
      member_name: a.team_members?.name, member_initials: a.team_members?.initials, member_part: a.team_members?.part,
    })) })
  },
  inviteMember: async (setlistId, memberId) => {
    const teamId = get().team?.id
    const { error } = await supabase.from('setlist_attendance').upsert({ setlist_id: setlistId, member_id: memberId, status: 'invited', team_id: teamId }, { onConflict: 'setlist_id,member_id' })
    if (error) { console.error(error); return }
    await get().loadAttendance(setlistId)
  },
  removeFromSetlist: async (attendanceId, setlistId) => {
    const { error } = await supabase.from('setlist_attendance').delete().eq('id', attendanceId)
    if (error) { console.error(error); return }
    await get().loadAttendance(setlistId)
  },
  /** MD: what this person plays or sings at this service. */
  setPosition: async (attendanceId, setlistId, position) => {
    const value = (position || '').trim()
    set(s => ({ attendance: s.attendance.map(a => a.id === attendanceId ? { ...a, position: value } : a) }))
    const { error } = await supabase.from('setlist_attendance').update({ position: value || null }).eq('id', attendanceId)
    if (error) { console.error(error); await get().loadAttendance(setlistId); return false }
    return true
  },
  /** MD: copies another service's order and team (with positions) into this one. */
  copyService: async (fromId, toId) => {
    const teamId = get().team?.id
    const [items, people, mineItems, minePeople] = await Promise.all([
      supabase.from('setlist_items').select('*').eq('setlist_id', fromId).order('position'),
      supabase.from('setlist_attendance').select('*').eq('setlist_id', fromId),
      supabase.from('setlist_items').select('id').eq('setlist_id', toId),
      supabase.from('setlist_attendance').select('member_id').eq('setlist_id', toId),
    ])
    const failed = [items, people, mineItems, minePeople].find(r => r.error)
    if (failed) { console.error(failed.error); return false }
    let next = mineItems.data.length
    const newItems = items.data.map(r => ({
      setlist_id: toId, team_id: teamId, kind: r.kind, title: r.title, who: r.who, length_sec: r.length_sec,
      song_library_id: r.song_library_id, song_key: r.song_key, notes: r.notes, cues: r.cues, position: next++,
    }))
    if (newItems.length) {
      const { error } = await supabase.from('setlist_items').insert(newItems)
      if (error) { console.error(error); return false }
    }
    const already = new Set(minePeople.data.map(r => r.member_id))
    const newPeople = people.data.filter(r => !already.has(r.member_id)).map(r => {
      const row = { setlist_id: toId, team_id: teamId, member_id: r.member_id, status: 'invited' }
      if (r.position) row.position = r.position
      return row
    })
    if (newPeople.length) {
      const { error } = await supabase.from('setlist_attendance').insert(newPeople)
      if (error) { console.error(error); return false }
    }
    await Promise.all([get().loadServiceOrder(toId), get().loadAttendance(toId)])
    return true
  },
  respondAttendance: async (attendanceId, setlistId, status) => {
    const { data, error } = await supabase.from('setlist_attendance').update({ status }).eq('id', attendanceId).select('id')
    if (error || !(data || []).length) { console.error(error || 'respondAttendance: no row changed'); return { error: "Couldn't send that. Check your connection and try again." } }
    await get().loadAttendance(setlistId)
    return { ok: true }
  },

  // ══════════════════════════ EXPLORER (public songs) ══════════════════════════
  explorerSongs: [],      // what this person sees: every shared song except from teams they blocked
  _explorerAll: [],
  blockedTeams: localBlocks(), // [{ id, name }]
  isAdmin: false,         // one of HarmonieMD's own admins (app_admins)
  adminReports: null,
  _applyBlocks: () => set(s => {
    const off = new Set(s.blockedTeams.map(b => b.id))
    return { explorerSongs: s._explorerAll.filter(x => !off.has(x.teamId)) }
  }),
  // Signed in: the list on the account. Not signed in: this device's list.
  loadBlocks: async () => {
    if (!get().authUser) { set({ blockedTeams: localBlocks() }); get()._applyBlocks(); return }
    const { data, error } = await supabase.from('team_blocks').select('team_id, team_name')
    if (error) { console.error('Blocked teams did not load:', error); return }
    set({ blockedTeams: (data || []).map(b => ({ id: b.team_id, name: b.team_name })) })
    get()._applyBlocks()
  },
  blockTeam: async (teamId, name) => {
    const authUser = get().authUser
    const next = [...get().blockedTeams.filter(b => b.id !== teamId), { id: teamId, name }]
    if (authUser) {
      const { error } = await supabase.from('team_blocks').upsert({ user_id: authUser.id, team_id: teamId, team_name: name || null }, { onConflict: 'user_id,team_id' })
      if (error) { console.error(error); return { error: "Couldn't block this team. Check your connection and try again." } }
    } else saveLocalBlocks(next)
    set({ blockedTeams: next })
    get()._applyBlocks()
    return { ok: true }
  },
  unblockTeam: async (teamId) => {
    const authUser = get().authUser
    const next = get().blockedTeams.filter(b => b.id !== teamId)
    if (authUser) {
      const { error } = await supabase.from('team_blocks').delete().eq('user_id', authUser.id).eq('team_id', teamId)
      if (error) { console.error(error); return { error: "Couldn't unblock this team. Check your connection and try again." } }
    } else saveLocalBlocks(next)
    set({ blockedTeams: next })
    get()._applyBlocks()
    return { ok: true }
  },
  // Saved for the admin list, and emailed so it's seen the same day. Either one is enough.
  reportSong: async (song, reason, details) => {
    const { data, error } = await supabase.rpc('hmd_report_song', { p_song: song.id, p_reason: reason, p_details: details || null })
    if (error) console.error('Report not saved:', error)
    if (data?.reason === 'TOO_MANY') return { error: "You've sent a lot of reports today. Please email us instead." }
    if (data?.reason === 'NOT_FOUND') return { error: 'This song is no longer shared.' }
    const emailed = await emailReport({ song, reason, details })
    return data?.ok || emailed ? { ok: true } : { error: "Couldn't send the report. Check your connection and try again, or email us." }
  },
  checkAdmin: async () => {
    if (!get().authUser) return
    const { data } = await supabase.rpc('hmd_is_admin')
    set({ isAdmin: data === true })
  },
  loadAdminReports: async () => {
    const { data, error } = await supabase.rpc('hmd_admin_reports')
    if (error) { console.error(error); return { error: "Couldn't load the reports. Check your connection and try again." } }
    set({ adminReports: data || [] })
    return { ok: true }
  },
  moderateReport: async (id, action) => {
    const { data, error } = await supabase.rpc('hmd_admin_moderate', { p_report: id, p_action: action })
    if (error || !data?.ok) { console.error(error || data); return { error: "That didn't go through. Check your connection and try again." } }
    await Promise.all([get().loadAdminReports(), get().loadExplorer()])
    return { ok: true }
  },
  explorerLoading: false,
  explorerError: null,
  myRatings: {}, // songId -> 1..5, for the current signed-in user
  loadExplorer: async () => {
    set({ explorerLoading: true, explorerError: null })
    const [{ data, error }] = await Promise.all([supabase.from('public_songs').select('*').order('title'), get().loadBlocks()])
    if (error) {
      console.error('Explorer load failed:', error)
      set({ explorerLoading: false, explorerError: "Couldn't load songs. Check your connection and try again." })
      return
    }
    set({
      _explorerAll: (data || []).map(s => ({
        id: s.id, title: s.title, key: s.song_key, bpm: s.bpm,
        teamId: s.team_id, teamName: s.team_name,
        category: s.category || 'Other', coverImageUrl: s.cover_image_url || null,
        creatorName: s.created_by_name || null,
        avgRating: Number(s.avg_rating) || 0, ratingCount: s.rating_count || 0,
      })),
      explorerLoading: false,
    })
    get()._applyBlocks()
    const authUser = get().authUser
    if (authUser) {
      const { data: mine } = await supabase.from('song_ratings').select('song_id, rating').eq('user_id', authUser.id)
      const map = {}
      ;(mine || []).forEach(r => { map[r.song_id] = r.rating })
      set({ myRatings: map })
    }
  },
  // Rate (or change your rating for) a public song. Signed-in users only —
  // the caller should prompt sign-in first if there's no authUser.
  rateSong: async (songId, rating) => {
    const authUser = get().authUser
    if (!authUser) return { error: 'Sign in to rate songs.' }
    const { error } = await supabase.from('song_ratings')
      .upsert({ song_id: songId, user_id: authUser.id, rating }, { onConflict: 'song_id,user_id' })
    if (error) { console.error(error); return { error: error.message } }
    set(s => ({ myRatings: { ...s.myRatings, [songId]: rating } }))
    await get().loadExplorer()
    return { ok: true }
  },
  // Unpublish — no image/category required, just flip the flag back.
  unpublishSong: async (songId) => {
    const { error } = await supabase.from('song_library').update({ is_public: false }).eq('id', songId)
    if (error) { console.error(error); return { error: error.message } }
    await get().loadDB()
    return { ok: true }
  },
  // Publish to Explore — requires a category and a cover image (uploaded to
  // the public 'song-covers' bucket, path scoped by team so storage RLS can
  // verify the uploader belongs to the team that owns the song).
  /** Uploads a cover picture (cropped square, JPEG) and returns its public address. */
  uploadCoverFile: async (songId, file) => {
    const teamId = get().team?.id
    if (!teamId) return { error: 'You are not in a team.' }
    let blob
    try { blob = await squareJpeg(file) } catch (e) { return { error: e.message } }
    if (!blob) return { error: "Couldn't prepare the picture." }
    // Path starts with the team id: the song-covers storage policy checks it.
    const path = `${teamId}/${songId}-${Date.now()}.jpg`
    const { error } = await supabase.storage.from('song-covers').upload(path, blob, { contentType: 'image/jpeg', upsert: true })
    if (error) return { error: `Failed to upload cover image: ${error.message}` }
    return { url: supabase.storage.from('song-covers').getPublicUrl(path).data.publicUrl }
  },
  /** MD: sets a song's cover (album art) for the library, setlists and Explore. */
  setSongCover: async (songId, file) => {
    const up = await get().uploadCoverFile(songId, file)
    if (up.error) return up
    return get()._saveCover(songId, up.url)
  },
  removeSongCover: async (songId) => get()._saveCover(songId, null),
  _saveCover: async (songId, url) => {
    const { data: saved, error } = await supabase.from('song_library').update({ cover_image_url: url }).eq('id', songId).select('id')
    if (error) return { error: `Couldn't save the cover: ${error.message}` }
    if (!(saved || []).length) return { error: 'Only the music director can change the cover.' }
    set(st => ({ db: { ...st.db,
      library: st.db.library.map(x => x.id === songId ? { ...x, coverImageUrl: url } : x),
      setlists: st.db.setlists.map(sl => ({ ...sl, songs: sl.songs.map(x => x.id === songId ? { ...x, coverImageUrl: url } : x) })),
    } }))
    return { ok: true }
  },

  publishSongToExplorer: async (songId, { category, imageFile }) => {
    const teamId = get().team?.id
    if (!teamId) return { error: 'You are not in a team.' }
    if (!category) return { error: 'Please choose a category.' }
    const existing = (get().db.library || []).find(x => x.id === songId)?.coverImageUrl || null
    if (!imageFile && !existing) return { error: 'A cover image is required to publish.' }
    let coverUrl = existing
    if (imageFile) {
      const res = await get().uploadCoverFile(songId, imageFile)
      if (res.error) return res
      coverUrl = res.url
    }
    const pub = { publicUrl: coverUrl }
    const { error } = await supabase.from('song_library')
      .update({ is_public: true, category, cover_image_url: pub.publicUrl })
      .eq('id', songId)
    if (error) {
      const msg = shareErrorText(error.message) || `Failed to publish: ${error.message}`
      console.error(msg, error)
      return { error: msg }
    }
    await get().loadDB()
    return { ok: true }
  },

  // ══════════════════════════ ANNOUNCEMENTS ══════════════════════════
  announcements: [],
  announcementsLoaded: false,
  loadAnnouncements: async () => {
    const teamId = get().team?.id
    if (!teamId) return
    const { data, error } = await supabase.from('announcements').select('*, team_members(name, initials)').eq('team_id', teamId).order('created_at', { ascending: false })
    if (error) { console.error(error); set({ announcementsLoaded: true }); return }
    set({ announcementsLoaded: true, announcements: (data || []).map(a => ({ id: a.id, title: a.title, body: a.body, priority: a.priority, createdAt: a.created_at, createdBy: a.team_members?.name })) })
  },
  createAnnouncement: async (title, body, priority) => {
    const teamId = get().team?.id
    const { error } = await supabase.from('announcements').insert({ title, body, priority: priority || 'normal', team_id: teamId, created_by: get().teamMember?.id })
    if (error) { console.error(error); return }
    await get().loadAnnouncements()
  },
  deleteAnnouncement: async (id) => {
    const { error } = await supabase.from('announcements').delete().eq('id', id)
    if (error) { console.error(error); return }
    await get().loadAnnouncements()
  },

  // ══════════════════════════ PER-SONG AUDIO STATE (clip-based) ══════════════════════════
  audioBySong: {},

  // Local-first sync state: songs with device-only work not yet saved online,
  // and songs currently uploading.
  unsavedBySong: {},
  syncingBySong: {},
  setSongUnsaved: (songId, v) => set(s => ({ unsavedBySong: { ...s.unsavedBySong, [songId]: !!v } })),
  setSongSyncing: (songId, v) => set(s => ({ syncingBySong: { ...s.syncingBySong, [songId]: !!v } })),

  ensureSongAudio: (songId) => {
    if (!songId) return
    if (get().audioBySong[songId]) return
    set(s => ({ audioBySong: { ...s.audioBySong, [songId]: freshSongAudio() } }))
  },
  getSongAudio: (songId) => get().audioBySong[songId] || freshSongAudio(),
  // Drop a song's cached audio state so the next load pulls fresh from cloud
  // (used after a direct upload replaces its clips).
  resetSongAudio: (songId) => {
    set(s => {
      const next = { ...s.audioBySong }
      delete next[songId]
      return { audioBySong: next }
    })
  },
  setSongAudioField: (songId, field, value) => {
    set(s => {
      const existing = s.audioBySong[songId] || freshSongAudio()
      return { audioBySong: { ...s.audioBySong, [songId]: { ...existing, [field]: value } } }
    })
  },
  updateSongTrack: (songId, trackKey, updates) => {
    set(s => {
      const existing = s.audioBySong[songId] || freshSongAudio()
      return { audioBySong: { ...s.audioBySong, [songId]: { ...existing, tracks: { ...existing.tracks, [trackKey]: { ...existing.tracks[trackKey], ...updates } } } } }
    })
  },
  updateSongChoir: (songId, choirKey, updates) => {
    set(s => {
      const existing = s.audioBySong[songId] || freshSongAudio()
      return { audioBySong: { ...s.audioBySong, [songId]: { ...existing, choir: { ...existing.choir, [choirKey]: { ...existing.choir[choirKey], ...updates } } } } }
    })
  },
  setSongWaveData: (songId, trackKey, data) => {
    set(s => {
      const existing = s.audioBySong[songId] || freshSongAudio()
      return { audioBySong: { ...s.audioBySong, [songId]: { ...existing, waveData: { ...existing.waveData, [trackKey]: data } } } }
    })
  },
  setSongPanAngle: (songId, trackKey, angle) => {
    set(s => {
      const existing = s.audioBySong[songId] || freshSongAudio()
      return { audioBySong: { ...s.audioBySong, [songId]: { ...existing, panAngles: { ...existing.panAngles, [trackKey]: angle } } } }
    })
  },

  // Clip management
  setTrackClips: (songId, trackKey, clips) => {
    set(s => {
      const existing = s.audioBySong[songId] || freshSongAudio()
      return {
        audioBySong: {
          ...s.audioBySong,
          [songId]: {
            ...existing,
            tracks: { ...existing.tracks, [trackKey]: { ...existing.tracks[trackKey], clips, hasAudio: clips.length > 0 } }
          }
        }
      }
    })
  },
  toggleArm: (songId, trackKey) => {
    if (!canRecordHere) return
    const songAudio = get().getSongAudio(songId)
    const track = songAudio.tracks[trackKey]
    get().updateSongTrack(songId, trackKey, { armed: !track.armed })
  },

  // ══════════════════════════ TRANSPORT ══════════════════════════
  isPlaying: false,
  isPaused: false,
  isLooping: false,
  punchMode: false,
  // ── Recording latency compensation ──
  // roundTripLatency is MEASURED by the calibrator (speaker -> air -> mic) and
  // is the real electrical latency of this machine's audio path. It persists
  // across restarts — recalibrating on every launch would be absurd, and an
  // uncalibrated session silently records out of sync.
  roundTripLatency: (() => { try { const v = parseFloat(localStorage.getItem('hmd_round_trip_latency')); return isNaN(v) ? null : v } catch (e) { return null } })(),
  latencyCalibratedAt: (() => { try { return localStorage.getItem('hmd_latency_calibrated_at') || null } catch (e) { return null } })(),
  manualLatencyOffset: (() => { try { const v = parseFloat(localStorage.getItem('hmd_manual_latency')); return isNaN(v) ? 0 : v } catch (e) { return 0 } })(),
  pitchShift: 0,
  speed: 1,
  globalReverb: 0.15,
  loopStart: 0,
  loopEnd: 1,
  songDuration: 0,
  playheadPos: 0,
  playStartTime: 0,
  playStartOffset: 0,
  recording: {},
  inputMonitoring: true,

  setPlaying: (v) => set({ isPlaying: v }),
  setPaused: (v) => set({ isPaused: v }),
  setLooping: (v) => set({ isLooping: v }),
  setPunchMode: (v) => set({ punchMode: v }),
  setManualLatencyOffset: (v) => {
    try { localStorage.setItem('hmd_manual_latency', String(v)) } catch (e) {}
    set({ manualLatencyOffset: v })
  },
  setRoundTripLatency: (v) => {
    try {
      if (v === null) { localStorage.removeItem('hmd_round_trip_latency'); localStorage.removeItem('hmd_latency_calibrated_at') }
      else {
        localStorage.setItem('hmd_round_trip_latency', String(v))
        localStorage.setItem('hmd_latency_calibrated_at', new Date().toISOString())
      }
    } catch (e) {}
    set({ roundTripLatency: v, latencyCalibratedAt: v === null ? null : new Date().toISOString() })
  },
  setPitch: (v) => set({ pitchShift: v }),
  setSpeed: (v) => set({ speed: v }),
  setReverb: (v) => set({ globalReverb: v }),
  setLoopStart: (v) => set({ loopStart: v }),
  setLoopEnd: (v) => set({ loopEnd: v }),
  setSongDuration: (v) => set({ songDuration: v }),
  setPlayheadPos: (v) => set({ playheadPos: v }),
  setPlayStart: (time, offset) => set({ playStartTime: time, playStartOffset: offset }),
  setRecording: (key, v) => set(s => ({ recording: { ...s.recording, [key]: v } })),

  resetTransportForNewSong: () => set({
    isPlaying: false, isPaused: false, isLooping: false, punchMode: false,
    pitchShift: 0, speed: 1, globalReverb: 0.15,
    loopStart: 0, loopEnd: 1, songDuration: 0,
    playheadPos: 0, playStartTime: 0, playStartOffset: 0,
  }),

  // ══════════════════════════ PRACTICED ══════════════════════════
  practicedSongs: {},
  markPracticed: async (songId, setlistId) => {
    // Singers can't write setlist_songs, so the count goes up through a function
    // that checks they're on the team (migration 014).
    const { error } = await supabase.rpc('hmd_mark_practiced', { p_setlist: setlistId, p_song: songId })
    if (error) { console.error(error); return { error: "Couldn't save that. Check your connection and try again." } }
    set(s => ({ practicedSongs: { ...s.practicedSongs, [songId]: true } }))
    await get().loadDB()
    return { ok: true }
  },

  // ══════════════════════════ HELPERS ══════════════════════════
  getSetlist: () => get().db.setlists.find(s => s.id === get().currentSetlistId),
  getSong: () => {
    const sl = get().db.setlists.find(s => s.id === get().currentSetlistId)
    return sl ? sl.songs.find(s => s.id === get().currentSongId) : null
  },
  getSongIndex: () => {
    const sl = get().db.setlists.find(s => s.id === get().currentSetlistId)
    return sl ? sl.songs.findIndex(s => s.id === get().currentSongId) : -1
  },
}))

export { TRACK_KEYS }
