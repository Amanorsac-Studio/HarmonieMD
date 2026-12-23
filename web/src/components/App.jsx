import { bootReady } from '../lib/boot'
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/useStore'
import { stopAllAudio, refreshSongFromCloud } from '../audio/engine'
import { supabase } from '../lib/supabase'
import { IconMusic, IconUsers, IconMegaphone, IconSliders, IconMic, IconGlobe, IconListMusic } from './Icons'
import AuthScreen from './AuthScreen'
import TeamOnboarding from './TeamOnboarding'
import SafeDialog from './SafeDialog'
import PendingApproval from './PendingApproval'
import CountBadge from './CountBadge'
import Setlists from './Setlists'
import SetlistDetail from './SetlistDetail'
import MDMode from './MDMode'
import ChoirView from './ChoirView'
import TeamPage from './TeamPage'
import MiniPlayer from './MiniPlayer'
import SongLibrary from './SongLibrary'
import Announcements from './Announcements'
import Explorer from './Explorer'
import ExplorePlayer from './ExplorePlayer'
import ProfilePage from './ProfilePage'
import Landing from './Landing'
import { pendingJoinCode, clearPendingJoinCode } from '../lib/joinLink'
import { pendingSetlist, clearPendingSetlist, previewSetlist, whenText } from '../lib/shareLink'
import '../styles/global.css'
import '../styles/native.css'
import '../styles/glass.css'
import { isApp, initNative, setBackHandler } from '../lib/native'
import AppFrame from './AppFrame'
import AppMe from './AppMe'
import AppExplore from './AppExplore'
import { NavBar, AppWelcome } from './NativeShell'

// Signed out, inside the app: a welcome screen instead of the website's homepage.
function AppGuest({ wantsAuth, setWantsAuth, browsing, setBrowsing, authMode, setAuthMode, shared }) {
  const { page, explorerSongs, explorerSongId, setPage } = useStore()
  if (!wantsAuth && !browsing) {
    return (
      <div className="app-shell app-native app-guest">
        <AppWelcome
          onSignUp={() => { setAuthMode('signup'); setWantsAuth(true) }}
          onSignIn={() => { setAuthMode('signin'); setWantsAuth(true) }}
          onExplore={() => { setPage('explore'); setBrowsing(true) }} />
      </div>
    )
  }
  if (wantsAuth) {
    const mode = pendingJoinCode() ? 'signup' : (authMode || 'signin')
    return (
      <div className="app-shell app-native app-guest">
        <div className="app-main">
          <NavBar title={mode === 'signup' ? 'Create account' : 'Sign in'} alwaysTitle back={() => setWantsAuth(false)} backLabel="Welcome" />
          <main className="content app-content">
            {pendingJoinCode() && (
              <div className="join-banner" role="status">
                You're joining a team with the code <strong>{pendingJoinCode()}</strong>. Create an account, or sign in, to continue.
              </div>
            )}
            {!pendingJoinCode() && pendingSetlist() && (
              <div className="join-banner" role="status">
                {shared ? <>Sign in to open <strong>{shared.title}</strong>{shared.team ? ` from ${shared.team}` : ''}.</> : <>Sign in to open the set list you were sent.</>}
              </div>
            )}
            <AuthScreen initialMode={mode} />
          </main>
        </div>
      </div>
    )
  }
  const song = page === 'explore-song' ? explorerSongs.find(s => s.id === explorerSongId) : null
  return (
    <div className="app-shell app-native app-guest">
      <div className="app-main">
        <NavBar title={song ? song.title : 'Explore'} alwaysTitle={!!song}
          back={song ? () => setPage('explore') : () => setBrowsing(false)} backLabel={song ? 'Explore' : 'Welcome'}
          right={<button type="button" className="nb-text" onClick={() => { setAuthMode('signin'); setWantsAuth(true) }}>Sign in</button>} />
        <main className="content app-content">
          {page === 'explore-song' ? <ExplorePlayer /> : <AppExplore />}
        </main>
      </div>
    </div>
  )
}

// Signed-out visitors can browse Explore and listen to public songs with no
// account. An account is only required to join/create a team or to rate.
function GuestShell() {
  const { page, explorerSongs, explorerSongId, openExplorerSong } = useStore()
  const [wantsAuth, setWantsAuth] = useState(() => !!pendingJoinCode() || !!pendingSetlist())   // invite and set list links go straight to sign-in
  const [shared, setShared] = useState(null)   // title and date of a shared set list
  useEffect(() => {
    const id = pendingSetlist()
    if (id) previewSetlist(id).then(p => p && setShared({ ...p, serviceDate: p.service_date, serviceTimes: p.service_times, date: p.date_text }))
  }, [])
  // Visitors land on the homepage; "Explore songs" opens the guest listening pages.
  const [browsing, setBrowsing] = useState(() => window.location.hash === '#explore')

  const [authMode, setAuthMode] = useState(null)
  useEffect(() => {
    if (!isApp) return
    setBackHandler(() => {
      if (useStore.getState().page === 'explore-song') { useStore.getState().setPage('explore'); return true }
      if (wantsAuth || browsing) { setWantsAuth(false); setBrowsing(false); return true }
      return false
    })
    return () => setBackHandler(null)
  }, [wantsAuth, browsing])

  // Simulator screenshots only (CI builds with VITE_SHOT_CYCLE=1; normal builds
  // drop this): step through the signed-out screens on a timer.
  useEffect(() => {
    if (!import.meta.env.VITE_SHOT_CYCLE) return
    const t = [
      setTimeout(() => { setAuthMode('signin'); setWantsAuth(true) }, 12000),
      setTimeout(() => { setWantsAuth(false); useStore.getState().setPage('explore'); setBrowsing(true) }, 22000),
      setTimeout(() => { const st = useStore.getState(), s = st.explorerSongs[0]; if (s) st.openExplorerSong(s.id) }, 34000),
    ]
    return () => t.forEach(clearTimeout)
  }, [])

  if (isApp) return <AppGuest {...{ wantsAuth, setWantsAuth, browsing, setBrowsing, authMode, setAuthMode, shared }} />

  if (!wantsAuth && !browsing) {
    return <Landing onLogin={() => setWantsAuth(true)} onExplore={() => setBrowsing(true)}
      onOpenSong={id => { openExplorerSong(id); setBrowsing(true) }} />
  }

  if (wantsAuth) {
    return (
      <div>
        <div className="topbar">
          <div className="logo" style={{ cursor: 'pointer' }} onClick={() => { setWantsAuth(false); setBrowsing(false) }}>Harmonie<span>MD</span></div>
          <div className="vline" />
          <div className="breadcrumb"><span className="bc-cur">Sign in / Sign up</span></div>
          <div className="topbar-right">
            <button className="btn" onClick={() => setWantsAuth(false)}>← Back</button>
          </div>
        </div>
        <div className="content">
          {pendingJoinCode() && (
            <div className="join-banner" role="status">
              You're joining a team with the code <strong>{pendingJoinCode()}</strong>. Create an account, or sign in, to continue.
            </div>
          )}
          {!pendingJoinCode() && pendingSetlist() && (
            <div className="join-banner" role="status">
              {shared
                ? <>Sign in to open <strong>{shared.title}</strong>{whenText(shared) ? ` (${whenText(shared)})` : ''}{shared.team ? ` from ${shared.team}` : ''}. New here? Create an account and join with your team's code.</>
                : <>Sign in to open the set list you were sent. New here? Create an account and join with your team's code.</>}
            </div>
          )}
          <AuthScreen initialMode={pendingJoinCode() ? 'signup' : 'signin'} />
        </div>
      </div>
    )
  }

  const song = page === 'explore-song' ? explorerSongs.find(s => s.id === explorerSongId) : null

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="logo" style={{ cursor: 'pointer' }} onClick={() => setBrowsing(false)} title="Back to the homepage">Harmonie<span>MD</span></div>
        <div className="vline" />
        <div className="breadcrumb">
          <span className="bc-cur">{song ? song.title : 'Explore'}</span>
        </div>
        <div className="topbar-right">
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>Browsing as a guest</span>
          <button className="btn btn-primary" onClick={() => setWantsAuth(true)}>Sign In / Sign Up</button>
        </div>
      </div>
      <div className="content">
        {page === 'explore-song' ? <ExplorePlayer /> : <Explorer />}
      </div>
    </div>
  )
}

export default function App() {
  const {
    authUser, teamMember, authLoading,
    page, mode, db, currentSetlistId, currentSongId,
    isPlaying, setPage, setMode, signOut, initAuth,
    explorerSongs, explorerSongId, accountDeleted, dismissDeleted,
  } = useStore()

  useEffect(() => { initAuth(); initNative() }, [])
  // Lift the boot splash once the first real screen can draw: signed out, waiting
  // on a team, or signed in with the team's set lists loaded.
  const bootDbLoading = useStore(st => st.dbLoading)
  useEffect(() => {
    if (authLoading) return
    if (!authUser || !teamMember || teamMember.status !== 'approved' || !bootDbLoading) bootReady()
  }, [authLoading, authUser, teamMember, bootDbLoading])
  // Already on a team: an old invite code has done its job.
  useEffect(() => { if (teamMember) clearPendingJoinCode() }, [teamMember])

  const [payNote, setPayNote] = useState(null)   // payment and shared-link notes above the page
  // A shared set list link: open it once the team's set lists have loaded.
  const dbLoading = useStore(st => st.dbLoading)
  const [linkTick, setLinkTick] = useState(0)
  useEffect(() => {
    const bump = () => setLinkTick(t => t + 1)
    window.addEventListener('hmd-open-setlist', bump)
    return () => window.removeEventListener('hmd-open-setlist', bump)
  }, [])
  useEffect(() => {
    const id = pendingSetlist()
    if (!id || teamMember?.status !== 'approved' || dbLoading) return
    clearPendingSetlist()
    const found = db.setlists.some(s => s.id === id)
    // After this render: navigating from inside the effect body would re-render mid-effect.
    Promise.resolve().then(() => {
      if (found) setPage('detail', id)
      else setPayNote({ kind: 'err', text: "That set list isn't available to you yet. It may still be a draft, or it belongs to another team." })
    })
  }, [teamMember?.status, dbLoading, db.setlists, linkTick, setPage])

  // Back from mobile-money checkout (Paystack adds ?reference=...): check the
  // payment and switch the plan on. Tries a few times, since Paystack can take
  // a moment to mark a mobile-money payment as paid.
  useEffect(() => {
    if (teamMember?.status !== 'approved') return
    const q = new URLSearchParams(window.location.search)
    let ref = q.get('paid') === 'paystack' ? (q.get('reference') || q.get('trxref')) : null
    if (ref) window.history.replaceState(null, '', window.location.pathname)
    let stored = null
    try { stored = localStorage.getItem('hmd_pending_paystack') } catch { /* private mode */ }
    let stop = false
    // Paid in another window (the Android or desktop app opens the browser):
    // check quietly each time the app comes back into view.
    if (!ref && stored) {
      const check = async () => {
        if (document.visibilityState !== 'visible') return
        const r = await useStore.getState().confirmPaystack(stored)
        if (r.ok && !stop) setPayNote({ kind: 'ok', text: 'Payment received. Your plan is on. Thank you!' })
      }
      check()
      document.addEventListener('visibilitychange', check)
      return () => { stop = true; document.removeEventListener('visibilitychange', check) }
    }
    if (!ref) return
    ;(async () => {
      setPayNote({ kind: 'info', text: 'Checking your payment…' })
      for (let i = 0; i < 6 && !stop; i++) {
        const r = await useStore.getState().confirmPaystack(ref)
        if (r.ok) { setPayNote({ kind: 'ok', text: 'Payment received. Your plan is on. Thank you!' }); useStore.getState().setPage('team'); return }
        if (r.error && !r.pending && i >= 2) { setPayNote({ kind: 'err', text: `${r.error} Your reference is ${ref}. Send it to us on WhatsApp and we will sort it out.` }); return }
        await new Promise(res => setTimeout(res, 5000))
      }
      if (!stop) setPayNote({ kind: 'err', text: `Your payment is still processing. Reference ${ref}. It will show on the Team page once it clears; if not, send the reference to us on WhatsApp.` })
    })()
    return () => { stop = true }
  }, [teamMember?.status])

  // Warn before closing with unsaved local recordings (they're safe in the
  // on-device store either way, but the team can't hear them until saved).
  useEffect(() => {
    function onBeforeUnload(e) {
      const unsaved = useStore.getState().unsavedBySong
      if (Object.values(unsaved).some(Boolean)) { e.preventDefault(); e.returnValue = '' }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  // ── TEAM SYNC ──
  // Keeps every member's view current with what the MD (or anyone) changes:
  // 1. Supabase realtime events (instant, when enabled on the project)
  // 2. Polling fallback every 45s while the window is visible
  // 3. Refresh on window focus
  // Data refreshes are debounced; audio changes re-diff the current song's
  // clips and download only what's new (local cache keeps it cheap).
  const syncTimer = useRef(null)
  const approved = teamMember?.status === 'approved'
  useEffect(() => {
    if (!approved) return
    const st = useStore.getState
    let lastRun = 0

    function runSync(includeAudio) {
      const now = Date.now()
      if (now - lastRun < 4000) return // debounce bursts
      lastRun = now
      st().loadDB()
      if (includeAudio) {
        const songId = st().currentSongId
        if (songId) refreshSongFromCloud(songId).catch(() => {})
      }
    }

    const channel = supabase.channel('team-sync')
    for (const table of ['setlists', 'setlist_songs', 'song_library', 'announcements', 'team_members', 'song_assignments', 'setlist_attendance']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => runSync(false))
    }
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'audio_clips' }, () => runSync(true))
    channel.subscribe()

    syncTimer.current = setInterval(() => {
      if (document.visibilityState === 'visible') runSync(true)
    }, 45000)
    const onFocus = () => runSync(true)
    window.addEventListener('focus', onFocus)

    return () => {
      supabase.removeChannel(channel)
      clearInterval(syncTimer.current)
      window.removeEventListener('focus', onFocus)
    }
  }, [approved])

  if (authLoading) {
    // The boot splash (index.html) is still covering the screen; keep the page quiet under it.
    return <div className="login-screen" aria-busy="true" />
  }

  if (!authUser) return <>
    <GuestShell />
    {accountDeleted && (
      <SafeDialog label="Account deleted" onClose={dismissDeleted}>
        <h3>Your account is deleted</h3>
        <p className="safe-p" role="status">Thank you for using HarmonieMD. You’re welcome back any time with a new account.</p>
        <div className="modal-btns"><button type="button" className="btn btn-primary" onClick={dismissDeleted} autoFocus>Done</button></div>
      </SafeDialog>
    )}
  </>
  if (!teamMember) return <TeamOnboarding />
  if (teamMember.status === 'pending') return <PendingApproval />

  const isMD = teamMember.role === 'md'
  const waiting = db.members.filter(m => m.status === 'pending').length   // people asking to join
  const isAMD = teamMember.role === 'amd'
  const showMDTab = isMD || isAMD

  const sl = db.setlists.find(s => s.id === currentSetlistId)
  const song = sl?.songs.find(s => s.id === currentSongId)

  // Only stop audio when navigating to a completely different setlist
  // Going back to the same setlist's detail page should keep audio playing
  function handleSetPage(newPage, newSetlistId = null, newSongId = null) {
    const goingToDifferentSetlist = newSetlistId && newSetlistId !== currentSetlistId
    const goingToSetlistsHome = newPage === 'setlists'
    if ((goingToDifferentSetlist || goingToSetlistsHome) && isPlaying) {
      stopAllAudio()
    }
    setPage(newPage, newSetlistId, newSongId)
  }

  let breadcrumb = null
  if (page === 'setlists') {
    breadcrumb = <span className="bc-cur">Setlists</span>
  } else if (page === 'detail') {
    breadcrumb = <>
      <span className="bc-link" onClick={() => handleSetPage('setlists')}>Setlists</span>
      <span className="bc-sep">›</span>
      <span className="bc-cur">{sl?.title}</span>
    </>
  } else if (page === 'explore') {
    breadcrumb = <><span className="bc-link" onClick={() => handleSetPage('setlists')}>Home</span><span className="bc-sep">›</span><span className="bc-cur">Explore</span></>
  } else if (page === 'explore-song') {
    breadcrumb = <>
      <span className="bc-link" onClick={() => handleSetPage('setlists')}>Home</span>
      <span className="bc-sep">›</span>
      <span className="bc-link" onClick={() => handleSetPage('explore')}>Explore</span>
      <span className="bc-sep">›</span>
      <span className="bc-cur">{explorerSongs.find(s => s.id === explorerSongId)?.title || 'Song'}</span>
    </>
  } else if (page === 'announcements') {
    breadcrumb = <><span className="bc-link" onClick={() => handleSetPage('setlists')}>Home</span><span className="bc-sep">›</span><span className="bc-cur">Announcements</span></>
  } else if (page === 'library') {
    breadcrumb = <><span className="bc-link" onClick={() => handleSetPage('setlists')}>Setlists</span><span className="bc-sep">›</span><span className="bc-cur">Song Library</span></>
  } else if (page === 'team') {
    breadcrumb = <>
      <span className="bc-link" onClick={() => handleSetPage('setlists')}>Setlists</span>
      <span className="bc-sep">›</span>
      <span className="bc-cur">Team</span>
    </>
  } else if (page === 'profile') {
    breadcrumb = <>
      <span className="bc-link" onClick={() => handleSetPage('setlists')}>Home</span>
      <span className="bc-sep">›</span>
      <span className="bc-cur">Profile</span>
    </>
  } else if (page === 'song') {
    breadcrumb = <>
      <span className="bc-link" onClick={() => handleSetPage('setlists')}>Setlists</span>
      <span className="bc-sep">›</span>
      <span className="bc-link" onClick={() => setPage('detail', currentSetlistId)}>{sl?.title}</span>
      <span className="bc-sep">›</span>
      <span className="bc-cur">{song?.title}</span>
    </>
  }

  // Show mini player whenever audio is playing AND we're NOT on a page with
  // its own full player (setlist song, or an Explore song)
  const showMiniPlayer = isPlaying && page !== 'song' && page !== 'explore-song'

  let content = null
  if (page === 'setlists') content = <Setlists />
  else if (page === 'detail') content = <SetlistDetail />
  else if (page === 'team') content = <TeamPage />
  else if (page === 'library') content = <SongLibrary />
  else if (page === 'explore') content = isApp ? <AppExplore /> : <Explorer />
  else if (page === 'explore-song') content = <ExplorePlayer />
  else if (page === 'announcements') content = <Announcements />
  else if (page === 'profile') content = isApp ? <AppMe /> : <ProfilePage />
  else if (page === 'song') {
    content = (!showMDTab || mode === 'choir') ? <ChoirView /> : <MDMode />
  }

  if (isApp) {
    return <AppFrame content={content} showMiniPlayer={showMiniPlayer} payNote={payNote} onDismissPayNote={() => setPayNote(null)}
      handleSetPage={handleSetPage} isMD={isMD} showMDTab={showMDTab} />
  }

  return (
    <div className="app-shell">
      <div className="topbar">
        <div className="logo" style={{ cursor: 'pointer' }} onClick={() => handleSetPage('setlists')}>
          Harmonie<span>MD</span>
        </div>
        <div className="vline" />
        <div className="breadcrumb">{breadcrumb}</div>
        <div className="topbar-right">
          {page === 'song' && showMDTab && (
            <div className="tabs">
              <button className={`tab${mode === 'md' ? ' on' : ''}`} onClick={() => setMode('md')} style={{ display: 'flex', alignItems: 'center', gap: 5 }}><IconSliders size={12} /> MD Mode</button>
              <button className={`tab${mode === 'choir' ? ' on' : ''}`} onClick={() => setMode('choir')} style={{ display: 'flex', alignItems: 'center', gap: 5 }}><IconMic size={12} /> Choir Mode</button>
            </div>
          )}
          <div className="topnav">
          <button className="btn btn-primary" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700 }} onClick={() => handleSetPage('setlists')}><IconListMusic size={12} /> Setlists</button>
          <button className="btn" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }} onClick={() => handleSetPage('explore')}><IconGlobe size={12} /> Explore</button>{isMD && <><button className="btn" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }} onClick={() => handleSetPage('library')}><IconMusic size={12} /> Library</button><button className="btn" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }} onClick={() => handleSetPage('team')}><IconUsers size={12} /> Team<CountBadge count={waiting} label="waiting to join" /></button></>}<button className="btn" style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 5 }} onClick={() => handleSetPage('announcements')}><IconMegaphone size={12} /> Notices</button>
          </div>
          <span className={`role-pill ${teamMember.role}`}>
            {isMD ? 'Music Director' : isAMD ? 'Asst. MD' : 'Choir Member'}
          </span>
          <div className="user-av" onClick={() => handleSetPage('profile')} title="Edit profile" style={{ cursor: 'pointer', overflow: 'hidden' }}>
            {teamMember.avatarUrl ? <img src={teamMember.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : teamMember.initials}
          </div>
          <span className="user-nm" onClick={() => handleSetPage('profile')} title="Edit profile" style={{ cursor: 'pointer' }}>{teamMember.name}</span>
          <button className="signout-btn" onClick={() => { stopAllAudio(); signOut() }}>Sign out</button>
        </div>
      </div>

      <div className="content" style={{ paddingBottom: showMiniPlayer ? 80 : 20 }}>
        {payNote && (
          <div className={`pay-note pay-note-${payNote.kind}`} role="status">
            <span>{payNote.text}</span>
            {payNote.kind !== 'info' && <button className="ibtn" aria-label="Dismiss" onClick={() => setPayNote(null)}>×</button>}
          </div>
        )}
        {content}
      </div>

      {showMiniPlayer && <MiniPlayer />}

      {/* Phones: the main places as a bar along the bottom (the top bar keeps logo and profile) */}
      <nav className="mnav" aria-label="Main">
        {[
          ['setlists', 'Services', IconListMusic],
          ['explore', 'Explore', IconGlobe],
          ['announcements', 'Notices', IconMegaphone],
          ...(isMD ? [['team', 'Team', IconUsers, waiting]] : []),
          ['profile', 'Me', IconMic],
        ].map(([key, label, Ic, badge]) => (
          <button key={key} type="button" className={page === key || (key === 'setlists' && page === 'detail') ? 'on' : ''}
            aria-current={page === key ? 'page' : undefined} onClick={() => handleSetPage(key)}>
            <Ic size={18} /><span>{label}</span><CountBadge count={badge} label="waiting to join" />
          </button>
        ))}
      </nav>
    </div>
  )
}
