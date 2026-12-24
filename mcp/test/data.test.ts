// data.ts against the website's own db.js, both over one fake database: the same rows must come out identical, so
// every price and every order the AI sees matches the website.
import assert from "node:assert/strict";
import Module, { createRequire } from "node:module";
import { test } from "node:test";
import { createData } from "../src/data.ts";
import { ELITE, INBLACK, seed, THIRD } from "./fixtures.ts";
import { fakeSupabase, type FakeDb } from "./fakeSupabase.ts";

const require = createRequire(import.meta.url);

/** The website's db.js, loaded with dotenv and supabase-js swapped for stand-ins, talking to `fake`. */
function websiteDb(fake: FakeDb) {
  process.env.SUPABASE_URL = "https://fake.invalid";
  process.env.SUPABASE_KEY = "fake";
  const loader = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
  const original = loader._load;
  loader._load = function (request: string, ...rest: unknown[]) {
    if (request === "dotenv") return { config() {} };
    if (request === "@supabase/supabase-js") return { createClient: () => fake.client };
    return original.call(this, request, ...rest);
  };
  try {
    const path = require.resolve("../../db.js");
    delete require.cache[path];
    return require(path);
  } finally {
    loader._load = original;
  }
}

function both() {
  const fake = fakeSupabase(seed());
  return { fake, db: websiteDb(fake), data: createData(fake.client) };
}

test("snapshots come out exactly as the website's: items, checkout prices, PGR repair, game defaults", async () => {
  const { db, data } = both();
  for (const id of [1, 2, 3, 4, 5, 6, 999]) {
    assert.deepEqual(await data.getSnapshot(id), await db.getSnapshot(id), `snapshot ${id}`);
  }
  // Spot-check what that means: the fee is worked out from the listed price, a legacy total stays, PGR gets its RC.
  const elite = (await data.getSnapshot(2))!;
  const eleven = elite.items.find((i) => i.diamonds === "11")!;
  assert.deepEqual([eleven.listedPrice, eleven.price, eleven.pricePerDiamond], ["0.19", "0.43", "0.039091"]);
  // The region is kept, so a pack for another region's accounts isn't offered as a global one.
  assert.equal(elite.items.find((i) => i.itemName === "Weekly Diamond Pass Indonesia")!.region, "Indonesia");
  assert.ok(!("region" in eleven));
  const legacy = (await data.getSnapshot(6))!;
  assert.equal(legacy.gameId, "130");
  assert.equal(legacy.items[0].price, "0.30");
  const pgr = (await data.getSnapshot(5))!;
  assert.equal(pgr.items[0].diamonds, "60");
  assert.equal(pgr.items[0].pricePerDiamond, (Number(pgr.items[0].price) / 60).toFixed(6));
});

test("several snapshots at once match one by one, in the order asked", async () => {
  const { db, data } = both();
  const batch = await data.getSnapshots([5, 1, 999, 2]);
  assert.deepEqual(batch.map((s) => s.id), [5, 1, 2]);
  for (const snapshot of batch) assert.deepEqual(snapshot, await db.getSnapshot(snapshot.id));
});

test("the website's start seeds the default sellers once: a removed one stays removed", async () => {
  const ids = async (db: any) => (await db.listSellers()).map((s: { sellerId: string }) => s.sellerId).sort();

  const fresh = websiteDb(fakeSupabase({ ...seed(), sellers: [], snapshots: [], scrape_jobs: [] }));
  await fresh.initDb();
  assert.deepEqual(await ids(fresh), [ELITE, "5105106"]);
  await fresh.removeSeller(ELITE);
  await fresh.initDb();
  assert.deepEqual(await ids(fresh), ["5105106"]);

  // Even with everyone removed: the past scrapes show it isn't a first run.
  const { db } = both();
  for (const id of await ids(db)) await db.removeSeller(id);
  await db.initDb();
  assert.deepEqual(await ids(db), []);
});

test("sellers and snapshot lists match, sorted by the time in the label", async () => {
  const { db, data } = both();
  assert.deepEqual(await data.listSellers(), await db.listSellers());
  assert.deepEqual(await data.getSeller(ELITE), await db.getSeller(ELITE));
  assert.equal(await data.getSeller("nope"), await db.getSeller("nope"));
  for (const [seller, game] of [[ELITE, "130"], [ELITE, undefined], [ELITE, "525"], [INBLACK, "130"], [THIRD, undefined]] as const) {
    assert.deepEqual(await data.listSnapshots(seller, game), await db.listSnapshots(seller, game), `${seller} ${game}`);
  }
  assert.deepEqual((await data.listSnapshots(ELITE, "130")).map((s) => s.id), [2, 1, 3]);
});

test("latest snapshots per seller match the website's, in three queries", async () => {
  const { fake, db, data } = both();
  for (const sellers of [undefined, [INBLACK, ELITE], [THIRD, "unknown", ELITE]]) {
    const theirs = await db.listLatestSnapshotsForGame("130", sellers);
    fake.requests = 0;
    const ours = await data.latestSnapshotsForGame("130", sellers);
    assert.ok(fake.requests <= 3, `took ${fake.requests} queries`);
    assert.deepEqual(
      ours.map((o) => ({ sellerId: o.sellerId, sellerName: o.sellerName, snapshotId: o.snapshot.id, snapshotLabel: o.snapshot.label, itemCount: o.snapshot.items.length })),
      theirs.map((t: Record<string, unknown>) => ({ sellerId: t.sellerId, sellerName: t.sellerName, snapshotId: t.snapshotId, snapshotLabel: t.snapshotLabel, itemCount: t.itemCount })),
    );
  }
});

test("scrape jobs: insert, find, update only-if-status, as the website's runner sees them", async () => {
  const ours = both();
  const theirs = both();
  const strip = (job: { finishedAt: string | null } | null) => job && { ...job, updatedAt: "-", finishedAt: job.finishedAt ? "set" : null };
  const input = { sellerIds: [ELITE], gameId: "525", requestedBy: "mcp", progress: { pagesDone: 0, pagesTotal: 0, sellers: [] } };
  const a = await ours.data.insertScrapeJob(input);
  const b = await theirs.db.insertScrapeJob(input);
  assert.deepEqual(a, b);
  assert.equal(a.status, "queued");
  assert.deepEqual(await ours.data.findActiveScrapeJob(), await theirs.db.findActiveScrapeJob());
  assert.deepEqual(await ours.data.latestScrapeJob("130"), await theirs.db.latestScrapeJob("130"));
  assert.deepEqual(await ours.data.getScrapeJob(40), await theirs.db.getScrapeJob(40));
  const stop = { status: "stopped" as const, finishedAt: "2026-11-16T12:00:00.000Z" };
  assert.deepEqual(strip(await ours.data.updateScrapeJob(a.id, stop, { onlyIfStatus: ["queued", "running"] })), strip(await theirs.db.updateScrapeJob(b.id, stop, { onlyIfStatus: ["queued", "running"] })));
  // Already stopped: the conditional update touches nothing.
  assert.equal(await ours.data.updateScrapeJob(a.id, { status: "running" }, { onlyIfStatus: "queued" }), null);
  assert.equal(await theirs.db.updateScrapeJob(b.id, { status: "running" }, { onlyIfStatus: "queued" }), null);
});

test("add, remove, delete write the same rows", async () => {
  const ours = both();
  const theirs = both();
  assert.deepEqual(await ours.data.addSeller("123", "New"), await theirs.db.addSeller("123", "New"));
  assert.deepEqual(await ours.data.addSeller(ELITE, "Renamed"), await theirs.db.addSeller(ELITE, "Renamed"));
  await ours.data.removeSeller(THIRD);
  await theirs.db.removeSeller(THIRD);
  await ours.data.deleteSnapshot(3);
  await theirs.db.deleteSnapshot(3);
  assert.deepEqual(ours.fake.tables.sellers, theirs.fake.tables.sellers);
  assert.deepEqual(ours.fake.tables.snapshots.map((s) => s.id), theirs.fake.tables.snapshots.map((s) => s.id));
});
