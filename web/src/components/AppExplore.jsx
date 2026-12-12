// Explore in the iPhone, iPad and Android apps: a search bar that stays put,
// category chips that scroll sideways, a "Top rated" row and a grid of song
// covers. Same catalog and player as the website's Explorer.
import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store/useStore'
import { IconSearch, IconStar, IconMusic, IconX, IconRefresh } from './Icons'
import { haptic } from '../lib/native'

function Cover({ song, big }) {
  const [loaded, setLoaded] = useState(false)
  const [broken, setBroken] = useState(false)
  return (
    <span className={`ax-cover${big ? ' big' : ''}`}>
      {song.coverImageUrl && !broken
        ? <img src={song.coverImageUrl} alt="" loading="lazy" className={loaded ? 'in' : ''} onLoad={() => setLoaded(true)} onError={() => setBroken(true)} />
        : <span className="ax-ph"><IconMusic size={big ? 40 : 28} /></span>}
      {song.avgRating > 0 && <span className="ax-rate"><IconStar size={10} /> {song.avgRating.toFixed(1)}</span>}
    </span>
  )
}

export default function AppExplore() {
  const { explorerSongs, explorerLoading, explorerError, loadExplorer, team, openExplorerSong } = useStore()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('All')
  useEffect(() => { loadExplorer() }, [loadExplorer])

  const cats = useMemo(() => ['All', ...Array.from(new Set(explorerSongs.map(s => s.category || 'Other'))).sort()], [explorerSongs])
  const needle = q.trim().toLowerCase()
  const list = explorerSongs.filter(s =>
    (cat === 'All' || (s.category || 'Other') === cat) &&
    (!needle || [s.title, s.key, s.teamName, s.creatorName].some(v => v?.toLowerCase().includes(needle))))
  const top = !needle && cat === 'All'
    ? [...explorerSongs].filter(s => s.avgRating > 0).sort((a, b) => b.avgRating - a.avgRating).slice(0, 8)
    : []
  const open = (id) => { haptic('light'); openExplorerSong(id) }
  const by = (s) => s.teamId === team?.id ? 'Your team' : s.teamName

  return (
    <div className="ax">
      <h1 className="ax-title">Explore</h1>
      <div className="ax-bar">
        <label className="ax-search">
          <IconSearch size={16} />
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Songs, keys, teams" enterKeyHint="search" aria-label="Search songs" />
          {q && <button type="button" onClick={() => setQ('')} aria-label="Clear search"><IconX size={14} /></button>}
        </label>
        {cats.length > 2 && (
          <div className="ax-chips" role="tablist" aria-label="Category">
            {cats.map(c => (
              <button key={c} type="button" role="tab" aria-selected={cat === c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{c}</button>
            ))}
          </div>
        )}
      </div>

      {explorerLoading && !explorerSongs.length ? (
        <div className="ax-grid" aria-busy="true" aria-label="Loading songs">
          {Array.from({ length: 6 }, (_, i) => <span key={i} className="ax-skel"><span /><i /><i /></span>)}
        </div>
      ) : explorerError && !explorerSongs.length ? (
        <div className="ax-empty">
          <b>Couldn't load songs</b>
          <p>{explorerError}</p>
          <button type="button" className="btn" onClick={() => loadExplorer()}><IconRefresh size={14} /> Try again</button>
        </div>
      ) : !list.length ? (
        <div className="ax-empty">
          <span className="ax-empty-ic"><IconMusic size={28} /></span>
          <b>{needle || cat !== 'All' ? 'No songs match' : 'No public songs yet'}</b>
          <p>{needle || cat !== 'All' ? 'Try another word or category.' : 'When teams share songs from their library, they show here for everyone.'}</p>
        </div>
      ) : (
        <>
          {top.length > 2 && (
            <section className="ax-sec" aria-label="Top rated">
              <h2>Top rated</h2>
              <div className="ax-row">
                {top.map(s => (
                  <button key={s.id} type="button" className="ax-feat" onClick={() => open(s.id)}>
                    <Cover song={s} big />
                    <span className="ax-t">{s.title}</span>
                    <span className="ax-m">{by(s)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
          <section className="ax-sec" aria-label="Songs">
            {top.length > 2 && <h2>All songs</h2>}
            <div className="ax-grid">
              {list.map(s => (
                <button key={s.id} type="button" className="ax-card" onClick={() => open(s.id)}>
                  <Cover song={s} />
                  <span className="ax-t">{s.title}</span>
                  <span className="ax-m">{[s.key && `Key ${s.key}`, s.bpm && `${s.bpm} BPM`].filter(Boolean).join(' · ')}</span>
                  <span className="ax-by">{by(s)}</span>
                </button>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}
