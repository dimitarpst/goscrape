const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateCheckoutPrice, withCheckoutPrice } = require("../checkoutPricing");

test("matches the supplied EUR card checkout", () => {
    assert.deepEqual(calculateCheckoutPrice("23.09"), {
        listedPrice: "23.09", serviceFee: "1.29", price: "24.38"
    });
});

test("corrects stored totals and unit prices without mutating the snapshot", () => {
    const original = {
        itemName: "1841 Diamond", listedPrice: "23.09", serviceFee: "1.24",
        price: "24.33", diamonds: "1841", pricePerDiamond: "0.013216"
    };
    const corrected = withCheckoutPrice(original);
    assert.equal(corrected.price, "24.38");
    assert.equal(corrected.serviceFee, "1.29");
    assert.equal(corrected.pricePerDiamond, "0.013243");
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
        listedPrice: "10.00", serviceFee: "0.69", price: "10.69"
    });
    for (const listed of [0.01, 1, 23.09, 99.99, 250]) {
        const result = calculateCheckoutPrice(listed);
        const total = Number(result.price);
        assert.equal(Math.round((total - Number(result.serviceFee)) * 100), Math.round(listed * 100));
        assert.ok(Math.abs(total * 0.956 - 0.22 - listed) <= 0.005);
    }
});

test("does not produce infinite or invalid unit prices", () => {
    for (const diamonds of ["0", "N/A", undefined, "-1"]) {
        assert.equal(withCheckoutPrice({ listedPrice: "23.09", diamonds }).pricePerDiamond, "N/A");
    }
});
