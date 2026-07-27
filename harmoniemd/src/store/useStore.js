import { create } from 'zustand'
import { supabase } from '../lib/supabase'

function genJoinCode(name) {
  const prefix = name.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'TEAM'
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `${prefix}-${rand}`
}

const TRACK_KEYS = ['song', 'soprano_l', 'soprano_r', 'alto_l', 'alto_r', 'tenor_l', 'tenor_r']

const TRACK_META = {
  song:      { color: '#10b981', label: 'Song' },
  soprano_l: { color: '#a78bfa', label: 'Soprano 1' },
  soprano_r: { color: '#c4b5fd', label: 'Soprano 2' },
  alto_l:    { color: '#2dd4bf', label: 'Alto 1' },
  alto_r:    { color: '#5eead4', label: 'Alto 2' },
  tenor_l:   { color: '#fbbf24', label: 'Tenor 1' },
  tenor_r:   { color: '#fde68a', label: 'Tenor 2' },
}

const CHOIR_META = {
  song:    { color: '#10b981', label: 'Song' },
  soprano: { color: '#a78bfa', label: 'Soprano' },
  alto:    { color: '#2dd4bf', label: 'Alto' },
  tenor:   { color: '#fbbf24', label: 'Tenor' },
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
    panAngles: { song: 0, soprano_l: -63, soprano_r: 63, alto_l: -45, alto_r: 45, tenor_l: -54, tenor_r: 54 },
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
      if (session?.user) await get().loadTeamMembership(session.user)
      else set({ authUser: null, teamMember: null, team: null, page: 'setlists' })
    })
  },

  loadTeamMembership: async (authUser) => {
    set({ authUser, authLoading: true })
    const { data: tm, error } = await supabase
      .from('team_members')
      .select('*, teams(id, name, join_code)')
      .eq('user_id', authUser.id)
      .maybeSingle()

    if (error) { console.error(error); set({ authLoading: false, authError: error.message }); return }
    if (!tm) { set({ teamMember: null, team: null, authLoading: false }); return }

    set({
      teamMember: { id: tm.id, team_id: tm.team_id, name: tm.name, initials: tm.initials, part: tm.part, role: tm.role, status: tm.status },
      team: tm.teams,
      authLoading: false
    })
    if (tm.status === 'approved') await get().loadDB()
  },

  signUp: async (email, password) => {
    const { data, error } = await supabase.auth.signUp({ email, password })
    return error ? { error: error.message } : { data }
  },
  signIn: async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    return error ? { error: error.message } : { data }
  },
  signOut: async () => {
    await supabase.auth.signOut()
    set({ authUser: null, teamMember: null, team: null, page: 'setlists', db: { members: [], setlists: [], library: [] }, audioBySong: {} })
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
    const { data: team, error: teamErr } = await supabase.from('teams').select('*').eq('join_code', joinCode.trim().toUpperCase()).maybeSingle()
    if (teamErr) return { error: teamErr.message }
    if (!team) return { error: 'Invalid join code. Double-check with your Music Director.' }
    const initials = yourName.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
    const { error: memErr } = await supabase.from('team_members').insert({ team_id: team.id, user_id: authUser.id, name: yourName, initials, part: yourPart || 'Choir', role: 'choir', status: 'pending' })
    if (memErr) return { error: memErr.message }
    await get().loadTeamMembership(authUser)
    return { success: true }
  },

  // ══════════════════════════ NAVIGATION ══════════════════════════
  page: 'setlists',
  currentSetlistId: null,
  currentSongId: null,
  mode: 'md',
  setPage: (page, setlistId = null, songId = null) => set({ page, currentSetlistId: setlistId, currentSongId: songId }),
  setMode: (mode) => set({ mode }),

  // ══════════════════════════ DATABASE ══════════════════════════
  db: { members: [], setlists: [], library: [] },
  dbLoading: true,
  dbError: null,

  loadDB: async () => {
    const teamId = get().team?.id
    if (!teamId) return
    set({ dbLoading: true, dbError: null })
    try {
      const { data: members, error: mErr } = await supabase.from('team_members').select('*').eq('team_id', teamId).order('created_at')
      if (mErr) throw mErr
      const { data: setlists, error: slErr } = await supabase.from('setlists').select('*').eq('team_id', teamId).order('created_at', { ascending: false })
      if (slErr) throw slErr
      const { data: setlistSongs, error: ssErr } = await supabase.from('setlist_songs').select('*, song_library(*)').eq('team_id', teamId).order('position')
      if (ssErr) throw ssErr
      const { data: library, error: libErr } = await supabase.from('song_library').select('*').eq('team_id', teamId).order('title')
      if (libErr) throw libErr

      const mappedSetlists = setlists.map(sl => ({
        id: sl.id, title: sl.title, date: sl.date, status: sl.status, desc: sl.description || '', notes: sl.md_notes || '',
        songs: setlistSongs.filter(ss => ss.setlist_id === sl.id).map(ss => ({
          id: ss.song_library_id, setlistSongId: ss.id,
          title: ss.song_library?.title || '', key: ss.song_library?.song_key || '?', bpm: ss.song_library?.bpm || 0,
          practiced: ss.practiced_count || 0,
        }))
      }))
      const mappedMembers = members.map(m => ({
        id: m.id, userId: m.user_id, name: m.name, initials: m.initials, part: m.part, role: m.role, status: m.status, isAMD: m.role === 'amd'
      }))
      const mappedLibrary = (library || []).map(s => ({ id: s.id, title: s.title, key: s.song_key, bpm: s.bpm }))
      set({ db: { members: mappedMembers, setlists: mappedSetlists, library: mappedLibrary }, dbLoading: false })
    } catch (err) {
      console.error('Failed to load DB:', err)
      set({ dbError: err.message, dbLoading: false })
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
  deleteSetlist: async (id) => {
    const { error } = await supabase.from('setlists').delete().eq('id', id)
    if (error) { console.error(error); return }
    await get().loadDB()
  },
  addSong: async (setlistId, title, key, bpm) => {
    const teamId = get().team?.id
    const sl = get().db.setlists.find(s => s.id === setlistId)
    const position = sl ? sl.songs.length + 1 : 1
    const { data: libSong, error: libErr } = await supabase.from('song_library').insert({ title, song_key: key, bpm, team_id: teamId }).select().single()
    if (libErr) { console.error(libErr); return }
    const { error: ssErr } = await supabase.from('setlist_songs').insert({ setlist_id: setlistId, song_library_id: libSong.id, position, team_id: teamId })
    if (ssErr) { console.error(ssErr); return }
    await get().loadDB()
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
    const { error } = await supabase.from('song_library').update({ title, song_key: key, bpm }).eq('id', songId)
    if (error) { console.error(error); return }
    await get().loadDB()
  },
  deleteSong: async (songId, setlistSongId) => {
    const { error } = await supabase.from('setlist_songs').delete().eq('id', setlistSongId)
    if (error) { console.error(error); return }
    await get().loadDB()
  },
  deleteSongFromLibrary: async (songId) => {
    const { error } = await supabase.from('song_library').delete().eq('id', songId)
    if (error) { console.error(error); return }
    set(s => { const copy = { ...s.audioBySong }; delete copy[songId]; return { audioBySong: copy } })
    await get().loadDB()
  },

  approveMember: async (memberId) => {
    const { error } = await supabase.from('team_members').update({ status: 'approved' }).eq('id', memberId)
    if (error) { console.error(error); return }
    await get().loadDB()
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
      id: a.id, setlist_id: a.setlist_id, member_id: a.member_id, status: a.status,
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
  respondAttendance: async (attendanceId, setlistId, status) => {
    const { error } = await supabase.from('setlist_attendance').update({ status }).eq('id', attendanceId)
    if (error) { console.error(error); return }
    await get().loadAttendance(setlistId)
  },

  // ══════════════════════════ ANNOUNCEMENTS ══════════════════════════
  announcements: [],
  loadAnnouncements: async () => {
    const teamId = get().team?.id
    if (!teamId) return
    const { data, error } = await supabase.from('announcements').select('*, team_members(name, initials)').eq('team_id', teamId).order('created_at', { ascending: false })
    if (error) { console.error(error); return }
    set({ announcements: (data || []).map(a => ({ id: a.id, title: a.title, body: a.body, priority: a.priority, createdAt: a.created_at, createdBy: a.team_members?.name })) })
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

  ensureSongAudio: (songId) => {
    if (!songId) return
    if (get().audioBySong[songId]) return
    set(s => ({ audioBySong: { ...s.audioBySong, [songId]: freshSongAudio() } }))
  },
  getSongAudio: (songId) => get().audioBySong[songId] || freshSongAudio(),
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
    const songAudio = get().getSongAudio(songId)
    const track = songAudio.tracks[trackKey]
    get().updateSongTrack(songId, trackKey, { armed: !track.armed })
  },

  // ══════════════════════════ TRANSPORT ══════════════════════════
  isPlaying: false,
  isPaused: false,
  isLooping: false,
  punchMode: false,
  manualLatencyOffset: 0, // user-adjustable fine-tune in seconds, added on top of auto-detected latency
  pitchShift: 0,
  speed: 1,
  globalReverb: 0,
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
  setManualLatencyOffset: (v) => set({ manualLatencyOffset: v }),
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
    pitchShift: 0, speed: 1, globalReverb: 0,
    loopStart: 0, loopEnd: 1, songDuration: 0,
    playheadPos: 0, playStartTime: 0, playStartOffset: 0,
  }),

  // ══════════════════════════ PRACTICED ══════════════════════════
  practicedSongs: {},
  markPracticed: async (songId, setlistId) => {
    set(s => ({ practicedSongs: { ...s.practicedSongs, [songId]: true } }))
    const { data, error: fetchErr } = await supabase.from('setlist_songs').select('practiced_count').eq('song_library_id', songId).eq('setlist_id', setlistId).single()
    if (fetchErr) { console.error(fetchErr); return }
    const newCount = (data?.practiced_count || 0) + 1
    const { error } = await supabase.from('setlist_songs').update({ practiced_count: newCount }).eq('song_library_id', songId).eq('setlist_id', setlistId)
    if (error) { console.error(error); return }
    await get().loadDB()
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
