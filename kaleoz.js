// Kaleoz as it works since its December 2026 redesign.
//
// A seller's store, /seller/<id>?game_id=<gid>, lists their listings for one game as cards (15 a page), without
// prices. A card is one of two kinds:
//   - "topup": the seller's Top Up page for one region, /seller/<id>/<game>/<category>, named like
//     "Mobile Legends: Bang Bang - Global 2". Its packs are the region's official denominations.
//   - "offer": a Game Offers listing, /<game>/<category>/<itemId>, with the seller's own title, which is where any
//     region rules are written ("GLOBAL EXCEPT MALAYSIA…", "Mobile Legends (Indonesia)").
// Opening a card shows its packs as radio buttons in #sku_list: each has its own item id, price (data-price) and stock.
// Prices follow the session's currency, so a session first saves EUR as its currency, and every page is checked.
//
// The marketplace, /<game>, is where a buyer starts: a tile per region (Global, Global 2, Malaysia…) and one for Game
// Offers. A region page lists its packs, and ?denomination_id=<pack> the sellers of that pack. discoverSellers reads
// those lists, so a scrape also finds sellers nobody has added yet.

const axios = require("axios");
const { calculateCheckoutPrice } = require("./checkoutPricing");
const { isGlobalItem, isWeeklyDiamondPass } = require("./filters");

const KALEOZ_BASE = "https://www.kaleoz.com";
const CURRENCY = "EUR";
// A hung Kaleoz request must not stall a scrape job forever.
const TIMEOUT_MS = 30000;
// A session (its cookie holds the currency) is renewed after this long.
const SESSION_TTL_MS = 20 * 60 * 1000;
const USER_AGENT =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const DEFAULT_GAME_ID = "130";
const PGR_GAME_ID = "525";
// Each game's marketplace page.
const GAME_SLUGS = {
    [DEFAULT_GAME_ID]: "mobile-legends",
    [PGR_GAME_ID]: "punishing-gray-raven-global"
};
// How many marketplace pages are read at once while looking for sellers.
const DISCOVERY_CONCURRENCY = 4;

// jsdom is the heaviest module here (most of the boot time on Render's small instance), and only scraping needs it.
let JSDOMClass = null;
function parseHtml(html) {
    if (!JSDOMClass) JSDOMClass = require("jsdom").JSDOM;
    return new JSDOMClass(html).window.document;
}

const text = (node) => (node?.textContent ?? "").replace(/\s+/g, " ").trim();

function absoluteUrl(href) {
    if (!href) return null;
    try {
        return new URL(href.trim(), KALEOZ_BASE).toString();
    } catch {
        return null;
    }
}

function sellerStoreUrl(sellerId) {
    return `${KALEOZ_BASE}/seller/${encodeURIComponent(sellerId)}`;
}

function storePageUrl(sellerId, gameId, page = 1) {
    const params = new URLSearchParams({ game_id: String(gameId), order_by: "sales", page: String(page) });
    return `${sellerStoreUrl(sellerId)}?${params}`;
}

function normalizeImage(url) {
    if (!url) return null;
    return absoluteUrl(url)?.split("?")[0] ?? null;
}

// ---------------------------------------------------------------------------------------------------------------
// Session

function cookieJar() {
    const cookies = new Map();
    return {
        take(setCookie) {
            for (const line of setCookie ?? []) {
                const [pair] = line.split(";");
                const at = pair.indexOf("=");
                if (at > 0) cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim());
            }
        },
        header() {
            return [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
        }
    };
}

/** The currency a page's prices are in (its buyer_currency), or null on pages without prices. */
function pageCurrency(html) {
    const match = String(html).match(/var\s+buyer_currency\s*=\s*\{[^}]*"code"\s*:\s*"([A-Z]{3})"/);
    return match ? match[1] : null;
}

class KaleozError extends Error {}

/**
 * A browsing session whose prices are in euros. Kaleoz picks a currency by the visitor's country (Render's servers
 * would get US$), so the session saves EUR first, the way the site's own "Language and Currency" dialog does.
 */
function createSession({ http = axios, currency = CURRENCY, timeoutMs = TIMEOUT_MS } = {}) {
    const jar = cookieJar();
    let ready = null;
    const startedAt = Date.now();

    async function request(method, url, { data, headers = {}, json = false } = {}) {
        const response = await http.request({
            method,
            url,
            data,
            headers: { "User-Agent": USER_AGENT, "Accept-Language": "en", Cookie: jar.header(), ...headers },
            timeout: timeoutMs,
            maxRedirects: 5,
            responseType: json ? "json" : "text",
            validateStatus: () => true
        });
        jar.take(response.headers?.["set-cookie"]);
        return response;
    }

    async function init() {
        await request("GET", `${KALEOZ_BASE}/`);
        const saved = await request("POST", `${KALEOZ_BASE}/api/user/save-ui-setting`, {
            data: JSON.stringify({ language: "en", currency }),
            headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest", Referer: `${KALEOZ_BASE}/` },
            json: true
        });
        const body = typeof saved.data === "string" ? safeJson(saved.data) : saved.data;
        if (saved.status !== 200 || body?.errcode !== 200) {
            throw new KaleozError(`Kaleoz didn't take ${currency} as the currency (${saved.status}).`);
        }
    }

    /** A page's HTML. Refuses a page whose prices aren't in the session's currency. */
    async function getPage(url) {
        if (!ready) ready = init().catch((error) => {
            ready = null;
            throw error;
        });
        await ready;
        const response = await request("GET", url);
        if (response.status === 404) return null;
        if (response.status !== 200) {
            throw new KaleozError(`Kaleoz answered ${response.status} for ${new URL(url).pathname}`);
        }
        const html = String(response.data ?? "");
        if (/<title>\s*Just a moment|cf-challenge|challenge-platform\/h\/[bg]\/orchestrate/i.test(html)) {
            throw new KaleozError("Kaleoz's bot check (Cloudflare) stopped the request.");
        }
        const shown = pageCurrency(html);
        if (shown && shown !== currency) {
            throw new KaleozError(`Kaleoz showed prices in ${shown}, not ${currency}.`);
        }
        return html;
    }

    return { getPage, currency, get age() { return Date.now() - startedAt; } };
}

function safeJson(raw) {
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

let shared = null;
/** One session for the whole server, renewed when it's old or a page came back in the wrong currency. */
function session() {
    if (!shared || shared.age > SESSION_TTL_MS) shared = createSession();
    return shared;
}

async function getPage(url) {
    try {
        return await session().getPage(url);
    } catch (error) {
        // A lost cookie shows as the wrong currency: start over once.
        if (!(error instanceof KaleozError) || !/showed prices in/.test(error.message)) throw error;
        shared = createSession();
        return shared.getPage(url);
    }
}

// ---------------------------------------------------------------------------------------------------------------
// Store pages

/** A store page: the seller's name, the games they sell, one page of cards and how many pages there are. */
function parseStorePage(html, sellerId) {
    const document = parseHtml(html);
    // The page title starts with the seller's own name; the store's display name can differ ("Elitedias's Store",
    // "InblackmTHInblackmTH").
    const sellerName =
        document.title.split(/[|｜]/)[0]?.trim() ||
        text(document.querySelector("#StoreHeader b.name")) ||
        document.querySelector("#Breadcrumbs li:last-child a")?.getAttribute("title")?.trim() ||
        (sellerId ? `Seller ${sellerId}` : null);

    const fromSelect = [...document.querySelectorAll('select[name="game"] option')]
        .map((option) => ({ id: option.getAttribute("value"), name: text(option) }));
    const fromTags = [...document.querySelectorAll("#game_filter .tag[data-game]")]
        .map((tag) => ({ id: tag.getAttribute("data-game"), name: text(tag) }));
    const games = [...fromSelect, ...fromTags].filter((game) => game.id && game.id !== "0" && game.name);

    const cards = [...document.querySelectorAll("#product_list a.item")]
        .map((anchor) => {
            const url = absoluteUrl(anchor.getAttribute("href"));
            if (!url) return null;
            const path = new URL(url).pathname;
            const image = anchor.querySelector("img");
            return {
                url,
                name: text(anchor.querySelector(".name")),
                kind: /^\/seller\/\d+\//.test(path) ? "topup" : "offer",
                imageUrl: normalizeImage(image?.getAttribute("data-src") || image?.getAttribute("src"))
            };
        })
        .filter(Boolean);

    const pager = document.querySelector("#item_list_pager .pager")?.getAttribute("data-title") ?? "";
    const pagerMatch = pager.match(/(\d+)\s*\/\s*(\d+)/);
    const totalPages = pagerMatch ? Math.max(1, Number(pagerMatch[2])) : 1;
    // "The store is currently closed. Temporarily unavailable for purchases.": the packs still show, but can't be bought.
    const closed = Boolean(document.querySelector(".store_closed"));

    return { sellerName, games, cards, totalPages, closed };
}

async function fetchStorePage(sellerId, gameId, page = 1) {
    const html = await getPage(page === 1 && !gameId ? sellerStoreUrl(sellerId) : storePageUrl(sellerId, gameId, page));
    if (html === null) throw new KaleozError(`Kaleoz has no seller ${sellerId}.`);
    return parseStorePage(html, sellerId);
}

/** The seller's name and the games they sell, from their store page. */
async function fetchSellerInfo(sellerId) {
    const { sellerName, games } = await fetchStorePage(sellerId, null, 1);
    return { sellerName, games };
}

/**
 * Everything a scrape needs to know up front: the seller's name and every listing (card) they have for the game.
 * `totalPages` is the number of listings, each scraped as one step. A closed store has none: nothing in it can be bought.
 */
async function loadSellerContext(sellerId, gameId = DEFAULT_GAME_ID) {
    const first = await fetchStorePage(sellerId, gameId, 1);
    if (first.closed) {
        return {
            sellerId: String(sellerId),
            sellerName: first.sellerName,
            gameId: String(gameId),
            listings: [],
            totalPages: 0,
            closed: true
        };
    }
    const cards = [...first.cards];
    for (let page = 2; page <= Math.min(first.totalPages, 20); page++) {
        const next = await fetchStorePage(sellerId, gameId, page);
        cards.push(...next.cards);
    }
    // The same listing can show on two pages if the order shifts mid-read.
    const seen = new Set();
    const listings = cards.filter((card) => !seen.has(card.url) && seen.add(card.url));
    return {
        sellerId: String(sellerId),
        sellerName: first.sellerName,
        gameId: String(gameId),
        listings,
        totalPages: listings.length,
        closed: false
    };
}

// ---------------------------------------------------------------------------------------------------------------
// Regions (Mobile Legends)

// The countries Kaleoz has Top Up pages for, and the others sellers name in their titles.
const COUNTRIES = [
    ["Indonesia", /\bINDONESIA\b|\bINDO\b/i],
    ["Malaysia", /\bMALAYSIA\b/i],
    ["Singapore", /\bSINGAPORE\b/i],
    ["Philippines", /\bPHILIPPINES?\b|\bPHILIPINES\b/i],
    ["Thailand", /\bTHAILAND\b/i],
    ["United States", /\bUNITED\s+STATES\b|\bU\.?S\.?A\b|\bAMERICA\b/i],
    ["Brazil", /\bBRA[SZ]IL\b/i],
    ["Turkey", /\bTURKEY\b|\bT[UÜ]RKIYE\b/i],
    ["Russia", /\bRUSSIA(?:N)?\b/i],
    ["Myanmar", /\bMYANMAR\b/i],
    ["Vietnam", /\bVIETNAM\b/i],
    ["Cambodia", /\bCAMBODIA\b/i],
    ["India", /\bINDIA\b/i]
];
const COUNTRY_ALTERNATION = "INDONESIA|INDO|MALAYSIA|SINGAPORE|PHILIPPINES?|THAILAND|UNITED\\s+STATES|USA|AMERICA|BRA[SZ]IL|TURKEY|RUSSIA|MYANMAR|VIETNAM|CAMBODIA|INDIA";
const ONLY_COUNTRY = new RegExp(`\\bONLY\\s*\\(?\\s*(?:${COUNTRY_ALTERNATION})\\b|\\b(?:${COUNTRY_ALTERNATION})\\s*(?:REGION\\s*|SERVER\\s*|ACCOUNTS?\\s*)?(?:ONLY|OK)\\b`, "i");
const GLOBAL_WORDING = /\bGLOBAL\b|\(GL\)|\bALL\s+REGIONS?\b|\bNOT\s+SUPPORT(?:ED)?\b|\bEXCEPT\b|\bNO\s+(?:MY|SG|PH|ID|US|INDONESIA|MALAYSIA|SINGAPORE|PHILIPPINES?|RUSSIA)\b/i;

function countryIn(value) {
    return COUNTRIES.find(([, pattern]) => pattern.test(value))?.[0] ?? null;
}

/** A Top Up card's region: "Mobile Legends: Bang Bang - Global 2" is "Global 2". Null when the name has none. */
function regionOfTopUp(cardName) {
    const tail = String(cardName ?? "").split(/\s+-\s+/).slice(1).join(" - ");
    const region = tail.replace(/\btop\s*-?\s*up\b/gi, "").replace(/\s+/g, " ").trim();
    return region || null;
}

/** The region one text names: "ONLY <country>" first, then global wording, then a country on its own; else null. */
function regionNamedIn(value) {
    if (!value) return null;
    const only = value.match(ONLY_COUNTRY);
    if (only) return countryIn(only[0]) ?? "Global";
    if (GLOBAL_WORDING.test(value)) return "Global";
    return countryIn(value);
}

/**
 * A Game Offers pack's region. The pack's own name wins ("Weekly Diamond Pass Brazil" in a listing for every region),
 * then the listing's title, then its delivery note: in each, "ONLY <country>", then any global wording ("GLOBAL
 * EXCEPT…", "Not Support US/…", "ALL REGION"), then a country named on its own. A pack none of them place is taken as
 * global, as the old scraper did.
 */
function regionOfOffer(title, delivery = "", packName = "") {
    return regionNamedIn(packName) ?? regionNamedIn(title) ?? regionNamedIn(delivery) ?? "Global";
}

// ---------------------------------------------------------------------------------------------------------------
// Pack names

function extractDiamonds(title) {
    // 220 a pass; "Weekly diamonds Pass (2x)+ 56 Diamonds" is two passes and 56 more.
    if (isWeeklyDiamondPass(title)) {
        const times = String(title).match(/\(\s*(\d)\s*x\s*\)/i);
        const extra = String(title).match(/\+\s*(\d+)\s*diamonds?/i);
        return String(220 * (times ? Number(times[1]) : 1) + (extra ? Number(extra[1]) : 0));
    }

    // Opening hours and purchase limits are not pack sizes.
    title = String(title)
        .replace(/\bopen\s*24\s*(?:hours?|hrs?|h)\b/gi, " ")
        .replace(/\(?\s*first\s*(?:recharge|top\s*-?\s*up)\s*bonus\s*:?\s*\+?\s*\d+\s*\)?/gi, " ")
        .replace(/\blimit(?:ed)?\s*(?:to\s*)?\d+\s*times?(?:\s*\/\s*\w+)?/gi, " ")
        .replace(/\b\d+\s*(?:times?\s*)?per\s*(?:day|week|month|id|account)\b/gi, " ");

    const num = "(\\d{1,3}(?:,\\d{3})+|\\d+)";

    // "500+500 Diamonds (Normal 565)": the first figures are an account's first top-up, 565 is every other time.
    const normal = title.match(new RegExp(`\\(\\s*normal\\s*:?\\s*${num}`, "i"));
    if (normal) return normal[1].replace(/,/g, "");

    // "38 Diamonds + 4 Bonus" is 42.
    const bonusAfter = title.match(new RegExp(`${num}\\s*(?:diamonds?|daimonds?)\\s*\\+\\s*${num}\\s*bonus`, "i"));
    if (bonusAfter) {
        return String(parseInt(bonusAfter[1].replace(/,/g, ""), 10) + parseInt(bonusAfter[2].replace(/,/g, ""), 10));
    }

    // "1860+335 (2195) Diamonds": the total is written out.
    const withTotal = title.match(new RegExp(`${num}\\s*\\+\\s*${num}\\s*\\(\\s*${num}\\s*\\)\\s*(?:diamonds?|daimonds?|crystals?)`, "i"));
    if (withTotal) return withTotal[3].replace(/,/g, "");

    // "253 + 25 Bonus Diamonds", "500 + 65=565 Diamonds", "78 + 8 Diamonds".
    const bonusMatch = title.match(
        new RegExp(`${num}\\s*\\+\\s*${num}\\s*(?:=\\s*\\d[\\d,]*\\s*)?(?:bonus\\s*)?(?:diamonds?|daimonds?|crystals?)`, "i")
    );
    if (bonusMatch) {
        return String(parseInt(bonusMatch[1].replace(/,/g, ""), 10) + parseInt(bonusMatch[2].replace(/,/g, ""), 10));
    }

    // "27.864 DIAMONDS" is 27864, "1,412 Diamonds" 1412: a dot or comma before three digits groups thousands.
    const amountMatch = title.match(
        /(\d{1,3}(?:[.,]\d{3})+|\d+)([kK])?\s*(?:[Dd]iamond|[Dd]aimond|[Cc]rystal|[Bb]-[Cc]hip)/i
    );
    if (amountMatch) {
        const base = parseInt(amountMatch[1].replace(/[.,]/g, ""), 10);
        return amountMatch[2] ? String(base * 1000) : String(base);
    }

    // "278 (251 + 27 Bonus)" without the word diamonds.
    const splitOnly = title.match(new RegExp(`${num}\\s*\\+\\s*${num}\\s*bonus`, "i"));
    if (splitOnly) {
        return String(parseInt(splitOnly[1].replace(/,/g, ""), 10) + parseInt(splitOnly[2].replace(/,/g, ""), 10));
    }

    // Bundles and passes other than the Weekly Diamond Pass have no diamond count.
    if (/\b(?:bundle|pass|member(?:ship)?|starlight|coupon|skin|card)\b/i.test(title)) return "N/A";

    const kMatch = title.match(/(\d+)([kK])\b/);
    if (kMatch) return String(parseInt(kMatch[1], 10) * 1000);

    const fallback = title.match(/(\d+)/);
    return fallback ? fallback[1] : "N/A";
}

function extractQuantity(title, gameId = DEFAULT_GAME_ID) {
    if (String(gameId) === PGR_GAME_ID) {
        const rcMatch = String(title).match(/(\d[\d,]*)\s*(?:RC|Rainbow\s*Cards?)\b/i);
        if (rcMatch) return rcMatch[1].replace(/,/g, "");
    }

    if (String(gameId) === DEFAULT_GAME_ID) return extractDiamonds(title);

    const unitMatch = String(title).match(/(\d+)([kK])?\s*(?:RC|Crystals?|Coins?|Gems?|Diamonds?|UC|VP)\b/i);
    if (unitMatch) {
        const base = parseInt(unitMatch[1], 10);
        return unitMatch[2] ? String(base * 1000) : String(base);
    }

    const fallback = String(title).match(/(\d+)/);
    return fallback ? fallback[1] : "N/A";
}

function cleanTitle(title, gameId = DEFAULT_GAME_ID) {
    const patternsToRemove = [
        /\[[^\]]+\]\s*/g,
        /\(NO LOGIN Information Required\)/gi,
        /\s*(?:via|Top up)\s+UID\s+By\s+[\w.]+\s*/gi,
        /\s*open\s+24\s*hr\.?/gi
    ];

    if (String(gameId) === DEFAULT_GAME_ID) {
        patternsToRemove.push(/Mobile Legends:\s*/gi, /Mobile Legends\s*/gi, /Bang Bang\s*\([^)]+\)\s*[-–]?\s*/gi);
    }

    for (const pattern of patternsToRemove) title = String(title).replace(pattern, "");

    return title.replace(/^[\s:–\-]+/, "").replace(/\s+/g, " ").trim();
}

// ---------------------------------------------------------------------------------------------------------------
// Listing pages

/** Each pack's own link: a Top Up page opens on it with ?item_id=, a Game Offers listing by its own item id. */
function packUrl(card, itemId) {
    const url = new URL(card.url);
    if (card.kind === "topup") {
        url.search = "";
        url.searchParams.set("item_id", itemId);
        return url.toString();
    }
    url.search = "";
    url.pathname = url.pathname.replace(/\/\d+\/?$/, `/${itemId}`);
    return url.toString();
}

/** The packs on a listing page: one item per pack in stock, priced in euros with the card fee. */
function parseListingPage(html, card, gameId = DEFAULT_GAME_ID) {
    const document = parseHtml(html);
    const isMl = String(gameId) === DEFAULT_GAME_ID;
    const listingTitle = card.kind === "offer" ? text(document.querySelector("h1")) || card.name : card.name;
    const delivery = text(document.querySelector("#delivery_instruction"));
    const regionOf = (skuName) =>
        !isMl
            ? null
            : card.kind === "topup"
                ? regionOfTopUp(card.name) ?? "Global"
                : regionOfOffer(listingTitle, delivery, skuName);
    const imageUrl = card.imageUrl ?? null;

    const items = [];
    for (const input of document.querySelectorAll("#sku_list input[type=radio]")) {
        const label = input.closest("label");
        const skuName = (input.getAttribute("data-title") || text(label?.querySelector(".sku")) || "").replace(/\s+/g, " ").trim();
        const itemId = input.getAttribute("value");
        const listed = Number.parseFloat(input.getAttribute("data-price"));
        const stock = Number.parseInt(input.getAttribute("data-stock"), 10);
        if (!skuName || !itemId || !Number.isFinite(listed)) continue;
        if (Number.isFinite(stock) && stock <= 0) continue;

        const pricing = calculateCheckoutPrice(listed);
        if (!pricing) continue;

        // The region goes in the name too ("253 + 25 Bonus Diamonds (United States)"), so every page and tool that
        // shows a name shows it, and snapshots read by name-only code still filter right.
        // Some sellers name a pack by its number alone ("1841"): give it its unit.
        const cleaned = cleanTitle(skuName, gameId) || skuName;
        const unit = isMl ? "Diamonds" : String(gameId) === PGR_GAME_ID ? "Rainbow Cards" : null;
        const baseName = unit && /^\d[\d.,]*$/.test(cleaned) ? `${cleaned} ${unit}` : cleaned;
        const region = regionOf(skuName);
        const itemName = region && !baseName.toLowerCase().includes(region.toLowerCase()) ? `${baseName} (${region})` : baseName;
        const diamonds = extractQuantity(skuName, gameId);
        const quantity = Number.parseFloat(diamonds);

        items.push({
            itemName,
            imageUrl,
            listingUrl: packUrl(card, itemId),
            listedPrice: pricing.listedPrice,
            serviceFee: pricing.serviceFee,
            price: pricing.price,
            diamonds,
            pricePerDiamond: Number.isFinite(quantity) && quantity > 0
                ? (Number(pricing.price) / quantity).toFixed(6)
                : "N/A",
            itemId,
            region,
            source: card.kind,
            listingTitle,
            stock: Number.isFinite(stock) ? stock : null
        });
    }
    return items;
}

/** Scrapes one listing (card) of a seller's context: its packs as items. */
async function scrapeListing(context, index, gameId = context.gameId) {
    const card = context.listings[index];
    if (!card) return [];
    const html = await getPage(card.url);
    if (html === null) return []; // Taken down since the store page was read.
    return parseListingPage(html, card, gameId);
}

// ---------------------------------------------------------------------------------------------------------------
// Finding sellers on the marketplace

/** A game's marketplace tiles: its Top Up regions and its Game Offers. */
function parseMarketCategories(html) {
    const document = parseHtml(html);
    return [...document.querySelectorAll("a.category")]
        .map((anchor) => ({
            url: absoluteUrl(anchor.getAttribute("href")),
            name: text(anchor),
            kind: anchor.querySelector('[data-item-category="topup"]') ? "topup" : "offer"
        }))
        .filter((category) => category.url);
}

/** The pack ids on a marketplace region page. */
function parseDenominations(html) {
    const document = parseHtml(html);
    return [...document.querySelectorAll('#sku_list input[name="SKU_type"]')]
        .map((input) => input.getAttribute("value"))
        .filter((value) => /^\d+$/.test(value ?? ""));
}

/** The ids of the sellers offering the pack a marketplace page is open on. Read without jsdom: there are dozens. */
function parsePackSellers(html) {
    return [...new Set([...String(html).matchAll(/\bdata-seller="(\d+)"/g)].map((match) => match[1]))];
}

/** One page of a game's Game Offers: its listings and how many pages there are. */
function parseMarketOffers(html) {
    const document = parseHtml(html);
    const cards = [...document.querySelectorAll("a.item")]
        .map((anchor) => ({
            url: absoluteUrl(anchor.getAttribute("href")),
            name: text(anchor.querySelector(".name")),
            kind: "offer"
        }))
        .filter((card) => card.url && /\/\d+$/.test(new URL(card.url).pathname));
    const pager = document
        .querySelector(".pager[data-title]")
        ?.getAttribute("data-title")
        ?.match(/(\d+)\s*\/\s*(\d+)/);
    return { cards, totalPages: pager ? Math.max(1, Number(pager[2])) : 1 };
}

/** Whether a pack is the game's currency, not e.g. rank boosting, which sellers list under Game Offers too. */
function sellsCurrency(item, gameId) {
    if (/\bboost/i.test(`${item.listingTitle} ${item.itemName}`)) return false;
    if (String(gameId) === PGR_GAME_ID) return /\bRC\b|\brainbow\s*cards?\b/i.test(item.itemName);
    return isWeeklyDiamondPass(item.itemName) || /\b(?:diamonds?|daimonds?|dimaonds?)\b/i.test(item.itemName);
}

async function inBatches(list, size, task) {
    for (let i = 0; i < list.length; i += size) await Promise.all(list.slice(i, i + size).map(task));
}

/**
 * The ids of every seller with packs goscrape compares: for Mobile Legends the sellers on Global and Global 2, plus
 * those whose Game Offers have diamonds for global accounts. Country-only sellers are left out.
 */
async function discoverSellers(gameId = DEFAULT_GAME_ID, { get = getPage } = {}) {
    const slug = GAME_SLUGS[String(gameId)];
    if (!slug) return [];
    const isMl = String(gameId) === DEFAULT_GAME_ID;
    const market = await get(`${KALEOZ_BASE}/${slug}`);
    const categories = market === null ? [] : parseMarketCategories(market);
    const regions = categories.filter((category) => category.kind === "topup" && (!isMl || /^global\b/i.test(category.name)));
    if (regions.length === 0) throw new KaleozError(`Kaleoz's ${slug} page has no Top Up regions; it may have changed.`);

    const found = new Set();
    for (const region of regions) {
        const html = await get(region.url);
        const packs = html === null ? [] : parseDenominations(html);
        if (packs.length === 0) throw new KaleozError(`Kaleoz's ${region.name} page lists no packs; it may have changed.`);
        await inBatches(packs, DISCOVERY_CONCURRENCY, async (pack) => {
            const page = await get(`${region.url}?denomination_id=${pack}`);
            for (const sellerId of parsePackSellers(page ?? "")) found.add(sellerId);
        });
    }

    for (const category of categories.filter((entry) => entry.kind === "offer")) {
        const cards = [];
        for (let page = 1, pages = 1; page <= Math.min(pages, 10); page++) {
            const html = await get(page === 1 ? category.url : `${category.url}?page=${page}`);
            if (html === null) break;
            const list = parseMarketOffers(html);
            pages = list.totalPages;
            cards.push(...list.cards);
        }
        await inBatches(cards, DISCOVERY_CONCURRENCY, async (card) => {
            const html = await get(card.url);
            const sellerId = html?.match(/\/seller\/(\d+)/)?.[1];
            if (!sellerId || found.has(sellerId)) return;
            const packs = parseListingPage(html, card, gameId);
            if (packs.some((item) => sellsCurrency(item, gameId) && (!isMl || isGlobalItem(item)))) found.add(sellerId);
        });
    }
    return [...found];
}

module.exports = {
    KALEOZ_BASE,
    KaleozError,
    createSession,
    sellerStoreUrl,
    storePageUrl,
    pageCurrency,
    parseStorePage,
    fetchSellerInfo,
    loadSellerContext,
    scrapeListing,
    parseListingPage,
    discoverSellers,
    packUrl,
    regionOfTopUp,
    regionOfOffer,
    extractDiamonds,
    extractQuantity,
    cleanTitle
};
