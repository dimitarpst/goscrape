// What each tool does, apart from MCP: plain functions over the data layer, so tests can run them against a fake
// database. The comparing and pricing is the website's own code (../comparison.js, ../filters.js, ../purchaseCalc.js,
// ../scrapeJobs.js), imported as is, so the AI and the website always agree.
import {
  buildComparison,
  buildComparisonSummary,
  buildCrossSellerComparison,
  dedupeByKey,
  flattenCrossSellerListings,
  sortByPpd,
} from "../../comparison.js";
import { filterGlobalItems, isWeeklyDiamondPass, ML_DEFAULT_MAX_DIAMONDS, oneTimeTier, prepareItemsForCompare, tagOneTimeItems, withoutUsedOneTime } from "../../filters.js";
import { comparePurchaseOptions } from "../../purchaseCalc.js";
import { GAME_NAMES, initialProgress } from "../../scrapeJobs.js";
import type { Data, Item, JobSellerProgress, ScrapeJob, Snapshot, SnapshotSummary, UsedOffer } from "./data.ts";
import { cheapestForTarget, MAX_BUDGET_CENTS, MAX_TARGET, mostForBudget, type Pack, type Plan } from "./plans.ts";

/** A problem with the call itself (unknown id, nothing to compare): goes back to the AI as a tool error to fix. */
export class ToolError extends Error {}

export interface ToolDeps {
  data: Data;
  /** The website, for absolute links to its pages. */
  siteUrl: string;
  /** Wakes the website on Render (GET /healthz) without waiting for it. */
  wakeRender: () => void;
  /** The store's name from its Kaleoz page, or null when it can't be read. */
  fetchSellerName: (sellerId: string) => Promise<string | null>;
  /** Who's signed in: the one-time offers they've marked used are left out of every answer. */
  email?: string | null;
  now?: () => number;
}

export type GameId = "130" | "525";
type SellerArg = string | number;

const GAMES = GAME_NAMES as Record<string, string>;
const UNITS: Record<string, string> = { "130": "diamonds", "525": "rainbow cards (RC)" };
const KALEOZ = "https://www.kaleoz.com";
const QUEUED_WAKE_MS = 90_000;

export const storeUrl = (sellerId: string) => `${KALEOZ}/seller/${encodeURIComponent(sellerId)}`;

function gameInfo(gameId: string, gameName?: string | null) {
  return { gameId, gameName: gameName ?? GAMES[gameId] ?? null, unit: UNITS[gameId] ?? "units" };
}

function number(value: unknown, digits: number): number | null {
  const n = Number.parseFloat(String(value));
  return Number.isFinite(n) ? Number(n.toFixed(digits)) : null;
}
const money = (value: unknown) => number(value, 2);
const perUnit = (value: unknown) => number(value, 6);
const pct = (value: unknown) => (value === "N/A" ? null : number(value, 2));
function whole(value: unknown): number | null {
  const n = Number.parseInt(String(value), 10);
  return Number.isFinite(n) ? n : null;
}
function clamp(value: number | undefined, min: number, max: number, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(Math.max(Math.trunc(value), min), max);
}
const idOf = (value: SellerArg) => String(value).trim();
function idsOf(values?: SellerArg[]): string[] | undefined {
  if (!values?.length) return undefined;
  return [...new Set(values.map(idOf).filter(Boolean))];
}

/**
 * Every offer gets a link: its own pack, or the seller's store page when the scrape didn't catch one. Links from before
 * Kaleoz's December 2026 redesign (/buy/<game>/<id>) only land on the game's category page now, so they count as none.
 */
function link(listingUrl: string | null | undefined, sellerId: string) {
  return listingUrl && !/kaleoz\.com\/buy\//.test(listingUrl)
    ? { listingUrl }
    : { listingUrl: storeUrl(sellerId), linkIsStorePage: true as const };
}

/** The pack's region (Mobile Legends scrapes since December 2026): "Global", "Global 2", "Indonesia", … */
function regionOf(item: { region?: string | null }) {
  return item.region ? { region: item.region } : {};
}

/** Marks an offer that works once per game account, with the first top-up tier it uses up. */
function oneTime(tier: number | null | undefined) {
  return tier ? { oneTimePerAccount: true as const, oneTimeTier: tier } : {};
}

/** Marks a Weekly Diamond Pass: counted as 220 diamonds, but they arrive over 7 days. */
function weekly(item: { itemName: string }) {
  return isWeeklyPass(item) ? { weeklyPass: true as const } : {};
}

function itemOffer(item: Item, sellerId: string) {
  return {
    itemName: item.itemName,
    quantity: whole(item.diamonds),
    price: money(item.price),
    listedPrice: money(item.listedPrice),
    pricePerDiamond: perUnit(item.pricePerDiamond),
    ...regionOf(item),
    ...weekly(item),
    ...oneTime(item.oneTimeTier),
    ...link(item.listingUrl, sellerId),
  };
}

/** What every cross-seller answer says about the one-time tiers left out. */
function usedNote(used: UsedOffer[]): string[] {
  if (used.length === 0) return [];
  return [`One-time offers on first top-up tiers the user has used (${used.map((u) => u.tier).join(", ")}) are left out. unmark_offer_used shows a tier again.`];
}

const isWeeklyPass = (item: { itemName: string }) => isWeeklyDiamondPass(item.itemName);

const WEEKLY_PASS_NOTE =
  "Weekly Diamond Passes are listed apart in weeklyPasses (and marked weeklyPass): each is counted as 220 diamonds, but they arrive over 7 days (80 at once, then 20 a day). bestOverall and topDeals are packs that arrive at once.";

/**
 * One name for an offer without a diamond count, however each seller words it, without the game, region or server:
 * "Weekly Elite Bundle Mobile Legend - Global (NO MY,SG,PH,ID)", "WEEKLY ELITE BUNDLE MOBILE LEGEND" and
 * "Weekly Elite Bundle -SERVER" are all "Weekly Elite Bundle".
 */
export function offerName(itemName: string): string {
  const words = itemName
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/\b(?:mobile\s*legends?(?:\s*:?\s*bang\s*bang)?|mlbb|global|gl|server|uid|open\s*24\s*hours?)\b/gi, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    // Shouted words are set in title case; short ones (RC, VIP) stay as written.
    .map((w) => (w.length > 3 && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w));
  return words.length ? words.join(" ") : itemName.trim();
}

/** Offers without a diamond count (bundles), matched across sellers by offerName and compared by price. */
function bundlesOf(rows: CrossRow[], names: Map<string, string>) {
  const groups = new Map<string, { name: string; bySeller: Map<string, CrossListing> }>();
  for (const row of rows) {
    for (const [sellerId, listing] of Object.entries(row.bySeller)) {
      if (!listing) continue;
      const name = offerName(listing.itemName);
      const group = groups.get(name.toLowerCase()) ?? { name, bySeller: new Map<string, CrossListing>() };
      groups.set(name.toLowerCase(), group);
      const held = group.bySeller.get(sellerId);
      if (!held || (money(listing.price) ?? Infinity) < (money(held.price) ?? Infinity)) group.bySeller.set(sellerId, listing);
    }
  }
  return [...groups.values()]
    .map(({ name, bySeller }) => {
      const offers = [...bySeller]
        .map(([sellerId, listing]) => ({
          seller: names.get(sellerId) ?? sellerId,
          sellerId,
          itemName: listing.itemName,
          price: money(listing.price),
          ...link(listing.listingUrl, sellerId),
        }))
        .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
      return { name, sellerCount: offers.length, best: offers[0], others: offers.slice(1) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Pictures mean nothing to the model; links do. Removes every imageUrl, however deep. */
export function withoutImages<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutImages) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).filter(([key]) => key !== "imageUrl").map(([key, v]) => [key, withoutImages(v)]),
    ) as T;
  }
  return value;
}

// The shapes the shared website code returns (it's plain JavaScript).
interface CrossListing { price: string; pricePerUnit: string; quantity: string; itemName: string; listingUrl: string | null; oneTimeTier?: number | null }
interface CrossRow { matchKey: string; quantity: string; bySeller: Record<string, CrossListing | null>; sellerCount: number; spreadPct: string }
interface FlatListing extends CrossListing { sellerId: string; sellerName: string; exclusive: boolean }
interface ChangeRow {
  itemName: string;
  snapshot1Price: string;
  snapshot2Price: string;
  priceChange: string;
  snapshot1Diamonds: string;
  snapshot2Diamonds: string;
  snapshot1PPD: string;
  snapshot2PPD: string;
  ppdChange: string;
  listingUrl: string | null;
}
interface Strategy { label?: string; packs: number[] }
interface PurchaseLine { quantity: number; price: string; pricePerUnit: string; itemName: string }
interface PurchaseOption { sellerId: string; sellerName: string; breakdown: PurchaseLine[] }
interface PurchaseResult {
  gameId: string;
  sellers: { sellerId: string; sellerName: string }[];
  strategies: { label: string; packs: number[]; options: PurchaseOption[]; cheapest: (PurchaseOption & { totalPrice: string; avgPricePerUnit: string | null }) | null; unavailableOn: string[] }[];
  recommendation: unknown;
}

function sellerLine(s: JobSellerProgress): string {
  switch (s.status) {
    case "waiting": return "waiting";
    case "scraping": return `page ${s.page} of ${s.totalPages ?? "?"}, ${s.items} listings so far`;
    case "saving": return `saving ${s.items} listings`;
    case "done": return `done, ${s.items} listings (snapshot ${s.snapshotId})`;
    case "empty": return s.closed ? "store closed on Kaleoz right now, nothing can be bought" : "no listings for this game";
    case "failed": return `failed: ${s.error ?? "unknown error"}`;
    case "stopped": return "stopped";
    default: return s.status;
  }
}

function jobView(job: ScrapeJob) {
  const progress = job.progress ?? {};
  const pagesDone = progress.pagesDone ?? 0;
  const pagesTotal = progress.pagesTotal ?? 0;
  return {
    jobId: job.id,
    status: job.status,
    ...gameInfo(String(job.gameId)),
    requestedBy: job.requestedBy,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    error: job.error,
    pagesDone,
    pagesTotal,
    percent: job.status === "done" ? 100 : pagesTotal > 0 ? Math.round((pagesDone / pagesTotal) * 100) : 0,
    sellers: (progress.sellers ?? []).map((s) => ({
      sellerId: s.sellerId,
      name: s.name,
      status: s.status,
      progress: sellerLine(s),
      listings: s.items,
      snapshotId: s.snapshotId,
      ...(s.isNew ? { isNew: true } : {}),
      ...(s.closed ? { closed: true } : {}),
    })),
  };
}

function statusHint(job: ScrapeJob, now: number): string {
  const sellers = job.progress?.sellers ?? [];
  switch (job.status) {
    case "queued": {
      const waited = Math.max(0, Math.round((now - Date.parse(job.createdAt)) / 1000));
      return waited * 1000 < QUEUED_WAKE_MS
        ? `Queued ${waited} s ago. The website server is waking up (about 35 s), then it starts. Check again in about a minute.`
        : `Still queued after ${waited} s. This call pinged the website server again; if it stays queued for a few more minutes, opening the website once wakes it.`;
    }
    case "running": {
      const current = sellers.find((s) => s.status === "scraping" || s.status === "saving");
      const at = current ? ` Now: ${current.name}, ${sellerLine(current)}.` : "";
      return `Running.${at} Check again in about 30 s.`;
    }
    case "done": {
      const saved = sellers.filter((s) => s.status === "done");
      const failed = sellers.filter((s) => s.status === "failed");
      const found = sellers.filter((s) => s.isNew).map((s) => s.name);
      return `Finished: ${saved.length} of ${sellers.length} sellers saved${failed.length ? `, ${failed.length} failed` : ""}.${found.length ? ` New sellers found on Kaleoz and now followed: ${found.join(", ")}.` : ""} best_value and get_snapshot now show the new prices.`;
    }
    case "failed":
      return `Failed: ${job.error ?? "every seller failed"}. Try scrape again.`;
    default:
      return "Stopped. Sellers finished before the stop keep their new snapshots.";
  }
}

export function createTools(deps: ToolDeps) {
  const { data } = deps;
  const now = deps.now ?? Date.now;
  const site = (path: string) => `${deps.siteUrl.replace(/\/$/, "")}${path}`;
  const signedIn = () => {
    if (!deps.email) throw new ToolError("This connection has no signed-in email, so it can't remember used offers. Reconnect goscrape.");
    return deps.email;
  };
  const sellerPage = (sellerId: string, gameId?: string) => site(`/seller/${encodeURIComponent(sellerId)}${gameId ? `?gameId=${gameId}` : ""}`);
  const marketPage = (gameId: string, sellerIds: string[]) => site(`/market?gameId=${gameId}${sellerIds.length ? `&sellers=${sellerIds.join(",")}` : ""}`);
  const sellerView = (s: { sellerId: string; name: string; addedAt: string }) => ({
    sellerId: s.sellerId,
    name: s.name,
    addedAt: s.addedAt,
    storeUrl: storeUrl(s.sellerId),
    appUrl: sellerPage(s.sellerId),
  });

  /** Each seller's latest snapshot for a game, its items through the website's market filters, without the one-time
   *  offers this person has used. */
  async function latestFor(gameId: string, sellerIds: string[] | undefined, filters: { applyMlFilters?: boolean; maxDiamonds?: number } = {}) {
    const [latest, used] = await Promise.all([data.latestSnapshotsForGame(gameId, sellerIds), data.listUsedOffers(deps.email ?? null, gameId)]);
    const usedTiers = used.map((u) => u.tier);
    const sellerSnapshots = latest.map(({ sellerId, sellerName, snapshot }) => ({
      sellerId,
      sellerName,
      snapshotId: snapshot.id,
      snapshotLabel: snapshot.label,
      createdAt: snapshot.createdAt,
      gameName: snapshot.gameName,
      items: prepareItemsForCompare(snapshot.items, gameId, { ...filters, usedTiers }) as Item[],
    }));
    const missing = (sellerIds ?? []).filter((id) => !latest.some((entry) => entry.sellerId === id));
    return { sellerSnapshots, missing, used };
  }

  type Offer = { sellerId: string; seller: string; item: Item };

  /** Every buyable pack, per seller, for the budget and target planners. */
  async function packsFor(args: PlanArgs) {
    const gameId = args.gameId ?? "130";
    const { sellerSnapshots, missing, used } = await latestFor(gameId, idsOf(args.sellerIds), {
      applyMlFilters: args.applyMlFilters ?? true,
      maxDiamonds: args.maxDiamonds ?? ML_DEFAULT_MAX_DIAMONDS,
    });
    let weeklyPassLeftOut = false;
    let oneTimeOffered = false;
    const sellers = sellerSnapshots.map((entry) => {
      const packs: Pack<Offer>[] = [];
      // Repeatable packs: the cheapest listing of each size. One-time packs all stay, each its tier's, at most one per plan.
      const repeatable = (dedupeByKey(entry.items.filter((item) => !item.oneTimeTier), gameId) as Map<string, Item>).values();
      for (const item of [...repeatable, ...entry.items.filter((item) => item.oneTimeTier)]) {
        const quantity = whole(item.diamonds);
        const price = Number.parseFloat(item.price);
        if (!quantity || quantity <= 0 || !Number.isFinite(price) || price <= 0) continue;
        if (!args.includeWeeklyPass && isWeeklyPass(item)) {
          weeklyPassLeftOut = true;
          continue;
        }
        if (item.oneTimeTier) oneTimeOffered = true;
        packs.push({
          quantity,
          cents: Math.round(price * 100),
          offer: { sellerId: entry.sellerId, seller: entry.sellerName, item },
          ...(item.oneTimeTier ? { once: String(item.oneTimeTier) } : {}),
        });
      }
      return { entry, packs };
    });
    const notes = [
      "Prices are the website's per-pack checkout estimates (card fee included); packs from different sellers are separate orders.",
      ...((args.applyMlFilters ?? true) && gameId === "130"
        ? [`Regional-only listings and packs over ${args.maxDiamonds ?? ML_DEFAULT_MAX_DIAMONDS} diamonds are left out, as on the website's market page.`]
        : []),
      ...(weeklyPassLeftOut ? ["The Weekly Diamond Pass is left out: its 220 diamonds arrive over 7 days. Pass includeWeeklyPass: true to count it."] : []),
      ...(oneTimeOffered ? ["Packs marked oneTimePerAccount work once per game account: a plan takes each at most once, and at most one per first top-up tier (oneTimeTier). If the user has already used that tier, call mark_offer_used and plan again."] : []),
      ...usedNote(used),
    ];
    return {
      gameId,
      sellers,
      missing,
      notes,
      snapshots: sellerSnapshots.map((s) => ({ seller: s.sellerName, sellerId: s.sellerId, snapshotId: s.snapshotId, label: s.snapshotLabel, createdAt: s.createdAt })),
    };
  }

  function planView(plan: Plan<Offer>, budgetCents?: number) {
    return {
      diamonds: plan.quantity,
      totalPrice: plan.cents / 100,
      pricePerDiamond: Number((plan.cents / 100 / plan.quantity).toFixed(6)),
      ...(budgetCents === undefined ? {} : { leftover: (budgetCents - plan.cents) / 100 }),
      packCount: plan.picks.reduce((sum, pick) => sum + pick.count, 0),
      sellers: [...new Set(plan.picks.map((pick) => pick.pack.offer.seller))],
      packs: plan.picks.map(({ pack, count }) => ({
        count,
        quantity: pack.quantity,
        seller: pack.offer.seller,
        sellerId: pack.offer.sellerId,
        unitPrice: pack.cents / 100,
        subtotal: (pack.cents * count) / 100,
        pricePerDiamond: perUnit(pack.offer.item.pricePerDiamond),
        itemName: pack.offer.item.itemName,
        ...oneTime(pack.offer.item.oneTimeTier),
        ...link(pack.offer.item.listingUrl, pack.offer.sellerId),
      })),
    };
  }

  /** The mixed plan across sellers, and each seller's own plan; the best single-seller one is called out. */
  async function plan(args: PlanArgs, solve: (packs: Pack<Offer>[]) => Plan<Offer> | null, better: (a: Plan<Offer>, b: Plan<Offer>) => boolean, budgetCents?: number) {
    const found = await packsFor(args);
    if (found.sellers.length === 0) {
      throw new ToolError(`No ${GAMES[found.gameId] ?? found.gameId} snapshots${found.missing.length ? ` for ${found.missing.join(", ")}` : ""}. Start one with scrape.`);
    }
    const mixed = solve(found.sellers.flatMap((s) => s.packs));
    const perSeller = found.sellers
      .map((s) => ({ seller: s.entry.sellerName, sellerId: s.entry.sellerId, plan: solve(s.packs) }))
      .filter((s): s is { seller: string; sellerId: string; plan: Plan<Offer> } => s.plan !== null);
    const ranked = [...perSeller].sort((a, b) => (better(a.plan, b.plan) ? -1 : better(b.plan, a.plan) ? 1 : 0));
    const cheapestPack = Math.min(...found.sellers.flatMap((s) => s.packs.map((p) => p.cents)));
    return {
      ...gameInfo(found.gameId),
      best: mixed ? planView(mixed, budgetCents) : null,
      bestFromOneSeller: ranked[0] ? { seller: ranked[0].seller, sellerId: ranked[0].sellerId, ...planView(ranked[0].plan, budgetCents) } : null,
      perSeller: ranked.map((s) => ({ seller: s.seller, sellerId: s.sellerId, diamonds: s.plan.quantity, totalPrice: s.plan.cents / 100, pricePerDiamond: Number((s.plan.cents / 100 / s.plan.quantity).toFixed(6)) })),
      ...(mixed ? {} : { message: Number.isFinite(cheapestPack) ? `Not possible: the cheapest pack costs €${(cheapestPack / 100).toFixed(2)}.` : "No packs with a price to plan with." }),
      snapshots: found.snapshots,
      missing: found.missing,
      notes: found.notes,
    };
  }

  return {
    async get_overview() {
      const [sellers, snapshots, active, latest] = await Promise.all([
        data.listSellers(),
        data.listAllSnapshots(),
        data.findActiveScrapeJob(),
        data.latestScrapeJob(),
      ]);
      const bySeller = new Map<string, SnapshotSummary[]>();
      for (const s of snapshots) {
        if (!bySeller.has(s.sellerId)) bySeller.set(s.sellerId, []);
        bySeller.get(s.sellerId)!.push(s);
      }
      return {
        games: Object.keys(GAMES).map((id) => gameInfo(id)),
        sellerCount: sellers.length,
        sellers: sellers.map((seller) => {
          const own = bySeller.get(seller.sellerId) ?? [];
          const games = new Map<string, { gameId: string; gameName: string | null; snapshotCount: number; latestSnapshot: { snapshotId: number; label: string; createdAt: string } }>();
          for (const s of own) {
            const game = games.get(s.gameId) ?? { ...gameInfo(s.gameId, s.gameName), snapshotCount: 0, latestSnapshot: { snapshotId: s.id, label: s.label, createdAt: s.createdAt } };
            game.snapshotCount += 1;
            games.set(s.gameId, game);
          }
          return {
            ...sellerView(seller),
            lastScrape: own[0] ? { snapshotId: own[0].id, gameId: own[0].gameId, label: own[0].label, createdAt: own[0].createdAt } : null,
            totalSnapshots: own.length,
            games: [...games.values()],
          };
        }),
        scrape: active ? { active: jobView(active) } : { active: null, last: latest ? jobView(latest) : null },
        website: site("/"),
      };
    },

    async list_sellers() {
      const sellers = await data.listSellers();
      return { count: sellers.length, sellers: sellers.map(sellerView) };
    },

    async list_snapshots(args: { sellerId: SellerArg; gameId?: GameId; limit?: number }) {
      const sellerId = idOf(args.sellerId);
      const [seller, list] = await Promise.all([data.getSeller(sellerId), data.listSnapshots(sellerId, args.gameId)]);
      if (!seller && list.length === 0) throw new ToolError(`${sellerId} isn't a followed seller and has no snapshots. list_sellers shows the followed ones.`);
      const cap = clamp(args.limit, 1, 200, 50);
      return {
        sellerId,
        seller: seller?.name ?? null,
        ...(args.gameId ? gameInfo(args.gameId) : {}),
        total: list.length,
        snapshots: list.slice(0, cap).map((s) => ({
          snapshotId: s.id,
          ...gameInfo(s.gameId, s.gameName),
          label: s.label,
          createdAt: s.createdAt,
          appUrl: site(`/seller/${encodeURIComponent(sellerId)}?gameId=${s.gameId}&snapshot=${s.id}`),
        })),
      };
    },

    async get_snapshot(args: { snapshotId?: number; sellerId?: SellerArg; gameId?: GameId; topDeals?: number; includeRegional?: boolean }) {
      let snapshot: Snapshot | null = null;
      if (args.snapshotId !== undefined) {
        snapshot = await data.getSnapshot(args.snapshotId);
        if (!snapshot) throw new ToolError(`Snapshot ${args.snapshotId} not found. list_snapshots shows a seller's.`);
      } else if (args.sellerId !== undefined) {
        const sellerId = idOf(args.sellerId);
        const gameId = args.gameId ?? "130";
        const [latest] = await data.listSnapshots(sellerId, gameId);
        if (!latest) throw new ToolError(`Seller ${sellerId} has no ${GAMES[gameId]} snapshots yet. Start one with scrape.`);
        snapshot = await data.getSnapshot(latest.id);
        if (!snapshot) throw new ToolError(`Snapshot ${latest.id} could not be loaded.`);
      } else {
        throw new ToolError("Pass snapshotId, or sellerId (and gameId) for that seller's latest snapshot.");
      }
      const [seller, used] = await Promise.all([data.getSeller(snapshot.sellerId), data.listUsedOffers(deps.email ?? null, snapshot.gameId)]);
      const top = clamp(args.topDeals, 1, 30, 15);
      const unused = withoutUsedOneTime(snapshot.items, snapshot.gameId, used.map((u) => u.tier)) as Item[];
      const hiddenUsed = snapshot.items.length - unused.length;
      // Country-only offers (Indonesia, United States, …) are most of some sellers' listings since Kaleoz's redesign.
      const regionalLeftOut = snapshot.gameId === "130" && !args.includeRegional;
      const shown = regionalLeftOut ? (filterGlobalItems(unused) as Item[]) : unused;
      const items = sortByPpd(tagOneTimeItems(shown, snapshot.gameId)) as Item[];
      // As in best_value: a pack that arrives at once, up to 2,000 diamonds. Passes and huge packs often top the list.
      const best = items.find((item) => Number(item.pricePerDiamond) > 0 && !isWeeklyDiamondPass(item.itemName) && (snapshot.gameId !== "130" || Number(item.diamonds) <= ML_DEFAULT_MAX_DIAMONDS));
      const regionalHidden = unused.length - shown.length;
      const notes = [
        ...(regionalHidden > 0 ? [`${regionalHidden} offers for one country's accounts are left out; pass includeRegional: true to see them.`] : []),
        ...(hiddenUsed > 0 ? usedNote(used) : []),
      ];
      return {
        snapshotId: snapshot.id,
        seller: seller?.name ?? null,
        sellerId: snapshot.sellerId,
        ...gameInfo(snapshot.gameId, snapshot.gameName),
        label: snapshot.label,
        createdAt: snapshot.createdAt,
        itemCount: snapshot.items.length,
        bestOverall: best ? itemOffer(best, snapshot.sellerId) : null,
        topDeals: items.slice(0, top).map((item) => itemOffer(item, snapshot.sellerId)),
        ...(hiddenUsed > 0 ? { hiddenUsedOneTime: hiddenUsed } : {}),
        ...(regionalHidden > 0 ? { hiddenRegional: regionalHidden } : {}),
        ...(notes.length ? { notes } : {}),
        appUrl: site(`/seller/${encodeURIComponent(snapshot.sellerId)}?gameId=${snapshot.gameId}&snapshot=${snapshot.id}`),
      };
    },

    async compare_snapshots(args: { thenSnapshotId?: number; nowSnapshotId?: number; sellerId?: SellerArg; gameId?: GameId; top?: number; allPacks?: boolean }) {
      let then: Snapshot | null;
      let now: Snapshot | null;
      if (args.thenSnapshotId !== undefined && args.nowSnapshotId !== undefined) {
        [then, now] = await Promise.all([data.getSnapshot(args.thenSnapshotId), data.getSnapshot(args.nowSnapshotId)]);
        if (!then) throw new ToolError(`Snapshot ${args.thenSnapshotId} not found.`);
        if (!now) throw new ToolError(`Snapshot ${args.nowSnapshotId} not found.`);
      } else if (args.sellerId !== undefined && args.thenSnapshotId === undefined && args.nowSnapshotId === undefined) {
        const sellerId = idOf(args.sellerId);
        const list = await data.listSnapshots(sellerId, args.gameId ?? "130");
        if (list.length < 2) throw new ToolError(`Seller ${sellerId} has ${list.length} ${GAMES[args.gameId ?? "130"]} snapshot(s); comparing needs two.`);
        [now, then] = await data.getSnapshots([list[0].id, list[1].id]);
        if (!now || !then) throw new ToolError("The two latest snapshots could not be loaded.");
      } else {
        throw new ToolError("Pass thenSnapshotId and nowSnapshotId, or just sellerId (and gameId) to compare its two latest snapshots.");
      }
      const gameId = now.gameId || then.gameId;
      const rows = buildComparison(then.items, now.items, gameId) as ChangeRow[];
      const summary = buildComparisonSummary(rows) as { total: number; ppdImproved: number; ppdWorse: number; ppdSame: number; avgPpdChange: number | null };
      const cap = clamp(args.top, 1, 30, 15);
      const sellerId = now.sellerId;
      const view = (r: ChangeRow) => ({
        itemName: r.itemName,
        quantity: whole(r.snapshot2Diamonds),
        then: { price: money(r.snapshot1Price), pricePerDiamond: perUnit(r.snapshot1PPD) },
        now: { price: money(r.snapshot2Price), pricePerDiamond: perUnit(r.snapshot2PPD) },
        pricePerDiamondChangePct: pct(r.ppdChange),
        priceChangePct: pct(r.priceChange),
        ...link(r.listingUrl, sellerId),
      });
      const thenPacks = dedupeByKey(then.items, gameId) as Map<string, Item>;
      const nowPacks = dedupeByKey(now.items, gameId) as Map<string, Item>;
      const notes = [
        ...(then.sellerId !== now.sellerId ? ["The two snapshots are from different sellers."] : []),
        ...(then.gameId !== now.gameId ? ["The two snapshots are for different games."] : []),
        ...(Date.parse(then.createdAt) > Date.parse(now.createdAt) ? ["'then' was saved after 'now'; swap them for changes over time."] : []),
      ];
      return {
        ...gameInfo(gameId, now.gameName),
        then: { snapshotId: then.id, sellerId: then.sellerId, label: then.label, createdAt: then.createdAt },
        now: { snapshotId: now.id, sellerId: now.sellerId, label: now.label, createdAt: now.createdAt },
        summary: {
          matchedPacks: summary.total,
          cheaperPerDiamond: summary.ppdImproved,
          pricierPerDiamond: summary.ppdWorse,
          unchanged: summary.ppdSame,
          avgPricePerDiamondChangePct: summary.avgPpdChange === null ? null : Number(summary.avgPpdChange.toFixed(2)),
        },
        cheaper: rows.filter((r) => r.ppdChange !== "N/A" && parseFloat(r.ppdChange) < 0).slice(0, cap).map(view),
        pricier: rows.filter((r) => r.ppdChange !== "N/A" && parseFloat(r.ppdChange) > 0).slice(-cap).reverse().map(view),
        ...(args.allPacks ? { packs: [...rows].sort((a, b) => (whole(a.snapshot2Diamonds) ?? 0) - (whole(b.snapshot2Diamonds) ?? 0)).map(view) } : {}),
        newPacks: [...nowPacks].filter(([key]) => !thenPacks.has(key)).slice(0, cap).map(([, item]) => itemOffer(item, sellerId)),
        gonePacks: [...thenPacks].filter(([key]) => !nowPacks.has(key)).slice(0, cap).map(([, item]) => itemOffer(item, then.sellerId)),
        ...(notes.length ? { notes } : {}),
        appUrl: site(`/seller/${encodeURIComponent(sellerId)}/compare?gameId=${gameId}&then=${then.id}&now=${now.id}`),
      };
    },

    async best_value(args: { gameId?: GameId; sellerIds?: SellerArg[]; top?: number; applyMlFilters?: boolean; maxDiamonds?: number }) {
      const gameId = args.gameId ?? "130";
      const applyMlFilters = args.applyMlFilters ?? true;
      const maxDiamonds = args.maxDiamonds ?? ML_DEFAULT_MAX_DIAMONDS;
      const { sellerSnapshots, missing, used } = await latestFor(gameId, idsOf(args.sellerIds), { applyMlFilters, maxDiamonds });
      if (sellerSnapshots.length === 0) {
        return { ...gameInfo(gameId), message: "No snapshots for this game yet. Start one with scrape.", missing };
      }
      const { rows, summary } = buildCrossSellerComparison(sellerSnapshots, gameId) as unknown as { rows: CrossRow[]; summary: { winCounts: Record<string, number>; avgSpreadPct: number | null; matchedAcrossSellers: number } };
      const names = new Map(sellerSnapshots.map((s) => [s.sellerId, s.sellerName]));
      const offer = (sellerId: string, listing: CrossListing) => ({
        seller: names.get(sellerId) ?? sellerId,
        sellerId,
        itemName: listing.itemName,
        quantity: whole(listing.quantity),
        price: money(listing.price),
        pricePerDiamond: perUnit(listing.pricePerUnit),
        ...weekly(listing),
        ...oneTime(listing.oneTimeTier),
        ...link(listing.listingUrl, sellerId),
      });
      const byPpd = (a: { pricePerDiamond: number | null }, b: { pricePerDiamond: number | null }) => (a.pricePerDiamond ?? Infinity) - (b.pricePerDiamond ?? Infinity);
      const top = clamp(args.top, 1, 30, 10);
      // Packs with a diamond count are ranked by € per diamond; the rest (bundles) only by price, among their own kind.
      const counted = rows.filter((row) => whole(row.quantity) !== null);
      const deals = (flattenCrossSellerListings(counted, sellerSnapshots) as FlatListing[])
        .map((listing) => ({ ...offer(listing.sellerId, listing), onlyThisSeller: listing.exclusive }));
      const topDeals = deals.filter((deal) => !("weeklyPass" in deal)).slice(0, top);
      const weeklyPasses = deals.filter((deal) => "weeklyPass" in deal).map(({ onlyThisSeller: _only, ...pass }) => pass);
      const bundles = bundlesOf(rows.filter((row) => whole(row.quantity) === null), names);
      const perPack = [...counted]
        .sort((a, b) => (whole(a.quantity) ?? Infinity) - (whole(b.quantity) ?? Infinity))
        .map((row) => {
          const offers = Object.entries(row.bySeller)
            .filter((entry): entry is [string, CrossListing] => entry[1] !== null)
            .map(([sellerId, listing]) => offer(sellerId, listing))
            .sort(byPpd);
          return {
            quantity: whole(row.quantity) ?? row.matchKey,
            sellerCount: row.sellerCount,
            best: offers[0],
            others: offers.slice(1).map(({ itemName: _name, quantity: _quantity, ...rest }) => rest),
            spreadPct: pct(row.spreadPct),
          };
        });
      const notes = [...(weeklyPasses.length ? [WEEKLY_PASS_NOTE] : []), ...usedNote(used)];
      return {
        ...gameInfo(gameId, sellerSnapshots[0].gameName),
        bestOverall: topDeals[0] ?? null,
        topDeals,
        weeklyPasses,
        perPack,
        bundles,
        packsWon: Object.entries(summary.winCounts)
          .map(([sellerId, wins]) => ({ seller: names.get(sellerId) ?? sellerId, sellerId, packsWon: wins }))
          .sort((a, b) => b.packsWon - a.packsWon),
        matchedAcrossSellers: summary.matchedAcrossSellers,
        avgSpreadPct: summary.avgSpreadPct === null ? null : Number(summary.avgSpreadPct.toFixed(2)),
        sellers: sellerSnapshots.map((s) => ({ seller: s.sellerName, sellerId: s.sellerId, snapshotId: s.snapshotId, label: s.snapshotLabel, createdAt: s.createdAt, offers: s.items.length })),
        missing,
        filters: { applyMlFilters, maxDiamonds: gameId === "130" ? maxDiamonds : null },
        ...(notes.length ? { notes } : {}),
        appUrl: marketPage(gameId, sellerSnapshots.map((s) => s.sellerId)),
      };
    },

    async compare_purchase_options(args: { gameId?: GameId; sellerIds?: SellerArg[]; strategies: Strategy[] }) {
      if (!args.strategies?.length) throw new ToolError("At least one strategy with pack sizes is required.");
      const gameId = args.gameId ?? "130";
      const { sellerSnapshots, missing, used } = await latestFor(gameId, idsOf(args.sellerIds));
      if (sellerSnapshots.length === 0) throw new ToolError("No snapshots found for the selected sellers and game. Start one with scrape.");
      const result = comparePurchaseOptions(sellerSnapshots, gameId, args.strategies) as PurchaseResult;
      const packs = new Map(sellerSnapshots.map((s) => [s.sellerId, dedupeByKey(s.items, gameId) as Map<string, Item>]));
      const names = new Map(sellerSnapshots.map((s) => [s.sellerId, s.sellerName]));
      const linked = (sellerId: string, lines: PurchaseLine[]) =>
        lines.map((line) => ({ ...line, ...link(packs.get(sellerId)?.get(String(line.quantity))?.listingUrl, sellerId) }));
      return {
        ...result,
        ...gameInfo(gameId, sellerSnapshots[0].gameName),
        strategies: result.strategies.map((s) => ({
          ...s,
          options: s.options.map((o) => ({ ...o, breakdown: linked(o.sellerId, o.breakdown) })),
          cheapest: s.cheapest ? { ...s.cheapest, breakdown: linked(s.cheapest.sellerId, s.cheapest.breakdown) } : null,
          unavailableOn: s.unavailableOn.map((sellerId) => ({ sellerId, seller: names.get(sellerId) ?? sellerId })),
        })),
        snapshots: sellerSnapshots.map((s) => ({ seller: s.sellerName, sellerId: s.sellerId, snapshotId: s.snapshotId, label: s.snapshotLabel })),
        missing,
        ...(used.length ? { notes: usedNote(used) } : {}),
        appUrl: marketPage(gameId, sellerSnapshots.map((s) => s.sellerId)),
      };
    },

    async best_for_budget(args: PlanArgs & { budget: number }) {
      const budgetCents = Math.round(args.budget * 100);
      if (!(budgetCents > 0)) throw new ToolError("budget must be more than €0.");
      if (budgetCents > MAX_BUDGET_CENTS) throw new ToolError(`budget can be at most €${MAX_BUDGET_CENTS / 100}.`);
      const result = await plan(
        args,
        (packs) => mostForBudget(packs, budgetCents),
        (a, b) => a.quantity > b.quantity || (a.quantity === b.quantity && a.cents < b.cents),
        budgetCents,
      );
      return { budget: budgetCents / 100, ...result };
    },

    async best_for_target(args: PlanArgs & { diamonds: number }) {
      const target = Math.ceil(args.diamonds);
      if (!(target > 0)) throw new ToolError("diamonds must be at least 1.");
      if (target > MAX_TARGET) throw new ToolError(`diamonds can be at most ${MAX_TARGET}.`);
      const result = await plan(
        args,
        (packs) => cheapestForTarget(packs, target),
        (a, b) => a.cents < b.cents || (a.cents === b.cents && a.quantity > b.quantity),
      );
      return { target, ...result };
    },

    async price_history(args: { sellerId: SellerArg; quantity: number; gameId?: GameId; limit?: number }) {
      const sellerId = idOf(args.sellerId);
      const gameId = args.gameId ?? "130";
      const quantity = Math.trunc(args.quantity);
      const [seller, summaries] = await Promise.all([data.getSeller(sellerId), data.listSnapshots(sellerId, gameId)]);
      if (summaries.length === 0) throw new ToolError(`Seller ${sellerId} has no ${GAMES[gameId]} snapshots.`);
      // Each snapshot is ~20 kB of JSON to parse; 60 keeps the call well inside a Worker's CPU budget.
      const snapshots = await data.getSnapshots(summaries.slice(0, clamp(args.limit, 2, 60, 30)).map((s) => s.id));
      const filters = { applyMlFilters: true, maxDiamonds: Math.max(ML_DEFAULT_MAX_DIAMONDS, quantity) };
      const points = [...snapshots].reverse().map((snapshot) => {
        const item = (dedupeByKey(prepareItemsForCompare(snapshot.items, gameId, filters), gameId) as Map<string, Item>).get(String(quantity));
        const when = { snapshotId: snapshot.id, label: snapshot.label, createdAt: snapshot.createdAt };
        return item ? { ...when, available: true as const, ...itemOffer(item, sellerId) } : { ...when, available: false as const };
      });
      const seen = points.filter((p): p is Extract<typeof p, { available: true }> => p.available && p.pricePerDiamond !== null);
      const base = { sellerId, seller: seller?.name ?? null, ...gameInfo(gameId), quantity };
      if (seen.length === 0) {
        const latest = snapshots[0] ? (dedupeByKey(prepareItemsForCompare(snapshots[0].items, gameId, filters), gameId) as Map<string, Item>) : new Map<string, Item>();
        const sizes = [...latest.values()].map((item) => whole(item.diamonds)).filter((n): n is number => n !== null).sort((a, b) => a - b);
        return { ...base, points: [], message: `No ${quantity} pack in the last ${snapshots.length} snapshots. Pack sizes in the latest: ${sizes.join(", ") || "none"}.` };
      }
      const first = seen[0];
      const last = seen[seen.length - 1];
      const previous = seen.length > 1 ? seen[seen.length - 2] : null;
      const change = (from: number, to: number) => Number((((to - from) / from) * 100).toFixed(2));
      const lowest = seen.reduce((a, b) => (b.pricePerDiamond! < a.pricePerDiamond! ? b : a));
      const highest = seen.reduce((a, b) => (b.pricePerDiamond! > a.pricePerDiamond! ? b : a));
      const at = (p: typeof first) => ({ pricePerDiamond: p.pricePerDiamond, price: p.price, label: p.label, snapshotId: p.snapshotId });
      return {
        ...base,
        summary: {
          latest: at(last),
          first: at(first),
          lowest: at(lowest),
          highest: at(highest),
          changeSinceFirstPct: change(first.pricePerDiamond!, last.pricePerDiamond!),
          changeSincePreviousPct: previous ? change(previous.pricePerDiamond!, last.pricePerDiamond!) : null,
          snapshotsWithPack: seen.length,
          snapshotsLooked: points.length,
        },
        points,
        appUrl: sellerPage(sellerId, gameId),
      };
    },

    async scrape_status(args: { jobId?: number; gameId?: GameId }) {
      let job: ScrapeJob | null;
      if (args.jobId !== undefined) {
        job = await data.getScrapeJob(args.jobId);
        if (!job) throw new ToolError(`No scrape job ${args.jobId}.`);
      } else {
        job = (await data.findActiveScrapeJob()) ?? (await data.latestScrapeJob(args.gameId));
      }
      if (!job) return { job: null, message: "No scrape has run yet. Start one with scrape." };
      // A queued job is waiting for the website server; asking again pings it, in case the first ping was lost.
      if (job.status === "queued") deps.wakeRender();
      return { ...jobView(job), hint: statusHint(job, now()) };
    },

    async scrape(args: { sellers?: "all" | SellerArg[]; game?: GameId }) {
      const gameId = args.game ?? "130";
      // The same rules as scrapeJobs.start on the server: one job at a time, followed sellers only.
      const active = await data.findActiveScrapeJob();
      if (active) {
        deps.wakeRender();
        return {
          started: false,
          joined: true,
          ...jobView(active),
          message: `Scrape ${active.id} is already ${active.status}; only one runs at a time, so this is that one. It may cover other sellers or another game than asked: start another once it finishes.`,
          hint: statusHint(active, now()),
        };
      }
      const followed = await data.listSellers();
      const names = new Map(followed.map((seller) => [String(seller.sellerId), seller.name]));
      const wanted = Array.isArray(args.sellers) && args.sellers.length > 0
        ? [...new Set(args.sellers.map(idOf))]
        : followed.map((seller) => String(seller.sellerId));
      const unknown = wanted.filter((id) => !names.has(id));
      if (unknown.length > 0) throw new ToolError(`Not a followed seller: ${unknown.join(", ")}. Add it first (add_seller).`);
      if (wanted.length === 0) throw new ToolError("No sellers to scrape. Add a seller first (add_seller).");
      const job = await data.insertScrapeJob({
        sellerIds: wanted,
        gameId,
        requestedBy: "mcp",
        progress: initialProgress(wanted, names),
      });
      deps.wakeRender();
      return {
        started: true,
        joined: false,
        ...jobView(job),
        expected: "About two minutes for every seller, plus ~35 s if the website server has to wake up.",
        next: `Call scrape_status with jobId ${job.id} to follow it; it doesn't need anything else from you.`,
      };
    },

    async stop_scrape(args: { jobId: number }) {
      const stopped = await data.updateScrapeJob(
        args.jobId,
        { status: "stopped", finishedAt: new Date(now()).toISOString() },
        { onlyIfStatus: ["queued", "running"] },
      );
      const job = stopped ?? (await data.getScrapeJob(args.jobId));
      if (!job) throw new ToolError(`No scrape job ${args.jobId}.`);
      return {
        stopped: Boolean(stopped),
        ...jobView(job),
        message: stopped
          ? "Stopped. The server notices before its next page; sellers already saved keep their new snapshots."
          : `Nothing to stop: scrape ${job.id} is already ${job.status}.`,
      };
    },

    async add_seller(args: { sellerId: SellerArg; name?: string }) {
      const sellerId = idOf(args.sellerId);
      if (!/^\d{1,20}$/.test(sellerId)) {
        throw new ToolError("A Kaleoz seller id is a number: the one in a store link like https://www.kaleoz.com/seller/2382356.");
      }
      const existing = await data.getSeller(sellerId);
      const given = args.name?.trim();
      const fetched = given ? null : await deps.fetchSellerName(sellerId).catch(() => null);
      const name = given || fetched || existing?.name || `Seller ${sellerId}`;
      const seller = await data.addSeller(sellerId, name);
      if (!seller) throw new ToolError(`Seller ${sellerId} could not be saved.`);
      return {
        added: !existing,
        seller: sellerView(seller),
        nameFrom: given ? "given" : fetched ? "kaleoz" : existing ? "unchanged" : "fallback",
        message: `${existing ? "Already followed" : "Now following"} ${seller.name}.${!given && !fetched && !existing ? " Its store name couldn't be read from Kaleoz; pass name to set it." : ""} It has no new prices until it's scraped: scrape with sellers ["${sellerId}"].`,
      };
    },

    async remove_seller(args: { sellerId: SellerArg }) {
      const sellerId = idOf(args.sellerId);
      const seller = await data.getSeller(sellerId);
      if (!seller) throw new ToolError(`${sellerId} isn't a followed seller. list_sellers shows the followed ones.`);
      const active = await data.findActiveScrapeJob();
      if (active?.sellerIds.map(String).includes(sellerId)) {
        throw new ToolError(`Scrape ${active.id} is ${active.status} and includes this seller. Stop it (stop_scrape) or wait for it to finish first.`);
      }
      const snapshots = await data.listSnapshots(sellerId);
      await data.removeSeller(sellerId);
      return {
        removed: sellerView(seller),
        deletedSnapshots: snapshots.length,
        message: `Removed ${seller.name}. Its ${snapshots.length} saved snapshot(s) were deleted with it.`,
      };
    },

    async list_used_offers(args: { gameId?: GameId }) {
      const email = signedIn();
      const used = await data.listUsedOffers(email, args.gameId);
      return {
        count: used.length,
        used: used.map((u) => ({ ...gameInfo(u.gameId), tier: u.tier, markedFrom: u.itemName, seller: u.sellerName, markedAt: u.markedAt })),
        message: used.length
          ? "One-time offers on these first top-up tiers are hidden from every answer. unmark_offer_used shows a tier again (e.g. after the game resets its first top-up bonus)."
          : "No one-time offers are marked used: every one is shown.",
      };
    },

    async mark_offer_used(args: { tier?: number; listingName?: string; quantity?: number; seller?: string; gameId?: GameId }) {
      const email = signedIn();
      const gameId = args.gameId ?? "130";
      let tier = args.tier;
      if (tier === undefined && args.listingName) {
        tier = oneTimeTier({ itemName: args.listingName, diamonds: String(args.quantity ?? "") }, gameId) ?? undefined;
        if (tier === undefined) throw new ToolError(`"${args.listingName}" doesn't read as a one-time offer. Pass its oneTimeTier as tier.`);
      }
      if (!tier || !Number.isInteger(tier) || tier <= 0) throw new ToolError("Pass tier: the offer's oneTimeTier, e.g. 500 for \"500 + 500 (Limit 1 time / ID)\".");
      const saved = await data.markOfferUsed(email, { gameId, tier, itemName: args.listingName ?? null, sellerName: args.seller ?? null });
      return {
        marked: { ...gameInfo(saved.gameId), tier: saved.tier },
        message: `Hidden from now on: every one-time offer on the ${saved.tier} first top-up tier, from every seller, on the website and here. Regular offers of the same size stay.`,
      };
    },

    async unmark_offer_used(args: { tier: number; gameId?: GameId }) {
      const email = signedIn();
      const gameId = args.gameId ?? "130";
      await data.unmarkOfferUsed(email, gameId, args.tier);
      return { unmarked: { ...gameInfo(gameId), tier: args.tier }, message: `One-time offers on the ${args.tier} tier show again.` };
    },

    async delete_snapshot(args: { snapshotId: number }) {
      const snapshot = await data.getSnapshot(args.snapshotId);
      if (!snapshot) throw new ToolError(`Snapshot ${args.snapshotId} not found.`);
      const seller = await data.getSeller(snapshot.sellerId);
      await data.deleteSnapshot(snapshot.id);
      return {
        deleted: {
          snapshotId: snapshot.id,
          seller: seller?.name ?? null,
          sellerId: snapshot.sellerId,
          ...gameInfo(snapshot.gameId, snapshot.gameName),
          label: snapshot.label,
          createdAt: snapshot.createdAt,
          itemCount: snapshot.items.length,
        },
      };
    },
  };
}

export interface PlanArgs {
  gameId?: GameId;
  sellerIds?: SellerArg[];
  includeWeeklyPass?: boolean;
  applyMlFilters?: boolean;
  maxDiamonds?: number;
}

export type Tools = ReturnType<typeof createTools>;
