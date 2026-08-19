import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://krqpqiazohafojnjybuz.supabase.co'
const supabaseKey = 'sb_publishable_sBW-yJ-uAGrrGJSlQ9S0yg_lw3u9Hw_'

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    // Explicit (not just relying on library defaults) so a login survives
    // fully quitting and reopening the desktop app.
    persistSession: true,
    storage: window.localStorage,
    storageKey: 'harmoniemd-auth',
    autoRefreshToken: true,
    // No OAuth redirect flow in this desktop app — parsing the URL for a
    // session on every boot is unnecessary and can only cause problems.
    detectSessionInUrl: false,
  },
})
