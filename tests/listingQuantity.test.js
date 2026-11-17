// Diamond counts read from Mobile Legends listing names, as sellers really wrote them on Kaleoz (17 Nov 2026).
const test = require("node:test");
const assert = require("node:assert/strict");
const { extractData, extractQuantity } = require("../server");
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

test("a scraped listing keeps its own count even when its price looks too high for it", () => {
    const li = (id, name, listed) =>
        `<li><a class="itn" href="/buy/mobile-legends/${id}"><span class="item_name">${name}</span></a><span class="price"><b>€${listed}</b></span></li>`;
    const html = `<ul id="product_list">${[
        li(260014, "86 Diamond Mobile Legend - Global (NO MY,SG,PH,ID)", "11.26"),
        li(264612, "14 (13+1) Diamond Mobile Legend - (Global No Indonesia)", "2.54"),
        li(268162, "WEEKLY DIAMONDS PASS MOBILE LEGEND", "1.34")
    ].join("")}</ul>`;

    const items = extractData(html, ML);
    assert.deepEqual(
        items.map((i) => [i.itemName, i.diamonds, i.price, i.pricePerDiamond]),
        [
            ["86 Diamond Mobile Legend - Global (NO MY,SG,PH,ID)", "86", "12.01", "0.139651"],
            ["14 (13+1) Diamond Mobile Legend - (Global No Indonesia)", "14", "2.89", "0.206429"],
            ["WEEKLY DIAMONDS PASS MOBILE LEGEND", "220", "1.63", "0.007409"]
        ]
    );
});
