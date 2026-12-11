# HarmonieMD: plans and payments

Copied from what amanorsac.studio already does, so there is nothing new to decide:

| | amanorsac.studio | HarmonieMD |
|---|---|---|
| Cards | Stripe | Stripe (same account) |
| Mobile money, Ghana | Paystack, charged in GHS at 11.9 per USD | Paystack, same account and rate |
| MTN MoMo by hand | 024 685 8947, screenshot on WhatsApp | Same, shown in the upgrade window |
| Contact | WhatsApp +233 24 685 8947, hello@amanorsac.studio, Formspree form | Same three, on the homepage and in the upgrade window, plus "Book a call" on WhatsApp |
| Members per plan | Free 5, Pro 15, Team 30 | Same |

## Plans

| Plan | Members | Storage | Price |
|---|---|---|---|
| Free month (every new team) | 30 | 25 GB | free, no card, 30 days |
| Free | 5 | 1 GB | free |
| Pro | 15 | 10 GB | $60 a year (GHS 714) |
| Team | 30 | 25 GB | $100 a year (GHS 1,190) |
| Extra storage | | +10 GB | $20 (GHS 238) |

The homepage shows the free month and team sizes, not prices ("Ask us"). The MD sees prices inside the app.
When a plan or the free month ends, the team falls back to Free: nobody is removed and nothing is deleted,
but they cannot approve more than 5 members or upload past 1 GB until they pay.

Prices live in `supabase/functions/_shared/plans.ts` (charged) and `web/src/lib/plans.js` (shown). Keep them the same.

## Nothing charges real money yet

Three locks, all off today:
1. The web app only shows "Pay by card" and "Mobile money" when it is built with `VITE_BILLING_OPEN=1`.
   Until then the MD sees "Get Team on WhatsApp" and the MoMo instructions.
2. The checkout functions refuse a live key (`sk_live_…`) unless the Edge Function secret `HMD_BILLING_LIVE` is `yes`.
3. No Paystack or Stripe keys are set on the HarmonieMD Supabase project yet.

## Steps (in order)

### 1. Database
Run `supabase/apply-to-live-7.sql` in the SQL editor. Every existing team gets a free month from today.

### 2. Switch a plan on by hand (MoMo or WhatsApp payments, works today)
Find the team id in Table Editor → teams, then in the SQL editor:
```sql
select hmd_grant_plan('<team id>', 'team', 'momo', 'MOMO-<transaction id>', 119000, 'GHS');
```
Use `'pro'` for Pro, `'storage'` for +10 GB. Amount is in pesewas. Each reference counts once.

### 3. Test mode (when you want to try online payments)
Edge Function secrets: https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/settings/functions
- `PAYSTACK_SECRET_KEY` = your Paystack **test** secret key (Paystack → Settings → API Keys & Webhooks)
- `STRIPE_SECRET_KEY` = your Stripe **test** secret key
- In Stripe (test mode) make two yearly prices: HarmonieMD Pro $60/year and HarmonieMD Team $100/year.
  Set `PRICE_PRO` and `PRICE_TEAM` to their `price_…` ids.
- Stripe webhook (test mode): `https://krqpqiazohafojnjybuz.supabase.co/functions/v1/stripe-webhook`,
  events `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`;
  put its `whsec_…` in `STRIPE_WEBHOOK_SECRET`.
- Deploy the functions:
  `supabase functions deploy create-checkout paystack-checkout paystack-confirm`
  and `supabase functions deploy stripe-webhook --no-verify-jwt`
- Build the web app with `VITE_BILLING_OPEN=1` on a preview, pay with Paystack's test mobile money or Stripe's 4242 card.

Paystack has one webhook address per account and the website already uses it, so HarmonieMD does not use a
Paystack webhook. Paystack sends the buyer back to `harmoniemd.amanorsac.studio/?paid=paystack&reference=…`
and the app asks `paystack-confirm` to check that reference with Paystack. The website's webhook ignores
HarmonieMD payments because they carry no app or store item.

### 4. Going live (only on Nene's yes)
Swap in the live keys, set `HMD_BILLING_LIVE=yes`, add `VITE_BILLING_OPEN=1` to the deploy workflow, redeploy.

## Where files are stored
Songs and parts go to HarmonieMD's own Cloudflare R2 bucket, `harmoniemd-audio`, which no other app uses.
R2 includes 10 GB free, then about $0.015 per GB a month, with no charge for downloads. So Supabase can stay
on its free plan: it only holds the database, covers and avatars, plus files uploaded before R2. The Worker
adds up each team's R2 use and refuses an upload that would go past the plan's storage.
