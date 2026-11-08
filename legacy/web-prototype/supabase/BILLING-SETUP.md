# HarmonieMD — Billing setup

## ✅ Already done (Claude did these)
- `create-checkout`, `stripe-webhook`, `billing-result` edge functions are
  **deployed and ACTIVE** on project `krqpqiazohafojnjybuz`.
- Supabase CLI installed at `%LOCALAPPDATA%\supabase-cli\supabase-go.exe` and
  logged in.

## Remaining steps (you)

### Step 1 — Run the database migration (if not done yet)
https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/sql/new
→ paste and run the contents of `supabase/explorer-and-tiers.sql`.
This alone activates the Explore page + the free 5-member limit.

### Step 2 — Create the two products in Stripe
1. https://dashboard.stripe.com/products → **+ Add product**
2. `HarmonieMD Pro` → Recurring → **$29.00 / month** → Save
3. `HarmonieMD Team` → Recurring → **$49.00 / month** → Save
4. Open each product and copy its **Price ID** (`price_1Abc…`, NOT `prod_…`).

### Step 3 — Create the webhook
1. https://dashboard.stripe.com/webhooks → **+ Add endpoint**
2. URL: `https://krqpqiazohafojnjybuz.supabase.co/functions/v1/stripe-webhook`
3. Events: `checkout.session.completed`,
   `customer.subscription.updated`, `customer.subscription.deleted`
4. Copy the **Signing secret** (`whsec_…`).

### Step 4 — Add the 4 secrets IN THE BROWSER (no CLI needed)
Open **Edge Function secrets**:
https://supabase.com/dashboard/project/krqpqiazohafojnjybuz/settings/functions

Click **Add new secret** for each (name must match EXACTLY):

| Name                    | Value                                  |
|-------------------------|----------------------------------------|
| `STRIPE_SECRET_KEY`     | your `sk_test_…` / `sk_live_…` key      |
| `PRICE_PRO`             | the $29 product's `price_…` ID          |
| `PRICE_TEAM`            | the $49 product's `price_…` ID          |
| `STRIPE_WEBHOOK_SECRET` | the `whsec_…` from step 3               |

Secrets take effect on the next function call — no redeploy needed.

### Step 5 — Test
1. App → Team page → **Upgrade** → Pro.
2. Test mode: card `4242 4242 4242 4242`, any future expiry / any CVC.
3. Success page appears → click back into the app → Team page shows
   **Pro plan · x / 15**.

## Security notes
- Never paste `sk_live_…` keys into chat, screenshots, or shared files. If one
  leaks, roll it immediately at https://dashboard.stripe.com/apikeys
  (⋯ → Roll key), then update `STRIPE_SECRET_KEY` in step 4.
- Test with `sk_test_…` keys and a test-mode webhook first, then repeat
  steps 2–4 with live values when you're ready to take real money.

## How it works
- App calls `create-checkout` → Stripe Checkout opens in the browser.
- Stripe calls `stripe-webhook` after payment → the team's `plan` column flips.
- A database trigger enforces the member cap no matter what the client does.
- Cancelled / unpaid subscriptions auto-downgrade the team back to `free`.

## Redeploying a function later (if you change the code)
```
cd C:\HarmonieMD\harmoniemd
%LOCALAPPDATA%\supabase-cli\supabase-go.exe functions deploy create-checkout --project-ref krqpqiazohafojnjybuz --use-api
```
