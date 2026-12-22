// node server.js

const express = require("express");
const path = require("path");
const db = require("./db");
const { createAskHandler } = require("./chat");
const { buildCrossSellerComparison } = require("./comparison");
const { prepareItemsForCompare, tagOneTimeItems, ML_DEFAULT_MAX_DIAMONDS } = require("./filters");
const kaleoz = require("./kaleoz");
const { configureHosting } = require("./hosting");
const { createScrapeJobRunner } = require("./scrapeJobs");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DEFAULT_GAME_ID = "130";

configureHosting(app);
app.use(express.json({ limit: "25mb" }));

const clientDist = path.join(__dirname, "client", "dist");
const clientIndex = path.join(clientDist, "index.html");

const API_PATHS = new Set(["/sellerMeta", "/sellerGames"]);

function isBackendRoute(urlPath) {
    return urlPath.startsWith("/api/") || API_PATHS.has(urlPath);
}

app.get("/sellerGames", async (req, res) => {
    const sellerId = req.query.sellerId;

    if (!sellerId) {
        return res.status(400).json({ error: "sellerId is required" });
    }

    try {
        const { sellerName, games } = await kaleoz.fetchSellerInfo(sellerId);
        res.json({ sellerId: String(sellerId), sellerName, games });
    } catch (error) {
        console.error(`Error fetching games for ${sellerId}:`, error.message);
        res.status(500).json({ error: `Error fetching games: ${error.message}` });
    }
});

app.get("/sellerMeta", async (req, res) => {
    const sellerId = req.query.sellerId;
    const gameId = req.query.gameId || DEFAULT_GAME_ID;

    if (!sellerId) {
        return res.status(400).json({ error: "sellerId is required" });
    }

    try {
        const context = await kaleoz.loadSellerContext(sellerId, gameId);
        res.json({
            sellerId: String(sellerId),
            sellerName: context.sellerName,
            totalPages: context.totalPages,
            gameId: context.gameId
        });
    } catch (error) {
        console.error(`Error fetching seller meta for ${sellerId}:`, error.message);
        res.status(500).json({ error: `Error fetching seller meta: ${error.message}` });
    }
});

const scrapeJobs = createScrapeJobRunner({
    db,
    loadSellerContext: kaleoz.loadSellerContext,
    scrapeListing: kaleoz.scrapeListing,
    discoverSellers: kaleoz.discoverSellers
});

function jobError(res, error) {
    res.status(error.status || 500).json({ error: error.message });
}

// Start a scrape on the server: { gameId, sellerIds? } (all followed sellers
// when sellerIds is empty). One job at a time; asking during one returns it.
app.post("/api/scrape-jobs", async (req, res) => {
    const { gameId, sellerIds } = req.body ?? {};
    if (sellerIds !== undefined && !Array.isArray(sellerIds)) {
        return res.status(400).json({ error: "sellerIds must be a list" });
    }
    try {
        const { job, joined } = await scrapeJobs.start({ gameId, sellerIds, requestedBy: "web" });
        res.status(joined ? 200 : 202).json({ job, joined });
    } catch (error) {
        jobError(res, error);
    }
});

// The newest job (running or finished), so a page can pick up a scrape that
// started elsewhere, e.g. by an AI.
app.get("/api/scrape-jobs/current", async (req, res) => {
    try {
        const active = await db.findActiveScrapeJob();
        res.json({ job: active ?? (await db.latestScrapeJob(req.query.gameId)) });
    } catch (error) {
        jobError(res, error);
    }
});

app.get("/api/scrape-jobs/:id", async (req, res) => {
    try {
        const job = await db.getScrapeJob(Number(req.params.id));
        if (!job) return res.status(404).json({ error: "No such scrape" });
        res.json({ job });
    } catch (error) {
        jobError(res, error);
    }
});

app.post("/api/scrape-jobs/:id/stop", async (req, res) => {
    try {
        const job = await scrapeJobs.stop(Number(req.params.id));
        if (!job) return res.status(404).json({ error: "No such scrape" });
        res.json({ job });
    } catch (error) {
        jobError(res, error);
    }
});

async function getEnrichedSnapshot(snapshotId) {
    return db.getSnapshot(snapshotId);
}

app.get("/api/sellers", async (req, res) => {
    try {
        res.json(await db.listSellers());
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post("/api/sellers", async (req, res) => {
    const { sellerId, name } = req.body;

    if (!sellerId) {
        return res.status(400).json({ error: "sellerId is required" });
    }

    try {
        let sellerName = name;
        if (!sellerName) {
            ({ sellerName } = await kaleoz.fetchSellerInfo(sellerId));
        }

        const seller = await db.addSeller(String(sellerId), sellerName);
        res.status(201).json(seller);
    } catch (error) {
        console.error(`Error adding seller ${sellerId}:`, error.message);
        res.status(500).json({ error: `Error adding seller: ${error.message}` });
    }
});

app.delete("/api/sellers/:sellerId", async (req, res) => {
    try {
        await db.removeSeller(req.params.sellerId);
        res.status(204).end();
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get("/api/sellers/:sellerId/snapshots", async (req, res) => {
    try {
        res.json(
            await db.listSnapshots(req.params.sellerId, req.query.gameId)
        );
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post("/api/sellers/:sellerId/snapshots", async (req, res) => {
    const { items, gameId, gameName } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: "items array is required" });
    }

    try {
        const saved = await db.saveSnapshot(
            req.params.sellerId,
            items,
            gameId,
            gameName
        );
        res.status(201).json(saved);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.delete("/api/snapshots/:snapshotId", async (req, res) => {
    try {
        const snapshot = await db.getSnapshot(Number(req.params.snapshotId));

        if (!snapshot) {
            return res.status(404).json({ error: "Snapshot not found" });
        }

        await db.deleteSnapshot(Number(req.params.snapshotId));
        res.status(204).end();
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// The newest scrape for a seller and game in one call, so a seller page can
// load its prices alongside the scrape list instead of after it.
app.get("/api/sellers/:sellerId/snapshots/latest", async (req, res) => {
    try {
        const latest = await db.getLatestSnapshotSummary(req.params.sellerId, req.query.gameId);
        if (!latest) return res.status(404).json({ error: "No scrapes yet" });
        const snapshot = await getEnrichedSnapshot(latest.id);
        if (!snapshot) return res.status(404).json({ error: "No scrapes yet" });
        res.json({
            id: snapshot.id,
            sellerId: snapshot.sellerId,
            gameId: snapshot.gameId,
            gameName: snapshot.gameName,
            label: snapshot.label,
            createdAt: snapshot.createdAt,
            items: tagOneTimeItems(snapshot.items, snapshot.gameId)
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get("/api/snapshots/:snapshotId", async (req, res) => {
    try {
        const snapshot = await getEnrichedSnapshot(Number(req.params.snapshotId));

        if (!snapshot) {
            return res.status(404).json({ error: "Snapshot not found" });
        }

        res.json({
            id: snapshot.id,
            sellerId: snapshot.sellerId,
            gameId: snapshot.gameId,
            gameName: snapshot.gameName,
            label: snapshot.label,
            createdAt: snapshot.createdAt,
            items: tagOneTimeItems(snapshot.items, snapshot.gameId)
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

function parseSnapshotMap(raw) {
    if (!raw) return {};

    const map = {};
    for (const part of String(raw).split(",")) {
        const [sellerId, snapshotId] = part.split(":").map((s) => s.trim());
        if (!sellerId || !snapshotId) continue;
        map[sellerId] = Number(snapshotId);
    }
    return map;
}

app.get("/api/sellers/latest-snapshots", async (req, res) => {
    const gameId = req.query.gameId || DEFAULT_GAME_ID;
    const sellerIds = req.query.sellers
        ? String(req.query.sellers).split(",").map((s) => s.trim()).filter(Boolean)
        : undefined;

    try {
        res.json(await db.listLatestSnapshotsForGame(gameId, sellerIds));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get("/api/compare/cross", async (req, res) => {
    const gameId = String(req.query.gameId || DEFAULT_GAME_ID);
    const sellerIds = req.query.sellers
        ? String(req.query.sellers).split(",").map((s) => s.trim()).filter(Boolean)
        : null;
    const snapshotMap = parseSnapshotMap(req.query.snapshotMap);
    const applyMlFilters = req.query.applyMlFilters !== "false";
    const maxDiamonds = Number.parseInt(req.query.maxDiamonds, 10) || ML_DEFAULT_MAX_DIAMONDS;

    try {
        const [latestSummaries, usedOffers] = await Promise.all([
            db.listLatestSnapshotsForGame(gameId, sellerIds ?? undefined),
            db.listUsedOffers(res.locals.email, gameId)
        ]);
        const usedTiers = usedOffers.map((offer) => offer.tier);

        if (latestSummaries.length === 0) {
            return res.json({
                gameId,
                gameName: null,
                sellers: [],
                rows: [],
                usedOffers,
                summary: {
                    totalListings: 0,
                    totalOffers: 0,
                    matchedAcrossSellers: 0,
                    sellerOnlyKeys: {},
                    winCounts: {},
                    avgSpreadPct: null,
                    bestOverall: null
                }
            });
        }

        const selected = latestSummaries.filter(
            (entry) => !sellerIds || sellerIds.includes(entry.sellerId)
        );

        const sellerSnapshots = [];

        for (const entry of selected) {
            const snapshotId = snapshotMap[entry.sellerId] ?? entry.snapshotId;
            const snapshot = await getEnrichedSnapshot(snapshotId);
            if (!snapshot) continue;

            sellerSnapshots.push({
                sellerId: entry.sellerId,
                sellerName: entry.sellerName,
                snapshotId: snapshot.id,
                snapshotLabel: snapshot.label,
                createdAt: snapshot.createdAt,
                items: prepareItemsForCompare(snapshot.items, gameId, {
                    applyMlFilters,
                    maxDiamonds,
                    usedTiers
                })
            });
        }

        const { rows, summary } = buildCrossSellerComparison(
            sellerSnapshots,
            gameId
        );

        res.json({
            gameId,
            gameName: sellerSnapshots[0]
                ? (
                      await db.getSnapshot(sellerSnapshots[0].snapshotId)
                  )?.gameName ?? null
                : null,
            sellers: sellerSnapshots.map((entry) => ({
                sellerId: entry.sellerId,
                sellerName: entry.sellerName,
                snapshotId: entry.snapshotId,
                snapshotLabel: entry.snapshotLabel,
                createdAt: entry.createdAt,
                itemCount: entry.items.length
            })),
            rows,
            summary,
            // The first top-up tiers this person has used: their one-time offers are left out above.
            usedOffers
        });
    } catch (error) {
        console.error("Cross compare error:", error.message);
        res.status(500).json({ error: error.message });
    }
});

// One-time offers ("Limit 1 time / ID", "ONLY ONCE", "1x") work once per game
// account. Marking a tier used hides its one-time offers from this person
// everywhere: the market, the seller pages, the chat and the AI connector.
function parseTier(value) {
    const tier = Number(value);
    return Number.isInteger(tier) && tier > 0 && tier <= 100000 ? tier : null;
}

app.get("/api/used-offers", async (req, res) => {
    try {
        res.json(await db.listUsedOffers(res.locals.email, req.query.gameId));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post("/api/used-offers", async (req, res) => {
    const tier = parseTier(req.body?.tier);
    const gameId = String(req.body?.gameId || DEFAULT_GAME_ID);
    if (!tier) return res.status(400).json({ error: "tier must be a whole number of diamonds, e.g. 500" });
    if (!res.locals.email) return res.status(401).json({ error: "Sign in to continue." });
    const text = (value) => (typeof value === "string" && value.trim() ? value.trim().slice(0, 200) : null);
    try {
        res.status(201).json(
            await db.markOfferUsed(res.locals.email, {
                gameId,
                tier,
                itemName: text(req.body?.itemName),
                sellerName: text(req.body?.sellerName)
            })
        );
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.delete("/api/used-offers/:gameId/:tier", async (req, res) => {
    const tier = parseTier(req.params.tier);
    if (!tier) return res.status(400).json({ error: "tier must be a whole number of diamonds" });
    if (!res.locals.email) return res.status(401).json({ error: "Sign in to continue." });
    try {
        await db.unmarkOfferUsed(res.locals.email, req.params.gameId, tier);
        res.status(204).end();
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get("/api/chat/sessions", async (req, res) => {
    try {
        res.json(await db.listChatSessions());
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post("/api/chat/sessions", async (req, res) => {
    try {
        const title =
            typeof req.body.title === "string" && req.body.title.trim()
                ? req.body.title.trim()
                : "New chat";
        res.json(await db.createChatSession(title));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get("/api/chat/sessions/:sessionId", async (req, res) => {
    try {
        const payload = await db.getChatSession(req.params.sessionId);
        if (!payload) {
            return res.status(404).json({ error: "Chat session not found" });
        }
        res.json(payload);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.delete("/api/chat/sessions/:sessionId", async (req, res) => {
    try {
        await db.deleteChatSession(req.params.sessionId);
        res.json({ ok: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// A chat turn streams its progress line by line; see createAskHandler.
const askHandler = createAskHandler();
app.post("/api/ask", askHandler);
app.post("/api/chat", askHandler);

app.post("/api/sellers/:sellerId/snapshots/import", async (req, res) => {
    try {
        const snapshots = Array.isArray(req.body.snapshots)
            ? req.body.snapshots
            : db.parseImportPayload(JSON.stringify(req.body));

        const imported = await db.importSnapshots(req.params.sellerId, snapshots);
        const total = (await db.listSnapshots(req.params.sellerId)).length;
        res.json({ imported, total });
    } catch (error) {
        res.status(400).json({ error: error.message });
    }
});

function registerClientRoutes() {
    app.use(express.static(clientDist));

    app.get("*", (req, res, next) => {
        if (req.method !== "GET" || isBackendRoute(req.path)) {
            return next();
        }

        res.sendFile(clientIndex, (error) => {
            if (error) {
                res.status(503).send(
                    "Client build missing. Run npm run build, or use Vite at http://localhost:5173 during dev."
                );
            }
        });
    });
}

async function startServer() {
    try {
        // Fail fast on missing Supabase settings, without waiting on the network.
        db.assertConfigured();

        registerClientRoutes();

        const server = app.listen(PORT, "0.0.0.0", () => {
            console.log(`🚀 Server running at http://localhost:${PORT}`);
            // Housekeeping runs once the port is open, so a cold start on Render serves sooner.
            db.initDb()
                .then(() => console.log("☁️ Supabase ready"))
                .catch((error) => console.error("Supabase setup failed:", error.message));
            // Runs scrapes queued by the website or by an AI, and resumes any a restart cut short.
            scrapeJobs.startPolling();
        });

        server.on("error", (error) => {
            if (error.code === "EADDRINUSE") {
                console.error(
                    `Port ${PORT} is already in use. Stop the other server or run: npm run dev`
                );
                process.exit(1);
            }
            throw error;
        });
    } catch (error) {
        console.error("Failed to start server:", error.message);
        process.exit(1);
    }
}

if (require.main === module) {
    startServer();
}

module.exports = {
    app,
    getEnrichedSnapshot,
    scrapeJobs
};
