// Reporting and blocking for songs shared on Explore. The database rules are in
// supabase/migrations/018_content_safety.sql.
import { CONTACT } from './contact'

export const REPORT_REASONS = [
  ['copyright', 'They don’t have the right to share it'],
  ['offensive', 'It’s offensive or harmful'],
  ['spam', 'It’s spam or misleading'],
  ['other', 'Something else'],
]
export const reasonText = (r) => REPORT_REASONS.find(x => x[0] === r)?.[1] || r

export const SHARING_RULES = 'Only share songs you have the right to share. Nothing offensive, hateful or misleading. HarmonieMD removes songs that break this, and can stop a team from sharing.'

/** Emails the report to HarmonieMD through the contact form. Says nothing about who sent it. */
export async function emailReport({ song, reason, details }) {
  try {
    const body = new FormData()
    body.append('_subject', `HarmonieMD: song reported (${song.title})`)
    body.append('product', 'HarmonieMD')
    body.append('message', `Song: ${song.title}\nTeam: ${song.teamName || '?'}\nSong id: ${song.id}\nReason: ${reasonText(reason)}\n${details ? `Details: ${details}` : ''}`)
    const r = await fetch(CONTACT.formEndpoint, { method: 'POST', headers: { Accept: 'application/json' }, body })
    return r.ok
  } catch { return false }
}

/** Turns the database's refusal codes for shared songs into plain words. */
export function shareErrorText(message = '') {
  if (message.includes('TAKEN_DOWN')) return `HarmonieMD removed this song from Explore, so it can't be shared again. Questions? Email ${CONTACT.email}.`
  if (message.includes('SHARING_BLOCKED')) return `Your team can't share songs on Explore right now. Questions? Email ${CONTACT.email}.`
  if (message.includes('WORDS_NOT_ALLOWED')) return 'The song title, your name or your team name has a word that can’t appear on Explore. Change it and try again.'
  return null
}

// Someone browsing without an account keeps their blocks on this device.
const KEY = 'hmd-blocked-teams'
export const localBlocks = () => { try { return JSON.parse(localStorage.getItem(KEY)) || [] } catch { return [] } }
export const saveLocalBlocks = (list) => { try { localStorage.setItem(KEY, JSON.stringify(list)) } catch { /* private window */ } }
