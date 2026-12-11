# The website on Cloudflare

The web app is served by the Cloudflare Worker **harmoniemd** on
**https://harmoniemd.amanorsac.studio**, a separate site from amanorsac.studio
(`web/wrangler.toml`). Deploying also attaches the subdomain (Cloudflare creates its DNS
record and certificate), because amanorsac.studio is a zone on the same account.

## How it deploys
`.github/workflows/deploy-web.yml` runs after every build of `main` (or by hand from the
Actions tab): it builds `web/`, copies the newest Windows installer and Android app from the
`preview` release into `/download`, and runs `wrangler deploy`.

It needs two repository secrets (GitHub › Settings › Secrets and variables › Actions):
- `CLOUDFLARE_API_TOKEN`: an API token with Account › Workers Scripts › Edit,
  Zone › Workers Routes › Edit and Zone › DNS › Edit (zone amanorsac.studio).
- `CLOUDFLARE_ACCOUNT_ID`: `7ef90ebea4239a13c2ea4d02da126c20`

## After the first deploy
In Supabase › Authentication › URL configuration set the Site URL to
`https://harmoniemd.amanorsac.studio` and add `https://harmoniemd.amanorsac.studio/**` to the
redirect URLs, so sign-up and password emails come back to the site.

## By hand
```
cd web && npm run build && npx wrangler@4 deploy
```
(installers in `dist/download` are optional; without them the download buttons 404.)

## Shared set list links (/s/<id>)
The Worker has a small script (`web/worker/index.js`). For `/s/<set list id>` it serves the app and adds
the WhatsApp/Facebook preview (title, date, team, song count, `og-setlist.jpg`), read through
`hmd_setlist_preview` with the public key (run `supabase/apply-to-live-8.sql`). Every other path is the
static app as before. The Android app offers to open `/s/` and `/join/` links itself; on iPhone they open
in Safari, where the web app opens the set list after sign-in.
