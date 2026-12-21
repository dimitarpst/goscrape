// The MCP surface over Streamable HTTP, as an AI app calls it: which tools each scope gets, their annotations, and what a
// call returns (structured, no pictures, tool errors as isError).
import assert from "node:assert/strict";
import { test } from "node:test";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { createData } from "../src/data.ts";
import { ALL_SCOPES, buildServer, SCOPES } from "../src/server.ts";
import { createTools } from "../src/tools.ts";
import { ELITE, seed } from "./fixtures.ts";
import { fakeSupabase } from "./fakeSupabase.ts";

function endpoint(scopes: readonly string[]) {
  const fake = fakeSupabase(seed());
  const tools = createTools({ data: createData(fake.client), siteUrl: "https://scrape.govrse.app", wakeRender: () => {}, fetchSellerName: async () => null });
  const handler = createMcpHandler(() => buildServer(tools, scopes));
  let id = 0;
  return async (method: string, params: Record<string, unknown> = {}) => {
    const response = await handler.fetch(
      new Request("https://mcp.example/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
        body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
      }),
    );
    assert.equal(response.status, 200);
    const body = await response.text();
    const json = body.trim().startsWith("{") ? body : body.split("\n").find((line) => line.startsWith("data:"))!.slice(5);
    return JSON.parse(json) as { result?: any; error?: any };
  };
}

const READ_TOOLS = ["best_for_budget", "best_for_target", "best_value", "compare_purchase_options", "compare_snapshots", "get_overview", "get_snapshot", "list_sellers", "list_snapshots", "list_used_offers", "price_history", "scrape_status"];

test("a read-only token sees only the read tools; scrape and manage come with their scopes", async () => {
  const names = async (scopes: readonly string[]) => ((await endpoint(scopes)("tools/list")).result.tools as { name: string }[]).map((t) => t.name).sort();
  assert.deepEqual(await names([SCOPES.read]), READ_TOOLS);
  assert.deepEqual(await names([SCOPES.read, SCOPES.scrape]), [...READ_TOOLS, "scrape", "stop_scrape"].sort());
  assert.deepEqual(await names([SCOPES.read, SCOPES.manage]), [...READ_TOOLS, "add_seller", "delete_snapshot", "mark_offer_used", "remove_seller", "unmark_offer_used"].sort());
  assert.equal((await names(ALL_SCOPES)).length, 19);
});

test("annotations: reads are read-only, deletes are destructive", async () => {
  const { tools } = (await endpoint(ALL_SCOPES)("tools/list")).result as { tools: { name: string; annotations: Record<string, boolean>; inputSchema: Record<string, unknown> }[] };
  const by = Object.fromEntries(tools.map((t) => [t.name, t]));
  for (const name of READ_TOOLS) assert.equal(by[name].annotations.readOnlyHint, true, name);
  for (const name of ["remove_seller", "delete_snapshot"]) assert.equal(by[name].annotations.destructiveHint, true, name);
  for (const name of ["scrape", "stop_scrape", "add_seller"]) assert.deepEqual([by[name].annotations.readOnlyHint, by[name].annotations.destructiveHint], [false, false], name);
  assert.deepEqual((by.scrape.inputSchema.properties as Record<string, { anyOf?: unknown[] }>).sellers.anyOf?.length, 2, '"all" or a list');
});

test("initialize carries the instructions", async () => {
  const init = (await endpoint([SCOPES.read])("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } })).result;
  assert.equal(init.serverInfo.name, "goscrape");
  assert.equal(init.protocolVersion, "2025-06-18");
  assert.match(init.instructions, /€ per diamond/);
  assert.match(init.instructions, /Weekly Diamond Pass is counted as 220 diamonds/);
  assert.match(init.instructions, /listingUrl/);
  const older = (await endpoint([SCOPES.read])("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1" } })).result;
  assert.equal(older.protocolVersion, "2025-03-26", "gowake's two protocol versions both work");
});

test("a call returns text and structured content without pictures; a bad call is a tool error", async () => {
  const rpc = endpoint(ALL_SCOPES);
  const ok = (await rpc("tools/call", { name: "get_snapshot", arguments: { sellerId: ELITE } })).result;
  assert.equal(ok.isError, undefined);
  assert.equal(ok.structuredContent.snapshotId, 2);
  assert.deepEqual(JSON.parse(ok.content[0].text), ok.structuredContent);
  assert.ok(!ok.content[0].text.includes("imageUrl"));
  const bad = (await rpc("tools/call", { name: "get_snapshot", arguments: { snapshotId: 999 } })).result;
  assert.equal(bad.isError, true);
  assert.match(bad.content[0].text, /Snapshot 999 not found/);
  const invalid = await rpc("tools/call", { name: "scrape", arguments: { game: "999" } });
  assert.ok(invalid.error || invalid.result?.isError, "an unknown game is refused by the schema");
});

test("without the scope a write tool can't be called", async () => {
  const result = await endpoint([SCOPES.read])("tools/call", { name: "delete_snapshot", arguments: { snapshotId: 1 } });
  assert.ok(result.error || result.result?.isError);
});

test("the app: a ui:// page per view, in the MCP Apps type, and each answer tool linked to its view", async () => {
  const call = endpoint(ALL_SCOPES);
  const resources = (await call("resources/list")).result.resources as { uri: string; mimeType: string }[];
  assert.deepEqual(resources.map((r) => r.uri).sort(), ["ui://goscrape/market", "ui://goscrape/overview", "ui://goscrape/plan", "ui://goscrape/scrape", "ui://goscrape/snapshot"]);
  assert.ok(resources.every((r) => r.mimeType === "text/html;profile=mcp-app"));

  const read = (await call("resources/read", { uri: "ui://goscrape/scrape" })).result.contents[0];
  assert.equal(read.mimeType, "text/html;profile=mcp-app");
  assert.match(read.text, /^<!doctype html>/);
  assert.match(read.text, /data-view="scrape"/);
  assert.doesNotMatch(read.text, /__(?:VIEW|GO_FONT|ML_ICON|PGR_ICON)__/);
  assert.deepEqual(read._meta.ui.csp.resourceDomains, ["https://fonts.googleapis.com", "https://fonts.gstatic.com"]);

  const tools = (await call("tools/list")).result.tools as { name: string; _meta?: { ui?: { resourceUri: string } } }[];
  const views = Object.fromEntries(tools.filter((t) => t._meta?.ui).map((t) => [t.name, t._meta!.ui!.resourceUri]));
  assert.deepEqual(views, {
    get_overview: "ui://goscrape/overview",
    get_snapshot: "ui://goscrape/snapshot",
    best_value: "ui://goscrape/market",
    best_for_budget: "ui://goscrape/plan",
    best_for_target: "ui://goscrape/plan",
    scrape_status: "ui://goscrape/scrape",
    scrape: "ui://goscrape/scrape",
  });
});
