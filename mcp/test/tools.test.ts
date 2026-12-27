// The tools against a fake database: what the AI gets back, the scrape rules (one job at a time, followed sellers
// only), and the budget and target maths.
import assert from "node:assert/strict";
import { test } from "node:test";
import { initialProgress } from "../../scrapeJobs.js";
import { createData } from "../src/data.ts";
import { createTools, offerName, storeUrl, ToolError, withoutImages } from "../src/tools.ts";
import { ELITE, INBLACK, seed, THIRD } from "./fixtures.ts";
import { fakeSupabase } from "./fakeSupabase.ts";

const NOW = Date.parse("2026-11-16T12:00:00.000Z");
/** For results that are one of several shapes: the assertions check them at run time. */
type Loose = Record<string, any>;

function setup(tables = seed()) {
  const fake = fakeSupabase(tables);
  const clock = { now: NOW };
  const wakes: string[] = [];
  const storeNames: Record<string, string | null> = { "123": "Fresh Store" };
  const tools = createTools({
    data: createData(fake.client),
    siteUrl: "https://scrape.govrse.app",
    wakeRender: () => wakes.push("wake"),
    fetchSellerName: async (id) => storeNames[id] ?? null,
    now: () => clock.now,
  });
  return { fake, tools, wakes, clock };
}

/** Every object that names an item must carry a link, and nothing may carry a picture. */
function assertLinkedAndNoImages(result: unknown, where: string) {
  assert.ok(!JSON.stringify(result).includes("imageUrl"), `${where}: no imageUrl`);
  const walk = (value: unknown, path: string) => {
    if (Array.isArray(value)) return value.forEach((v, i) => walk(v, `${path}[${i}]`));
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    if ("itemName" in record) assert.match(String(record.listingUrl), /^https:\/\/www\.kaleoz\.com\//, `${where}: ${path} has a listingUrl`);
    for (const [key, v] of Object.entries(record)) walk(v, `${path}.${key}`);
  };
  walk(result, where);
}

test("read tools: links on every offer, never a picture", async () => {
  const { tools } = setup();
  const results = {
    overview: await tools.get_overview(),
    sellers: await tools.list_sellers(),
    snapshots: await tools.list_snapshots({ sellerId: ELITE }),
    snapshot: await tools.get_snapshot({ snapshotId: 2, topDeals: 30 }),
    compare: await tools.compare_snapshots({ sellerId: ELITE, allPacks: true }),
    best: await tools.best_value({}),
    purchase: await tools.compare_purchase_options({ strategies: [{ packs: [514] }, { packs: [257, 257] }] }),
    budget: await tools.best_for_budget({ budget: 20 }),
    target: await tools.best_for_target({ diamonds: 600 }),
    history: await tools.price_history({ sellerId: ELITE, quantity: 86 }),
  };
  for (const [name, result] of Object.entries(results)) assertLinkedAndNoImages(result, name);
});

test("withoutImages strips imageUrl at any depth", () => {
  assert.deepEqual(withoutImages({ a: [{ imageUrl: "x", b: { imageUrl: "y", c: 1 } }], imageUrl: "z" }), { a: [{ b: { c: 1 } }] });
});

test("get_overview: sellers with their latest snapshot per game, and the last scrape", async () => {
  const { tools } = setup();
  const overview = await tools.get_overview();
  assert.equal(overview.sellerCount, 3);
  const elite = overview.sellers.find((s) => s.sellerId === ELITE)!;
  assert.deepEqual(elite.games.map((g) => [g.gameId, g.snapshotCount, g.latestSnapshot.snapshotId]), [["525", 1, 5], ["130", 3, 2]]);
  assert.equal(elite.lastScrape?.snapshotId, 5);
  assert.equal(elite.storeUrl, storeUrl(ELITE));
  assert.equal(elite.appUrl, `https://scrape.govrse.app/seller/${ELITE}`);
  assert.deepEqual(overview.sellers.find((s) => s.sellerId === INBLACK)!.games.map((g) => [g.gameId, g.snapshotCount]), [["130", 2]], "a snapshot without a game counts as Mobile Legends");
  assert.equal(overview.sellers.find((s) => s.sellerId === THIRD)!.lastScrape, null);
  assert.equal(overview.scrape.active, null);
  assert.equal("last" in overview.scrape && overview.scrape.last?.jobId, 40);
});

test("get_snapshot: best € per diamond first, the latest by label when only a seller is given", async () => {
  const { tools } = setup();
  const byId = await tools.get_snapshot({ snapshotId: 2, topDeals: 30 });
  const ppds = byId.topDeals.map((d) => d.pricePerDiamond!);
  assert.deepEqual(ppds, [...ppds].sort((a, b) => a - b));
  assert.equal(byId.topDeals[0].quantity, 220, "the Weekly Diamond Pass, counted as 220, tops it");
  const noLink = byId.topDeals.find((d) => d.itemName === "Mobile Legends 86 Diamonds (GL)")!;
  assert.deepEqual([noLink.listingUrl, "linkIsStorePage" in noLink && noLink.linkIsStorePage], [storeUrl(ELITE), true]);
  // The pack to lead with arrives at once and isn't a huge one, even when the list is cut before it.
  const short = await tools.get_snapshot({ snapshotId: 2, topDeals: 1 });
  assert.deepEqual([short.topDeals.length, short.topDeals[0].weeklyPass, short.bestOverall!.quantity], [1, true, 514]);
  assert.equal(byId.itemCount, 9);
  // Snapshot 3 was saved last but scraped first: the label wins, as on the website.
  assert.equal((await tools.get_snapshot({ sellerId: ELITE })).snapshotId, 2);
  assert.equal((await tools.get_snapshot({ sellerId: ELITE, gameId: "525" })).snapshotId, 5);
  await assert.rejects(tools.get_snapshot({ snapshotId: 999 }), ToolError);
  await assert.rejects(tools.get_snapshot({ sellerId: THIRD }), /no Mobile Legends: Bang Bang snapshots/);
  await assert.rejects(tools.get_snapshot({}), /Pass snapshotId/);

  // Country-only offers stay out unless asked for.
  assert.ok(!byId.topDeals.some((d) => /INDONESIA/i.test(d.itemName)), "by its name, or by the region saved with it");
  assert.equal(byId.hiddenRegional, 2);
  assert.match(byId.notes!.join(" "), /includeRegional/);
  const all = await tools.get_snapshot({ snapshotId: 2, topDeals: 30, includeRegional: true });
  assert.ok(all.topDeals.some((d) => /INDONESIA ONLY/.test(d.itemName)));
  assert.equal("hiddenRegional" in all, false);
});

test("compare_snapshots: then and now per pack, the change in € per diamond, new packs", async () => {
  const { tools } = setup();
  const result = await tools.compare_snapshots({ sellerId: ELITE });
  assert.deepEqual([result.then.snapshotId, result.now.snapshotId], [1, 2]);
  const pricier = result.pricier[0];
  assert.equal(pricier.quantity, 56);
  assert.deepEqual([pricier.then.price, pricier.now.price], [1.22, 1.27]);
  assert.equal(pricier.pricePerDiamondChangePct, Number((((1.27 / 56 - 1.22 / 56) / (1.22 / 56)) * 100).toFixed(2)));
  assert.ok(result.cheaper.every((r) => r.pricePerDiamondChangePct! < 0));
  assert.equal(result.summary.unchanged, 1, "172 stayed the same");
  assert.deepEqual(result.newPacks.map((p) => p.quantity).sort((a, b) => a! - b!), [220, 2195]);
  assert.deepEqual(result.gonePacks, []);
  assert.equal(result.appUrl, `https://scrape.govrse.app/seller/${ELITE}/compare?gameId=130&then=1&now=2`);
  const swapped = await tools.compare_snapshots({ thenSnapshotId: 2, nowSnapshotId: 1 });
  assert.match(swapped.notes!.join(" "), /swap them/);
  await assert.rejects(tools.compare_snapshots({ thenSnapshotId: 1 }), /Pass thenSnapshotId and nowSnapshotId/);
  await assert.rejects(tools.compare_snapshots({ sellerId: INBLACK }), /comparing needs two/);
});

test("best_value: cheapest overall and per pack across sellers, with the website's market filters", async () => {
  const { tools } = setup();
  const result = await tools.best_value({});
  assert.ok("perPack" in result);
  assert.deepEqual(result.sellers.map((s) => s.sellerId), [ELITE, INBLACK]);
  // The Weekly Diamond Pass has the best € per diamond, but its diamonds come over 7 days: it's listed apart.
  assert.deepEqual([result.bestOverall?.quantity, result.bestOverall?.seller], [514, "Elitedias"]);
  assert.equal(result.bestOverall, result.topDeals[0]);
  assert.ok(result.topDeals.every((d) => !("weeklyPass" in d)), "no pass among the top deals");
  assert.deepEqual(result.weeklyPasses.map((p) => [p.seller, p.quantity, p.weeklyPass]), [["Elitedias", 220, true]]);
  assert.match(result.notes!.join(" "), /arrive over 7 days/);
  assert.equal(result.perPack.find((p) => p.quantity === 220)!.best.weeklyPass, true);
  assert.deepEqual(result.perPack.map((p) => p.quantity), [11, 56, 86, 172, 220, 257, 514], "no regional listing, nothing over 2000");
  assert.deepEqual(result.bundles, []);
  const eleven = result.perPack.find((p) => p.quantity === 11)!;
  assert.equal(eleven.best.seller, "InblackmTH");
  assert.equal(eleven.others[0].seller, "Elitedias");
  assert.equal(result.perPack.find((p) => p.quantity === 86)!.best.seller, "InblackmTH");
  assert.deepEqual(result.packsWon.map((w) => [w.seller, w.packsWon]).sort(), [["Elitedias", 2], ["InblackmTH", 2]]);
  assert.equal(result.appUrl, `https://scrape.govrse.app/market?gameId=130&sellers=${ELITE},${INBLACK}`);
  // Without the filters the Indonesia-only 86 pack wins for Elitedias.
  const unfiltered = await tools.best_value({ applyMlFilters: false });
  assert.ok("perPack" in unfiltered);
  assert.equal(unfiltered.perPack.find((p) => p.quantity === 86)!.best.itemName, "Mobile Legends 86 Diamonds INDONESIA ONLY");
  const none = await tools.best_value({ sellerIds: [THIRD] });
  assert.deepEqual(["message" in none, none.missing], [true, [THIRD]]);
});

test("offerName: one name for a bundle however a seller words it (real Kaleoz names, 17 Nov 2026)", () => {
  for (const [name, expected] of [
    ["Weekly Elite Bundle Mobile Legend - Global (NO MY,SG,PH,ID)", "Weekly Elite Bundle"],
    ["WEEKLY ELITE BUNDLE MOBILE LEGEND", "Weekly Elite Bundle"],
    ["Weekly Elite Bundle -SERVER", "Weekly Elite Bundle"],
    ["Monthly Epic Bundle Mobile Legend - Global (NO MY,SG,PH,ID)", "Monthly Epic Bundle"],
    ["MONTHLY EPIC BUNDLE MOBILE LEGEND", "Monthly Epic Bundle"],
    ["Super Value Pass - Mobile Legend - Global", "Super Value Pass"],
    ["5 RAINBOW CARDS (RC) PUNISHING GRAY RAVEN (ALL SERVER GLOBAL) OPEN 24 HOURS!!", "5 Rainbow Cards Punishing Gray Raven"],
  ]) {
    assert.equal(offerName(name), expected, name);
  }
});

test("best_value: bundles without a diamond count are matched across sellers by name and compared by price", async () => {
  const tables = seed();
  const bundle = (itemName: string, price: string) => ({
    itemName,
    listingUrl: `https://www.kaleoz.com/item/${encodeURIComponent(itemName)}`,
    price,
    diamonds: "N/A",
    pricePerDiamond: "N/A",
    page: 1,
  });
  const elite = tables.snapshots.find((s) => s.id === 2)!;
  const inblack = tables.snapshots.find((s) => s.id === 4)!;
  elite.items_json = [...elite.items_json, bundle("Weekly Elite Bundle Mobile Legend - Global (NO MY,SG,PH,ID)", "1.05")] as typeof elite.items_json;
  inblack.items_json = [
    ...inblack.items_json,
    bundle("WEEKLY ELITE BUNDLE MOBILE LEGEND", "0.95"),
    bundle("Monthly Epic Bundle -SERVER", "4.40"),
  ] as typeof inblack.items_json;
  const { tools } = setup(tables);
  const result = await tools.best_value({});
  assert.ok("bundles" in result);
  assert.deepEqual(
    result.bundles.map((b) => [b.name, b.sellerCount, b.best.seller, b.best.price, b.others.map((o) => [o.seller, o.price])]),
    [
      ["Monthly Epic Bundle", 1, "InblackmTH", 4.4, []],
      ["Weekly Elite Bundle", 2, "InblackmTH", 0.95, [["Elitedias", 1.05]]],
    ],
  );
  assert.ok(result.perPack.every((p) => typeof p.quantity === "number"), "no bundle key in place of a pack size");
  assert.ok(result.topDeals.every((d) => typeof d.quantity === "number"));
});

test("compare_purchase_options: the website's calculation, with a link on every pack", async () => {
  const { tools } = setup();
  const result = await tools.compare_purchase_options({ strategies: [{ label: "one 514", packs: [514] }, { packs: [257, 257] }] });
  const [single, split] = result.strategies;
  assert.deepEqual([single.cheapest?.sellerId, single.cheapest?.totalPrice], [ELITE, "8.49"]);
  assert.deepEqual([split.cheapest?.sellerId, split.cheapest?.totalPrice], [INBLACK, "9.20"]);
  assert.deepEqual(split.unavailableOn, [{ sellerId: ELITE, seller: "Elitedias" }]);
  assert.equal((result.recommendation as { winningStrategy: string }).winningStrategy, "one 514");
  assert.equal(single.cheapest?.breakdown[0].listingUrl, "https://www.kaleoz.com/item/Mobile%20Legends%20514%20Diamonds%20(GL)");
  await assert.rejects(tools.compare_purchase_options({ sellerIds: [THIRD], strategies: [{ packs: [11] }] }), /No snapshots/);
});

// The packs the planners may use from the fixture's latest snapshots (global, ≤ 2000, no pass), as [diamonds, cents].
const ELITE_PACKS: [number, number][] = [[11, 43], [56, 127], [86, 164], [172, 326], [514, 849]];
const INBLACK_PACKS: [number, number][] = [[11, 30], [56, 130], [86, 160], [257, 460], [514, 940]];

function brute(packs: [number, number][], fits: (q: number, c: number) => boolean, better: (a: number[], b: number[]) => boolean, keep: (q: number) => boolean) {
  let best: number[] | null = null;
  const walk = (i: number, q: number, c: number) => {
    if (i === packs.length) {
      if (keep(q) && q > 0 && (!best || better([q, c], best))) best = [q, c];
      return;
    }
    for (let k = 0; fits(q + k * packs[i][0], c + k * packs[i][1]); k++) walk(i + 1, q + k * packs[i][0], c + k * packs[i][1]);
  };
  walk(0, 0, 0);
  return best as number[] | null;
}
const bruteBudget = (packs: [number, number][], cents: number) =>
  brute(packs, (_q, c) => c <= cents, (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] < b[1]), () => true);
const bruteTarget = (packs: [number, number][], target: number) =>
  brute(packs, (q) => q < target + 514, (a, b) => a[1] < b[1] || (a[1] === b[1] && a[0] > b[0]), (q) => q >= target);

test("best_for_budget: exact, mixing sellers, and the best single seller", async () => {
  const { tools } = setup();
  for (const budget of [0.3, 1, 3, 7.77, 20]) {
    const cents = Math.round(budget * 100);
    const result = await tools.best_for_budget({ budget });
    const mixed = bruteBudget([...ELITE_PACKS, ...INBLACK_PACKS], cents)!;
    assert.deepEqual([result.best?.diamonds, Math.round(result.best!.totalPrice * 100)], mixed, `€${budget} mixed`);
    const bestSingle = [bruteBudget(ELITE_PACKS, cents), bruteBudget(INBLACK_PACKS, cents)].filter(Boolean).sort((a, b) => b![0] - a![0] || a![1] - b![1])[0]!;
    assert.deepEqual([result.bestFromOneSeller?.diamonds, Math.round(result.bestFromOneSeller!.totalPrice * 100)], bestSingle, `€${budget} one seller`);
    assert.equal(result.bestFromOneSeller?.sellers.length, 1);
    assert.ok(result.best!.leftover! >= 0);
    const packs = result.best!.packs;
    assert.equal(packs.reduce((sum, p) => sum + p.count * p.quantity, 0), result.best!.diamonds);
  }
  const passNote = (await tools.best_for_budget({ budget: 3 })).notes.join(" ");
  assert.match(passNote, /Weekly Diamond Pass is left out/);
  const withPass = await tools.best_for_budget({ budget: 3, includeWeeklyPass: true });
  assert.ok(withPass.best!.packs.some((p) => p.quantity === 220));
  assert.ok(withPass.best!.diamonds > (await tools.best_for_budget({ budget: 3 })).best!.diamonds);
  const tooSmall = await tools.best_for_budget({ budget: 0.1 });
  assert.equal(tooSmall.best, null);
  assert.match(String(tooSmall.message), /cheapest pack costs €0\.30/);
  await assert.rejects(tools.best_for_budget({ budget: 5000 }), ToolError);
  await assert.rejects(tools.best_for_budget({ budget: 5, sellerIds: [THIRD] }), /Start one with scrape/);
});

test("the Weekly Diamond Pass is left out of plans however a seller words it", async () => {
  for (const name of ["WEEKLY DIAMONDS PASS MOBILE LEGEND", "WEEKLY PASS DIAMONDS (GL)"]) {
    const tables = seed();
    const latest = tables.snapshots.find((s) => s.id === 2)!;
    latest.items_json = latest.items_json.map((i) => (/weekly/i.test(i.itemName) ? { ...i, itemName: name } : i));
    const { tools } = setup(tables);
    const without = await tools.best_for_budget({ budget: 3 });
    assert.match(without.notes.join(" "), /Weekly Diamond Pass is left out/, name);
    assert.ok(!without.best!.packs.some((p) => p.quantity === 220), name);
    const withPass = await tools.best_for_budget({ budget: 3, includeWeeklyPass: true });
    assert.ok(withPass.best!.packs.some((p) => p.quantity === 220), name);
  }
});

test("best_for_target: the cheapest way to at least N diamonds, exact", async () => {
  const { tools } = setup();
  for (const diamonds of [1, 100, 257, 600]) {
    const result = await tools.best_for_target({ diamonds });
    const mixed = bruteTarget([...ELITE_PACKS, ...INBLACK_PACKS], diamonds)!;
    assert.deepEqual([result.best?.diamonds, Math.round(result.best!.totalPrice * 100)], mixed, `${diamonds} mixed`);
    const single = [bruteTarget(ELITE_PACKS, diamonds), bruteTarget(INBLACK_PACKS, diamonds)].sort((a, b) => a![1] - b![1] || b![0] - a![0])[0]!;
    assert.deepEqual([result.bestFromOneSeller?.diamonds, Math.round(result.bestFromOneSeller!.totalPrice * 100)], single, `${diamonds} one seller`);
    assert.ok(result.best!.diamonds >= diamonds);
  }
  await assert.rejects(tools.best_for_target({ diamonds: 1_000_000 }), ToolError);
});

test("price_history: € per diamond of one pack over a seller's snapshots, oldest first", async () => {
  const { tools } = setup();
  const result = await tools.price_history({ sellerId: ELITE, quantity: 86 });
  assert.ok("summary" in result);
  assert.deepEqual(result.points.map((p) => p.snapshotId), [3, 1, 2]);
  assert.ok(result.points.every((p) => p.available));
  const [first, , last] = result.points as { pricePerDiamond: number; itemName: string }[];
  assert.equal(last.itemName, "Mobile Legends 86 Diamonds (GL)", "the Indonesia-only listing isn't counted");
  assert.equal(result.summary.changeSinceFirstPct, Number((((last.pricePerDiamond - first.pricePerDiamond) / first.pricePerDiamond) * 100).toFixed(2)));
  assert.equal(result.summary.lowest.snapshotId, 2);
  const missing = await tools.price_history({ sellerId: ELITE, quantity: 999 });
  assert.match(String("message" in missing && missing.message), /Pack sizes in the latest: 11, 56, 86, 172, 220, 514/);
  await assert.rejects(tools.price_history({ sellerId: THIRD, quantity: 86 }), /no Mobile Legends: Bang Bang snapshots/);
});

test("scrape: queues a job like the website's start(), with initialProgress, and wakes Render", async () => {
  const { tools, fake, wakes } = setup();
  const started = (await tools.scrape({})) as Loose;
  assert.equal(started.started, true);
  assert.equal(started.status, "queued");
  assert.equal(started.gameId, "130");
  const row = fake.tables.scrape_jobs.find((j) => j.id === started.jobId)!;
  assert.equal(row.requested_by, "mcp");
  assert.deepEqual(row.seller_ids, [ELITE, INBLACK, THIRD]);
  assert.deepEqual(row.progress, initialProgress([ELITE, INBLACK, THIRD], new Map([[ELITE, "Elitedias"], [INBLACK, "InblackmTH"], [THIRD, "Third"]])));
  assert.deepEqual(wakes, ["wake"]);
  assert.match(started.expected, /minute/);
  assert.match(started.next, new RegExp(`jobId ${started.jobId}`));

  // One job at a time: asking again joins it, and creates nothing.
  const joined = await tools.scrape({ sellers: [INBLACK], game: "525" });
  assert.deepEqual([joined.started, joined.joined, joined.jobId], [false, true, started.jobId]);
  assert.equal(fake.tables.scrape_jobs.length, 2);
  assert.deepEqual(wakes, ["wake", "wake"], "joining a queued job pings Render again");
});

test("scrape: only followed sellers, de-duplicated, ids as numbers too", async () => {
  const { tools, fake } = setup();
  await assert.rejects(tools.scrape({ sellers: [ELITE, "999"] }), /Not a followed seller: 999\. Add it first/);
  assert.equal(fake.tables.scrape_jobs.length, 1, "nothing queued");
  const started = await tools.scrape({ sellers: [INBLACK, Number(INBLACK), ` ${INBLACK} `], game: "525" });
  assert.deepEqual(fake.tables.scrape_jobs.find((j) => j.id === started.jobId)!.seller_ids, [INBLACK]);
  assert.equal(started.gameId, "525");
  const empty = setup({ ...seed(), sellers: [], scrape_jobs: [] });
  await assert.rejects(empty.tools.scrape({ sellers: "all" }), /No sellers to scrape/);
});

test("scrape_status: by id, the running one, else the last; hints say what's next", async () => {
  const { tools, wakes, clock, fake } = setup();
  const last = (await tools.scrape_status({})) as Loose;
  assert.equal(last.jobId, 40);
  assert.match(String(last.hint), /Finished: 1 of 2 sellers saved, 1 failed/);
  assert.equal(last.sellers[1].progress, "failed: timeout");
  assert.deepEqual(wakes, []);
  const { jobId } = await tools.scrape({ sellers: [ELITE] });
  const createdAt = Date.parse(fake.tables.scrape_jobs.find((j) => j.id === jobId)!.created_at);
  clock.now = createdAt + 20_000;
  assert.match(String(((await tools.scrape_status({})) as Loose).hint), /Queued 20 s ago/);
  clock.now = createdAt + 120_000;
  assert.match(String(((await tools.scrape_status({ jobId })) as Loose).hint), /Still queued after 120 s/);
  assert.equal(wakes.length, 3, "each look at a queued job pings Render");
  const data = createData(fake.client);
  await data.updateScrapeJob(jobId, {
    status: "running",
    progress: { pagesDone: 2, pagesTotal: 4, sellers: [{ sellerId: ELITE, name: "Elitedias", status: "scraping", page: 2, totalPages: 4, items: 15, snapshotId: null, error: null }] },
  });
  const running = (await tools.scrape_status({})) as Loose;
  assert.equal(running.percent, 50);
  assert.match(String(running.hint), /Now: Elitedias, page 2 of 4, 15 listings so far/);
  await assert.rejects(tools.scrape_status({ jobId: 12345 }), /No scrape job 12345/);
});

test("stop_scrape: stops a queued or running job once", async () => {
  const { tools } = setup();
  const { jobId } = await tools.scrape({});
  const stopped = await tools.stop_scrape({ jobId });
  assert.deepEqual([stopped.stopped, stopped.status], [true, "stopped"]);
  assert.ok(stopped.finishedAt);
  const again = await tools.stop_scrape({ jobId });
  assert.equal(again.stopped, false);
  assert.match(again.message, /already stopped/);
  assert.equal((await tools.stop_scrape({ jobId: 40 })).stopped, false, "a finished job stays finished");
  await assert.rejects(tools.stop_scrape({ jobId: 4242 }), /No scrape job 4242/);
});

test("add_seller: the store's name from Kaleoz, a given name, or a fallback", async () => {
  const { tools, fake } = setup();
  const fresh = await tools.add_seller({ sellerId: 123 });
  assert.deepEqual([fresh.added, fresh.seller.name, fresh.nameFrom], [true, "Fresh Store", "kaleoz"]);
  assert.match(fresh.message, /scrape with sellers \["123"\]/);
  const unknown = await tools.add_seller({ sellerId: "456" });
  assert.deepEqual([unknown.seller.name, unknown.nameFrom], ["Seller 456", "fallback"]);
  assert.match(unknown.message, /pass name to set it/);
  const named = await tools.add_seller({ sellerId: "456", name: "  Nice Store " });
  assert.deepEqual([named.added, named.seller.name, named.nameFrom], [false, "Nice Store", "given"]);
  const kept = await tools.add_seller({ sellerId: ELITE });
  assert.deepEqual([kept.added, kept.seller.name, kept.nameFrom], [false, "Elitedias", "unchanged"], "a failed lookup doesn't rename a seller");
  assert.equal(fake.tables.sellers.length, 5);
  await assert.rejects(tools.add_seller({ sellerId: "https://www.kaleoz.com/seller/1" }), /is a number/);
});

test("remove_seller and delete_snapshot", async () => {
  const { tools, fake } = setup();
  const removed = await tools.remove_seller({ sellerId: THIRD });
  assert.deepEqual([removed.removed.name, removed.deletedSnapshots], ["Third", 0]);
  assert.ok(!fake.tables.sellers.some((s) => s.seller_id === THIRD));
  await assert.rejects(tools.remove_seller({ sellerId: THIRD }), /isn't a followed seller/);
  await tools.scrape({ sellers: [ELITE] });
  await assert.rejects(tools.remove_seller({ sellerId: ELITE }), /includes this seller/);
  const deleted = await tools.delete_snapshot({ snapshotId: 3 });
  assert.deepEqual([deleted.deleted.snapshotId, deleted.deleted.seller, deleted.deleted.label, deleted.deleted.itemCount], [3, "Elitedias", "01-10-2026 : 09-00", 5]);
  assert.ok(!fake.tables.snapshots.some((s) => s.id === 3));
  await assert.rejects(tools.delete_snapshot({ snapshotId: 3 }), /not found/);
});

test("one-time offers: tagged, planned at most once per tier, hidden for whoever marks them used", async () => {
  const tables = seed();
  const oneTime = (itemName: string, diamonds: number, price: string) => ({
    itemName,
    imageUrl: "https://img.example/x.png",
    listingUrl: `https://www.kaleoz.com/item/${encodeURIComponent(itemName)}`,
    price,
    diamonds: String(diamonds),
    pricePerDiamond: (Number(price) / diamonds).toFixed(6),
    page: 1,
  });
  tables.snapshots.find((s) => s.id === 4)!.items_json.push(oneTime("500 + 500 Diamonds (Limit 1 time / ID)", 1000, "8.67"));
  tables.snapshots.find((s) => s.id === 2)!.items_json.push(
    oneTime("565 Diamonds (GL)(ONLY ONCE)", 565, "8.42"),
    oneTime("165 Diamonds (GL)(ONLY ONCE)", 165, "2.56"),
  );
  const fake = fakeSupabase(tables);
  const make = (email: string | null) =>
    createTools({ data: createData(fake.client), siteUrl: "https://scrape.govrse.app", wakeRender: () => {}, fetchSellerName: async () => null, email, now: () => NOW });
  const tools = make("me@example.com");

  const before = await tools.best_value({}) as Loose;
  const double = before.topDeals.find((d: Loose) => d.itemName === "500 + 500 Diamonds (Limit 1 time / ID)");
  assert.equal(double.oneTimePerAccount, true);
  assert.equal(double.oneTimeTier, 500);
  assert.ok(before.topDeals.some((d: Loose) => d.oneTimeTier === 150));

  // €100 would buy the double pack many times over; it's taken once, and its tier's other pack not at all.
  const budget = await tools.best_for_budget({ budget: 100 });
  const tier500 = budget.best!.packs.filter((p) => (p as Loose).oneTimeTier === 500);
  assert.deepEqual(tier500.map((p) => [p.quantity, p.count]), [[1000, 1]]);
  assert.match(budget.notes.join(" "), /once per game account/);

  const marked = await tools.mark_offer_used({ tier: 500, seller: "InblackmTH", listingName: "500 + 500 Diamonds (Limit 1 time / ID)" });
  assert.equal(marked.marked.tier, 500);
  const after = await tools.best_value({}) as Loose;
  assert.ok(!JSON.stringify(after).includes('"oneTimeTier": 500') && !after.topDeals.some((d: Loose) => d.oneTimeTier === 500));
  assert.ok(after.topDeals.some((d: Loose) => d.oneTimeTier === 150), "other tiers stay");
  assert.match(after.notes.join(" "), /\(500\) are left out/);
  const planned = await tools.best_for_budget({ budget: 100 });
  assert.ok(!planned.best!.packs.some((p) => (p as Loose).oneTimeTier === 500));
  const snapshot = await tools.get_snapshot({ sellerId: INBLACK }) as Loose;
  assert.equal(snapshot.hiddenUsedOneTime, 1);
  assert.deepEqual((await tools.list_used_offers({})).used.map((u) => u.tier), [500]);

  // By the listing's name: "165 ... (ONLY ONCE)" is Mobile Legends' 150 + 15 first top-up.
  assert.equal((await tools.mark_offer_used({ listingName: "165 Diamonds (GL)(ONLY ONCE)", quantity: 165 })).marked.tier, 150);
  await assert.rejects(tools.mark_offer_used({ listingName: "Mobile Legends 514 Diamonds (GL)" }), /doesn't read as a one-time offer/);

  // Someone else still sees everything; without a signed-in email nothing can be marked.
  assert.ok((await make("friend@example.com").best_value({}) as Loose).topDeals.some((d: Loose) => d.oneTimeTier === 500));
  await assert.rejects(make(null).mark_offer_used({ tier: 250 }), /no signed-in email/);

  await tools.unmark_offer_used({ tier: 500 });
  assert.ok((await tools.best_value({}) as Loose).topDeals.some((d: Loose) => d.oneTimeTier === 500));
});
