// Kaleoz's pages as they are since its December 2026 redesign (markup trimmed from live pages, 21 Dec 2026).
const test = require("node:test");
const assert = require("node:assert/strict");
const kaleoz = require("../kaleoz");
const { isGlobalItem, oneTimeTier, prepareItemsForCompare } = require("../filters");

const ML = "130";

const storePage = ({ name = "yy0717", cards = [], pages = null } = {}) => `<!doctype html><html><head>
<title>${name}|KALEOZ Online Games Marketplace | Global Games Digital Goods & Services Platform</title></head><body>
<div id="StoreHeader"><div id="Breadcrumbs"><ul><li><a href="https://www.kaleoz.com/" title="KALEOZ">KALEOZ</a></li>
<li><a href="https://www.kaleoz.com/seller/2064657" title="${name}${name}">${name}${name}</a></li></ul></div>
<a id="seller_name" href="https://www.kaleoz.com/seller/2064657"><div class="name"><span>${name}'s Store</span></div></a></div>
<div id="StoreContent"><div id="product_filter"><select name="game"><option value="">All</option>
<option value="130">Mobile Legends: Bang Bang</option><option value="525">Punishing: Gray Raven</option></select></div>
<div id="product_list"><div class="list">${cards
    .map(([href, title]) => `<a href="${href}" class="item"><div class="img"><img class="ItemPic lazyload" src="/skin/store/images/placeholder/itempic.svg" data-src="https://kaleoz-media.seagmcdn.com/game_icon/130.jpg?x-oss-process=image/resize,w_120"></div><div class="info"><div class="name">${title}</div></div></a>`)
    .join("")}</div>
${pages ? `<div id="item_list_pager" class="pager_wrp"><div class="pager" data-title="Page: 1 / ${pages}"></div></div>` : ""}
</div></div></body></html>`;

const topUpPage = (skus) => `<html><body><script>var buyer_currency = {"code":"EUR","format":"\\u20ac $m"};</script>
<div id="sku_list">${skus
    .map(([id, title, price, stock = 9999]) => `<label class="cpt-radio"><input type="radio" name="SKU_type" data-title="${title}" data-price="${price}" data-input-min="1" data-input-max="9999" data-stock="${stock}" value="${id}"><span class="SKU_type"><div class="sku">${title}</div></span></label>`)
    .join("")}</div></body></html>`;

const offerPage = (title, delivery, skus) => `<html><body><h1>${title}</h1>
<form class="inner"><div class="T">Delivery</div><div class="C"><div id="delivery_instruction">${delivery}</div></div>
<div id="sku_list">${skus
    .map(([id, sku, price, stock = 9999]) => `<label class="cpt-radio"><input type="radio" name="item_id" value="${id}" data-stock="${stock}" data-price="${price}"><span class="SKU_type"><div class="sku">${sku}</div><div class="price">€ ${price}</div></span></label>`)
    .join("")}</div></form></body></html>`;

test("a store page gives the seller's own name, their games, each listing's kind and the page count", () => {
    const page = kaleoz.parseStorePage(
        storePage({
            name: "InblackmTH",
            pages: 2,
            cards: [
                ["https://www.kaleoz.com/seller/2064657/mobile-legends/mobile-legends-diamonds-2-topup", "Mobile Legends: Bang Bang - Global 2"],
                ["https://www.kaleoz.com/mobile-legends/mobile-legends-glb-offers/302482", "Mobile Legends TOPUP UID (GLOBAL EXCEPT MALAYSIA)"]
            ]
        }),
        "5105106"
    );
    assert.equal(page.sellerName, "InblackmTH");
    assert.deepEqual(page.games.map((g) => g.id), ["130", "525"]);
    assert.equal(page.totalPages, 2);
    assert.deepEqual(page.cards.map((c) => c.kind), ["topup", "offer"]);
    assert.equal(page.cards[0].imageUrl, "https://kaleoz-media.seagmcdn.com/game_icon/130.jpg");
    assert.equal(kaleoz.parseStorePage(storePage(), "1").totalPages, 1);
});

test("a Top Up page's packs carry its region, their own link, and skip sold-out packs", () => {
    const card = {
        kind: "topup",
        url: "https://www.kaleoz.com/seller/2064657/mobile-legends/mobile-legends-us-topup",
        name: "Mobile Legends: Bang Bang - United States",
        imageUrl: null
    };
    const items = kaleoz.parseListingPage(
        topUpPage([
            ["315387", "253 + 25 Bonus Diamonds", "4.37"],
            ["315388", "505 + 66 Bonus Diamonds", "8.74", 0],
            ["315389", "Weekly Diamond Pass", "1.44"]
        ]),
        card,
        ML
    );
    assert.deepEqual(
        items.map((i) => [i.itemName, i.diamonds, i.listedPrice, i.price, i.region, i.listingUrl]),
        [
            ["253 + 25 Bonus Diamonds (United States)", "278", "4.37", "4.83", "United States",
                "https://www.kaleoz.com/seller/2064657/mobile-legends/mobile-legends-us-topup?item_id=315387"],
            ["Weekly Diamond Pass (United States)", "220", "1.44", "1.77", "United States",
                "https://www.kaleoz.com/seller/2064657/mobile-legends/mobile-legends-us-topup?item_id=315389"]
        ]
    );
    assert.ok(items.every((i) => i.source === "topup" && !isGlobalItem(i)));

    const global2 = kaleoz.parseListingPage(topUpPage([["1", "78 + 8 Bonus Diamonds", "1.28"]]), { ...card, name: "Mobile Legends: Bang Bang - Global 2" }, ML);
    assert.equal(global2[0].itemName, "78 + 8 Bonus Diamonds (Global 2)");
    assert.ok(isGlobalItem(global2[0]));
});

test("a Game Offers listing links each pack by its item id and reads the region from the pack, title or note", () => {
    const card = { kind: "offer", url: "https://www.kaleoz.com/mobile-legends/mobile-legends-glb-offers/320828", name: "", imageUrl: null };
    const items = kaleoz.parseListingPage(
        offerPage("[INSTANT] MLBB Weekly Diamond Pass ALL REGION", "Type Your User ID and Server ID", [
            ["320828", "Weekly Diamond Pass Global", "1.55"],
            ["320835", "Weekly Diamond Pass Brazil", "1.35"],
            ["320831", "Weekly Diamond Pass Turkey", "1.70"]
        ]),
        card,
        ML
    );
    assert.deepEqual(
        items.map((i) => [i.itemName, i.region, i.listingUrl]),
        [
            ["Weekly Diamond Pass Global", "Global", "https://www.kaleoz.com/mobile-legends/mobile-legends-glb-offers/320828"],
            ["Weekly Diamond Pass Brazil", "Brazil", "https://www.kaleoz.com/mobile-legends/mobile-legends-glb-offers/320835"],
            ["Weekly Diamond Pass Turkey", "Turkey", "https://www.kaleoz.com/mobile-legends/mobile-legends-glb-offers/320831"]
        ]
    );
    assert.deepEqual(prepareItemsForCompare(items, ML).map((i) => i.itemName), ["Weekly Diamond Pass Global"]);

    const [bare] = kaleoz.parseListingPage(
        offerPage("[INSTANT] Mobile Legends: Bang Bang Global Top up", "", [["318400", "1841", "26.31"]]),
        card,
        ML
    );
    assert.deepEqual([bare.itemName, bare.diamonds], ["1841 Diamonds (Global)", "1841"]);
});

test("offer regions: ONLY wins, then global wording, then a country on its own; nothing named is global", () => {
    const cases = [
        ["Mobile Legends TOPUP UID (GLOBAL EXCEPT MALAYSIA, SINGAPORE, PHILIPPINES, VIETNAM, RUS", "", "Global"],
        ["MLBB Weekly Diamond Pass Top up via UID (Not Support US/SA/MM/MY/SG/PH/ID)", "", "Global"],
        ["⭐ Mobile Legends: Bang Bang - Global | UID + SERVER ID TOP UP ⭐", "NOT supported: SG, MY, PH, India & Indonesia.", "Global"],
        ["Mobile Legends (Indonesia)", "", "Indonesia"],
        ["Mobile Legends (Malaysia/Singapore)", "", "Malaysia"],
        ["MOBILE LEGENDS SERVER MYANMAR", "", "Myanmar"],
        ["MOBILE LEGENDS UNITED STATES (USA) TOP-UP FULL RANGE OF DIAMOND OPTIONS! ONLY USER ID AND SERVER", "", "United States"],
        ["86 (78+8) DIAMONDS GLOBAL (ONLY AMERICA/USA) OPEN 24 HOURS!!", "", "United States"],
        ["WEEKLY PASS DIAMONDS (ONLY TURKEY ) OPEN 24 HOURS!!!", "", "Turkey"],
        ["Mobile Legends Top Up", "☆UNITED STATES REGION ONLY☆", "United States"],
        ["Mobile Legends Top Up", "Delivery completed within 1-5 minutes", "Global"]
    ];
    for (const [title, delivery, region] of cases) assert.equal(kaleoz.regionOfOffer(title, delivery), region, title);
    assert.equal(kaleoz.regionOfOffer("Weekly Diamond Pass (indo not supported)", ""), "Global");
    assert.equal(kaleoz.regionOfTopUp("Mobile Legends: Bang Bang - Indonesia Top Up"), "Indonesia");
    assert.equal(kaleoz.regionOfTopUp("Punishing: Gray Raven - Top Up"), null);
});

test("a pack that only mentions the first-recharge bonus is a regular pack; a First TopUp pack is one-time", () => {
    const pack = (itemName, diamonds) => ({ itemName, diamonds });
    assert.equal(oneTimeTier(pack("50 + 5 Diamonds (First Recharge Bonus: +50) (Global)", "55"), ML), null);
    assert.equal(oneTimeTier(pack("First TopUp 250+25 Diamonds (Global)", "275"), ML), 250);
});

test("PGR packs have no region and keep their platform in the name", () => {
    const card = { kind: "topup", url: "https://www.kaleoz.com/seller/1/punishing-gray-raven-global/pgr-global-top-up", name: "Punishing: Gray Raven - Top Up" };
    const [item] = kaleoz.parseListingPage(topUpPage([["311892", "(Android) 600 Rainbow Cards", "71.39"]]), card, "525");
    assert.deepEqual([item.itemName, item.diamonds, item.region], ["(Android) 600 Rainbow Cards", "600", null]);
});

// A stand-in for axios: records requests, answers from a table of handlers.
function fakeHttp(routes) {
    const calls = [];
    return {
        calls,
        async request(config) {
            calls.push(config);
            const path = new URL(config.url).pathname;
            const handler = routes[`${config.method} ${path}`];
            if (!handler) return { status: 404, data: "", headers: {} };
            return handler(config);
        }
    };
}

test("a session saves EUR with its cookie before reading pages, and refuses prices in another currency", async () => {
    let currency = "USD";
    const http = fakeHttp({
        "GET /": () => ({ status: 200, data: "home", headers: { "set-cookie": ["kaleoz_store_sess_id=abc; path=/; HttpOnly"] } }),
        "POST /api/user/save-ui-setting": (config) => {
            assert.equal(config.headers.Cookie, "kaleoz_store_sess_id=abc");
            currency = JSON.parse(config.data).currency;
            return { status: 200, data: { errcode: 200 }, headers: {} };
        },
        "GET /seller/1": () => ({ status: 200, data: `<script>var buyer_currency = {"code":"${currency}"};</script>`, headers: {} })
    });
    const session = kaleoz.createSession({ http });
    assert.match(await session.getPage("https://www.kaleoz.com/seller/1"), /"EUR"/);
    assert.deepEqual(http.calls.map((c) => `${c.method} ${new URL(c.url).pathname}`), ["GET /", "POST /api/user/save-ui-setting", "GET /seller/1"]);

    currency = "USD";
    await assert.rejects(session.getPage("https://www.kaleoz.com/seller/1"), /showed prices in USD, not EUR/);
    assert.equal(await session.getPage("https://www.kaleoz.com/seller/404"), null);
});

test("a store page says when the store is closed", () => {
    const open = storePage();
    assert.equal(kaleoz.parseStorePage(open, "1").closed, false);
    const closed = open.replace(
        '<div id="StoreContent">',
        '<div id="store_status"><div class="store_closed" icon="hotel"><div class="msg">The store is currently closed. Temporarily unavailable for purchases.</div></div></div><div id="StoreContent">'
    );
    assert.equal(kaleoz.parseStorePage(closed, "1").closed, true);
});

// The marketplace: /mobile-legends, its region pages, one page per pack, and Game Offers.
function market({ tiles, regions, offers = {} }) {
    const pages = {
        "/mobile-legends": tiles
            .map(([path, kind, name]) => `<a href="https://www.kaleoz.com${path}" class="category"><span data-item-category="${kind}" icon><b>${name}</b></span></a>`)
            .join("")
    };
    for (const [path, packs] of Object.entries(regions)) {
        pages[path] = `<div id="sku_list">${Object.keys(packs).map((id) => `<input type="radio" name="SKU_type" value="${id}" title="x">`).join("")}</div>`;
        for (const [id, sellers] of Object.entries(packs)) {
            pages[`${path}?denomination_id=${id}`] = `<div id="seller_rank_list">${sellers.map((s) => `<input type="radio" name="seller" data-seller="${s}">`).join("")}</div>`;
        }
    }
    const list = "/mobile-legends/mobile-legends-glb-offers";
    pages[list] = `${Object.keys(offers).map((id) => `<a class="item" href="https://www.kaleoz.com${list}/${id}"><div class="name">x</div></a>`).join("")}<div class="pager" data-title="Page: 1 / 1"></div>`;
    for (const [id, [seller, title, pack]] of Object.entries(offers)) {
        pages[`${list}/${id}`] = `<a href="https://www.kaleoz.com/seller/${seller}">s</a>${offerPage(title, "", [[id, pack, "1.00"]])}`;
    }
    const read = [];
    return {
        read,
        async get(url) {
            const { pathname, search } = new URL(url);
            read.push(pathname + search);
            return pages[pathname + search] ?? null;
        }
    };
}

test("looking for sellers reads every pack on Global and Global 2, and Game Offers with diamonds for global accounts", async () => {
    const site = market({
        tiles: [
            ["/mobile-legends/g1", "topup", "Global"],
            ["/mobile-legends/g2", "topup", "Global 2"],
            ["/mobile-legends/my", "topup", "Malaysia"],
            ["/mobile-legends/mobile-legends-glb-offers", "item", "Game Offers"]
        ],
        regions: {
            "/mobile-legends/g1": { 10: ["1", "2"], 11: ["2", "3"] },
            "/mobile-legends/g2": { 20: ["4"] },
            "/mobile-legends/my": { 30: ["99"] }
        },
        offers: {
            501: ["5", "[INSTANT] MLBB GLOBAL", "86 Diamonds"],
            502: ["6", "MLBB MALAYSIA", "86 Diamonds"],
            503: ["7", "Star boosting - price per star", "10"]
        }
    });
    assert.deepEqual((await kaleoz.discoverSellers(ML, site)).sort(), ["1", "2", "3", "4", "5"]);
    assert.ok(!site.read.some((path) => path.startsWith("/mobile-legends/my")));

    await assert.rejects(kaleoz.discoverSellers(ML, { get: async () => "<html></html>" }), /no Top Up regions/);
});
