import { useEffect } from 'react'
import { useStore } from '../store/useStore'
import { stopAllAudio } from '../audio/engine'
import AuthScreen from './AuthScreen'
import TeamOnboarding from './TeamOnboarding'
import PendingApproval from './PendingApproval'
import Setlists from './Setlists'
import SetlistDetail from './SetlistDetail'
import MDMode from './MDMode'
import ChoirView from './ChoirView'
import TeamPage from './TeamPage'
import MiniPlayer from './MiniPlayer'
import SongLibrary from './SongLibrary'
import Announcements from './Announcements'
import '../styles/global.css'

export default function App() {
  const {
    authUser, teamMember, authLoading,
    page, mode, db, currentSetlistId, currentSongId,
    isPlaying, setPage, setMode, signOut, initAuth,
  } = useStore()

  useEffect(() => { initAuth() }, [])

  if (authLoading) {
    return <div className="login-screen"><div style={{ color: 'var(--muted)', fontSize: 13 }}>Loading…</div></div>
  }

  if (!authUser) return <AuthScreen />
  if (!teamMember) return <TeamOnboarding />
  if (teamMember.status === 'pending') return <PendingApproval />

  const isMD = teamMember.role === 'md'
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
  } else if (page === 'song') {
    breadcrumb = <>
      <span className="bc-link" onClick={() => handleSetPage('setlists')}>Setlists</span>
      <span className="bc-sep">›</span>
      <span className="bc-link" onClick={() => setPage('detail', currentSetlistId)}>{sl?.title}</span>
      <span className="bc-sep">›</span>
      <span className="bc-cur">{song?.title}</span>
    </>
  }

  // Show mini player whenever audio is playing AND we're NOT on the song page
  const showMiniPlayer = isPlaying && page !== 'song'

  let content = null
  if (page === 'setlists') content = <Setlists />
  else if (page === 'detail') content = <SetlistDetail />
  else if (page === 'team') content = <TeamPage />
  else if (page === 'library') content = <SongLibrary />
  else if (page === 'announcements') content = <Announcements />
  else if (page === 'song') {
    content = (!showMDTab || mode === 'choir') ? <ChoirView /> : <MDMode />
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
              <button className={`tab${mode === 'md' ? ' on' : ''}`} onClick={() => setMode('md')}>🎛 MD Mode</button>
              <button className={`tab${mode === 'choir' ? ' on' : ''}`} onClick={() => setMode('choir')}>🎤 Choir Mode</button>
            </div>
          )}
          {isMD && <><button className="btn" style={{ fontSize: 11 }} onClick={() => handleSetPage('library')}>🎵 Library</button><button className="btn" style={{ fontSize: 11 }} onClick={() => handleSetPage('team')}>👥 Team</button></>}<button className="btn" style={{ fontSize: 11 }} onClick={() => handleSetPage('announcements')}>📢 Notices</button>
          <span className={`role-pill ${teamMember.role}`}>
            {isMD ? 'Music Director' : isAMD ? 'Asst. MD' : 'Choir Member'}
          </span>
          <div className="user-av">{teamMember.initials}</div>
          <span className="user-nm">{teamMember.name}</span>
          <button className="signout-btn" onClick={() => { stopAllAudio(); signOut() }}>Sign out</button>
        </div>
      </div>

      <div className="content" style={{ paddingBottom: showMiniPlayer ? 80 : 20 }}>
        {content}
      </div>

      {showMiniPlayer && <MiniPlayer />}
    </div>
  )
}
