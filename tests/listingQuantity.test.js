// Diamond counts read from Mobile Legends listing names, as sellers really wrote them on Kaleoz (17 Nov 2026).
const test = require("node:test");
const assert = require("node:assert/strict");
const { extractQuantity, parseListingPage } = require("../kaleoz");
const { isWeeklyDiamondPass } = require("../filters");

const ML = "130";

test("the Weekly Diamond Pass counts as 220 however it's worded; the Weekly Elite Bundle is not it", () => {
    for (const name of [
        "WEEKLY DIAMONDS PASS MOBILE LEGEND",
        "Weekly Diamond Pass",
        "Weekly Diamond Pass Mobile Legend - Global (NO MY,SG,PH,ID)",
        "WEEKLY DIAMONDS PASS (ONLY AMERICA/USA) OPEN 24 HOURS!!",
        "WEEKLY PASS DIAMONDS (ONLY TURKEY ) OPEN 24 HOURS!!!"
    ]) {
        assert.equal(extractQuantity(name, ML), "220", name);
        assert.ok(isWeeklyDiamondPass(name), name);
    }
    for (const name of ["WEEKLY ELITE BUNDLE MOBILE LEGEND", "Weekly Elite Bundle Mobile Legend - Global (NO MY,SG,PH,ID)"]) {
        assert.equal(extractQuantity(name, ML), "N/A", name);
        assert.ok(!isWeeklyDiamondPass(name), name);
    }
});

test("a listing's diamond count is the number it names", () => {
    const cases = [
        ["86 Diamond Mobile Legend - Global (NO MY,SG,PH,ID)", "86"],
        ["14 (13+1) Diamond Mobile Legend - (Global No Indonesia)", "14"],
        ["1084 (940+144) Diamond Mobile Legend - (Global No Indonesia)", "1084"],
        ["86 (78+8) DIAMONDS GLOBAL (ONLY AMERICA/USA) OPEN 24 HOURS!!", "86"],
        ["5 DIAMONDS GLOBAL - (ONLY AMERICA/USA) OPEN 24 HOURS!!", "5"],
        ["500 + 500 Diamonds (Limit 1 time / ID)", "1000"],
        ["500 + 65=565 Diamonds UID -SERVER", "565"],
        ["27.864 DIAMONDS MOBILE LEGEND", "27864"],
        ["27.864 DIAMONDS GLOBAL - (NO INDONESIA, MALAYSIA, SINGAPORE, RUSSIA, PHILIPINES) OPEN 24 HOURS!!", "27864"],
        ["TWILIGHT PASS GLOBAL - (NO INDONESIA, MALAYSIA, SINGAPORE, RUSSIA, PHILIPINES) OPEN 24 HOURS!!", "N/A"]
    ];
    for (const [name, diamonds] of cases) assert.equal(extractQuantity(name, ML), diamonds, name);
});

test("pack names from Kaleoz's redesigned pages count their bonus and skip purchase limits (21 Dec 2026)", () => {
    const cases = [
        ["253 + 25 Bonus Diamonds", "278"],
        ["13 + 1 Bonus Diamonds ", "14"],
        ["50+5 Bonus Diamonds", "55"],
        ["156 + 16 Diamonds", "172"],
        ["625 + 81  Diamonds", "706"],
        ["First TopUp 500+65 Diamonds", "565"],
        ["50 + 5 Diamonds (First Recharge Bonus: +50)", "55"],
        ["278 Diamonds (251 + 27 Bonus )", "278"],
        ["1048 Diamonds (940 + 108 Bonus)", "1048"],
        ["1,412 Diamonds", "1412"],
        ["10.050 Diamonds", "10050"],
        ["Weekly Elite Bundle (Limit 1 time/week)", "N/A"],
        ["Monthly Epic Bundle", "N/A"],
        ["Twilight Pass", "N/A"],
        ["Starlight Membership", "N/A"],
        ["Weekly Diamond Pass Brazil", "220"],
        ["Weekly diamonds Pass (2x)+ 56 Diamonds", "496"],
        ["1860+335 (2195) Diamonds", "2195"],
        ["86 (78+8) DIAMONDS GLOBAL", "86"]
    ];
    for (const [name, diamonds] of cases) assert.equal(extractQuantity(name, ML), diamonds, name);
    assert.equal(extractQuantity("(Android) 28 Rainbow Cards", "525"), "28");
    assert.equal(extractQuantity("(iOS) 600 Rainbow Cards", "525"), "600");
});

test("a scraped pack keeps its own count even when its price looks too high for it", () => {
    const sku = (id, name, listed) =>
        `<label class="cpt-radio"><input type="radio" name="item_id" value="${id}" data-stock="99" data-price="${listed}"><span class="SKU_type"><div class="sku">${name}</div></span></label>`;
    const html = `<h1>Mobile Legends TOPUP UID (GLOBAL EXCEPT MALAYSIA)</h1><div id="sku_list">${[
        sku(260014, "86 Diamond Mobile Legend - Global (NO MY,SG,PH,ID)", "11.26"),
        sku(264612, "14 (13+1) Diamond Mobile Legend - (Global No Indonesia)", "2.54"),
        sku(268162, "WEEKLY DIAMONDS PASS MOBILE LEGEND", "1.34")
    ].join("")}</div>`;
    const card = { kind: "offer", url: "https://www.kaleoz.com/mobile-legends/mobile-legends-glb-offers/260014", name: "x" };

    const items = parseListingPage(html, card, ML);
    assert.deepEqual(
        items.map((i) => [i.itemName, i.diamonds, i.price, i.pricePerDiamond]),
        [
            ["86 Diamond Mobile Legend - Global (NO MY,SG,PH,ID)", "86", "12.04", "0.140000"],
            ["14 (13+1) Diamond Mobile Legend - (Global No Indonesia)", "14", "2.92", "0.208571"],
            ["WEEKLY DIAMONDS PASS MOBILE LEGEND (Global)", "220", "1.66", "0.007545"]
        ]
    );
});

test("pack names the December 2026 sellers use", () => {
    const cases = {
        // The first figures are a one-off first top-up; "Normal" is what every other purchase gives.
        "500+500 Diamonds (Normal 565)": "565",
        "250+250 Dimaonds (Normal 275)": "275",
        "38 Diamonds + 4 Bonus": "42",
        "1860 Diamonds+ 335 Bonus": "2195",
        "1136 Diamonds (Event 1000 Clear)": "1136",
        "Weekly Elite Pack (1 per Week)": "N/A",
        "Weekly Pass": "220"
    };
    for (const [name, diamonds] of Object.entries(cases)) assert.equal(extractQuantity(name, ML), diamonds, name);
});
