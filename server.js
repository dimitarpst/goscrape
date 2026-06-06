// node server.js

const express = require("express");
const cors = require("cors");
const axios = require("axios");
const path = require("path");
const { JSDOM } = require("jsdom");
const db = require("./db");

const app = express();
const PORT = 3000;
const USER_AGENT =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/58.0.3029.110 Safari/537.3";

app.use(cors());
app.use(express.json({ limit: "25mb" }));
app.use(express.static(path.join(__dirname, "client", "dist")));


const clientIndex = path.join(__dirname, "client", "dist", "index.html");

app.get(["/", "/seller/:sellerId"], (req, res) => {
    res.sendFile(clientIndex);
});

function sellerStoreUrl(sellerId, page = 1) {
    return `https://www.kaleoz.com/seller/stores?seller_id=${sellerId}&page=${page}`;
}

async function fetchSellerPage(sellerId, page = 1) {
    const url = sellerStoreUrl(sellerId, page);
    const response = await axios.get(url, {
        headers: { "User-Agent": USER_AGENT }
    });
    return response.data;
}

function parseSellerMeta(html, sellerId) {
    const { document } = new JSDOM(html).window;
    const sellerName =
        document.querySelector(".seller_info .name")?.textContent?.trim() ||
        document.title.split("｜")[0]?.trim() ||
        `Seller ${sellerId}`;
    const totalPages = parseInt(
        document.querySelector(".total_page")?.textContent?.trim() || "1",
        10
    );

    return {
        sellerId: String(sellerId),
        sellerName,
        totalPages: Number.isNaN(totalPages) || totalPages < 1 ? 1 : totalPages
    };
}

app.get("/sellerMeta", async (req, res) => {
    const sellerId = req.query.sellerId;

    if (!sellerId) {
        return res.status(400).json({ error: "sellerId is required" });
    }

    try {
        const html = await fetchSellerPage(sellerId, 1);
        res.json(parseSellerMeta(html, sellerId));
    } catch (error) {
        console.error(`Error fetching seller meta for ${sellerId}:`, error.message);
        res.status(500).json({ error: `Error fetching seller meta: ${error.message}` });
    }
});

app.get("/scrapePage", async (req, res) => {
    const sellerId = req.query.sellerId;
    const page = req.query.page || 1;

    if (!sellerId) {
        return res.status(400).json({ error: "sellerId is required" });
    }

    const url = sellerStoreUrl(sellerId, page);
    console.log(`Scraping seller ${sellerId} page ${page}: ${url}`);

    try {
        const html = await fetchSellerPage(sellerId, page);
        const items = extractData(html);
        const meta = parseSellerMeta(html, sellerId);
        res.json({ sellerId, page, totalPages: meta.totalPages, items });
    } catch (error) {
        console.error(`Error scraping seller ${sellerId} page ${page}:`, error.message);
        res.status(500).json({ error: `Error scraping page ${page}: ${error.message}` });
    }
});

function extractDiamonds(title) {
    const match = title.match(/(\d+)[kK]?/);
    if (match) {
        let diamonds = match[1];
        if (title.toLowerCase().includes("k")) {
            diamonds = (parseInt(diamonds) * 1000).toString();
        }
        if (diamonds === "1") {
            diamonds = "220";
        }
        return diamonds;
    }
    return "N/A";
}

function cleanTitle(title) {
    const patternsToRemove = [
        /\[Instant\]/gi,
        /,/g,
        /, /g,
        / ,/g,
        /Mobile Legends/gi,
        /\(NO LOGIN Information Required\)/gi
    ];

    patternsToRemove.forEach(pattern => {
        title = title.replace(pattern, "");
    });

    return title.replace(/\s+/g, " ").trim();
}

function extractData(html) {
    const { document } = new JSDOM(html).window;
    const productList = document.querySelector("#product_list");

    let items = [];

    if (productList) {
        productList.querySelectorAll("li").forEach(item => {
            const itemNameNode = item.querySelector(".item_name");
            const priceNode = item.querySelector(".price b");

            if (itemNameNode && priceNode) {
                const rawTitle = itemNameNode.textContent.trim();
                let price = priceNode.textContent.replace(/[€$S]/g, "").trim();
                let diamonds = extractDiamonds(rawTitle);
                let pricePerDiamond = "N/A";

                const listedPrice = parseFloat(price);
                if (Number.isNaN(listedPrice)) return;

                const feePercent = 0.044;
                const feeFixed = 0.22;
                const serviceFee = (listedPrice * feePercent) + feeFixed;
                const calculatedPrice = listedPrice + serviceFee;
                price = calculatedPrice.toFixed(2);

                if (diamonds !== "N/A" && diamonds !== "0") {
                    pricePerDiamond = (parseFloat(price) / parseFloat(diamonds)).toFixed(6);
                }

                if (diamonds !== "N/A" && parseInt(diamonds) <= 5000) {
                    if (pricePerDiamond !== "N/A" && parseFloat(pricePerDiamond) > 0.05) {
                        diamonds += "0";
                    }
                }

                const cleanedTitle = cleanTitle(rawTitle);

                if (!cleanedTitle.includes("INDONESIA OK")) {
                    items.push({
                        itemName: cleanedTitle,
                        listedPrice: listedPrice.toFixed(2),
                        serviceFee: serviceFee.toFixed(2),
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
            const html = await fetchSellerPage(sellerId, 1);
            sellerName = parseSellerMeta(html, sellerId).sellerName;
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
        res.json(await db.listSnapshots(req.params.sellerId));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post("/api/sellers/:sellerId/snapshots", async (req, res) => {
    const { items } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: "items array is required" });
    }

    try {
        const saved = await db.saveSnapshot(req.params.sellerId, items);
        res.status(201).json(saved);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get("/api/snapshots/:snapshotId", async (req, res) => {
    try {
        const snapshot = await db.getSnapshot(Number(req.params.snapshotId));

        if (!snapshot) {
            return res.status(404).json({ error: "Snapshot not found" });
        }

        res.json(snapshot);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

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

async function startServer() {
    try {
        await db.initDb();
        const snapshots = await db.listSnapshots(db.DEFAULT_SELLER_ID);

        app.listen(PORT, () => {
            console.log(`🚀 Server running at http://localhost:${PORT}`);
            console.log(`☁️ Supabase ready — ${snapshots.length} snapshot(s) for Elitedias`);
        });
    } catch (error) {
        console.error("Failed to start server:", error.message);
        process.exit(1);
    }
}

startServer();
