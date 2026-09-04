const axios = require("axios");
const db = require("./db");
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

function formatPageContext(ctx) {
    const lines = [`Page: ${ctx.pathname ?? "/"}${ctx.search ?? ""}`];

    if (ctx.page === "market" || ctx.pathname === "/market") {
        lines.push("View: Cross-seller market comparison (/market)");
    } else if (ctx.page === "seller" || ctx.pathname?.startsWith("/seller/")) {
        lines.push("View: Individual seller deals");
    } else if (ctx.page === "compare") {
        lines.push("View: Snapshot history comparison");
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
        lines.push(`Selected sellers in comparison (${ctx.selectedSellerIds.length}): ${names}`);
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

When the user is on /market, default to their **selected sellers** and **game** from context — do not ask which sellers unless they explicitly want different ones.
When the user is on a seller page, default to **that seller** and **that game** unless they ask about others.

## Critical behavior — follow every time
1. **Always answer the question with real numbers** (€ totals, €/unit, savings, recommendation) in your message. Never reply with only navigation or "I'll take you there."
2. **Fetch data with tools first**, then write a complete answer, then call navigate_user if a page would help them see it.
3. The user wants **both**: a full written answer **and** navigation when relevant — in the **same turn**.
4. If they are already on the right page, still answer fully; navigation is optional when already there.
5. Be concise but include the math: show each option's total cost, €/unit, which wins, and by how much.

## Purchase / bundle questions
When the user asks "should I buy 600 RC or 119+71+28" (or similar):
- Call compare_purchase_options with each strategy's pack sizes
- Explain total cost per seller, cheapest option, €/unit if quantities differ
- Recommend the better buy with exact € savings
- Then navigate to /market with the relevant gameId and sellers if useful

## Known routes
- / — seller list
- /market?gameId=525&sellers=2382356,5105106 — cross-seller comparison with selected sellers
- /seller/{sellerId}?gameId=130 — seller deals & scrape history
- /seller/{sellerId}?gameId=130&snapshot={id} — view a specific saved snapshot
- /seller/{sellerId}/compare?gameId=130&then={olderId}&now={newerId} — price comparison
- /chat — full-page AI chat`;

    if (preloadedData) {
        prompt += `\n\n## Preloaded calculation (already fetched — use these exact numbers in your answer)
${JSON.stringify(preloadedData, null, 2)}`;
    }

    return prompt;
}

async function callOpenRouter(messages, apiKey, model, options = {}) {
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
            "HTTP-Referer": "http://localhost:3000",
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

    if (
        currentUrl.pathname === "/market" &&
        targetUrl.pathname === "/market" &&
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

async function handlePurchaseQuestion(userText, pageContext, actions) {
    const strategies = parsePurchaseStrategies(userText);
    if (!strategies) return null;

    const purchaseData = await runComparePurchaseOptions(
        resolveContextGameId({}, pageContext),
        resolveContextSellerIds({}, pageContext),
        strategies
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

async function persistChatExchange(sessionId, userText, assistantText, actions) {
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

async function handleChat(body) {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
        const error = new Error(
            "OPENROUTER_API_KEY is not set. Add it to your .env file."
        );
        error.status = 503;
        throw error;
    }

    const { messages, pageContext, sessionId } = body;

    if (!Array.isArray(messages) || messages.length === 0) {
        const error = new Error("messages array is required");
        error.status = 400;
        throw error;
    }

    const model = process.env.OPENROUTER_MODEL || DEFAULT_MODEL;
    const actions = [];
    const lastUserMessage = [...messages].reverse().find((m) => m.role === "user");
    const userText = lastUserMessage?.content ?? "";

    const purchaseResult = await handlePurchaseQuestion(
        userText,
        pageContext,
        actions
    );
    if (purchaseResult) {
        let activeSessionId = null;
        try {
            activeSessionId = await persistChatExchange(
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

    const runTool = createToolRunner(actions, pageContext);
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
        assistantMessage = await callOpenRouter(conversation, apiKey, model);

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
    }

    let message = assistantMessage?.content?.trim() || "";

    if (isWeakAssistantResponse(message) && hadToolResults) {
        conversation.push({
            role: "user",
            content:
                "Write the full answer now using the tool results. Include € totals, €/unit, which option wins, and savings. Do not say only that you will navigate."
        });

        const synthesis = await callOpenRouter(conversation, apiKey, model, {
            tool_choice: "none"
        });
        message = synthesis?.content?.trim() || message;
    }

    if (isWeakAssistantResponse(message) && hadToolResults) {
        message =
            "I pulled the data but couldn't format a clear answer. Try asking again with specific pack sizes or seller names.";
    }

    let activeSessionId = null;
    try {
        activeSessionId = await persistChatExchange(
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

module.exports = { handleChat };
