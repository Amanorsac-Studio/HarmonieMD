// DEV-ONLY demo seeder — used to capture marketing screenshots against the
// real UI with representative content. Never bundled in production (guarded by
// import.meta.env.DEV at the call site) and activated only via ?demo=1.
import { useStore } from './store/useStore'

// Musical-looking envelope so waveforms read as a real performance rather
// than noise: phrases with breaths between them.
function makePeaks(n, seed = 1, density = 1) {
  const p = new Float32Array(n)
  let s = seed
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < n; i++) {
    const t = i / n
    const phrase = Math.sin(t * Math.PI * 7) * 0.5 + 0.5      // long phrases
    const breath = Math.sin(t * Math.PI * 31) * 0.25 + 0.75   // syllables
    const gate = phrase > 0.18 ? 1 : 0                         // rests
    p[i] = Math.min(1, gate * phrase * breath * (0.55 + rnd() * 0.45) * density)
  }
  return p
}

function cover(c1, c2, label) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/>
    </linearGradient></defs>
    <rect width="600" height="600" fill="url(#g)"/>
    <circle cx="480" cy="120" r="180" fill="rgba(255,255,255,0.10)"/>
    <circle cx="120" cy="500" r="140" fill="rgba(0,0,0,0.12)"/>
    <text x="50%" y="52%" text-anchor="middle" font-family="Inter,system-ui,sans-serif"
      font-size="64" font-weight="800" fill="rgba(255,255,255,0.92)">${label}</text>
  </svg>`
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg)
}

const TEAM_ID = 'demo-team'

const LIBRARY = [
  { id: 's1', title: 'Way Maker',            key: 'E',  bpm: 72,  seed: 3 },
  { id: 's2', title: 'Goodness of God',      key: 'Ab', bpm: 63,  seed: 7 },
  { id: 's3', title: 'Great Are You Lord',   key: 'A',  bpm: 68,  seed: 11 },
  { id: 's4', title: 'Ọlọ́run Ṣeun',          key: 'C',  bpm: 108, seed: 13 },
  { id: 's5', title: 'Raise a Hallelujah',   key: 'G',  bpm: 76,  seed: 17 },
  { id: 's6', title: 'Nothing But The Blood', key: 'D', bpm: 84,  seed: 19 },
]

export function seedDemo() {
  const params = new URLSearchParams(location.search)
  const page = params.get('page') || 'explore'
  const mode = params.get('mode') || 'md'

  const library = LIBRARY.map((s, i) => ({
    id: s.id, title: s.title, key: s.key, bpm: s.bpm,
    isPublic: i < 2, category: i === 0 ? 'Praise & Worship' : 'Gospel',
    coverImageUrl: null, hasAudio: true,
    previewPeaks: Array.from(makePeaks(240, s.seed)),
  }))

  const members = [
    { id: 'm1', userId: 'u1', name: 'Stephen Amanor', initials: 'SA', part: 'Music Director', role: 'md', status: 'approved' },
    { id: 'm2', userId: 'u2', name: 'Nene Sackey',    initials: 'NS', part: 'Soprano', role: 'choir', status: 'approved' },
    { id: 'm3', userId: 'u3', name: 'Kwame Mensah',   initials: 'KM', part: 'Tenor',   role: 'choir', status: 'approved' },
    { id: 'm4', userId: 'u4', name: 'Ama Boateng',    initials: 'AB', part: 'Alto',    role: 'amd',   status: 'approved' },
    { id: 'm5', userId: 'u5', name: 'Yaw Owusu',      initials: 'YO', part: 'Tenor',   role: 'choir', status: 'pending' },
  ]

  const setlistSongs = (ids) => ids.map(id => {
    const s = LIBRARY.find(x => x.id === id)
    return { id: s.id, setlistSongId: 'ss-' + s.id, title: s.title, key: s.key, bpm: s.bpm, practiced: 2 }
  })

  const setlists = [
    { id: 'sl1', title: 'Sunday 9AM Service', date: 'Sun 12 Oct', status: 'published', desc: 'Communion Sunday — keep the transitions tight.', notes: 'Way Maker straight into Goodness of God, no gap.\nKey change on the last chorus of Great Are You Lord.', songs: setlistSongs(['s1','s2','s3']) },
    { id: 'sl2', title: 'Youth Night',        date: 'Fri 17 Oct', status: 'draft',     desc: '', notes: '', songs: setlistSongs(['s5','s4']) },
    { id: 'sl3', title: 'Christmas Cantata',  date: 'Wed 24 Dec', status: 'draft',     desc: 'Full choir + orchestra', notes: '', songs: setlistSongs(['s6']) },
  ]

  const explorerSongs = [
    { id: 'e1', title: 'Way Maker',          key: 'E',  bpm: 72,  teamId: TEAM_ID, teamName: 'Faith Christian Center', category: 'Praise & Worship', coverImageUrl: cover('#6d5cf7','#2dd4bf','WM'), creatorName: 'Stephen Amanor', avgRating: 4.8, ratingCount: 34 },
    { id: 'e2', title: 'Goodness of God',    key: 'Ab', bpm: 63,  teamId: 'x', teamName: 'Grace Chapel Choir',      category: 'Gospel',          coverImageUrl: cover('#f59e0b','#ef4444','GG'), creatorName: 'Ruth Adjei',      avgRating: 4.6, ratingCount: 21 },
    { id: 'e3', title: 'Total Praise',       key: 'C',  bpm: 58,  teamId: 'x', teamName: 'Redeemed Voices',         category: 'Traditional',     coverImageUrl: cover('#8b5cf6','#ec4899','TP'), creatorName: 'Daniel Osei',     avgRating: 5.0, ratingCount: 48 },
    { id: 'e4', title: 'Ọlọ́run Ṣeun',        key: 'C',  bpm: 108, teamId: 'x', teamName: 'City Light Worship',      category: 'Gospel',          coverImageUrl: cover('#10b981','#0ea5e9','OS'), creatorName: 'Tolu Adeyemi',    avgRating: 4.4, ratingCount: 12 },
    { id: 'e5', title: 'Great Are You Lord', key: 'A',  bpm: 68,  teamId: 'x', teamName: 'Hillcrest Chapel',        category: 'Contemporary',    coverImageUrl: cover('#3b82f6','#6366f1','GL'), creatorName: 'Maria Santos',    avgRating: 4.7, ratingCount: 29 },
    { id: 'e6', title: 'It Is Well',         key: 'D',  bpm: 66,  teamId: 'x', teamName: 'St. Andrews Choir',       category: 'Hymn',            coverImageUrl: cover('#0891b2','#155e75','IW'), creatorName: 'John Mensah',     avgRating: 4.9, ratingCount: 55 },
    { id: 'e7', title: 'Raise a Hallelujah', key: 'G',  bpm: 76,  teamId: 'x', teamName: 'New Life Collective',     category: 'Praise & Worship',coverImageUrl: cover('#f43f5e','#f97316','RH'), creatorName: 'Grace Kimani',    avgRating: 4.5, ratingCount: 18 },
    { id: 'e8', title: 'Agnus Dei',          key: 'Bb', bpm: 60,  teamId: 'x', teamName: 'Cathedral Singers',       category: 'Acapella',        coverImageUrl: cover('#64748b','#1e293b','AD'), creatorName: 'Peter Nkrumah',   avgRating: 4.8, ratingCount: 41 },
  ]

  // Multi-track clips for the editor screenshot — peaks only (no decoded audio
  // is needed to DRAW a lane), plus a superseded take so comping is visible.
  const mk = (trackId, start, dur, seed, density, extra = {}) => ({
    id: 'c-' + trackId + '-' + start, trackId, startTime: start, duration: dur,
    offset: 0, gain: 1, muted: false, audioBuffer: null, filePath: 'x',
    peaks: makePeaks(1500, seed, density), takeNumber: 1, active: true, ...extra,
  })

  const tracks = {}
  const META = {
    song:      { color: '#10b981', label: 'Song' },
    soprano_l: { color: '#a78bfa', label: 'Soprano 1' },
    soprano_r: { color: '#c4b5fd', label: 'Soprano 2' },
    alto_l:    { color: '#2dd4bf', label: 'Alto 1' },
    alto_r:    { color: '#5eead4', label: 'Alto 2' },
    tenor_l:   { color: '#fbbf24', label: 'Tenor 1' },
    tenor_r:   { color: '#fde68a', label: 'Tenor 2' },
  }
  const CLIPS = {
    song:      [mk('song', 0, 212, 3, 1)],
    soprano_l: [mk('soprano_l', 12, 96, 23, .85), mk('soprano_l', 128, 70, 29, .8)],
    soprano_r: [mk('soprano_r', 12, 96, 31, .8)],
    alto_l:    [mk('alto_l', 12, 96, 37, .82), mk('alto_l', 128, 70, 41, .78)],
    alto_r:    [mk('alto_r', 128, 70, 43, .75)],
    // Two takes of the same phrase — take 2 is live, take 1 kept underneath.
    tenor_l:   [
      mk('tenor_l', 12, 96, 47, .8, { takeNumber: 1, active: false }),
      mk('tenor_l', 12.1, 95.6, 53, .86, { takeNumber: 2, active: true }),
    ],
    tenor_r:   [mk('tenor_r', 128, 70, 59, .76)],
  }
  Object.entries(META).forEach(([k, m]) => {
    tracks[k] = {
      vol: k === 'song' ? .8 : .85, muted: false, solo: false, armed: k === 'tenor_l',
      hasAudio: true, clips: CLIPS[k] || [], ytUrl: k === 'song' ? '' : undefined, ...m,
    }
  })

  const CHOIR_META = {
    song:    { color: '#10b981', label: 'Song' },
    soprano: { color: '#a78bfa', label: 'Soprano' },
    alto:    { color: '#2dd4bf', label: 'Alto' },
    tenor:   { color: '#fbbf24', label: 'Tenor' },
  }
  const choir = {}
  Object.entries(CHOIR_META).forEach(([k, m], i) => {
    choir[k] = { vol: [0.72, 0.9, 0.85, 0.95][i], muted: false, solo: false, bass: 0, mid: 0, treble: 0, hasAudio: true, eqOpen: false, ...m }
  })

  const waveData = {}
  Object.keys(tracks).forEach(k => {
    waveData[k] = Array.from(makePeaks(1200, (k.length * 7) + 5, k === 'song' ? 1 : 0.8))
  })

  const songAudio = {
    tracks, choir, waveData,
    panAngles: { song: 0, soprano_l: -30, soprano_r: 30, alto_l: -18, alto_r: 18, tenor_l: -25, tenor_r: 25 },
    loaded: true, loading: false,
  }

  useStore.setState({
    // Neutralise the real network loaders — otherwise mounting the app would
    // immediately overwrite this seeded state with "signed out / empty".
    initAuth: async () => {},
    loadDB: async () => {},
    loadExplorer: async () => {},
    loadAnnouncements: async () => {},
    loadAssignments: async () => {},
    loadAttendance: async () => {},

    authUser: { id: 'u1', email: 'stephen@faithcci.org' },
    authLoading: false,
    teamMember: members[0],
    team: { id: TEAM_ID, name: 'Faith Christian Center', join_code: 'FCCI-7X2K', plan: 'pro' },
    db: { members, setlists, library },
    explorerSongs, explorerLoading: false,
    myRatings: { e1: 5 },
    audioBySong: { s1: songAudio },
    songDuration: 212,
    playheadPos: 0.34,
    isPlaying: false,
    globalReverb: 0.15,
    roundTripLatency: 0.092,
    latencyCalibratedAt: new Date().toISOString(),
    manualLatencyOffset: 0,
    page: page === 'song-choir' || page === 'song-md' ? 'song' : page,
    mode: page === 'song-choir' ? 'choir' : mode,
    currentSetlistId: 'sl1',
    currentSongId: 's1',
    explorerSongId: 'e1',
    songReturnTo: 'setlist',
  })
}
