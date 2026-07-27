import { createClient } from '@supabase/supabase-js'

const supabaseUrl = 'https://krqpqiazohafojnjybuz.supabase.co'
const supabaseKey = 'sb_publishable_sBW-yJ-uAGrrGJSlQ9S0yg_lw3u9Hw_'

export const supabase = createClient(supabaseUrl, supabaseKey)
