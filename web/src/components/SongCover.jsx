import { useState } from 'react'
import { IconMusic } from './Icons'

/** A song's cover (album art), or a quiet tile with a note when it has none. */
export default function SongCover({ song, size = 48, radius = 6, style }) {
  const [broken, setBroken] = useState(null)
  const box = { width: size, height: size, borderRadius: radius, flexShrink: 0, overflow: 'hidden', ...style }
  if (song?.coverImageUrl && broken !== song.coverImageUrl)
    return <img src={song.coverImageUrl} alt="" loading="lazy" onError={() => setBroken(song.coverImageUrl)} style={{ ...box, objectFit: 'cover', display: 'block', boxShadow: 'inset 0 0 0 1px rgba(0,0,0,.08)' }} />
  return (
    <div aria-hidden="true" style={{ ...box, background: 'var(--ok-bg)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <IconMusic size={Math.round(size * 0.4)} />
    </div>
  )
}

/** A set list's cover: the first of its songs that has art, or a quiet tile. */
export function SetlistCover({ setlist, size = 56, radius = 12 }) {
  const withArt = setlist?.songs?.find(s => s.coverImageUrl)
  return <SongCover song={withArt || null} size={size} radius={radius} />
}
