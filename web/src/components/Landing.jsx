import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore'
import { IconMic, IconSliders, IconUsers, IconScissors, IconSparkle, IconListMusic, IconMusic, IconStar, IconCheck, IconDownload, IconShare, IconHeadphones, IconGlobe, IconChevronRight, IconCalendar } from './Icons'
import TalkToUs from './TalkToUs'
import '@fontsource/inter/300.css'
import '../styles/site-one.css'

// The public homepage, laid out as a white product page: a big centred hero, a tab row
// over a gradient card, a grid of the parts, a spotlight, pricing, questions and a
// full footer. "Log in" opens the same sign-in the app uses.

// Installers are published next to the site (the deploy copies the latest builds into
// /download; the Mac package comes from the studio's downloads bucket).
const DOWNLOADS = [
  { id: 'mac', name: 'Mac', text: 'Studio app: record, upload, split stems, write harmony. Signed and notarised by Apple.', href: '/download/HarmonieMD-macOS.pkg', cta: 'Download for Mac', note: 'macOS · .pkg installer' },
  { id: 'win', name: 'Windows', text: 'Studio app: record, upload, split stems, write harmony.', href: '/download/HarmonieMD-Setup.exe', cta: 'Download for Windows', note: 'Windows 10 and 11 · 64-bit' },
  { id: 'linux', name: 'Linux', text: 'Studio app for Linux desktops.', href: '/download/HarmonieMD-linux-x64.tar.gz', cta: 'Download for Linux', note: 'x64 · .tar.gz' },
  { id: 'android', name: 'Android', text: 'Practise your part and answer service invites on your phone.', href: '/download/HarmonieMD.apk', cta: 'Download for Android', note: 'Allow "install from this source" once' },
  { id: 'ios', name: 'iPhone and iPad', text: 'Coming to the App Store soon. Until then, open the web app and tap Share › Add to Home Screen.', soon: true, cta: 'Coming soon' },
  { id: 'web', name: 'Any browser', text: 'Everything except recording and splitting works in your browser.', web: true, cta: 'Open the web app' },
]

// The tab row: one tab per part of the product, each over a gradient card.
const INSIDE = [
  { id: 'rehearse', label: 'Rehearse', icon: IconSliders, img: 'choir-view.webp', alt: 'The practice screen with a card for each voice part',
    lead: 'Choir view', text: 'puts soprano, alto, tenor, bass and band on their own tracks. Hear your part alone, with everyone, or taken out so you carry it yourself. Loop a section and slow it down, on any phone.' },
  { id: 'harmony', label: 'Harmony', icon: IconSparkle, img: 'harmony-editor.webp', alt: 'A piano roll showing soprano, alto and tenor notes',
    lead: 'Harmony writer', text: 'listens to the choir in a recording and writes out each voice as notes. Drag any note that is not how your choir sings it, and the team hears it straight away.' },
  { id: 'studio', label: 'Studio', icon: IconMic, img: 'studio.webp', alt: 'The HarmonieMD studio: a song with separate tracks for each voice part',
    lead: 'MD Studio', text: 'records each part straight into the song on Mac, Windows or Linux. Give it a finished recording and get the instrumental, lead and backing vocals back as tracks.' },
  { id: 'notes', label: 'Choir notes', icon: IconListMusic, img: 'choir-notes.webp', alt: 'A choir notes sheet with sections and who sings what',
    lead: 'Choir notes', text: 'gives every song a rehearsal sheet: sections, repeats and who sings what. Send it to the group chat as a picture in one tap.' },
  { id: 'service', label: 'Services', icon: IconCalendar, img: 'setlist.webp', alt: 'A setlist with the service order and its timings',
    lead: 'Setlists', text: 'build the service by dragging items into order, with timings. See who is on and who is away, and get a yes or no from every member.' },
]

const PARTS = [
  { icon: IconSliders, title: 'Choir view', text: 'Every voice part on its own track. Turn yours up, or mute it and sing it yourself. Works on any phone.', tab: 'rehearse' },
  { icon: IconSparkle, title: 'Harmony writer', text: 'Turns the choir in a recording into notes you can play, check and correct. Desktop app.', tab: 'harmony' },
  { icon: IconMic, title: 'MD Studio', text: 'Record each part into the song, or bring in recordings made anywhere. Every take is kept.', tab: 'studio' },
  { icon: IconScissors, title: 'Stem split', text: 'Instrumental, lead vocal and backing vocals from one finished recording. Desktop app.', tab: 'studio' },
  { icon: IconListMusic, title: 'Choir notes', text: 'Sections, repeats and who sings what, ready to send to the group chat as a picture.', tab: 'notes' },
  { icon: IconUsers, title: 'Setlists and team', text: 'Service order with timings, who is on, and a confirmation from every member.', tab: 'service' },
]

// "Works with what your team already uses", tabbed like an integrations row.
const FITS = [
  { id: 'chat', label: 'Group chat', icon: IconShare, img: 'choir-notes.webp', alt: 'A choir notes sheet ready to share',
    html: <>Share your <b>join code</b> and <b>choir notes</b> straight into WhatsApp or any group chat. People tap the link and they are on the team, with the songs and the plan for Sunday.</> },
  { id: 'audio', label: 'Your audio gear', icon: IconHeadphones, img: 'studio.webp', alt: 'The studio recording a part',
    html: <>The desktop studio records from the <b>microphone or audio interface</b> you already have, on Mac, Windows or Linux. Bring in recordings from anywhere else as well.</> },
  { id: 'devices', label: 'Every device', icon: IconGlobe, img: 'choir-view.webp', alt: 'The practice screen in a browser',
    html: <>Singers practise in <b>any browser</b> or the <b>Android app</b>. Nothing to install on their side, and the iPhone app is on its way.</> },
]

// The public page leads with the free month and team sizes. The yearly
// prices are shown to the MD inside the app, and anyone can ask us.
const PLANS = [
  { name: 'Free', size: '5', text: 'For a small team getting started. Free for as long as you like.',
    points: [[IconCheck, 'Every feature included'], [IconMusic, '1 GB for songs'], [IconUsers, 'Members join free with your code']] },
  { name: 'Pro', size: '15', text: 'For most worship teams. One small payment a year.', featured: true,
    points: [[IconCheck, 'Every feature included'], [IconMusic, '10 GB for songs'], [IconUsers, 'Members join free with your code'], [IconSliders, 'Choir view and MD Studio'], [IconSparkle, 'Harmony writer and stem split'], [IconCalendar, 'Setlists and choir notes']] },
  { name: 'Team', size: '30', text: 'For full choirs and ministries. One small payment a year.',
    points: [[IconCheck, 'Every feature included'], [IconMusic, '25 GB for songs'], [IconUsers, 'Members join free with your code']] },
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

/** A pill tab row; arrow keys move between tabs, as screen readers expect. */
function Tabs({ items, cur, setCur, label, idp, kind = 'pill' }) {
  const onKey = (e) => {
    const i = items.findIndex(t => t.id === cur)
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null
    if (n === null) return
    e.preventDefault()
    const t = items[(n + items.length) % items.length]
    setCur(t.id)
    document.getElementById(idp + t.id)?.focus()
  }
  return (
    <div className={kind === 'pill' ? 'one-tabs' : 'one-logos'} role="tablist" aria-label={label} onKeyDown={onKey}>
      {items.map(t => (
        <button key={t.id} id={idp + t.id} type="button" role="tab" aria-selected={t.id === cur}
          aria-controls={idp + 'panel'} tabIndex={t.id === cur ? 0 : -1} onClick={() => setCur(t.id)}>
          {kind !== 'pill' && <t.icon size={18} />}{t.label}
        </button>
      ))}
    </div>
  )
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
    <section className="one-sec one-black" id="explore" aria-labelledby="lp-explore-h">
      <div className="one-wrap">
        <h2 className="one-h2" id="lp-explore-h">Songs worship teams are singing</h2>
        <p className="one-sub">Listen to every part: soprano, alto, tenor, bass and band. No account needed.</p>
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
          <p className="one-small" role="alert">{explorerError} <button type="button" className="one-link" onClick={() => loadExplorer()}>Try again</button></p>
        ) : explorerLoading && !explorerSongs.length ? <p className="one-small">Loading songs…</p>
          : !shown.length ? <p className="one-small">{explorerSongs.length ? 'No songs match.' : 'Songs shared by teams will appear here.'}</p>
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
      </div>
    </section>
  )
}

export default function Landing({ onLogin, onExplore, onOpenSong = onExplore }) {
  const [mine] = useState(visitorPlatform)
  const [tab, setTab] = useState(INSIDE[0].id)
  const [fit, setFit] = useState(FITS[0].id)
  const primary = DOWNLOADS.find(d => d.id === mine && d.href)
  const cur = INSIDE.find(t => t.id === tab)
  const curFit = FITS.find(t => t.id === fit)
  const openTab = (id) => { setTab(id); document.getElementById('inside')?.scrollIntoView({ behavior: 'smooth' }) }
  const year = new Date().getFullYear()

  return (
    <div className="lp one">
      <header className="one-nav">
        <div className="one-nav-in">
          <a className="one-logo" href="#top" aria-label="HarmonieMD home">
            <img src="/app-icon.png" alt="" width="30" height="30" /><span>Harmonie<b>MD</b></span>
          </a>
          <nav className="one-links" aria-label="Sections">
            <a href="#inside">Features</a>
            <a href="#explore">Songs</a>
            <a href="#apps">Download</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="one-nav-r">
            <button type="button" className="one-navlink" onClick={onLogin}>Log in</button>
            <button type="button" className="one-btn one-btn-sm" onClick={onLogin}>Start free</button>
          </div>
        </div>
      </header>

      <main id="top">
        <section className="one-hero">
          <div className="one-hero-bg" aria-hidden="true" />
          <div className="one-hero-in">
            <p className="one-mark"><img src="/app-icon.png" alt="" width="52" height="52" /><span>Harmonie<b>MD</b></span></p>
            <h1>Your whole worship team.<br />In one app.</h1>
            <p className="one-lead">Parts for every singer, a studio for the music director and one plan for Sunday. Learn your part at home and arrive at rehearsal already singing in harmony.</p>
            <div className="one-cta">
              {primary
                ? <a className="one-btn" href={primary.href} download><IconDownload size={16} /> {primary.cta}</a>
                : <a className="one-btn" href="#apps"><IconDownload size={16} /> Download the app</a>}
              <button type="button" className="one-btn one-btn-ghost" onClick={onExplore}>Open the web app</button>
            </div>
            <p className="one-plats">
              Also for {DOWNLOADS.filter(d => d.href && d.id !== primary?.id).map((d, i, a) => (
                <span key={d.id}><a href={d.href} download>{d.name}</a>{i < a.length - 1 ? ' · ' : ''}</span>
              ))} · iPhone soon
            </p>
            <div className="one-hero-shot">
              <img src="/site/studio.webp" alt="The HarmonieMD studio: a song with separate tracks for each voice part" width="1440" height="900" />
            </div>
          </div>
        </section>

        <section className="one-sec one-black one-inside" id="inside">
          <div className="one-wrap">
            <Tabs items={INSIDE} cur={tab} setCur={setTab} label="What's inside" idp="one-tab-" />
            <div className="one-card" id="one-tab-panel" role="tabpanel" aria-labelledby={'one-tab-' + cur.id}>
              <div className="one-card-icons" aria-hidden="true">
                {INSIDE.map(t => <span key={t.id} className={t.id === cur.id ? 'on' : ''}><t.icon size={20} /></span>)}
              </div>
              <p className="one-card-text"><b>{cur.lead}</b> {cur.text}</p>
              <div className="one-card-shot"><img src={'/site/' + cur.img} alt={cur.alt} width="1440" height="900" /></div>
            </div>
          </div>
        </section>

        <section className="one-sec one-gray" id="parts">
          <div className="one-wrap">
            <h2 className="one-h2">What you get with HarmonieMD</h2>
            <div className="one-grid">
              {PARTS.map(f => (
                <div className="one-part" key={f.title}>
                  <f.icon size={26} />
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                  <button type="button" className="one-link" onClick={() => openTab(f.tab)}>Learn more</button>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="one-sec one-black" id="fits">
          <div className="one-wrap">
            <h2 className="one-h2">Fits right into how your team works.</h2>
            <Tabs items={FITS} cur={fit} setCur={setFit} label="Works with" idp="one-fit-" kind="logos" />
            <div className="one-split" id="one-fit-panel" role="tabpanel" aria-labelledby={'one-fit-' + curFit.id}>
              <div className="one-shot"><img src={'/site/' + curFit.img} alt={curFit.alt} loading="lazy" width="1440" height="900" /></div>
              <p className="one-split-text">{curFit.html}</p>
            </div>
          </div>
        </section>

        <section className="one-sec one-glow" id="spotlight">
          <div className="one-wrap one-split">
            <div className="one-shot"><img src="/site/harmony-editor.webp" alt="Soprano, alto and tenor written out as notes" loading="lazy" width="1440" height="900" /></div>
            <div>
              <h2 className="one-h2 one-left">HarmonieMD writes the harmonies. You make them yours.</h2>
              <p className="one-split-text">Give it a recording and it writes out every voice as notes. Fix anything that is not how your choir sings it, and every singer hears the change on their phone.</p>
              <a className="one-more" href="#apps">Get the desktop app <IconChevronRight size={14} /></a>
            </div>
          </div>
        </section>

        <ExploreSongs onOpenSong={onOpenSong} />

        <section className="one-sec one-gray" id="apps">
          <div className="one-wrap">
            <h2 className="one-h2">Get HarmonieMD</h2>
            <p className="one-sub">Music directors record and upload on a computer. Everyone else practises on any device.</p>
            <ul className="one-apps">
              {DOWNLOADS.map(d => (
                <li key={d.id} className={d.id === mine ? 'on' : undefined}>
                  <strong>{d.name}{d.id === mine && <span className="one-tag">Your device</span>}</strong>
                  <span>{d.text}</span>
                  {d.soon ? <em>{d.cta}</em>
                    : d.web ? <button type="button" className="one-btn one-btn-ghost one-btn-sm" onClick={onExplore}>{d.cta}</button>
                    : <a className="one-btn one-btn-sm" href={d.href} download>{d.cta}</a>}
                  {d.note && <small>{d.note}</small>}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="one-sec one-price" id="pricing">
          <div className="one-wrap">
            <h2 className="one-h2">Pick the size of your team.</h2>
            <p className="one-sub">Every new team gets its first month free with everything switched on, for up to 30 members. No card needed.</p>
            <div className="one-plans">
              {PLANS.map(p => (
                <div className={'one-plan' + (p.featured ? ' on' : '')} key={p.name}>
                  {p.featured && <span className="one-flag">Most teams pick this</span>}
                  <h3>{p.name}</h3>
                  <p className="one-size">Up to <b>{p.size}</b> members</p>
                  <p className="one-plan-text">{p.text}</p>
                  <button type="button" className="one-btn one-btn-ghost one-btn-sm" onClick={onLogin}>Start your free month</button>
                  <ul>
                    {p.points.map(([I, t]) => <li key={t}><I size={16} /> {t}</li>)}
                  </ul>
                </div>
              ))}
            </div>
            <p className="one-sub one-pay">Pay by card or by mobile money (MTN, Telecel, AirtelTigo). <a href="#talk">Ask us</a> about prices for your church.</p>
          </div>
        </section>

        <section className="one-sec one-black" id="faq">
          <div className="one-wrap one-faq">
            <h2 className="one-h2">Questions teams ask</h2>
            {FAQ.map(f => (
              <details key={f.q}>
                <summary><span className="one-faq-i" aria-hidden="true"><IconMusic size={14} /></span>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="one-sec one-gray" id="talk">
          <div className="one-wrap one-talk">
            <div>
              <h2 className="one-h2 one-left">Talk to a person</h2>
              <p className="one-split-text">HarmonieMD is made by a music director, for music directors. Tell us how your team rehearses and we will set it up with you, or shape it around what your church needs.</p>
            </div>
            <TalkToUs topic="HarmonieMD for my church" />
          </div>
        </section>
      </main>

      <footer className="one-foot">
        <div className="one-wrap">
          <div className="one-foot-top">
            <p className="one-foot-logo"><img src="/app-icon.png" alt="" width="44" height="44" /><span>Harmonie<b>MD</b></span></p>
            <p>Rehearsal for worship teams and choirs, made by a music director at Amanorsac Studio.</p>
          </div>
          <div className="one-foot-cols">
            <nav aria-label="Product">
              <h4>Product</h4>
              <a href="#inside">Features</a>
              <a href="#explore">Songs</a>
              <a href="#pricing">Pricing</a>
              <a href="#faq">FAQ</a>
            </nav>
            <nav aria-label="Downloads">
              <h4>Download</h4>
              {DOWNLOADS.filter(d => d.href).map(d => <a key={d.id} href={d.href} download>{d.name}</a>)}
              <button type="button" className="one-foot-btn" onClick={onExplore}>Web app</button>
            </nav>
            <nav aria-label="Account">
              <h4>Account</h4>
              <button type="button" className="one-foot-btn" onClick={onLogin}>Log in</button>
              <button type="button" className="one-foot-btn" onClick={onLogin}>Start free</button>
              <button type="button" className="one-foot-btn" onClick={onLogin}>I have a join code</button>
            </nav>
            <div className="one-foot-help">
              <h4>Have a question?</h4>
              <a href="#talk">Talk to us on WhatsApp or email <IconChevronRight size={13} /></a>
              <a className="one-btn one-btn-sm" href="#apps"><IconDownload size={15} /> Download HarmonieMD</a>
            </div>
          </div>
        </div>
        <div className="one-foot-base">
          <div className="one-wrap">
            <span>© {year} Amanorsac Studio. All rights reserved.</span>
            <span>
              <a href="https://amanorsac.studio/legal" target="_blank" rel="noopener noreferrer">Terms</a> | <a href="https://amanorsac.studio/privacy" target="_blank" rel="noopener noreferrer">Privacy</a> | <a href="https://amanorsac.studio" target="_blank" rel="noopener noreferrer">Amanorsac Studio</a>
            </span>
          </div>
        </div>
      </footer>
    </div>
  )
}
