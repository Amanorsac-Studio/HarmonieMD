// HarmonieMD: paystack-checkout
// The mobile-money road, the same one amanorsac.studio uses: MTN,
// Telecel and AirtelTigo money, bank transfer and local cards, charged
// in cedis. Pays for one year of a plan, or for extra storage.
//
// Deploy:  supabase functions deploy paystack-checkout      (Verify JWT on)
// Secrets: PAYSTACK_SECRET_KEY  sk_test_... while testing. The same
//          Paystack account the website uses; no new account is needed.
//          HMD_BILLING_LIVE=yes  only once live charges are approved.
//
// The page sends { tier }. The price is worked out here, never taken
// from the request.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { CORS, PLANS, PAYSTACK, json, liveAllowed, mdTeam, paystackAmount } from '../_shared/plans.ts'

const RETURN_TO = 'https://harmoniemd.amanorsac.studio/?paid=paystack'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    const secret = Deno.env.get('PAYSTACK_SECRET_KEY')
    const closed = liveAllowed(secret)
    if (closed) return json({ error: closed, contact: true }, 503)

    const body = await req.json().catch(() => ({}))
    const tier = String(body?.tier ?? '')
    const plan = PLANS[tier]
    if (!plan) return json({ error: 'Unknown plan' }, 400)

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return json({ error: 'Please sign in first.' }, 401)
    if (!user.email) return json({ error: 'Your account needs an email address for the receipt.' }, 400)

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const found = await mdTeam(admin, user.id, body?.team_id)
    if ('error' in found) return json({ error: found.error }, 403)
    const teamId = found.tm.team_id

    const amount = paystackAmount(plan.usd_cents)
    const res = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: user.email,
        amount,
        currency: PAYSTACK.currency,
        callback_url: RETURN_TO,
        channels: ['card', 'mobile_money', 'bank_transfer', 'ussd', 'bank', 'qr'],
        metadata: { product: 'harmoniemd', team_id: teamId, tier, user_id: user.id,
                    custom_fields: [{ display_name: 'Plan', variable_name: 'plan', value: plan.label }] },
      }),
    })
    const out = await res.json().catch(() => null)
    if (!res.ok || !out?.status || !out?.data?.authorization_url) {
      console.error('paystack initialize failed', res.status, out?.message)
      return json({ error: 'Mobile money checkout did not open. Please try again, or message us on WhatsApp.' }, 502)
    }
    return json({ url: out.data.authorization_url, reference: out.data.reference, amount, currency: PAYSTACK.currency })
  } catch (e) {
    console.error(e)
    return json({ error: 'Checkout failed. Please try again.' }, 500)
  }
})
