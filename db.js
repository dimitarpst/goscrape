require("dotenv").config();

const { createClient } = require("@supabase/supabase-js");
const { withCheckoutPrice } = require("./checkoutPricing");

const DEFAULT_SELLER_ID = "2382356";
const DEFAULT_GAME_ID = "130";
const DEFAULT_GAME_NAME = "Mobile Legends: Bang Bang";
const PGR_GAME_ID = "525";
const PGR_GAME_NAME = "Punishing: Gray Raven";
const DEFAULT_SELLERS = [
    { seller_id: DEFAULT_SELLER_ID, name: "Elitedias" },
    { seller_id: "5105106", name: "InblackmTH" }
];

let supabase;

function getClient() {
    if (!supabase) {
        const url = process.env.SUPABASE_URL;
        const key =
            process.env.SUPABASE_KEY ||
            process.env.SUPABASE_SERVICE_ROLE_KEY;

        if (!url || !key) {
            throw new Error(
                "Missing SUPABASE_URL or SUPABASE_KEY. Copy .env.example to .env and add your Supabase credentials."
            );
        }

        supabase = createClient(url, key, {
            auth: { persistSession: false, autoRefreshToken: false }
        });
    }

    return supabase;
}

function normalizeItems(items) {
    return items.map((item) => withCheckoutPrice({
        itemName: item.itemName,
        imageUrl: item.imageUrl ?? null,
        listingUrl: item.listingUrl ?? null,
        listedPrice: item.listedPrice ?? null,
        serviceFee: item.serviceFee ?? "0.00",
        price: String(item.price),
        diamonds: item.diamonds != null ? String(item.diamonds) : "N/A",
        pricePerDiamond: item.pricePerDiamond != null ? String(item.pricePerDiamond) : "N/A",
        page: Number(item.page) || 0,
        // Where the pack works ("Global 2", "Indonesia"); snapshots from before December 2026 have none.
        ...(item.region ? { region: String(item.region) } : {})
    }));
}

function mapSeller(row) {
    return {
        sellerId: row.seller_id,
        name: row.name,
        addedAt: row.added_at
    };
}

function parseSnapshotLabel(label) {
    const match = label.match(
        /^(\d{2})-(\d{2})-(\d{4})\s*:\s*(\d{2})[-:](\d{2})(?:[-:](\d{2}))?$/
    );
    if (!match) return null;

    const [, dd, mm, yyyy, hh, min, sec] = match;
    const date = new Date(
        Number(yyyy),
        Number(mm) - 1,
        Number(dd),
        Number(hh),
        Number(min),
        Number(sec ?? 0)
    );

    return Number.isNaN(date.getTime()) ? null : date;
}

function snapshotSortTime(row) {
    const fromLabel = parseSnapshotLabel(row.label);
    if (fromLabel) return fromLabel.getTime();
    const fromCreated = new Date(row.created_at).getTime();
    return Number.isNaN(fromCreated) ? 0 : fromCreated;
}

function mapSnapshotSummary(row) {
    return {
        id: row.id,
        sellerId: row.seller_id,
        gameId: row.game_id ?? DEFAULT_GAME_ID,
        gameName: row.game_name ?? null,
        label: row.label,
        createdAt: row.created_at
    };
}

function inferSnapshotGame(items) {
    const sample = items[0]?.itemName ?? "";
    if (/punishing:\s*gray raven/i.test(sample) || /\b\d+\s*RC\b/i.test(sample)) {
        return { gameId: PGR_GAME_ID, gameName: PGR_GAME_NAME };
    }
    return { gameId: DEFAULT_GAME_ID, gameName: DEFAULT_GAME_NAME };
}

function repairPgrItems(items) {
    return items.map((item) => {
        const rcMatch = item.itemName.match(/(\d+)\s*RC\b/i);
        if (!rcMatch) return item;

        const quantity = rcMatch[1];
        const price = parseFloat(item.price);
        if (Number.isNaN(price)) {
            return { ...item, diamonds: quantity };
        }

        return {
            ...item,
            diamonds: quantity,
            pricePerDiamond: (price / parseFloat(quantity)).toFixed(6)
        };
    });
}

/** First run only: once anyone is followed or has been scraped, a default seller that isn't there was removed. */
async function seedDefaultSellers() {
    if ((await listSellers()).length > 0 || (await listScrapedSellerIds()).length > 0) return;

    const { error } = await getClient()
        .from("sellers")
        .upsert(DEFAULT_SELLERS, { onConflict: "seller_id" });

    if (error) throw error;
}

async function ensureSellerExists(sellerId) {
    const existing = await getSeller(sellerId);
    if (!existing) {
        await addSeller(sellerId, `Seller ${sellerId}`);
    }
}

/** Throws at once when the Supabase settings are missing; no network call. */
function assertConfigured() {
    getClient();
}

// The one-time game backfill used to run here on every boot, downloading every
// snapshot. It now lives in scripts/backfill-snapshot-games.js; new snapshots
// are saved with their game already.
async function initDb() {
    getClient();
    await seedDefaultSellers();
}

async function listSellers() {
    const { data, error } = await getClient()
        .from("sellers")
        .select("seller_id, name, added_at")
        .order("added_at", { ascending: true });

    if (error) throw error;
    return (data ?? []).map(mapSeller);
}

async function addSeller(sellerId, name) {
    const { error } = await getClient()
        .from("sellers")
        .upsert(
            { seller_id: sellerId, name },
            { onConflict: "seller_id" }
        );

    if (error) throw error;
    return getSeller(sellerId);
}

async function getSeller(sellerId) {
    const { data, error } = await getClient()
        .from("sellers")
        .select("seller_id, name, added_at")
        .eq("seller_id", sellerId)
        .maybeSingle();

    if (error) throw error;
    return data ? mapSeller(data) : null;
}

async function removeSeller(sellerId) {
    const { error } = await getClient()
        .from("sellers")
        .delete()
        .eq("seller_id", sellerId);

    if (error) throw error;
}

async function getLatestSnapshotSummary(sellerId, gameId) {
    const snapshots = await listSnapshots(sellerId, gameId);
    return snapshots[0] ?? null;
}

async function listLatestSnapshotsForGame(gameId, sellerIds) {
    const sellers =
        sellerIds?.length > 0
            ? (
                  await Promise.all(
                      sellerIds.map(async (sellerId) => {
                          const seller = await getSeller(sellerId);
                          return seller ? [seller] : [];
                      })
                  )
              ).flat()
            : await listSellers();

    const results = [];

    for (const seller of sellers) {
        const latest = await getLatestSnapshotSummary(seller.sellerId, gameId);
        if (!latest) continue;

        const detail = await getSnapshot(latest.id);
        results.push({
            sellerId: seller.sellerId,
            sellerName: seller.name,
            snapshotId: latest.id,
            snapshotLabel: latest.label,
            createdAt: latest.createdAt,
            gameId: latest.gameId,
            gameName: latest.gameName,
            itemCount: detail?.items.length ?? 0
        });
    }

    return results;
}

async function listSnapshots(sellerId, gameId) {
    let query = getClient()
        .from("snapshots")
        .select("id, seller_id, game_id, game_name, label, created_at")
        .eq("seller_id", sellerId);

    if (gameId) {
        query = query.eq("game_id", String(gameId));
    }

    const { data, error } = await query.order("created_at", { ascending: false });

    if (error) throw error;
    return (data ?? [])
        .map(mapSnapshotSummary)
        .sort((a, b) => {
            const rowA = { label: a.label, created_at: a.createdAt };
            const rowB = { label: b.label, created_at: b.createdAt };
            const diff = snapshotSortTime(rowB) - snapshotSortTime(rowA);
            if (diff !== 0) return diff;
            return b.id - a.id;
        });
}

async function getSnapshot(snapshotId) {
    const { data, error } = await getClient()
        .from("snapshots")
        .select("id, seller_id, game_id, game_name, label, items_json, created_at")
        .eq("id", snapshotId)
        .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    const gameId = data.game_id ?? DEFAULT_GAME_ID;
    let items = normalizeItems(data.items_json);
    if (gameId === PGR_GAME_ID) {
        items = repairPgrItems(items);
    }

    return {
        id: data.id,
        sellerId: data.seller_id,
        gameId,
        gameName: data.game_name ?? null,
        label: data.label,
        createdAt: data.created_at,
        items
    };
}

async function deleteSnapshot(snapshotId) {
    const { error } = await getClient()
        .from("snapshots")
        .delete()
        .eq("id", snapshotId);

    if (error) throw error;
}

async function updateSnapshotItems(snapshotId, items) {
    const normalized = normalizeItems(items);
    const { error } = await getClient()
        .from("snapshots")
        .update({ items_json: normalized })
        .eq("id", snapshotId);

    if (error) throw error;
}

async function saveSnapshot(sellerId, items, gameId = DEFAULT_GAME_ID, gameName = null) {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const yyyy = now.getFullYear();
    const hh = String(now.getHours()).padStart(2, "0");
    const min = String(now.getMinutes()).padStart(2, "0");
    const label = `${dd}-${mm}-${yyyy} : ${hh}-${min}`;
    const normalized = normalizeItems(items);
    const resolvedGameId = String(gameId || DEFAULT_GAME_ID);
    const resolvedGameName =
        gameName ||
        (resolvedGameId === DEFAULT_GAME_ID
            ? DEFAULT_GAME_NAME
            : resolvedGameId === PGR_GAME_ID
              ? PGR_GAME_NAME
              : null);

    const { data, error } = await getClient()
        .from("snapshots")
        .insert({
            seller_id: sellerId,
            game_id: resolvedGameId,
            game_name: resolvedGameName,
            label,
            items_json: normalized
        })
        .select("id, created_at")
        .single();

    if (error) throw error;

    return {
        id: data.id,
        label,
        gameId: resolvedGameId,
        gameName: resolvedGameName,
        createdAt: data.created_at,
        itemCount: normalized.length
    };
}

async function importSnapshots(sellerId, snapshots) {
    await ensureSellerExists(sellerId);

    const rows = [];

    for (const snapshot of snapshots) {
        if (!Array.isArray(snapshot.items) || snapshot.items.length === 0) continue;

        let label = snapshot.timestamp;
        if (!label && snapshot.key) {
            label = snapshot.key.replace(/^data_\d+_/, "").replace(/^data_/, "");
        }
        if (!label) continue;

        const normalized = normalizeItems(snapshot.items);
        const inferred = inferSnapshotGame(normalized);

        rows.push({
            seller_id: sellerId,
            game_id: snapshot.gameId ?? inferred.gameId,
            game_name: snapshot.gameName ?? inferred.gameName,
            label,
            items_json: normalized
        });
    }

    if (rows.length === 0) return 0;

    const { data, error } = await getClient()
        .from("snapshots")
        .upsert(rows, { onConflict: "seller_id,game_id,label", ignoreDuplicates: true })
        .select("id");

    if (error) throw error;
    return data?.length ?? 0;
}

function parseImportPayload(raw) {
    const parsed = JSON.parse(raw);

    if (Array.isArray(parsed)) {
        return parsed.map((entry) => {
            if (Array.isArray(entry)) return { items: entry };
            if (entry?.items) return entry;
            throw new Error("Invalid snapshot entry in import file");
        });
    }

    if (parsed?.snapshots) return parsed.snapshots;

    if (parsed && typeof parsed === "object") {
        return Object.entries(parsed).map(([key, value]) => ({
            key,
            items: value
        }));
    }

    throw new Error("Import file must be a JSON array or object");
}

async function backfillSnapshotGames() {
    const client = getClient();
    const probe = await client
        .from("snapshots")
        .select("id, game_id, game_name, items_json")
        .limit(1);

    if (probe.error?.message?.includes("game_id")) {
        console.warn(
            "Snapshots missing game_id column — run supabase/migrations/add-game-id.sql in Supabase, then restart."
        );
        return false;
    }

    const { data: snapshots, error } = await client
        .from("snapshots")
        .select("id, items_json, game_id, game_name");

    if (error) throw error;

    for (const row of snapshots ?? []) {
        const items = normalizeItems(row.items_json);
        const inferred = inferSnapshotGame(items);
        const needsGame =
            !row.game_id ||
            (inferred.gameId !== DEFAULT_GAME_ID && row.game_id === DEFAULT_GAME_ID);

        if (!needsGame) continue;

        await client
            .from("snapshots")
            .update({
                game_id: inferred.gameId,
                game_name: row.game_name || inferred.gameName
            })
            .eq("id", row.id);
    }

    return true;
}

function mapChatSession(row) {
    return {
        id: row.id,
        title: row.title,
        createdAt: row.created_at,
        updatedAt: row.updated_at
    };
}

function mapChatMessage(row) {
    return {
        id: String(row.id),
        clientId: row.client_id ?? undefined,
        role: row.role,
        content: row.content,
        actions: row.actions ?? undefined,
        createdAt: row.created_at
    };
}

async function listChatSessions(limit = 40) {
    const { data, error } = await getClient()
        .from("chat_sessions")
        .select("id, title, created_at, updated_at")
        .order("updated_at", { ascending: false })
        .limit(limit);

    if (error) throw error;
    return (data ?? []).map(mapChatSession);
}

async function getChatSession(sessionId) {
    const { data: session, error: sessionError } = await getClient()
        .from("chat_sessions")
        .select("id, title, created_at, updated_at")
        .eq("id", sessionId)
        .maybeSingle();

    if (sessionError) throw sessionError;
    if (!session) return null;

    const { data: messages, error: messagesError } = await getClient()
        .from("chat_messages")
        .select("id, client_id, role, content, actions, created_at")
        .eq("session_id", sessionId)
        .order("created_at", { ascending: true });

    if (messagesError) throw messagesError;

    return {
        session: mapChatSession(session),
        messages: (messages ?? []).map(mapChatMessage)
    };
}

async function createChatSession(title = "New chat") {
    const { data, error } = await getClient()
        .from("chat_sessions")
        .insert({ title })
        .select("id, title, created_at, updated_at")
        .single();

    if (error) throw error;
    return mapChatSession(data);
}

async function updateChatSessionTitle(sessionId, title) {
    const { data, error } = await getClient()
        .from("chat_sessions")
        .update({ title, updated_at: new Date().toISOString() })
        .eq("id", sessionId)
        .select("id, title, created_at, updated_at")
        .single();

    if (error) throw error;
    return mapChatSession(data);
}

async function touchChatSession(sessionId) {
    const { error } = await getClient()
        .from("chat_sessions")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", sessionId);

    if (error) throw error;
}

async function appendChatMessages(sessionId, messages) {
    if (!messages?.length) return [];

    const rows = messages.map((message) => ({
        session_id: sessionId,
        client_id: message.clientId ?? null,
        role: message.role,
        content: message.content,
        actions: message.actions ?? null
    }));

    const { data, error } = await getClient()
        .from("chat_messages")
        .insert(rows)
        .select("id, client_id, role, content, actions, created_at");

    if (error) throw error;

    await touchChatSession(sessionId);
    return (data ?? []).map(mapChatMessage);
}

async function deleteChatSession(sessionId) {
    const { error } = await getClient()
        .from("chat_sessions")
        .delete()
        .eq("id", sessionId);

    if (error) throw error;
}

/** Remember a sign-in link by the hash of its token. */
async function createSignInLink(email, tokenHash, expiresAt) {
    const { error } = await getClient()
        .from("sign_in_links")
        .insert({ token_hash: tokenHash, email, expires_at: expiresAt.toISOString() });
    if (error) throw new Error(error.message);
}

/** Use a sign-in link: returns its email the first time, null when unknown, used or expired. */
async function consumeSignInLink(tokenHash) {
    const { data, error } = await getClient()
        .from("sign_in_links")
        .update({ used_at: new Date().toISOString() })
        .eq("token_hash", tokenHash)
        .is("used_at", null)
        .gt("expires_at", new Date().toISOString())
        .select("email")
        .maybeSingle();
    if (error) throw new Error(error.message);
    return data?.email ?? null;
}

// ── Used one-time offers ───────────────────────────────────────────────────
// The first top-up tiers a person has used up (filters.oneTimeTier), so their
// one-time offers stay hidden from them. Keyed by the signed-in email.

function mapUsedOffer(row) {
    return {
        gameId: row.game_id,
        tier: Number(row.tier),
        itemName: row.item_name ?? null,
        sellerName: row.seller_name ?? null,
        markedAt: row.marked_at
    };
}

async function listUsedOffers(email, gameId) {
    if (!email) return [];
    let query = getClient()
        .from("used_one_time_offers")
        .select("game_id, tier, item_name, seller_name, marked_at")
        .eq("email", email);
    if (gameId) query = query.eq("game_id", String(gameId));
    const { data, error } = await query.order("tier", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapUsedOffer);
}

/** The used tiers alone, as numbers, for filters.prepareItemsForCompare. */
async function listUsedTiers(email, gameId) {
    return (await listUsedOffers(email, gameId)).map((offer) => offer.tier);
}

async function markOfferUsed(email, { gameId = DEFAULT_GAME_ID, tier, itemName = null, sellerName = null }) {
    const { data, error } = await getClient()
        .from("used_one_time_offers")
        .upsert(
            { email, game_id: String(gameId), tier, item_name: itemName, seller_name: sellerName, marked_at: new Date().toISOString() },
            { onConflict: "email,game_id,tier" }
        )
        .select("game_id, tier, item_name, seller_name, marked_at")
        .single();
    if (error) throw new Error(error.message);
    return mapUsedOffer(data);
}

async function unmarkOfferUsed(email, gameId, tier) {
    const { error } = await getClient()
        .from("used_one_time_offers")
        .delete()
        .eq("email", email)
        .eq("game_id", String(gameId))
        .eq("tier", tier);
    if (error) throw new Error(error.message);
}

// ── Scrape jobs ────────────────────────────────────────────────────────────
// A scrape runs on the server as a job row, so it survives a closed tab and
// can be started (and watched) by the website or by an AI over MCP.

const JOB_COLUMNS =
    "id, status, game_id, seller_ids, progress, requested_by, attempts, error, created_at, started_at, finished_at, updated_at";

function mapScrapeJob(row) {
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
        updatedAt: row.updated_at
    };
}

const JOB_FIELDS = {
    status: "status",
    progress: "progress",
    sellerIds: "seller_ids",
    error: "error",
    attempts: "attempts",
    startedAt: "started_at",
    finishedAt: "finished_at"
};

async function insertScrapeJob({ sellerIds, gameId, requestedBy = "web", progress = {} }) {
    const { data, error } = await getClient()
        .from("scrape_jobs")
        .insert({
            seller_ids: sellerIds,
            game_id: String(gameId || DEFAULT_GAME_ID),
            requested_by: requestedBy,
            progress
        })
        .select(JOB_COLUMNS)
        .single();
    if (error) throw new Error(error.message);
    return mapScrapeJob(data);
}

async function getScrapeJob(id) {
    const { data, error } = await getClient()
        .from("scrape_jobs")
        .select(JOB_COLUMNS)
        .eq("id", id)
        .maybeSingle();
    if (error) throw new Error(error.message);
    return mapScrapeJob(data);
}

/** The job that is queued or running right now, if any (oldest first). */
async function findActiveScrapeJob() {
    const { data, error } = await getClient()
        .from("scrape_jobs")
        .select(JOB_COLUMNS)
        .in("status", ["queued", "running"])
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
    if (error) throw new Error(error.message);
    return mapScrapeJob(data);
}

/** The newest job, optionally for one game: what the website shows on arrival. */
async function latestScrapeJob(gameId) {
    let query = getClient()
        .from("scrape_jobs")
        .select(JOB_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(1);
    if (gameId) query = query.eq("game_id", String(gameId));
    const { data, error } = await query.maybeSingle();
    if (error) throw new Error(error.message);
    return mapScrapeJob(data);
}

async function listScrapeJobs(limit = 10) {
    const { data, error } = await getClient()
        .from("scrape_jobs")
        .select(JOB_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(limit);
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapScrapeJob);
}

/** Every seller id any scrape has covered, followed today or not. */
async function listScrapedSellerIds() {
    const { data, error } = await getClient().from("scrape_jobs").select("seller_ids");
    if (error) throw new Error(error.message);
    return [...new Set((data ?? []).flatMap((row) => row.seller_ids ?? []).map(String))];
}

/**
 * Patches a job. `onlyIfStatus` makes it conditional, so a job someone just
 * stopped is never flipped back to running or done.
 */
async function updateScrapeJob(id, patch, { onlyIfStatus } = {}) {
    const row = { updated_at: new Date().toISOString() };
    for (const [key, column] of Object.entries(JOB_FIELDS)) {
        if (patch[key] !== undefined) row[column] = patch[key];
    }
    let query = getClient().from("scrape_jobs").update(row).eq("id", id);
    if (onlyIfStatus) query = query.in("status", [].concat(onlyIfStatus));
    const { data, error } = await query.select(JOB_COLUMNS).maybeSingle();
    if (error) throw new Error(error.message);
    return mapScrapeJob(data);
}

/** Takes the oldest queued job and marks it running; null when none is waiting. */
async function claimNextScrapeJob() {
    const { data, error } = await getClient()
        .from("scrape_jobs")
        .select(JOB_COLUMNS)
        .eq("status", "queued")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return updateScrapeJob(
        data.id,
        {
            status: "running",
            startedAt: data.started_at ?? new Date().toISOString(),
            attempts: (data.attempts ?? 0) + 1
        },
        { onlyIfStatus: "queued" }
    );
}

/** Running jobs nobody has touched for a while: their server went away mid-scrape. */
async function listStaleScrapeJobs(olderThanMs) {
    const cutoff = new Date(Date.now() - olderThanMs).toISOString();
    const { data, error } = await getClient()
        .from("scrape_jobs")
        .select(JOB_COLUMNS)
        .eq("status", "running")
        .lt("updated_at", cutoff);
    if (error) throw new Error(error.message);
    return (data ?? []).map(mapScrapeJob);
}

module.exports = {
    assertConfigured,
    initDb,
    insertScrapeJob,
    getScrapeJob,
    findActiveScrapeJob,
    latestScrapeJob,
    listScrapeJobs,
    listScrapedSellerIds,
    updateScrapeJob,
    claimNextScrapeJob,
    listStaleScrapeJobs,
    createSignInLink,
    consumeSignInLink,
    listUsedOffers,
    listUsedTiers,
    markOfferUsed,
    unmarkOfferUsed,
    listSellers,
    addSeller,
    getSeller,
    removeSeller,
    listSnapshots,
    getLatestSnapshotSummary,
    listLatestSnapshotsForGame,
    getSnapshot,
    updateSnapshotItems,
    deleteSnapshot,
    saveSnapshot,
    importSnapshots,
    parseImportPayload,
    backfillSnapshotGames,
    listChatSessions,
    getChatSession,
    createChatSession,
    updateChatSessionTitle,
    appendChatMessages,
    deleteChatSession,
    DEFAULT_SELLER_ID,
    DEFAULT_GAME_ID
};
