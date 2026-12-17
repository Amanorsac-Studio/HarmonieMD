import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore'
import { IconMic, IconSliders, IconUsers, IconScissors, IconSparkle, IconListMusic, IconMusic, IconStar, IconCheck, IconDownload, IconShare, IconHeadphones, IconGlobe, IconChevronRight } from './Icons'
import TalkToUs from './TalkToUs'
import '../styles/site-glass.css'

// The public homepage, laid out as a product page: the product and its downloads
// first, then what's inside, the parts of it, the songs, pricing and questions.
// "Log in" opens the same sign-in the app uses.

// Installers are published next to the site (the deploy copies the latest builds into
// /download; the Mac package comes from the studio's downloads bucket).
const DOWNLOADS = [
  { id: 'mac', name: 'Mac', short: 'Mac', text: 'Studio app: record, upload, split stems, write harmony. Signed and notarised by Apple.', href: '/download/HarmonieMD-macOS.pkg', cta: 'Download for Mac', note: 'macOS · .pkg installer' },
  { id: 'win', name: 'Windows', short: 'Windows', text: 'Studio app: record, upload, split stems, write harmony.', href: '/download/HarmonieMD-Setup.exe', cta: 'Download for Windows', note: 'Windows 10 and 11 · 64-bit' },
  { id: 'linux', name: 'Linux', short: 'Linux', text: 'Studio app for Linux desktops.', href: '/download/HarmonieMD-linux-x64.tar.gz', cta: 'Download for Linux', note: 'x64 · .tar.gz' },
  { id: 'android', name: 'Android', short: 'Android', text: 'Practise your part and answer service invites on your phone.', href: '/download/HarmonieMD.apk', cta: 'Download for Android', note: 'Allow "install from this source" once' },
  { id: 'ios', name: 'iPhone and iPad', short: 'iPhone', text: 'The App Store app is coming soon. Until then, open the web app and tap Share › Add to Home Screen.', soon: true, cta: 'Coming soon' },
  { id: 'web', name: 'Any browser', short: 'Web', text: 'Everything except recording and splitting works in your browser.', web: true, cta: 'Open the web app' },
]

// "What's inside": one tab per part of the product, each with a real screenshot.
const INSIDE = [
  { id: 'rehearse', label: 'Rehearse', img: 'choir-view.webp', alt: 'The practice screen with a card for each voice part',
    title: 'Practice that sounds like Sunday',
    text: 'Open the song, find your part and press play. Hear it alone, with everyone, or with your part taken out so you carry it yourself.',
    points: ['Soprano, alto, tenor, bass and band on their own tracks', 'Loop a section and slow it down', 'Works on any phone, no install needed'] },
  { id: 'harmony', label: 'Harmony', img: 'harmony-editor.webp', alt: 'A piano roll showing soprano, alto and tenor notes',
    title: 'Harmonies you can see and fix',
    text: 'HarmonieMD listens to the choir in a recording and writes out each voice as notes. Drag any note that is not how your choir sings it.',
    points: ['Parts written from the recording', 'Play, check and correct every note', 'The team hears your changes straight away'] },
  { id: 'studio', label: 'Studio', img: 'studio.webp', alt: 'The HarmonieMD studio: a song with separate tracks for each voice part',
    title: 'A studio built for music directors',
    text: 'Record each part straight into the song, or drop in a recording made anywhere else. Give it a finished song and get the instrumental, lead and backing vocals back as tracks.',
    points: ['Record at home on Mac, Windows or Linux', 'Split any song into stems', 'Every take is kept'] },
  { id: 'notes', label: 'Choir notes', img: 'choir-notes.webp', alt: 'A choir notes sheet with sections and who sings what',
    title: 'The rehearsal sheet, done for you',
    text: 'Sections, repeats and who sings what, for every song. Send it to the group chat as a picture.',
    points: ['One sheet per song', 'Shared as a picture in one tap', 'Sits right under the music'] },
  { id: 'service', label: 'Services', img: 'setlist.webp', alt: 'A setlist with the service order and its timings',
    title: 'One plan everybody follows',
    text: 'Build the service by dragging items into order. Each has a length, so everyone can see when their moment comes.',
    points: ['Service order with timings', 'Who is on and who is away', 'A yes or no from every member'] },
]

// "The best of HarmonieMD": each card opens its tab above.
const PARTS = [
  { icon: IconSliders, title: 'Choir view', text: 'Every voice part on its own track. Turn yours up, or mute it and sing it yourself.', tab: 'rehearse' },
  { icon: IconSparkle, title: 'Harmony writer', text: 'Turns the choir in a recording into notes you can play, check and correct.', tab: 'harmony', desktop: true },
  { icon: IconMic, title: 'MD Studio', text: 'Record each part into the song, or bring in recordings made anywhere.', tab: 'studio', desktop: true },
  { icon: IconScissors, title: 'Stem split', text: 'Instrumental, lead vocal and backing vocals from one finished recording.', tab: 'studio', desktop: true },
  { icon: IconListMusic, title: 'Choir notes', text: 'Sections, repeats and who sings what, ready for the group chat.', tab: 'notes' },
  { icon: IconUsers, title: 'Setlists and team', text: 'Service order, who is on, and a confirmation from every member.', tab: 'service' },
]

// Fits around what the team already uses.
const FITS = [
  { icon: IconShare, title: 'Your group chat', text: 'Join links and choir notes go straight into WhatsApp or any chat. People tap and they are in.' },
  { icon: IconHeadphones, title: 'Your mic and interface', text: 'The desktop studio records from the microphone or audio interface you already have.' },
  { icon: IconGlobe, title: 'Every phone and browser', text: 'Singers practise in the browser or the Android app. Nothing to set up on their side.' },
]

// The public page leads with the free month and team sizes. The yearly
// prices are shown to the MD inside the app, and anyone can ask us.
const PLANS = [
  { name: 'Free', cap: 'Up to 5 members', text: 'For a small team getting started. Free for as long as you like.',
    points: ['Every feature included', '1 GB for songs', 'Members join free with your code'] },
  { name: 'Pro', cap: 'Up to 15 members', text: 'For most worship teams. One small payment a year.', featured: true,
    points: ['Every feature included', '10 GB for songs', 'Members join free with your code'] },
  { name: 'Team', cap: 'Up to 30 members', text: 'For full choirs and ministries. One small payment a year.',
    points: ['Every feature included', '25 GB for songs', 'Members join free with your code'] },
]

const FAQ = [
  { q: 'Do singers have to pay or install anything?',
    a: 'No. The music director sets up the team and shares a join code. Members join free and practise in their browser, or in the Android app if they prefer.' },
  { q: 'Which device does the music director need?',
    a: 'Recording, splitting songs and writing harmony happen in the desktop app for Mac, Windows or Linux. Everything else, including planning services, works in the browser too.' },
  { q: 'What happens after the free month?',
    a: 'Stay on Free or pick the size that fits your team. Nobody is removed and nothing is deleted.' },
  { q: 'How do I pay?',
    a: 'By card, or by mobile money: MTN, Telecel and AirtelTigo all work. Talk to us about prices for your church.' },
  { q: 'Windows says it protected my PC. Is the installer safe?',
    a: 'Yes. The Windows installer is not signed yet, so Windows shows that warning for new apps. Click "More info", then "Run anyway". The Mac installer is signed and checked by Apple.' },
  { q: 'Is there an iPhone app?',
    a: 'It is coming to the App Store soon. Until then, open the web app in Safari and tap Share › Add to Home Screen.' },
]

/** Which download suits this visitor, so their button leads and their card stands out. */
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

/** Songs teams share, playable with no account. */
function ExploreSongs({ onOpenSong }) {
  const { explorerSongs, explorerLoading, explorerError, loadExplorer } = useStore()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All')
  useEffect(() => { loadExplorer() }, [loadExplorer])
  const categories = ['All', ...Array.from(new Set(explorerSongs.map(s => s.category || 'Other'))).sort()]
  const q = search.trim().toLowerCase()
  const shown = explorerSongs.filter(s => (category === 'All' || (s.category || 'Other') === category)
    && (!q || s.title?.toLowerCase().includes(q) || s.teamName?.toLowerCase().includes(q)))
  return (
    <section className="lp-section lp-explore" id="explore" aria-labelledby="lp-explore-h">
      <div className="lp-wrap">
        <h2 id="lp-explore-h">Songs worship teams are singing</h2>
        <p className="lp-sub">Listen to every part: soprano, alto, tenor, bass and band. No account needed.</p>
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

/** Tabs for "What's inside": arrow keys move between tabs, as screen readers expect. */
function Inside({ tab, setTab }) {
  const cur = INSIDE.find(t => t.id === tab) || INSIDE[0]
  const onKey = (e) => {
    const i = INSIDE.findIndex(t => t.id === cur.id)
    const next = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null
    if (next === null) return
    e.preventDefault()
    const t = INSIDE[(next + INSIDE.length) % INSIDE.length]
    setTab(t.id)
    document.getElementById('lp-tab-' + t.id)?.focus()
  }
  return (
    <section className="lp-section" id="inside">
      <div className="lp-wrap">
        <h2>Everything your team rehearses with. In one app.</h2>
        <p className="lp-sub">The music director's studio, the singers' practice room and the service plan, on one team.</p>
        <div className="lp-tabs" role="tablist" aria-label="What's inside" onKeyDown={onKey}>
          {INSIDE.map(t => (
            <button key={t.id} id={'lp-tab-' + t.id} type="button" role="tab" aria-selected={t.id === cur.id}
              aria-controls="lp-tabpanel" tabIndex={t.id === cur.id ? 0 : -1} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        <div className="lp-tabpanel" id="lp-tabpanel" role="tabpanel" aria-labelledby={'lp-tab-' + cur.id}>
          <div className="lp-shot"><img src={'/site/' + cur.img} alt={cur.alt} width="1440" height="900" /></div>
          <div className="lp-tabtext">
            <h3>{cur.title}</h3>
            <p>{cur.text}</p>
            <ul className="lp-ticks">
              {cur.points.map(p => <li key={p}><IconCheck size={16} /> {p}</li>)}
            </ul>
          </div>
        </div>
      </div>
    </section>
  )
}

export default function Landing({ onLogin, onExplore, onOpenSong = onExplore }) {
  const [mine] = useState(visitorPlatform)
  const [tab, setTab] = useState(INSIDE[0].id)
  const primary = DOWNLOADS.find(d => d.id === mine && d.href)
  const openTab = (id) => { setTab(id); document.getElementById('inside')?.scrollIntoView({ behavior: 'smooth' }) }
  const year = new Date().getFullYear()

  return (
    <div className="lp lp-glass">
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <a className="lp-logo" href="#top" aria-label="HarmonieMD home">Harmonie<span>MD</span></a>
          <nav className="lp-links" aria-label="Sections">
            <a href="#inside">Features</a>
            <a href="#explore">Songs</a>
            <a href="#apps">Get the app</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="lp-nav-cta">
            <a className="btn lp-nav-dl" href="#apps">Download</a>
            <button type="button" className="btn" onClick={onLogin}>Log in</button>
            <button type="button" className="btn btn-primary" onClick={onLogin}>Start free</button>
          </div>
        </div>
      </header>

      <main id="top">
        <section className="lp-pro">
          <div className="lp-wrap">
            <p className="lp-pro-mark">Harmonie<span>MD</span></p>
            <h1>Your whole worship team.<br />In one app.</h1>
            <p className="lp-lead">Parts for every singer, a studio for the music director, and one plan for Sunday. Learn your part at home and arrive at rehearsal already singing in harmony.</p>
            <div className="lp-cta lp-cta-center">
              {primary
                ? <a className="btn btn-primary lp-big" href={primary.href} download><IconDownload size={18} /> {primary.cta}</a>
                : <a className="btn btn-primary lp-big" href="#apps"><IconDownload size={18} /> Download the app</a>}
              <button type="button" className="btn lp-big" onClick={onExplore}>Open the web app</button>
            </div>
            <ul className="lp-plat" aria-label="Downloads">
              {DOWNLOADS.filter(d => d.id !== 'web').map(d => (
                <li key={d.id}>
                  {d.soon
                    ? <span className="lp-plat-b lp-plat-soon">{d.short}<small>Soon</small></span>
                    : <a className={'lp-plat-b' + (d.id === mine ? ' on' : '')} href={d.href} download>{d.short}</a>}
                </li>
              ))}
            </ul>
            <p className="lp-small">Free for teams of up to five. No card needed. <button type="button" className="lp-linkbtn" onClick={onLogin}>I have a join code</button></p>
            <div className="lp-shot lp-pro-shot">
              <img src="/site/studio.webp" alt="The HarmonieMD studio: a song with separate tracks for each voice part" width="1440" height="900" />
            </div>
          </div>
        </section>

        <Inside tab={tab} setTab={setTab} />

        <section className="lp-section" id="parts">
          <div className="lp-wrap">
            <h2>The best of HarmonieMD</h2>
            <p className="lp-sub">Every plan includes all of it.</p>
            <div className="lp-grid">
              {PARTS.map(f => (
                <div className="lp-card lp-part" key={f.title}>
                  <span className="lp-icon"><f.icon size={20} /></span>
                  <h3>{f.title}{f.desktop && <span className="lp-tag">Desktop app</span>}</h3>
                  <p>{f.text}</p>
                  <button type="button" className="lp-more" onClick={() => openTab(f.tab)}>See it <IconChevronRight size={14} /></button>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-section" id="fits">
          <div className="lp-wrap">
            <h2>Fits how your team already works</h2>
            <div className="lp-grid">
              {FITS.map(f => (
                <div className="lp-card" key={f.title}>
                  <span className="lp-icon"><f.icon size={20} /></span>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <ExploreSongs onOpenSong={onOpenSong} />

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

        <section className="lp-section" id="pricing">
          <div className="lp-wrap">
            <h2>Your first month is on us</h2>
            <p className="lp-sub">Every new team gets 30 days with everything switched on, for up to 30 members. No card needed. After that, stay on Free or pick the size that fits.</p>
            <div className="lp-plans">
              {PLANS.map(p => (
                <div className={'lp-plan' + (p.featured ? ' lp-plan-on' : '')} key={p.name}>
                  {p.featured && <span className="lp-plan-flag">Most teams pick this</span>}
                  <h3>{p.name}</h3>
                  <p className="lp-cap">{p.cap}</p>
                  <p>{p.text}</p>
                  <ul className="lp-ticks">
                    {p.points.map(t => <li key={t}><IconCheck size={16} /> {t}</li>)}
                  </ul>
                  <button type="button" className={'btn' + (p.featured ? ' btn-primary' : '')} onClick={onLogin}>Start your free month</button>
                </div>
              ))}
            </div>
            <p className="lp-sub lp-pay-note">Pay by card or by mobile money (MTN, Telecel, AirtelTigo). <a href="#talk">Ask us</a> about prices for your church.</p>
          </div>
        </section>

        <section className="lp-section" id="faq">
          <div className="lp-wrap lp-faq">
            <h2>Frequently asked questions</h2>
            {FAQ.map(f => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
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
            <p>Works in the browser on any phone or computer. The desktop app for Mac, Windows and Linux adds studio recording, song splitting and harmony writing.</p>
            <div className="lp-cta lp-cta-center">
              <button type="button" className="btn lp-big lp-on-green" onClick={onLogin}>Start free</button>
              <a className="btn lp-big lp-on-green-ghost" href="#apps">Download the app</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer lp-footer-big">
        <div className="lp-wrap">
          <div className="lp-foot-cols">
            <div className="lp-foot-brand">
              <span className="lp-logo">Harmonie<span>MD</span></span>
              <p>Rehearsal for worship teams and choirs. Made by Amanorsac Studio.</p>
            </div>
            <nav aria-label="Product">
              <h4>Product</h4>
              <a href="#inside">Features</a>
              <a href="#explore">Songs</a>
              <a href="#pricing">Pricing</a>
              <a href="#faq">FAQ</a>
            </nav>
            <nav aria-label="Downloads">
              <h4>Get the app</h4>
              {DOWNLOADS.filter(d => d.href).map(d => <a key={d.id} href={d.href} download>{d.name}</a>)}
              <button type="button" className="lp-linkbtn" onClick={onExplore}>Web app</button>
            </nav>
            <nav aria-label="Company">
              <h4>Company</h4>
              <a href="https://amanorsac.studio" target="_blank" rel="noopener noreferrer">Amanorsac Studio</a>
              <a href="#talk">Talk to us</a>
              <a href="https://amanorsac.studio/legal" target="_blank" rel="noopener noreferrer">Legal</a>
              <a href="https://amanorsac.studio/privacy" target="_blank" rel="noopener noreferrer">Privacy</a>
            </nav>
          </div>
          <div className="lp-foot-base">
            <span>© {year} Amanorsac Studio</span>
            <button type="button" className="lp-linkbtn" onClick={onLogin}>Log in</button>
          </div>
        </div>
      </footer>
    </div>
  )
}
