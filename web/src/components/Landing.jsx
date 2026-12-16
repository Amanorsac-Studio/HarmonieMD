import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore'
import { IconMic, IconSliders, IconUsers, IconScissors, IconSparkle, IconListMusic, IconMusic, IconStar } from './Icons'
import TalkToUs from './TalkToUs'
import '../styles/site-glass.css'

// The public homepage: what HarmonieMD is, and the way in. "Log in" opens the same
// sign-in the app uses; everything behind it is the web app on the same database.

const FEATURES = [
  { icon: IconSliders, title: 'Learn your part', text: 'Every song has its own soprano, alto, tenor and bass tracks. Turn yours up, or mute it and sing it yourself.' },
  { icon: IconMic, title: 'Record at home', text: 'Music directors record each part straight into the song in the HarmonieMD app, or drop in a recording made anywhere else. Every take is kept, so nothing a singer performed is lost.' },
  { icon: IconScissors, title: 'Split any song', desktop: true, text: 'Give it a finished recording and get the instrumental, lead vocal and backing vocals as separate tracks.' },
  { icon: IconSparkle, title: 'Hear the harmonies', desktop: true, text: 'HarmonieMD listens to the choir in a recording and writes out each voice as notes you can play, check and correct.' },
  { icon: IconListMusic, title: 'Choir notes', text: 'A rehearsal sheet for every song: sections, repeats, who sings what. Send it to the group chat as a picture.' },
  { icon: IconUsers, title: 'Plan the service', text: 'Service order with timings, who is on, who is away, and a yes or no from every member.' },
]

const SHOWCASE = [
  { img: 'choir-view.webp', alt: 'The practice screen with a card for each voice part', kicker: 'For the choir',
    title: 'Practice that sounds like Sunday', text: 'Open the song, find your part and press play. Hear it alone, with everyone, or with your part taken out so you carry it yourself. The choir notes sit right under the music.' },
  { img: 'harmony-editor.webp', alt: 'A piano roll showing soprano, alto and tenor notes', kicker: 'For the music director',
    title: 'Harmonies you can see and fix', text: 'Let HarmonieMD write the parts from the recording, then drag any note that is not how your choir sings it. The team hears your corrections straight away.' },
  { img: 'setlist.webp', alt: 'A setlist with the service order and its timings', kicker: 'For the whole team',
    title: 'One plan everybody follows', text: 'Build the service by dragging items into order. Each has a length, so everyone can see when their moment comes. Members confirm with one tap.' },
]

// The public page leads with the free month and team sizes. The yearly
// prices are shown to the MD inside the app, and anyone can ask us.
const PLANS = [
  { name: 'Free', price: 'Free', cap: 'Up to 5 members · 1 GB', text: 'For a small team getting started. Free for as long as you like.' },
  { name: 'Pro', price: 'Pro', cap: 'Up to 15 members · 10 GB', text: 'For most worship teams. One small payment a year.', featured: true },
  { name: 'Team', price: 'Team', cap: 'Up to 30 members · 25 GB', text: 'For full choirs and ministries. One small payment a year.' },
]

// Installers are published next to the site (the deploy copies the latest builds into /download).
const DOWNLOADS = [
  { id: 'mac', name: 'Mac', text: 'Studio app: record, upload, split stems, write harmony. Signed and notarised by Apple.', href: '/download/HarmonieMD-macOS.pkg', cta: 'Download for Mac', note: 'macOS · .pkg installer' },
  { id: 'win', name: 'Windows', text: 'Studio app: record, upload, split stems, write harmony.', href: '/download/HarmonieMD-Setup.exe', cta: 'Download for Windows', note: 'Windows 10 and 11 · 64-bit' },
  { id: 'linux', name: 'Linux', text: 'Studio app for Linux desktops.', href: '/download/HarmonieMD-linux-x64.tar.gz', cta: 'Download for Linux', note: 'x64 · .tar.gz' },
  { id: 'android', name: 'Android', text: 'Practise your part and answer service invites on your phone.', href: '/download/HarmonieMD.apk', cta: 'Download for Android', note: 'Allow "install from this source" once' },
  { id: 'ios', name: 'iPhone and iPad', text: 'The App Store app is coming soon. Until then, open the web app and tap Share › Add to Home Screen.', soon: true, cta: 'Coming soon' },
  { id: 'web', name: 'Any browser', text: 'Everything except recording and splitting works in your browser.', web: true, cta: 'Open the web app' },
]

/** Which download suits this visitor, so their card stands out. */
function visitorPlatform() {
  if (typeof navigator === 'undefined') return ''
  const ua = navigator.userAgent || ''
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Android/.test(ua)) return 'android'
  if (/Mac OS X|Macintosh/.test(ua)) return 'mac'
  if (/Windows/.test(ua)) return 'win'
  if (/Linux/.test(ua)) return 'linux'
  return ''
}

function Cover({ url }) {
  const [broken, setBroken] = useState(false)
  if (url && !broken) return <img src={url} alt="" loading="lazy" onError={() => setBroken(true)} />
  return <span className="lp-song-ph" aria-hidden="true"><IconMusic size={28} /></span>
}

/** The first thing every visitor sees: songs teams share, playable with no account. */
function ExploreFirst({ onOpenSong }) {
  const { explorerSongs, explorerLoading, explorerError, loadExplorer } = useStore()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  useEffect(() => { loadExplorer() }, [loadExplorer])
  const categories = ['All', ...Array.from(new Set(explorerSongs.map(s => s.category || 'Other'))).sort()]
  const q = search.trim().toLowerCase()
  const shown = explorerSongs.filter(s => (category === 'All' || (s.category || 'Other') === category)
    && (!q || s.title?.toLowerCase().includes(q) || s.teamName?.toLowerCase().includes(q)))
  return (
    <section className="lp-explore" id="explore" aria-labelledby="lp-explore-h">
      <div className="lp-wrap">
        <h1 id="lp-explore-h">Explore songs worship teams are singing</h1>
        <p className="lp-lead">Listen to every part: soprano, alto, tenor, bass and band. No account needed.</p>
        <div className="lp-explore-bar">
          <input type="search" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search songs or churches" aria-label="Search songs or churches" />
          <div className="lp-chips" role="group" aria-label="Category">
            {categories.map(c => (
              <button key={c} type="button" className={c === category ? 'on' : ''} aria-pressed={c === category} onClick={() => setCategory(c)}>{c}</button>
            ))}
          </div>
        </div>
        {explorerError && !explorerSongs.length ? (
          <p className="lp-small" role="alert">{explorerError} <button type="button" className="btn" onClick={() => loadExplorer()}>Try again</button></p>
        ) : explorerLoading && !explorerSongs.length ? <p className="lp-small">Loading songs…</p>
          : !shown.length ? <p className="lp-small">{explorerSongs.length ? 'No songs match.' : 'Songs shared by teams will appear here.'}</p>
          : (
            <ul className="lp-songs">
              {shown.slice(0, 24).map(s => (
                <li key={s.id}>
                  <button type="button" onClick={() => onOpenSong(s.id)} aria-label={`Listen to ${s.title}`}>
                    <Cover url={s.coverImageUrl} />
                    <strong>{s.title}</strong>
                    <span>{s.teamName || 'A worship team'}{s.category ? ` · ${s.category}` : ''}</span>
                    {s.avgRating > 0 && <span className="lp-song-rate"><IconStar size={11} /> {s.avgRating.toFixed(1)}{s.ratingCount ? ` · ${s.ratingCount}` : ''}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        <p className="lp-small">Tap a song to open it in Choir view: hear any part, loop a section, slow it down.</p>
      </div>
    </section>
  )
}

export default function Landing({ onLogin, onExplore, onOpenSong = onExplore }) {
  const [mine] = useState(visitorPlatform)
  return (
    <div className="lp lp-glass">
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <a className="lp-logo" href="#top" aria-label="HarmonieMD home">Harmonie<span>MD</span></a>
          <nav className="lp-links" aria-label="Sections">
            <a href="#explore">Explore</a>
            <a href="#how">How it works</a>
            <a href="#apps">Get the app</a>
            <a href="#pricing">Pricing</a>
            <a href="#talk">Talk to us</a>
          </nav>
          <div className="lp-nav-cta">
            <a className="btn lp-nav-dl" href="#apps">Download</a>
            <button type="button" className="btn" onClick={onLogin}>Log in</button>
            <button type="button" className="btn btn-primary" onClick={onLogin}>Start free</button>
          </div>
        </div>
      </header>

      <main id="top">
        <ExploreFirst onOpenSong={onOpenSong} />

        <section className="lp-hero">
          <div className="lp-wrap lp-hero-in">
            <div>
              <p className="lp-kicker">For worship teams and choirs</p>
              <h2 className="lp-hero-h">Bring your own songs to your team.</h2>
              <p className="lp-lead">Learn your part at home, plan the service together, and arrive at rehearsal already singing in harmony.</p>
              <div className="lp-cta">
                <button type="button" className="btn btn-primary lp-big" onClick={onLogin}>Start free</button>
                <a className="btn lp-big" href="#apps">Download the app</a>
              </div>
              <p className="lp-small"><button type="button" className="lp-linkbtn" onClick={onLogin}>I have a join code</button></p>
              <p className="lp-small">Free for teams of up to five. No card needed.</p>
            </div>
            <div className="lp-shot lp-shot-hero">
              <img src="/site/studio.webp" alt="The HarmonieMD studio: a song with separate tracks for each voice part" width="1440" height="900" />
            </div>
          </div>
        </section>

        <section className="lp-section lp-downloads" id="apps">
          <div className="lp-wrap">
            <h2>Get HarmonieMD</h2>
            <p className="lp-sub">Music directors record and upload on a computer. Everyone else practises on any device.</p>
            <ul className="lp-apps">
              {DOWNLOADS.map(d => (
                <li key={d.id} className={d.id === mine ? 'lp-apps-mine' : undefined}>
                  <strong>{d.name}{d.id === mine && <span className="lp-tag">Your device</span>}</strong>
                  <span>{d.text}</span>
                  {d.soon ? <span className="lp-apps-soon">{d.cta}</span>
                    : d.web ? <button type="button" className="btn" onClick={onExplore}>{d.cta}</button>
                    : <a className="btn btn-primary" href={d.href} download>{d.cta}</a>}
                  {d.note && <small>{d.note}</small>}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="lp-section" id="features">
          <div className="lp-wrap">
            <h2>Everything a worship team rehearses with</h2>
            <p className="lp-sub">The pictures on this page show the desktop app. The same team, songs and setlists open in your browser.</p>
            <div className="lp-grid">
              {FEATURES.map(f => (
                <div className="lp-card" key={f.title}>
                  <span className="lp-icon"><f.icon size={20} /></span>
                  <h3>{f.title}{f.desktop && <span className="lp-tag">Desktop app</span>}</h3>
                  <p>{f.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-section lp-alt" id="how">
          <div className="lp-wrap">
            {SHOWCASE.map((s, i) => (
              <div className={'lp-row' + (i % 2 ? ' lp-row-flip' : '')} key={s.title}>
                <div className="lp-row-text">
                  <p className="lp-kicker">{s.kicker}</p>
                  <h2>{s.title}</h2>
                  <p>{s.text}</p>
                </div>
                <div className="lp-shot"><img src={'/site/' + s.img} alt={s.alt} loading="lazy" width="1440" height="900" /></div>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-section">
          <div className="lp-wrap lp-steps">
            <h2>Up and running in an evening</h2>
            <ol>
              <li><b>Create your team.</b> You get a join code to share in your group chat.</li>
              <li><b>Add a song.</b> Upload the recording and the parts you have, or split the recording into parts.</li>
              <li><b>Build Sunday&rsquo;s setlist.</b> Put the songs in order and choose who is on.</li>
              <li><b>Everyone practises.</b> You see who has, before rehearsal starts.</li>
            </ol>
          </div>
        </section>

        <section className="lp-section lp-alt" id="pricing">
          <div className="lp-wrap">
            <h2>Your first month is on us</h2>
            <p className="lp-sub">Every new team gets 30 days with everything switched on, for up to 30 members. No card needed. After that, stay on Free or pick the size that fits. Nobody is ever removed and nothing is deleted.</p>
            <div className="lp-plans">
              {PLANS.map(p => (
                <div className={'lp-plan' + (p.featured ? ' lp-plan-on' : '')} key={p.name}>
                  <h3>{p.name}</h3>
                  <p className="lp-cap">{p.cap}</p>
                  <p>{p.text}</p>
                  <button type="button" className={'btn' + (p.featured ? ' btn-primary' : '')} onClick={onLogin}>Start your free month</button>
                </div>
              ))}
            </div>
            <p className="lp-sub lp-pay-note">Pay by card or by mobile money (MTN, Telecel, AirtelTigo). <a href="#talk">Ask us</a> about prices for your church.</p>
          </div>
        </section>

        <section className="lp-section" id="talk">
          <div className="lp-wrap lp-talk">
            <div>
              <h2>Talk to a person</h2>
              <p className="lp-sub">HarmonieMD is made by a music director, for music directors. Tell us how your team rehearses and we will set it up with you, or shape it around what your church needs: your own parts, your language, your service flow.</p>
            </div>
            <TalkToUs topic="HarmonieMD for my church" />
          </div>
        </section>

        <section className="lp-final">
          <div className="lp-wrap">
            <h2>Bring your team in this week.</h2>
            <p>Works in the browser on any phone or computer. The desktop app for Windows adds studio recording, song splitting and harmony writing.</p>
            <button type="button" className="btn lp-big lp-on-green" onClick={onLogin}>Start free</button>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-in">
          <span className="lp-logo">Harmonie<span>MD</span></span>
          <span>Made for worship teams by Amanorsac Studio.</span>
          <button type="button" className="lp-linkbtn" onClick={onLogin}>Log in</button>
        </div>
      </footer>
    </div>
  )
}
