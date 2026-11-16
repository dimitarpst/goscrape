const db = require("./db");
const {
    buildComparison,
    buildComparisonSummary,
    buildCrossSellerComparison,
    flattenCrossSellerListings,
    summarizeItems
} = require("./comparison");
const { prepareItemsForCompare, tagOneTimeItems, withoutUsedOneTime } = require("./filters");

/** A snapshot's items for this person: their used one-time offers out, the rest tagged (oneTimeTier). */
async function itemsFor(email, snapshot) {
    const usedTiers = await db.listUsedTiers(email, snapshot.gameId);
    return tagOneTimeItems(withoutUsedOneTime(snapshot.items, snapshot.gameId, usedTiers), snapshot.gameId);
}
const { comparePurchaseOptions } = require("./purchaseCalc");

const TOOL_DEFINITIONS = [
    {
        type: "function",
        function: {
            name: "get_app_overview",
            description:
                "Get a high-level overview of all sellers, games, and saved snapshots in the app.",
            parameters: { type: "object", properties: {}, additionalProperties: false }
        }
    },
    {
        type: "function",
        function: {
            name: "list_sellers",
            description: "List all tracked Kaleoz sellers.",
            parameters: { type: "object", properties: {}, additionalProperties: false }
        }
    },
    {
        type: "function",
        function: {
            name: "list_snapshots",
            description:
                "List saved scrape snapshots for a seller, optionally filtered by game.",
            parameters: {
                type: "object",
                properties: {
                    sellerId: { type: "string", description: "Kaleoz seller ID" },
                    gameId: {
                        type: "string",
                        description: "Optional game ID (130 = Mobile Legends, 525 = PGR)"
                    }
                },
                required: ["sellerId"],
                additionalProperties: false
            }
        }
    },
    {
        type: "function",
        function: {
            name: "get_snapshot",
            description:
                "Load a snapshot by ID. Returns metadata and top deals sorted by best price per unit.",
            parameters: {
                type: "object",
                properties: {
                    snapshotId: { type: "number", description: "Snapshot database ID" },
                    topDeals: {
                        type: "number",
                        description: "How many best deals to include (default 15, max 30)"
                    }
                },
                required: ["snapshotId"],
                additionalProperties: false
            }
        }
    },
    {
        type: "function",
        function: {
            name: "compare_snapshots",
            description:
                "Compare two snapshots (older vs newer). Returns matched items with price and per-unit changes.",
            parameters: {
                type: "object",
                properties: {
                    thenSnapshotId: {
                        type: "number",
                        description: "Older snapshot ID (baseline)"
                    },
                    nowSnapshotId: {
                        type: "number",
                        description: "Newer snapshot ID"
                    },
                    topChanges: {
                        type: "number",
                        description: "How many biggest per-unit changes to return (default 15)"
                    }
                },
                required: ["thenSnapshotId", "nowSnapshotId"],
                additionalProperties: false
            }
        }
    },
    {
        type: "function",
        function: {
            name: "find_best_deals",
            description:
                "Find the cheapest listings across all snapshots for a seller and game.",
            parameters: {
                type: "object",
                properties: {
                    sellerId: { type: "string" },
                    gameId: { type: "string" },
                    limit: { type: "number", description: "Max results (default 10)" }
                },
                required: ["sellerId", "gameId"],
                additionalProperties: false
            }
        }
    },
    {
        type: "function",
        function: {
            name: "compare_sellers_cross",
            description:
                "Compare the same pack sizes across multiple sellers to find the best overall €/unit offer. Matches listings by quantity (diamonds/RC count). Use when the user asks who is cheapest, best seller, or cross-seller comparison.",
            parameters: {
                type: "object",
                properties: {
                    gameId: {
                        type: "string",
                        description: "Game ID (130 = Mobile Legends, 525 = PGR). Default 130."
                    },
                    sellerIds: {
                        type: "array",
                        items: { type: "string" },
                        description:
                            "Optional seller IDs to include. Defaults to all sellers with snapshots for this game."
                    },
                    topMatches: {
                        type: "number",
                        description:
                            "How many matched listings to return, sorted by biggest spread (default 10, max 20)"
                    }
                },
                additionalProperties: false
            }
        }
    },
    {
        type: "function",
        function: {
            name: "compare_purchase_options",
            description:
                "Compare buying strategies using real listing prices — e.g. one 600 RC pack vs buying 119 + 71 + 28 RC separately. Returns total cost, €/unit, per-seller breakdown, and a recommendation. Use for 'should I buy X or Y+Z', bundle vs split, or which pack combo is cheapest.",
            parameters: {
                type: "object",
                properties: {
                    gameId: {
                        type: "string",
                        description: "Game ID (130 = ML, 525 = PGR). Uses page context if omitted."
                    },
                    sellerIds: {
                        type: "array",
                        items: { type: "string" },
                        description:
                            "Sellers to price against. Uses selected sellers from /market or current seller page if omitted."
                    },
                    strategies: {
                        type: "array",
                        description:
                            "Each strategy is a way to buy. packs = RC/diamond counts to purchase (summed for total cost).",
                        items: {
                            type: "object",
                            properties: {
                                label: {
                                    type: "string",
                                    description: "Human label, e.g. '600 RC single pack'"
                                },
                                packs: {
                                    type: "array",
                                    items: { type: "number" },
                                    description: "Pack sizes to buy, e.g. [600] or [119, 71, 28]"
                                }
                            },
                            required: ["packs"],
                            additionalProperties: false
                        }
                    }
                },
                required: ["strategies"],
                additionalProperties: false
            }
        }
    },
    {
        type: "function",
        function: {
            name: "navigate_user",
            description:
                "Open a page in the app AFTER you have already answered with data. Always include a full written answer in the same response — never navigate alone. Paths: / (home), /market?gameId=130&sellers=id1,id2, /seller/{sellerId}?gameId=130, /seller/{sellerId}/compare?gameId=130&then={id}&now={id}, /seller/{sellerId}?gameId=130&snapshot={id}.",
            parameters: {
                type: "object",
                properties: {
                    path: {
                        type: "string",
                        description: "App route path including query string"
                    },
                    reason: {
                        type: "string",
                        description: "Short label for the navigation button shown to the user"
                    }
                },
                required: ["path", "reason"],
                additionalProperties: false
            }
        }
    }
];

async function getAppOverview() {
    const sellers = await db.listSellers();
    const result = [];

    for (const seller of sellers) {
        const snapshots = await db.listSnapshots(seller.sellerId);
        const games = {};

        for (const snapshot of snapshots) {
            const key = snapshot.gameId;
            if (!games[key]) {
                games[key] = {
                    gameId: snapshot.gameId,
                    gameName: snapshot.gameName,
                    snapshotCount: 0,
                    latestSnapshot: null
                };
            }
            games[key].snapshotCount += 1;
            if (!games[key].latestSnapshot) {
                games[key].latestSnapshot = {
                    id: snapshot.id,
                    label: snapshot.label,
                    createdAt: snapshot.createdAt
                };
            }
        }

        result.push({
            sellerId: seller.sellerId,
            name: seller.name,
            addedAt: seller.addedAt,
            totalSnapshots: snapshots.length,
            games: Object.values(games)
        });
    }

    return {
        sellerCount: sellers.length,
        sellers: result,
        knownGames: {
            mobileLegends: { id: "130", name: "Mobile Legends: Bang Bang" },
            pgr: { id: "525", name: "Punishing: Gray Raven" }
        }
    };
}

async function findBestDeals(sellerId, gameId, limit = 10, email = null) {
    const snapshots = await db.listSnapshots(sellerId, gameId);
    if (snapshots.length === 0) {
        return { message: "No snapshots found for this seller and game.", deals: [] };
    }

    const latest = snapshots[0];
    const snapshot = await db.getSnapshot(latest.id);
    if (!snapshot) {
        return { message: "Latest snapshot could not be loaded.", deals: [] };
    }

    const cap = Math.min(Math.max(limit || 10, 1), 25);
    return {
        snapshotId: snapshot.id,
        snapshotLabel: snapshot.label,
        gameId: snapshot.gameId,
        gameName: snapshot.gameName,
        deals: summarizeItems(await itemsFor(email, snapshot), cap)
    };
}

async function compareSellersCross(gameId = "130", sellerIds, topMatches = 10, email = null) {
    const [latestSummaries, usedTiers] = await Promise.all([
        db.listLatestSnapshotsForGame(gameId, sellerIds?.length ? sellerIds : undefined),
        db.listUsedTiers(email, gameId)
    ]);

    if (latestSummaries.length < 2) {
        return {
            message:
                "Need snapshots from at least two sellers for this game. Scrape and save first.",
            gameId,
            sellers: latestSummaries,
            marketPath: `/market?gameId=${gameId}`
        };
    }

    const sellerSnapshots = [];

    for (const entry of latestSummaries) {
        const snapshot = await db.getSnapshot(entry.snapshotId);
        if (!snapshot) continue;

        sellerSnapshots.push({
            sellerId: entry.sellerId,
            sellerName: entry.sellerName,
            snapshotId: snapshot.id,
            snapshotLabel: snapshot.label,
            createdAt: snapshot.createdAt,
            items: prepareItemsForCompare(snapshot.items, gameId, { usedTiers })
        });
    }

    const { rows, summary } = buildCrossSellerComparison(sellerSnapshots, gameId);
    const cap = Math.min(Math.max(topMatches || 10, 1), 20);

    const matchedRows = rows.filter((row) => row.sellerCount >= 2);
    const topBySpread = [...matchedRows]
        .sort((a, b) => {
            const aSpread = a.spreadPct === "N/A" ? -1 : parseFloat(a.spreadPct);
            const bSpread = b.spreadPct === "N/A" ? -1 : parseFloat(b.spreadPct);
            return bSpread - aSpread;
        })
        .slice(0, cap)
        .map((row) => {
            const best = row.bySeller[row.bestSellerId];
            const worst = row.bySeller[row.worstSellerId];
            const bestName =
                sellerSnapshots.find((s) => s.sellerId === row.bestSellerId)
                    ?.sellerName ?? row.bestSellerId;
            const worstName =
                sellerSnapshots.find((s) => s.sellerId === row.worstSellerId)
                    ?.sellerName ?? row.worstSellerId;

            return {
                quantity: row.quantity,
                spreadPct: row.spreadPct,
                savingsPerUnit: row.savingsPerUnit,
                bestSeller: bestName,
                bestPricePerUnit: best?.pricePerUnit,
                worstSeller: worstName,
                worstPricePerUnit: worst?.pricePerUnit
            };
        });

    const topDealsByPpd = flattenCrossSellerListings(rows, sellerSnapshots)
        .slice(0, cap)
        .map((deal) => ({
            seller: deal.sellerName,
            quantity: deal.quantity,
            pricePerUnit: deal.pricePerUnit,
            totalPrice: deal.price,
            exclusive: deal.exclusive,
            listingUrl: deal.listingUrl
        }));

    const winLeader = Object.entries(summary.winCounts).sort(
        (a, b) => b[1] - a[1]
    )[0];

    return {
        gameId,
        gameName: sellerSnapshots[0]
            ? (await db.getSnapshot(sellerSnapshots[0].snapshotId))?.gameName
            : null,
        sellers: sellerSnapshots.map((entry) => ({
            sellerId: entry.sellerId,
            sellerName: entry.sellerName,
            snapshotId: entry.snapshotId,
            snapshotLabel: entry.snapshotLabel,
            itemCount: entry.items.length
        })),
        summary: {
            matchedAcrossSellers: summary.matchedAcrossSellers,
            totalOffers: summary.totalOffers,
            avgSpreadPct: summary.avgSpreadPct,
            winCounts: summary.winCounts,
            bestOverall: summary.bestOverall,
            cheapestOverall:
                winLeader && winLeader[1] > 0
                    ? {
                          sellerId: winLeader[0],
                          sellerName:
                              sellerSnapshots.find(
                                  (s) => s.sellerId === winLeader[0]
                              )?.sellerName ?? winLeader[0],
                          wins: winLeader[1]
                      }
                    : null
        },
        topMatches: topBySpread,
        topDealsByPpd,
        marketPath: `/market?gameId=${gameId}`
    };
}

async function loadSellerSnapshotsForGame(gameId, sellerIds, email = null) {
    const [latestSummaries, usedTiers] = await Promise.all([
        db.listLatestSnapshotsForGame(gameId, sellerIds?.length ? sellerIds : undefined),
        db.listUsedTiers(email, gameId)
    ]);

    const sellerSnapshots = [];

    for (const entry of latestSummaries) {
        const snapshot = await db.getSnapshot(entry.snapshotId);
        if (!snapshot) continue;

        sellerSnapshots.push({
            sellerId: entry.sellerId,
            sellerName: entry.sellerName,
            snapshotId: snapshot.id,
            snapshotLabel: snapshot.label,
            createdAt: snapshot.createdAt,
            items: prepareItemsForCompare(snapshot.items, gameId, { usedTiers })
        });
    }

    return sellerSnapshots;
}

async function runComparePurchaseOptions(gameId, sellerIds, strategies, email = null) {
    if (!strategies?.length) {
        return { error: "At least one strategy with pack sizes is required." };
    }

    const sellerSnapshots = await loadSellerSnapshotsForGame(gameId, sellerIds, email);

    if (sellerSnapshots.length === 0) {
        return {
            error: "No snapshots found for the selected sellers and game.",
            gameId,
            marketPath: `/market?gameId=${gameId}`
        };
    }

    const result = comparePurchaseOptions(sellerSnapshots, gameId, strategies);
    const sellerQuery =
        sellerSnapshots.length > 0
            ? `&sellers=${sellerSnapshots.map((entry) => entry.sellerId).join(",")}`
            : "";

    return {
        ...result,
        gameName: sellerSnapshots[0]
            ? (await db.getSnapshot(sellerSnapshots[0].snapshotId))?.gameName
            : null,
        marketPath: `/market?gameId=${gameId}${sellerQuery}`
    };
}

async function compareSnapshots(thenId, nowId, topChanges = 15) {
    const [thenSnapshot, nowSnapshot] = await Promise.all([
        db.getSnapshot(thenId),
        db.getSnapshot(nowId)
    ]);

    if (!thenSnapshot) return { error: `Snapshot ${thenId} not found` };
    if (!nowSnapshot) return { error: `Snapshot ${nowId} not found` };

    const gameId = nowSnapshot.gameId || thenSnapshot.gameId;
    // Pictures mean nothing to the model; the listing link stays so it can be shared.
    const rows = buildComparison(thenSnapshot.items, nowSnapshot.items, gameId).map(
        ({ imageUrl, ...row }) => row
    );
    const summary = buildComparisonSummary(rows);
    const cap = Math.min(Math.max(topChanges || 15, 1), 30);

    const biggestImprovements = rows
        .filter((r) => r.ppdChange !== "N/A" && parseFloat(r.ppdChange) < 0)
        .slice(0, cap);
    const biggestWorsening = rows
        .filter((r) => r.ppdChange !== "N/A" && parseFloat(r.ppdChange) > 0)
        .slice(-cap)
        .reverse();

    return {
        then: { id: thenSnapshot.id, label: thenSnapshot.label },
        now: { id: nowSnapshot.id, label: nowSnapshot.label },
        gameId,
        summary,
        biggestImprovements,
        biggestWorsening,
        comparePath: `/seller/${nowSnapshot.sellerId}/compare?gameId=${gameId}&then=${thenSnapshot.id}&now=${nowSnapshot.id}`
    };
}

function resolveContextSellerIds(args, ctx) {
    if (args.sellerIds?.length) return args.sellerIds;
    if (ctx.selectedSellerIds?.length) return ctx.selectedSellerIds;
    if (ctx.sellerId) return [ctx.sellerId];
    return undefined;
}

function resolveContextGameId(args, ctx) {
    return args.gameId ?? ctx.gameId ?? "130";
}

/** `email` is the signed-in person's: one-time offers they've used are left out of every answer. */
function createToolRunner(actionCollector, pageContext = {}, { email = null } = {}) {
    return async function runTool(name, args) {
        const ctx = pageContext ?? {};

        switch (name) {
            case "get_app_overview":
                return getAppOverview();

            case "list_sellers":
                return db.listSellers();

            case "list_snapshots":
                return db.listSnapshots(args.sellerId, args.gameId);

            case "get_snapshot": {
                const snapshot = await db.getSnapshot(args.snapshotId);
                if (!snapshot) return { error: `Snapshot ${args.snapshotId} not found` };
                const top = Math.min(Math.max(args.topDeals ?? 15, 1), 30);
                return {
                    id: snapshot.id,
                    sellerId: snapshot.sellerId,
                    gameId: snapshot.gameId,
                    gameName: snapshot.gameName,
                    label: snapshot.label,
                    createdAt: snapshot.createdAt,
                    itemCount: snapshot.items.length,
                    topDeals: summarizeItems(await itemsFor(email, snapshot), top),
                    sellerPath: `/seller/${snapshot.sellerId}?gameId=${snapshot.gameId}&snapshot=${snapshot.id}`,
                    comparePath: `/seller/${snapshot.sellerId}/compare?gameId=${snapshot.gameId}`
                };
            }

            case "compare_snapshots":
                return compareSnapshots(
                    args.thenSnapshotId,
                    args.nowSnapshotId,
                    args.topChanges
                );

            case "find_best_deals":
                return findBestDeals(args.sellerId, args.gameId, args.limit, email);

            case "compare_sellers_cross":
                return compareSellersCross(
                    resolveContextGameId(args, ctx),
                    resolveContextSellerIds(args, ctx),
                    args.topMatches,
                    email
                );

            case "compare_purchase_options":
                return runComparePurchaseOptions(
                    resolveContextGameId(args, ctx),
                    resolveContextSellerIds(args, ctx),
                    args.strategies,
                    email
                );

            case "navigate_user": {
                const path = args.path.startsWith("/") ? args.path : `/${args.path}`;
                actionCollector.push({
                    type: "navigate",
                    path,
                    label: args.reason
                });
                return {
                    ok: true,
                    path,
                    message: `Navigation queued: ${path}`
                };
            }

            default:
                return { error: `Unknown tool: ${name}` };
        }
    };
}

module.exports = {
    TOOL_DEFINITIONS,
    createToolRunner,
    runComparePurchaseOptions,
    resolveContextSellerIds,
    resolveContextGameId
};
