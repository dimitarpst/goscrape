// The MCP surface: tool names, input schemas (zod), annotations and the server instructions. Each call builds a fresh
// server for one stateless request, with only the tools the token's scopes allow.
import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import { MAX_BUDGET_CENTS, MAX_TARGET } from "./plans.ts";
import { ToolError, withoutImages, type Tools } from "./tools.ts";
import { appHtml, resourceMeta, toolUi, uiUri, UI_MIME, VIEWS, type View } from "./ui.ts";

export const SCOPES = { read: "goscrape:read", scrape: "goscrape:scrape", manage: "goscrape:manage" } as const;
export const ALL_SCOPES: string[] = Object.values(SCOPES);

export const INSTRUCTIONS = `goscrape compares Kaleoz sellers' top-up offers for two games: Mobile Legends: Bang Bang diamonds (game "130", the default) and Punishing: Gray Raven rainbow cards (game "525"; there the "diamond" fields mean RC).
The number that matters is € per diamond (pricePerDiamond; pricePerUnit in compare_purchase_options): lower is better. Rank and recommend by it, and give the total price too. Prices are the website's checkout estimates with the card fee included.
Every offer has a listingUrl that opens Kaleoz on that exact pack: link each offer you mention as markdown, e.g. [KarirGaming, 706 diamonds](listingUrl). When linkIsStorePage is true the link is the seller's store page, not the pack. appUrl opens the same view on the goscrape website.
Mobile Legends offers have a region: "Global" or "Global 2" (both work on a global account), or a country ("Indonesia", "United States", …) for accounts of that country only; it is also in the name, e.g. "253 + 25 Bonus Diamonds (United States)". Snapshots before 21 Dec 2026 come from Kaleoz's old layout: other names, no region field, dead links, so compare_snapshots across that date shows packs as gone and new rather than price changes.
Answers come from saved scrapes (snapshots): say how old they are (label, createdAt). For fresh prices call scrape. It runs in the background on the website's server, about two minutes for every seller plus ~35 s if that server has to wake, and returns a jobId at once: tell the user it started, then call scrape_status when they ask or after two minutes. Only one scrape runs at a time; asking during one joins it.
The Weekly Diamond Pass is counted as 220 diamonds, but they arrive over 7 days (80 at once, then 20 a day), which is why its € per diamond looks best: say so whenever you name one (they're marked weeklyPass). best_value lists them apart in weeklyPasses; best_for_budget and best_for_target leave them out unless includeWeeklyPass is true.
Cross-seller tools (best_value, compare_purchase_options, best_for_budget, best_for_target) use each seller's latest snapshot and, for Mobile Legends, skip country-only offers (keeping Global and Global 2) and packs over 2000 diamonds, like the website's market page. A pack that only mentions "First Recharge Bonus: +50" is a regular pack: the game adds that bonus on the account's first purchase of the tier.
Offers with oneTimePerAccount ("Limit 1 time / ID", "ONLY ONCE", "1x", "FIRST TOP UP") work once per game account: they use up the game's first top-up bonus of their tier (oneTimeTier: 50, 150, 250 or 500 in Mobile Legends), whichever seller sells them. Say so whenever you name one, and never plan one twice. Tiers the user has used are left out of every tool; when they say they've already bought or used one, call mark_offer_used with its oneTimeTier (they can undo it with unmark_offer_used).
remove_seller also deletes every snapshot of that seller, and delete_snapshot can't be undone: confirm with the user before either.`;

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const GAME = z.enum(["130", "525"]).describe('"130" = Mobile Legends: Bang Bang (diamonds), "525" = Punishing: Gray Raven (rainbow cards). Default "130".');
const SELLER_ID = z.union([z.string().min(1).max(30), z.number().int().nonnegative()]).describe('Kaleoz seller id, e.g. "2382356"');
const SELLER_IDS = z.array(SELLER_ID).min(1).max(20).describe("Only these sellers. Default: every followed seller that has a snapshot for the game.");
const SNAPSHOT_ID = z.number().int().positive();
const ML_FILTERS = {
  applyMlFilters: z.boolean().optional().describe("Mobile Legends only: skip regional-only listings and packs over maxDiamonds, like the website's market page. Default true."),
  maxDiamonds: z.number().int().min(1).max(100_000).optional().describe("Mobile Legends only: largest pack considered when filtering. Default 2000."),
};
const PLAN_FIELDS = {
  gameId: GAME.optional(),
  sellerIds: SELLER_IDS.optional(),
  includeWeeklyPass: z.boolean().optional().describe("Count the Weekly Diamond Pass (220 diamonds, delivered over 7 days). Default false."),
  ...ML_FILTERS,
};

type ToolResult = { content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: boolean };

async function run(task: () => Promise<unknown>): Promise<ToolResult> {
  try {
    const data = withoutImages(await task()) as Record<string, unknown>;
    return { content: [{ type: "text", text: JSON.stringify(data, null, 1) }], structuredContent: data };
  } catch (error) {
    const message = error instanceof ToolError ? error.message : `Something went wrong: ${(error as Error).message}`;
    return { content: [{ type: "text", text: message }], isError: true };
  }
}

export function buildServer(tools: Tools, scopes: readonly string[]): McpServer {
  const mcp = new McpServer({ name: "goscrape", version: "1.0.0" }, { instructions: INSTRUCTIONS });

  // ---------- the app (MCP Apps): one page in the website's look, a view per kind of answer ----------

  for (const view of Object.keys(VIEWS) as View[]) {
    mcp.registerResource(`goscrape-${view}`, uiUri(view), { title: VIEWS[view].title, description: VIEWS[view].description, mimeType: UI_MIME, _meta: resourceMeta() }, (uri) => ({
      contents: [{ uri: uri.href, mimeType: UI_MIME, text: appHtml(view), _meta: resourceMeta() }],
    }));
  }

  // ---------- read (goscrape:read) ----------

  mcp.registerTool("get_overview", {
    _meta: toolUi("overview"),
    title: "Overview",
    description: "Start here: every followed seller with their latest snapshot per game and when they were last scraped, the games, and the scrape that's running now (or the last one).",
    annotations: READ,
  }, () => run(() => tools.get_overview()));

  mcp.registerTool("list_sellers", {
    title: "Followed sellers",
    description: "The Kaleoz sellers goscrape follows, with their store link and goscrape page.",
    annotations: READ,
  }, () => run(() => tools.list_sellers()));

  mcp.registerTool("list_snapshots", {
    title: "A seller's snapshots",
    description: "A seller's saved scrapes (snapshots), newest first, optionally for one game.",
    inputSchema: z.object({
      sellerId: SELLER_ID,
      gameId: GAME.optional(),
      limit: z.number().int().min(1).max(200).optional().describe("Most to return (default 50)."),
    }),
    annotations: READ,
  }, (args) => run(() => tools.list_snapshots(args)));

  mcp.registerTool("get_snapshot", {
    _meta: toolUi("snapshot"),
    title: "Snapshot's best deals",
    description: "One snapshot's best offers by € per diamond, with links. Pass snapshotId, or sellerId (and gameId) for that seller's latest. For Mobile Legends, country-only offers are left out unless includeRegional is true.",
    inputSchema: z.object({
      snapshotId: SNAPSHOT_ID.optional(),
      sellerId: SELLER_ID.optional(),
      gameId: GAME.optional(),
      topDeals: z.number().int().min(1).max(30).optional().describe("How many offers (default 15)."),
      includeRegional: z.boolean().optional().describe("Mobile Legends only: also list offers for one country's accounts (Indonesia, United States, …). Default false."),
    }),
    annotations: READ,
  }, (args) => run(() => tools.get_snapshot(args)));

  mcp.registerTool("compare_snapshots", {
    title: "Price changes between snapshots",
    description: "Then versus now for each pack: price, € per diamond and its change in %. Pass thenSnapshotId and nowSnapshotId, or just sellerId (and gameId) to compare that seller's two latest. Also lists packs that appeared or disappeared.",
    inputSchema: z.object({
      thenSnapshotId: SNAPSHOT_ID.optional().describe("The older snapshot"),
      nowSnapshotId: SNAPSHOT_ID.optional().describe("The newer snapshot"),
      sellerId: SELLER_ID.optional(),
      gameId: GAME.optional(),
      top: z.number().int().min(1).max(30).optional().describe("How many of the biggest moves each way (default 15)."),
      allPacks: z.boolean().optional().describe("Also return every matched pack, by size."),
    }),
    annotations: READ,
  }, (args) => run(() => tools.compare_snapshots(args)));

  mcp.registerTool("best_value", {
    _meta: toolUi("market"),
    title: "Best value across sellers",
    description: "Who is cheapest: each seller's latest snapshot side by side. The best € per diamond among packs that arrive at once (bestOverall, topDeals), the Weekly Diamond Passes apart (weeklyPasses), for every pack size the best seller with the others' prices, and bundles without a diamond count matched by name and compared by price.",
    inputSchema: z.object({
      gameId: GAME.optional(),
      sellerIds: SELLER_IDS.optional(),
      top: z.number().int().min(1).max(30).optional().describe("How many top offers (default 10)."),
      ...ML_FILTERS,
    }),
    annotations: READ,
  }, (args) => run(() => tools.best_value(args)));

  mcp.registerTool("compare_purchase_options", {
    title: "Compare ways to buy",
    description: "Prices buying strategies with real listings, e.g. one 600 RC pack versus 119 + 71 + 28 RC: total cost and € per unit per seller, the cheapest seller for each, and which strategy wins.",
    inputSchema: z.object({
      gameId: GAME.optional(),
      sellerIds: SELLER_IDS.optional(),
      strategies: z.array(z.object({
        label: z.string().max(80).optional().describe("e.g. \"600 RC single pack\""),
        packs: z.array(z.number().int().positive()).min(1).max(20).describe("Pack sizes to buy, e.g. [600] or [119, 71, 28]"),
      })).min(1).max(10),
    }),
    annotations: READ,
  }, (args) => run(() => tools.compare_purchase_options(args)));

  mcp.registerTool("best_for_budget", {
    _meta: toolUi("plan"),
    title: "Most diamonds for a budget",
    description: "The most diamonds for at most budget €, combining any packs (each as often as needed). Exact, not a guess. Gives the best mix across sellers and the best plan from a single seller (one order), with links for each pack.",
    inputSchema: z.object({ budget: z.number().positive().max(MAX_BUDGET_CENTS / 100).describe("Euros, e.g. 25"), ...PLAN_FIELDS }),
    annotations: READ,
  }, (args) => run(() => tools.best_for_budget(args)));

  mcp.registerTool("best_for_target", {
    _meta: toolUi("plan"),
    title: "Cheapest way to a number of diamonds",
    description: "The cheapest combination of packs giving at least diamonds (or RC). Exact. Gives the best mix across sellers and the best plan from a single seller, with links for each pack.",
    inputSchema: z.object({ diamonds: z.number().int().positive().max(MAX_TARGET).describe("At least this many"), ...PLAN_FIELDS }),
    annotations: READ,
  }, (args) => run(() => tools.best_for_target(args)));

  mcp.registerTool("price_history", {
    title: "Price history of a pack",
    description: "€ per diamond over time for one pack size at one seller, across that seller's snapshots: every point, the lowest and highest, and the change since the first and since the previous.",
    inputSchema: z.object({
      sellerId: SELLER_ID,
      quantity: z.number().int().positive().describe("Pack size in diamonds (or RC), e.g. 514"),
      gameId: GAME.optional(),
      limit: z.number().int().min(2).max(60).optional().describe("How many recent snapshots to look at (default 30, at most 60)."),
    }),
    annotations: READ,
  }, (args) => run(() => tools.price_history(args)));

  mcp.registerTool("list_used_offers", {
    title: "Used one-time offers",
    description: "The first top-up tiers the user has marked used. One-time offers on them are hidden from every tool and from the website.",
    inputSchema: z.object({ gameId: GAME.optional() }),
    annotations: READ,
  }, (args) => run(() => tools.list_used_offers(args)));

  mcp.registerTool("scrape_status", {
    _meta: toolUi("scrape"),
    title: "Scrape progress",
    description: "A scrape's progress: per seller, waiting / page x of y / done with n listings / failed, and overall pages. Without jobId: the running scrape, else the last one. A queued scrape also nudges the website server awake.",
    inputSchema: z.object({
      jobId: z.number().int().positive().optional(),
      gameId: GAME.optional().describe("Without jobId and nothing running: the last scrape of this game."),
    }),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, (args) => run(() => tools.scrape_status(args)));

  // ---------- scrape (goscrape:scrape) ----------

  if (scopes.includes(SCOPES.scrape)) {
    mcp.registerTool("scrape", {
      _meta: toolUi("scrape"),
      title: "Scrape fresh prices",
      description: "Starts a fresh scrape of all followed sellers, or the ones given, for one game. A scrape of all of them also looks through Kaleoz's marketplace for sellers not followed yet and follows them (removed ones stay removed). Returns at once with a jobId; a scrape of every seller takes about two minutes, plus ~35 s if the website server has to wake. Follow it with scrape_status. Only one runs at a time: during one, this returns that one (joined: true).",
      inputSchema: z.object({
        sellers: z.union([z.literal("all"), SELLER_IDS]).optional().describe('"all" (default) or a list of followed seller ids'),
        game: GAME.optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, (args) => run(() => tools.scrape(args)));

    mcp.registerTool("stop_scrape", {
      title: "Stop a scrape",
      description: "Stops a queued or running scrape. Sellers already finished keep their new snapshots.",
      inputSchema: z.object({ jobId: z.number().int().positive() }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, (args) => run(() => tools.stop_scrape(args)));
  }

  // ---------- manage (goscrape:manage) ----------

  if (scopes.includes(SCOPES.manage)) {
    mcp.registerTool("add_seller", {
      title: "Follow a seller",
      description: "Follows a Kaleoz seller by id (the seller_id in their store link). Reads the store's name from Kaleoz unless name is given. Scrape it afterwards to get prices.",
      inputSchema: z.object({ sellerId: SELLER_ID, name: z.string().min(1).max(80).optional() }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, (args) => run(() => tools.add_seller(args)));

    mcp.registerTool("remove_seller", {
      title: "Unfollow a seller",
      description: "Stops following a seller and deletes all of its snapshots. Can't be undone: confirm with the user first.",
      inputSchema: z.object({ sellerId: SELLER_ID }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    }, (args) => run(() => tools.remove_seller(args)));

    mcp.registerTool("mark_offer_used", {
      title: "Mark a one-time offer used",
      description: "The user has already bought or used a one-time offer (oneTimePerAccount): hides every one-time offer on its first top-up tier, from every seller, here and on the website. Pass its oneTimeTier as tier, or its itemName as listingName.",
      inputSchema: z.object({
        tier: z.number().int().positive().max(100_000).optional().describe("The offer's oneTimeTier, e.g. 500 for \"500 + 500 Diamonds (Limit 1 time / ID)\""),
        listingName: z.string().max(200).optional().describe("The offer's itemName, when tier isn't known"),
        quantity: z.number().int().positive().optional().describe("The offer's quantity, with listingName"),
        seller: z.string().max(80).optional().describe("Who sold it, to remember where it was marked"),
        gameId: GAME.optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, (args) => run(() => tools.mark_offer_used(args)));

    mcp.registerTool("unmark_offer_used", {
      title: "Show a one-time tier again",
      description: "Undoes mark_offer_used for one tier, e.g. after the game resets its first top-up bonus.",
      inputSchema: z.object({ tier: z.number().int().positive().max(100_000), gameId: GAME.optional() }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, (args) => run(() => tools.unmark_offer_used(args)));

    mcp.registerTool("delete_snapshot", {
      title: "Delete a snapshot",
      description: "Deletes one saved scrape. Can't be undone: confirm with the user first.",
      inputSchema: z.object({ snapshotId: SNAPSHOT_ID }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    }, (args) => run(() => tools.delete_snapshot(args)));
  }

  return mcp;
}
