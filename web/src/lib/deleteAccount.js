// Deleting your own account. The rules are in supabase/migrations/019_delete_account.sql.
import { supabase } from './supabase'
import { CONTACT } from './contact'

const SITE_AUDIO = 'https://harmoniemd.amanorsac.studio/api/audio/'
const FAILED = `Couldn't delete your account. Check your connection and try again, or email ${CONTACT.email}.`

/** Teams where this person is the only music director: [{ id, name, songs, others: [{ id, name }] }] */
export async function deletionPreview() {
  const { data, error } = await supabase.rpc('hmd_delete_account_preview')
  if (error) { console.error(error); return { error: `Couldn't load this. Check your connection and try again, or email ${CONTACT.email} and we'll delete your account.` } }
  return { teams: data || [] }
}

/** Removes every file in one storage folder. */
async function emptyFolder(bucket, folder) {
  for (let round = 0; round < 20; round++) {
    const { data, error } = await supabase.storage.from(bucket).list(folder, { limit: 500 })
    if (error) throw error
    if (!data?.length) return
    const { error: e2 } = await supabase.storage.from(bucket).remove(data.map(f => `${folder}/${f.name}`))
    if (e2) throw e2
  }
}

async function removeTeamFiles(teamId) {
  const paths = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from('audio_clips').select('id, file_path').eq('team_id', teamId).order('id').range(from, from + 999)
    if (error) throw error
    paths.push(...(data || []).map(c => c.file_path).filter(Boolean))
    if ((data || []).length < 1000) break
  }
  const inR2 = paths.filter(p => p.startsWith('r2/')), older = paths.filter(p => !p.startsWith('r2/'))
  for (let i = 0; i < older.length; i += 100) {
    const { error } = await supabase.storage.from('audio-tracks').remove(older.slice(i, i + 100))
    if (error) throw error
  }
  const { data: s } = await supabase.auth.getSession()
  const headers = { Authorization: `Bearer ${s?.session?.access_token || ''}` }
  for (let i = 0; i < inR2.length; i += 6) {
    const done = await Promise.all(inR2.slice(i, i + 6).map(p => fetch(SITE_AUDIO + p.slice(3), { method: 'DELETE', headers })))
    const bad = done.find(r => !r.ok && r.status !== 404)
    if (bad) throw new Error(`file delete ${bad.status}`)
  }
  await emptyFolder('song-covers', teamId)
}

const refused = (d) => d?.reason === 'SUBSCRIPTION'
  ? `${d.team} has a paid subscription. Email ${CONTACT.email} and we'll cancel it and delete the team.`
  : d?.reason === 'CHOOSE' ? `Your team has changed. Choose again what happens to ${d.team}.` : FAILED

/**
 * choices: { teamId: memberId | 'delete' }. The database first tries the whole
 * deletion and undoes it, so no file is removed unless the deletion will work.
 */
export async function deleteAccount(userId, choices) {
  try {
    const check = await supabase.rpc('hmd_delete_account', { p_teams: choices, p_check: true })
    if (check.error) throw check.error
    if (!check.data?.ok) return { error: refused(check.data), again: check.data?.reason === 'CHOOSE' }
    for (const [teamId, what] of Object.entries(choices)) if (what === 'delete') await removeTeamFiles(teamId)
    await emptyFolder('avatars', userId)
    const { data, error } = await supabase.rpc('hmd_delete_account', { p_teams: choices, p_check: false })
    if (error) throw error
    if (!data?.ok) return { error: refused(data), again: data?.reason === 'CHOOSE' }
    return { ok: true }
  } catch (e) { console.error('Account deletion failed:', e); return { error: FAILED } }
}
