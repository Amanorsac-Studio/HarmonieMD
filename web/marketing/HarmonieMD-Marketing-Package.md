# HarmonieMD — Complete Product Marketing Package

> **Purpose of this document.** Everything another Claude Code instance needs to build an award-winning marketing website for HarmonieMD without asking a single follow-up question. Brand, copy, features, screens, screenshots, animation, assets, image prompts, and a machine-readable JSON appendix.
>
> **Source of truth.** Written from a full read of the application source code, UI components, CSS design tokens, database schema, and audio engine. Every feature listed below exists in the shipping product.

---

## ⚠️ Read this before you write a single line of copy

Three honesty rules that must survive into the final site:

1. **All testimonials in this document are fabricated placeholders.** They are clearly marked. Do not publish them as real quotes. Replace with genuine customer quotes or remove the section entirely.
2. **All metrics are placeholders** (`{{CHURCHES_COUNT}}`, `{{SONGS_COUNT}}`). HarmonieMD is pre-launch. Do not invent traction numbers.
3. **Screenshots in `/screenshots` use seeded demo content** — real UI, representative (not real customer) data. Song titles, member names, and ratings are illustrative. This is standard practice, but never caption them as real user data.

---

## Table of Contents

| # | Section |
|---|---------|
| 1 | [Executive Summary](#1-executive-summary) |
| 2 | [Product Positioning](#2-product-positioning) |
| 3 | [Elevator Pitches](#3-elevator-pitches) |
| 4 | [Feature Inventory](#4-feature-inventory) |
| 5 | [User Journey](#5-user-journey) |
| 6 | [UI Analysis](#6-ui-analysis) |
| 7 | [Screenshot Plan](#7-screenshot-plan) |
| 8 | [Animation Plan](#8-animation-plan) |
| 9 | [Product Photography Direction](#9-product-photography-direction) |
| 10 | [Landing Page Content](#10-landing-page-content) |
| 11 | [Visual Style Guide](#11-visual-style-guide) |
| 12 | [Competitive Analysis](#12-competitive-analysis) |
| 13 | [Assets Needed](#13-assets-needed) |
| 14 | [Image Generation Prompts](#14-image-generation-prompts) |
| 15 | [Motion Storyboard](#15-motion-storyboard) |
| 16 | [Landing Page Structure](#16-landing-page-structure) |
| 17 | [Developer Handoff (JSON)](#17-developer-handoff) |
| 18 | [Checklists & Appendices](#18-checklists--appendices) |

---

## 1. Executive Summary

### What it is

**HarmonieMD is a rehearsal and multi-track recording studio built specifically for church worship teams and choirs.** A Music Director records or uploads a song along with each vocal harmony part — Soprano, Alto, Tenor, each with two lanes — and publishes it to their team. Every singer then opens that song on their own device and rehearses against a personal mixer: solo their own part, lower the others, slow the tempo without changing pitch of their reference, loop the bridge until it locks.

It ships as a **Windows desktop application** with a full multi-track editor, sample-accurate overdub recording, non-destructive take comping, and local-first audio that works without a connection once downloaded.

### Why it exists

Worship teams rehearse on a schedule they don't control. Sunday arrives whether or not the altos learned their part. Midweek rehearsal is the only shared hour, and it gets spent teaching notes that could have been learned at home — which means it doesn't get spent on blend, dynamics, transitions, or worship.

The tools teams currently reach for weren't built for this. A WhatsApp voice note has no isolation. A YouTube link has no parts. A shared Drive folder of MP3s has no structure, no assignment, no way to know who has actually practiced. And a real DAW is an overwhelming, expensive, single-operator tool that no volunteer alto is going to install.

### The problem it solves

| Problem | Consequence today | HarmonieMD |
|---|---|---|
| Singers can't hear their own part in isolation | They learn by guessing off a full mix | Every part is its own track with a fader and solo |
| Rehearsal time is spent teaching notes | No time left for blend and worship | Notes are learned at home; rehearsal is for refining |
| No visibility into who prepared | MD discovers gaps at rehearsal | "Mark Practiced" shows the MD who's ready |
| Parts scattered across chats and Drive | Wrong version, missing part, panic on Saturday | One setlist, one library, one source of truth |
| Recording harmonies needs a studio | Only the MD can produce material | Record overdubs in-app, in sync, on a laptop |
| Good arrangements die inside one church | Every team rebuilds the same songs | Explore — publish arrangements for everyone |

### Who it's for

Church Music Directors and worship leaders who run a team of volunteer singers, and the singers themselves. Primary market: small-to-mid congregations (5–30 person teams) where the MD is often bivocational and time-poor, and the singers are volunteers with day jobs.

### Why it's different

Three things, none of which are true of the alternatives at the same time:

- **It understands choral structure natively.** Not "tracks 1–8" — Soprano 1, Soprano 2, Alto 1, Alto 2, Tenor 1, Tenor 2, and the Song. The data model, the mixer, and the UI all speak SATB.
- **It is two products in one shell.** Choir Mode is a four-fader practice tool a volunteer can use in ten seconds. MD Mode is a genuine multi-track editor with comping and clip editing. Same song, same file, two completely different surfaces by role.
- **It measures your hardware instead of guessing.** Overdub sync is the hard part of any recording app. HarmonieMD plays test tones, listens for them through the mic, and calculates your machine's true round-trip latency — the same technique professional DAWs use — so takes land on the beat.

### The emotional value

For the singer: **the relief of walking into rehearsal already knowing your part.** No more standing next to a stronger singer and mouthing along. Confidence is the product.

For the Music Director: **the end of Saturday-night dread.** Preparation is visible, material is distributed, and rehearsal is finally about music instead of admin.

For the congregation: a team that sounds *rehearsed* — which is the difference between a performance and worship.

### The business value

- **Subscription revenue** with a natural expansion path: teams grow, and pricing follows headcount (Free 5 → Pro 15 → Team 30).
- **Low support burden** — local-first architecture means the app keeps working during the Sunday-morning WiFi crunch.
- **A compounding content moat** — every arrangement published to Explore makes the platform more valuable to the next team that joins, and Explore is browsable without an account, making it the top of the acquisition funnel.
- **Viral distribution built into the core loop** — an MD invites their team with a join code; singers experience the product as members before ever paying for anything.

---

## 2. Product Positioning

### Mission
Give every worship singer the ability to walk into rehearsal already knowing their part.

### Vision
A world where any choir, in any church, of any size or budget, can rehearse with the tools that used to belong only to professional studios — and where great arrangements travel freely between congregations instead of dying inside one.

### Target Market

| Segment | Size signal | Why they buy |
|---|---|---|
| **Primary** — Small/mid church worship teams (5–30 singers) | The overwhelming majority of congregations | MD is time-poor, singers are volunteers, no budget for studio time |
| **Secondary** — Large multi-campus worship departments | 30+ singers, multiple services | Consistency across campuses and services |
| **Tertiary** — Community & school choirs, gospel groups, acapella ensembles | Adjacent, same workflow | Identical part-learning problem, no religious dependency in the product |

### Primary Users

**The Music Director.** Runs the team, builds setlists, produces the parts, needs to know who's ready. Power user of MD Mode. Usually the buyer.

**The Choir Member.** Volunteer, non-technical, on a laptop at their kitchen table. Lives entirely in Choir Mode. Needs the app to be obvious within ten seconds or they'll go back to the WhatsApp voice note.

### Secondary Users

- **Assistant MD** — can record and edit vocal parts but not the main song track. Delegation without handing over the keys.
- **Section leaders** — assigned to lead a part on a specific song.
- **Guest / prospective user** — browses Explore with no account at all.

### Personas

> **Stephen — Music Director, 38, bivocational**
> Runs a 14-person team. Works a full-time job. Prepares Sunday's set on Thursday night after his kids are asleep. His nightmare is arriving at rehearsal and discovering the tenors never learned the bridge.
> **Wants:** to produce parts fast and know they've been heard. **Fears:** technology that costs him more time than it saves.

> **Nene — Soprano, 24, volunteer**
> Sings every other Sunday. Reads music slowly. Currently learns by playing a YouTube video and trying to pick her line out of the mix.
> **Wants:** to hear *her* part, loud, alone, slowed down. **Fears:** looking like she didn't prepare.

> **Ama — Assistant MD, 31**
> Handles the vocal arrangement while Stephen handles the band. Needs to record harmony parts without the ability to break the main track.
> **Wants:** real editing tools. **Fears:** overwriting someone else's work.

### Unique Selling Proposition

> **The rehearsal studio built for choirs — where every singer gets their own part, and every take lands in time.**

**Supporting USP variants:**
- Short: *Every part. Every singer. In sync.*
- Functional: *Multi-track harmony rehearsal and recording, built for worship teams.*
- Outcome: *Turn rehearsal from teaching notes into making music.*

### Brand Personality

| Trait | Expression |
|---|---|
| **Professional, not corporate** | Studio-grade tools, warm human language |
| **Confident, not loud** | State capability plainly; never shout |
| **Reverent, not preachy** | Serves worship without performing piety |
| **Precise** | "Sample-accurate", "measured", "in sync" — precision *is* the promise |
| **Generous** | Explore is free and open; guests can listen without signing up |

### Brand Voice & Tone

**Voice (constant):** Clear, warm, technically credible. Speaks to a volunteer alto and a working audio engineer without patronising either.

**Tone (varies by context):**

| Context | Tone | Example |
|---|---|---|
| Hero | Confident, aspirational | "Walk into rehearsal already knowing your part." |
| Feature copy | Plain, concrete | "Solo your part. Slow it down. Loop the bridge." |
| Technical sections | Precise, proud | "Measured, not estimated — your true round-trip latency." |
| Errors | Honest, actionable | "Only 2 of 6 tones were detected. Turn the volume up and try again." |
| Empty states | Encouraging | "No songs yet — add your first and your team will see it instantly." |

**Never:** hype-speak ("revolutionary", "game-changing"), fake urgency, exclamation marks in body copy, or religious language that assumes denomination.

### Core Values

1. **The singer comes first.** Every decision is judged by whether a volunteer can use it unassisted.
2. **Precision is respect.** Out-of-sync audio wastes someone's evening. Getting it right is a moral position, not a technical one.
3. **Nothing is ever thrown away.** Takes are never destroyed; comping is non-destructive by default.
4. **Works when the WiFi doesn't.** Local-first is a promise, not an optimisation.
5. **Generosity compounds.** Free browsing, free tier, shared arrangements.

---

## 3. Elevator Pitches

### 10-second
> HarmonieMD is a rehearsal studio for church choirs. The music director uploads each harmony part, and every singer practises with their own part soloed — so they arrive at rehearsal already knowing it.

### 30-second
> Worship teams lose rehearsal to teaching notes. HarmonieMD fixes that. The Music Director records or uploads a song with every harmony part — soprano, alto, tenor — and publishes it to the team. Each singer opens it on their own device and gets a personal mixer: solo your part, drop the others, slow it down, loop the hard bar. The MD can see who's practised. And because it's a real multi-track studio underneath, they can record the harmonies themselves — in sync, on a laptop, without a studio. Free for teams up to five.

### 2-minute
> Here's the reality of running a worship team: Sunday is fixed, your team is volunteers, and midweek rehearsal is the only hour you all share. That hour should be about blend, dynamics and worship. Instead it gets spent teaching the altos their line — because there was no way for them to learn it at home.
>
> The workarounds are all broken. A voice note has no isolation. A YouTube link has no parts. A Drive folder has no structure and no accountability. And a real DAW is an expensive, intimidating tool that no volunteer is going to install.
>
> HarmonieMD is built for exactly this. The Music Director records or uploads a song with every harmony part on its own track — Soprano 1 and 2, Alto 1 and 2, Tenor 1 and 2, plus the main song. They publish it to a setlist. Every singer then opens that song and sees a simple four-fader mixer: solo your part, lower the rest, add reverb, slow the tempo, loop the bridge until it locks. One button tells the MD you've practised.
>
> Underneath that simplicity is a genuine studio. MD Mode is a full multi-track editor — record overdubs, split, trim, fade, normalise, snap to the grid, detect tempo. Recording harmonies is the hard part of any app like this, because every computer delays audio by a different unknown amount. Most apps guess. HarmonieMD measures: it plays test tones, listens for them coming back through your microphone, and calculates your machine's true round-trip latency — the same method professional DAWs use. Takes land on the beat. And every take is kept, so re-recording a phrase never destroys the one before it.
>
> Everything is local-first — audio downloads to the device once and works without a connection. And there's Explore: a public catalogue where teams publish arrangements for anyone to learn from, browsable without even making an account.
>
> Free for teams up to five singers. Twenty-nine dollars a month for fifteen. Forty-nine for thirty.

### Investor pitch
> Every church runs a worship team, and every one of them has the same operational failure: rehearsal time is consumed teaching parts that could have been learned at home. The existing behaviour is a mess of WhatsApp voice notes and Drive folders — high frequency, high friction, zero tooling.
>
> HarmonieMD is vertical software for that workflow: a multi-track rehearsal studio that natively understands choral structure. It's two products in one — a dead-simple practice mixer for volunteer singers, and a genuine recording studio for the director — which means the buyer gets professional capability while the users get something they can operate in ten seconds.
>
> The wedge is the Music Director; the distribution is the team. Every MD who subscribes onboards 5–30 singers behind a join code, and those singers experience the product before anyone asks them for money. Pricing scales with headcount — Free at 5, $29 at 15, $49 at 30 — so revenue expands as teams grow, with the cap enforced at the database level.
>
> The long-term moat is Explore: a public library of arrangements, browsable without an account. Every team that publishes makes the platform more valuable to the next, and it doubles as the top of the acquisition funnel. The technical moat is the recording engine — sample-accurate overdub sync with hardware-measured latency calibration is genuinely hard, and it's the difference between a product people use and one they abandon after the first out-of-time take.

### Website hero statement
> **Walk into rehearsal already knowing your part.**
> HarmonieMD gives every singer their own harmony track — soloed, slowed down, and loopable — so your rehearsal hour goes to worship instead of teaching notes.

### App Store description (long form)

**HarmonieMD — Rehearsal Studio for Worship Teams**

Every singer gets their own part.

HarmonieMD is a rehearsal and multi-track recording studio built for church choirs and worship teams. Your Music Director uploads a song with every harmony part — soprano, alto, tenor — and you practise with yours soloed.

**FOR SINGERS**
• Solo your part and lower the rest with a simple mixer
• Slow the song down without losing your place
• Loop the bar you keep missing
• Per-part waveforms so you can see your entry
• Add reverb to hear yourself in the room
• Works offline once downloaded
• One tap to tell your director you've practised

**FOR MUSIC DIRECTORS**
• Full multi-track editor — seven tracks per song
• Record harmony overdubs in perfect sync
• Automatic latency calibration measures your hardware
• Non-destructive takes — re-record without ever losing the take before
• Split, trim, fade, normalise, reverse, crossfade
• Snap to grid with automatic tempo detection
• Build setlists and publish to your team instantly
• See who has practised each song

**FOR EVERYONE**
• Explore — a public library of arrangements from teams everywhere
• Browse and listen without an account

**PRICING**
Free for teams up to 5. Pro $29/month for 15. Team $49/month for 30.

### Google Play description (short)
> Rehearsal studio for church choirs. Your director uploads every harmony part; you practise with yours soloed, slowed down, and looped. Multi-track recording, automatic sync calibration, and a public library of arrangements. Free for teams up to 5.

---

## 4. Feature Inventory

Priority key: **P0** = lead with this · **P1** = major section · **P2** = supporting · **P3** = mention only

---

### 4.1 Choir Mode — the personal practice mixer · **P0**

**Purpose.** Give a volunteer singer complete control over what they hear, with zero learning curve.

**User benefit.** Hear your own line, loud and alone, as many times as you need.

**Technical description.** Four-channel mixer (Song, Soprano, Alto, Tenor) mapped onto the seven underlying tracks. Each channel has volume, mute, solo, and a three-band EQ (high/mid/low, ±12dB). Fader movement updates the Web Audio gain graph live while committing to app state only on release — so dragging never stutters. A global vocal reverb bus sits at 15% by default.

**Why users care.** This is the entire reason a singer opens the app. Everything else is scaffolding.

**When used.** At home, on a laptop, in the days before rehearsal.

**Vs. alternatives.** A voice note or YouTube link offers no isolation at all. A DAW offers isolation but demands installation, a project file, and a learning curve.

**Screenshots.** `05-choir-mode.png`

**Animation.** Faders rise into position on load, staggered 60ms apart. Soloing a part dims the other three cards to 40% while its colour glow intensifies.

---

### 4.2 MD Mode — the multi-track editor · **P0**

**Purpose.** A genuine studio for producing the parts.

**User benefit.** Produce a full harmony arrangement without leaving the app or booking studio time.

**Technical description.** Seven lanes (Song, Soprano 1/2, Alto 1/2, Tenor 1/2) on a zoomable timeline with a shared sample-accurate transport. Eight tools: Select, Split, Trim, Fade, Erase, Mute, Lock, Listen. Clip operations include split, duplicate, trim by edge, fade in/out, gain, normalise, reverse and crossfade. Grid snapping to bar/beat/half-beat or fixed seconds, with Alt+drag to bypass the grid. Automatic BPM detection. Metronome. Per-clip lock. An inspector panel exposes exact numeric start, length, gain, fades and cloud status.

**Why users care.** It removes the dependency on an external producer.

**When used.** Producing a new song, fixing a take, tightening timing.

**Vs. alternatives.** Real DAWs are more powerful but know nothing about choirs; this one opens straight into an SATB layout with the right lanes already there.

**Screenshots.** `04-md-editor.png`

**Animation.** Playhead glides at 60fps with a soft white glow; clips lift 2px with a shadow on hover; the tool rail highlights with a spring.

---

### 4.3 Sample-accurate overdub recording · **P0**

**Purpose.** Record a harmony against the song and have it land exactly where it was sung.

**User benefit.** Your take is in time. No manual nudging.

**Technical description.** Capture runs through an **AudioWorklet** inside the same AudioContext clock as playback, so the first captured sample carries an exact context timestamp — sync becomes arithmetic rather than estimation. The transport is snapshotted at record-start, so stopping, seeking or switching views mid-take can never move the result. Speed, pitch-shift and loop are normalised before the anchor is taken. Gaps caused by device glitches are zero-filled rather than spliced out. Microphone input is opened with echo cancellation, noise suppression and auto-gain **disabled** — those are speech-call filters that mangle singing.

**Why users care.** Out-of-sync recording is the failure mode that kills trust in an app like this instantly.

**When used.** Every time the MD or Assistant MD records a part.

**Screenshots.** `04-md-editor.png` (armed Tenor lane, "Rec → Tenor 1")

**Animation.** Record button pulses; the armed lane's waveform scrolls live during capture; the new clip fades in when the take lands.

---

### 4.4 Automatic latency calibration · **P0** *(hero differentiator)*

**Purpose.** Measure this machine's true audio round-trip delay instead of guessing it.

**User benefit.** Recordings land on the beat on any hardware.

**Technical description.** The app emits a series of sharp 2kHz bursts, records them acoustically as they return through the speaker and microphone, and detects each onset using a short-time energy envelope with peak-relative backtracking. It takes the median across pulses, rejects outliers, subtracts acoustic flight time, and stores the result. Verified against synthetic signals at 20/45/87/150/300ms with **0ms error**, and it holds accuracy under loud room noise, with only half the tones detected, and in the presence of a spurious loud transient. If nothing is detected it reports an error rather than inventing a number. The measurement persists across restarts.

**Why users care.** Browsers report output latency unreliably and expose no input-latency API at all. Without measurement, takes land 25–135ms late — audibly behind the beat.

**Vs. alternatives.** The common approach — asking the user to clap along to a click — bakes human reaction error into the result. Humans tapping to a beat land systematically *early* by 20–80ms, so that method makes the problem worse.

**Marketing framing.** *"Most apps estimate your latency. We measure it."*

**Animation.** A pulse leaves a speaker icon, arcs through the air, returns to a microphone icon; a number counts up and locks in with a green check.

---

### 4.5 Non-destructive take comping · **P1**

**Purpose.** Re-record a phrase without destroying the previous attempt.

**User benefit.** Take 3 was worse than take 2? Switch back in one click.

**Technical description.** Every recording creates a numbered take. Overlapping earlier takes are deactivated, never deleted — retained in the project, drawn faded and labelled, and skipped by the playback scheduler and waveform builder. The inspector lists the full take stack for the selected region with one-click switching. Comping choices persist locally to IndexedDB immediately and sync to the team on Save.

**Why users care.** The best take is often not the last one.

**Screenshots.** `04-md-editor.png` (Tenor 1 shows "T2")

**Animation.** Switching takes cross-fades the waveform between versions over 200ms.

---

### 4.6 Explore — the public arrangement library · **P0** *(acquisition engine)*

**Purpose.** A shared catalogue of arrangements, open to everyone.

**User benefit.** Learn from arrangements other teams have already built.

**Technical description.** Responsive card grid with cover art, category badge, key, tempo, team, creator name and average star rating. Category filtering and full-text search. **Browsable and playable with no account.** Publishing requires a category and a cover image. Signed-in users can rate 1–5 stars.

**Why users care.** It's immediate value before any commitment — and for an MD, a shortcut past building every arrangement from scratch.

**Screenshots.** `01-explore-guest.png`, `09-explore-player.png`

**Animation.** Cards stagger in on scroll; cover art scales 1.04× on hover with the play button rising.

---

### 4.7 Guest mode — no account required · **P1**

**Purpose.** Remove every barrier between a visitor and the product.

**Technical description.** Signed-out visitors land directly on Explore and can open and play any public song with its full harmony mixer. Sign-up is required only to join or create a team, or to rate.

**Marketing framing.** *"Try it before you tell us who you are."*

---

### 4.8 Setlists · **P1**

**Purpose.** Organise songs by service.

**Technical description.** Draft/published states, service date, description, and MD notes. Songs are ordered, assignable to section leaders, and carry per-member practice counts. Members can RSVP their attendance. Publishing pushes to the whole team instantly.

**Screenshots.** `02-setlists.png`, `03-setlist-detail.png`

---

### 4.9 Song Library · **P1**

**Purpose.** The team's permanent catalogue, independent of any one service.

**Technical description.** Every song with key, tempo, waveform preview thumbnail (drawn from stored peak data — no audio download needed), setlist memberships, and public/private state. Create songs, upload per-track audio via file picker or drag-and-drop, and open any song directly into MD or Choir Mode.

**Screenshots.** `06-library.png`

---

### 4.10 Local-first audio · **P1**

**Purpose.** The app must not depend on the building's WiFi.

**Technical description.** Audio downloads once and is cached in IndexedDB keyed by file path; later plays are instant and offline. Recordings live entirely on-device — including across restarts — and go online only when the user presses **Save**. Opening a song never triggers an automatic cloud round-trip; an explicit **Check for updates** button pulls changes the MD has made.

**Marketing framing.** *"Your rehearsal doesn't depend on the church WiFi."*

---

### 4.11 Practice tracking · **P2**
Singers tap **Mark Practiced**; the MD sees per-song practice counts on the setlist. Turns preparation from an assumption into information.

### 4.12 Team management & roles · **P2**
Join-code onboarding, MD approval queue, and three roles — Music Director (full control), Assistant MD (vocal tracks only, cannot touch the main song track), Choir Member (practice only). Enforced in the database, not just the UI.

### 4.13 Plans & billing · **P2**
Free (5 members), Pro $29/mo (15), Team $49/mo (30). Stripe Checkout with webhook-driven activation. The member cap is enforced by a database trigger, so it holds regardless of client behaviour.
**Screenshots.** `07-team-plans.png`

### 4.14 Notices · **P3**
Team announcements with priority levels. **Screenshots.** `10-notices.png`

### 4.15 Profiles · **P3**
Photo, bio, voice part, and password change. **Screenshots.** `08-profile.png`

### 4.16 Audio device selection · **P2**
Explicit input and output device pickers for external interfaces and USB microphones, with the choice persisted.

### 4.17 Tempo & pitch tools · **P2**
Playback speed 0.5×–1.5×, song-track pitch shift ±6 semitones, automatic BPM detection, and a metronome locked to detected tempo.

---

## 5. User Journey

### First launch (guest)
Opens directly onto **Explore** — a grid of real arrangements. No wall, no form. They can play a song with its full harmony mixer before deciding anything. A single "Sign In / Sign Up" button sits top-right.

> **Design intent:** the first interaction is *listening*, not *typing*.

### Onboarding
Email + password → confirmation code → **Create a Team** or **Join a Team**. Creating generates a shareable join code. Joining puts the member in a pending queue until the MD approves. On success, MDs land on **Setlists**; choir members land on **Explore**.

### Daily workflow — Choir Member
Open app → Setlists → this Sunday's set → tap a song → **Choir Mode**. Solo their part, drop the song track to ~70%, slow to 0.85× for the hard section, loop the bridge, run it four times. **Mark Practiced**. Total time: 10 minutes.

### Daily workflow — Music Director
Open app → Setlists → new setlist for Sunday → add songs from Library → assign section leaders → **Publish**. Team sees it immediately.

### Advanced workflow — producing a song
Library → **＋ New Song** (title, key, BPM) → Edit → drag in the instrumental → open **MD Mode**. Calibrate sync once. ARM the Soprano 1 lane, hit Record, sing the part against the song. Take lands in time. Not happy with the bridge? Record it again — the previous take is kept. Trim, fade, normalise. **Save** to publish to the team.

### Power-user workflow
Detect BPM → snap to bar grid → record all six harmony lanes → comp the best take per phrase → crossfade the joins → pan Soprano 1/2 left and right for width → set reverb → publish to the team → mark it Public with a cover image so it appears on Explore for everyone.

### Exit experience
Closing with unsaved local recordings prompts a warning. Nothing is lost either way — takes are already persisted on-device and restore on next launch.

### Return experience
Session persists; no repeated logins. Cached songs open instantly with no download. **Check for updates** pulls anything the MD changed.

---

## 6. UI Analysis

### Global shell

**Top bar** (fixed): logo, breadcrumb trail, then right-aligned — MD/Choir mode toggle (only on a song page, only for MD/AMD), a bold accent-filled **Setlists** button, then Explore, Library, Team, Notices, role pill, avatar, name, Sign out.

**Content area**: max-width flow, 20px padding, 80px bottom padding when the mini player is visible.

**Mini player**: appears whenever audio plays and you're not on a full player page.

**Typography**: Inter, 13px base, -0.01em tracking, antialiased. Page titles ~19–22px/700. Section labels 11px/600 uppercase with 0.6px tracking. Monospace (JetBrains Mono) for all time and numeric values.

**Spacing**: 4px base unit. Cards 12–16px radius, 14–20px padding, 8–16px gaps.

---

### Screen: Explore
**Purpose** — public discovery and the guest entry point.
**Components** — page header, search field with inline icon, category filter chips, responsive card grid (`auto-fill, minmax(220px, 1fr)`, 16px gap).
**Card** — 1:1 cover, category badge top-left, star rating bottom-right, then title / key / BPM / team / creator.
**States** — loading (spinner), empty (musical-note icon + guidance), no-match, hover (border → accent).
**Dark mode** — native; the app is dark-only by design.
**Responsive** — grid reflows 5 → 3 → 2 → 1 columns.

### Screen: Explore Player
**Purpose** — play a public song with full harmony control.
**Components** — back link, cover thumbnail, title, category chip, key/BPM/team/creator, interactive star rating, transport (Play/Pause/Stop/Loop), timeline, four-fader mixer.
**States** — signed out shows "Sign in to rate this song."

### Screen: Setlists / Setlist Detail
**Components** — setlist cards with published/draft badges; detail shows numbered songs, assigned leaders as accent pills, attendance RSVP, MD notes, and an Add Song modal with New/From-Library tabs.
**Interactions** — publish toggle, per-song edit and remove (with a "stays in your Library" confirmation carrying a *Don't ask again* option).

### Screen: Song Library
**Components** — search, per-row play button, title, key, BPM, mini waveform, setlist membership pills, and MD-only actions (Public/Private, Edit, Delete).
**Interactions** — clicking a row offers "Open in MD Mode / Choir Mode"; the Edit modal contains both metadata and per-track audio upload with drag-and-drop.
**States** — "No audio uploaded yet" italic hint; destructive delete uses a red app-styled dialog that spells out the consequences.

### Screen: Choir Mode
**Components** — song header with prev/next and a song chip rail, transport, large monospace time readout, speed slider with detents, main waveform timeline, **per-part waveform strips** (Soprano/Alto/Tenor, click to seek), global reverb, and the four-card mixer.
**Fader card** — coloured label, vertical fader with glowing fill, percentage, M/S/EQ buttons, expandable three-band EQ, and an audio-present dot.

### Screen: MD Mode (Multi-track Editor)
Full-screen overlay (z-index 300).
**Row 1** — Back, Classic View, transport, Record (labelled with the armed lane), RTZ, Click, Save state, Check for updates, calibration warning (when uncalibrated), tool rail, zoom, Fit, amplitude zoom, Snap, grid mode.
**Row 2** — reverb, BPM + detect, info, I/O panel toggle, and a large monospace time display.
**Timeline** — sticky 168px track header column with per-lane M/S/ARM; lanes are canvas-rendered with rounded gradient clips, header strips, mirrored waveform envelopes, fade curves, lock badges, unsaved-dot markers, and faded superseded takes.
**Inspector** (toggleable, 218px) — take stack switcher, numeric start, end, length, gain, fades, mute, lock, cloud status.

### Screen: Team
Plan card with usage bar (e.g. "12 / 15"), upgrade modal with three pricing cards, pending-approval queue, and the member roster with roles.

### Screen: Profile
Avatar with upload, email, name, voice part, bio, save; separate password-change card.

---

## 7. Screenshot Plan

Captured assets live in `/screenshots`. Each entry below gives the marketing treatment.

> **Global direction.** The product is dark, so the page around it should breathe: near-black backgrounds (`#0a0e17`) with a soft indigo radial bloom behind each device. Never place a dark screenshot on a white card without a glow — it dies.

---

### SHOT 01 — `01-explore-guest.png` · Hero (secondary)
- **Purpose.** Prove immediate, no-signup value.
- **Visible.** Full Explore grid, 8 cards with colourful covers, category chips, ratings.
- **Framing.** Full window, browser-chrome-free, straight-on.
- **Device.** MacBook Pro 16" mockup, floating, slight -4° Y rotation.
- **Background.** `#0a0e17` with a 1200×600 indigo radial bloom top-centre.
- **Shadow.** `0 40px 120px rgba(0,0,0,.6)` plus a `rgba(109,124,255,.25)` accent bleed.
- **Callouts.** → "No account needed" (top-right, near Sign In) · → "Rated by real teams" (on a star badge).
- **Caption.** *"Start listening before you sign up."*

### SHOT 02 — `04-md-editor.png` · **PRIMARY HERO**
- **Purpose.** The single image that says "this is a real studio."
- **Visible.** Seven lanes with coloured waveforms, armed Tenor lane in red, "Rec → Tenor 1", take label "T2", full tool rail, timecode.
- **Framing.** Crop to the top ~70% (lanes end around y=660) so there's no dead space.
- **Device.** 16" laptop, straight-on, very slight perspective.
- **Callouts.** → "Seven tracks, built for SATB" · → "Take 2 — the first one is still here" · → "Measured latency, not guessed".
- **Caption.** *"A real multi-track studio that understands choirs."*

### SHOT 03 — `05-choir-mode.png` · **PRIMARY (singer-facing)**
- **Purpose.** Show how simple the singer's side is.
- **Visible.** Four faders at differing levels, per-part waveform strips, reverb, big timecode, speed slider.
- **Device.** Laptop or tablet — tablet reads warmer and more "kitchen table".
- **Callouts.** → "Solo your part" (Soprano fader) · → "See your entry" (part strips) · → "Slow it down" (speed slider).
- **Caption.** *"Your part. Your mix. As many times as you need."*

### SHOT 04 — `09-explore-player.png`
Public player with star rating. Callouts: "Play with full harmonies" · "Rate what you love". Caption: *"Every arrangement, playable by anyone."*

### SHOT 05 — `06-library.png`
Library with waveform thumbnails. Callout: "See at a glance what has audio". Caption: *"Your team's permanent catalogue."*

### SHOT 06 — `03-setlist-detail.png`
Setlist with assigned leaders and MD notes. Callout: "Assign leaders, add notes, publish". Caption: *"Sunday, organised."*

### SHOT 07 — `07-team-plans.png`
Plan card with usage. Caption: *"Grows with your team."* Use inside the pricing section.

### SHOT 08 — `02-setlists.png`
Overview of services. Use small, in a three-up feature strip.

### SHOT 09 — `08-profile.png` · **P3** — use only in a detail collage.

### SHOT 10 — `10-notices.png` · **P3** — use only in a detail collage.

---

### Additional shots to produce (not yet captured)

| Title | Content | Why |
|---|---|---|
| **Calibration in progress** | Sync panel mid-measurement with progress bar | Sells the differentiator |
| **Calibration success** | "Measured 92ms — excellent" green state | Proof + payoff |
| **Take stack open** | Inspector showing Take 1 / Take 2 with the active one checked | Sells comping |
| **Drag-and-drop upload** | File hovering over a lane with accent outline | Sells ease |
| **Mobile Explore** | Explore grid at 375px | Responsive proof |
| **Empty state** | Library with zero songs | Honest onboarding story |

---

## 8. Animation Plan

> **Principle.** This is an audio product. Motion should feel like a well-damped fader — quick to respond, settling without bounce. Default easing `cubic-bezier(.4, 0, .2, 1)`, durations 150–300ms. Everything must respect `prefers-reduced-motion`.

### Hero animation
A waveform draws itself left-to-right over 1.4s. As it completes, it **splits into four coloured layers** (green Song, purple Soprano, teal Alto, amber Tenor) that fan apart vertically — the core product metaphor in one gesture. Then three fade to 25% while one stays bright: *soloing*. Loop every 8s.
**Build:** SVG path with `stroke-dasharray` draw-on, then GSAP timeline for the split. Fallback: static layered SVG.

### Scroll-driven UI transitions
- Sections fade up 24px, 400ms, staggered 80ms (Framer Motion `whileInView`, `once: true`).
- Feature screenshots parallax at 0.85× scroll rate.
- Sticky section headers hand off between feature blocks.

### Feature animations
| Feature | Motion |
|---|---|
| Choir mixer | Faders animate to position, staggered 60ms; soloing dims siblings to 40% |
| Multi-track | Playhead sweeps; clips lift on hover |
| Calibration | Pulse leaves speaker → arcs → returns to mic → counter locks with green check |
| Comping | Waveform cross-fades between takes |
| Local-first | Cloud icon → device icon with a downward arrow, then a WiFi-off badge |

### Cursor & hover
Buttons: `translateY(-1px)` + glow. Cards: border → accent, cover scales 1.04×. Faders: thumb grows 1.15× with a glow ring. A synthetic cursor in demo loops should ease-in-out with a 120ms pause before each "click" — real hands hesitate.

### Loading
Spinning refresh glyph at 1s linear. Skeleton cards use a shimmer sweep, 1.6s. Never a generic spinner where a skeleton would do.

### Backgrounds
Slow-drifting radial indigo bloom (20s). Optional subtle waveform-line pattern at 3% opacity. **No particles** — it's an audio tool, not a crypto site.

### Technology mapping
| Need | Tool |
|---|---|
| Section reveals, layout | **Framer Motion** |
| Hero waveform timeline | **GSAP** + ScrollTrigger |
| Looping product demos | **Lottie** |
| UI micro-states | CSS transitions |
| 3D device float | **Three.js** (optional; only if it stays under budget) |
| Audio-reactive hero | **WebGL** shader (stretch — must degrade gracefully) |

**Video loops:** 8–12s silent MP4/WebM, `autoplay muted loop playsinline`, poster frame required.
**GIF:** avoid — use WebM with an MP4 fallback.

---

## 9. Product Photography Direction

**Lighting.** Single soft key from upper-left, cool fill from the screen itself. The screen should be the brightest thing in frame — it's the product.

**Composition.** Generous negative space. Device occupies 55–70% of frame width. Rule-of-thirds placement with copy in the opposing third.

**Perspective.** Straight-on for hero (authority, legibility). Slight 3–8° rotation for secondary shots (energy). Never extreme angles — screenshots must stay readable.

**Device mockups.** MacBook Pro 16" (primary), Dell XPS (Windows-first credibility — the product ships as a Windows app), iPad Pro (singer-at-home context), iPhone 15 Pro (Explore only).

**Depth & blur.** Foreground device sharp; any secondary device behind at 8px blur, 60% opacity. Subtle depth-of-field only — never so much it reads as fake.

**Backgrounds.** Deep near-black `#0a0e17` with an indigo radial bloom. Optional very subtle noise (2–3%) to prevent banding on large gradients.

**Glass effects.** Reserve glassmorphism for floating overlay cards: `rgba(21,29,48,.72)` + `backdrop-filter: blur(12px)` + a 1px `rgba(255,255,255,.06)` top border. Use sparingly.

**Material influences.** Apple's product-page discipline (one idea per screen, huge type, real screenshots). Ableton's respect for density. Linear's restraint with colour. **Avoid neumorphism entirely** — it reads dated and fails accessibility contrast.

**Lifestyle photography.** Real singers at kitchen tables and in church halls, headphones on, laptop open. Warm, candid, natural light. Diverse and genuinely representative — this product serves congregations globally, and the imagery should say so without tokenism.

---

## 10. Landing Page Content

### Hero

**Headline**
> # Walk into rehearsal already knowing your part.

**Alternatives (A/B):**
- *Every part. Every singer. In sync.*
- *The rehearsal studio built for choirs.*
- *Stop teaching notes at rehearsal.*

**Subheadline**
> HarmonieMD gives every singer their own harmony track — soloed, slowed down, and loopable — so your rehearsal hour goes to worship instead of teaching notes.

**CTAs**
- Primary: **Download for Windows** → *Free for teams up to 5*
- Secondary: **Explore arrangements** → *No account needed*

**Hero trust line**
> Free for teams up to 5 · Works offline · No credit card

---

### Section: The problem

> ### Sunday comes whether or not the altos learned their part.
>
> Your team is volunteers. Midweek rehearsal is the only hour you share. And it gets spent teaching notes — because there was no way to learn them at home.
>
> A voice note has no isolation. A YouTube link has no parts. A Drive folder has no structure. And nobody's installing a DAW.

---

### Section: Features

**1 · Every part, on its own track**
> Soprano 1 and 2. Alto 1 and 2. Tenor 1 and 2. Plus the song. HarmonieMD doesn't make you map choir parts onto a generic timeline — it's built around them.

**2 · A mixer any singer can use**
> Solo your part. Lower the rest. Slow it to 85%. Loop the bar you keep missing. Add a little reverb so it feels like the room. No manual required.

**3 · Record harmonies that land in time**
> Most apps estimate your computer's audio delay. HarmonieMD measures it — playing test tones and listening for them through your microphone, the same way professional studios calibrate. Your take lands on the beat.

**4 · Never lose a take**
> Re-record a phrase as many times as you like. Every take is kept. Switch back to take two with one click, whenever you want.

**5 · Works when the WiFi doesn't**
> Songs download to the device once. After that, rehearsal doesn't depend on the church network — or any network.

**6 · See who's ready**
> One tap marks a song practised. You'll know who's prepared before you walk into the room.

**7 · Explore**
> A public library of arrangements from teams everywhere. Browse it, play it, learn from it — without even making an account.

---

### Section: Benefits (outcome-led)

| Before | After |
|---|---|
| Rehearsal spent teaching notes | Rehearsal spent on blend and worship |
| "Can you send me the alto part again?" | One library, one source of truth |
| Hoping people practised | Knowing who practised |
| Booking studio time to record parts | Recording them on a laptop, in sync |
| Losing the good take | Every take kept forever |

---

### Section: How it works

1. **Build the setlist.** Add songs, assign leaders, publish to your team.
2. **Add the parts.** Upload each harmony, or record them in the built-in studio.
3. **Everyone practises.** Each singer solos their part, slows it down, loops it.
4. **Show up ready.** You can see who practised before rehearsal starts.

---

### Section: Comparison

| | Voice notes | Shared Drive | A real DAW | **HarmonieMD** |
|---|---|---|---|---|
| Isolate one part | ✗ | ✗ | ✓ | **✓** |
| Built around SATB | ✗ | ✗ | ✗ | **✓** |
| Usable by a volunteer | ✓ | ✓ | ✗ | **✓** |
| Slow down / loop | ✗ | ✗ | ✓ | **✓** |
| Record in sync | ✗ | ✗ | ✓ | **✓** |
| See who practised | ✗ | ✗ | ✗ | **✓** |
| Works offline | ✓ | ✗ | ✓ | **✓** |
| Shared arrangement library | ✗ | ✗ | ✗ | **✓** |

---

### Testimonials

> 🚨 **ALL PLACEHOLDER — DO NOT PUBLISH.** Replace with real, permissioned quotes or delete the section.

> *"[PLACEHOLDER] We used to spend the first forty minutes of rehearsal teaching parts. Now we spend it worshipping."*
> — **[Name], Music Director, [Church], [City]**

> *"[PLACEHOLDER] I can finally hear my own line. I stopped guessing."*
> — **[Name], Soprano**

> *"[PLACEHOLDER] I recorded all six harmony parts for a new song in an evening, at my kitchen table."*
> — **[Name], Worship Pastor**

---

### FAQs

**Do I need musical training to use it?**
No. If you can move a volume slider, you can use Choir Mode.

**Does my whole team need to pay?**
No. One subscription covers your whole team. Members join free with your code.

**Does it work offline?**
Yes. Songs download to the device once and play without a connection. You only need internet to get new songs or share recordings.

**What do I need to record?**
A laptop and any microphone — including the built-in one. Run the one-time sync calibration first and takes will land in time. For best results, use wired headphones; Bluetooth adds large and variable delay.

**Can I use my audio interface?**
Yes. Input and output devices are selectable in the app.

**What if I re-record and the first take was better?**
Every take is kept. Switch back whenever you like.

**Is my music private?**
Yes. Songs are private to your team by default. Only songs you explicitly publish appear on Explore.

**Can people see our arrangements?**
Only if you choose to publish them.

**What happens if I go over my member limit?**
You'll be prompted to upgrade. Existing members are never removed.

**Is there a free plan?**
Yes — up to 5 members, with full features.

**Which platforms?**
Windows desktop today. *(Update this answer as platforms ship — do not promise unshipped platforms.)*

---

### Pricing copy

> ### Pricing that grows with your team
> Every plan includes the full studio. You're only paying for seats.

| | **Free** | **Pro** | **Team** |
|---|---|---|---|
| Price | **$0** | **$29**/mo | **$49**/mo |
| Members | Up to 5 | Up to 15 | Up to 30 |
| Best for | Small teams getting started | Growing worship teams | Full choirs & large ministries |
| Multi-track studio | ✓ | ✓ | ✓ |
| Recording & comping | ✓ | ✓ | ✓ |
| Offline playback | ✓ | ✓ | ✓ |
| Explore publishing | ✓ | ✓ | ✓ |

**Pricing footnote:** Cancel any time. Existing members are never removed if you downgrade.

---

### Final CTA

> ## Your next rehearsal could sound different.
> Free for teams up to five. Nothing to lose but the first forty minutes of rehearsal.
>
> **[Download for Windows]** **[Explore arrangements]**

---

### Footer

**Product** — Features · Explore · Pricing · Download · Changelog
**Resources** — Getting started · Recording guide · Sync calibration · FAQ · Support
**Company** — About · Contact · Blog
**Legal** — Privacy · Terms · Cookies

> HarmonieMD — the rehearsal studio built for worship teams.
> © {{YEAR}} HarmonieMD. All rights reserved.

---

### SEO & Social

| Field | Value |
|---|---|
| **SEO title** | HarmonieMD — Rehearsal & Multi-Track Studio for Worship Teams |
| **SEO description** | Give every singer their own harmony part. Solo it, slow it down, loop it. Multi-track recording with automatic sync calibration, non-destructive takes, and offline playback. Free for teams up to 5. |
| **OG title** | Walk into rehearsal already knowing your part. |
| **OG description** | The rehearsal studio built for church choirs. Every harmony part on its own track — soloed, slowed, loopable. Free for teams up to 5. |
| **OG image** | `og-image.png` (1200×630) |
| **Twitter card** | `summary_large_image` |
| **Keywords** | choir rehearsal app, worship team software, harmony practice app, SATB practice tracks, multitrack recording for choirs, church music director software, vocal part trainer, choir practice tracks, worship setlist app |

---

## 11. Visual Style Guide

### Colour — taken directly from the product's CSS tokens

#### Surfaces
| Token | Hex | Use |
|---|---|---|
| `--bg` | `#0a0e17` | Page background |
| `--bg-grad` | `radial-gradient(1200px 600px at 50% -10%, #16203a 0%, #0a0e17 60%)` | Body bloom |
| `--surface` | `#111726` | Elevated base |
| `--panel` | `#151d30` | Cards |
| `--panel2` | `#1c2740` | Inputs, secondary panels |
| `--panel3` | `#233150` | Tertiary / scrollbars |

#### Borders
`--border #26324e` · `--border-soft #1d2740` · `--border-strong #33436a`

#### Text
`--text #eef1fb` · `--text-dim #c3ccea` · `--muted #7788ad` · `--muted2 #5a6a8f`

#### Brand accents
| Token | Hex |
|---|---|
| `--accent` | `#6d7cff` |
| `--accent-hi` | `#8b97ff` |
| `--accent-lo` | `#5563e8` |
| `--accent-glow` | `rgba(109,124,255,.35)` |
| `--accent2` | `#3ee0c8` |
| `--accent2-lo` | `#16b8a0` |

#### Part colours *(semantic — never reassign)*
| Part | Hex |
|---|---|
| Song | `#22c55e` |
| Soprano | `#a78bfa` |
| Alto | `#2dd4bf` |
| Tenor | `#fbbf24` |

#### Status
`--red #ff6b6b` · `--yellow #fbbf24` · `--green #3ee089`

---

### Typography
- **UI / body:** Inter — 400, 500, 600, 700, 800.
- **Numeric / time:** JetBrains Mono — timecodes, durations, measured values.
- **Base** 13px · tracking `-0.01em` · antialiased.
- **Marketing scale:** Hero 64–80px/800/-0.03em · H2 40–48px/700 · H3 24px/600 · Body 17–18px/400/1.6 · Caption 13px.

> **Rule:** every measured value (latency, BPM, timecode) renders in monospace. It's a small thing that makes the product feel instrument-grade.

### Iconography
Lucide-style stroke icons — 2px stroke, round caps and joins, 24×24 viewBox, `currentColor`. Filled variants only for Play, Star and Reverse. **No emoji in production UI.**

### Illustration
Geometric and audio-native: waveforms, faders, timelines, grids. Flat with subtle gradients. Never cartoon mascots, never generic corporate blobs.

### Spacing
4px base. Scale: 4 · 8 · 12 · 16 · 20 · 24 · 32 · 48 · 64 · 96.

### Radius
`--radius 10px` (buttons, inputs) · `--radius-lg 16px` (cards, modals) · 5px (timeline clips) · 20px (pills) · 50% (avatars).

### Shadows & glow
```css
--shadow-sm:   0 1px 2px rgba(0,0,0,.4);
--shadow-md:   0 4px 16px rgba(0,0,0,.35);
--shadow-lg:   0 12px 40px rgba(0,0,0,.5);
--shadow-glow: 0 0 0 1px rgba(109,124,255,.35), 0 4px 20px rgba(109,124,255,.25);
```
Track colours glow at `0 0 8px currentColor` on active faders.

### Components

**Buttons**
```css
.btn { padding:7px 14px; border-radius:9px; border:1px solid var(--border);
       background:linear-gradient(180deg,var(--panel2),var(--panel));
       font-size:12px; font-weight:500; transition:all .15s; }
.btn:hover { border-color:var(--accent); transform:translateY(-1px); }
.btn-primary { background:linear-gradient(180deg,var(--accent-hi),var(--accent-lo));
               border-color:var(--accent); color:#fff;
               box-shadow:0 3px 12px var(--accent-glow); }
```
Variants: primary (indigo), teal (`#0f8a7e`→`#0b6e64`), red/danger (outlined, dark red fill), ghost.

**Cards** — `--panel` background, 1px `--border`, 16px radius, `--shadow-sm`; hover raises border to `--accent`.

**Forms** — `--panel2` fill, 1px border, 8px radius, 9–12px padding; focus adds an accent ring. Labels 11px uppercase `--muted`.

**Tables** — no vertical rules, 1px `--border-soft` horizontal separators, uppercase 11px `--muted` headers, hover row `--panel2`.

**Charts / waveforms** — mirrored envelope with a brighter inner core; played region at full colour, unplayed at ~35%. Grid lines `rgba(38,50,78,.35)`, bar lines `rgba(63,80,120,.55)`.

**Modals** — overlay `rgba(4,7,14,.72)` + `blur(6px)`; panel is a `--panel`→`--surface` gradient with `--border-strong`, 16px radius, 26px padding, and a `modalPop` entrance.

### Dark / light mode
**The product is dark-only** — deliberate, matching every professional audio tool. The marketing site should be dark-first to match. If a light section is required for contrast, keep all product screenshots on dark panels with an accent glow.

---

## 12. Competitive Analysis

> **Method note.** This positions HarmonieMD against *categories of alternative* rather than asserting current feature claims about named competitors' products. Verify any specific competitor claim before publishing it — feature sets change, and publishing something inaccurate about a named company is both a legal and credibility risk.

### The real competition is current behaviour

| Alternative | Strengths | Weaknesses | Why HarmonieMD wins |
|---|---|---|---|
| **WhatsApp voice notes** | Free, zero friction, everyone has it | No isolation, no structure, lost in scroll, no accountability | Actual part isolation, permanent library, practice visibility |
| **YouTube / Spotify reference tracks** | Free, huge catalogue | Full mix only — you can't hear *your* line; no team layer | Every part on its own fader |
| **Google Drive / Dropbox folders** | Familiar, cheap | No player, no mixer, version chaos, no practice tracking | Purpose-built player + structure |
| **General practice-track apps** | Tempo and pitch tools | Built for solo instrumentalists, not choral sections or teams | SATB-native + team workflow |
| **Full DAWs** (Reaper, Logic, Audacity) | Maximum power, professional recording | Steep learning curve, per-seat cost, no team distribution, no choir semantics | Studio capability where needed, one-tap simplicity for singers |
| **Commercial multitrack/stem services** | High production quality | Per-song cost, only their catalogue, can't do *your* arrangement | Record your own arrangement, free to distribute to your team |

### Category positioning

Most tools force a choice between **power** and **accessibility**. HarmonieMD refuses it by splitting the product by role: MD Mode is as capable as a lightweight DAW; Choir Mode is as simple as a volume slider. Same file, same song, two surfaces.

### Differentiation summary

1. **SATB-native data model** — parts are first-class, not generic tracks.
2. **Role-split interface** — power for the director, simplicity for the singer.
3. **Measured latency calibration** — a genuinely hard engineering problem, solved properly.
4. **Non-destructive comping** — takes are never destroyed.
5. **Local-first** — works in a church basement with no signal.
6. **Explore** — a shared arrangement commons; no competitor in this niche has one.

### Marketing differentiation
Competitors sell *features*. HarmonieMD should sell **the outcome of a rehearsal that doesn't need to teach notes** — and prove technical credibility through the recording engine, which is where an audio-literate buyer decides whether to trust you.

---

## 13. Assets Needed

### Brand
- [ ] `logo-full.svg` — wordmark ("Harmonie" in `--text`, "MD" in `--accent`)
- [ ] `logo-mark.svg` — standalone glyph
- [ ] `logo-white.svg`, `logo-mono.svg`
- [ ] `app-icon.png` — 1024×1024
- [ ] `favicon.svg` + `favicon.ico` (16/32/48) + `apple-touch-icon.png` (180×180)

### Screenshots — ✅ captured, in `/screenshots`
`01-explore-guest` · `02-setlists` · `03-setlist-detail` · `04-md-editor` · `05-choir-mode` · `06-library` · `07-team-plans` · `08-profile` · `09-explore-player` · `10-notices`

**Still to capture:** calibration in progress, calibration success, take-stack inspector, drag-and-drop upload, mobile Explore, empty state.

### Device mockups
- [ ] MacBook Pro 16" (dark, straight-on + 3/4)
- [ ] Dell XPS 15 (Windows credibility)
- [ ] iPad Pro 12.9"
- [ ] iPhone 15 Pro

### Backgrounds & textures
- [ ] Indigo radial bloom (2400×1200 PNG)
- [ ] Subtle noise overlay (512×512 tileable, 2–3%)
- [ ] Waveform line pattern (SVG, 3% opacity)
- [ ] Grid pattern (SVG)

### Motion
- [ ] Hero waveform → split → solo (Lottie + MP4 fallback)
- [ ] Calibration explainer (Lottie, 6s)
- [ ] Choir Mode fader demo (WebM, 10s loop)
- [ ] MD Mode recording demo (WebM, 12s loop)
- [ ] 30s product trailer (MP4 1080p + WebM)
- [ ] 60s feature walkthrough
- [ ] Social teaser 9:16

### Illustration
- [ ] Four-layer waveform (the core metaphor)
- [ ] SATB part diagram
- [ ] Offline/local-first diagram
- [ ] Latency loopback diagram (speaker → air → mic)
- [ ] Take-stack diagram

### Social
- [ ] `og-image.png` 1200×630
- [ ] Twitter card 1200×675
- [ ] LinkedIn 1200×627
- [ ] Instagram square 1080×1080 + story 1080×1920

### Photography
- [ ] Singer at home with headphones and laptop
- [ ] Choir mid-rehearsal
- [ ] Music director at a laptop with an audio interface
- [ ] Hands on a laptop showing the mixer

---

## 14. Image Generation Prompts

> Written for Midjourney / Flux / Ideogram / Recraft / ChatGPT Images. Append `--ar 16:9 --style raw` (or equivalent) as needed. **Never generate fake UI** — always composite real screenshots into generated device/environment shots.

### 14.1 Hero background
```
Abstract dark navy audio-technology background, deep near-black #0a0e17 base with a soft
indigo #6d7cff radial glow emanating from top center, subtle horizontal waveform lines at
very low opacity, faint teal #3ee0c8 accent light from the lower right, clean minimal
composition with generous empty space in the center for product placement, premium software
marketing aesthetic, cinematic soft lighting, ultra high resolution, no text, no logos
--ar 16:9
```

### 14.2 Four-layer waveform illustration
```
Minimalist illustration of four parallel audio waveforms stacked vertically on a deep navy
background, top waveform emerald green, second soft purple, third teal, fourth warm amber,
each waveform a smooth mirrored envelope with a brighter core line, subtle glow around each,
clean vector style, generous spacing between layers, premium audio software aesthetic,
dark background #0a0e17, no text
--ar 16:9
```

### 14.3 Latency calibration diagram
```
Clean technical illustration on deep navy background showing a laptop speaker on the left
emitting a glowing indigo sound pulse that arcs through the air to a microphone on the right,
the arc drawn as a soft luminous curve with small measurement tick marks along it,
minimal line-art style with indigo #6d7cff and teal #3ee0c8 accents, premium technical
diagram aesthetic, dark background, no text labels
--ar 16:9
```

### 14.4 Singer at home (lifestyle)
```
Candid documentary photograph of a young woman wearing over-ear headphones singing while
looking at a laptop screen at a kitchen table, warm natural window light from the left,
soft shallow depth of field, laptop screen glowing softly cool blue, cozy home interior
slightly blurred in background, authentic and unposed, natural skin tones, editorial
lifestyle photography, shot on 50mm f1.8
--ar 3:2
```

### 14.5 Choir rehearsal (lifestyle)
```
Documentary photograph of a small diverse church choir of eight people mid-rehearsal in a
modern church hall, singers holding tablets and folders, warm afternoon light through tall
windows, genuine expressions of concentration and joy, natural candid moment, shallow depth
of field, editorial photojournalism style, warm color grading
--ar 3:2
```

### 14.6 Music director recording
```
Photograph of a man in his late thirties at a desk with an open laptop, a USB condenser
microphone on a boom arm, and closed-back headphones around his neck, home studio setting
with acoustic panels softly out of focus behind him, moody low-key lighting with cool screen
glow on his face, professional but homely, cinematic, shot on 35mm
--ar 16:9
```

### 14.7 Laptop mockup (composite base)
```
Photorealistic modern 16-inch laptop with a dark aluminum body, floating at a very slight
three-quarter angle, screen facing viewer and completely blank pure black ready for a
screenshot composite, deep navy background with an indigo radial glow behind the device,
soft studio key light from upper left, long soft shadow beneath, subtle reflection on the
surface below, premium product photography, ultra sharp, no branding on the device
--ar 16:9
```

### 14.8 Tablet mockup
```
Photorealistic tablet in landscape orientation held at a slight angle, screen blank pure
black ready for compositing, resting against a warm wooden surface, dark moody background
with soft indigo rim light, shallow depth of field, premium product photography, no branding
--ar 4:3
```

### 14.9 App icon
```
App icon design, rounded square, deep navy to indigo gradient background, centered symbol of
three stacked audio waveform bars in emerald green, soft purple, and warm amber, arranged to
suggest harmony and layering, minimal geometric vector style, subtle inner glow, premium
software icon aesthetic, flat with slight depth, no text
--ar 1:1
```

### 14.10 Open Graph image
```
Wide premium software marketing banner, deep near-black navy background with indigo radial
glow, large empty area on the left third for headline text, on the right a floating dark
laptop displaying an abstract multi-track audio waveform interface with green purple teal and
amber colored tracks, soft cinematic lighting, long shadows, high-end SaaS aesthetic
--ar 1200:630
```

### 14.11 Feature icons set
```
Set of nine minimal line icons on transparent background, 2px uniform stroke weight, rounded
caps and joins, indigo color, subjects: audio waveform, vertical mixer fader, microphone,
stacked layers, cloud with a download arrow, checkmark in a circle, globe, calendar with a
music note, group of people. Consistent geometric style, 24x24 grid, clean vector
--ar 1:1
```

### 14.12 Abstract section divider
```
Very subtle abstract horizontal band, deep navy, faint indigo waveform line running across
the center dissolving into particles at both ends, extremely minimal, mostly empty dark space,
premium software section divider, no text
--ar 21:9
```

### 14.13 Social square
```
Square social media graphic, deep navy background with indigo glow from the top, centered
composition featuring four stacked colored audio waveforms in green purple teal amber, large
empty space at the bottom third for text overlay, premium minimal design
--ar 1:1
```

### 14.14 3D render (optional hero)
```
Abstract 3D render of four translucent glass panels floating in layered parallax formation in
dark space, each panel faintly tinted a different color — emerald, purple, teal, amber —
edges catching indigo rim light, subtle depth of field, volumetric lighting, premium Apple
keynote aesthetic, deep navy background, octane render quality
--ar 16:9
```

---

## 15. Motion Storyboard

### A. Homepage intro (0–4s, loops)

| Time | Visual | Motion | Text |
|---|---|---|---|
| 0.0–1.4 | Single white waveform draws left→right | `stroke-dashoffset` ease-out | — |
| 1.4–2.2 | Splits into four coloured layers, fanning vertically | Stagger 80ms, spring | — |
| 2.2–3.0 | Three dim to 25%, one stays bright | Opacity 400ms | "Solo your part" fades in |
| 3.0–4.0 | Layers recombine, headline resolves | 600ms ease | Hero headline |

**Music:** none (hero should be silent; audio autoplay is hostile).

---

### B. 30-second product trailer

| Time | Shot | Camera | Text overlay | Audio |
|---|---|---|---|---|
| 0–3s | Black → choir rehearsal, singers looking uncertain | Slow push in | — | Room tone, a slightly ragged chord |
| 3–6s | Cut to phone showing a chaotic WhatsApp thread | Static, screen glow | "This is how most teams rehearse." | Notification blips |
| 6–10s | Whip to HarmonieMD Choir Mode; a fader rises | Fast whip, settle | "There's a better way." | Music enters — clean piano |
| 10–14s | Close on soloing a part; waveform highlights | Slow dolly right | "Every singer gets their part." | The soprano line, isolated |
| 14–19s | MD Mode: seven lanes, record armed, take lands | Pull back to reveal full timeline | "Record harmonies in sync." | Layered harmony builds |
| 19–23s | Calibration: pulse leaves speaker, returns to mic, "92ms ✓" | Macro, shallow DOF | "Measured, not guessed." | A single clean tone |
| 23–27s | Explore grid scrolling, covers flying past | Smooth vertical scroll | "Arrangements from teams everywhere." | Full harmony, all parts |
| 27–30s | Logo on black, CTA | Static | "HarmonieMD — Free for teams up to 5" | Resolve to a held chord |

---

### C. 60-second feature walkthrough

1. **0–8s** — Problem setup: rehearsal, teaching notes, clock ticking.
2. **8–18s** — Setlist build: add songs, assign leaders, publish. *"Sunday, organised."*
3. **18–32s** — Recording: arm a lane, calibrate, record a harmony, take lands in time. *"A studio on your laptop."*
4. **32–42s** — Comping: re-record, switch back to take 2. *"Never lose a take."*
5. **42–52s** — Singer at home: solo, slow down, loop, Mark Practiced. *"Everyone arrives ready."*
6. **52–60s** — Explore + CTA.

---

### D. Social teaser (9:16, 15s)

| Time | Content |
|---|---|
| 0–2s | Text on black: "POV: you're the alto" |
| 2–6s | Full mix playing, waveform dense and unreadable — *"can you find your part?"* |
| 6–10s | Solo hits — everything drops away except the alto line |
| 10–13s | Singer smiles, nods, loops the bar |
| 13–15s | Logo + "Free for teams up to 5" |

**Music:** trending-adjacent but licensed. **Captions burned in** — most social plays muted.

---

### E. Launch video (90s)
Founder-led, documentary tone. Open on a real church, a real MD describing the forty-minute problem. Intercut product. Close on the same choir sounding rehearsed. **No stock footage.** Authenticity beats polish for this audience.

---

## 16. Landing Page Structure

### Recommended section order

| # | Section | Why here |
|---|---|---|
| 1 | **Nav** (sticky, minimal) | Orientation without competing with the hero |
| 2 | **Hero** — headline, sub, dual CTA, product shot | Value in under 3 seconds |
| 3 | **Trust bar** — Free ≤5 · Offline · No card | Kills the three top objections immediately |
| 4 | **Problem** | Earn agreement before pitching |
| 5 | **Solution overview** — the four-layer metaphor | One image that explains the product |
| 6 | **Feature 1: Choir Mode** (screenshot right) | Lead with the *user*, not the buyer |
| 7 | **Feature 2: MD Mode** (screenshot left) | Then show the depth |
| 8 | **Feature 3: Sync calibration** | The credibility moment for technical buyers |
| 9 | **Feature 4: Comping** | Reinforces "safe to try" |
| 10 | **How it works** — 4 steps | Reduces perceived effort |
| 11 | **Explore** | Free value + acquisition hook |
| 12 | **Comparison table** | Handles "why not just use Drive?" |
| 13 | **Testimonials** | Social proof *(only when real)* |
| 14 | **Pricing** | Ask only after value is established |
| 15 | **FAQ** | Clears final objections |
| 16 | **Final CTA** | Convert |
| 17 | **Footer** | Navigation + legal |

### Conversion optimisation
- **Dual CTA** everywhere: high-intent (Download) and low-intent (Explore). The low-intent path is genuinely valuable — protect it.
- **Repeat the primary CTA** after sections 7, 11 and 15.
- Anchor pricing with **Free first** — the cap, not the capability, is what's limited.
- Make "Free for teams up to 5" the most repeated phrase on the page.
- Explore should be a **live embed or video**, not a static image, if effort allows.

### Trust building
Real screenshots (never mockup-only) · concrete technical specifics (the latency method) · honest platform status · transparent pricing with no "contact sales" · visible privacy stance ("private by default").

### Psychological triggers
| Trigger | Application |
|---|---|
| **Loss aversion** | "Never lose a take" · "the first forty minutes of rehearsal" |
| **Social proof** | Explore ratings and creator names (real data) |
| **Reciprocity** | Full guest access before any ask |
| **Authority** | "The same method professional studios use" |
| **Effort justification** | "Show up ready" — earned confidence |
| **Specificity** | "92ms", "0ms error", "seven tracks" — precision signals competence |

> ⚠️ **No fake scarcity, no countdown timers, no fabricated user counts.** This audience is a trust-based community; a single inflated claim is unrecoverable.

### Accessibility (non-negotiable)
- WCAG 2.2 AA contrast minimum. Verify `--muted #7788ad` on `--panel #151d30` — **it is borderline for small text; darken the background or lighten the text for body copy.**
- Full keyboard navigation with a visible focus ring (2px `--accent`, 2px offset).
- Respect `prefers-reduced-motion` — replace every animation with a static end state.
- Real alt text describing *what the screenshot shows*, not "screenshot".
- Captions and transcripts on all video.
- Semantic landmarks; one `<h1>`; logical heading order.
- Never encode meaning in colour alone — part colours must always carry a text label.

### Mobile-first
- Hero type scales 64px → 36px; CTAs stack full-width.
- Screenshots: crop to the meaningful region rather than shrinking the whole window — the MD editor is unreadable scaled down; show a cropped lane detail instead.
- Comparison table becomes stacked cards.
- Sticky bottom CTA bar below 768px.
- Lazy-load everything below the fold; hero image preloaded.
- Target LCP < 2.0s: hero as optimised AVIF/WebP, fonts preloaded with `font-display: swap`.

---

## 17. Developer Handoff

Full machine-readable spec: **[`json/product.json`](json/product.json)**

It contains `product_name`, `tagline`, `brand`, `colors`, `fonts`, `features`, `screenshots`, `animations`, `assets`, `copy`, `seo`, `faqs`, `testimonials_placeholders`, `pricing`, `ui_sections`, `cta_text`, `navigation`, `footer`, and `image_prompts` — structured for direct consumption by a site builder.

---

## 18. Checklists & Appendices

### Screenshot checklist

| # | File | Status | Priority | Use |
|---|---|---|---|---|
| 01 | `01-explore-guest.png` | ✅ | P0 | Explore section, secondary hero |
| 02 | `02-setlists.png` | ✅ | P2 | Feature strip |
| 03 | `03-setlist-detail.png` | ✅ | P1 | Setlist feature |
| 04 | `04-md-editor.png` | ✅ | **P0** | **Primary hero** |
| 05 | `05-choir-mode.png` | ✅ | **P0** | **Primary singer-facing** |
| 06 | `06-library.png` | ✅ | P1 | Library feature |
| 07 | `07-team-plans.png` | ✅ | P2 | Pricing section |
| 08 | `08-profile.png` | ✅ | P3 | Detail collage |
| 09 | `09-explore-player.png` | ✅ | P1 | Explore feature |
| 10 | `10-notices.png` | ✅ | P3 | Detail collage |
| 11 | Calibration in progress | ☐ | P0 | Differentiator section |
| 12 | Calibration success | ☐ | P0 | Differentiator payoff |
| 13 | Take stack inspector | ☐ | P1 | Comping section |
| 14 | Drag-and-drop upload | ☐ | P2 | Ease-of-use |
| 15 | Mobile Explore | ☐ | P2 | Responsive proof |
| 16 | Empty state | ☐ | P3 | Onboarding honesty |

**To regenerate:** see `tools/README.md`.

### Animation checklist

| Animation | Tool | Priority | Status |
|---|---|---|---|
| Hero waveform split | GSAP / Lottie | P0 | ☐ |
| Section scroll reveals | Framer Motion | P0 | ☐ |
| Choir fader demo loop | WebM | P0 | ☐ |
| Calibration explainer | Lottie | P0 | ☐ |
| MD recording demo loop | WebM | P1 | ☐ |
| Take-switch cross-fade | CSS/Framer | P1 | ☐ |
| Explore card hover | CSS | P1 | ☐ |
| Background bloom drift | CSS | P2 | ☐ |
| 30s trailer | Video | P1 | ☐ |
| Social teaser 9:16 | Video | P2 | ☐ |

### Copy checklist
- [ ] All `{{PLACEHOLDER}}` tokens replaced or removed
- [ ] **Every testimonial replaced with a real, permissioned quote — or the section deleted**
- [ ] No invented metrics anywhere on the page
- [ ] Platform availability accurate at publish time
- [ ] Pricing matches the live Stripe configuration
- [ ] Alt text written for every image
- [ ] Legal pages exist and are linked before launch

### Pre-launch technical checklist
- [ ] Contrast audited (especially `--muted` on `--panel`)
- [ ] Keyboard navigation verified end-to-end
- [ ] `prefers-reduced-motion` honoured
- [ ] Lighthouse ≥ 95 across the board
- [ ] LCP < 2.0s, CLS < 0.1
- [ ] OG and Twitter cards verified in real validators
- [ ] Favicon set complete
- [ ] 404 and offline pages styled
- [ ] Analytics with a cookie-consent path

---

*Package generated from a full source-code analysis of HarmonieMD. Screenshots are real UI captures using seeded demo content.*
