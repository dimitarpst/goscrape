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
        }
    };
    return db;
}

// Kaleoz: seller 1 has 2 pages of 2 packs, seller 2 has 1 page.
function fakeKaleoz({ failSeller, pagesFor = { 1: 2, 2: 1 }, onPage } = {}) {
    return {
        async loadSellerContext(sellerId) {
            return { cookies: "c", totalPages: pagesFor[sellerId] ?? 1, sellerName: `Store ${sellerId}` };
        },
        async fetchFilteredStorePage(sellerId, gameId, page) {
            await onPage?.(sellerId, page);
            if (sellerId === failSeller) throw new Error("Kaleoz said no");
            return `${sellerId}:${page}`;
        },
        extractData(html) {
            return [{ itemName: `${html} a` }, { itemName: `${html} b` }];
        }
    };
}

const quiet = { error() {} };

test("a job scrapes every seller page by page and saves one snapshot each", async () => {
    const db = fakeDb();
    const runner = createScrapeJobRunner({ db, ...fakeKaleoz(), log: quiet });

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
    const runner = createScrapeJobRunner({ db, ...fakeKaleoz(), log: quiet });

    const { job } = await runner.start({ gameId: "130", sellerIds: ["2"] });
    await runner.drain();
    assert.deepEqual((await db.getScrapeJob(job.id)).sellerIds, ["2"]);
    assert.deepEqual(db.snapshots.map((snapshot) => snapshot.sellerId), ["2"]);

    await assert.rejects(runner.start({ sellerIds: ["999"] }), /Not a followed seller: 999/);
});

test("asking while a job is active joins it instead of starting another", async () => {
    const db = fakeDb();
    const runner = createScrapeJobRunner({ db, ...fakeKaleoz(), log: quiet });
    // Keep the first job queued: don't let the runner pick it up yet.
    runner.kick = () => {};
    const first = await db.insertScrapeJob({ sellerIds: ["1"], gameId: "130", progress: {} });
    const second = await runner.start({ gameId: "130" });
    assert.equal(second.joined, true);
    assert.equal(second.job.id, first.id);
    assert.equal(db.jobs.length, 1);
});

test("a seller whose pages keep failing is marked failed; the others still save", async () => {
    const db = fakeDb();
    const runner = createScrapeJobRunner({ db, ...fakeKaleoz({ failSeller: "1" }), log: quiet });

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

test("stopping a running job halts it before the next page and saves nothing more", async () => {
    const db = fakeDb();
    let runner;
    const kaleoz = fakeKaleoz({
        onPage: async (sellerId, page) => {
            // Stop arrives (from the website or an AI) while seller 1, page 1 loads.
            if (sellerId === "1" && page === 1) await runner.stop(db.jobs[0].id);
        }
    });
    runner = createScrapeJobRunner({ db, ...kaleoz, log: quiet });

    const { job } = await runner.start({ gameId: "130" });
    await runner.drain();

    const stopped = await db.getScrapeJob(job.id);
    assert.equal(stopped.status, "stopped");
    assert.equal(db.snapshots.length, 0);
    assert.ok(stopped.progress.sellers.every((entry) => entry.status === "stopped"));
});

test("a job orphaned by a restart is queued again once, then given up", async () => {
    const db = fakeDb();
    const runner = createScrapeJobRunner({ db, ...fakeKaleoz(), log: quiet });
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
