import { useState, useEffect } from 'react'
import { useStore } from '../store/useStore'
import { CONTACT, emailLink } from '../lib/contact'
import { IconGlobe, IconMusic, IconSearch, IconRefresh, IconUsers, IconStar } from './Icons'

// Explorer — the public catalog. Anyone can browse (even signed out) and open
// a song in the standalone player to listen with harmonies; rating requires
// signing in.
export default function Explorer() {
  const { explorerSongs, explorerLoading, loadExplorer, team, openExplorerSong } = useStore()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')

  useEffect(() => { loadExplorer() }, [])

  const categories = ['All', ...Array.from(new Set(explorerSongs.map(s => s.category || 'Other'))).sort()]

  const filtered = explorerSongs.filter(s =>
    (category === 'All' || (s.category || 'Other') === category) &&
    (s.title.toLowerCase().includes(search.toLowerCase()) ||
     s.key?.toLowerCase().includes(search.toLowerCase()) ||
     s.teamName?.toLowerCase().includes(search.toLowerCase()))
  )

  return (
    <div>
      <div className="page-hdr">
        <div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 10 }}><IconGlobe size={22} /> Explore</h1>
          <p>Public songs shared by worship teams everywhere — play any song with its harmonies to learn</p>
        </div>
      </div>

      <div style={{ marginBottom: 14, position: 'relative' }}>
        <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)', display: 'flex' }}><IconSearch size={14} /></span>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by title, key, or team…"
          style={{ width: '100%', background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 16px 10px 38px', color: 'var(--text)', fontSize: 13 }}
        />
      </div>

      {categories.length > 1 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 20 }}>
          {categories.map(c => (
            <button key={c} onClick={() => setCategory(c)}
              style={{
                fontSize: 11, fontWeight: 600, padding: '6px 14px', borderRadius: 20, cursor: 'pointer',
                border: `1px solid ${category === c ? 'var(--accent)' : 'var(--border)'}`,
                background: category === c ? 'var(--accent)' : 'var(--panel)',
                color: category === c ? '#fff' : 'var(--muted)',
                fontFamily: 'inherit', transition: 'all .12s',
              }}>
              {c}
            </button>
          ))}
        </div>
      )}

      {explorerLoading ? (
        <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--muted)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <IconRefresh size={16} style={{ animation: 'spin 1s linear infinite' }} /> Loading public songs…
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--muted)' }}>
          <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'center' }}><IconMusic size={32} /></div>
          <p style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>
            {search || category !== 'All' ? 'No public songs match your filters' : 'No public songs yet'}
          </p>
          <p style={{ fontSize: 12, marginTop: 4 }}>When teams publish songs from their library, they appear here for everyone.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 16 }}>
          {filtered.map(song => {
            const isMine = song.teamId === team?.id
            return (
              <div key={song.id}
                onClick={() => openExplorerSong(song.id)}
                style={{
                  background: 'var(--panel)', border: '1px solid var(--border)', cursor: 'pointer',
                  borderRadius: 14, overflow: 'hidden', display: 'flex', flexDirection: 'column', transition: 'border-color .12s',
                }}
                onMouseOver={e => e.currentTarget.style.borderColor = 'var(--accent)'}
                onMouseOut={e => e.currentTarget.style.borderColor = 'var(--border)'}
              >
                {/* Cover image */}
                <div style={{ position: 'relative', width: '100%', paddingTop: '100%', background: 'var(--panel2)' }}>
                  {song.coverImageUrl ? (
                    <img src={song.coverImageUrl} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)' }}>
                      <IconMusic size={28} />
                    </div>
                  )}
                  <span style={{
                    position: 'absolute', top: 8, left: 8, fontSize: 9, fontWeight: 700, padding: '3px 9px', borderRadius: 20,
                    background: 'rgba(0,0,0,0.55)', color: '#fff', backdropFilter: 'blur(4px)',
                  }}>
                    {song.category || 'Other'}
                  </span>
                  {song.avgRating > 0 && (
                    <span style={{
                      position: 'absolute', bottom: 8, right: 8, fontSize: 10, fontWeight: 700, padding: '3px 8px', borderRadius: 20,
                      background: 'rgba(0,0,0,0.55)', color: '#fbbf24', backdropFilter: 'blur(4px)',
                      display: 'flex', alignItems: 'center', gap: 3,
                    }}>
                      <IconStar size={10} /> {song.avgRating.toFixed(1)}
                    </span>
                  )}
                </div>

                {/* Info */}
                <div style={{ padding: '10px 12px 12px', flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>{song.title}</div>
                  <div style={{ fontSize: 10, color: 'var(--muted)', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <span>Key {song.key || '?'}</span>
                    <span>{song.bpm || '—'} BPM</span>
                  </div>
                  <div style={{ fontSize: 10, display: 'flex', alignItems: 'center', gap: 4, color: isMine ? 'var(--accent)' : 'var(--accent2)', marginTop: 2 }}>
                    <IconUsers size={10} /> {isMine ? 'Your team' : song.teamName}
                  </div>
                  {song.creatorName && <div style={{ fontSize: 10, color: 'var(--muted)' }}>by {song.creatorName}</div>}
                </div>
              </div>
            )
          })}
        </div>
      )}
      <p className="safe-foot">See a song that shouldn’t be here? Open it and use the three dots to report it, or email <a href={emailLink('HarmonieMD: Explore')}>{CONTACT.email}</a>.</p>
    </div>
  )
}
