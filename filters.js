const DEFAULT_GAME_ID = "130";
const PGR_GAME_ID = "525";
const ML_DEFAULT_MAX_DIAMONDS = 2000;

const REGIONAL_ONLY_PATTERNS = [
    /\bINDONESIA\s+OK\b/i,
    /\bINDONESIA\s+ONLY\b/i,
    /\(\s*INDONESIA\b/i,
    /\bMALAYSIA\s+ONLY\b/i,
    /\(\s*MALAYSIA\b/i,
    /\bMALAYSIA\b/i,
    /\bSINGAPORE\b/i,
    /\bPHILIPPINES?\b/i,
    /\bVIETNAM\b/i,
    /\bRUSSIA(N)?\b/i
];

function isMobileLegendsGame(gameId) {
    return String(gameId) === DEFAULT_GAME_ID;
}

function isGlobalListing(itemName) {
    const upper = itemName.toUpperCase();
    if (upper.includes("GLOBAL EXCEPT")) return true;
    if (upper.includes("(GL)")) return true;
    if (/\bNO\s+INDONESIA\b/.test(upper)) return true;
    if (/\bNO\s+MALAYSIA\b/.test(upper)) return true;
    return !REGIONAL_ONLY_PATTERNS.some((pattern) => pattern.test(itemName));
}

function filterGlobalItems(items) {
    return items.filter((item) => isGlobalListing(item.itemName));
}

function filterMlDiamondCap(items, maxDiamonds = ML_DEFAULT_MAX_DIAMONDS) {
    return items.filter((item) => {
        const parsed = Number.parseInt(item.diamonds, 10);
        if (Number.isNaN(parsed)) return true;
        return parsed <= maxDiamonds;
    });
}

function prepareItemsForCompare(items, gameId, options = {}) {
    const { applyMlFilters = true, maxDiamonds = ML_DEFAULT_MAX_DIAMONDS } = options;
    let result = items;

    if (applyMlFilters && isMobileLegendsGame(gameId)) {
        result = filterGlobalItems(result);
        result = filterMlDiamondCap(result, maxDiamonds);
    }

    return result;
}

module.exports = {
    isMobileLegendsGame,
    prepareItemsForCompare,
    filterGlobalItems,
    filterMlDiamondCap,
    ML_DEFAULT_MAX_DIAMONDS
};
