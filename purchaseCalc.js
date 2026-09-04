const { dedupeByKey } = require("./comparison");

function parsePrice(value) {
    const parsed = Number.parseFloat(value);
    return Number.isNaN(parsed) ? null : parsed;
}

function buildSellerPriceMaps(sellerSnapshots, gameId) {
    const maps = {};

    for (const entry of sellerSnapshots) {
        const byKey = dedupeByKey(entry.items, gameId);
        const prices = {};

        for (const [key, item] of byKey.entries()) {
            prices[key] = {
                quantity: item.diamonds,
                price: item.price,
                pricePerUnit: item.pricePerDiamond,
                itemName: item.itemName
            };
        }

        maps[entry.sellerId] = {
            sellerId: entry.sellerId,
            sellerName: entry.sellerName,
            snapshotId: entry.snapshotId,
            prices
        };
    }

    return maps;
}

function evaluateStrategyForSeller(sellerMap, packs, label) {
    let totalPrice = 0;
    let totalQty = 0;
    const breakdown = [];

    for (const pack of packs) {
        const key = String(pack);
        const listing = sellerMap.prices[key];
        if (!listing) {
            return {
                complete: false,
                missingPack: pack
            };
        }

        const price = parsePrice(listing.price);
        const qty = Number.parseInt(listing.quantity, 10) || pack;
        if (price === null) {
            return { complete: false, missingPack: pack };
        }

        totalPrice += price;
        totalQty += qty;
        breakdown.push({
            quantity: pack,
            price: listing.price,
            pricePerUnit: listing.pricePerUnit,
            itemName: listing.itemName
        });
    }

    return {
        complete: true,
        label,
        packs,
        sellerId: sellerMap.sellerId,
        sellerName: sellerMap.sellerName,
        totalQuantity: totalQty,
        totalPrice: totalPrice.toFixed(2),
        avgPricePerUnit: totalQty > 0 ? (totalPrice / totalQty).toFixed(6) : null,
        breakdown
    };
}

function comparePurchaseOptions(sellerSnapshots, gameId, strategies) {
    const priceMaps = buildSellerPriceMaps(sellerSnapshots, gameId);
    const sellerIds = Object.keys(priceMaps);
    const results = [];

    for (const strategy of strategies) {
        const packs = strategy.packs.map((value) => Number.parseInt(String(value), 10));
        const label = strategy.label || packs.join(" + ");
        const options = [];

        for (const sellerId of sellerIds) {
            const evaluated = evaluateStrategyForSeller(
                priceMaps[sellerId],
                packs,
                label
            );
            if (evaluated.complete) {
                options.push(evaluated);
            }
        }

        options.sort(
            (a, b) => parsePrice(a.totalPrice) - parsePrice(b.totalPrice)
        );

        results.push({
            label,
            packs,
            totalQuantity: packs.reduce((sum, pack) => sum + pack, 0),
            options,
            cheapest:
                options.length > 0
                    ? {
                          sellerName: options[0].sellerName,
                          sellerId: options[0].sellerId,
                          totalPrice: options[0].totalPrice,
                          avgPricePerUnit: options[0].avgPricePerUnit,
                          breakdown: options[0].breakdown
                      }
                    : null,
            unavailableOn: sellerIds.filter((sellerId) => {
                const evaluated = evaluateStrategyForSeller(
                    priceMaps[sellerId],
                    packs,
                    label
                );
                return !evaluated.complete;
            })
        });
    }

    const completeStrategies = results.filter((entry) => entry.cheapest);
    let recommendation = null;

    if (completeStrategies.length >= 2) {
        const sorted = [...completeStrategies].sort(
            (a, b) =>
                parsePrice(a.cheapest.totalPrice) - parsePrice(b.cheapest.totalPrice)
        );
        const winner = sorted[0];
        const runnerUp = sorted[1];
        const savings =
            parsePrice(runnerUp.cheapest.totalPrice) -
            parsePrice(winner.cheapest.totalPrice);

        recommendation = {
            winningStrategy: winner.label,
            winningSeller: winner.cheapest.sellerName,
            totalPrice: winner.cheapest.totalPrice,
            totalQuantity: winner.totalQuantity,
            avgPricePerUnit: winner.cheapest.avgPricePerUnit,
            savingsVsNextStrategy: savings.toFixed(2),
            comparedAgainst: runnerUp.label,
            note:
                winner.totalQuantity !== runnerUp.totalQuantity
                    ? "Strategies deliver different total quantities — compare €/unit as well as total cost."
                    : null
        };
    }

    return {
        gameId,
        sellers: sellerIds.map((id) => ({
            sellerId: id,
            sellerName: priceMaps[id].sellerName
        })),
        strategies: results,
        recommendation
    };
}

module.exports = {
    comparePurchaseOptions,
    buildSellerPriceMaps
};
