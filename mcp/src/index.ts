// goscrape's AI connector, a Cloudflare Worker that never sleeps:
//   AI app →  /mcp, behind OAuth (/.well-known/*, /oauth/*, /authorize*): connector.ts
//   anyone →  GET / or /health
// It reads and writes goscrape's Supabase directly, so answers come at once while the website on Render sleeps. Only
// a fresh scrape needs Render: the scrape tool queues a job in Supabase and wakes the website, whose runner does it.
import { connector } from "./connector.ts";
import type { Env } from "./env.ts";
import { OAuthStore, SignInStore } from "./stores.ts";

export { OAuthStore, SignInStore };

export default {
  fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> | Response {
    const path = new URL(req.url).pathname;
    if (path === "/" || path === "/health") return new Response("goscrape mcp\n", { headers: { "content-type": "text/plain" } });
    return connector(req, env, ctx);
  },
} satisfies ExportedHandler<Env>;
