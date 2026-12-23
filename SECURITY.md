# HarmonieMD security release gate

Amanorsac Studio Security Standard (AMS-SEC-001 v1.0). Check every box before any
production push, store submission or payment link.

Last checked: 2026-12-16, branch `claude/brave-gates-ggttrt`.

| Rule | Check | Status |
|---|---|---|
| SEC-1 | Allowlists and length caps on every field, client and server | **Fail**: no `maxLength` on inputs, no length checks in the database |
| SEC-2 | No string-built queries; `' OR 1=1 --` in login/search does nothing | Pass in code: Supabase query builder only. Live test not run |
| SEC-3 | No banned render patterns; CSP set; `<script>alert(1)</script>` shows as text | Pass in code: no innerHTML / dangerouslySetInnerHTML / eval; CSP in `web/index.html`. Live test not run |
| SEC-4 | RLS on every table and bucket; second account can't see the first's data; backups on | **Unverified**: `team_members`, `announcements`, `song_assignments`, `setlist_attendance` were made in the dashboard, so their RLS isn't in the repo. Check live with the query below. `avatars` and `song-covers` buckets are public (images only) |
| SEC-5 | No tracking or replay before consent | Pass: no analytics, pixels or replay in web or desktop |
| SEC-6 | Terms, Privacy, Cookie notice live and linked; in-app account deletion | **Partly**: Terms and Privacy are linked in the footer and at sign-up; in-app account deletion is built (019_delete_account.sql) and needs apply-to-live-11.sql and a release |
| SEC-7 | Secret scan clean; webhooks verified | Pass: secrets only in edge-function env; Stripe webhook signature checked; Paystack confirmed server-side via the verify API |
| Deps | `npm audit --omit=dev`: no high/critical | Pass after Capacitor 6.2.4 and React Router 7.18.7 |
| Desktop | Licence checked with the public key only; signed and notarised installers | **Fail**: no licensing yet; Mac signing blocked by a wrong certificate password secret; Windows installer unsigned |

Read-only query to check RLS on the live project (SQL editor):

```sql
select relname, relrowsecurity from pg_class
where relnamespace = 'public'::regnamespace and relkind = 'r' order by relname;
```
