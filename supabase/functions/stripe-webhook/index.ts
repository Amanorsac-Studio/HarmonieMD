// HarmonieMD — stripe-webhook
// Flips a team's plan when payments happen. Point a Stripe webhook at:
//   https://<project>.supabase.co/functions/v1/stripe-webhook
// Events: checkout.session.completed, customer.subscription.updated, customer.subscription.deleted
// Deploy:  supabase functions deploy stripe-webhook --no-verify-jwt
// Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, PRICE_PRO, PRICE_TEAM
import Stripe from 'npm:stripe@17'
import { createClient } from 'npm:@supabase/supabase-js@2'

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!)
const cryptoProvider = Stripe.createSubtleCryptoProvider()

Deno.serve(async (req) => {
  const signature = req.headers.get('stripe-signature')
  if (!signature) return new Response('Missing signature', { status: 400 })
  const body = await req.text()

  let event: Stripe.Event
  try {
    event = await stripe.webhooks.constructEventAsync(
      body, signature, Deno.env.get('STRIPE_WEBHOOK_SECRET')!, undefined, cryptoProvider,
    )
  } catch (e) {
    console.error('Signature verification failed:', e)
    return new Response('Bad signature', { status: 400 })
  }

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  function tierFromPrice(priceId: string | undefined) {
    if (priceId === Deno.env.get('PRICE_TEAM')) return 'team'
    if (priceId === Deno.env.get('PRICE_PRO')) return 'pro'
    return null
  }

  try {
    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session
      const teamId = session.metadata?.team_id
      const tier = session.metadata?.tier
      if (teamId && (tier === 'pro' || tier === 'team')) {
        await admin.from('teams').update({
          plan: tier,
          plan_paid_until: null,   // a subscription renews itself; Stripe tells us when it ends
          stripe_subscription_id: String(session.subscription ?? ''),
        }).eq('id', teamId)
        console.log(`Team ${teamId} upgraded to ${tier}`)
      }
    } else if (event.type === 'customer.subscription.updated') {
      const sub = event.data.object as Stripe.Subscription
      const teamId = sub.metadata?.team_id
      if (teamId) {
        if (sub.status === 'active' || sub.status === 'trialing') {
          const tier = tierFromPrice(sub.items.data[0]?.price?.id) ?? sub.metadata?.tier ?? null
          if (tier === 'pro' || tier === 'team') {
            await admin.from('teams').update({ plan: tier, plan_paid_until: null, stripe_subscription_id: sub.id }).eq('id', teamId)
          }
        } else if (['canceled', 'unpaid', 'incomplete_expired'].includes(sub.status)) {
          await admin.from('teams').update({ plan: 'free' }).eq('id', teamId)
        }
      }
    } else if (event.type === 'customer.subscription.deleted') {
      const sub = event.data.object as Stripe.Subscription
      const teamId = sub.metadata?.team_id
      if (teamId) {
        await admin.from('teams').update({ plan: 'free', stripe_subscription_id: null }).eq('id', teamId)
        console.log(`Team ${teamId} downgraded to free (subscription ended)`)
      }
    }
    return new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } })
  } catch (e) {
    console.error('Webhook handling error:', e)
    return new Response('Webhook error', { status: 500 })
  }
})
