const DEFAULT_GAME_ID = "130";

function isMobileLegendsGame(gameId) {
    return gameId === DEFAULT_GAME_ID;
}

function normalizeItemName(name) {
    return name.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function getComparisonKey(item, gameId) {
    if (!gameId || isMobileLegendsGame(gameId)) {
        const diamonds = Number.parseInt(item.diamonds, 10);
        if (!Number.isNaN(diamonds)) return String(diamonds);
    }
    return normalizeItemName(item.itemName);
}

function pctChange(before, after) {
    if (!before) return "N/A";
    return (((after - before) / before) * 100).toFixed(2);
}

function buildComparison(snapshot1, snapshot2, gameId) {
    const snapshot1Map = Object.fromEntries(
        snapshot1.map((item) => [getComparisonKey(item, gameId), item])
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
                        : pctChange(ppd1, ppd2)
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

function sortByPpd(items) {
    return [...items].sort((a, b) => {
        const aPpd = parseFloat(a.pricePerDiamond);
        const bPpd = parseFloat(b.pricePerDiamond);
        const aVal = Number.isNaN(aPpd) ? Number.POSITIVE_INFINITY : aPpd;
        const bVal = Number.isNaN(bPpd) ? Number.POSITIVE_INFINITY : bPpd;
        return aVal - bVal;
    });
}

function summarizeItems(items, limit = 12) {
    return sortByPpd(items)
        .slice(0, limit)
        .map((item) => ({
            itemName: item.itemName,
            quantity: item.diamonds,
            price: item.price,
            pricePerUnit: item.pricePerDiamond
        }));
}

module.exports = {
    buildComparison,
    buildComparisonSummary,
    summarizeItems,
    sortByPpd
};
