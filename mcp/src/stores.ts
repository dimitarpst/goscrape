import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env.ts";

const SWEEP_MS = 60 * 60 * 1000;

type StoredOptions = { expiration?: number; expirationTtl?: number; metadata?: unknown };
type Page = { keys: { name: string; expiration?: number; metadata?: unknown }[]; list_complete: boolean; cursor?: string };

/**
 * What the OAuth library keeps (clients, grants, tokens, sign-ins in progress), in one object instead of Cloudflare KV,
 * as in gowake: there each KV write took up to 18 s and connecting sat on a loading page for 30 to 40 s, where this
 * answers in well under 0.1 s. It's also strongly consistent, so a grant written in Europe is readable at once by
 * the AI provider's servers (often in the US).
 */
export class OAuthStore extends DurableObject<Env> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, metadata TEXT, expires_at INTEGER)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS kv_expires ON kv (expires_at) WHERE expires_at IS NOT NULL");
  }

  read(key: string): string | null {
    const [row] = this.sql.exec<{ value: string }>("SELECT value FROM kv WHERE key = ? AND (expires_at IS NULL OR expires_at > ?)", key, Date.now()).toArray();
    return row?.value ?? null;
  }

  async write(key: string, value: string, options: StoredOptions = {}): Promise<void> {
    const expiresAt = options.expirationTtl ? Date.now() + options.expirationTtl * 1000 : options.expiration ? options.expiration * 1000 : null;
    const metadata = options.metadata === undefined ? null : JSON.stringify(options.metadata);
    this.sql.exec("INSERT OR REPLACE INTO kv (key, value, metadata, expires_at) VALUES (?, ?, ?, ?)", key, value, metadata, expiresAt);
    if (expiresAt && (await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + SWEEP_MS);
  }

  remove(key: string): void {
    this.sql.exec("DELETE FROM kv WHERE key = ?", key);
  }

  /** In key order, like KV. The cursor is the last key returned. */
  page(prefix = "", limit = 1000, cursor?: string): Page {
    const from = cursor ?? prefix;
    const rows = this.sql
      .exec<{ key: string; metadata: string | null; expires_at: number | null }>(
        `SELECT key, metadata, expires_at FROM kv WHERE key ${cursor ? ">" : ">="} ? AND key < ? AND (expires_at IS NULL OR expires_at > ?) ORDER BY key LIMIT ?`,
        from,
        `${prefix}\u{10FFFF}`,
        Date.now(),
        limit + 1,
      )
      .toArray();
    const shown = rows.slice(0, limit);
    return {
      keys: shown.map((r) => ({
        name: r.key,
        ...(r.expires_at ? { expiration: Math.floor(r.expires_at / 1000) } : {}),
        ...(r.metadata ? { metadata: JSON.parse(r.metadata) as unknown } : {}),
      })),
      list_complete: rows.length <= limit,
      ...(rows.length > limit ? { cursor: shown[shown.length - 1].key } : {}),
    };
  }

  /** Reads already skip what has expired; this is what frees the space. */
  async alarm(): Promise<void> {
    this.sql.exec("DELETE FROM kv WHERE expires_at IS NOT NULL AND expires_at <= ?", Date.now());
    const [left] = this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM kv WHERE expires_at IS NOT NULL").toArray();
    if (left.n > 0) await this.ctx.storage.setAlarm(Date.now() + SWEEP_MS);
  }
}

/** The part of the KV interface the library uses, on that object. */
export function oauthKv(env: Env) {
  const store = env.OAUTH_STORE.get(env.OAUTH_STORE.idFromName("oauth"));
  return {
    async get(key: string, options?: { type?: string }): Promise<unknown> {
      const value = await store.read(key);
      if (value === null) return null;
      return options?.type === "json" ? JSON.parse(value) : value;
    },
    put: (key: string, value: string, options?: StoredOptions) => store.write(key, value, options),
    delete: (key: string) => store.remove(key),
    list: (options: { prefix?: string; limit?: number; cursor?: string } = {}) => store.page(options.prefix, options.limit, options.cursor),
  };
}

// ---------- email approval ----------

export type SignInStatus = "pending" | "allow" | "deny" | "gone";
export type LinkVerdict = "send" | "skip" | "limited" | "gone";

/** How many sign-in emails may go out: [count, window in ms]. Counted whether or not the address may sign in. */
export const SEND_LIMITS = {
  perAddress: [3, 15 * 60 * 1000],
  perIp: [10, 60 * 60 * 1000],
  perSignIn: [3, 60 * 60 * 1000],
  overall: [30, 60 * 60 * 1000],
} as const;

/**
 * Sign-ins waiting for their emailed approval. They belong to nobody until someone opens the link, so they live in
 * one object of their own (gowake keeps its phone approvals the same way). Only hashes of the emailed tokens are kept.
 */
export class SignInStore extends DurableObject<Env> {
  private readonly sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sign_ins (id TEXT PRIMARY KEY, status TEXT NOT NULL, client TEXT NOT NULL, redirect_host TEXT NOT NULL,
      email TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS links (token_hash TEXT PRIMARY KEY, sign_in TEXT NOT NULL, email TEXT NOT NULL,
      expires_at INTEGER NOT NULL, used_at INTEGER)`);
    this.sql.exec("CREATE TABLE IF NOT EXISTS sends (at INTEGER NOT NULL, email TEXT NOT NULL, ip TEXT NOT NULL, sign_in TEXT NOT NULL)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS sends_at ON sends (at)");
  }

  private async sweepLater(): Promise<void> {
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + SWEEP_MS);
  }

  private live(id: string): { status: string; client: string; redirect_host: string; email: string | null; created_at: number; expires_at: number } | null {
    const [row] = this.sql
      .exec<{ status: string; client: string; redirect_host: string; email: string | null; created_at: number; expires_at: number }>(
        "SELECT status, client, redirect_host, email, created_at, expires_at FROM sign_ins WHERE id = ? AND expires_at > ?",
        id,
        Date.now(),
      )
      .toArray();
    return row ?? null;
  }

  /** A sign-in page was opened. Asking twice keeps the first. */
  async ask(id: string, client: string, redirectHost: string, ttlMs: number): Promise<void> {
    const now = Date.now();
    this.sql.exec(
      "INSERT OR IGNORE INTO sign_ins (id, status, client, redirect_host, created_at, expires_at) VALUES (?, 'pending', ?, ?, ?, ?)",
      id,
      client,
      redirectHost,
      now,
      now + ttlMs,
    );
    await this.sweepLater();
  }

  /** The sign-in's state, who asked (client) and, once answered, whose link answered (email). */
  status(id: string): { status: SignInStatus; client?: string; email?: string } {
    const row = this.live(id);
    if (!row) return { status: "gone" };
    return { status: row.status as SignInStatus, client: row.client, ...(row.email ? { email: row.email } : {}) };
  }

  /**
   * Someone asked for a link to `email`. Counts the ask against the limits either way; when the address may sign in
   * (`allowed`) and no limit is hit, keeps the token's hash and answers "send". The link lives as long as the sign-in.
   */
  requestLink(input: { id: string; email: string; ip: string; tokenHash: string; allowed: boolean }): LinkVerdict {
    const row = this.live(input.id);
    if (!row || row.status !== "pending") return "gone";
    const now = Date.now();
    const count = (where: string, value: string | null, windowMs: number) =>
      this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM sends WHERE at > ?${where}`, now - windowMs, ...(value === null ? [] : [value])).one().n;
    const over =
      count(" AND email = ?", input.email, SEND_LIMITS.perAddress[1]) >= SEND_LIMITS.perAddress[0] ||
      count(" AND ip = ?", input.ip, SEND_LIMITS.perIp[1]) >= SEND_LIMITS.perIp[0] ||
      count(" AND sign_in = ?", input.id, SEND_LIMITS.perSignIn[1]) >= SEND_LIMITS.perSignIn[0] ||
      count("", null, SEND_LIMITS.overall[1]) >= SEND_LIMITS.overall[0];
    if (over) return "limited";
    this.sql.exec("INSERT INTO sends (at, email, ip, sign_in) VALUES (?, ?, ?, ?)", now, input.email, input.ip, input.id);
    if (!input.allowed) return "skip";
    this.sql.exec("INSERT INTO links (token_hash, sign_in, email, expires_at) VALUES (?, ?, ?, ?)", input.tokenHash, input.id, input.email, row.expires_at);
    return "send";
  }

  private link(tokenHash: string):
    | { found: false; problem: "unknown" | "used" | "expired" | "decided"; status?: string }
    | { found: true; row: { sign_in: string; email: string }; signIn: { client: string; redirect_host: string; created_at: number } } {
    const [row] = this.sql
      .exec<{ sign_in: string; email: string; expires_at: number; used_at: number | null }>("SELECT sign_in, email, expires_at, used_at FROM links WHERE token_hash = ?", tokenHash)
      .toArray();
    if (!row) return { found: false, problem: "unknown" };
    if (row.used_at !== null) return { found: false, problem: "used" };
    const signIn = this.live(row.sign_in);
    if (row.expires_at <= Date.now() || !signIn) return { found: false, problem: "expired" };
    if (signIn.status !== "pending") return { found: false, problem: "decided", status: signIn.status };
    return { found: true, row, signIn };
  }

  /** What the emailed link is for, without using it up. */
  peek(tokenHash: string): { ok: true; client: string; redirectHost: string; requestedAt: number } | { ok: false; reason: string; status?: string } {
    const found = this.link(tokenHash);
    if (!found.found) return { ok: false, reason: found.problem, ...(found.status ? { status: found.status } : {}) };
    return { ok: true, client: found.signIn.client, redirectHost: found.signIn.redirect_host, requestedAt: found.signIn.created_at };
  }

  /** The emailed link's Allow or Deny. Works once: the link is used up, and the sign-in remembers who answered. */
  answer(tokenHash: string, decision: "allow" | "deny"): { ok: true; status: "allow" | "deny" } | { ok: false; reason: string; status?: string } {
    const found = this.link(tokenHash);
    if (!found.found) return { ok: false, reason: found.problem, ...(found.status ? { status: found.status } : {}) };
    this.sql.exec("UPDATE links SET used_at = ? WHERE token_hash = ?", Date.now(), tokenHash);
    this.sql.exec("UPDATE sign_ins SET status = ?, email = ? WHERE id = ?", decision, found.row.email, found.row.sign_in);
    return { ok: true, status: decision };
  }

  /** The AI app has its code: nothing about this sign-in is needed any more. */
  finish(id: string): void {
    this.sql.exec("DELETE FROM links WHERE sign_in = ?", id);
    this.sql.exec("DELETE FROM sign_ins WHERE id = ?", id);
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    this.sql.exec("DELETE FROM links WHERE expires_at <= ?", now);
    this.sql.exec("DELETE FROM sign_ins WHERE expires_at <= ?", now);
    this.sql.exec("DELETE FROM sends WHERE at <= ?", now - 24 * 60 * 60 * 1000);
    const [left] = this.sql.exec<{ n: number }>("SELECT (SELECT COUNT(*) FROM sign_ins) + (SELECT COUNT(*) FROM sends) AS n").toArray();
    if (left.n > 0) await this.ctx.storage.setAlarm(now + SWEEP_MS);
  }
}
