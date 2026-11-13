import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore'

export default function SongAssignments({ song, onClose }) {
  const { db, assignmentsBySong, loadAssignments, setAssignment, removeAssignment } = useStore()
  const approvedMembers = db.members.filter(m => m.status === 'approved' && m.role !== 'md')
  const [saving, setSaving] = useState(false)

  useEffect(() => { loadAssignments(song.id) }, [song.id])

  // Only look at THIS song's assignments
  const songAssignments = assignmentsBySong[song.id] || []
  const leaders = songAssignments.filter(a => a.assignment_type === 'leader')

  async function toggleLeader(member) {
    setSaving(true)
    const existing = leaders.find(l => l.member_id === member.id)
    if (existing) {
      await removeAssignment(existing.id, song.id)
    } else if (leaders.length < 2) {
      await setAssignment(song.id, member.id, 'leader', null)
    }
    setSaving(false)
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: 440, maxWidth: '95vw' }}>
        <h3 style={{ marginBottom: 4 }}>Song Leader — {song.title}</h3>
        <p style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 20 }}>
          Assign up to 2 song leaders. They'll appear next to the song title.
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {approvedMembers.map(m => {
            const isLeader = leaders.some(l => l.member_id === m.id)
            const disabled = !isLeader && leaders.length >= 2
            return (
              <div key={m.id}
                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 10, background: isLeader ? 'var(--info-bg)' : 'var(--panel)', border: `1px solid ${isLeader ? 'var(--accent)' : 'var(--border)'}`, opacity: disabled ? .4 : 1, cursor: disabled ? 'not-allowed' : 'pointer', transition: 'all .15s' }}
                onClick={() => !disabled && !saving && toggleLeader(m)}>
                <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'var(--panel2)', border: `1.5px solid ${isLeader ? 'var(--accent)' : 'var(--border)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: isLeader ? 'var(--accent)' : 'var(--muted)', flexShrink: 0 }}>
                  {m.initials}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: isLeader ? 'var(--text)' : 'var(--muted)' }}>{m.name}</div>
                  <div style={{ fontSize: 10, color: 'var(--muted)' }}>{m.part}</div>
                </div>
                {isLeader && <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>🎤 Leader</span>}
              </div>
            )
          })}
        </div>

        {approvedMembers.length === 0 && (
          <p style={{ fontSize: 12, color: 'var(--muted)', textAlign: 'center', padding: 20 }}>No approved members yet.</p>
        )}

        <div style={{ marginTop: 20, display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  )
}
