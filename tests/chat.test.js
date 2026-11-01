const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { handleChat, createAskHandler, describeToolCall } = require("../chat");

const fakeDb = {
    createChatSession: async (title) => ({ id: "session-1", title }),
    appendChatMessages: async () => []
};

function answerAfterTool(reply) {
    let round = 0;
    return async (conversation, options = {}) => {
        if (options.tool_choice === "none") return { content: reply };
        round += 1;
        if (round === 1) {
            return {
                content: null,
                tool_calls: [
                    {
                        id: "call-1",
                        function: {
                            name: "navigate_user",
                            arguments: JSON.stringify({ path: "/seller/2382356?gameId=130", reason: "Open Elitedias" })
                        }
                    }
                ]
            };
        }
        assert.equal(conversation.at(-1).role, "tool");
        return { content: reply };
    };
}

async function readLines(response) {
    const text = await response.text();
    return text.trim().split("\n").map((line) => JSON.parse(line));
}

async function withServer(app, run) {
    const server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    try {
        await run(`http://127.0.0.1:${server.address().port}`);
    } finally {
        server.close();
    }
}

test("a turn runs tools, reports what it is doing and stores the exchange", async () => {
    const statuses = [];
    const reply = "**Elitedias** is cheapest: 2,195 diamonds for €32.85 (€0.0150 per diamond).";
    const result = await handleChat(
        { messages: [{ role: "user", content: "who is cheapest?" }], pageContext: { pathname: "/" } },
        { complete: answerAfterTool(reply), db: fakeDb, onStatus: (text) => statuses.push(text) }
    );
    assert.equal(result.message, reply);
    assert.equal(result.sessionId, "session-1");
    assert.deepEqual(result.actions, [
        { type: "navigate", path: "/seller/2382356?gameId=130", label: "Open Elitedias" }
    ]);
    assert.deepEqual(statuses, ["Writing the answer…"]);
});

test("tool calls are described with the seller's name when the page knows it", () => {
    const ctx = { selectedSellerIds: ["1", "2"], selectedSellerNames: ["Elitedias", "Mooncell"] };
    assert.equal(describeToolCall("find_best_deals", { sellerId: "2" }, ctx), "Reading Mooncell's prices…");
    assert.equal(describeToolCall("find_best_deals", { sellerId: "9" }, ctx), "Finding the best deals…");
    assert.equal(describeToolCall("compare_sellers_cross", {}, ctx), "Comparing sellers…");
    assert.equal(describeToolCall("navigate_user", {}, ctx), null);
});

test("a missing message list is refused before any model call", async () => {
    await assert.rejects(
        handleChat({ messages: [] }, { complete: async () => assert.fail("no call expected"), db: fakeDb }),
        (error) => error.status === 400
    );
});

test("the ask route streams pings and statuses, then the answer", async () => {
    const app = express();
    app.use(express.json());
    const slowComplete = async (...args) => {
        await new Promise((resolve) => setTimeout(resolve, 40));
        return answerAfterTool("Elitedias wins at €0.0150 per diamond, 2,195 for €32.85.")(...args);
    };
    app.post("/api/ask", createAskHandler({ complete: slowComplete, db: fakeDb, heartbeatMs: 10 }));

    await withServer(app, async (origin) => {
        const response = await fetch(`${origin}/api/ask`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: [{ role: "user", content: "who wins?" }] })
        });
        assert.equal(response.status, 200);
        assert.match(response.headers.get("content-type"), /x-ndjson/);
        const lines = await readLines(response);
        assert.ok(lines.some((line) => line.type === "ping"), "keeps the connection warm");
        assert.ok(lines.some((line) => line.type === "status" && line.text === "Writing the answer…"));
        const done = lines.at(-1);
        assert.equal(done.type, "done");
        assert.match(done.message, /Elitedias/);
        assert.equal(done.sessionId, "session-1");
    });
});

test("the ask route reports a failure as its last line", async () => {
    const app = express();
    app.use(express.json());
    app.post("/api/ask", createAskHandler({ complete: async () => assert.fail("no call"), db: fakeDb }));

    await withServer(app, async (origin) => {
        const response = await fetch(`${origin}/api/ask`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: [] })
        });
        const lines = await readLines(response);
        assert.deepEqual(lines.at(-1), { type: "error", status: 400, error: "messages array is required" });
    });
});
