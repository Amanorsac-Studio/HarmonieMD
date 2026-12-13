// Explore in the iPhone, iPad and Android apps. A search bar with a filter
// button and genre chips that stay put, then: a Featured banner, songs
// recently added to your team's library, your team's library, genres to
// browse, and the songs you opened lately on this phone. The full grid of
// public songs stays at the bottom, and searching or filtering shows only
// the matching songs. Same catalog and player as the website's Explorer.
import { useEffect, useMemo, useState } from 'react'
import { useStore } from '../store/useStore'
import { IconSearch, IconStar, IconMusic, IconX, IconRefresh, IconSliders, IconPlay, IconChevronRight } from './Icons'
import { haptic } from '../lib/native'
import { getRecent } from '../lib/recent'

function Cover({ song, big, size }) {
  const [loaded, setLoaded] = useState(false)
  const [broken, setBroken] = useState(false)
  return (
    <span className={`ax-cover${big ? ' big' : ''}${size ? ' sm' : ''}`} style={size ? { width: size, height: size } : undefined}>
      {song.coverImageUrl && !broken
        ? <img src={song.coverImageUrl} alt="" loading="lazy" className={loaded ? 'in' : ''} onLoad={() => setLoaded(true)} onError={() => setBroken(true)} />
        : <span className="ax-ph"><IconMusic size={size ? 18 : big ? 40 : 28} /></span>}
      {!size && song.avgRating > 0 && <span className="ax-rate"><IconStar size={10} /> {song.avgRating.toFixed(1)}</span>}
    </span>
  )
}

const meta = (s) => [s.key && s.key !== '?' && `Key ${s.key}`, s.bpm && `${s.bpm} BPM`].filter(Boolean).join(' · ')

/** A list row: cover, title, key and BPM, and a chevron. */
function Row({ song, sub, onOpen }) {
  return (
    <button type="button" className="ax-li" onClick={onOpen}>
      <Cover song={song} size={48} />
      <span className="ax-li-t">
        <span className="ax-t">{song.title}</span>
        <span className="ax-m">{sub || meta(song)}</span>
      </span>
      <IconChevronRight size={16} />
    </button>
  )
}

function Head({ title, action }) {
  return <div className="ax-h"><h2>{title}</h2>{action}</div>
}

export default function AppExplore() {
  const { explorerSongs, explorerLoading, explorerError, loadExplorer, team, teamMember, openExplorerSong, openSongFrom, db } = useStore()
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('All')
  const [sort, setSort] = useState('az')        // 'az' | 'top'
  const [mine, setMine] = useState(false)       // only my team's songs
  const [filters, setFilters] = useState(false) // the filter panel is open
  const [recent] = useState(getRecent)
  useEffect(() => { loadExplorer() }, [loadExplorer])

  const member = !!team && teamMember?.status === 'approved'
  const library = useMemo(() => (member ? db.library || [] : []), [member, db.library])
  const cats = useMemo(() => ['All', ...Array.from(new Set(explorerSongs.map(s => s.category || 'Other'))).sort()], [explorerSongs])
  const needle = q.trim().toLowerCase()
  const filtering = !!needle || cat !== 'All' || mine || sort !== 'az'
  const list = explorerSongs.filter(s =>
    (cat === 'All' || (s.category || 'Other') === cat) &&
    (!mine || s.teamId === team?.id) &&
    (!needle || [s.title, s.key, s.teamName, s.creatorName].some(v => v?.toLowerCase().includes(needle))))
  if (sort === 'top') list.sort((a, b) => b.avgRating - a.avgRating || b.ratingCount - a.ratingCount)

  const rated = [...explorerSongs].filter(s => s.avgRating > 0).sort((a, b) => b.avgRating - a.avgRating || b.ratingCount - a.ratingCount)
  const featured = rated[0] || null
  const newest = [...library].filter(s => s.createdAt).sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1)).slice(0, 4)
  const genres = cats.filter(c => c !== 'All').map(c => ({ name: c, count: explorerSongs.filter(s => (s.category || 'Other') === c).length, cover: explorerSongs.find(s => (s.category || 'Other') === c && s.coverImageUrl) }))
  const lately = recent.filter(r => r.kind === 'explore' ? explorerSongs.some(s => s.id === r.id) : library.some(s => s.id === r.id)).slice(0, 5)

  const open = (id) => { haptic('light'); openExplorerSong(id) }
  const openTeam = (song) => {
    haptic('light')
    const sl = db.setlists.find(x => x.songs.some(s => s.id === song.id))
    openSongFrom('explore', sl?.id || null, song.id, 'choir')
  }
  const openRecent = (r) => r.kind === 'explore' ? open(r.id) : openTeam(library.find(s => s.id === r.id))
  const by = (s) => s.teamId === team?.id ? 'Your team' : s.teamName
  const pickCat = (c) => { haptic('selection'); setCat(c) }

  return (
    <div className="ax">
      <h1 className="ax-title">Explore</h1>
      <div className="ax-bar">
        <div className="ax-sr">
          <label className="ax-search">
            <IconSearch size={16} />
            <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Songs, keys, teams" enterKeyHint="search" aria-label="Search songs" />
            {q && <button type="button" onClick={() => setQ('')} aria-label="Clear search"><IconX size={14} /></button>}
          </label>
          <button type="button" className={`ax-filter${filters || mine || sort !== 'az' ? ' on' : ''}`} aria-expanded={filters} aria-label="Filter and sort"
            onClick={() => { haptic('selection'); setFilters(f => !f) }}>
            <IconSliders size={18} />
          </button>
        </div>
        {filters && (
          <div className="ax-fp" role="group" aria-label="Filter and sort">
            <span className="ax-fp-l">Sort</span>
            <div className="ax-seg">
              <button type="button" className={sort === 'az' ? 'on' : ''} aria-pressed={sort === 'az'} onClick={() => setSort('az')}>A to Z</button>
              <button type="button" className={sort === 'top' ? 'on' : ''} aria-pressed={sort === 'top'} onClick={() => setSort('top')}>Top rated</button>
            </div>
            {team && (
              <label className="sv-switch ax-fp-mine">
                <input type="checkbox" role="switch" checked={mine} onChange={e => setMine(e.target.checked)} />
                <span className="sv-switch-ui" aria-hidden="true" /> Only my team
              </label>
            )}
          </div>
        )}
        {cats.length > 2 && (
          <div className="ax-chips" role="tablist" aria-label="Genre">
            {cats.map(c => (
              <button key={c} type="button" role="tab" aria-selected={cat === c} className={cat === c ? 'on' : ''} onClick={() => pickCat(c)}>{c}</button>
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
          <b>{filtering ? 'No songs match' : 'No public songs yet'}</b>
          <p>{filtering ? 'Try another word, genre or filter.' : 'When teams share songs from their library, they show here for everyone.'}</p>
        </div>
      ) : (
        <>
          {!filtering && featured && (
            <button type="button" className="ax-hero" onClick={() => open(featured.id)}>
              {featured.coverImageUrl && <img src={featured.coverImageUrl} alt="" className="ax-hero-bg" />}
              <span className="ax-hero-shade" />
              <span className="ax-hero-txt">
                <span className="ax-hero-tag"><IconStar size={11} /> Featured · {featured.avgRating.toFixed(1)}</span>
                <span className="ax-hero-t">{featured.title}</span>
                <span className="ax-hero-m">{[meta(featured), by(featured)].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="ax-hero-play" aria-hidden="true"><IconPlay size={18} /></span>
            </button>
          )}

          {!filtering && newest.length > 0 && (
            <section className="ax-sec" aria-label="Recently added">
              <Head title="Recently added" />
              <div className="ax-list">{newest.map(s => <Row key={s.id} song={s} onOpen={() => openTeam(s)} />)}</div>
            </section>
          )}

          {!filtering && library.length > 0 && (
            <section className="ax-sec" aria-label="Your team's library">
              <Head title={`${team?.name ? `${team.name}` : "Your team"}'s library`} />
              <div className="ax-row">
                {library.slice(0, 12).map(s => (
                  <button key={s.id} type="button" className="ax-tile" onClick={() => openTeam(s)}>
                    <Cover song={s} />
                    <span className="ax-t">{s.title}</span>
                    <span className="ax-m">{meta(s)}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {!filtering && genres.length > 1 && (
            <section className="ax-sec" aria-label="Browse by genre">
              <Head title="Browse by genre" />
              <div className="ax-genres">
                {genres.map(g => (
                  <button key={g.name} type="button" className="ax-genre" onClick={() => pickCat(g.name)}>
                    {g.cover?.coverImageUrl && <img src={g.cover.coverImageUrl} alt="" loading="lazy" />}
                    <span className="ax-genre-t">{g.name}</span>
                    <span className="ax-genre-n">{g.count} {g.count === 1 ? 'song' : 'songs'}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {!filtering && lately.length > 0 && (
            <section className="ax-sec" aria-label="Recently practised">
              <Head title="Recently practised" />
              <div className="ax-list">{lately.map(r => <Row key={`${r.kind}-${r.id}`} song={r} onOpen={() => openRecent(r)} />)}</div>
            </section>
          )}

          <section className="ax-sec" aria-label="Songs">
            <Head title={filtering ? `${list.length} ${list.length === 1 ? 'song' : 'songs'}` : 'All songs'}
              action={filtering && <button type="button" className="ax-link" onClick={() => { setQ(''); setCat('All'); setMine(false); setSort('az') }}>Clear</button>} />
            <div className="ax-grid">
              {list.map(s => (
                <button key={s.id} type="button" className="ax-card" onClick={() => open(s.id)}>
                  <Cover song={s} />
                  <span className="ax-t">{s.title}</span>
                  <span className="ax-m">{meta(s)}</span>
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
