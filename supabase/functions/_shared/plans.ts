// HarmonieMD plans: one list that every billing function reads.
//
// Member limits are the ones on amanorsac.studio/harmoniemd (Free 5,
// Pro 15, Team 30). Storage and the yearly prices are new and are only
// charged once Nene says yes (see liveAllowed below).
//
// Paystack charges in Ghana cedis, like the website: the dollar price
// times RATE_PER_USD, rounded up to a whole cedi. Mobile money only
// works in the local currency.

export const PLANS: Record<string, { usd_cents: number; label: string }> = {
  pro:     { usd_cents: 6000,  label: 'HarmonieMD Pro: up to 15 members and 10 GB, for one year' },
  team:    { usd_cents: 10000, label: 'HarmonieMD Team: up to 30 members and 25 GB, for one year' },
  storage: { usd_cents: 2000,  label: 'HarmonieMD extra storage: 10 GB more for your team' },
}

export const PAYSTACK = {
  currency: 'GHS',
  rate_per_usd: 11.9,   // same rate the website uses (catalog.json, set 2026-10-16)
  round_to: 100,        // pesewas: whole cedis
}

export function paystackAmount(usdCents: number): number {
  return Math.ceil((usdCents / 100) * PAYSTACK.rate_per_usd * 100 / PAYSTACK.round_to) * PAYSTACK.round_to
}

// A live key takes real money. It is refused until HMD_BILLING_LIVE is
// set to "yes" in the Edge Function secrets, which only happens on
// Nene's word. Test keys (sk_test_...) always work.
export function liveAllowed(secret: string | undefined): string | null {
  if (!secret) return 'Payments are not set up yet. Message us on WhatsApp and we will sort your plan out.'
  if (secret.startsWith('sk_live_') && Deno.env.get('HMD_BILLING_LIVE') !== 'yes') {
    return 'Payments are not open yet. Message us on WhatsApp and we will sort your plan out.'
  }
  return null
}

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

// The caller's team, if they are its MD. Fetches every membership,
// because a person can belong to more than one team.
// deno-lint-ignore no-explicit-any
export async function mdTeam(admin: any, userId: string, teamId?: string) {
  const { data: rows, error } = await admin.from('team_members')
    .select('team_id, role, status, teams(id, name, stripe_customer_id)')
    .eq('user_id', userId).eq('status', 'approved').order('created_at')
  if (error) return { error: 'Could not read your membership: ' + error.message }
  // deno-lint-ignore no-explicit-any
  const tm = (rows ?? []).find((r: any) => r.role === 'md' && (!teamId || r.team_id === teamId))
  if (!tm) return { error: 'Only the Music Director can change the team plan.' }
  return { tm }
}
