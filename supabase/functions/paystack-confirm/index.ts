// HarmonieMD: paystack-confirm
// Paystack sends the buyer back to harmoniemd.amanorsac.studio with
// ?reference=... and the app posts that reference here. We ask Paystack
// directly whether it is paid, for HarmonieMD, for the right amount,
// then record it with hmd_grant_plan. A reference is recorded once, so
// asking twice changes nothing.
//
// Why not a webhook: a Paystack account has one webhook address, and
// the website (amanorsac.studio) already uses it. The website's webhook
// ignores HarmonieMD payments (they carry no app or store item), and the
// MD can always press "I've paid, check again" if the page was closed.
//
// Deploy:  supabase functions deploy paystack-confirm      (Verify JWT on)
// Secrets: PAYSTACK_SECRET_KEY (the same one paystack-checkout uses)
import { createClient } from 'npm:@supabase/supabase-js@2'
import { CORS, PLANS, PAYSTACK, json, paystackAmount } from '../_shared/plans.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const secret = Deno.env.get('PAYSTACK_SECRET_KEY')
    if (!secret) return json({ error: 'Payments are not set up yet.' }, 503)
    const body = await req.json().catch(() => ({}))
    const ref = String(body?.reference ?? '').trim()
    if (!/^[A-Za-z0-9_.=-]{6,100}$/.test(ref)) return json({ error: 'That payment reference does not look right.' }, 400)

    const check = await fetch('https://api.paystack.co/transaction/verify/' + encodeURIComponent(ref),
      { headers: { Authorization: `Bearer ${secret}` } })
    const v = await check.json().catch(() => null)
    const d = v?.data
    if (!check.ok || !d) return json({ error: 'Paystack could not find that payment yet. Try again in a minute.' }, 404)
    if (d.status !== 'success') return json({ pending: true, status: d.status })

    const meta = d.metadata ?? {}
    const tier = String(meta.tier ?? '')
    const teamId = String(meta.team_id ?? '')
    const plan = PLANS[tier]
    if (meta.product !== 'harmoniemd' || !plan || !teamId) return json({ error: 'That payment is not for a HarmonieMD plan.' }, 400)
    if (d.currency !== PAYSTACK.currency || Number(d.amount) < paystackAmount(plan.usd_cents)) {
      console.error('amount too low', ref, d.amount, d.currency)
      return json({ error: 'That payment does not match the plan price. Please message us on WhatsApp.' }, 400)
    }

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data, error } = await admin.rpc('hmd_grant_plan', {
      p_team: teamId, p_tier: tier, p_provider: 'paystack', p_ref: 'PS-' + ref,
      p_amount: Number(d.amount), p_currency: d.currency,
    })
    if (error) { console.error('grant failed', ref, error.message); return json({ error: 'Could not record the payment. Please try again.' }, 500) }
    return json({ ok: true, tier, result: data })
  } catch (e) {
    console.error(e)
    return json({ error: 'Could not check the payment. Please try again.' }, 500)
  }
})
