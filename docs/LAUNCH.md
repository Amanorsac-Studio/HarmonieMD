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

## 3. Put the website on your domain (you)
Either connect the repository in Cloudflare Pages (root `web`, build `npm run build`,
output `dist`), or add the repository secrets `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` so `.github/workflows/deploy-web.yml` deploys it after every build
of `main`. The workflow also copies the newest Windows installer and Android app into
`/download`, which the homepage's download buttons use. See `docs/cloudflare.md`.

Then add your domain in Cloudflare Pages › Custom domains.

## 4. Point sign-in emails at your domain (you)
Supabase › Authentication › URL configuration:
- **Site URL**: `https://<your domain>`
- **Redirect URLs**: `https://<your domain>/**`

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
- `https://<your domain>/download/HarmonieMD-Setup.exe` (Windows)
- `https://<your domain>/download/HarmonieMD.apk` (Android, installed directly; people allow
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
