// EUR Visa/Mastercard estimate: the 4.4% fee applies to the final total.
// total = listed + 0.044 * total + 0.22
function calculateCheckoutPrice(value) {
    if (value == null || String(value).trim() === "") return null;
    const listed = Number(value);
    if (!Number.isFinite(listed) || listed < 0) return null;

    const listedCents = Math.round(listed * 100);
    const totalCents = Math.round(((listedCents + 22) * 1000) / 956);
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
