// Kaleoz's EUR Visa/Mastercard fee: 4.4% of the listed price + 0.27.
// The one formula that matches both real checkouts: 1.60 -> 1.94 (28 Dec 2026) and 23.09 -> 24.38 (Oct 2026).
function calculateCheckoutPrice(value) {
    if (value == null || String(value).trim() === "") return null;
    const listed = Number(value);
    if (!Number.isFinite(listed) || listed < 0) return null;

    const listedCents = Math.round(listed * 100);
    const totalCents = listedCents + Math.round((listedCents * 44) / 1000) + 27;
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
