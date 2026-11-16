// End-to-end check against `npm run dev` (http://localhost:8790), signing in the way an AI app (here, Claude) does: discovery, the 401,
// dynamic registration, PKCE, /authorize, the emailed link, Continue, the token, then MCP over Streamable HTTP.
// The emailed link is printed by the dev server (DEV_LOG_LINKS=1 in .dev.vars); point DEV_LOG at a file holding
// that output to go past the email step:  npx wrangler dev > dev.log  and  DEV_LOG=dev.log npm run smoke
// Uses no real Supabase or email: tool calls are expected to fail on .dev.vars's fake SUPABASE_URL.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const ORIGIN = process.env.BASE_URL ?? "http://localhost:8790";
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const b64url = (buf) => buf.toString("base64url");
const step = (name) => console.log(`ok  ${name}`);
const unescapeHtml = (s) => s.replace(/&#(\d+);/g, (_, c) => String.fromCharCode(Number(c)));

const health = await fetch(`${ORIGIN}/health`);
assert.equal(health.status, 200);
step("GET /health");

const as = await (await fetch(`${ORIGIN}/.well-known/oauth-authorization-server`)).json();
assert.equal(as.issuer, ORIGIN);
assert.deepEqual(as.scopes_supported, ["goscrape:read", "goscrape:scrape", "goscrape:manage"]);
assert.equal(as.client_id_metadata_document_supported, true);
step("authorization server metadata");

const pr = await fetch(`${ORIGIN}/.well-known/oauth-protected-resource/mcp`);
assert.equal(pr.status, 200);
assert.equal((await pr.json()).resource, `${ORIGIN}/mcp`);
step("protected resource metadata");

const anon = await fetch(`${ORIGIN}/mcp`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
assert.equal(anon.status, 401);
const challenge = anon.headers.get("www-authenticate");
assert.match(challenge, /^Bearer /);
assert.ok(challenge.includes(`resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`), challenge);
step("POST /mcp without a token: 401 with resource_metadata");

const badClient = await fetch(`${ORIGIN}/oauth/register`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ client_name: "Evil", redirect_uris: ["https://evil.example/cb"], token_endpoint_auth_method: "none" }),
});
assert.equal(badClient.status, 400);
step("registration refuses a redirect outside the allowed AI apps");

const client = await (
  await fetch(`${ORIGIN}/oauth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_name: "Claude", redirect_uris: [CALLBACK], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }),
  })
).json();
assert.ok(client.client_id);
step("dynamic client registration");

const verifier = b64url(randomBytes(32));
const query = new URLSearchParams({
  response_type: "code",
  client_id: client.client_id,
  redirect_uri: CALLBACK,
  scope: "goscrape:read",
  state: "s1",
  code_challenge: b64url(createHash("sha256").update(verifier).digest()),
  code_challenge_method: "S256",
  resource: `${ORIGIN}/mcp`,
});
const consent = await fetch(`${ORIGIN}/authorize?${query}`);
assert.equal(consent.status, 200);
const consentHtml = await consent.text();
assert.match(consentHtml, /Connect your AI to goscrape\?/);
assert.match(consentHtml, /Email me a link/);
const cookie = consent.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
const handle = unescapeHtml(consentHtml.match(/name="handle" value="([^"]+)"/)[1]);
step("GET /authorize renders the consent page");

const submit = (fields) =>
  fetch(`${ORIGIN}/authorize`, { method: "POST", redirect: "manual", headers: { cookie, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ handle, ...fields }) });

const early = await submit({ decision: "approve" });
assert.equal(early.status, 401);
step("Continue before the link is allowed: 401, still waiting");

// .dev.vars allows exactly one address, so the page doesn't ask for it; a posted address is still checked.
const OWNER = "owner@example.com";
const single = !consentHtml.includes('name="email"');
const withoutNonce = (html) => html.replace(/nonce-[A-Za-z0-9-]+|nonce="[^"]+"/g, "NONCE");
const notListed = await submit({ action: "send", email: "stranger@example.org" });
assert.equal(notListed.status, 200);
const notListedHtml = await notListed.text();
assert.match(notListedHtml, /If that address can sign in, a link is on its way/);
step("an address not on the list gets the neutral page");

const sent = await submit(single ? { action: "send" } : { action: "send", email: OWNER });
assert.equal(sent.status, 200);
const sentHtml = await sent.text();
if (single) assert.equal(withoutNonce(sentHtml), withoutNonce(notListedHtml));
const id = sentHtml.match(/status\?id=([0-9a-f]+)/)[1];
step(`the allowed address${single ? " (the only one, not asked for)" : ""}: the same page, the link sent in the background`);

const status = await (await fetch(`${ORIGIN}/authorize/status?id=${id}`)).json();
assert.deepEqual(status, { status: "pending" });
step("GET /authorize/status says pending");

const linkPage = await fetch(`${ORIGIN}/authorize/email`);
assert.equal(linkPage.status, 200);
assert.match(linkPage.headers.get("content-security-policy"), /script-src 'nonce-/);
step("the emailed link's page renders");

if (!process.env.DEV_LOG) {
  console.log("skip the rest: set DEV_LOG to the dev server's output file to follow the emailed link");
  process.exit(0);
}

await new Promise((r) => setTimeout(r, 500));
const log = readFileSync(process.env.DEV_LOG, "utf8");
const links = [...log.matchAll(/sign-in link for (\S+): (\S+)/g)];
assert.ok(links.length >= 1 && links.at(-1)[1] === OWNER, "a link was logged for the allowed address (at most 3 per 15 minutes)");
assert.ok(!log.includes("stranger@example.org"), "no link for an address not on the list");
const token = new URL(links.at(-1)[2]).hash.replace("#token=", "");
const tokenPost = (path, body) => fetch(`${ORIGIN}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const peek = await (await tokenPost("/authorize/email/peek", { token })).json();
assert.equal(peek.ok, true);
assert.equal(peek.client, "Claude");
assert.equal(peek.redirectHost, "claude.ai");
step("the link shows who asked, without being used up");

const allowed = await (await tokenPost("/authorize/email/answer", { token, decision: "allow" })).json();
assert.deepEqual(allowed, { ok: true, status: "allow" });
const again = await (await tokenPost("/authorize/email/answer", { token, decision: "allow" })).json();
assert.equal(again.ok, false);
assert.equal(again.reason, "used");
step("Allow works once");

assert.deepEqual(await (await fetch(`${ORIGIN}/authorize/status?id=${id}`)).json(), { status: "allow" });
step("the waiting page now sees allow");

const done = await submit({ decision: "approve" });
assert.equal(done.status, 303);
const back = new URL(done.headers.get("location"));
assert.equal(`${back.origin}${back.pathname}`, CALLBACK);
assert.equal(back.searchParams.get("state"), "s1");
step("Continue: a real 303 back to the AI app with the code");

const tokens = await (
  await fetch(`${ORIGIN}/oauth/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: back.searchParams.get("code"), redirect_uri: CALLBACK, client_id: client.client_id, code_verifier: verifier, resource: `${ORIGIN}/mcp` }),
  })
).json();
assert.equal(tokens.scope, "goscrape:read goscrape:scrape goscrape:manage");
step("token exchange: all three scopes");

let rpcId = 0;
async function rpc(method, params = {}) {
  const r = await fetch(`${ORIGIN}/mcp`, {
    method: "POST",
    headers: { authorization: `Bearer ${tokens.access_token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  assert.equal(r.status, 200, await r.clone().text());
  const body = await r.text();
  const data = body.trim().startsWith("{") ? body : body.split("\n").find((l) => l.startsWith("data:")).slice(5);
  return JSON.parse(data);
}

const init = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" } });
assert.equal(init.result.serverInfo.name, "goscrape");
assert.match(init.result.instructions, /€ per diamond/);
step(`initialize (protocol ${init.result.protocolVersion})`);

const list = await rpc("tools/list");
const names = list.result.tools.map((t) => t.name).sort();
assert.deepEqual(names, ["add_seller", "best_for_budget", "best_for_target", "best_value", "compare_purchase_options", "compare_snapshots", "delete_snapshot", "get_overview", "get_snapshot", "list_sellers", "list_snapshots", "price_history", "remove_seller", "scrape", "scrape_status", "stop_scrape"]);
step(`tools/list: ${names.length} tools`);

const call = await rpc("tools/call", { name: "list_sellers", arguments: {} });
assert.equal(call.result.isError, true);
assert.match(call.result.content[0].text, /Database|fetch/i);
step("tools/call reaches the data layer (the fake Supabase URL fails, as it should)");

console.log("smoke test passed");
