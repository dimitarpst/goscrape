// node server.js

const express = require("express");
const axios = require("axios");
const path = require("path");
// jsdom is the heaviest module here (most of the boot time on Render's small
// instance), and only scraping needs it, so it loads on the first scrape.
let JSDOMClass = null;
function parseHtml(html) {
    if (!JSDOMClass) JSDOMClass = require("jsdom").JSDOM;
    return new JSDOMClass(html).window.document;
}
const { calculateCheckoutPrice } = require("./checkoutPricing");
const db = require("./db");
const { createAskHandler } = require("./chat");
const { buildCrossSellerComparison } = require("./comparison");
const { prepareItemsForCompare, tagOneTimeItems, isWeeklyDiamondPass, ML_DEFAULT_MAX_DIAMONDS } = require("./filters");
const { createListingUrlEnricher } = require("./listingUrls");
const { configureHosting } = require("./hosting");
const { createScrapeJobRunner } = require("./scrapeJobs");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const KALEOZ_BASE = "https://www.kaleoz.com";
// A hung Kaleoz request must not stall a scrape job forever.
const KALEOZ_TIMEOUT_MS = 30000;
const DEFAULT_GAME_ID = "130";
const PGR_GAME_ID = "525";
const USER_AGENT =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/58.0.3029.110 Safari/537.3";

configureHosting(app);
app.use(express.json({ limit: "25mb" }));

const clientDist = path.join(__dirname, "client", "dist");
const clientIndex = path.join(clientDist, "index.html");

const API_PATHS = new Set(["/scrapePage", "/sellerMeta", "/sellerGames"]);

function isBackendRoute(urlPath) {
    return urlPath.startsWith("/api/") || API_PATHS.has(urlPath);
}

function sellerStoreUrl(sellerId) {
    return `${KALEOZ_BASE}/seller/stores?seller_id=${sellerId}`;
}

function parseCookies(setCookieHeader) {
    return (setCookieHeader ?? [])
        .map((cookie) => cookie.split(";")[0])
        .join("; ");
}

async function fetchSellerPageHtml(sellerId) {
    const response = await axios.get(sellerStoreUrl(sellerId), {
        headers: { "User-Agent": USER_AGENT },
        timeout: KALEOZ_TIMEOUT_MS
    });

    return {
        html: response.data,
        cookies: parseCookies(response.headers["set-cookie"])
    };
}

function parseSellerName(html, sellerId) {
    const document = parseHtml(html);
    return (
        document.querySelector(".seller_info .name")?.textContent?.trim() ||
        document.title.split("｜")[0]?.trim() ||
        `Seller ${sellerId}`
    );
}

function parseGames(html) {
    const document = parseHtml(html);
    const select = document.querySelector("#game_name");

    if (!select) return [];

    return [...select.querySelectorAll("option")]
        .map((option) => ({
            id: option.getAttribute("value"),
            name: option.textContent.trim()
        }))
        .filter((game) => game.id && game.id !== "0");
}

async function postKaleozAjax(path, data, cookies, sellerId) {
    const response = await axios.post(
        `${KALEOZ_BASE}${path}`,
        new URLSearchParams(data).toString(),
        {
            headers: {
                "User-Agent": USER_AGENT,
                "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                "X-Requested-With": "XMLHttpRequest",
                Cookie: cookies,
                Referer: sellerStoreUrl(sellerId)
            },
            timeout: KALEOZ_TIMEOUT_MS,
            responseType: path === "/ajax/seller-store" ? "text" : "json",
            validateStatus: () => true
        }
    );

    return response;
}

async function fetchFilteredStorePage(sellerId, gameId, page, cookies) {
    const response = await postKaleozAjax(
        "/ajax/seller-store",
        {
            gid: gameId,
            seller_id: sellerId,
            category_name: 0,
            sort: "price|asc",
            page,
            keyword: ""
        },
        cookies,
        sellerId
    );

    if (response.status !== 200) {
        throw new Error(`Kaleoz store request failed (${response.status})`);
    }

    return response.data;
}

async function fetchFilteredTotalPages(sellerId, gameId, cookies) {
    const response = await postKaleozAjax(
        "/ajax/show_seller_servers",
        { gid: gameId, seller_id: sellerId },
        cookies,
        sellerId
    );

    if (response.status !== 200 || !response.data) {
        return 1;
    }

    const totalPages = parseInt(response.data.total_page, 10);
    return Number.isNaN(totalPages) || totalPages < 1 ? 1 : totalPages;
}

async function loadSellerContext(sellerId, gameId = DEFAULT_GAME_ID) {
    const { html, cookies } = await fetchSellerPageHtml(sellerId);
    const totalPages = await fetchFilteredTotalPages(sellerId, gameId, cookies);

    return {
        html,
        cookies,
        sellerName: parseSellerName(html, sellerId),
        games: parseGames(html),
        totalPages,
        gameId: String(gameId)
    };
}

app.get("/sellerGames", async (req, res) => {
    const sellerId = req.query.sellerId;

    if (!sellerId) {
        return res.status(400).json({ error: "sellerId is required" });
    }

    try {
        const { html } = await fetchSellerPageHtml(sellerId);
        res.json({
            sellerId: String(sellerId),
            sellerName: parseSellerName(html, sellerId),
            games: parseGames(html)
        });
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
        const context = await loadSellerContext(sellerId, gameId);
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

app.get("/scrapePage", async (req, res) => {
    const sellerId = req.query.sellerId;
    const page = parseInt(req.query.page, 10) || 1;
    const gameId = req.query.gameId || DEFAULT_GAME_ID;

    if (!sellerId) {
        return res.status(400).json({ error: "sellerId is required" });
    }

    console.log(
        `Scraping seller ${sellerId} game ${gameId} page ${page}`
    );

    try {
        const { cookies, totalPages } = await loadSellerContext(sellerId, gameId);
        const html = await fetchFilteredStorePage(sellerId, gameId, page, cookies);
        const items = extractData(html, String(gameId));

        res.json({
            sellerId,
            gameId: String(gameId),
            page,
            totalPages,
            items
        });
    } catch (error) {
        console.error(
            `Error scraping seller ${sellerId} game ${gameId} page ${page}:`,
            error.message
        );
        res.status(500).json({ error: `Error scraping page ${page}: ${error.message}` });
    }
});

function extractDiamonds(title) {
    if (isWeeklyDiamondPass(title)) {
        return "220";
    }

    // "OPEN 24 HOURS!!" is opening hours, not a pack size.
    title = title.replace(/\bopen\s*24\s*(?:hours?|hrs?|h)\b/gi, " ");

    const bonusMatch = title.match(
        /(\d+)\s*\+\s*(\d+)\s*(?:[Dd]iamond|[Dd]aimond|[Cc]rystal)/i
    );
    if (bonusMatch) {
        return String(
            parseInt(bonusMatch[1], 10) + parseInt(bonusMatch[2], 10)
        );
    }

    // "27.864 DIAMONDS" is 27864: a dot or comma before three digits groups thousands.
    const amountMatch = title.match(
        /(\d{1,3}(?:[.,]\d{3})+|\d+)([kK])?\s*(?:[Dd]iamond|[Dd]aimond|[Cc]rystal|[Bb]-[Cc]hip)/i
    );
    if (amountMatch) {
        const base = parseInt(amountMatch[1].replace(/[.,]/g, ""), 10);
        return amountMatch[2] ? String(base * 1000) : String(base);
    }

    const kMatch = title.match(/(\d+)([kK])\b/);
    if (kMatch) {
        return String(parseInt(kMatch[1], 10) * 1000);
    }

    const fallback = title.match(/(\d+)/);
    if (fallback) {
        return fallback[1] === "1" ? "220" : fallback[1];
    }

    return "N/A";
}

function isGlobalListing(itemName) {
    const upper = itemName.toUpperCase();

    if (upper.includes("GLOBAL EXCEPT")) return true;
    if (upper.includes("(GL)")) return true;
    if (/\bNO\s+INDONESIA\b/.test(upper)) return true;
    if (/\bNO\s+MALAYSIA\b/.test(upper)) return true;

    const regionalOnlyPatterns = [
        /\bINDONESIA\s+OK\b/i,
        /\bINDONESIA\s+ONLY\b/i,
        /\(\s*INDONESIA\b/i,
        /\bMALAYSIA\s+ONLY\b/i,
        /\(\s*MALAYSIA\b/i,
        /\bMALAYSIA\b/i,
        /\bSINGAPORE\b/i,
        /\bPHILIPPINES?\b/i,
        /\bVIETNAM\b/i,
        /\bRUSSIA(N)?\b/i
    ];

    return !regionalOnlyPatterns.some((pattern) => pattern.test(itemName));
}

function cleanTitle(title, gameId = DEFAULT_GAME_ID) {
    const patternsToRemove = [
        /\[[^\]]+\]\s*/g,
        /\(NO LOGIN Information Required\)/gi,
        /\s*(?:via|Top up)\s+UID\s+By\s+[\w.]+\s*/gi,
        /\s*open\s+24\s*hr\.?/gi
    ];

    if (String(gameId) === DEFAULT_GAME_ID) {
        patternsToRemove.push(
            /Mobile Legends:\s*/gi,
            /Mobile Legends\s*/gi,
            /Bang Bang\s*\([^)]+\)\s*[-–]?\s*/gi
        );
    }

    patternsToRemove.forEach((pattern) => {
        title = title.replace(pattern, "");
    });

    return title
        .replace(/^[\s:–\-]+/, "")
        .replace(/\s+/g, " ")
        .trim();
}

function extractQuantity(title, gameId = DEFAULT_GAME_ID) {
    if (String(gameId) === PGR_GAME_ID) {
        const rcMatch = title.match(/(\d+)\s*RC\b/i);
        if (rcMatch) return rcMatch[1];
    }

    if (String(gameId) === DEFAULT_GAME_ID) {
        return extractDiamonds(title);
    }

    const unitMatch = title.match(
        /(\d+)([kK])?\s*(?:RC|Crystals?|Coins?|Gems?|Diamonds?|UC|VP)\b/i
    );
    if (unitMatch) {
        const base = parseInt(unitMatch[1], 10);
        return unitMatch[2] ? String(base * 1000) : String(base);
    }

    const fallback = title.match(/(\d+)/);
    return fallback ? fallback[1] : "N/A";
}

function shouldApplyMlFilters(gameId) {
    return String(gameId) === DEFAULT_GAME_ID;
}

function normalizeKaleozImage(url) {
    if (!url) return null;
    return url.replace(/!thumb$/i, "").split("?")[0];
}

function normalizeListingUrl(href) {
    if (!href) return null;
    const trimmed = href.trim();
    if (!trimmed) return null;

    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
        return trimmed.split("?")[0];
    }

    return `${KALEOZ_BASE}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`.split(
        "?"
    )[0];
}

function extractListingUrl(item) {
    const linkNode =
        item.querySelector("a.itn") ??
        item.querySelector('a[href*="/buy/"]') ??
        item.querySelector("a[href]");

    return normalizeListingUrl(linkNode?.getAttribute("href"));
}

function extractData(html, gameId = DEFAULT_GAME_ID) {
    const document = parseHtml(html);
    const productList = document.querySelector("#product_list");

    let items = [];

    if (productList) {
        productList.querySelectorAll("li").forEach(item => {
            const itemNameNode = item.querySelector(".item_name");
            const priceNode = item.querySelector(".price b");
            const imageNode = item.querySelector("img.ItemPic");

            if (itemNameNode && priceNode) {
                const rawTitle = itemNameNode.textContent.trim();
                let price = priceNode.textContent.replace(/[€$S]/g, "").trim();
                let diamonds = extractQuantity(rawTitle, gameId);
                let pricePerDiamond = "N/A";

                const listedPrice = parseFloat(price);
                if (Number.isNaN(listedPrice)) return;

                const pricing = calculateCheckoutPrice(listedPrice);
                if (!pricing) return;
                price = pricing.price;

                // The count is the listing's own. A price that looks too high for it stays too high: Kaleoz sells
                // KarirGaming's "86 Diamond" at €11.26 as 86 diamonds, not 860.
                if (diamonds !== "N/A" && diamonds !== "0") {
                    pricePerDiamond = (parseFloat(price) / parseFloat(diamonds)).toFixed(6);
                }

                const cleanedTitle = cleanTitle(rawTitle, gameId);
                const includeItem = shouldApplyMlFilters(gameId)
                    ? isGlobalListing(cleanedTitle)
                    : true;

                if (includeItem) {
                    items.push({
                        itemName: cleanedTitle,
                        imageUrl: normalizeKaleozImage(imageNode?.getAttribute("data-original")),
                        listingUrl: extractListingUrl(item),
                        listedPrice: pricing.listedPrice,
                        serviceFee: pricing.serviceFee,
                        price,
                        diamonds,
                        pricePerDiamond
                    });
                }
            }
        });
    } else {
        console.log("No product list found on the page.");
    }

    return items;
}

const listingUrlEnricher = createListingUrlEnricher({
    loadSellerContext,
    fetchFilteredStorePage,
    extractData
});

const scrapeJobs = createScrapeJobRunner({
    db,
    loadSellerContext,
    fetchFilteredStorePage,
    extractData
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

async function getEnrichedSnapshot(snapshotId, { enrich = true } = {}) {
    const snapshot = await db.getSnapshot(snapshotId);
    if (!snapshot) return null;
    if (!enrich) return snapshot;

    return listingUrlEnricher.enrichSnapshot(snapshot, {
        patchDb: db.updateSnapshotItems
    });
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
            const { html } = await fetchSellerPageHtml(sellerId);
            sellerName = parseSellerName(html, sellerId);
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
        const snapshot = await getEnrichedSnapshot(latest.id, { enrich: res.locals.isAdmin });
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
        const snapshot = await getEnrichedSnapshot(Number(req.params.snapshotId), {
            enrich: res.locals.isAdmin
        });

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
            const snapshot = await getEnrichedSnapshot(snapshotId, { enrich: res.locals.isAdmin });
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
    listingUrlEnricher,
    scrapeJobs,
    loadSellerContext,
    fetchFilteredStorePage,
    extractData,
    extractQuantity
};
