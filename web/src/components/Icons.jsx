// Icons — clean, consistent stroke icons (lucide-style), replacing the old
// emoji glyphs. All inherit currentColor and scale via the size prop.

function I({ size = 15, children, filled = false, style, className }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor" strokeWidth={filled ? 0 : 2} strokeLinecap="round" strokeLinejoin="round"
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }} className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

export const IconPlay = (p) => <I {...p} filled><path d="M7 4.5v15a1 1 0 0 0 1.53.85l12-7.5a1 1 0 0 0 0-1.7l-12-7.5A1 1 0 0 0 7 4.5z" /></I>
export const IconPause = (p) => <I {...p} filled><rect x="5" y="4" width="5" height="16" rx="1.5" /><rect x="14" y="4" width="5" height="16" rx="1.5" /></I>
export const IconStop = (p) => <I {...p} filled><rect x="5" y="5" width="14" height="14" rx="2" /></I>
export const IconRecord = (p) => <I {...p} filled><circle cx="12" cy="12" r="7" /></I>
export const IconLoop = (p) => <I {...p}><path d="m17 2 4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="m7 22-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></I>
export const IconRTZ = (p) => <I {...p}><polygon points="11 19 2 12 11 5 11 19" fill="currentColor" strokeWidth="0" /><line x1="22" y1="19" x2="22" y2="5" /><polygon points="21 19 12 12 21 5 21 19" fill="currentColor" strokeWidth="0" /></I>
export const IconMetronome = (p) => <I {...p}><path d="M9 3h6l3 16H6L9 3z" /><path d="m12 12 5-7" /><circle cx="12" cy="15" r="0.5" /></I>
export const IconMic = (p) => <I {...p}><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" /><path d="M19 10v2a7 7 0 0 1-14 0v-10" transform="translate(0 -2) scale(1 1)" style={{ display: 'none' }} /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /><line x1="12" y1="19" x2="12" y2="22" /></I>
export const IconUpload = (p) => <I {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></I>
export const IconVolume = (p) => <I {...p}><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" strokeWidth="0" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M19 5a9 9 0 0 1 0 14" /></I>
export const IconLock = (p) => <I {...p}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></I>
export const IconUnlock = (p) => <I {...p}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 7.7-1.5" /></I>
export const IconTrash = (p) => <I {...p}><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></I>
export const IconScissors = (p) => <I {...p}><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><line x1="20" y1="4" x2="8.12" y2="15.88" /><line x1="14.47" y1="14.48" x2="20" y2="20" /><line x1="8.12" y1="8.12" x2="12" y2="12" /></I>
export const IconCopy = (p) => <I {...p}><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></I>
export const IconEraser = (p) => <I {...p}><path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21" /><path d="M22 21H7" /><path d="m5 11 9 9" /></I>
export const IconHeadphones = (p) => <I {...p}><path d="M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3" /></I>
export const IconMagnet = (p) => <I {...p}><path d="m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15" /><path d="m5 8 4 4" /><path d="m12 15 4 4" /></I>
export const IconSliders = (p) => <I {...p}><line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" /><line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" /><line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" /><line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" /></I>
export const IconZoomIn = (p) => <I {...p}><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /><line x1="11" y1="8" x2="11" y2="14" /><line x1="8" y1="11" x2="14" y2="11" /></I>
export const IconZoomOut = (p) => <I {...p}><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /><line x1="8" y1="11" x2="14" y2="11" /></I>
export const IconFit = (p) => <I {...p}><path d="M8 3H5a2 2 0 0 0-2 2v3" /><path d="M21 8V5a2 2 0 0 0-2-2h-3" /><path d="M3 16v3a2 2 0 0 0 2 2h3" /><path d="M16 21h3a2 2 0 0 0 2-2v-3" /></I>
export const IconSearch = (p) => <I {...p}><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></I>
export const IconMusic = (p) => <I {...p}><path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" /></I>
export const IconListMusic = (p) => <I {...p}><path d="M21 15V6" /><path d="M18.5 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" /><path d="M12 12H3" /><path d="M16 6H3" /><path d="M12 18H3" /></I>
export const IconUsers = (p) => <I {...p}><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></I>
export const IconMegaphone = (p) => <I {...p}><path d="m3 11 18-5v12L3 14v-3z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" /></I>
export const IconPencil = (p) => <I {...p}><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /><path d="m15 5 4 4" /></I>
export const IconInfo = (p) => <I {...p}><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></I>
export const IconCloudUp = (p) => <I {...p}><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" /><path d="M12 12v9" /><path d="m16 16-4-4-4 4" /></I>
export const IconDownload = (p) => <I {...p}><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M5 21h14" /></I>
export const IconCloudCheck = (p) => <I {...p}><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" /><path d="m9 15 2.5 2.5L16 13" /></I>
export const IconCheck = (p) => <I {...p}><polyline points="20 6 9 17 4 12" /></I>
export const IconX = (p) => <I {...p}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></I>
export const IconChevronLeft = (p) => <I {...p}><polyline points="15 18 9 12 15 6" /></I>
export const IconChevronRight = (p) => <I {...p}><polyline points="9 18 15 12 9 6" /></I>
export const IconExternal = (p) => <I {...p}><path d="M7 17 17 7" /><path d="M7 7h10v10" /></I>
export const IconPointer = (p) => <I {...p}><path d="m3 3 7.07 16.97 2.51-7.39 7.39-2.51L3 3z" /></I>
export const IconMove = (p) => <I {...p}><polyline points="5 9 2 12 7 15" style={{ display: 'none' }} /><polyline points="9 5 12 2 15 5" /><polyline points="15 19 12 22 9 19" /><polyline points="19 9 22 12 19 15" /><polyline points="5 9 2 12 5 15" /><line x1="2" y1="12" x2="22" y2="12" /><line x1="12" y1="2" x2="12" y2="22" /></I>
export const IconTrimEnds = (p) => <I {...p}><line x1="3" y1="4" x2="3" y2="20" /><line x1="21" y1="4" x2="21" y2="20" /><polyline points="10 8 6 12 10 16" /><polyline points="14 8 18 12 14 16" /></I>
export const IconFade = (p) => <I {...p}><path d="M3 20 21 4" /><path d="M3 20h18" /><path d="M3 20V10" /></I>
export const IconGauge = (p) => <I {...p}><path d="m12 14 4-4" /><path d="M3.34 19a10 10 0 1 1 17.32 0" /></I>
export const IconRefresh = (p) => <I {...p}><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><path d="M3 21v-5h5" /></I>
export const IconAlert = (p) => <I {...p}><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></I>
export const IconClock = (p) => <I {...p}><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></I>
export const IconGrid = (p) => <I {...p}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /></I>
export const IconWave = (p) => <I {...p}><path d="M2 12h2l2-7 3 14 3-9 2 4 2-2h6" /></I>
export const IconNormalize = (p) => <I {...p}><path d="M3 12h4l3-8 4 16 3-8h4" /></I>
export const IconReverse = (p) => <I {...p} filled><path d="M17 4.5v15a1 1 0 0 1-1.53.85l-12-7.5a1 1 0 0 1 0-1.7l12-7.5A1 1 0 0 1 17 4.5z" /><rect x="19" y="4" width="2.5" height="16" rx="1" /></I>
export const IconCrossfade = (p) => <I {...p}><path d="M3 20 21 4" /><path d="M3 4l18 16" /></I>
export const IconFlat = (p) => <I {...p}><line x1="3" y1="12" x2="21" y2="12" /></I>
export const IconGlobe = (p) => <I {...p}><circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" /><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></I>
export const IconMail = (p) => <I {...p}><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" /></I>
export const IconCrown = (p) => <I {...p}><path d="m2 6 4 5 6-7 6 7 4-5v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6z" /></I>
export const IconSparkle = (p) => <I {...p}><path d="m12 3 1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z" /></I>
export const IconStar = (p) => <I {...p} filled={p.filled !== false}><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.4l-5.9 3.2 1.3-6.6-4.9-4.6 6.6-.8L12 2.5z" /></I>
export const IconUserCircle = (p) => <I {...p}><circle cx="12" cy="12" r="10" /><circle cx="12" cy="10" r="3" /><path d="M6.2 19a6 6 0 0 1 11.6 0" /></I>
export const IconMore = (p) => <I {...p} filled><circle cx="5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /></I>
export const IconPlus = (p) => <I {...p}><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></I>
export const IconShare = (p) => <I {...p}><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" /></I>
export const IconCalendar = (p) => <I {...p}><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></I>
