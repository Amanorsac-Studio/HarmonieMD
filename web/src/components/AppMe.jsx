// "Me" in the iPhone, iPad and Android apps: a profile in the style people
// know from social apps (photo, counts, name, bio, a grid of songs), with
// account settings below (only what the Edit profile and Dates away buttons
// don't already cover). The website keeps ProfilePage as its own page.
import { useState } from 'react'
import { useStore } from '../store/useStore'
import { stopAllAudio } from '../audio/engine'
import { IconGrid, IconCheck, IconUsers, IconLock, IconChevronRight, IconMusic, IconMail } from './Icons'
import { Sheet } from './NativeShell'
import ProfilePage from './ProfilePage'
import DeleteAccount from './DeleteAccount'
import HelpSafety from './HelpSafety'
import AvailabilityPanel from './AvailabilityPanel'
import { haptic } from '../lib/native'

const today = () => new Date().toISOString().slice(0, 10)
const ROLE = { md: 'Music Director', amd: 'Assistant MD', choir: 'Member' }

function Tile({ song, done, onOpen }) {
  const [loaded, setLoaded] = useState(false)
  return (
    <button type="button" className="me-tile" onClick={onOpen} aria-label={`${song.title}${done ? ', practised' : ''}`}>
      {song.coverImageUrl
        ? <img src={song.coverImageUrl} alt="" loading="lazy" className={loaded ? 'in' : ''} onLoad={() => setLoaded(true)} />
        : <span className="me-tile-ph"><IconMusic size={26} /></span>}
      <span className="me-tile-cap">{song.title}</span>
      {done && <span className="me-tile-done" aria-hidden="true"><IconCheck size={12} /></span>}
    </button>
  )
}

export default function AppMe() {
  const { teamMember, team, authUser, db, practicedSongs, setPage, signOut } = useStore()
  const [tab, setTab] = useState('next')
  const [sheet, setSheet] = useState(null)   // 'edit' | 'dates' | 'password' | 'help'

  const published = db.setlists.filter(sl => sl.status === 'published')
  const next = published
    .filter(sl => sl.serviceDate && sl.serviceDate >= today())
    .sort((a, b) => a.serviceDate.localeCompare(b.serviceDate))[0] || published[0]

  // Every song once, with the set list it opens in.
  const seen = new Map()
  for (const sl of published) for (const s of sl.songs) if (!seen.has(s.id)) seen.set(s.id, { ...s, setlistId: sl.id })
  const allSongs = [...seen.values()]
  const practised = allSongs.filter(s => practicedSongs[s.id])
  const upNext = (next?.songs || []).map(s => ({ ...s, setlistId: next.id }))
  const shown = tab === 'next' ? upNext : practised
  const members = db.members.filter(m => m.status !== 'pending').length

  const name = teamMember?.name || authUser?.email || 'You'
  const open = (s) => { haptic('light'); setPage('song', s.setlistId, s.id) }

  return (
    <div className="me">
      <section className="me-head" aria-label="Your profile">
        <div className="me-av">
          {teamMember?.avatarUrl
            ? <img src={teamMember.avatarUrl} alt="" />
            : <span>{teamMember?.initials || name.slice(0, 1).toUpperCase()}</span>}
        </div>
        <div className="me-stats">
          <button type="button" onClick={() => setTab('done')}><b>{practised.length}</b><span>Practised</span></button>
          <button type="button" onClick={() => setPage('setlists')}><b>{published.length}</b><span>Set lists</span></button>
          <button type="button" onClick={() => setPage('team')} disabled={teamMember?.role !== 'md'}><b>{members}</b><span>Team</span></button>
        </div>
      </section>

      <div className="me-id">
        <h1 className="me-name">{name}</h1>
        <div className="me-role">{[teamMember?.part && teamMember.part[0].toUpperCase() + teamMember.part.slice(1), ROLE[teamMember?.role]].filter(Boolean).join(' · ')}</div>
        {teamMember?.bio && <p className="me-bio">{teamMember.bio}</p>}
        {team?.name && <div className="me-team"><IconUsers size={14} /> {team.name}</div>}
      </div>

      <div className="me-actions">
        <button type="button" onClick={() => setSheet('edit')}>Edit profile</button>
        <button type="button" onClick={() => setSheet('dates')}>Dates away</button>
      </div>

      <div className="me-tabs" role="tablist" aria-label="Songs">
        <button type="button" role="tab" aria-selected={tab === 'next'} className={tab === 'next' ? 'on' : ''} onClick={() => setTab('next')}>
          <IconGrid size={20} /><span>Up next</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'done'} className={tab === 'done' ? 'on' : ''} onClick={() => setTab('done')}>
          <IconCheck size={20} /><span>Practised</span>
        </button>
      </div>

      {shown.length ? (
        <div className="me-grid" role="tabpanel">
          {shown.map(s => <Tile key={s.id} song={s} done={!!practicedSongs[s.id]} onOpen={() => open(s)} />)}
        </div>
      ) : (
        <div className="me-empty" role="tabpanel">
          <span className="me-empty-ic">{tab === 'next' ? <IconGrid size={28} /> : <IconCheck size={28} />}</span>
          <b>{tab === 'next' ? 'No service coming up' : 'Nothing practised yet'}</b>
          <p>{tab === 'next' ? 'Songs for the next service show here once your music director publishes a set list.' : 'Open a song and play it through. It shows here once it counts as practised.'}</p>
        </div>
      )}

      <div className="me-list">
        {/* Edit profile and Dates away are the two buttons under your name, so the list keeps only what they don't cover. */}
        <div className="me-list-h">Account</div>
        <button type="button" onClick={() => setSheet('password')}><IconLock size={18} /><span>Change password</span><IconChevronRight size={16} /></button>
        <button type="button" onClick={() => setSheet('help')}><IconMail size={18} /><span>Help and safety</span><IconChevronRight size={16} /></button>
        <div className="me-email">{authUser?.email}</div>
        <button type="button" className="me-signout" onClick={() => { stopAllAudio(); signOut() }}>Sign out</button>
        <DeleteAccount className="me-signout" />
      </div>

      {sheet === 'edit' && <Sheet title="Edit profile" onClose={() => setSheet(null)}><ProfilePage mode="profile" onDone={() => { haptic('success'); setSheet(null) }} /></Sheet>}
      {sheet === 'password' && <Sheet title="Change password" onClose={() => setSheet(null)}><ProfilePage mode="password" onDone={() => { haptic('success'); setSheet(null) }} /></Sheet>}
      {sheet === 'help' && <Sheet title="Help and safety" onClose={() => setSheet(null)}><HelpSafety /></Sheet>}
      {sheet === 'dates' && <Sheet title="Dates I can't serve" onClose={() => setSheet(null)}><AvailabilityPanel /></Sheet>}
    </div>
  )
}
