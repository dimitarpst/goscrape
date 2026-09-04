const CACHE_TTL_MS = 60 * 60 * 1000;

function normalizeName(name) {
    return String(name ?? "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");
}

function normalizeImage(url) {
    if (!url) return null;
    return url.replace(/!thumb$/i, "").split("?")[0].toLowerCase();
}

function buildIndex(pagesData) {
    const index = {
        byImage: new Map(),
        byPageName: new Map(),
        byPageQty: new Map()
    };

    for (const { page, items } of pagesData) {
        for (const item of items) {
            if (!item.listingUrl) continue;

            const imageKey = normalizeImage(item.imageUrl);
            if (imageKey) {
                index.byImage.set(imageKey, item.listingUrl);
            }

            index.byPageName.set(
                `p${page}|${normalizeName(item.itemName)}`,
                item.listingUrl
            );

            const quantity = item.diamonds;
            if (quantity && quantity !== "N/A") {
                index.byPageQty.set(`p${page}|q${quantity}`, item.listingUrl);
            }
        }
    }

    return index;
}

function mergeIndex(target, source) {
    for (const [key, value] of source.byImage) target.byImage.set(key, value);
    for (const [key, value] of source.byPageName) target.byPageName.set(key, value);
    for (const [key, value] of source.byPageQty) target.byPageQty.set(key, value);
}

function matchListingUrl(index, item) {
    if (item.listingUrl) return item.listingUrl;

    const imageKey = normalizeImage(item.imageUrl);
    if (imageKey && index.byImage.has(imageKey)) {
        return index.byImage.get(imageKey);
    }

    const page = Number(item.page) || 0;
    if (page > 0) {
        const nameKey = `p${page}|${normalizeName(item.itemName)}`;
        if (index.byPageName.has(nameKey)) {
            return index.byPageName.get(nameKey);
        }

        const quantity = item.diamonds;
        if (quantity && quantity !== "N/A") {
            const qtyKey = `p${page}|q${quantity}`;
            if (index.byPageQty.has(qtyKey)) {
                return index.byPageQty.get(qtyKey);
            }
        }
    }

    return null;
}

function createListingUrlEnricher({ loadSellerContext, fetchFilteredStorePage, extractData }) {
    const cache = new Map();

    async function ensureIndex(sellerId, gameId, pages) {
        const cacheKey = `${sellerId}:${gameId}`;
        const now = Date.now();
        let entry = cache.get(cacheKey);

        if (!entry || entry.expires <= now) {
            entry = {
                expires: now + CACHE_TTL_MS,
                index: buildIndex([]),
                fetchedPages: new Set()
            };
            cache.set(cacheKey, entry);
        }

        const missingPages = [...new Set(pages)]
            .map((page) => Number(page) || 0)
            .filter((page) => page > 0 && !entry.fetchedPages.has(page));

        if (missingPages.length === 0) {
            return entry.index;
        }

        const context = await loadSellerContext(sellerId, gameId);
        const pagesData = [];

        for (const page of missingPages.sort((a, b) => a - b)) {
            const html = await fetchFilteredStorePage(
                sellerId,
                gameId,
                page,
                context.cookies
            );
            pagesData.push({
                page,
                items: extractData(html, String(gameId))
            });
            entry.fetchedPages.add(page);
        }

        mergeIndex(entry.index, buildIndex(pagesData));
        entry.expires = now + CACHE_TTL_MS;
        return entry.index;
    }

    async function enrichItems(sellerId, gameId, items) {
        if (!Array.isArray(items) || items.length === 0) return items;

        const missing = items.filter((item) => !item.listingUrl);
        if (missing.length === 0) return items;

        const pages = missing.map((item) => Number(item.page) || 1);
        const index = await ensureIndex(sellerId, gameId, pages);

        let changed = false;
        const enriched = items.map((item) => {
            if (item.listingUrl) return item;

            const listingUrl = matchListingUrl(index, item);
            if (!listingUrl) return item;

            changed = true;
            return { ...item, listingUrl };
        });

        return changed ? enriched : items;
    }

    async function enrichSnapshot(snapshot, { patchDb } = {}) {
        if (!snapshot) return null;

        const enrichedItems = await enrichItems(
            snapshot.sellerId,
            snapshot.gameId,
            snapshot.items
        );

        const patched =
            enrichedItems.some(
                (item, index) =>
                    item.listingUrl && !snapshot.items[index]?.listingUrl
            );

        if (patched && typeof patchDb === "function") {
            patchDb(snapshot.id, enrichedItems).catch((error) => {
                console.error(
                    `Failed to persist listing URLs for snapshot ${snapshot.id}:`,
                    error.message
                );
            });
        }

        return patched ? { ...snapshot, items: enrichedItems } : snapshot;
    }

    return { enrichItems, enrichSnapshot };
}

module.exports = { createListingUrlEnricher };
