# Deploy scrape.govrse.app on Render

The public site serves saved seller data and comparisons. Admin login is
required for scraping, edits, imports, deletions, and all chat data/actions.
This is a shared administrator login, not separate user accounts.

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

Enter `SUPABASE_URL` and `SUPABASE_KEY` when prompted. Render generates
`ADMIN_PASSWORD`; retrieve it in the service's Environment settings. Visit
`https://scrape.govrse.app/admin` and use username `admin` with that password.
The browser remembers HTTP Basic credentials; close the browser session to
clear them. Use this shared account only on trusted devices over HTTPS.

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
  Startup verifies the database before the server begins listening.
- Free Render services sleep after 15 minutes without inbound traffic.
  Monitoring requests can prevent idle sleep, but do not prevent restarts,
  quota exhaustion, or suspension for excessive outbound traffic. Free
  instance hours are shared across the Render workspace.

## Verify after deployment

Check `/healthz`, `/market`, a saved snapshot, and product images. In an
incognito window, confirm chat and write APIs require admin login. Sign in
as admin and test one scrape: Kaleoz may treat hosting-provider IPs differently
from a residential connection. Verify the 1,841-diamond example remains
EUR 23.09 listed + EUR 1.29 fee = EUR 24.38 estimated card total.

References: https://render.com/docs/blueprint-spec,
https://render.com/docs/configure-other-dns, https://render.com/docs/free.
