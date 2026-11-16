const DEFAULT_GAME_ID = "130";
const PGR_GAME_ID = "525";

function isMobileLegendsGame(gameId) {
    return String(gameId) === DEFAULT_GAME_ID;
}

function isPgrGame(gameId) {
    return String(gameId) === PGR_GAME_ID;
}

function normalizeItemName(name) {
    return name.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function getComparisonKey(item, gameId) {
    const qty = Number.parseInt(item.diamonds, 10);

    if (gameId && (isMobileLegendsGame(gameId) || isPgrGame(gameId))) {
        if (!Number.isNaN(qty)) return String(qty);
    }

    if (!Number.isNaN(qty) && (!gameId || isMobileLegendsGame(gameId))) {
        return String(qty);
    }

    return normalizeItemName(item.itemName);
}

function parsePpd(value) {
    const parsed = Number.parseFloat(value);
    return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed;
}

function dedupeByKey(items, gameId) {
    const map = new Map();

    for (const item of items) {
        const key = getComparisonKey(item, gameId);
        const existing = map.get(key);
        if (!existing || parsePpd(item.pricePerDiamond) < parsePpd(existing.pricePerDiamond)) {
            map.set(key, item);
        }
    }

    return map;
}

function pctChange(before, after) {
    if (!before) return "N/A";
    return (((after - before) / before) * 100).toFixed(2);
}

function buildComparison(snapshot1, snapshot2, gameId) {
    const snapshot1Map = Object.fromEntries(
        [...dedupeByKey(snapshot1, gameId).entries()]
    );

    return snapshot2
        .map((item2) => {
            const item1 = snapshot1Map[getComparisonKey(item2, gameId)];
            if (!item1) return null;

            const price1 = item1.price !== "N/A" ? parseFloat(item1.price) : NaN;
            const price2 = item2.price !== "N/A" ? parseFloat(item2.price) : NaN;
            const diam1 = item1.diamonds !== "N/A" ? parseFloat(item1.diamonds) : NaN;
            const diam2 = item2.diamonds !== "N/A" ? parseFloat(item2.diamonds) : NaN;
            const ppd1 =
                item1.pricePerDiamond !== "N/A"
                    ? parseFloat(item1.pricePerDiamond)
                    : NaN;
            const ppd2 =
                item2.pricePerDiamond !== "N/A"
                    ? parseFloat(item2.pricePerDiamond)
                    : NaN;

            return {
                itemName: item2.itemName,
                snapshot1Price: Number.isNaN(price1) ? "N/A" : price1.toFixed(2),
                snapshot2Price: Number.isNaN(price2) ? "N/A" : price2.toFixed(2),
                priceChange:
                    Number.isNaN(price1) || Number.isNaN(price2)
                        ? "N/A"
                        : pctChange(price1, price2),
                snapshot1Diamonds: Number.isNaN(diam1) ? "N/A" : diam1.toFixed(0),
                snapshot2Diamonds: Number.isNaN(diam2) ? "N/A" : diam2.toFixed(0),
                diamondsChange:
                    Number.isNaN(diam1) || Number.isNaN(diam2)
                        ? "N/A"
                        : pctChange(diam1, diam2),
                snapshot1PPD: Number.isNaN(ppd1) ? "N/A" : ppd1.toFixed(6),
                snapshot2PPD: Number.isNaN(ppd2) ? "N/A" : ppd2.toFixed(6),
                ppdChange:
                    Number.isNaN(ppd1) || Number.isNaN(ppd2)
                        ? "N/A"
                        : pctChange(ppd1, ppd2),
                listingUrl: item2.listingUrl ?? null,
                imageUrl: item2.imageUrl ?? null
            };
        })
        .filter(Boolean)
        .sort((a, b) => {
            const aChange = a.ppdChange === "N/A" ? 0 : parseFloat(a.ppdChange);
            const bChange = b.ppdChange === "N/A" ? 0 : parseFloat(b.ppdChange);
            return aChange - bChange;
        });
}

function buildComparisonSummary(rows) {
    let ppdImproved = 0;
    let ppdWorse = 0;
    let ppdSame = 0;
    let ppdSum = 0;
    let ppdCount = 0;

    for (const row of rows) {
        const change = row.ppdChange === "N/A" ? null : parseFloat(row.ppdChange);
        if (change === null || Number.isNaN(change)) continue;
        if (change < 0) ppdImproved += 1;
        else if (change > 0) ppdWorse += 1;
        else ppdSame += 1;
        ppdSum += change;
        ppdCount += 1;
    }

    return {
        total: rows.length,
        ppdImproved,
        ppdWorse,
        ppdSame,
        avgPpdChange: ppdCount > 0 ? ppdSum / ppdCount : null
    };
}

function buildCrossSellerComparison(sellerSnapshots, gameId) {
    const prepared = sellerSnapshots.map((entry) => ({
        ...entry,
        byKey: dedupeByKey(entry.items, gameId)
    }));

    const allKeys = new Set();
    for (const entry of prepared) {
        for (const key of entry.byKey.keys()) {
            allKeys.add(key);
        }
    }

    const rows = [];
    const sellerOnlyKeys = Object.fromEntries(
        sellerSnapshots.map((s) => [s.sellerId, 0])
    );
    const winCounts = Object.fromEntries(
        sellerSnapshots.map((s) => [s.sellerId, 0])
    );

    for (const matchKey of allKeys) {
        const bySeller = {};
        const itemNames = {};
        let bestSellerId = null;
        let bestPpd = Number.POSITIVE_INFINITY;
        let worstSellerId = null;
        let worstPpd = Number.NEGATIVE_INFINITY;
        let sellerCount = 0;
        let quantity = matchKey;
        let sampleImageUrl = null;

        for (const entry of prepared) {
            const item = entry.byKey.get(matchKey);
            if (!item) {
                bySeller[entry.sellerId] = null;
                continue;
            }

            sellerCount += 1;
            quantity = item.diamonds !== "N/A" ? item.diamonds : matchKey;
            if (!sampleImageUrl && item.imageUrl) sampleImageUrl = item.imageUrl;

            bySeller[entry.sellerId] = {
                price: item.price,
                pricePerUnit: item.pricePerDiamond,
                listedPrice: item.listedPrice ?? item.price,
                serviceFee: item.serviceFee ?? "0.00",
                quantity: item.diamonds,
                itemName: item.itemName,
                imageUrl: item.imageUrl ?? null,
                listingUrl: item.listingUrl ?? null,
                snapshotId: entry.snapshotId,
                snapshotLabel: entry.snapshotLabel,
                page: item.page ?? 0,
                // Set by filters.prepareItemsForCompare on offers that work once per account.
                oneTimeTier: item.oneTimeTier ?? null
            };
            itemNames[entry.sellerId] = item.itemName;

            const ppd = parsePpd(item.pricePerDiamond);
            if (ppd < bestPpd) {
                bestPpd = ppd;
                bestSellerId = entry.sellerId;
            }
            if (ppd > worstPpd) {
                worstPpd = ppd;
                worstSellerId = entry.sellerId;
            }
        }

        if (sellerCount === 1) {
            const onlySeller = Object.entries(bySeller).find(([, v]) => v)?.[0];
            if (onlySeller) sellerOnlyKeys[onlySeller] += 1;
        }

        if (sellerCount >= 2 && bestSellerId) {
            winCounts[bestSellerId] += 1;
        }

        const spreadPct =
            sellerCount >= 2 &&
            bestPpd !== Number.POSITIVE_INFINITY &&
            worstPpd !== Number.NEGATIVE_INFINITY &&
            bestPpd > 0
                ? (((worstPpd - bestPpd) / bestPpd) * 100).toFixed(2)
                : "N/A";

        const savingsVsWorst =
            sellerCount >= 2 &&
            bestPpd !== Number.POSITIVE_INFINITY &&
            worstPpd !== Number.NEGATIVE_INFINITY
                ? (worstPpd - bestPpd).toFixed(6)
                : "N/A";

        rows.push({
            matchKey,
            quantity,
            imageUrl: sampleImageUrl,
            itemNames,
            bySeller,
            bestSellerId,
            worstSellerId,
            sellerCount,
            spreadPct,
            savingsPerUnit: savingsVsWorst
        });
    }

    rows.sort((a, b) => {
        if (a.sellerCount >= 2 && b.sellerCount < 2) return -1;
        if (b.sellerCount >= 2 && a.sellerCount < 2) return 1;
        const aQty = Number.parseInt(a.quantity, 10) || 0;
        const bQty = Number.parseInt(b.quantity, 10) || 0;
        if (aQty !== bQty) return aQty - bQty;
        const aSpread = a.spreadPct === "N/A" ? -1 : parseFloat(a.spreadPct);
        const bSpread = b.spreadPct === "N/A" ? -1 : parseFloat(b.spreadPct);
        return bSpread - aSpread;
    });

    const multiSellerRows = rows.filter((row) => row.sellerCount >= 2);
    let spreadSum = 0;
    let spreadCount = 0;
    for (const row of multiSellerRows) {
        if (row.spreadPct === "N/A") continue;
        spreadSum += parseFloat(row.spreadPct);
        spreadCount += 1;
    }

    const allDeals = flattenCrossSellerListings(rows, sellerSnapshots);
    const bestOverall = allDeals[0] ?? null;

    return {
        rows,
        summary: {
            totalListings: rows.length,
            totalOffers: allDeals.length,
            matchedAcrossSellers: multiSellerRows.length,
            sellerOnlyKeys,
            winCounts,
            avgSpreadPct: spreadCount > 0 ? spreadSum / spreadCount : null,
            bestOverall
        }
    };
}

function flattenCrossSellerListings(rows, sellerSnapshots = []) {
    const sellerNames = Object.fromEntries(
        sellerSnapshots.map((entry) => [
            entry.sellerId,
            entry.sellerName ?? entry.name ?? entry.sellerId
        ])
    );
    const listings = [];

    for (const row of rows) {
        for (const [sellerId, listing] of Object.entries(row.bySeller)) {
            if (!listing) continue;

            listings.push({
                sellerId,
                sellerName: sellerNames[sellerId] ?? sellerId,
                quantity: row.quantity,
                matchKey: row.matchKey,
                sellerCount: row.sellerCount,
                exclusive: row.sellerCount === 1,
                price: listing.price,
                pricePerUnit: listing.pricePerUnit,
                itemName: listing.itemName,
                listingUrl: listing.listingUrl ?? null,
                imageUrl: listing.imageUrl ?? row.imageUrl ?? null,
                snapshotId: listing.snapshotId,
                oneTimeTier: listing.oneTimeTier ?? null
            });
        }
    }

    return listings.sort(
        (a, b) => parsePpd(a.pricePerUnit) - parsePpd(b.pricePerUnit)
    );
}

function sortByPpd(items) {
    return [...items].sort((a, b) => parsePpd(a.pricePerDiamond) - parsePpd(b.pricePerDiamond));
}

function summarizeItems(items, limit = 12) {
    return sortByPpd(items)
        .slice(0, limit)
        .map((item) => ({
            itemName: item.itemName,
            quantity: item.diamonds,
            price: item.price,
            pricePerUnit: item.pricePerDiamond,
            listingUrl: item.listingUrl ?? null,
            ...(item.oneTimeTier ? { oneTimePerAccount: true, oneTimeTier: item.oneTimeTier } : {})
        }));
}

module.exports = {
    getComparisonKey,
    dedupeByKey,
    buildComparison,
    buildComparisonSummary,
    buildCrossSellerComparison,
    flattenCrossSellerListings,
    summarizeItems,
    sortByPpd
};
