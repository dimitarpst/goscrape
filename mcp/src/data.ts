// Supabase reads and writes for the connector. This mirrors ../db.js: the same tables, filters and sort, and the same
// row mapping, with items normalised through ../checkoutPricing.js so every price matches the website to the cent
// (test/data.test.ts runs both against one fake database). db.js isn't imported: it loads dotenv and a process-wide
// client, and it fetches each snapshot on its own, which on a Worker costs a subrequest apiece (50 at most per call).
// Here the latest snapshots of every seller come in three queries.
import type { SupabaseClient } from "@supabase/supabase-js";
import { withCheckoutPrice } from "../../checkoutPricing.js";

export const DEFAULT_GAME_ID = "130";
export const PGR_GAME_ID = "525";

export interface Item {
  itemName: string;
  imageUrl: string | null;
  listingUrl: string | null;
  listedPrice: string | null;
  serviceFee: string;
  price: string;
  diamonds: string;
  pricePerDiamond: string;
  page?: number;
  /** Set by ../filters.js on an offer that works once per game account: the first top-up tier it uses up. */
  oneTimeTier?: number;
  /** Scrapes since Kaleoz's December 2026 redesign (../../kaleoz.js): the pack's region, where it was listed, its id. */
  region?: string | null;
  source?: "topup" | "offer";
  itemId?: string;
  listingTitle?: string;
  stock?: number | null;
}

export interface Seller {
  sellerId: string;
  name: string;
  addedAt: string;
}

export interface SnapshotSummary {
  id: number;
  sellerId: string;
  gameId: string;
  gameName: string | null;
  label: string;
  createdAt: string;
}

export interface Snapshot extends SnapshotSummary {
  items: Item[];
}

export interface LatestSnapshot {
  sellerId: string;
  sellerName: string;
  snapshot: Snapshot;
}

/** A first top-up tier someone has used: their one-time offers on it are hidden (../filters.js oneTimeTier). */
export interface UsedOffer {
  gameId: string;
  tier: number;
  itemName: string | null;
  sellerName: string | null;
  markedAt: string;
}

export type JobStatus = "queued" | "running" | "done" | "failed" | "stopped";

export interface JobSellerProgress {
  sellerId: string;
  name: string;
  status: string;
  page: number;
  totalPages: number | null;
  items: number;
  snapshotId: number | null;
  error: string | null;
  /** The seller closed the store on Kaleoz for now: nothing in it can be bought. */
  closed?: boolean;
  /** Found on Kaleoz's marketplace during this scrape and followed. */
  isNew?: boolean;
}

export interface JobProgress {
  pagesDone?: number;
  pagesTotal?: number;
  sellers?: JobSellerProgress[];
}

export interface ScrapeJob {
  id: number;
  status: JobStatus;
  gameId: string;
  sellerIds: string[];
  progress: JobProgress;
  requestedBy: string;
  attempts: number;
  error: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  updatedAt: string;
}

export interface JobPatch {
  status?: JobStatus;
  progress?: JobProgress;
  error?: string | null;
  attempts?: number;
  startedAt?: string;
  finishedAt?: string;
}

/** Everything the tools need from the database. Tests pass this file's implementation over a fake client. */
export interface Data {
  listSellers(): Promise<Seller[]>;
  getSeller(sellerId: string): Promise<Seller | null>;
  addSeller(sellerId: string, name: string): Promise<Seller | null>;
  /** Its snapshots go with it (on delete cascade in supabase/schema.sql). */
  removeSeller(sellerId: string): Promise<void>;
  listSnapshots(sellerId: string, gameId?: string): Promise<SnapshotSummary[]>;
  /** Every seller's snapshot summaries in one query, newest first, optionally for one game. */
  listAllSnapshots(gameId?: string): Promise<SnapshotSummary[]>;
  getSnapshot(snapshotId: number): Promise<Snapshot | null>;
  /** Several snapshots with their items in one query, in the order of `ids`; unknown ids are skipped. */
  getSnapshots(ids: number[]): Promise<Snapshot[]>;
  /** db.listLatestSnapshotsForGame plus each snapshot itself: sellers in the same order, sellers without one skipped. */
  latestSnapshotsForGame(gameId: string, sellerIds?: string[]): Promise<LatestSnapshot[]>;
  deleteSnapshot(snapshotId: number): Promise<void>;
  /** The tiers this email has marked used, lowest first, optionally for one game. No email: none. */
  listUsedOffers(email: string | null, gameId?: string): Promise<UsedOffer[]>;
  markOfferUsed(email: string, offer: { gameId: string; tier: number; itemName?: string | null; sellerName?: string | null }): Promise<UsedOffer>;
  unmarkOfferUsed(email: string, gameId: string, tier: number): Promise<void>;
  insertScrapeJob(input: { sellerIds: string[]; gameId: string; requestedBy: string; progress: JobProgress }): Promise<ScrapeJob>;
  getScrapeJob(id: number): Promise<ScrapeJob | null>;
  findActiveScrapeJob(): Promise<ScrapeJob | null>;
  latestScrapeJob(gameId?: string): Promise<ScrapeJob | null>;
  updateScrapeJob(id: number, patch: JobPatch, options?: { onlyIfStatus?: JobStatus | JobStatus[] }): Promise<ScrapeJob | null>;
}

// ---------- row mapping, as in db.js ----------

type Row = Record<string, any>;

export function normalizeItems(items: Row[]): Item[] {
  return items.map((item) =>
    withCheckoutPrice({
      itemName: item.itemName,
      imageUrl: item.imageUrl ?? null,
      listingUrl: item.listingUrl ?? null,
      listedPrice: item.listedPrice ?? null,
      serviceFee: item.serviceFee ?? "0.00",
      price: String(item.price),
      diamonds: item.diamonds != null ? String(item.diamonds) : "N/A",
      pricePerDiamond: item.pricePerDiamond != null ? String(item.pricePerDiamond) : "N/A",
      page: Number(item.page) || 0,
      ...(item.region ? { region: String(item.region) } : {}),
    }),
  );
}

export function repairPgrItems(items: Item[]): Item[] {
  return items.map((item) => {
    const rcMatch = item.itemName.match(/(\d+)\s*RC\b/i);
    if (!rcMatch) return item;
    const quantity = rcMatch[1];
    const price = parseFloat(item.price);
    if (Number.isNaN(price)) return { ...item, diamonds: quantity };
    return { ...item, diamonds: quantity, pricePerDiamond: (price / parseFloat(quantity)).toFixed(6) };
  });
}

function mapSeller(row: Row): Seller {
  return { sellerId: row.seller_id, name: row.name, addedAt: row.added_at };
}

function parseSnapshotLabel(label: string): Date | null {
  const match = label.match(/^(\d{2})-(\d{2})-(\d{4})\s*:\s*(\d{2})[-:](\d{2})(?:[-:](\d{2}))?$/);
  if (!match) return null;
  const [, dd, mm, yyyy, hh, min, sec] = match;
  const date = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(sec ?? 0));
  return Number.isNaN(date.getTime()) ? null : date;
}

function snapshotSortTime(label: string, createdAt: string): number {
  const fromLabel = parseSnapshotLabel(label);
  if (fromLabel) return fromLabel.getTime();
  const fromCreated = new Date(createdAt).getTime();
  return Number.isNaN(fromCreated) ? 0 : fromCreated;
}

/** db.listSnapshots's order: the time in the label (else created_at), newest first, then the higher id. */
export function newestFirst(a: SnapshotSummary, b: SnapshotSummary): number {
  const diff = snapshotSortTime(b.label, b.createdAt) - snapshotSortTime(a.label, a.createdAt);
  return diff !== 0 ? diff : b.id - a.id;
}

function mapSnapshotSummary(row: Row): SnapshotSummary {
  return {
    id: row.id,
    sellerId: row.seller_id,
    gameId: row.game_id ?? DEFAULT_GAME_ID,
    gameName: row.game_name ?? null,
    label: row.label,
    createdAt: row.created_at,
  };
}

function mapSnapshot(row: Row): Snapshot {
  const gameId = row.game_id ?? DEFAULT_GAME_ID;
  let items = normalizeItems(row.items_json);
  if (gameId === PGR_GAME_ID) items = repairPgrItems(items);
  return { id: row.id, sellerId: row.seller_id, gameId, gameName: row.game_name ?? null, label: row.label, createdAt: row.created_at, items };
}

function mapUsedOffer(row: Row): UsedOffer {
  return {
    gameId: row.game_id,
    tier: Number(row.tier),
    itemName: row.item_name ?? null,
    sellerName: row.seller_name ?? null,
    markedAt: row.marked_at,
  };
}

function mapScrapeJob(row: Row | null): ScrapeJob | null {
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    gameId: row.game_id,
    sellerIds: row.seller_ids ?? [],
    progress: row.progress ?? {},
    requestedBy: row.requested_by,
    attempts: row.attempts ?? 0,
    error: row.error ?? null,
    createdAt: row.created_at,
    startedAt: row.started_at ?? null,
    finishedAt: row.finished_at ?? null,
    updatedAt: row.updated_at,
  };
}

const SUMMARY_COLUMNS = "id, seller_id, game_id, game_name, label, created_at";
const SNAPSHOT_COLUMNS = "id, seller_id, game_id, game_name, label, items_json, created_at";
const USED_COLUMNS = "game_id, tier, item_name, seller_name, marked_at";
const JOB_COLUMNS = "id, status, game_id, seller_ids, progress, requested_by, attempts, error, created_at, started_at, finished_at, updated_at";
const JOB_FIELDS: Record<keyof JobPatch, string> = {
  status: "status",
  progress: "progress",
  error: "error",
  attempts: "attempts",
  startedAt: "started_at",
  finishedAt: "finished_at",
};

function fail(error: { message?: string } | null): void {
  if (error) throw new Error(`Database: ${error.message ?? "request failed"}`);
}

export function createData(client: SupabaseClient): Data {
  const data: Data = {
    async listSellers() {
      const { data: rows, error } = await client.from("sellers").select("seller_id, name, added_at").order("added_at", { ascending: true });
      fail(error);
      return (rows ?? []).map(mapSeller);
    },

    async getSeller(sellerId) {
      const { data: row, error } = await client.from("sellers").select("seller_id, name, added_at").eq("seller_id", sellerId).maybeSingle();
      fail(error);
      return row ? mapSeller(row) : null;
    },

    async addSeller(sellerId, name) {
      const { error } = await client.from("sellers").upsert({ seller_id: sellerId, name }, { onConflict: "seller_id" });
      fail(error);
      return data.getSeller(sellerId);
    },

    async removeSeller(sellerId) {
      const { error } = await client.from("sellers").delete().eq("seller_id", sellerId);
      fail(error);
    },

    async listSnapshots(sellerId, gameId) {
      let query = client.from("snapshots").select(SUMMARY_COLUMNS).eq("seller_id", sellerId);
      if (gameId) query = query.eq("game_id", String(gameId));
      const { data: rows, error } = await query.order("created_at", { ascending: false });
      fail(error);
      return (rows ?? []).map(mapSnapshotSummary).sort(newestFirst);
    },

    async listAllSnapshots(gameId) {
      let query = client.from("snapshots").select(SUMMARY_COLUMNS);
      if (gameId) query = query.eq("game_id", String(gameId));
      const { data: rows, error } = await query.order("created_at", { ascending: false });
      fail(error);
      return (rows ?? []).map(mapSnapshotSummary).sort(newestFirst);
    },

    async getSnapshot(snapshotId) {
      const { data: row, error } = await client.from("snapshots").select(SNAPSHOT_COLUMNS).eq("id", snapshotId).maybeSingle();
      fail(error);
      return row ? mapSnapshot(row) : null;
    },

    async getSnapshots(ids) {
      if (ids.length === 0) return [];
      const { data: rows, error } = await client.from("snapshots").select(SNAPSHOT_COLUMNS).in("id", ids);
      fail(error);
      const byId = new Map((rows ?? []).map((row: Row) => [Number(row.id), row]));
      return ids.flatMap((id) => {
        const row = byId.get(Number(id));
        return row ? [mapSnapshot(row)] : [];
      });
    },

    async latestSnapshotsForGame(gameId, sellerIds) {
      const [all, summaries] = await Promise.all([data.listSellers(), data.listAllSnapshots(gameId)]);
      const byId = new Map(all.map((seller) => [seller.sellerId, seller]));
      const sellers = sellerIds?.length ? sellerIds.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : [])) : all;
      const latest = new Map<string, SnapshotSummary>();
      for (const summary of summaries) if (!latest.has(summary.sellerId)) latest.set(summary.sellerId, summary);
      const wanted = sellers.filter((seller) => latest.has(seller.sellerId));
      const snapshots = await data.getSnapshots(wanted.map((seller) => latest.get(seller.sellerId)!.id));
      const bySnapshot = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]));
      return wanted.flatMap((seller) => {
        const snapshot = bySnapshot.get(latest.get(seller.sellerId)!.id);
        return snapshot ? [{ sellerId: seller.sellerId, sellerName: seller.name, snapshot }] : [];
      });
    },

    async deleteSnapshot(snapshotId) {
      const { error } = await client.from("snapshots").delete().eq("id", snapshotId);
      fail(error);
    },

    async listUsedOffers(email, gameId) {
      if (!email) return [];
      let query = client.from("used_one_time_offers").select(USED_COLUMNS).eq("email", email);
      if (gameId) query = query.eq("game_id", String(gameId));
      const { data: rows, error } = await query.order("tier", { ascending: true });
      fail(error);
      return (rows ?? []).map(mapUsedOffer);
    },

    async markOfferUsed(email, { gameId, tier, itemName = null, sellerName = null }) {
      const { data: row, error } = await client
        .from("used_one_time_offers")
        .upsert(
          { email, game_id: String(gameId), tier, item_name: itemName, seller_name: sellerName, marked_at: new Date().toISOString() },
          { onConflict: "email,game_id,tier" },
        )
        .select(USED_COLUMNS)
        .single();
      fail(error);
      return mapUsedOffer(row as Row);
    },

    async unmarkOfferUsed(email, gameId, tier) {
      const { error } = await client.from("used_one_time_offers").delete().eq("email", email).eq("game_id", String(gameId)).eq("tier", tier);
      fail(error);
    },

    async insertScrapeJob({ sellerIds, gameId, requestedBy, progress }) {
      const { data: row, error } = await client
        .from("scrape_jobs")
        .insert({ seller_ids: sellerIds, game_id: String(gameId || DEFAULT_GAME_ID), requested_by: requestedBy, progress })
        .select(JOB_COLUMNS)
        .single();
      fail(error);
      return mapScrapeJob(row)!;
    },

    async getScrapeJob(id) {
      const { data: row, error } = await client.from("scrape_jobs").select(JOB_COLUMNS).eq("id", id).maybeSingle();
      fail(error);
      return mapScrapeJob(row);
    },

    async findActiveScrapeJob() {
      const { data: row, error } = await client
        .from("scrape_jobs")
        .select(JOB_COLUMNS)
        .in("status", ["queued", "running"])
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      fail(error);
      return mapScrapeJob(row);
    },

    async latestScrapeJob(gameId) {
      let query = client.from("scrape_jobs").select(JOB_COLUMNS).order("created_at", { ascending: false }).limit(1);
      if (gameId) query = query.eq("game_id", String(gameId));
      const { data: row, error } = await query.maybeSingle();
      fail(error);
      return mapScrapeJob(row);
    },

    async updateScrapeJob(id, patch, { onlyIfStatus } = {}) {
      const row: Row = { updated_at: new Date().toISOString() };
      for (const [key, column] of Object.entries(JOB_FIELDS) as [keyof JobPatch, string][]) {
        if (patch[key] !== undefined) row[column] = patch[key];
      }
      let query = client.from("scrape_jobs").update(row).eq("id", id);
      if (onlyIfStatus) query = query.in("status", ([] as JobStatus[]).concat(onlyIfStatus));
      const { data: updated, error } = await query.select(JOB_COLUMNS).maybeSingle();
      fail(error);
      return mapScrapeJob(updated);
    },
  };
  return data;
}
