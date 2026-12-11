# Going public: the launch checklist

Do these in this order. Steps marked **(you)** need your accounts; the rest is already in the code.

## 1. Bring the database back (you)
Free Supabase projects pause after 7 days with no activity, and a paused project
can't be reached at all. Open https://supabase.com/dashboard/project/krqpqiazohafojnjybuz
and, if it says *Paused*, press **Restore project** (a few minutes). Once people use the
app every week it won't pause; upgrading to Pro removes pausing altogether.

## 2. Merge the pull request (you)
Merge `claude/brave-gates-ggttrt` into `main`. CI then builds Windows, Linux and Android
and puts them in the `preview` release.

## 3. Put the website up (you)
The site is the Cloudflare Worker `harmoniemd` on **harmoniemd.amanorsac.studio** (its own
site, separate from amanorsac.studio). Add the repository secrets `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` (values in `docs/cloudflare.md`); the deploy then runs after every
build of `main` and publishes the newest installers under `/download`.

## 4. Point sign-in emails at your domain (you)
Supabase › Authentication › URL configuration:
- **Site URL**: `https://harmoniemd.amanorsac.studio`
- **Redirect URLs**: `https://harmoniemd.amanorsac.studio/**`

Supabase › Authentication › Email templates: make sure the *Confirm signup* and
*Reset password* emails include the six-digit code (`{{ .Token }}`); the app asks for the
code, so a link-only email leaves people stuck.

## 5. Run the security update (you), only after step 3 is live
Paste `supabase/apply-to-live-6.sql` into the SQL editor and press Run. It closes a hole
that let any user make themselves music director of another team, limits teams, audio and
covers to their own members, and adds the functions the new apps use for joining by code
and "Mark practised". Run it after the new website is live: the old site's join screen
reads teams in a way this update stops.

## 6. Check the downloads
After the first build of `main` finishes and the site deploys:
- `https://harmoniemd.amanorsac.studio/download/HarmonieMD-Setup.exe` (Windows)
- `https://harmoniemd.amanorsac.studio/download/HarmonieMD.apk` (Android, installed directly; people allow
  "install from this source" once)

## Later
- **Mac app**: GitHub cancels macOS builds on this account. Raise the Actions spending limit
  (GitHub › Settings › Billing) so the macOS job runs. To avoid the "unidentified developer"
  warning you need an Apple Developer account ($99/year) for signing and notarisation.
- **Google Play**: a Play Console account, a release keystore, and Google's review (usually
  days). The CI job builds a debug-signed APK; a store build needs the keystore as secrets.
- **iPhone**: members use the web app and Add to Home Screen. A native iPhone app needs an
  Apple Developer account and App Store review.
- **Storage**: the free Supabase plan allows 50 MB per file (both apps shrink audio to fit)
  and has a total storage and bandwidth allowance; check it under Billing as teams grow.

## Plans, payments and contact (carried over from amanorsac.studio)
- Run `supabase/apply-to-live-7.sql`: every team gets a free month, then Free (5 members, 1 GB), Pro (15, 10 GB) or Team (30, 25 GB).
- Payments are the website's: Stripe for cards, Paystack for mobile money in cedis, MTN MoMo by hand on WhatsApp.
  Nothing charges real money until Nene says yes. See `supabase/BILLING-SETUP.md`.
- Contact is the website's: WhatsApp +233 24 685 8947, hello@amanorsac.studio, and its Formspree form. "Book a call" opens WhatsApp.

## Sharing set lists on WhatsApp
- Run `supabase/apply-to-live-8.sql`. Each set list then has "Share on WhatsApp" and "Copy link".
- The link shows a preview card in WhatsApp, and opens the set list (in the Android app or the browser) where members confirm and practise.

## Songs in HarmonieMD's own R2 bucket
- Run `supabase/apply-to-live-9.sql`. New uploads from the web, Android and desktop apps then go to the
  `harmoniemd-audio` R2 bucket; older songs keep playing from Supabase.
- The Cloudflare token in GitHub needs R2 edit permission too (see docs/cloudflare.md).
