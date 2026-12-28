const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateCheckoutPrice, withCheckoutPrice } = require("../checkoutPricing");

test("matches real EUR card checkouts", () => {
    // Listed price and total, read on Kaleoz's checkout page on 28 Dec 2026.
    const real = {
        "1.60": "1.94", "2.46": "2.83", "5.13": "5.63", "9.99": "10.71", "29.86": "31.50", "31.50": "33.21",
        "49.88": "52.44", "74.76": "78.46", "86.57": "90.82", "88.38": "92.71", "124.36": "130.35"
    };
    for (const [listed, total] of Object.entries(real)) assert.equal(calculateCheckoutPrice(listed).price, total, listed);
    assert.deepEqual(calculateCheckoutPrice("124.36"), {
        listedPrice: "124.36", serviceFee: "5.99", price: "130.35"
    });
});

test("corrects stored totals and unit prices without mutating the snapshot", () => {
    const original = {
        itemName: "1841 Diamond", listedPrice: "23.09", serviceFee: "1.24",
        price: "24.33", diamonds: "1841", pricePerDiamond: "0.013216"
    };
    const corrected = withCheckoutPrice(original);
    assert.equal(corrected.price, "24.41");
    assert.equal(corrected.serviceFee, "1.32");
    assert.equal(corrected.pricePerDiamond, "0.013259");
    assert.equal(original.price, "24.33");
    assert.deepEqual(withCheckoutPrice(corrected), corrected);
});

test("keeps legacy totals when the listed price is unknown", () => {
    for (const listedPrice of [undefined, null, "", "N/A", "invalid", -1, Infinity]) {
        const item = { listedPrice, price: "24.33", diamonds: "1841" };
        assert.equal(withCheckoutPrice(item), item);
    }
});

test("rounds checkout to cents and keeps the displayed fee and total consistent", () => {
    assert.deepEqual(calculateCheckoutPrice("10.00"), {
        listedPrice: "10.00", serviceFee: "0.72", price: "10.72"
    });
    for (const listed of [0.01, 1, 23.09, 99.99, 250]) {
        const result = calculateCheckoutPrice(listed);
        const total = Number(result.price);
        assert.equal(Math.round((total - Number(result.serviceFee)) * 100), Math.round(listed * 100));
        assert.ok(Math.abs(total * 0.956 - 0.25 - listed) <= 0.005);
    }
});

test("does not produce infinite or invalid unit prices", () => {
    for (const diamonds of ["0", "N/A", undefined, "-1"]) {
        assert.equal(withCheckoutPrice({ listedPrice: "23.09", diamonds }).pricePerDiamond, "N/A");
    }
});
