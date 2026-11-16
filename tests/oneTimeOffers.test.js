// One-time offers, as sellers really name them on Kaleoz (16 Nov 2026), and hiding the tiers someone has used.
const test = require("node:test");
const assert = require("node:assert/strict");
const { oneTimeTier, prepareItemsForCompare, withoutUsedOneTime } = require("../filters");

const ML = "130";
const item = (itemName, diamonds) => ({ itemName, diamonds: String(diamonds), price: "1.00", pricePerDiamond: "0.01" });

test("one-time listings are found by their wording and keyed by the first top-up tier they use up", () => {
    const cases = [
        ["500 + 500 Diamonds (Limit 1 time / ID)", 1000, 500],
        ["150 + 150 Diamonds (Limit 1 time / ID)", 300, 150],
        ["165 Diamonds NO LOGIN Information Required)(Global, NO INDONESIA, NO MALAYSIA)(ONLY ONCE)", 165, 150],
        ["565 Diamonds [Double Recharge Event Eligible](Global NO INDONESIA NO MALAYSIA)(ONLY ONCE)", 565, 500],
        ["55 Diamonds NO LOGIN Information Required)(Global, NO INDONESIA, NO MALAYSIA)(ONLY ONCE)", 55, 50],
        ["565 (500+65) DIAMONDS 1x (ONLY AMERICA/USA) OPEN 24 HOURS!!", 565, 500],
        ["250 + 25 DIAMONDS GLOBAL 1x (NO INDONESIA, MALAYSIA, SINGAPORE, RUSSIA, PHILIPINES) OPEN 24 HOURS!!", 275, 250],
        ["50 + 5 FIRST TOP UP 1x DIAMONDS (ONLY TURKEY ) OPEN 24 HOURS!!!", 50, 50]
    ];
    for (const [name, diamonds, tier] of cases) assert.equal(oneTimeTier(item(name, diamonds), ML), tier, name);
});

test("regular listings are not one-time, even with a bonus or an event in the name", () => {
    for (const [name, diamonds] of [
        ["500 + 65=565 Diamonds UID -SERVER", 565],
        ["1084 (940+144) Diamond Mobile Legend - (Global No Indonesia)", 1084],
        ["Weekly Diamond Pass", 220],
        ["600 Diamonds(NO LOGIN Info Required)(GLOBAL EXCEPT INDONESIA)(Recharge Event - 500)", 600],
        ["112 Diamonds Mobile Legend (INDO❌, MY❌,SG❌, PH❌) Event 100 diamonds", 112],
        ["Mobile Legends 11 Diamonds (GL)", 11]
    ]) {
        assert.equal(oneTimeTier(item(name, diamonds), ML), null, name);
    }
});

test("a used tier hides every seller's one-time offers on it and keeps the regular ones", () => {
    const items = [
        item("500 + 500 Diamonds (Limit 1 time / ID)", 1000),
        item("565 (500+65) DIAMONDS 1x (GL)", 565),
        item("165 Diamonds (GL)(ONLY ONCE)", 165),
        item("500 + 65=565 Diamonds (GL)", 565)
    ];
    const kept = withoutUsedOneTime(items, ML, [500]).map((i) => i.itemName);
    assert.deepEqual(kept, ["165 Diamonds (GL)(ONLY ONCE)", "500 + 65=565 Diamonds (GL)"]);
    assert.equal(withoutUsedOneTime(items, ML, []), items);

    const prepared = prepareItemsForCompare(items, ML, { usedTiers: [150] });
    assert.deepEqual(prepared.map((i) => i.oneTimeTier ?? null), [500, 500, null]);
});
