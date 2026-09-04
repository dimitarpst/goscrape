function extractPackSizes(text) {
    const numbers = [...text.matchAll(/\d+/g)]
        .map((match) => Number.parseInt(match[0], 10))
        .filter((value) => value > 0 && value <= 50000);

    return [...new Set(numbers)];
}

function packsFromSegment(segment) {
    const numbers = extractPackSizes(segment);
    if (numbers.length === 0) return null;

    return {
        label:
            numbers.length === 1
                ? `${numbers[0]} RC`
                : `${numbers.join(" + ")} RC`,
        packs: numbers
    };
}

function parsePurchaseStrategies(text) {
    if (!text || typeof text !== "string") return null;

    const lower = text.toLowerCase();
    const looksLikeComparison =
        /cheaper|better|best|compare|vs\.?|versus|instead|separately|or buy|should i buy|worth it|which.*buy/.test(
            lower
        );

    if (!looksLikeComparison) return null;

    const splitPattern =
        /\s+(?:cheaper\s+than|better\s+than|compared\s+to|rather\s+than|vs\.?|versus)\s+(?:buying\s+|getting\s+)?/i;
    const orPattern = /\s+or\s+(?:buy(?:ing)?\s+)?/i;

    let segments = text.split(splitPattern);
    if (segments.length < 2) {
        segments = text.split(orPattern);
    }

    if (segments.length < 2) return null;

    const strategies = segments
        .map((segment) => packsFromSegment(segment))
        .filter(Boolean);

    if (strategies.length < 2) return null;

    const allPacks = strategies.flatMap((strategy) => strategy.packs);
    if (allPacks.length < 2) return null;

    return strategies;
}

function formatPurchaseAnswer(data) {
    if (data.error) {
        return `I couldn't run that comparison: ${data.error}`;
    }

    const lines = [];
    const unitLabel = data.gameId === "525" ? "RC" : "diamonds";

    lines.push(
        `Here's the comparison${data.gameName ? ` for **${data.gameName}**` : ""} using your latest saved snapshots:\n`
    );

    for (const strategy of data.strategies) {
        lines.push(`**${strategy.label}** — ${strategy.totalQuantity} ${unitLabel} total`);

        if (!strategy.cheapest) {
            lines.push(`Not available at the selected sellers.\n`);
            continue;
        }

        for (const option of strategy.options.slice(0, 4)) {
            lines.push(
                `- ${option.sellerName}: **€${option.totalPrice}** total · **€${option.avgPricePerUnit}/${unitLabel}**`
            );
            if (option.breakdown.length > 1) {
                lines.push(
                    `  ${option.breakdown.map((entry) => `${entry.quantity} → €${entry.price}`).join(" + ")}`
                );
            }
        }

        lines.push(
            `  → Cheapest: **${strategy.cheapest.sellerName}** at **€${strategy.cheapest.totalPrice}**\n`
        );
    }

    const priced = data.strategies.filter((strategy) => strategy.cheapest);
    if (priced.length >= 2) {
        const byUnit = [...priced].sort(
            (a, b) =>
                Number.parseFloat(a.cheapest.avgPricePerUnit) -
                Number.parseFloat(b.cheapest.avgPricePerUnit)
        );
        const bestUnit = byUnit[0];
        const other = byUnit[1];

        lines.push("**Verdict**");

        if (bestUnit.totalQuantity !== other.totalQuantity) {
            lines.push(
                `These options give different amounts (${bestUnit.totalQuantity} vs ${other.totalQuantity} ${unitLabel}), so compare **€/${unitLabel}**:`
            );
            lines.push(
                `- **${bestUnit.label}**: €${bestUnit.cheapest.avgPricePerUnit}/${unitLabel} at ${bestUnit.cheapest.sellerName} (€${bestUnit.cheapest.totalPrice} total)`
            );
            lines.push(
                `- **${other.label}**: €${other.cheapest.avgPricePerUnit}/${unitLabel} at ${other.cheapest.sellerName} (€${other.cheapest.totalPrice} total)`
            );

            const unitDiff =
                Number.parseFloat(other.cheapest.avgPricePerUnit) -
                Number.parseFloat(bestUnit.cheapest.avgPricePerUnit);
            if (unitDiff > 0) {
                lines.push(
                    `\n**${bestUnit.label}** is better on €/${unitLabel} — you save **€${unitDiff.toFixed(6)}/${unitLabel}** vs ${other.label}.`
                );
            } else {
                lines.push(`\n**${other.label}** is slightly better on €/${unitLabel}.`);
            }
        } else if (data.recommendation) {
            lines.push(
                `**${data.recommendation.winningStrategy}** wins — **€${data.recommendation.totalPrice}** at **${data.recommendation.winningSeller}** (saves **€${data.recommendation.savingsVsNextStrategy}** vs ${data.recommendation.comparedAgainst}).`
            );
        }
    }

    return lines.join("\n");
}

function isWeakAssistantResponse(content) {
    if (!content || typeof content !== "string") return true;

    const trimmed = content.trim();
    if (trimmed.length < 40) return true;
    if (!/€|\d+\.\d{2,}/.test(trimmed)) return true;

    return /take you to|i'll show you|open the|navigate|view the.*comparison/i.test(
        trimmed
    ) && !/€/.test(trimmed);
}

module.exports = {
    parsePurchaseStrategies,
    formatPurchaseAnswer,
    isWeakAssistantResponse
};
