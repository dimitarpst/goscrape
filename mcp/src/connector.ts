// The AI connector: the MCP tools at /mcp behind OAuth 2.1 (workers-oauth-provider), gowake's sign-in with an
// email link in place of gowake's phone app. The AI app finds the sign-in through the 401's metadata, registers itself
// (Client ID Metadata Document, or dynamic registration as a fallback) and opens /authorize in a browser. That page
// emails a single-use link to an ALLOWED_EMAILS address; the link opens on any device and asks Allow or Deny. The
// first page notices (it polls /authorize/status), and one tap on Continue goes back to the AI app with a real 303.
// Tokens are stored hashed in OAuthStore, a Durable Object (KV made connecting hang 30 to 40 s in gowake).
import { AuthorizationError, CimdFetchError, getOAuthApi, insufficientScope, OAuthProvider, type ConsentDescription, type OAuthProviderOptions, type OAuthResourceAuth } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createData } from "./data.ts";
import type { Env } from "./env.ts";
import { fetchSellerName } from "./kaleoz.ts";
import { ALL_SCOPES, buildServer, SCOPES } from "./server.ts";
import { allowedBy, allowedRedirect, escapeHtml as escape, isEmail, normalizeEmail, randomToken, sendApprovalEmail, redirectHostsFrom, sha256Hex, singleAllowed } from "./signin.ts";
import { oauthKv } from "./stores.ts";
import { createTools } from "./tools.ts";

/** The library's consent transaction lasts 10 minutes, so the sign-in and its emailed link can't outlive it. */
const SIGN_IN_TTL_MS = 10 * 60 * 1000;
const SIGN_IN_MINUTES = SIGN_IN_TTL_MS / 60_000;
// Where tokens may go: REDIRECT_HOSTS (wrangler.jsonc), see signin.ts.
const redirectHosts = (env: Env) => redirectHostsFrom(env.REDIRECT_HOSTS);

type McpContext = ExecutionContext & { auth?: OAuthResourceAuth; props?: { email?: string } };

let cached: { url: string; options: OAuthProviderOptions<Env>; provider: OAuthProvider<Env> } | null = null;

/** The connector for this Worker's public origin (built once; it differs only between dev and production). */
function provider(env: Env) {
  const url = env.PUBLIC_ORIGIN.replace(/\/$/, "");
  if (cached?.url === url) return cached;
  const options: OAuthProviderOptions<Env> = {
    apiRoute: "/mcp",
    apiHandler: { fetch: (req, env, ctx) => mcp(req, env, ctx as McpContext) },
    defaultHandler: { fetch: (req, env, ctx) => authorize(req, env, ctx) },
    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    clientRegistrationCallback: ({ clientMetadata }) => {
      const uris = clientMetadata.redirect_uris;
      const hosts = redirectHosts(env);
      if (Array.isArray(uris) && uris.length > 0 && uris.every((u) => typeof u === "string" && allowedRedirect(u, hosts))) return;
      return { code: "invalid_redirect_uri", description: "this server only accepts the AI apps listed in its REDIRECT_HOSTS" };
    },
    clientIdMetadataDocumentEnabled: true,
    scopesSupported: ALL_SCOPES,
    requiredScopes: [SCOPES.read],
    resourceMetadata: { resource: `${url}/mcp`, authorization_servers: [url] },
    refreshTokenIdleTTL: 90 * 24 * 60 * 60, // stays connected while the AI uses it; 90 idle days and it asks again
  };
  cached = { url, options, provider: new OAuthProvider(options) };
  return cached;
}

const text = (body: string, status: number) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

/** The library reads its storage from env.OAUTH_KV, so that's where the Durable Object goes. */
export function connector(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> | Response {
  if (!env.PUBLIC_ORIGIN) return text("The goscrape connector isn't set up on this server (PUBLIC_ORIGIN).", 503);
  return provider(env).provider.fetch(req, { ...env, OAUTH_KV: oauthKv(env) } as Env, ctx);
}

// ---------- the pages a person sees ----------

const FORM_ACTION = "form-action 'self' https://claude.ai https://claude.com http://localhost:* http://127.0.0.1:* http://[::1]:*";
const PAGE_HEADERS = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", "referrer-policy": "no-referrer", "content-security-policy": `frame-ancestors 'none'; default-src 'none'; style-src 'unsafe-inline'; ${FORM_ACTION}` };
/** Pages that run their one script: the waiting page asks whether the link was opened, the link's page answers. */
const scriptHeaders = (nonce: string) => ({ ...PAGE_HEADERS, "content-security-policy": `${PAGE_HEADERS["content-security-policy"]}; script-src 'nonce-${nonce}'; connect-src 'self'` });

/** goscrape's look (the website and its sign-in email): warm dark, one gold button. */
function page(body: string): string {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>goscrape</title>
<style>body{font:16px/1.5 system-ui,Roboto,sans-serif;background:#17130b;color:#ece1d4;margin:0;padding:32px 16px}main{max-width:440px;margin:auto}
.logo{font-size:28px;font-weight:700;letter-spacing:-0.5px;margin:0 0 24px}.logo b{color:#efbf6d}.card{background:#241f17;border-radius:28px;padding:28px 24px}
h1{font-size:24px;line-height:32px;margin:0 0 12px}p{color:#d2c5b4;margin:0 0 16px}.faint{color:#9a8f80;font-size:14px}strong{color:#ece1d4}
input{box-sizing:border-box;width:100%;padding:14px 16px;border-radius:14px;border:1px solid #4d4538;background:#17130b;color:#ece1d4;font:inherit}
.row{display:flex;gap:8px;margin-top:16px}button{flex:1;padding:14px;border:0;border-radius:999px;font:600 16px system-ui,Roboto,sans-serif;cursor:pointer}
.ok{background:#efbf6d;color:#422c00}.no{background:#332c21;color:#ece1d4}.err{color:#ffb4ab}form{margin:0}[hidden]{display:none!important}</style>
<main><div class="logo"><b>go</b>scrape</div><div class="card">${body}</div></main></html>`;
}

const WHAT = "<strong>read</strong> your sellers, snapshots and prices, <strong>start and stop scrapes</strong>, and <strong>add or remove sellers and delete snapshots</strong>";

function askForLink(details: ConsentDescription, handle: string, single: boolean, error = ""): string {
  const who = details.clientDomain ? `<strong>${escape(details.clientName)}</strong> (${escape(details.clientDomain)})` : `<strong>${escape(details.clientName)}</strong> (name not verified)`;
  const field = single ? "" : `<input type="email" name="email" placeholder="Your goscrape email" autocomplete="email" required autofocus>`;
  return page(`<h1>Connect your AI to goscrape?</h1>
<p>${who} asks to ${WHAT}.</p>
<p>Access goes to <strong>${escape(details.redirectHost)}</strong>.${details.redirectIsLoopback ? " That's an app on your computer: continue only if you just started connecting from it." : ""}</p>
<p>To allow it, open the link ${single ? "goscrape emails you" : "we email you"}, on any device.</p>
<form method="post" action="/authorize"><input type="hidden" name="handle" value="${escape(handle)}">${field}
${error ? `<p class="err">${escape(error)}</p>` : ""}
<div class="row"><button class="no" name="decision" value="deny" formnovalidate>Deny</button><button class="ok" name="action" value="send">Email me a link</button></div></form>`);
}

/** The address didn't look like one: ask again, on the same sign-in. */
function askAgain(handle: string, error: string): string {
  return page(`<h1>Your email</h1><p>To connect it, open the link we email you, on any device.</p>
<form method="post" action="/authorize"><input type="hidden" name="handle" value="${escape(handle)}">
<input type="email" name="email" placeholder="Your goscrape email" autocomplete="email" required autofocus><p class="err">${escape(error)}</p>
<div class="row"><button class="no" name="decision" value="deny" formnovalidate>Deny</button><button class="ok" name="action" value="send">Email me a link</button></div></form>`);
}

/** After the email: wait here until the link says yes, then one tap on Continue goes back to the AI app. */
function waiting(handle: string, id: string, email: string, nonce: string, note = ""): string {
  const fields = `<input type="hidden" name="handle" value="${escape(handle)}">`;
  return page(`<h1 id="title">Check your email</h1>
<p id="status">If that address can sign in, a link is on its way. Open it on any device and tap Allow; this page notices by itself.</p>
${note ? `<p class="err">${escape(note)}</p>` : ""}
<p class="faint" id="small">It works once and expires in ${SIGN_IN_MINUTES} minutes. Nothing after a minute? Check spam, or send another (3 at most).</p>
<form id="answer" method="post" action="/authorize" hidden>${fields}<input type="hidden" name="decision" value="approve"><div class="row"><button class="ok">Continue</button></div></form>
<form id="more" method="post" action="/authorize">${fields}<input type="hidden" name="email" value="${escape(email)}">
<div class="row"><button class="no" name="decision" value="deny">Deny</button><button class="no" name="action" value="send">Send again</button></div></form>
<script nonce="${nonce}">
const answer = document.getElementById("answer");
const say = (title, status) => { document.getElementById("title").textContent = title; document.getElementById("status").textContent = status; };
async function check() {
  try {
    const { status } = await (await fetch("/authorize/status?id=${id}", { cache: "no-store" })).json();
    if (status === "allow") {
      say("Allowed", "Tap Continue to go back to your AI app.");
      document.getElementById("more").remove();
      document.getElementById("small").remove();
      answer.hidden = false;
      return;
    }
    if (status === "deny") {
      answer.elements.decision.value = "deny";
      answer.submit();
      return;
    }
    if (status === "gone") {
      say("This sign-in expired", "Start connecting again from your AI app.");
      document.getElementById("more").remove();
      return;
    }
  } catch { /* the network blinked; ask again */ }
  setTimeout(check, 1500);
}
check();
</script>`);
}

/** Where the emailed link lands. The token stays in the fragment, so it never reaches a server log. */
function linkPage(nonce: string): string {
  return page(`<h1 id="title">Allow this connection?</h1>
<p id="status">Checking the link…</p>
<div class="row" id="buttons" hidden><button class="no" id="deny">Deny</button><button class="ok" id="allow">Allow</button></div>
<script nonce="${nonce}">
const token = new URLSearchParams(location.hash.slice(1)).get("token");
history.replaceState(null, "", location.pathname);
const say = (title, status) => { document.getElementById("title").textContent = title; document.getElementById("status").textContent = status; };
const REASONS = {
  used: "This link was already used. Each link works once.",
  expired: "This link expired. Start connecting again from your AI app.",
  unknown: "This link isn't valid. Open it straight from the email.",
  decided: "This sign-in was already answered.",
};
const post = async (path) => (await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, decision: post.decision }) })).json();
async function start() {
  if (!token) return say("Link incomplete", REASONS.unknown);
  const info = await post("/authorize/email/peek").catch(() => null);
  if (!info) return say("Couldn't check the link", "Try opening it again.");
  if (!info.ok) return say("Can't use this link", REASONS[info.reason] || REASONS.unknown);
  const at = new Date(info.requestedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const status = document.getElementById("status");
  status.textContent = "";
  const strong = (value) => { const b = document.createElement("strong"); b.textContent = value; return b; };
  status.append(strong(info.client), " asked at " + at + " to read your goscrape prices, start scrapes, and add or remove sellers. Access goes to ", strong(info.redirectHost), ". Allow it only if you just started connecting goscrape in your AI app.");
  document.getElementById("buttons").hidden = false;
}
async function decide(decision) {
  document.getElementById("buttons").hidden = true;
  post.decision = decision;
  const result = await post("/authorize/email/answer").catch(() => null);
  if (!result) return say("Something went wrong", "Try opening the link again.");
  if (!result.ok) return say("Can't use this link", REASONS[result.reason] || REASONS.unknown);
  if (result.status === "allow") say("Allowed", "Go back to the page where you started connecting, on whichever device, and tap Continue there.");
  else say("Denied", "It gets no access. You can close this page.");
}
document.getElementById("allow").addEventListener("click", () => decide("allow"));
document.getElementById("deny").addEventListener("click", () => decide("deny"));
start();
</script>`);
}

const finished = () =>
  new Response(page(`<h1>This sign-in is finished</h1><p>It was already used or has expired. If you just tapped Continue, you're connected: check goscrape in your AI app. If not, start connecting again from there.</p>`), { status: 400, headers: PAGE_HEADERS });

const expired = () =>
  new Response(page(`<h1>This sign-in expired</h1><p>Sign-ins last ${SIGN_IN_MINUTES} minutes. Start connecting again from your AI app.</p>`), { status: 400, headers: PAGE_HEADERS });

/** Sign-ins belong to nobody until the emailed link is answered, so they wait in one object of their own. */
const signIns = (env: Env) => env.SIGN_INS.get(env.SIGN_INS.idFromName("sign-ins"));

/** What the waiting page polls with. A hash, so the consent handle, a secret of this browser, never leaves it. */
async function approvalId(handle: string): Promise<string> {
  return (await sha256Hex(`goscrape-approval:${handle}`)).slice(0, 32);
}

/** Back to the AI app with a real redirect. The page's form-action has to allow where it goes, or the browser stops it. */
function backToApp(headers: Headers, to: string): Response {
  headers.set("location", to);
  headers.set("cache-control", "no-store");
  return new Response(null, { status: 303, headers });
}

async function readToken(req: Request): Promise<{ tokenHash: string; decision?: string } | null> {
  if (req.method !== "POST" || !(req.headers.get("content-type") ?? "").includes("application/json")) return null;
  const body = (await req.json().catch(() => null)) as { token?: unknown; decision?: unknown } | null;
  if (typeof body?.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.token)) return null;
  return { tokenHash: await sha256Hex(body.token), decision: typeof body.decision === "string" ? body.decision : undefined };
}

async function authorize(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  switch (url.pathname) {
    case "/authorize/status": {
      // Only the status: this is public, and who answered is nobody else's business.
      const { status } = await signIns(env).status(url.searchParams.get("id") ?? "");
      return json({ status });
    }
    case "/authorize/email": {
      const nonce = crypto.randomUUID();
      return new Response(linkPage(nonce), { headers: scriptHeaders(nonce) });
    }
    case "/authorize/email/peek": {
      const input = await readToken(req);
      return json(input ? await signIns(env).peek(input.tokenHash) : { ok: false, reason: "unknown" });
    }
    case "/authorize/email/answer": {
      const input = await readToken(req);
      if (!input || (input.decision !== "allow" && input.decision !== "deny")) return json({ ok: false, reason: "unknown" }, 400);
      return json(await signIns(env).answer(input.tokenHash, input.decision));
    }
    case "/authorize":
      break;
    default:
      return text("not found\n", 404);
  }

  const oauth = getOAuthApi(provider(env).options, env);
  const single = singleAllowed(env.ALLOWED_EMAILS);
  try {
    if (req.method === "GET") {
      const request = await oauth.parseAuthRequest(req);
      if (!allowedRedirect(request.redirectUri, redirectHosts(env))) return text("This AI app isn't allowed to connect here. Add its host to REDIRECT_HOSTS.", 400);
      const details = await oauth.describeConsent(request);
      const consent = await oauth.beginConsent(request);
      await signIns(env).ask(await approvalId(consent.handle), details.clientName.slice(0, 80), details.redirectHost, SIGN_IN_TTL_MS);
      for (const [k, v] of Object.entries(PAGE_HEADERS)) consent.headers.set(k, v);
      return new Response(askForLink(details, consent.handle, Boolean(single)), { headers: consent.headers });
    }
    if (req.method !== "POST") return text("method not allowed\n", 405);
    const form = await req.formData();
    const handle = String(form.get("handle") ?? "");
    const id = await approvalId(handle);

    if (form.get("decision") === "deny") {
      const denied = await oauth.denyConsent(req, handle);
      await signIns(env).finish(id);
      return backToApp(denied.headers, denied.redirectTo);
    }

    if (form.get("action") === "send") {
      const signIn = await signIns(env).status(id);
      if (signIn.status === "gone") return expired();
      const email = normalizeEmail(form.get("email") || single || "");
      if (!isEmail(email)) return new Response(askAgain(handle, "That doesn't look like an email address."), { status: 400, headers: PAGE_HEADERS });
      const token = randomToken();
      const allowed = allowedBy(env.ALLOWED_EMAILS)(email);
      const verdict = await signIns(env).requestLink({ id, email, ip: req.headers.get("cf-connecting-ip") ?? "local", tokenHash: await sha256Hex(token), allowed });
      if (verdict === "gone") return expired();
      if (verdict === "send") {
        const origin = env.PUBLIC_ORIGIN.replace(/\/$/, "");
        // In the background, so an address that gets an email answers no slower than one that doesn't.
        ctx.waitUntil(
          sendApprovalEmail(env, email, { link: `${origin}/authorize/email#token=${token}`, client: signIn.client ?? "An AI app", host: new URL(origin).host, minutes: SIGN_IN_MINUTES })
            .catch((error: Error) => console.error("Sign-in email failed:", error.message)),
        );
      }
      const nonce = crypto.randomUUID();
      // The same page whether or not the address may sign in, and whether or not a limit was hit.
      return new Response(waiting(handle, id, single ? "" : email, nonce), { headers: scriptHeaders(nonce) });
    }

    // Continue, after the link said yes.
    const answer = await signIns(env).status(id);
    if (answer.status === "gone") return finished();
    // Checked again here, so taking an address off ALLOWED_EMAILS also stops a sign-in already under way.
    if (answer.status === "allow" && answer.email && !allowedBy(env.ALLOWED_EMAILS)(answer.email)) return finished();
    if (answer.status !== "allow" || !answer.email) {
      const nonce = crypto.randomUUID();
      return new Response(waiting(handle, id, "", nonce, "The emailed link hasn't been allowed yet."), { status: 401, headers: scriptHeaders(nonce) });
    }
    const approved = await oauth.approveConsent(req, handle, { scope: ALL_SCOPES });
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request,
      userId: answer.email,
      metadata: { email: answer.email },
      scope: ALL_SCOPES,
      props: { email: answer.email },
    });
    await signIns(env).finish(id);
    return backToApp(approved.headers, redirectTo);
  } catch (error) {
    if (error instanceof AuthorizationError && error.redirectTo) return Response.redirect(error.redirectTo, 302);
    // The library's "not started in this browser" also means this page was already submitted: approving clears its cookie.
    if (error instanceof AuthorizationError && req.method === "POST") return finished();
    if (error instanceof AuthorizationError) return text(error.description ?? "This sign-in link expired. Start connecting again from your AI app.", 400);
    if (error instanceof CimdFetchError) return text("This app could not be verified.", 400);
    throw error;
  }
}

// ---------- /mcp: the tools ----------

let supabase: { key: string; client: SupabaseClient } | null = null;

function database(env: Env): SupabaseClient {
  const key = `${env.SUPABASE_URL}\n${env.SUPABASE_KEY}`;
  if (supabase?.key !== key) {
    supabase = { key, client: createClient(env.SUPABASE_URL, env.SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) };
  }
  return supabase.client;
}

/** Wakes the website on Render. A Worker keeps going about 30 s after answering, less than a cold start, so this may be
 *  cut off; the website's runner also looks for queued jobs as it boots, so the scrape runs either way. */
async function wakeRender(env: Env): Promise<void> {
  const url = `${(env.WAKE_URL || env.RENDER_URL).replace(/\/$/, "")}/healthz`;
  const started = Date.now();
  // Logged so Workers Logs show whether a wake got through (a few seconds' request is enough to boot Render).
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(28_000) });
    console.log(`wakeRender ${url}: ${res.status} after ${Date.now() - started} ms`);
  } catch (error) {
    // Asleep servers time out; the request has done its job by then.
    console.log(`wakeRender ${url}: ${error instanceof Error ? error.message : String(error)} after ${Date.now() - started} ms`);
  }
}

async function mcp(req: Request, env: Env, ctx: McpContext): Promise<Response> {
  if (ctx.auth && !ctx.auth.scope.includes(SCOPES.read)) return insufficientScope(ctx.auth, [SCOPES.read]);
  if (!env.SUPABASE_URL || !env.SUPABASE_KEY || !env.RENDER_URL) return text("The goscrape connector isn't set up on this server (Supabase).", 503);
  const tools = createTools({
    data: createData(database(env)),
    siteUrl: env.RENDER_URL,
    wakeRender: () => ctx.waitUntil(wakeRender(env)),
    fetchSellerName,
    email: ctx.props?.email ?? null,
  });
  const scopes = ctx.auth?.scope ?? [];
  return createMcpHandler(() => buildServer(tools, scopes)).fetch(req);
}
