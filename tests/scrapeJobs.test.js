const test = require("node:test");
const assert = require("node:assert/strict");
const { createScrapeJobRunner } = require("../scrapeJobs");

// An in-memory stand-in for the scrape_jobs table and the seller list.
function fakeDb({ sellers = [["1", "Alpha"], ["2", "Beta"]] } = {}) {
    const jobs = [];
    const snapshots = [];
    let nextId = 1;
    const clone = (value) => (value ? structuredClone(value) : value);
    const db = {
        jobs,
        snapshots,
        async listSellers() {
            return sellers.map(([sellerId, name]) => ({ sellerId, name }));
        },
        async addSeller(sellerId, name) {
            sellers.push([sellerId, name]);
        },
        async listScrapedSellerIds() {
            return [...new Set(jobs.flatMap((job) => job.sellerIds))];
        },
        async insertScrapeJob({ sellerIds, gameId, requestedBy, progress }) {
            const job = {
                id: nextId++, status: "queued", gameId, sellerIds, progress, requestedBy,
                attempts: 0, error: null, createdAt: new Date().toISOString(), updatedAt: Date.now()
            };
            jobs.push(job);
            return clone(job);
        },
        async getScrapeJob(id) {
            return clone(jobs.find((job) => job.id === id) ?? null);
        },
        async findActiveScrapeJob() {
            return clone(jobs.find((job) => job.status === "queued" || job.status === "running") ?? null);
        },
        async updateScrapeJob(id, patch, { onlyIfStatus } = {}) {
            const job = jobs.find((entry) => entry.id === id);
            if (!job) return null;
            if (onlyIfStatus && ![].concat(onlyIfStatus).includes(job.status)) return null;
            Object.assign(job, structuredClone(patch), { updatedAt: Date.now() });
            return clone(job);
        },
        async claimNextScrapeJob() {
            const job = jobs.find((entry) => entry.status === "queued");
            if (!job) return null;
            job.status = "running";
            job.attempts += 1;
            return clone(job);
        },
        async listStaleScrapeJobs() {
            return jobs.filter((job) => job.status === "running").map(clone);
        },
        async saveSnapshot(sellerId, items, gameId) {
            const saved = { id: 100 + snapshots.length, sellerId, items, gameId };
            snapshots.push(saved);
            return saved;
        },
        async getLatestSnapshotSummary(sellerId, gameId) {
            const latest = snapshots.filter((s) => s.sellerId === sellerId && s.gameId === gameId).at(-1);
            return latest ? { id: latest.id } : null;
        },
        async getSnapshot(id) {
            return clone(snapshots.find((s) => s.id === id) ?? null);
        }
    };
    return db;
}

// Kaleoz: seller 1 has 2 listings of 2 packs, seller 2 has 1 listing.
function fakeKaleoz({ failSeller, pagesFor = { 1: 2, 2: 1 }, onPage, emptySeller } = {}) {
    return {
        async loadSellerContext(sellerId) {
            const listings = Array.from({ length: pagesFor[sellerId] ?? 1 }, (_, i) => ({ url: `l${i + 1}` }));
            return { sellerId, listings, totalPages: listings.length, sellerName: `Store ${sellerId}` };
        },
        async scrapeListing(context, index) {
            const page = index + 1;
            await onPage?.(context.sellerId, page);
            if (context.sellerId === failSeller) throw new Error("Kaleoz said no");
            if (context.sellerId === emptySeller) return [];
            return [{ itemName: `${context.sellerId}:${page} a` }, { itemName: `${context.sellerId}:${page} b` }];
        }
    };
}

const quiet = { error() {} };

test("a job scrapes every seller listing by listing and saves one snapshot each", async () => {
    const db = fakeDb();
    const runner = createScrapeJobRunner({ db, ...fakeKaleoz(), log: quiet, retryWaitMs: 1 });

    const { job, joined } = await runner.start({ gameId: "130" });
    assert.equal(joined, false);
    await runner.drain();

    const done = await db.getScrapeJob(job.id);
    assert.equal(done.status, "done");
    assert.equal(done.error, null);
    assert.equal(done.progress.pagesTotal, 3);
    assert.equal(done.progress.pagesDone, 3);
    assert.deepEqual(
        done.progress.sellers.map((entry) => [entry.sellerId, entry.status, entry.items, entry.totalPages]),
        [["1", "done", 4, 2], ["2", "done", 2, 1]]
    );
    assert.equal(db.snapshots.length, 2);
    assert.equal(db.snapshots[0].items.length, 4);
    assert.ok(done.finishedAt);
});

test("selected sellers scrape only those, and unknown sellers are refused", async () => {
    const db = fakeDb();
    const runner = createScrapeJobRunner({ db, ...fakeKaleoz(), log: quiet, retryWaitMs: 1 });

    const { job } = await runner.start({ gameId: "130", sellerIds: ["2"] });
    await runner.drain();
    assert.deepEqual((await db.getScrapeJob(job.id)).sellerIds, ["2"]);
    assert.deepEqual(db.snapshots.map((snapshot) => snapshot.sellerId), ["2"]);

    await assert.rejects(runner.start({ sellerIds: ["999"] }), /Not a followed seller: 999/);
});

test("asking while a job is active joins it instead of starting another", async () => {
    const db = fakeDb();
    const runner = createScrapeJobRunner({ db, ...fakeKaleoz(), log: quiet, retryWaitMs: 1 });
    // Keep the first job queued: don't let the runner pick it up yet.
    runner.kick = () => {};
    const first = await db.insertScrapeJob({ sellerIds: ["1"], gameId: "130", progress: {} });
    const second = await runner.start({ gameId: "130" });
    assert.equal(second.joined, true);
    assert.equal(second.job.id, first.id);
    assert.equal(db.jobs.length, 1);
});

test("a seller whose listings keep failing is marked failed; the others still save", async () => {
    const db = fakeDb();
    const runner = createScrapeJobRunner({ db, ...fakeKaleoz({ failSeller: "1" }), log: quiet, retryWaitMs: 1 });

    const { job } = await runner.start({ gameId: "130" });
    await runner.drain();

    const done = await db.getScrapeJob(job.id);
    assert.equal(done.status, "done");
    assert.equal(done.error, "1 of 2 sellers failed.");
    assert.equal(done.progress.sellers[0].status, "failed");
    assert.match(done.progress.sellers[0].error, /Kaleoz said no/);
    assert.equal(done.progress.sellers[1].status, "done");
    assert.deepEqual(db.snapshots.map((snapshot) => snapshot.sellerId), ["2"]);
});

test("stopping a running job halts it before the next listing and saves nothing more", async () => {
    const db = fakeDb();
    let runner;
    const kaleoz = fakeKaleoz({
        onPage: async (sellerId, page) => {
            // Stop arrives (from the website or an AI) while seller 1, listing 1 loads.
            if (sellerId === "1" && page === 1) await runner.stop(db.jobs[0].id);
        }
    });
    runner = createScrapeJobRunner({ db, ...kaleoz, log: quiet, retryWaitMs: 1 });

    const { job } = await runner.start({ gameId: "130" });
    await runner.drain();

    const stopped = await db.getScrapeJob(job.id);
    assert.equal(stopped.status, "stopped");
    assert.equal(db.snapshots.length, 0);
    assert.ok(stopped.progress.sellers.every((entry) => entry.status === "stopped"));
});

test("a job orphaned by a restart is queued again once, then given up", async () => {
    const db = fakeDb();
    const runner = createScrapeJobRunner({ db, ...fakeKaleoz(), log: quiet, retryWaitMs: 1 });
    const job = await db.insertScrapeJob({ sellerIds: ["1"], gameId: "130", progress: {} });

    Object.assign(db.jobs[0], { status: "running", attempts: 1 });
    await runner.recoverStale();
    assert.equal((await db.getScrapeJob(job.id)).status, "queued");

    Object.assign(db.jobs[0], { status: "running", attempts: 2 });
    await runner.recoverStale();
    const given = await db.getScrapeJob(job.id);
    assert.equal(given.status, "failed");
    assert.match(given.error, /restarted/);
});

test("a seller who sold the game before but lists nothing now gets an empty snapshot; one who never did gets none", async () => {
    const db = fakeDb();
    db.snapshots.push({ id: 50, sellerId: "1", gameId: "130", items: [{ itemName: "old" }] });
    const runner = createScrapeJobRunner({ db, ...fakeKaleoz({ emptySeller: "1" }), log: quiet, retryWaitMs: 1 });

    const { job } = await runner.start({ gameId: "130" });
    await runner.drain();
    let done = await db.getScrapeJob(job.id);
    assert.equal(done.progress.sellers[0].status, "empty");
    assert.deepEqual(db.snapshots.at(-2), { id: 101, sellerId: "1", items: [], gameId: "130" });

    // Scraped again, still empty: its latest is already empty, so nothing more is saved.
    const count = db.snapshots.length;
    const again = await runner.start({ gameId: "130", sellerIds: ["1"] });
    await runner.drain();
    done = await db.getScrapeJob(again.job.id);
    assert.equal(done.progress.sellers[0].status, "empty");
    assert.equal(done.progress.sellers[0].snapshotId, null);
    assert.equal(db.snapshots.length, count);
});

test("a scrape of everyone follows the marketplace's new sellers and scrapes them; a removed one stays removed", async () => {
    const db = fakeDb();
    await db.insertScrapeJob({ sellerIds: ["1", "2", "7"], gameId: "130", progress: {} });
    db.jobs[0].status = "done"; // Seller 7 was scraped once and has been removed since.
    const discoverSellers = async () => ["2", "7", "9"];
    const runner = createScrapeJobRunner({ db, ...fakeKaleoz(), discoverSellers, log: quiet, retryWaitMs: 1 });

    const { job } = await runner.start({ gameId: "130" });
    await runner.drain();
    const done = await db.getScrapeJob(job.id);
    assert.deepEqual(
        done.progress.sellers.map((entry) => [entry.sellerId, entry.name, entry.status, entry.isNew ?? false]),
        [["1", "Alpha", "done", false], ["2", "Beta", "done", false], ["9", "Store 9", "done", true]]
    );
    assert.deepEqual(done.sellerIds, ["1", "2", "9"]);
    assert.deepEqual((await db.listSellers()).map((seller) => seller.sellerId), ["1", "2", "9"]);
    assert.ok(db.snapshots.some((snapshot) => snapshot.sellerId === "9"));
});

test("a scrape of chosen sellers looks for no others, and trouble finding sellers doesn't stop a scrape", async () => {
    const db = fakeDb();
    let looked = 0;
    const discoverSellers = async () => {
        looked += 1;
        throw new Error("the marketplace changed");
    };
    const runner = createScrapeJobRunner({ db, ...fakeKaleoz(), discoverSellers, log: quiet, retryWaitMs: 1 });

    await runner.start({ gameId: "130", sellerIds: ["2"] });
    await runner.drain();
    assert.equal(looked, 0);

    const { job } = await runner.start({ gameId: "130" });
    await runner.drain();
    const done = await db.getScrapeJob(job.id);
    assert.equal(looked, 2);
    assert.equal(done.status, "done");
    assert.equal(done.progress.discoveryError, "the marketplace changed");
    assert.ok(done.progress.sellers.every((entry) => entry.status === "done"));
});

test("a closed store's old offers stop being its latest, and the scrape says it's closed", async () => {
    const db = fakeDb();
    db.snapshots.push({ id: 50, sellerId: "1", gameId: "130", items: [{ itemName: "old" }] });
    const kaleoz = fakeKaleoz();
    const loadSellerContext = async (sellerId) =>
        sellerId === "1"
            ? { sellerId, sellerName: "Alpha", listings: [], totalPages: 0, closed: true }
            : kaleoz.loadSellerContext(sellerId);
    const runner = createScrapeJobRunner({ db, ...kaleoz, loadSellerContext, log: quiet, retryWaitMs: 1 });

    const { job } = await runner.start({ gameId: "130" });
    await runner.drain();
    const [closed, open] = (await db.getScrapeJob(job.id)).progress.sellers;
    assert.deepEqual([closed.status, closed.closed, open.status, open.closed], ["empty", true, "done", undefined]);
    assert.deepEqual(db.snapshots.find((snapshot) => snapshot.id === closed.snapshotId).items, []);
});
