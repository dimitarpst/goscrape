const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { once } = require("node:events");
const { configureHosting } = require("../hosting");

const password = "test-admin-secret-at-least-16";
const config = {
    NODE_ENV: "production", PUBLIC_ORIGIN: "https://scrape.govrse.app",
    ADMIN_USER: "admin", ADMIN_PASSWORD: password
};
const authorization = `Basic ${Buffer.from(`admin:${password}`).toString("base64")}`;

async function serverFor(t, env = config) {
    const app = express();
    configureHosting(app, env);
    app.use((_req, res) => res.json({ reachedHandler: true }));
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
    return (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
}

test("production refuses to start without a strong admin secret and HTTPS origin", () => {
    assert.throws(() => configureHosting(express(), { NODE_ENV: "production" }), /ADMIN_PASSWORD/);
    assert.throws(() => configureHosting(express(), { ...config, PUBLIC_ORIGIN: "http://example.com" }), /HTTPS/);
});

test("public can browse but cannot read chats, scrape, or mutate data", async (t) => {
    t.mock.method(console, "log", () => {});
    const request = await serverFor(t);
    for (const path of ["/healthz", "/market", "/api/sellers", "/api/compare/cross"]) {
        assert.equal((await request(path)).status, 200);
    }
    assert.deepEqual(await (await request("/api/access")).json(), { canManage: false });
    for (const [path, method] of [
        ["/api/chat/sessions", "GET"], ["/API/CHAT/sessions", "GET"],
        ["/scrapePage", "GET"], ["/scrapePage/", "HEAD"],
        ["/api/sellers", "POST"], ["/api/snapshots/109", "DELETE"],
        ["/api/sellers/1/snapshots/import", "POST"]
    ]) {
        const response = await request(path, { method });
        assert.equal(response.status, 401, `${method} ${path}`);
        assert.match(response.headers.get("www-authenticate"), /^Basic/);
    }
});

test("admin can manage data, but cross-site admin requests are rejected", async (t) => {
    t.mock.method(console, "log", () => {});
    const request = await serverFor(t);
    const headers = { authorization };
    assert.deepEqual(await (await request("/api/access", { headers })).json(), { canManage: true });
    assert.equal((await request("/api/sellers", { method: "POST", headers })).status, 200);
    assert.equal((await request("/api/chat/sessions", { headers })).status, 200);
    assert.equal((await request("/admin", { headers, redirect: "manual" })).status, 302);
    assert.equal((await request("/api/sellers", { method: "POST", headers: {
        ...headers, origin: "https://evil.example"
    } })).status, 403);
    assert.equal((await request("/scrapePage", { headers: {
        ...headers, "sec-fetch-site": "cross-site"
    } })).status, 403);
    assert.equal((await request("/api/sellers", { method: "POST", headers: {
        authorization: `Basic ${Buffer.from("admin:wrong").toString("base64")}`
    } })).status, 401);
});

test("public API requests are limited and logs omit query strings and credentials", async (t) => {
    const logs = [];
    t.mock.method(console, "log", (line) => logs.push(line));
    const request = await serverFor(t);
    for (let i = 0; i < 120; i++) {
        assert.equal((await request("/api/access?secret=never-log-this", { headers: { authorization } })).status, 200);
    }
    const limited = await request("/api/access");
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get("retry-after")) > 0);
    assert.equal((await request("/healthz")).status, 200);
    assert.ok(!logs.join("\n").includes("never-log-this"));
    assert.ok(!logs.join("\n").includes(password));
});

test("local development stays usable without production credentials", async (t) => {
    const request = await serverFor(t, { NODE_ENV: "development" });
    assert.deepEqual(await (await request("/api/access")).json(), { canManage: true });
    assert.equal((await request("/api/chat/sessions")).status, 200);
    assert.equal((await request("/api/sellers", { method: "POST", headers: {
        origin: "http://127.0.0.1:5174"
    } })).status, 200);
});
