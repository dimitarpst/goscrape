// node server.js

const express = require("express");
const cors = require("cors");
const axios = require("axios");
const { JSDOM } = require("jsdom");

const app = express();
const PORT = 3000;

app.use(cors());

app.get("/", (req, res) => {
    res.send("<h1>Welcome to the Kaleoz Scraper API</h1><p>Use /scrapePage?page=1 to fetch data for a single page.</p>");
});

app.get("/scrapePage", async (req, res) => {
    const page = req.query.page || 1;
    const BASE_URL = "https://www.kaleoz.com/seller/stores?seller_id=2382356&page=";
    const url = `${BASE_URL}${page}`;
    console.log(`Scraping page ${page}: ${url}`);

    try {
        const response = await axios.get(url, {
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/58.0.3029.110 Safari/537.3"
            }
        });
        const html = response.data;
        const items = extractData(html);
        res.json({ page: page, items: items });
    } catch (error) {
        console.error(`Error scraping page ${page}:`, error.message);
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
                let rawTitle = itemNameNode.textContent.trim();

                if (rawTitle.includes("Mobile Legends") || rawTitle.includes("Global except Indonesia") || rawTitle.includes("Weekly Diamond Pass")) {
                    let price = priceNode.textContent.replace("€", "").trim();
                    let diamonds = extractDiamonds(rawTitle);
                    let pricePerDiamond = "N/A";

                    let oldPrice = parseFloat(price);
                    let calculatedPrice = (oldPrice * 0.042) + 0.24 + oldPrice;
                    price = calculatedPrice.toFixed(2);

                    if (diamonds !== "N/A" && diamonds !== "0") {
                        pricePerDiamond = (parseFloat(price) / parseFloat(diamonds)).toFixed(6);
                    }

                    if (diamonds !== "N/A" && parseInt(diamonds) <= 5000) {
                        if (pricePerDiamond !== "N/A" && parseFloat(pricePerDiamond) > 0.05) {
                            diamonds += "0";
                        }
                        let cleanedTitle = cleanTitle(rawTitle);
                        items.push({ itemName: cleanedTitle, price, diamonds, pricePerDiamond });
                    }
                }
            }
        });
    } else {
        console.log("No product list found on the page.");
    }

    return items.filter(item => !item.itemName.includes("INDONESIA OK"));
}

app.listen(PORT, () => console.log(`🚀 Server running at http://localhost:${PORT}`));
