// HarmonieMD — create-checkout
// Creates a Stripe Checkout session for upgrading the caller's team.
// Deploy:  supabase functions deploy create-checkout
// Secrets: STRIPE_SECRET_KEY, PRICE_PRO, PRICE_TEAM  (set via `supabase secrets set`)
import Stripe from 'npm:stripe@17'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { liveAllowed } from '../_shared/plans.ts'

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? 'sk_test_missing')

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  try {
    // A live Stripe key is refused until HMD_BILLING_LIVE=yes (Nene's go-ahead).
    const closed = liveAllowed(Deno.env.get('STRIPE_SECRET_KEY'))
    if (closed) return json({ error: closed, contact: true }, 503)
    const { tier } = await req.json()
    const priceId = tier === 'team' ? Deno.env.get('PRICE_TEAM') : tier === 'pro' ? Deno.env.get('PRICE_PRO') : null
    if (!priceId) return json({ error: 'Unknown tier' }, 400)

    // Identify the caller from their JWT
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: req.headers.get('Authorization')! } } },
    )
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return json({ error: 'Not signed in' }, 401)

    // Caller must be the MD of their team.
    // NOTE: fetch ALL memberships — .maybeSingle() errors out when a user has
    // more than one row, which looked identical to "not an MD" and blocked
    // legitimate upgrades.
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data: rows, error: tmErr } = await admin.from('team_members')
      .select('team_id, role, status, teams(id, name, stripe_customer_id)')
      .eq('user_id', user.id)
      .order('created_at')
    if (tmErr) return json({ error: 'Could not read your membership: ' + tmErr.message }, 500)

    const tm = (rows ?? []).find((r: any) => r.role === 'md') ?? null
    if (!tm) {
      const roles = (rows ?? []).map((r: any) => r.role).join(', ') || 'none'
      return json({ error: `Only the Music Director can upgrade the team (your role: ${roles})` }, 403)
    }

    // Reuse or create the Stripe customer for this team
    let customerId = (tm as any).teams?.stripe_customer_id
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email ?? undefined,
        metadata: { team_id: tm.team_id },
      })
      customerId = customer.id
      await admin.from('teams').update({ stripe_customer_id: customerId }).eq('id', tm.team_id)
    }

    const base = Deno.env.get('SUPABASE_URL')!
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${base}/functions/v1/billing-result?status=success`,
      cancel_url: `${base}/functions/v1/billing-result?status=cancelled`,
      metadata: { team_id: tm.team_id, tier },
      subscription_data: { metadata: { team_id: tm.team_id, tier } },
    })

    return json({ url: session.url })
  } catch (e) {
    console.error(e)
    // Stripe errors carry a type/code that pinpoints bad keys or price IDs
    const err = e as any
    const parts = [err?.type, err?.code, err?.message ?? String(e)].filter(Boolean)
    return json({ error: parts.join(' · ') }, 500)
  }
})

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}
