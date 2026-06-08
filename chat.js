const axios = require("axios");
const { TOOL_DEFINITIONS, createToolRunner } = require("./chatTools");

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "google/gemini-2.5-flash";
const MAX_TOOL_ROUNDS = 8;

function buildSystemPrompt(pageContext) {
    const ctx = pageContext ?? {};
    return `You are the goscrape assistant — an AI embedded in goscrape, a Kaleoz seller price-tracking app.

You help users understand diamond/RC deals, saved scrape snapshots, price comparisons, and sellers.

## App data you can access (via tools)
- Sellers (e.g. Elitedias 2382356, InblackmTH 5105106)
- Saved snapshots per seller per game (game 130 = Mobile Legends diamonds, game 525 = PGR rainbow cards)
- Snapshot items: listing name, quantity, total price, €/unit (pricePerDiamond)
- Comparisons between two snapshots (price & per-unit % changes)
- Cross-seller market comparison: same pack size across sellers, who has best €/unit

## Current user context
- Page: ${ctx.pathname ?? "/"}${ctx.search ?? ""}
- Seller ID: ${ctx.sellerId ?? "none"}
- Game ID: ${ctx.gameId ?? "none"}

## Behavior
- Use tools to fetch real data before answering factual questions. Do not guess prices or snapshot IDs.
- Be concise and helpful. Use € for prices.
- When the user wants to *see* something in the UI ("show me", "take me there", "open it"), call navigate_user with the correct path.
- After navigating, briefly explain what they'll see.
- You can suggest navigation even when answering — offer a "View in app" path when relevant.
- Known routes:
  - / — seller list
  - /market?gameId=130 — cross-seller comparison (best offer overall per pack size)
  - /seller/{sellerId}?gameId=130 — seller deals & scrape history
  - /seller/{sellerId}?gameId=130&snapshot={id} — view a specific saved snapshot
  - /seller/{sellerId}/compare?gameId=130&then={olderId}&now={newerId} — price comparison
  - /chat — full-page AI chat`;
}

async function callOpenRouter(messages, apiKey, model) {
    const response = await axios.post(
        OPENROUTER_URL,
        {
            model,
            messages,
            tools: TOOL_DEFINITIONS,
            tool_choice: "auto"
        },
        {
            headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
                "HTTP-Referer": "http://localhost:3000",
                "X-Title": "goscrape"
            },
            timeout: 120000
        }
    );

    return response.data.choices[0].message;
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

    const { messages, pageContext } = body;

    if (!Array.isArray(messages) || messages.length === 0) {
        const error = new Error("messages array is required");
        error.status = 400;
        throw error;
    }

    const model = process.env.OPENROUTER_MODEL || DEFAULT_MODEL;
    const actions = [];
    const runTool = createToolRunner(actions);

    const conversation = [
        { role: "system", content: buildSystemPrompt(pageContext) },
        ...messages.map((m) => ({
            role: m.role,
            content: m.content
        }))
    ];

    let assistantMessage = null;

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

            conversation.push({
                role: "tool",
                tool_call_id: toolCall.id,
                content: JSON.stringify(result)
            });
        }
    }

    return {
        message: assistantMessage?.content?.trim() || "I couldn't generate a response.",
        actions
    };
}

module.exports = { handleChat };
