import { isIOS } from './native'

// Plans as the app shows them. The prices charged are worked out on the
// server (supabase/functions/_shared/plans.ts); these are for display.
// Member limits match amanorsac.studio/harmoniemd.
export const PLANS = [
  { id: 'free', name: 'Free', members: 5,  storageGb: 1,  usdYear: 0,   blurb: 'For a small team getting started' },
  { id: 'pro',  name: 'Pro',  members: 15, storageGb: 10, usdYear: 60,  blurb: 'For most worship teams' },
  { id: 'team', name: 'Team', members: 30, storageGb: 25, usdYear: 100, blurb: 'For full choirs and ministries' },
]
export const STORAGE_ADDON = { gb: 10, usdYear: 20 }
export const TRIAL_DAYS = 30
export const GHS_PER_USD = 11.9

// Card and mobile-money checkout show only when this build says payments
// are open. Until then the app offers WhatsApp and email instead.
export const BILLING_OPEN = import.meta.env.VITE_BILLING_OPEN === '1'

// Apple's rule 3.1.1: features unlocked inside the iPhone and iPad app must be
// sold through in-app purchase. The app doesn't sell there, so on iOS it shows
// no prices, no payment routes and no pointers to them. The website, Android
// and desktop are unchanged.
export const SHOW_PLAN_SALES = !isIOS
export const STORAGE_FULL_TEXT = SHOW_PLAN_SALES
  ? "Your team's storage is full. Remove old songs or add storage on the Team page."
  : "Your team's storage is full. Remove old songs to make room."

export function planById(id) {
  if (id === 'trial') return { ...PLANS[2], id: 'trial', name: 'Free trial' }
  return PLANS.find(p => p.id === id) || PLANS[0]
}

export function ghs(usd) { return Math.ceil(usd * GHS_PER_USD) }

export function formatBytes(n) {
  if (!n) return '0 MB'
  const gb = n / (1024 ** 3)
  if (gb >= 1) return `${gb >= 10 ? Math.round(gb) : gb.toFixed(1)} GB`
  return `${Math.max(1, Math.round(n / (1024 ** 2)))} MB`
}

export function daysLeft(iso) {
  if (!iso) return 0
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000))
}
