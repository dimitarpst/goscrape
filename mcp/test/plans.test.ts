// The budget and target planners against brute force: every combination of packs, counted out.
import assert from "node:assert/strict";
import { test } from "node:test";
import { cheapestForTarget, MAX_BUDGET_CENTS, MAX_TARGET, mostForBudget, undominated, type Pack } from "../src/plans.ts";

const pack = (quantity: number, cents: number): Pack<string> => ({ quantity, cents, offer: `${quantity}@${cents}` });

/** Every multiset of packs within `limit` cents (or up to `limit` diamonds): [diamonds, cents, packs]. */
function everyPlan(packs: Pack<string>[], fits: (quantity: number, cents: number) => boolean) {
  const out: [number, number, number][] = [];
  const walk = (i: number, quantity: number, cents: number, n: number) => {
    if (i === packs.length) return void out.push([quantity, cents, n]);
    for (let k = 0; fits(quantity + k * packs[i].quantity, cents + k * packs[i].cents); k++) {
      walk(i + 1, quantity + k * packs[i].quantity, cents + k * packs[i].cents, n + k);
    }
  };
  walk(0, 0, 0, 0);
  return out;
}

function bruteBudget(packs: Pack<string>[], budget: number) {
  const plans = everyPlan(packs, (_q, c) => c <= budget).filter(([q]) => q > 0);
  plans.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  return plans[0] ?? null;
}

function bruteTarget(packs: Pack<string>[], target: number) {
  const top = target + Math.max(...packs.map((p) => p.quantity));
  const plans = everyPlan(packs, (q) => q < top).filter(([q]) => q >= target);
  plans.sort((a, b) => a[1] - b[1] || b[0] - a[0]);
  return plans[0] ?? null;
}

function random(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

const total = (plan: { picks: { pack: Pack<string>; count: number }[] }) =>
  plan.picks.reduce((sum, p) => [sum[0] + p.pack.quantity * p.count, sum[1] + p.pack.cents * p.count], [0, 0]);

test("most diamonds for a budget: exact against brute force", () => {
  const rand = random(7);
  for (let round = 0; round < 150; round++) {
    const packs = Array.from({ length: 2 + Math.floor(rand() * 4) }, () => pack(5 + Math.floor(rand() * 120), 20 + Math.floor(rand() * 400)));
    const budget = Math.floor(rand() * 1500);
    const expected = bruteBudget(packs, budget);
    const plan = mostForBudget(packs, budget);
    if (!expected) {
      assert.equal(plan, null, `round ${round}`);
      continue;
    }
    assert.ok(plan, `round ${round}`);
    assert.deepEqual([plan.quantity, plan.cents], [expected[0], expected[1]], `round ${round}: ${JSON.stringify(packs)} budget ${budget}`);
    assert.deepEqual(total(plan), [plan.quantity, plan.cents], "the picks add up");
  }
});

test("cheapest way to a target: exact against brute force", () => {
  const rand = random(11);
  for (let round = 0; round < 150; round++) {
    const packs = Array.from({ length: 2 + Math.floor(rand() * 4) }, () => pack(5 + Math.floor(rand() * 120), 20 + Math.floor(rand() * 400)));
    const target = 1 + Math.floor(rand() * 400);
    const expected = bruteTarget(packs, target)!;
    const plan = cheapestForTarget(packs, target)!;
    assert.deepEqual([plan.quantity, plan.cents], [expected[0], expected[1]], `round ${round}: ${JSON.stringify(packs)} target ${target}`);
    assert.deepEqual(total(plan), [plan.quantity, plan.cents], "the picks add up");
  }
});

test("Mobile Legends packs: mixing beats the obvious answer", () => {
  // 11 for €0.25, 56 for €1.20, 86 for €1.80: for 100 diamonds, 56 + 4 × 11 (€2.20) beats 2 × 56 (€2.40) and 86 + 2 × 11 (€2.30).
  const packs = [pack(11, 25), pack(56, 120), pack(86, 180)];
  const plan = cheapestForTarget(packs, 100)!;
  assert.deepEqual([plan.quantity, plan.cents], [100, 220]);
  assert.deepEqual(plan.picks.map((p) => [p.pack.quantity, p.count]), [[56, 1], [11, 4]]);
  // €5: 2 × 86 + 2 × 56 would be €6; the best within €5 is 228 diamonds.
  const budget = mostForBudget(packs, 500)!;
  assert.deepEqual([budget.quantity, budget.cents], bruteBudget(packs, 500)!.slice(0, 2));
});

test("ties: the same diamonds for less, and the same price for more", () => {
  const packs = [pack(10, 100), pack(20, 200), pack(25, 250)];
  // Exactly €2.00: 20 diamonds; €2.50 also buys 25, so the budget plan takes 25 for €2.50, not 20 for €2.00.
  assert.deepEqual([mostForBudget(packs, 260)!.quantity, mostForBudget(packs, 260)!.cents], [25, 250]);
  // A target of 21: 25 for €2.50 or 30 for €3.00; the cheaper one.
  assert.deepEqual([cheapestForTarget(packs, 21)!.quantity, cheapestForTarget(packs, 21)!.cents], [25, 250]);
  // Same price, more diamonds: 12 for 100 beats 10 for 100.
  assert.equal(cheapestForTarget([pack(10, 100), pack(12, 100)], 5)!.quantity, 12);
});

test("nothing affordable, nothing to plan with", () => {
  assert.equal(mostForBudget([pack(11, 25)], 24), null);
  assert.equal(mostForBudget([], 1000), null);
  assert.equal(cheapestForTarget([], 100), null);
  assert.equal(cheapestForTarget([pack(0, 10), pack(10, 0)], 100), null, "no usable packs");
});

test("dominated packs are dropped, the rest kept", () => {
  const kept = undominated([pack(56, 120), pack(50, 130), pack(56, 125), pack(86, 180), pack(11, 25)]);
  assert.deepEqual(kept.map((p) => p.offer).sort(), ["11@25", "56@120", "86@180"]);
});

test("the largest budget and target stay quick", () => {
  const packs = Array.from({ length: 25 }, (_, i) => pack(11 + i * 79, 25 + i * 160 + (i % 3) * 7));
  let started = performance.now();
  const budget = mostForBudget(packs, MAX_BUDGET_CENTS)!;
  const budgetMs = performance.now() - started;
  started = performance.now();
  const target = cheapestForTarget(packs, MAX_TARGET)!;
  const targetMs = performance.now() - started;
  assert.ok(budget.quantity > 0 && target.quantity >= MAX_TARGET);
  console.log(`  €${MAX_BUDGET_CENTS / 100} budget: ${budgetMs.toFixed(1)} ms; ${MAX_TARGET} diamond target: ${targetMs.toFixed(1)} ms (25 packs, cold)`);
  assert.ok(budgetMs < 250 && targetMs < 250);
});

// ---------- one-time packs ----------

const once = (quantity: number, cents: number, tier: string): Pack<string> => ({ quantity, cents, offer: `${quantity}@${cents}x1`, once: tier });

/** Brute force with one-time packs: every choice of at most one pack per tier, plus every multiset of the rest. */
function everyPlanWithOnce(regular: Pack<string>[], oneTime: Pack<string>[], fits: (quantity: number, cents: number) => boolean) {
  const tiers = [...new Set(oneTime.map((p) => p.once!))].map((tier) => oneTime.filter((p) => p.once === tier));
  const out: [number, number, number][] = [];
  const choose = (g: number, quantity: number, cents: number, n: number) => {
    if (g === tiers.length) {
      for (const [q, c, k] of everyPlan(regular, (rq, rc) => fits(quantity + rq, cents + rc))) out.push([quantity + q, cents + c, n + k]);
      return;
    }
    choose(g + 1, quantity, cents, n);
    for (const p of tiers[g]) if (fits(quantity + p.quantity, cents + p.cents)) choose(g + 1, quantity + p.quantity, cents + p.cents, n + 1);
  };
  choose(0, 0, 0, 0);
  return out;
}

test("one-time packs: a plan takes at most one per tier, and the answer is still exact", () => {
  const next = random(7);
  for (let round = 0; round < 60; round++) {
    const regular = Array.from({ length: 1 + Math.floor(next() * 3) }, () => pack(5 + Math.floor(next() * 60), 20 + Math.floor(next() * 300)));
    const oneTime = Array.from({ length: 1 + Math.floor(next() * 4) }, () =>
      once(10 + Math.floor(next() * 90), 10 + Math.floor(next() * 150), String(1 + Math.floor(next() * 2))),
    );
    const all = [...regular, ...oneTime];
    const budget = 50 + Math.floor(next() * 700);
    const plan = mostForBudget(all, budget);
    const best = everyPlanWithOnce(regular, oneTime, (_q, c) => c <= budget)
      .filter(([q]) => q > 0)
      .sort((a, b) => b[0] - a[0] || a[1] - b[1])[0];
    assert.deepEqual(plan ? total(plan) : null, best ? best.slice(0, 2) : null, `budget round ${round}`);

    const target = 20 + Math.floor(next() * 250);
    const top = target + Math.max(...all.map((p) => p.quantity));
    const cheapest = everyPlanWithOnce(regular, oneTime, (q) => q < top)
      .filter(([q]) => q >= target)
      .sort((a, b) => a[1] - b[1] || b[0] - a[0])[0];
    const targetPlan = cheapestForTarget(all, target);
    assert.deepEqual(targetPlan ? total(targetPlan) : null, cheapest ? cheapest.slice(0, 2) : null, `target round ${round}`);

    for (const p of [plan, targetPlan]) {
      if (!p) continue;
      const tiers = p.picks.filter((pick) => pick.pack.once !== undefined).map((pick) => pick.pack.once);
      assert.equal(new Set(tiers).size, tiers.length, "one pack per tier");
      assert.ok(p.picks.every((pick) => pick.pack.once === undefined || pick.count === 1), "each once");
    }
  }
});

test("one-time packs: a cheap double pack is bought once, then regular packs; only one-time packs still plan", () => {
  const double = once(1000, 867, "500");
  const regular = pack(565, 749);
  assert.deepEqual(total(mostForBudget([double, regular], 2000)!), [1565, 1616]);
  assert.deepEqual(total(cheapestForTarget([double, regular], 2000)!), [2130, 2365]);
  assert.deepEqual(total(mostForBudget([double], 5000)!), [1000, 867]);
  assert.deepEqual(total(cheapestForTarget([double], 500)!), [1000, 867]);
  assert.equal(cheapestForTarget([double], 1500), null);
  // Same tier from two sellers: only the better one.
  assert.deepEqual(total(mostForBudget([double, once(565, 897, "500")], 5000)!), [1000, 867]);
});
