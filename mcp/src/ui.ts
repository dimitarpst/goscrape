// The goscrape app shown inside AI chats (MCP Apps): one page in the website's look, served as a ui:// resource per view,
// and the tools that open it. The page reads the tool's structuredContent, and calls tools itself (best_value, scrape,
// scrape_status, stop_scrape, get_snapshot) for its buttons and the live scrape progress.
// Source: ui/app.html, built into ./ui.generated.ts by scripts/build-ui.mjs.
import { APP_TEMPLATE } from "./ui.generated.ts";

export const UI_MIME = "text/html;profile=mcp-app";

export const VIEWS = {
  market: { title: "Who's cheapest", description: "Each seller's latest prices side by side: the cheapest seller, the best € per diamond, the Weekly Diamond Pass and every pack size." },
  scrape: { title: "Scrape progress", description: "A scrape seller by seller as it runs, with Stop, then the new prices." },
  plan: { title: "What to buy", description: "The packs to buy for a budget or a number of diamonds, with links, and the best plan from one seller." },
  snapshot: { title: "A seller's best offers", description: "One seller's offers from a scrape, best € per diamond first." },
  overview: { title: "goscrape overview", description: "Followed sellers, when each was last scraped, and the scrape running now." },
} as const;

export type View = keyof typeof VIEWS;

export const uiUri = (view: View) => `ui://goscrape/${view}`;

/** Where the page may load from: Roboto from Google Fonts. Everything else is inline; it fetches nothing. */
const UI_META = {
  ui: {
    csp: { resourceDomains: ["https://fonts.googleapis.com", "https://fonts.gstatic.com"] },
    prefersBorder: false,
  },
};

export const resourceMeta = () => structuredClone(UI_META);

export function appHtml(view: View): string {
  return APP_TEMPLATE.replace("__VIEW__", view);
}

/** A tool's link to its view, in the current form and the older flat key some hosts still read. */
export function toolUi(view: View) {
  return { ui: { resourceUri: uiUri(view) }, "ui/resourceUri": uiUri(view) };
}
