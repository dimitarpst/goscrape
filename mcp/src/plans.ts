// Exact pack combinations: the most diamonds for a budget, and the cheapest way to reach a number of diamonds.
// Both are small unbounded knapsacks over whole cents and whole diamonds, so the answer is exact, not greedy.

export interface Pack<T> {
  quantity: number;
  cents: number;
  offer: T;
}

export interface Plan<T> {
  quantity: number;
  cents: number;
  picks: { pack: Pack<T>; count: number }[];
}

/** Largest budget (in cents) and target (in diamonds): each is one pass per pack per cent or diamond, and the tool runs
 *  one per seller plus the mix, inside a free Worker's 10 ms of CPU. */
export const MAX_BUDGET_CENTS = 30_000;
export const MAX_TARGET = 30_000;

/**
 * Drops packs another pack beats on both counts (at least as many diamonds for at most the price). Swapping one for
 * the other never makes a plan worse, so the answer stays exact and the loops get shorter.
 */
export function undominated<T>(packs: Pack<T>[]): Pack<T>[] {
  const usable = packs.filter((p) => Number.isInteger(p.quantity) && p.quantity > 0 && Number.isInteger(p.cents) && p.cents > 0);
  const sorted = [...usable].sort((a, b) => a.cents - b.cents || b.quantity - a.quantity);
  const kept: Pack<T>[] = [];
  let most = 0;
  for (const pack of sorted) {
    if (pack.quantity <= most) continue;
    kept.push(pack);
    most = pack.quantity;
  }
  return kept;
}

function collect<T>(packs: Pack<T>[], last: Int16Array, from: number, step: (index: number) => number): Plan<T>["picks"] {
  const counts = new Map<number, number>();
  for (let at = from; at > 0; at -= step(last[at])) counts.set(last[at], (counts.get(last[at]) ?? 0) + 1);
  return [...counts.entries()]
    .map(([index, count]) => ({ pack: packs[index], count }))
    .sort((a, b) => b.pack.quantity - a.pack.quantity);
}

/** The most diamonds for at most `budgetCents`; on a tie the cheaper plan, then the one with fewer packs. */
export function mostForBudget<T>(all: Pack<T>[], budgetCents: number): Plan<T> | null {
  const packs = undominated(all);
  const budget = Math.floor(budgetCents);
  if (packs.length === 0 || budget < packs[0].cents) return null;
  // best[c]: most diamonds costing exactly c cents (-1: no plan costs exactly that).
  const best = new Int32Array(budget + 1).fill(-1);
  const count = new Int32Array(budget + 1);
  const last = new Int16Array(budget + 1).fill(-1);
  best[0] = 0;
  for (let c = 1; c <= budget; c++) {
    for (let i = 0; i < packs.length; i++) {
      const w = packs[i].cents;
      if (w > c) break; // sorted by price
      const prev = best[c - w];
      if (prev < 0) continue;
      const value = prev + packs[i].quantity;
      const n = count[c - w] + 1;
      if (value > best[c] || (value === best[c] && n < count[c])) {
        best[c] = value;
        count[c] = n;
        last[c] = i;
      }
    }
  }
  // Strictly more only, so of two plans with as many diamonds the cheaper (found first) stays.
  let at = 0;
  for (let c = 1; c <= budget; c++) if (best[c] > best[at]) at = c;
  if (best[at] <= 0) return null;
  return { quantity: best[at], cents: at, picks: collect(packs, last, at, (i) => packs[i].cents) };
}

/** The cheapest plan with at least `target` diamonds; on a tie the one with more diamonds, then fewer packs. */
export function cheapestForTarget<T>(all: Pack<T>[], target: number): Plan<T> | null {
  const packs = undominated(all);
  const goal = Math.ceil(target);
  if (packs.length === 0 || goal <= 0) return null;
  const biggest = Math.max(...packs.map((p) => p.quantity));
  // A cheapest plan never overshoots by a whole pack: dropping that pack would still reach the goal for less.
  const top = goal + biggest - 1;
  const cost = new Float64Array(top + 1).fill(Infinity);
  const count = new Int32Array(top + 1);
  const last = new Int16Array(top + 1).fill(-1);
  cost[0] = 0;
  for (let d = 1; d <= top; d++) {
    for (let i = 0; i < packs.length; i++) {
      const q = packs[i].quantity;
      if (q > d) continue;
      const prev = cost[d - q];
      if (prev === Infinity) continue;
      const value = prev + packs[i].cents;
      const n = count[d - q] + 1;
      if (value < cost[d] || (value === cost[d] && n < count[d])) {
        cost[d] = value;
        count[d] = n;
        last[d] = i;
      }
    }
  }
  // Equal cost counts too, so of two plans at one price the one with more diamonds (found later) wins.
  let at = -1;
  for (let d = goal; d <= top; d++) {
    if (cost[d] !== Infinity && (at < 0 || cost[d] <= cost[at])) at = d;
  }
  if (at < 0) return null;
  return { quantity: at, cents: cost[at], picks: collect(packs, last, at, (i) => packs[i].quantity) };
}
