![goscrape: cheapest in-game diamonds](docs/banner.png)

# goscrape

Finds the cheapest in-game currency on Kaleoz. It covers Mobile Legends diamonds and Punishing: Gray Raven rainbow cards,
and ranks every pack by the price of one diamond, card fee included.

**[scrape.govrse.app](https://scrape.govrse.app)** (sign in with an email link). It runs on a free server that sleeps, so
the first load can take about a minute.

- **Website:** React and TypeScript, made for the phone first.
- **Server:** Node.js and Express. Scrapes run on the server as queued jobs, so closing the tab doesn't stop one.
- **Data:** Supabase Postgres. Every scrape saves a snapshot per seller, so you can see what got cheaper or disappeared.
- **AI:** a chat on the website, and an MCP connector with 19 tools for asking Claude the same things.

## How it works

- **Jobs:** the server runs one scrape at a time and writes its progress to the database. If a restart cuts a job short,
  it's queued once more, then marked as failed.
- **Prices:** `checkoutPricing.js` adds the card fee, because the listed price isn't what you pay.
- **Buying plans:** `purchaseCalc.js` finds the cheapest mix of packs for a budget or a target. The AI only asks for it,
  code does the maths.
- **Connector:** `mcp/` is a Cloudflare Worker with OAuth sign-in. It reads the database directly, so it still answers
  while the website sleeps. More in [mcp/README.md](mcp/README.md).

## Tests

```
npm ci
npm test
```

Hosting is described in [DEPLOY.md](DEPLOY.md). goscrape isn't affiliated with Kaleoz.
