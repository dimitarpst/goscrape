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
    /\bRUSSIA(N)?\b/i,
    // Kaleoz's other Top Up regions, and countries sellers name in their titles (December 2026 redesign).
    /\bTHAILAND\b/i,
    /\bUNITED\s+STATES\b|\bAMERICA\b|\bUSA\b/i,
    /\bBRA[SZ]IL\b/i,
    /\bTURKEY\b/i,
    /\bMYANMAR\b/i,
    /\bCAMBODIA\b/i
];

function isMobileLegendsGame(gameId) {
    return String(gameId) === DEFAULT_GAME_ID;
}

// Mobile Legends' Weekly Diamond Pass (220 diamonds over 7 days), however a seller words it: "Weekly Diamond Pass",
// "WEEKLY DIAMONDS PASS", "WEEKLY PASS DIAMONDS". Not the "Weekly Elite Bundle".
const WEEKLY_PASS_PATTERN = /\bweekly\s*(?:diamonds?\s*)?pass\b/i;

function isWeeklyDiamondPass(itemName) {
    return WEEKLY_PASS_PATTERN.test(String(itemName || ""));
}

function isGlobalListing(itemName) {
    const upper = itemName.toUpperCase();
    if (upper.includes("GLOBAL EXCEPT")) return true;
    if (upper.includes("(GL)")) return true;
    if (/\bNO\s+INDONESIA\b/.test(upper)) return true;
    if (/\bNO\s+MALAYSIA\b/.test(upper)) return true;
    if (/\bNOT\s+SUPPORT/.test(upper)) return true;
    if (/\bALL\s+REGIONS?\b/.test(upper)) return true;
    return !REGIONAL_ONLY_PATTERNS.some((pattern) => pattern.test(itemName));
}

/**
 * Whether an offer works on a global account. Scrapes since Kaleoz's December 2026 redesign record each pack's region
 * ("Global", "Global 2", "Indonesia", …: ./kaleoz.js); older ones only have the listing's name to go by.
 */
function isGlobalItem(item) {
    if (item?.region) return /^global\b/i.test(item.region);
    return isGlobalListing(String(item?.itemName ?? ""));
}

function filterGlobalItems(items) {
    return items.filter(isGlobalItem);
}

function filterMlDiamondCap(items, maxDiamonds = ML_DEFAULT_MAX_DIAMONDS) {
    return items.filter((item) => {
        const parsed = Number.parseInt(item.diamonds, 10);
        if (Number.isNaN(parsed)) return true;
        return parsed <= maxDiamonds;
    });
}

/*
 * One-time offers. Sellers say so in the listing's name: "Limit 1 time / ID", "(ONLY ONCE)", "DIAMONDS 1x",
 * "FIRST TOP UP". They ride on the game's first top-up bonus, which each account gets once per tier (Mobile Legends:
 * 50, 150, 250 and 500), so one seller's "500 + 500" and another's "565 (500+65) 1x" use up the same thing. The tier
 * is the key a person marks as used, and every one-time offer on it then stays hidden from them.
 * Not one-time: a regular pack that only mentions the bonus, like "50 + 5 Diamonds (First Recharge Bonus: +50)",
 * which can be bought again and again; the game adds the bonus on the account's first purchase of that tier.
 */
const ONE_TIME_PATTERN =
    /\blimit(?:ed)?\s*(?:to\s*)?1\b|\b1\s*times?\b|\bonly\s*once\b|\bonce\b|\b1\s*x\b|\bfirst\s*(?:top[\s-]*up|recharge|purchase)\b(?!\s*bonus)|\bone[\s-]*time\b/i;
// Mobile Legends' first top-up packs listed by their total alone ("165 Diamonds (ONLY ONCE)" is 150 + 15).
const ML_FIRST_TOP_UP_TOTALS = { 55: 50, 165: 150, 275: 250, 565: 500 };

function isOneTimeListing(itemName) {
    return ONE_TIME_PATTERN.test(String(itemName || ""));
}

/** The bonus tier a one-time offer uses up, e.g. 500 for "500 + 500 (Limit 1 time / ID)"; null for a regular offer. */
function oneTimeTier(item, gameId) {
    if (!item || !isOneTimeListing(item.itemName)) return null;
    const split = String(item.itemName).match(/(\d+)\s*\+\s*\d+/);
    if (split) return Number(split[1]);
    const total = Number.parseInt(item.diamonds, 10);
    if (!Number.isFinite(total) || total <= 0) return null;
    return (isMobileLegendsGame(gameId) && ML_FIRST_TOP_UP_TOTALS[total]) || total;
}

/** Copies of the items, each one-time offer tagged with its tier (oneTimeTier), regular ones as they are. */
function tagOneTimeItems(items, gameId) {
    return items.map((item) => {
        const tier = oneTimeTier(item, gameId);
        return tier === null ? item : { ...item, oneTimeTier: tier };
    });
}

/** Drops the one-time offers whose tier is in `usedTiers` (numbers). */
function withoutUsedOneTime(items, gameId, usedTiers) {
    if (!usedTiers || usedTiers.length === 0) return items;
    const used = new Set(usedTiers.map(Number));
    return items.filter((item) => {
        const tier = oneTimeTier(item, gameId);
        return tier === null || !used.has(tier);
    });
}

function prepareItemsForCompare(items, gameId, options = {}) {
    const { applyMlFilters = true, maxDiamonds = ML_DEFAULT_MAX_DIAMONDS, usedTiers } = options;
    let result = tagOneTimeItems(withoutUsedOneTime(items, gameId, usedTiers), gameId);

    if (applyMlFilters && isMobileLegendsGame(gameId)) {
        result = filterGlobalItems(result);
        result = filterMlDiamondCap(result, maxDiamonds);
    }

    return result;
}

module.exports = {
    isMobileLegendsGame,
    isWeeklyDiamondPass,
    prepareItemsForCompare,
    isOneTimeListing,
    oneTimeTier,
    tagOneTimeItems,
    withoutUsedOneTime,
    isGlobalListing,
    isGlobalItem,
    filterGlobalItems,
    filterMlDiamondCap,
    ML_DEFAULT_MAX_DIAMONDS
};
