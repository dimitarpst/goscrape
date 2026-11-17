# Deploy scrape.govrse.app on Render

The entire site is private. You sign in with your email: a Cloudflare
Turnstile check when one is configured, then a link the server emails you
through Brevo. There are no passwords or roles; everyone signed in has every
feature. `ALLOWED_EMAILS` limits who can sign in.

## Before the first deploy

1. Run `supabase/migrations/restrict-public-access.sql` in the existing
   Supabase project's SQL Editor. It removes anonymous direct database access
   without deleting data. Use a server secret / service_role key in the app.
2. Rotate the Supabase secret previously shared in chat; set the replacement
   in Render's environment, never in source code or a frontend variable.
3. Commit and push the deployment files and pricing fix to GitHub.

## Render

Create a Blueprint from `https://github.com/dimitarpst/goscrape` using
`render.yaml`. It creates one free Node service in Frankfurt, builds the React
frontend, and serves both the app and API from the same origin. No Vite server
or persistent disk is needed in production.

Environment variables:

- `SUPABASE_URL`, `SUPABASE_KEY`: the project and its server key.
- `SESSION_SECRET`: a long random string that signs the sign-in cookie.
  Changing it signs everyone out.
- `BREVO_API_KEY`: a Brevo API key (SMTP & API → API Keys). `MAIL_FROM` must
  be a sender verified in Brevo, `MAIL_FROM_NAME` is the display name.
  `BREVO_TEMPLATE_ID` optionally points at a Brevo transactional template
  that receives `{{ params.link }}` and `{{ params.email }}`; without it the
  server sends its own HTML.
- `ALLOWED_EMAILS`: optional, comma-separated addresses or `@domains`. Empty
  means anyone who owns an email can sign in.
- `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET`: from a Cloudflare Turnstile widget
  for `scrape.govrse.app`. Optional; without them sign-in has no captcha, only
  the per-address and per-IP limits (3 emails per 15 minutes, 10 per hour).

Links are single-use and expire after an hour. Their hashes live in the
`public.sign_in_links` table, created by the `sign_in_links` migration.

For AI chat, optionally add `OPENROUTER_API_KEY` in Render. Browsing and
scraping work without it. `OPENROUTER_MODEL` is optional.

## DNS and HTTPS

The Blueprint declares `scrape.govrse.app`. In its Custom Domains settings,
copy the actual assigned Render hostname (do not assume a hostname from the
service name). At the DNS provider for `govrse.app`, add:

| Type | Name | Target |
| --- | --- | --- |
| CNAME | scrape | the exact service hostname ending in `.onrender.com` |

Resolve conflicting records for **scrape only**, leaving the root domain and
other subdomains unchanged. Verify the domain in Render and wait for its TLS
certificate. The `.app` domain must have working HTTPS before browser access.

## Storage, logs, and uptime

- Supabase Postgres already stores sellers, snapshots, chats, and image URLs.
- Product images load from Kaleoz; frontend assets ship in `client/dist`.
  These remote images are not archived and may disappear if Kaleoz removes
  them. Supabase Storage is an optional later addition for durable copies.
- Request logs go to stdout for Render's log stream. They include method,
  path, status, duration, and request ID, not credentials or request bodies.
- Monitor `https://scrape.govrse.app/healthz`. It checks that the process is
  serving HTTP; it does not query Supabase or run a scrape on every ping.
  Startup checks the Supabase settings, opens the port, then does its
  database housekeeping, so a cold start serves sooner.

## Scrape jobs

Scrapes run on the server, not in the browser tab. The website (and the MCP
connector) adds a row to `public.scrape_jobs`; the server runs queued jobs
one at a time, seller by seller, writing live progress to the row and saving
a snapshot per seller. While awake, the server looks for queued jobs every
5 seconds and on boot, so a job queued while it sleeps runs once a request
wakes it. A job cut short by a restart is queued again once, then marked
failed.

- Table: `supabase/migrations/add-scrape-jobs.sql` (applied to the project
  on 16 Nov 2026; run it on any new project).
- API: `POST /api/scrape-jobs` `{ gameId, sellerIds? }` (all sellers when
  empty), `GET /api/scrape-jobs/current`, `GET /api/scrape-jobs/:id`,
  `POST /api/scrape-jobs/:id/stop`.
- Old snapshots without a game: `node scripts/backfill-snapshot-games.js`
  once. It used to run on every boot.

## AI connector (MCP)

A separate Cloudflare Worker in `mcp/` lets an AI (Claude, or any MCP client you allow) read prices, start and
watch scrapes, and manage sellers. It reads Supabase directly, so it answers
instantly even while Render sleeps; a scrape it starts queues a job here and
wakes Render through Supabase (`wake_website()`, `supabase/migrations/add-wake-website.sql`):
Render answers a wake-up from a Cloudflare Worker with 429 and stays asleep.
Setup, secrets and the sign-in flow are in `mcp/README.md`.
- Free Render services sleep after 15 minutes without inbound traffic.
  Monitoring requests can prevent idle sleep, but do not prevent restarts,
  quota exhaustion, or suspension for excessive outbound traffic. Free
  instance hours are shared across the Render workspace.

## Verify after deployment

Check `/healthz`, `/market`, a saved snapshot, and product images. In an
incognito window, confirm the site asks you to sign in. Sign in and test one scrape: Kaleoz may treat hosting-provider IPs differently
from a residential connection. Verify the 1,841-diamond example remains
EUR 23.09 listed + EUR 1.29 fee = EUR 24.38 estimated card total.

References: https://render.com/docs/blueprint-spec,
https://render.com/docs/configure-other-dns, https://render.com/docs/free.


The emailed link lands on `/auth` with the token in the URL fragment, which
is cleared immediately and never sent in server URLs. Access is remembered in
a Secure, HttpOnly cookie renewed for 400 days on use, subject to browser
retention limits. If cookies are cleared or another device is used, sign in
again. Locally, with no `SESSION_SECRET`, the app is open and no email is sent.
