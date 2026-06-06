const db = require("./db");
const {
    buildComparison,
    buildComparisonSummary,
    summarizeItems
} = require("./comparison");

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
            name: "navigate_user",
            description:
                "Open a page in the app for the user. Use when they want to see something in the UI. Paths: / (home), /seller/{sellerId}?gameId=130, /seller/{sellerId}/compare?gameId=130&then={id}&now={id}, /seller/{sellerId}?gameId=130&snapshot={id}.",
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

async function findBestDeals(sellerId, gameId, limit = 10) {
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
        deals: summarizeItems(snapshot.items, cap)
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
    const rows = buildComparison(thenSnapshot.items, nowSnapshot.items, gameId);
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

function createToolRunner(actionCollector) {
    return async function runTool(name, args) {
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
                    topDeals: summarizeItems(snapshot.items, top),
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
                return findBestDeals(args.sellerId, args.gameId, args.limit);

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
    createToolRunner
};
