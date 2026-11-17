import { IconMic, IconSliders, IconUsers, IconScissors, IconSparkle, IconListMusic } from './Icons'

// The public homepage: what HarmonieMD is, and the way in. "Log in" opens the same
// sign-in the app uses; everything behind it is the web app on the same database.

const FEATURES = [
  { icon: IconSliders, title: 'Learn your part', text: 'Every song has its own soprano, alto, tenor and bass tracks. Turn yours up, or mute it and sing it yourself.' },
  { icon: IconMic, title: 'Record at home', text: 'Music directors record each part straight into the song. Every take is kept, so nothing a singer performed is lost.' },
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

const PLANS = [
  { name: 'Free', price: '$0', cap: 'Up to 5 members', text: 'For a small team getting started.' },
  { name: 'Pro', price: '$29', per: '/ month', cap: 'Up to 15 members', text: 'For most worship teams.', featured: true },
  { name: 'Team', price: '$49', per: '/ month', cap: 'Up to 30 members', text: 'For larger choirs.' },
]

export default function Landing({ onLogin, onExplore }) {
  return (
    <div className="lp">
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <a className="lp-logo" href="#top" aria-label="HarmonieMD home">Harmonie<span>MD</span></a>
          <nav className="lp-links" aria-label="Sections">
            <a href="#features">Features</a>
            <a href="#how">How it works</a>
            <a href="#pricing">Pricing</a>
            <button type="button" className="lp-linkbtn" onClick={onExplore}>Explore songs</button>
          </nav>
          <div className="lp-nav-cta">
            <button type="button" className="btn" onClick={onLogin}>Log in</button>
            <button type="button" className="btn btn-primary" onClick={onLogin}>Start free</button>
          </div>
        </div>
      </header>

      <main id="top">
        <section className="lp-hero">
          <div className="lp-wrap lp-hero-in">
            <div>
              <p className="lp-kicker">For worship teams and choirs</p>
              <h1>Your worship team&rsquo;s rehearsal room.</h1>
              <p className="lp-lead">Learn your part at home, plan the service together, and arrive at rehearsal already singing in harmony.</p>
              <div className="lp-cta">
                <button type="button" className="btn btn-primary lp-big" onClick={onLogin}>Start free</button>
                <button type="button" className="btn lp-big" onClick={onExplore}>Listen to public songs</button>
              </div>
              <p className="lp-small">Free for teams of up to five. No card needed.</p>
            </div>
            <div className="lp-shot lp-shot-hero">
              <img src="/site/studio.webp" alt="The HarmonieMD studio: a song with separate tracks for each voice part" width="1440" height="900" />
            </div>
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
            <h2>Simple pricing by team size</h2>
            <p className="lp-sub">Every plan has every feature. You only pay for more members.</p>
            <div className="lp-plans">
              {PLANS.map(p => (
                <div className={'lp-plan' + (p.featured ? ' lp-plan-on' : '')} key={p.name}>
                  <h3>{p.name}</h3>
                  <p className="lp-price">{p.price}<span>{p.per || ''}</span></p>
                  <p className="lp-cap">{p.cap}</p>
                  <p>{p.text}</p>
                  <button type="button" className={'btn' + (p.featured ? ' btn-primary' : '')} onClick={onLogin}>{p.name === 'Free' ? 'Start free' : 'Choose ' + p.name}</button>
                </div>
              ))}
            </div>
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
