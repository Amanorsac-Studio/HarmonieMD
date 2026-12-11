// Fake Supabase backend for App Store screenshots. Public-domain hymns only.
const T = 'team-1', ME = 'user-1'
const iso = (d) => new Date(d).toISOString()
const members = [
  ['m1', ME, 'Ama Mensah', 'AM', 'soprano', 'md'],
  ['m2', 'u2', 'Kwame Boateng', 'KB', 'tenor', 'amd'],
  ['m3', 'u3', 'Esi Owusu', 'EO', 'alto', 'member'],
  ['m4', 'u4', 'Daniel Asare', 'DA', 'bass', 'member'],
  ['m5', 'u5', 'Grace Addo', 'GA', 'soprano', 'member'],
  ['m6', 'u6', 'Kofi Appiah', 'KA', 'tenor', 'member'],
  ['m7', 'u7', 'Abena Ofori', 'AO', 'alto', 'member'],
  ['m8', 'u8', 'Yaw Darko', 'YD', 'bass', 'member'],
].map(([id, user_id, name, initials, part, role], i) => ({ id, user_id, team_id: T, name, initials, part, role, status: 'approved', created_at: iso(2026, 0, i + 1), bio: '', avatar_url: null }))
const songs = [
  ['s1', 'Holy, Holy, Holy', 'D', 72, 'Hymn'],
  ['s2', 'Amazing Grace', 'G', 66, 'Hymn'],
  ['s3', 'It Is Well With My Soul', 'C', 70, 'Hymn'],
  ['s4', 'Be Thou My Vision', 'Eb', 76, 'Hymn'],
  ['s5', 'Come, Thou Fount', 'D', 92, 'Hymn'],
  ['s6', 'O Come, All Ye Faithful', 'G', 100, 'Christmas'],
  ['s7', 'Silent Night', 'Bb', 60, 'Christmas'],
  ['s8', 'Joy to the World', 'D', 108, 'Christmas'],
  ['s9', 'Blessed Assurance', 'D', 84, 'Hymn'],
  ['s10', 'Crown Him with Many Crowns', 'D', 96, 'Hymn'],
]
const chart = `[Verse 1]\nD        G      D\nHoly, holy, holy! Lord God Almighty!\nBm       A      D\nEarly in the morning our song shall rise to Thee\n\n[Chorus]\nG        D      A\nHoly, holy, holy, merciful and mighty\nBm    G   A     D\nGod in three Persons, blessed Trinity`
members.forEach(m => { m.teams = { id: T, name: 'Grace Chapel Worship', join_code: 'GRACE7', plan: 'team' } })
const library = songs.map(([id, title, song_key, bpm, category], i) => ({ id, team_id: T, title, song_key, bpm, category, is_public: true, chart: i === 0 ? chart : '', time_sig: '4/4', sequence: 'V1 C V2 C V3 C', arrangement_notes: '', choir_notes: null, harmony: null, cover_image_url: `https://krqpqiazohafojnjybuz.supabase.co/storage/v1/object/public/covers/${id}.svg`, created_at: iso(2026, 1, i + 1) }))
const setlists = [
  { id: 'sl1', team_id: T, title: 'Sunday Worship', date: 'Sun 13 Dec', service_date: '2026-12-13', service_times: ['8:00', '10:30'], call_time: '7:00', location: 'Main Auditorium', status: 'published', description: 'Advent III', md_notes: 'Altos: watch the climb into the last chorus of It Is Well.', created_at: iso('2026-12-08') },
  { id: 'sl2', team_id: T, title: 'Carols by Candlelight', date: 'Thu 24 Dec', service_date: '2026-12-24', service_times: ['19:00'], call_time: '17:30', location: 'Main Auditorium', status: 'published', description: 'Christmas Eve', md_notes: '', created_at: iso('2026-12-07') },
  { id: 'sl3', team_id: T, title: 'Sunday Worship', date: 'Sun 6 Dec', service_date: '2026-12-06', service_times: ['8:00', '10:30'], call_time: '7:00', location: 'Main Auditorium', status: 'published', description: 'Advent II', md_notes: '', created_at: iso('2026-12-01') },
]
const plan = { sl1: ['s1', 's3', 's4', 's2'], sl2: ['s6', 's7', 's8'], sl3: ['s5', 's9', 's10'] }
const setlistSongs = []
for (const [sl, ids] of Object.entries(plan)) ids.forEach((sid, i) => setlistSongs.push({ id: `${sl}-${sid}`, setlist_id: sl, team_id: T, song_library_id: sid, position: i, practiced_count: [6, 4, 7, 3][i % 4], song_library: library.find(s => s.id === sid) }))
const tracks = ['song', 'soprano_l', 'soprano_r', 'alto_l', 'alto_r', 'tenor_l', 'tenor_r', 'bass_l', 'bass_r']
function peaks(seed) { const a = []; for (let i = 0; i < 400; i++) { const x = i / 400; a.push(+(0.25 + 0.55 * Math.abs(Math.sin(x * 9 + seed)) * (0.6 + 0.4 * Math.sin(x * 61 + seed * 3)) * (x < 0.03 ? x / 0.03 : 1)).toFixed(3)) } return a }
const clips = []
library.forEach((s, si) => tracks.forEach((k, ki) => clips.push({ id: `c-${s.id}-${k}`, song_id: s.id, team_id: T, track_key: k, file_path: `r2/${T}/${s.id}/${k}-1.wav`, start_time: 0, duration: 32, gain: 1, peaks: peaks(si + ki), take_number: 1, is_active: true, clip_offset: 0, muted: false, locked: false, fade_in: 0, fade_out: 0 })))
const publicSongs = library.map((s, i) => ({ ...s, team_name: ['Grace Chapel Choir', 'Bethel Voices', 'Victory Singers'][i % 3], created_by_name: members[i % 8].name, avg_rating: [4.8, 4.6, 4.9, 4.5, 4.7][i % 5], rating_count: [32, 18, 41, 12, 25][i % 5] }))
const items = [
  ['Pre-service', 'header'], ['Band & choir soundcheck', 'item', null, '', 'Full team', 900],
  ['Worship', 'header'], ['Call to worship', 'item', null, '', 'Ama Mensah', 120], ['Holy, Holy, Holy', 'song', 's1', 'D', 'Worship team', 300],
  ['It Is Well With My Soul', 'song', 's3', 'C', 'Worship team', 330], ['Welcome & prayer', 'item', null, '', 'Pastor', 300],
  ['Be Thou My Vision', 'song', 's4', 'Eb', 'Worship team', 270], ['Word', 'header'], ['Sermon', 'item', null, '', 'Pastor', 2100],
  ['Response', 'header'], ['Amazing Grace', 'song', 's2', 'G', 'Worship team', 300], ['Benediction', 'item', null, '', 'Pastor', 120],
].map(([title, kind, song, key, who, len], i) => ({ id: `it${i}`, setlist_id: 'sl1', team_id: T, position: i, title, kind, song_library_id: song || null, song_key: key || '', who: who || '', length_sec: len || 0, notes: '', cues: [] }))
const tables = {
  team_members: members, setlists, setlist_songs: setlistSongs, song_library: library, audio_clips: clips,
  teams: [{ id: T, name: 'Grace Chapel Worship', join_code: 'GRACE7', plan: 'team' }],
  public_songs: publicSongs, setlist_items: items, setlist_attendance: [], song_assignments: [], member_availability: [],
  announcements: [{ id: 'a1', team_id: T, title: 'Extra rehearsal Thursday 7pm', body: 'Full choir for the Christmas Eve carols. Bring your folders!', author_id: 'm1', author_name: 'Ama Mensah', created_at: iso('2026-12-10'), pinned: true }],
  song_ratings: [],
}
function filterRows(rows, url) {
  const u = new URL(url); let out = rows
  for (const [k, v] of u.searchParams) {
    if (['select', 'order', 'limit', 'offset'].includes(k)) continue
    const m = /^eq\.(.*)$/.exec(v); if (m) out = out.filter(r => String(r[k]) === m[1])
    const n = /^in\.\((.*)\)$/.exec(v); if (n) { const set = n[1].split(',').map(x => x.replace(/"/g, '')); out = out.filter(r => set.includes(String(r[k]))) }
  }
  return out
}
function wav(seed, part) {
  const sr = 22050, secs = 32, n = sr * secs, buf = Buffer.alloc(44 + n * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40)
  const prog = [[293.7, 370, 440], [196, 246.9, 293.7], [246.9, 293.7, 370], [220, 277.2, 329.6]]
  part = (part || '').split('_')[0]
  const pick = { soprano: [2], alto: [1], tenor: [0], bass: [0] }[part]
  for (let i = 0; i < n; i++) {
    const t = i / sr, ch = prog[Math.floor(t / 2) % 4], local = (t % 2) / 2
    const env = Math.min(1, local * 8) * (0.55 + 0.45 * Math.cos(local * Math.PI)) * (0.7 + 0.3 * Math.sin(t * 0.7 + seed))
    let v = 0
    const notes = pick ? pick.map(j => ch[j] * (part === 'soprano' ? 2 : part === 'bass' ? 0.5 : 1)) : ch
    for (const f of notes) v += Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t)
    v = v / (notes.length * 1.3) * env * 0.8
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), 44 + i * 2)
  }
  return buf
}
const PAL = [['#204C3B','#3FA27A'],['#3B2A6B','#8C6DE0'],['#0F5C63','#38B2AC'],['#7A3E12','#E0913A'],['#1E3A5F','#5B8DEF'],['#5C1A2E','#D9576F'],['#2B2B2B','#8A8F98'],['#14532D','#84CC16'],['#4C1D95','#F472B6'],['#713F12','#FACC15']]
function cover(id) {
  const i = (parseInt(id.slice(1)) - 1) % PAL.length, [a, b] = PAL[i]
  let rings = ''
  for (let k = 0; k < 7; k++) rings += `<circle cx="${300 + (i % 3) * 80}" cy="${520 - (i % 2) * 120}" r="${60 + k * 55}" fill="none" stroke="#fff" stroke-opacity="${0.16 - k * 0.018}" stroke-width="3"/>`
  let wave = ''
  for (let x = 0; x < 600; x += 12) { const h = 20 + 70 * Math.abs(Math.sin(x / 41 + i) * Math.cos(x / 97 + i * 2)); wave += `<rect x="${x}" y="${470 - h / 2}" width="6" height="${h}" rx="3" fill="#fff" fill-opacity="0.35"/>` }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/>${rings}${wave}</svg>`
}
module.exports = { cover, tables, filterRows, wav, ME, T }
