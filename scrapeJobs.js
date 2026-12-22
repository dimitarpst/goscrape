// Server-side scrapes. The website and the MCP connector both create a job row;
// this runner takes queued jobs one at a time, scrapes seller by seller and
// listing by listing (./kaleoz.js), writes live progress to the row, and saves
// a snapshot per seller. Nothing depends on a browser tab staying open.
//
// A scrape of every followed seller first looks through Kaleoz's marketplace
// for sellers nobody follows yet, follows them and scrapes them too. A seller
// someone removed stays removed.
//
// The progress keeps its page names (pagesDone, page, totalPages) for the
// website and the connector; since Kaleoz's December 2026 redesign each
// "page" is one of the seller's listings.

const GAME_NAMES = {
    "130": "Mobile Legends: Bang Bang",
    "525": "Punishing: Gray Raven"
};

// While awake the server looks for jobs queued by the MCP connector this often.
const POLL_MS = 5000;
// A running job whose row hasn't moved for this long lost its server mid-scrape.
const STALE_MS = 2 * 60 * 1000;
// Progress writes are throttled; seller boundaries always write.
const WRITE_EVERY_MS = 700;
// A job that keeps dying is given up after this many tries.
const MAX_ATTEMPTS = 2;

const ACTIVE = new Set(["queued", "running"]);

function initialProgress(sellerIds, names) {
    return {
        pagesDone: 0,
        pagesTotal: 0,
        sellers: sellerIds.map((sellerId) => ({
            sellerId,
            name: names.get(sellerId) ?? `Seller ${sellerId}`,
            status: "waiting",
            page: 0,
            totalPages: null,
            items: 0,
            snapshotId: null,
            error: null
        }))
    };
}

async function withRetry(task, attempts = 3, waitMs = 800) {
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
            return await task();
        } catch (error) {
            lastError = error;
            if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, waitMs * attempt));
        }
    }
    throw lastError;
}

function createScrapeJobRunner({
    db,
    loadSellerContext,
    scrapeListing,
    discoverSellers = null,
    log = console,
    retryWaitMs = 800
}) {
    let draining = null;
    let timer = null;
    let currentJobId = null;

    /**
     * Starts a scrape of the given sellers (all followed sellers when none are
     * given). Only one job runs at a time: asking while one is queued or
     * running returns that job instead, with `joined: true`.
     */
    async function start({ sellerIds, gameId, requestedBy = "web" } = {}) {
        const active = await db.findActiveScrapeJob();
        if (active) return { job: active, joined: true };

        const sellers = await db.listSellers();
        const names = new Map(sellers.map((seller) => [String(seller.sellerId), seller.name]));
        const wanted = sellerIds?.length
            ? [...new Set(sellerIds.map(String))]
            : sellers.map((seller) => String(seller.sellerId));
        const unknown = wanted.filter((id) => !names.has(id));
        if (unknown.length > 0) {
            const error = new Error(`Not a followed seller: ${unknown.join(", ")}. Add it first.`);
            error.status = 400;
            throw error;
        }
        if (wanted.length === 0) {
            const error = new Error("No sellers to scrape. Add a seller first.");
            error.status = 400;
            throw error;
        }

        const job = await db.insertScrapeJob({
            sellerIds: wanted,
            gameId: String(gameId || "130"),
            requestedBy,
            progress: initialProgress(wanted, names)
        });
        kick();
        return { job, joined: false };
    }

    /** Stops a queued or running job. The runner notices before its next page. */
    async function stop(id) {
        const stopped = await db.updateScrapeJob(
            id,
            { status: "stopped", finishedAt: new Date().toISOString() },
            { onlyIfStatus: ["queued", "running"] }
        );
        return stopped ?? db.getScrapeJob(id);
    }

    function kick() {
        void drain();
    }

    /** Runs queued jobs until none are left. A second call shares the run in progress. */
    function drain() {
        if (draining) return draining;
        draining = (async () => {
            try {
                for (;;) {
                    const job = await db.claimNextScrapeJob();
                    if (!job) break;
                    currentJobId = job.id;
                    try {
                        await runJob(job);
                    } finally {
                        currentJobId = null;
                    }
                }
            } catch (error) {
                log.error("Scrape job runner failed:", error.message);
            } finally {
                draining = null;
            }
        })();
        return draining;
    }

    /** Jobs orphaned by a restart are queued again once, then given up. */
    async function recoverStale() {
        const stale = await db.listStaleScrapeJobs(STALE_MS);
        for (const job of stale) {
            if (job.id === currentJobId) continue; // Slow, not orphaned: it's ours.
            const retry = job.attempts < MAX_ATTEMPTS;
            await db.updateScrapeJob(
                job.id,
                retry
                    ? { status: "queued" }
                    : {
                          status: "failed",
                          error: "The server restarted during this scrape. Start it again.",
                          finishedAt: new Date().toISOString()
                      },
                { onlyIfStatus: "running" }
            );
        }
    }

    /** Whether the seller's latest snapshot for the game has any offers. */
    async function hadOffers(sellerId, gameId) {
        if (!db.getLatestSnapshotSummary || !db.getSnapshot) return false;
        const latest = await db.getLatestSnapshotSummary(sellerId, gameId);
        if (!latest) return false;
        const snapshot = await db.getSnapshot(latest.id);
        return (snapshot?.items?.length ?? 0) > 0;
    }

    /**
     * Follows the marketplace's sellers that aren't followed yet and adds them to the job. Only for a scrape of
     * everyone: one of a few chosen sellers stays with those. Trouble here never costs the followed sellers' scrape.
     */
    async function addNewSellers(job, progress, gameId) {
        if (!discoverSellers) return;
        try {
            const inJob = new Set(progress.sellers.map((entry) => String(entry.sellerId)));
            const followed = (await db.listSellers()).map((seller) => String(seller.sellerId));
            if (!followed.every((id) => inJob.has(id))) return;

            const found = await withRetry(() => discoverSellers(gameId), 2, retryWaitMs);
            // In an earlier scrape but not followed now: someone removed them.
            const known = new Set([...followed, ...inJob, ...(await db.listScrapedSellerIds())]);
            for (const sellerId of found.map(String).filter((id) => !known.has(id))) {
                const context = await withRetry(() => loadSellerContext(sellerId, gameId), 3, retryWaitMs);
                const name = context.sellerName || `Seller ${sellerId}`;
                await db.addSeller(sellerId, name);
                const [entry] = initialProgress([sellerId], new Map([[sellerId, name]])).sellers;
                progress.sellers.push({ ...entry, isNew: true });
            }
            await db.updateScrapeJob(
                job.id,
                { progress, sellerIds: progress.sellers.map((entry) => entry.sellerId) },
                { onlyIfStatus: "running" }
            );
        } catch (error) {
            progress.discoveryError = error.message;
            log.error("Looking for new sellers failed:", error.message);
        }
    }

    async function runJob(job) {
        const progress = job.progress?.sellers
            ? structuredClone(job.progress)
            : initialProgress(job.sellerIds, new Map());
        const gameId = String(job.gameId);
        let lastWrite = 0;
        let stopped = false;

        const write = async (force = false) => {
            const now = Date.now();
            if (!force && now - lastWrite < WRITE_EVERY_MS) return;
            lastWrite = now;
            const updated = await db.updateScrapeJob(job.id, { progress }, { onlyIfStatus: "running" });
            if (!updated) stopped = true; // Someone stopped it (website or an AI).
        };

        const isStopped = async () => {
            if (stopped) return true;
            const current = await db.getScrapeJob(job.id);
            stopped = !current || !ACTIVE.has(current.status);
            return stopped;
        };

        await addNewSellers(job, progress, gameId);

        // Every seller's page count up front, so the progress bar knows the whole run.
        const pending = progress.sellers.filter((entry) => entry.status !== "done");
        const contexts = new Map();
        await Promise.all(
            pending.map(async (entry) => {
                try {
                    const context = await withRetry(() => loadSellerContext(entry.sellerId, gameId), 3, retryWaitMs);
                    contexts.set(entry.sellerId, context);
                    entry.totalPages = context.totalPages;
                    if (context.sellerName && entry.name.startsWith("Seller ")) entry.name = context.sellerName;
                } catch (error) {
                    entry.status = "failed";
                    entry.error = `Couldn't open the store: ${error.message}`;
                }
            })
        );
        progress.pagesTotal = progress.sellers.reduce((sum, entry) => sum + (entry.totalPages ?? 0), 0);
        progress.pagesDone = progress.sellers
            .filter((entry) => entry.status === "done")
            .reduce((sum, entry) => sum + (entry.totalPages ?? 0), 0);
        await write(true);

        for (const entry of progress.sellers) {
            if (entry.status === "done" || entry.status === "failed") continue;
            const context = contexts.get(entry.sellerId);
            entry.status = "scraping";
            entry.page = 0;
            entry.items = 0;
            entry.error = null;
            await write(true);

            const items = [];
            try {
                for (let page = 1; page <= context.totalPages; page++) {
                    const [found, halt] = await Promise.all([
                        withRetry(() => scrapeListing(context, page - 1, gameId), 3, retryWaitMs),
                        isStopped()
                    ]);
                    if (halt) break;
                    items.push(...found);
                    entry.page = page;
                    entry.items = items.length;
                    progress.pagesDone += 1;
                    await write();
                }

                if (stopped) {
                    entry.status = "stopped";
                } else if (items.length === 0) {
                    // The seller doesn't sell this game, has nothing listed, or closed the store for now. If they sold
                    // it before, an empty snapshot takes over as their latest, so offers nobody can buy stop showing
                    // as current; a seller who never sold it gets none.
                    entry.status = "empty";
                    if (context.closed) entry.closed = true;
                    if (await hadOffers(entry.sellerId, gameId)) {
                        const saved = await db.saveSnapshot(entry.sellerId, [], gameId, GAME_NAMES[gameId] ?? null);
                        entry.snapshotId = saved.id;
                    }
                } else {
                    entry.status = "saving";
                    await write(true);
                    const saved = await db.saveSnapshot(entry.sellerId, items, gameId, GAME_NAMES[gameId] ?? null);
                    entry.snapshotId = saved.id;
                    entry.status = "done";
                }
            } catch (error) {
                // A listing that fails three times fails the seller: a snapshot
                // with missing listings would show packs as gone when they aren't.
                entry.status = "failed";
                entry.error = error.message;
                progress.pagesDone += Math.max(0, (context?.totalPages ?? 0) - entry.page);
            }

            if (stopped) break;
            await write(true);
        }

        if (stopped) {
            for (const entry of progress.sellers) {
                if (entry.status === "waiting" || entry.status === "scraping") entry.status = "stopped";
            }
            await db.updateScrapeJob(job.id, { progress });
            return;
        }

        const failed = progress.sellers.filter((entry) => entry.status === "failed").length;
        const total = progress.sellers.length;
        await db.updateScrapeJob(
            job.id,
            {
                status: failed === total ? "failed" : "done",
                progress,
                error: failed > 0 ? `${failed} of ${total} sellers failed.` : null,
                finishedAt: new Date().toISOString()
            },
            { onlyIfStatus: "running" }
        );
    }

    /** Picks up jobs left by a restart and starts watching for queued ones. */
    function startPolling() {
        if (timer) return;
        let ticks = 0;
        const tick = async () => {
            // Orphans are rare; look for them every ~30 s, for new jobs every tick.
            if (ticks++ % 6 === 0) {
                try {
                    await recoverStale();
                } catch (error) {
                    log.error("Scrape job recovery failed:", error.message);
                }
            }
            kick();
        };
        void tick();
        timer = setInterval(tick, POLL_MS);
        timer.unref?.();
    }

    function stopPolling() {
        if (timer) clearInterval(timer);
        timer = null;
    }

    return { start, stop, kick, drain, runJob, recoverStale, startPolling, stopPolling };
}

module.exports = { createScrapeJobRunner, initialProgress, GAME_NAMES };
