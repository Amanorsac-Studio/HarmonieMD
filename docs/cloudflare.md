# Putting the web app on Cloudflare Pages

The web app is the `web/` folder. It talks to the same Supabase project as the desktop app, so
there is nothing else to host: no server, no database, no environment variables.

## Easiest: connect the repository (about 3 minutes)

1. Cloudflare dashboard > **Workers & Pages** > **Create** > **Pages** > **Connect to Git**.
2. Choose the `HarmonieMD` repository and the `main` branch.
3. Build settings:
   - **Root directory:** `web`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. **Save and Deploy.** The site appears at `https://<project>.pages.dev`.

Every later change to `main` redeploys by itself, and every pull request gets its own preview address.

## Or: deploy from GitHub Actions

`.github/workflows/deploy-web.yml` deploys on every change to `main` once two repository secrets exist
(GitHub > repository > Settings > Secrets and variables > Actions):

- `CLOUDFLARE_API_TOKEN`: Cloudflare > My Profile > API Tokens > Create Token > permission **Cloudflare Pages: Edit**.
- `CLOUDFLARE_ACCOUNT_ID`: shown on the Workers & Pages overview page.

Use one method, not both, or each change deploys twice.

## After the first deploy

Supabase > Authentication > URL Configuration: add the Cloudflare address to **Site URL / Redirect URLs**,
or sign-up confirmation and password-reset emails will link to the old address.

`web/public/_redirects` makes page refreshes work; `web/wrangler.toml` names the project.
