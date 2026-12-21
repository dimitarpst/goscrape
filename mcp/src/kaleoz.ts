// A seller's name from their Kaleoz store page, the way ../../kaleoz.js reads it: the page title before "|"
// (since the December 2026 redesign), else the old `.seller_info .name`. Read with the Workers HTML stream parser (HTMLRewriter), so nothing is buffered.
import { storeUrl } from "./tools.ts";

// The same browser string the website's scraper sends.
const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** HTMLRewriter hands over raw text: entities still encoded. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** The first match's text for each selector, read from a page. */
async function firstTexts(response: Response, selectors: string[]): Promise<string[]> {
  const found = selectors.map(() => ({ seen: 0, open: false, text: "" }));
  let rewriter = new HTMLRewriter();
  selectors.forEach((selector, i) => {
    const slot = found[i];
    rewriter = rewriter.on(selector, {
      element(element) {
        slot.seen += 1;
        if (slot.seen !== 1) return;
        slot.open = true;
        element.onEndTag(() => {
          slot.open = false;
        });
      },
      text(chunk) {
        if (slot.open) slot.text += chunk.text;
      },
    });
  });
  await rewriter.transform(response).arrayBuffer();
  return found.map((slot) => decodeEntities(slot.text).replace(/\s+/g, " ").trim());
}

/** The name from a store page's HTML; null when it has neither. Exported for tests that run on Workers. */
export async function parseSellerName(html: string | Response): Promise<string | null> {
  const response = typeof html === "string" ? new Response(html, { headers: { "content-type": "text/html" } }) : html;
  const [name, title] = await firstTexts(response, [".seller_info .name", "title"]);
  return title.split(/[|｜]/)[0]?.trim() || name || null;
}

export async function fetchSellerName(sellerId: string): Promise<string | null> {
  try {
    const response = await fetch(storeUrl(sellerId), { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) return null;
    return await parseSellerName(response);
  } catch {
    return null;
  }
}
