// Kaleoz's EUR Visa/Mastercard fee: 4.4% of the final total + 0.25, so total = (listed + 0.25) / 0.956.
// Matches 11 real checkouts from 28 Dec 2026, 1.60 to 124.36 (tests/checkoutPricing.test.js). In October the fixed part was
// 0.22 (23.09 -> 24.38), so check it again if totals drift. The checkout page also holds a cheaper rate for some cards,
// 1.4% + 0.22, without saying which.
function calculateCheckoutPrice(value) {
    if (value == null || String(value).trim() === "") return null;
    const listed = Number(value);
    if (!Number.isFinite(listed) || listed < 0) return null;

    const listedCents = Math.round(listed * 100);
    const totalCents = Math.round(((listedCents + 25) * 1000) / 956);
    return {
        listedPrice: (listedCents / 100).toFixed(2),
        serviceFee: ((totalCents - listedCents) / 100).toFixed(2),
        price: (totalCents / 100).toFixed(2)
    };
}

function withCheckoutPrice(item) {
    // Never treat a legacy total as a listed price and charge fees twice.
    const pricing = calculateCheckoutPrice(item.listedPrice);
    if (!pricing) return item;
    const quantity = Number(item.diamonds);
    return {
        ...item,
        ...pricing,
        pricePerDiamond: Number.isFinite(quantity) && quantity > 0
            ? (Number(pricing.price) / quantity).toFixed(6)
            : "N/A"
    };
}

module.exports = { calculateCheckoutPrice, withCheckoutPrice };
