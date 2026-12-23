// The signed-in screens inside the iPhone, iPad and Android apps: native nav
// bar, tab bar (phone) or sidebar (iPad), transitions, swipe back and pull to
// refresh around the same pages the website shows.
import { useCallback, useEffect, useState } from 'react'
import { useStore } from '../store/useStore'
import { stopAllAudio } from '../audio/engine'
import { IconMusic, IconUsers, IconMegaphone, IconMic, IconGlobe, IconListMusic, IconSliders } from './Icons'
import { NavBar, TabBar, Sidebar, AppContent } from './NativeShell'
import { useTransition } from '../lib/useTransition'
import MiniPlayer from './MiniPlayer'
import { setBackHandler, setDarkScreen } from '../lib/native'

const DEPTH = { setlists: 0, explore: 0, announcements: 0, team: 0, profile: 0, detail: 1, library: 1, 'explore-song': 1, song: 2 }
const TAB_OF = { detail: 'setlists', library: 'setlists', song: 'setlists', 'explore-song': 'explore' }

export default function AppFrame({ content, showMiniPlayer, payNote, onDismissPayNote, handleSetPage, isMD, showMDTab }) {
  const { page, mode, setMode, setPage, db, currentSetlistId, currentSongId, songReturnTo, explorerSongs, explorerSongId, teamMember } = useStore()
  const [scrolled, setScrolled] = useState(false)

  const sl = db.setlists.find(s => s.id === currentSetlistId)
  const song = sl?.songs.find(s => s.id === currentSongId) || db.library.find(s => s.id === currentSongId)
  const exSong = explorerSongs.find(s => s.id === explorerSongId)

  // Where "back" goes from each pushed screen.
  let back = null, backLabel = ''
  if (page === 'detail' || page === 'library') { back = () => handleSetPage('setlists'); backLabel = 'Setlists' }
  else if (page === 'song') {
    if (songReturnTo === 'library') { back = () => setPage('library'); backLabel = 'Library' }
    else if (songReturnTo === 'explore') { back = () => setPage('explore'); backLabel = 'Explore' }
    else { back = () => setPage('detail', currentSetlistId); backLabel = sl?.title || 'Set list' }
  } else if (page === 'explore-song') { back = () => { stopAllAudio(); setPage('explore') }; backLabel = 'Explore' }

  const titles = {
    setlists: 'Setlists', explore: 'Explore', announcements: 'Notices', team: 'Team', profile: teamMember?.name || 'Me',
    library: 'Song Library', detail: sl?.title || 'Set list', song: song?.title || 'Song', 'explore-song': exSong?.title || 'Song',
  }
  const title = titles[page] || 'HarmonieMD'

  const waiting = db.members.filter(m => m.status === 'pending').length   // people asking to join
  const tabs = [
    ['setlists', 'Setlists', IconListMusic],
    ['explore', 'Explore', IconGlobe],
    ['announcements', 'Notices', IconMegaphone],
    ...(isMD ? [['team', 'Team', IconUsers, waiting]] : []),
    ['profile', 'Me', IconMic],
  ]
  const sideItems = [
    ['setlists', 'Setlists', IconListMusic],
    ['explore', 'Explore', IconGlobe],
    ...(isMD ? [['library', 'Song Library', IconMusic]] : []),
    ['announcements', 'Notices', IconMegaphone],
    ...(isMD ? [['team', 'Team', IconUsers, waiting]] : []),
    ['profile', 'Me', IconMic],
  ]
  const currentTab = page === 'song' && songReturnTo === 'explore' ? 'explore' : TAB_OF[page] || page
  const selectTab = (key) => {
    if (key === currentTab && page === key) {   // tapping the current tab scrolls to the top
      document.querySelector('.app-content')?.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    handleSetPage(key)
  }

  // Android back: pushed screen -> its parent; another tab -> Services; Services -> leave.
  const onAndroidBack = useCallback(() => {
    const st = useStore.getState()
    if (st.page === 'song') { st.songReturnTo === 'library' ? st.setPage('library') : st.songReturnTo === 'explore' ? st.setPage('explore') : st.setPage('detail', st.currentSetlistId); return true }
    if (st.page === 'explore-song') { stopAllAudio(); st.setPage('explore'); return true }
    if (st.page !== 'setlists') { st.setPage('setlists'); return true }
    return false
  }, [])
  useEffect(() => { setBackHandler(onAndroidBack); return () => setBackHandler(null) }, [onAndroidBack])

  // The studio screens are dark: light status-bar text while they are open.
  const darkScreen = page === 'song' && showMDTab && mode !== 'choir'
  useEffect(() => { setDarkScreen(darkScreen); return () => setDarkScreen(false) }, [darkScreen])

  const refresh = {
    setlists: () => useStore.getState().loadDB(),
    detail: () => useStore.getState().loadDB(),
    library: () => useStore.getState().loadDB(),
    team: () => Promise.all([useStore.getState().loadDB(), useStore.getState().loadPlan?.()]),
    explore: () => useStore.getState().loadExplorer(),
    announcements: () => useStore.getState().loadAnnouncements(),
  }[page]

  const screenKey = page + (page === 'detail' ? `:${currentSetlistId}` : '')
  const { kind, skipNext } = useTransition(screenKey, DEPTH[page] ?? 0)
  const onSwipeBack = back ? () => { skipNext(); back() } : null

  const right = page === 'setlists' && isMD
    ? <button type="button" className="nb-btn" onClick={() => handleSetPage('library')} aria-label="Song Library"><IconMusic size={22} /></button>
    : null

  return (
    <div className={`app-shell app-native${darkScreen ? ' theme-dark-screen' : ''}`}>
      <Sidebar items={sideItems} current={page === 'library' ? 'library' : currentTab} onSelect={selectTab}
        header={<div className="sb-brand">Harmonie<span>MD</span></div>}
        footer={<div className="sb-me"><span className="sb-av">{teamMember?.initials}</span><span>{teamMember?.name}</span></div>} />
      <div className="app-main">
        <NavBar title={title} back={back} backLabel={backLabel.length > 12 ? 'Back' : backLabel} right={right} scrolled={scrolled} alwaysTitle={page === 'song' || page === 'profile'} dark={darkScreen} />
        {page === 'song' && showMDTab && (
          <div className="nb-sub">
            <div className="seg" role="tablist" aria-label="View">
              <button type="button" role="tab" aria-selected={mode === 'md'} className={mode === 'md' ? 'on' : ''} onClick={() => setMode('md')}><IconSliders size={14} /> MD Mode</button>
              <button type="button" role="tab" aria-selected={mode === 'choir'} className={mode === 'choir' ? 'on' : ''} onClick={() => setMode('choir')}><IconMic size={14} /> Choir Mode</button>
            </div>
          </div>
        )}
        <AppContent screenKey={screenKey} transition={kind} onScrolled={setScrolled} onRefresh={refresh}
          onSwipeBack={onSwipeBack} className={showMiniPlayer ? 'with-mini' : ''}>
          {payNote && (
            <div className={`pay-note pay-note-${payNote.kind}`} role="status">
              <span>{payNote.text}</span>
              {payNote.kind !== 'info' && <button className="ibtn" aria-label="Dismiss" onClick={onDismissPayNote}>×</button>}
            </div>
          )}
          {content}
        </AppContent>
        {showMiniPlayer && <MiniPlayer />}
        <TabBar items={tabs} current={currentTab} onSelect={selectTab} hidden={page === 'song'} />
      </div>
    </div>
  )
}
