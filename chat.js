const axios = require("axios");
const defaultDb = require("./db");
const {
    TOOL_DEFINITIONS,
    createToolRunner,
    runComparePurchaseOptions,
    resolveContextSellerIds,
    resolveContextGameId
} = require("./chatTools");
const {
    parsePurchaseStrategies,
    formatPurchaseAnswer,
    isWeakAssistantResponse
} = require("./purchaseIntent");

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "google/gemini-2.5-flash";
const MAX_TOOL_ROUNDS = 8;
const HEARTBEAT_MS = 10000;

function formatPageContext(ctx) {
    const lines = [`Page: ${ctx.pathname ?? "/"}${ctx.search ?? ""}`];

    if (ctx.page === "market" || ctx.pathname === "/" || ctx.pathname === "/market") {
        lines.push("View: Home — the whole market, every seller's price per pack");
    } else if (ctx.page === "seller" || ctx.pathname?.startsWith("/seller/")) {
        lines.push("View: One seller's prices");
    } else if (ctx.page === "compare") {
        lines.push("View: What changed between two scrapes of one seller");
    } else if (ctx.page === "chat") {
        lines.push("View: The Ask screen");
    }

    if (ctx.sellerId) {
        lines.push(
            `Current seller: ${ctx.sellerName ? `${ctx.sellerName} (${ctx.sellerId})` : ctx.sellerId}`
        );
    }

    if (ctx.selectedSellerIds?.length) {
        const names = ctx.selectedSellerNames?.length
            ? ctx.selectedSellerNames
                  .map((name, index) => `${name} (${ctx.selectedSellerIds[index]})`)
                  .join(", ")
            : ctx.selectedSellerIds.join(", ");
        lines.push(`Sellers being compared (${ctx.selectedSellerIds.length}): ${names}`);
    }

    if (ctx.gameId) {
        lines.push(
            `Game: ${ctx.gameId}${ctx.gameName ? ` — ${ctx.gameName}` : ""}`
        );
    }

    return lines.join("\n");
}

function buildSystemPrompt(pageContext, preloadedData) {
    const ctx = pageContext ?? {};
    let prompt = `You are the goscrape assistant — an AI embedded in goscrape, a Kaleoz seller price-tracking app.

You help users understand diamond/RC deals, saved scrape snapshots, price comparisons, and sellers.

## App data you can access (via tools)
- Sellers (e.g. Elitedias 2382356, InblackmTH 5105106)
- Saved snapshots per seller per game (game 130 = Mobile Legends diamonds, game 525 = PGR rainbow cards)
- Snapshot items: listing name, quantity, total price, €/unit (pricePerDiamond)
- Comparisons between two snapshots (price & per-unit % changes)
- Cross-seller market comparison: same pack size across sellers, who has best €/unit
- Purchase strategy comparison: one pack vs multiple packs (e.g. 600 RC vs 119+71+28)

## Current user context — USE THIS automatically
${formatPageContext(ctx)}

When the user is on Home, default to the **sellers being compared** and the **game** from context — do not ask which sellers unless they explicitly want different ones.
When the user is on a seller page, default to **that seller** and **that game** unless they ask about others.
When the user names a seller, look its ID up with list_sellers and use that seller's latest snapshot (find_best_deals or get_snapshot).

## Critical behavior — follow every time
1. **Always answer the question with real numbers** (€ totals, €/unit, savings, recommendation) in your message. Never reply with only navigation or "I'll take you there."
2. **Fetch data with tools first**, then write a complete answer, then call navigate_user if a page would help them see it.
3. The user wants **both**: a full written answer **and** navigation when relevant — in the **same turn**.
4. If they are already on the right page, still answer fully; navigation is optional when already there.
5. Be concise but include the math: show each option's total cost, €/unit, which wins, and by how much.
6. "Best value" means the lowest €/unit. The price shown is what the buyer pays at checkout.
7. Offers with oneTimePerAccount work **once per game account** (they use the game's first top-up bonus of that tier): say so whenever you name one, and never suggest buying one twice. One-time offers the user has already used are left out of the tool data.
8. **Link every offer you name** to its Kaleoz listing as a markdown link, e.g. [Elitedias · 257 diamonds](listingUrl), using the listingUrl from the tool data. If a listing has no listingUrl, name it without a link. Never invent or guess a URL.

## Purchase / bundle questions
When the user asks "should I buy 600 RC or 119+71+28" (or similar):
- Call compare_purchase_options with each strategy's pack sizes
- Explain total cost per seller, cheapest option, €/unit if quantities differ
- Recommend the better buy with exact € savings
- Then navigate to Home with the relevant gameId if useful

## Known routes
- /?gameId=130 — Home: every seller's price for every pack, cheapest marked
- /sellers — the list of followed sellers
- /seller/{sellerId}?gameId=130 — one seller's prices and scrape history
- /seller/{sellerId}?gameId=130&snapshot={id} — a specific saved snapshot
- /seller/{sellerId}/compare?gameId=130&then={olderId}&now={newerId} — what changed between two scrapes
- /ask — this chat`;

    if (preloadedData) {
        prompt += `\n\n## Preloaded calculation (already fetched — use these exact numbers in your answer)
${JSON.stringify(preloadedData, null, 2)}`;
    }

    return prompt;
}

/** One round trip to OpenRouter. Returns the assistant message. */
async function completeWithOpenRouter(messages, options = {}) {
    const apiKey = process.env.OPENROUTER_API_KEY;
    const model = process.env.OPENROUTER_MODEL || DEFAULT_MODEL;
    const payload = {
        model,
        messages,
        tools: TOOL_DEFINITIONS,
        tool_choice: options.tool_choice ?? "auto"
    };

    if (options.tool_choice === "none") {
        delete payload.tools;
    }

    const response = await axios.post(OPENROUTER_URL, payload, {
        headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "HTTP-Referer": process.env.PUBLIC_ORIGIN || "http://localhost:3000",
            "X-Title": "goscrape"
        },
        timeout: 120000
    });

    return response.data.choices[0].message;
}

function buildMarketNavigateAction(purchaseData, pageContext) {
    if (!purchaseData?.marketPath) return null;

    const currentPath = `${pageContext?.pathname ?? ""}${pageContext?.search ?? ""}`;
    const targetPath = purchaseData.marketPath;

    if (currentPath === targetPath) return null;

    const currentUrl = new URL(currentPath || "/", "http://local");
    const targetUrl = new URL(targetPath, "http://local");

    const isHome = (url) => url.pathname === "/" || url.pathname === "/market";
    if (
        isHome(currentUrl) &&
        isHome(targetUrl) &&
        currentUrl.searchParams.get("gameId") === targetUrl.searchParams.get("gameId")
    ) {
        return null;
    }

    return {
        type: "navigate",
        path: purchaseData.marketPath,
        label: `View ${purchaseData.gameName ?? "market"} comparison`
    };
}

async function handlePurchaseQuestion(userText, pageContext, actions, email = null) {
    const strategies = parsePurchaseStrategies(userText);
    if (!strategies) return null;

    const purchaseData = await runComparePurchaseOptions(
        resolveContextGameId({}, pageContext),
        resolveContextSellerIds({}, pageContext),
        strategies,
        email
    );

    const message = formatPurchaseAnswer(purchaseData);
    const navAction = buildMarketNavigateAction(purchaseData, pageContext);
    if (navAction) actions.push(navAction);

    return { message, purchaseData };
}

function sessionTitleFromMessage(text) {
    const trimmed = text.trim().replace(/\s+/g, " ");
    if (!trimmed) return "New chat";
    return trimmed.length > 72 ? `${trimmed.slice(0, 72)}…` : trimmed;
}

async function persistChatExchange(db, sessionId, userText, assistantText, actions) {
    let activeSessionId = sessionId;

    if (!activeSessionId) {
        const session = await db.createChatSession(sessionTitleFromMessage(userText));
        activeSessionId = session.id;
    }

    await db.appendChatMessages(activeSessionId, [
        { role: "user", content: userText },
        {
            role: "assistant",
            content: assistantText,
            actions: actions.length > 0 ? actions : null
        }
    ]);

    return activeSessionId;
}

/** What the user sees while a tool runs, e.g. "Reading Elitedias prices…". */
function describeToolCall(name, args, pageContext) {
    const ctx = pageContext ?? {};
    const names = new Map();
    (ctx.selectedSellerIds ?? []).forEach((id, index) => {
        const label = ctx.selectedSellerNames?.[index];
        if (label) names.set(String(id), label);
    });
    if (ctx.sellerId && ctx.sellerName) names.set(String(ctx.sellerId), ctx.sellerName);
    const seller = args?.sellerId ? names.get(String(args.sellerId)) : null;

    switch (name) {
        case "get_app_overview":
            return "Looking over your sellers…";
        case "list_sellers":
            return "Listing your sellers…";
        case "list_snapshots":
            return seller ? `Finding ${seller}'s scrapes…` : "Finding past scrapes…";
        case "get_snapshot":
            return "Reading a scrape…";
        case "compare_snapshots":
            return "Comparing two scrapes…";
        case "find_best_deals":
            return seller ? `Reading ${seller}'s prices…` : "Finding the best deals…";
        case "compare_sellers_cross":
            return "Comparing sellers…";
        case "compare_purchase_options":
            return "Pricing the options…";
        default:
            return null;
    }
}

/**
 * Answer one chat turn. `options.complete` makes the model call (OpenRouter by
 * default), `options.db` stores the exchange and `options.onStatus` hears a
 * short line whenever a tool runs, so the screen can say what is happening.
 */
async function handleChat(body, options = {}) {
    const complete = options.complete ?? completeWithOpenRouter;
    const db = options.db ?? defaultDb;
    const onStatus = options.onStatus ?? (() => {});

    if (!options.complete && !process.env.OPENROUTER_API_KEY) {
        const error = new Error("The assistant is not set up yet: OPENROUTER_API_KEY is missing.");
        error.status = 503;
        throw error;
    }

    const { messages, pageContext, sessionId } = body ?? {};

    if (!Array.isArray(messages) || messages.length === 0) {
        const error = new Error("messages array is required");
        error.status = 400;
        throw error;
    }

    const actions = [];
    const lastUserMessage = [...messages].reverse().find((m) => m.role === "user");
    const userText = lastUserMessage?.content ?? "";

    const purchaseResult = await handlePurchaseQuestion(
        userText,
        pageContext,
        actions,
        options.email ?? null
    );
    if (purchaseResult) {
        let activeSessionId = null;
        try {
            activeSessionId = await persistChatExchange(
                db,
                sessionId,
                userText,
                purchaseResult.message,
                actions
            );
        } catch (err) {
            console.error("Chat persist error:", err.message);
        }

        return {
            message: purchaseResult.message,
            actions,
            sessionId: activeSessionId
        };
    }

    const runTool = createToolRunner(actions, pageContext, { email: options.email ?? null });
    const conversation = [
        { role: "system", content: buildSystemPrompt(pageContext) },
        ...messages.map((m) => ({
            role: m.role,
            content: m.content
        }))
    ];

    let assistantMessage = null;
    let hadToolResults = false;

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        assistantMessage = await complete(conversation);

        if (!assistantMessage.tool_calls?.length) {
            break;
        }

        conversation.push({
            role: "assistant",
            content: assistantMessage.content ?? null,
            tool_calls: assistantMessage.tool_calls
        });

        for (const toolCall of assistantMessage.tool_calls) {
            let args = {};
            try {
                args = JSON.parse(toolCall.function.arguments || "{}");
            } catch {
                args = {};
            }

            const status = describeToolCall(toolCall.function.name, args, pageContext);
            if (status) onStatus(status);

            let result;
            try {
                result = await runTool(toolCall.function.name, args);
            } catch (err) {
                result = { error: err.message };
            }

            hadToolResults = true;

            conversation.push({
                role: "tool",
                tool_call_id: toolCall.id,
                content: JSON.stringify(result)
            });
        }
        onStatus("Writing the answer…");
    }

    let message = assistantMessage?.content?.trim() || "";

    if (isWeakAssistantResponse(message) && hadToolResults) {
        conversation.push({
            role: "user",
            content:
                "Write the full answer now using the tool results. Include € totals, €/unit, which option wins, and savings. Do not say only that you will navigate."
        });

        const synthesis = await complete(conversation, { tool_choice: "none" });
        message = synthesis?.content?.trim() || message;
    }

    if (isWeakAssistantResponse(message) && hadToolResults) {
        message =
            "I pulled the data but couldn't format a clear answer. Try asking again with specific pack sizes or seller names.";
    }

    let activeSessionId = null;
    try {
        activeSessionId = await persistChatExchange(
            db,
            sessionId,
            userText,
            message || "I couldn't generate a response.",
            actions
        );
    } catch (err) {
        console.error("Chat persist error:", err.message);
    }

    return {
        message: message || "I couldn't generate a response.",
        actions,
        sessionId: activeSessionId
    };
}

/**
 * The Express handler for a chat turn. The answer can take a minute, so the
 * response starts at once and stays alive: one JSON object per line, a ping
 * every few seconds, a status line whenever a tool runs, then the answer (or
 * the error) as the last line.
 */
function createAskHandler(options = {}) {
    const heartbeatMs = options.heartbeatMs ?? HEARTBEAT_MS;
    return async function askHandler(req, res) {
        res.status(200);
        res.set("Content-Type", "application/x-ndjson; charset=utf-8");
        res.set("Cache-Control", "no-store");
        res.set("X-Accel-Buffering", "no");
        res.flushHeaders();

        const send = (payload) => {
            if (res.writableEnded || res.destroyed) return;
            res.write(`${JSON.stringify(payload)}\n`);
        };
        const heartbeat = setInterval(() => send({ type: "ping" }), heartbeatMs);
        res.on("close", () => clearInterval(heartbeat));

        try {
            const result = await handleChat(req.body, {
                ...options,
                email: res.locals?.email ?? null,
                onStatus: (text) => send({ type: "status", text })
            });
            send({ type: "done", ...result });
        } catch (error) {
            const status = error.status || 500;
            if (status >= 500) {
                console.error("Chat error:", error.message);
            }
            send({ type: "error", status, error: error.message });
        } finally {
            clearInterval(heartbeat);
            res.end();
        }
    };
}

module.exports = { handleChat, createAskHandler, describeToolCall, buildSystemPrompt };
