// An in-memory stand-in for the parts of supabase-js the website's db.js and the connector's data.ts use: from(),
// select/insert/update/upsert/delete, eq/in/is/gt/lt, order, limit, single/maybeSingle. Every awaited query counts as
// one request, so tests can check how many subrequests a tool costs.
type Row = Record<string, any>;
type Filter = (row: Row) => boolean;

const DEFAULTS: Record<string, (id: number, now: string) => Row> = {
  sellers: (_id, now) => ({ added_at: now }),
  snapshots: (id, now) => ({ id, created_at: now, game_id: "130", game_name: null }),
  scrape_jobs: (id, now) => ({ id, status: "queued", game_id: "130", progress: {}, requested_by: "web", attempts: 0, error: null, created_at: now, started_at: null, finished_at: null, updated_at: now }),
};
const KEYS: Record<string, string> = { sellers: "seller_id", snapshots: "id", scrape_jobs: "id" };

export interface FakeDb {
  tables: Record<string, Row[]>;
  requests: number;
  client: any;
}

export function fakeSupabase(seed: Record<string, Row[]> = {}): FakeDb {
  const tables: Record<string, Row[]> = { sellers: [], snapshots: [], scrape_jobs: [], ...structuredClone(seed) };
  let nextId = 1000;
  let tick = 0;
  // Strictly increasing timestamps, so "newest" is never a tie.
  const now = () => new Date(Date.UTC(2026, 10, 16, 12, 0, 0) + tick++ * 1000).toISOString();
  const db: FakeDb = { tables, requests: 0, client: null };

  function query(table: string) {
    let op: "select" | "insert" | "update" | "upsert" | "delete" = "select";
    let payload: Row[] = [];
    let patch: Row = {};
    let upsertOptions: { onConflict?: string; ignoreDuplicates?: boolean } = {};
    let columns: string[] | null = null;
    let returning = false;
    const filters: Filter[] = [];
    const orders: { column: string; ascending: boolean }[] = [];
    let limit: number | null = null;
    let mode: "many" | "single" | "maybeSingle" = "many";

    const project = (row: Row) => (columns ? Object.fromEntries(columns.map((c) => [c, row[c] ?? null])) : { ...row });

    function run(): { data: any; error: any } {
      db.requests += 1;
      const rows = (tables[table] ??= []);
      let result: Row[];
      if (op === "insert") {
        result = payload.map((input) => {
          const id = nextId++;
          const row = { ...(DEFAULTS[table]?.(id, now()) ?? {}), ...structuredClone(input) };
          rows.push(row);
          return row;
        });
      } else if (op === "upsert") {
        const key = upsertOptions.onConflict ?? KEYS[table];
        const keys = key.split(",");
        result = [];
        for (const input of payload) {
          const existing = rows.find((row) => keys.every((k) => String(row[k]) === String(input[k])));
          if (existing) {
            if (upsertOptions.ignoreDuplicates) continue;
            Object.assign(existing, structuredClone(input));
            result.push(existing);
          } else {
            const row = { ...(DEFAULTS[table]?.(nextId++, now()) ?? {}), ...structuredClone(input) };
            rows.push(row);
            result.push(row);
          }
        }
      } else {
        result = rows.filter((row) => filters.every((f) => f(row)));
        if (op === "update") for (const row of result) Object.assign(row, structuredClone(patch));
        if (op === "delete") tables[table] = rows.filter((row) => !result.includes(row));
      }
      if (op !== "select" && !returning) return { data: null, error: null };
      result = [...result];
      for (const { column, ascending } of [...orders].reverse()) {
        result.sort((a, b) => (a[column] < b[column] ? -1 : a[column] > b[column] ? 1 : 0) * (ascending ? 1 : -1));
      }
      if (limit !== null) result = result.slice(0, limit);
      const out = result.map((row) => structuredClone(project(row)));
      if (mode === "many") return { data: out, error: null };
      if (out.length > 1) return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned" } };
      if (out.length === 0) return mode === "single" ? { data: null, error: { message: "JSON object requested, multiple (or no) rows returned" } } : { data: null, error: null };
      return { data: out[0], error: null };
    }

    const builder: any = {
      select(cols?: string) {
        if (op === "select") columns = cols && cols !== "*" ? cols.split(",").map((c) => c.trim()) : null;
        else {
          returning = true;
          columns = cols && cols !== "*" ? cols.split(",").map((c) => c.trim()) : null;
        }
        return builder;
      },
      insert(rows: Row | Row[]) { op = "insert"; payload = [].concat(rows as any); return builder; },
      upsert(rows: Row | Row[], options = {}) { op = "upsert"; payload = [].concat(rows as any); upsertOptions = options; return builder; },
      update(values: Row) { op = "update"; patch = values; return builder; },
      delete() { op = "delete"; return builder; },
      eq(column: string, value: unknown) { filters.push((row) => String(row[column]) === String(value)); return builder; },
      in(column: string, values: unknown[]) { const set = new Set(values.map(String)); filters.push((row) => set.has(String(row[column]))); return builder; },
      is(column: string, value: unknown) { filters.push((row) => (row[column] ?? null) === value); return builder; },
      gt(column: string, value: any) { filters.push((row) => row[column] > value); return builder; },
      lt(column: string, value: any) { filters.push((row) => row[column] < value); return builder; },
      order(column: string, { ascending = true } = {}) { orders.push({ column, ascending }); return builder; },
      limit(n: number) { limit = n; return builder; },
      single() { mode = "single"; return builder; },
      maybeSingle() { mode = "maybeSingle"; return builder; },
      then(resolve: (value: any) => unknown, reject: (error: unknown) => unknown) {
        try {
          return Promise.resolve(run()).then(resolve, reject);
        } catch (error) {
          return Promise.reject(error).then(resolve, reject);
        }
      },
    };
    return builder;
  }

  db.client = { from: (table: string) => query(table) };
  return db;
}
