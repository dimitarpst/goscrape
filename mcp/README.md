# goscrape AI connector (MCP)

A Cloudflare Worker that lets an AI use goscrape over MCP (Claude today; any MCP client whose sign-in return address is listed in `REDIRECT_HOSTS`): read prices, compare sellers, plan purchases, start scrapes, and add or remove sellers. It reads and writes goscrape's Supabase directly, so it answers at once while the website on Render's free plan sleeps. Only a fresh scrape needs Render: the `scrape` tool queues a job in Supabase and wakes the website through Supabase (`wake_website()`, since Render refuses wake-ups from Workers), whose job runner (`scrapeJobs.js`) picks it up within 5 s of booting.

TypeScript rather than Kotlin, because Workers run JavaScript. The comparing and pricing is the website's own code (`../comparison.js`, `../filters.js`, `../purchaseCalc.js`, `../checkoutPricing.js`, `../scrapeJobs.js`), bundled in by wrangler, so the AI and the website always agree. `src/data.ts` mirrors `../db.js` (same queries and row mapping); `test/data.test.ts` runs both against one fake database to prove it.

## Tools

The main number is € per diamond (`pricePerDiamond`, lower is better). Every offer comes with a `listingUrl`; pictures are never sent.

| Scope | Tool | What it does |
|---|---|---|
| `goscrape:read` | `get_overview` | Sellers, their latest snapshot per game, the running or last scrape |
| | `list_sellers`, `list_snapshots` | The followed sellers; a seller's snapshots |
| | `get_snapshot` | A snapshot's best offers (by id, or a seller's latest) |
| | `compare_snapshots` | Then vs now per pack, % change in €/diamond, new and gone packs |
| | `best_value` | Cheapest overall and per pack across sellers' latest snapshots |
| | `compare_purchase_options` | Strategies like `[600]` vs `[119, 71, 28]`, priced per seller |
| | `best_for_budget` | Most diamonds for €X (up to €300), exact, mixed and single seller |
| | `best_for_target` | Cheapest way to at least N diamonds (up to 30,000), exact |
| | `price_history` | €/diamond of one pack at one seller over its snapshots |
| | `scrape_status` | A scrape's progress per seller and page |
| `goscrape:scrape` | `scrape`, `stop_scrape` | Queue a scrape (all or some sellers, one game), stop one |
| `goscrape:manage` | `add_seller`, `remove_seller`, `delete_snapshot` | Follow a seller (name read from Kaleoz), unfollow (deletes its snapshots), delete a snapshot |

Sign-in grants all three scopes; tools are registered per token scope, so a narrower token would only see what it may use.

## The app (MCP Apps)

In AI apps that show MCP Apps (Claude does), the answer tools open goscrape inside the chat, in the website's look (its colours, Roboto, the Go Typeface wordmark, pill buttons). It stays small, about 200 px: the answer first, and chips that open one list at a time, five rows and then more by tapping. `best_value` shows the market (cheapest seller; best deals, sellers, pack sizes, the Weekly Diamond Pass, bundles), `scrape` and `scrape_status` the scrape live (it polls until done, with Stop), `best_for_budget` and `best_for_target` what to buy, `get_snapshot` a seller's best offers, `get_overview` the sellers. Its buttons call the tools themselves: switch game, Scrape now, open a seller, back. The wordmark opens the website. Every offer opens on Kaleoz.

The page is `ui/app.html`, one self-contained document (only Roboto comes from Google Fonts; the font and wordmark are inline). `npm run build:ui` builds it into `src/ui.generated.ts`; dev, test, typecheck and deploy run that first. `src/ui.ts` serves it as `ui://goscrape/<view>` resources (`text/html;profile=mcp-app`) and links each tool to its view (`_meta.ui.resourceUri`).

## Signing in

The same OAuth 2.1 flow as gowake (`@cloudflare/workers-oauth-provider`, dynamic registration, client ID metadata documents, tokens in a Durable Object), approved by email instead of gowake's phone app:

1. In your AI app, add the connector. The app opens `/authorize` in a browser.
2. The page says which app is asking and for what. Tap **Email me a link** (it asks for your address unless `ALLOWED_EMAILS` holds exactly one). It always answers "If that address can sign in, a link is on its way", so it never reveals who is allowed.
3. The email (Brevo, the website's sender) has a single-use link. Open it on any device; it shows who asked and when. Tap **Allow**. Opening the link alone allows nothing, so a mail scanner that follows links can't approve a stranger's sign-in.
4. The first page notices within 2 s and shows **Continue**. Tap it: a real 303 back to the AI app, which then gets its token.

Links expire with the sign-in after 10 minutes (the OAuth library's consent window). At most 3 emails per address per 15 minutes, 3 per sign-in, 10 per IP per hour and 30 overall per hour, counted whether or not the address is allowed. Only hashes of the emailed tokens are stored. Tokens stay valid while the AI uses them; after 90 idle days it asks again.

## Run it locally

```sh
npm install
cp .dev.vars.example .dev.vars   # fill in; DEV_LOG_LINKS=1 prints sign-in links instead of emailing
npm run dev                      # http://localhost:8790
npm test                         # unit tests, fake database, no network
npm run typecheck
```

`npm run smoke` runs the whole sign-in against the dev server the way an AI app does, then lists the tools. To follow the emailed link too, save the dev server's output and point at it: `npx wrangler dev --port 8790 > dev.log` and `DEV_LOG=dev.log npm run smoke` (at most 3 runs per 15 minutes: the email limit).

## Deploy

Needs the `scrape_jobs` table (`../supabase/migrations/add-scrape-jobs.sql`) and the website running its job runner.

```sh
npx wrangler login
npx wrangler secret put SUPABASE_URL      # the website's value
npx wrangler secret put SUPABASE_KEY      # the website's secret (service) key
npx wrangler secret put ALLOWED_EMAILS    # optional, e.g. you@example.com; unset lets any address in, like the website
npx wrangler secret put BREVO_API_KEY     # the website's
npx wrangler secret put MAIL_FROM         # e.g. noreply@gotrippin.app (a verified Brevo sender)
npm run deploy                            # builds the app page, then wrangler deploy (also creates both Durable Objects, migration v1)
```

`PUBLIC_ORIGIN` in `wrangler.jsonc` must be the address the AI app uses. Either:

- **workers.dev:** set `PUBLIC_ORIGIN` to `https://goscrape-mcp.<your-subdomain>.workers.dev` (printed by the first deploy) and deploy again, or
- **custom domain (set up):** `scrape-mcp.govrse.app`, one level under `govrse.app` like `wake.govrse.app`, so its certificate is covered. Cloudflare creates the DNS record on deploy.

## Add it to your AI

The connector URL is `https://scrape-mcp.govrse.app/mcp`.

- **Claude:** Settings → Connectors → Add custom connector, paste the URL, then Connect and follow the sign-in above. A free Claude plan allows one custom connector. After tool changes, refresh the tool list or start a new chat.
- **Another AI app:** add the host it sends you back to after sign-in (its OAuth redirect address) to `REDIRECT_HOSTS` in `wrangler.jsonc`, deploy, then add the URL in that app. Sign-in refuses apps whose return address isn't listed, so a stranger's app can't collect a token.
