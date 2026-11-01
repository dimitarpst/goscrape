const { randomUUID } = require("node:crypto");
const { configureEmailAccess } = require("./emailAccess");

function configureHosting(app, env = process.env, options = {}) {
    const production = env.NODE_ENV === "production";
    const publicOrigin = env.PUBLIC_ORIGIN ? new URL(env.PUBLIC_ORIGIN).origin : null;
    if (production && (!publicOrigin || !publicOrigin.startsWith("https://"))) {
        throw new Error("Set PUBLIC_ORIGIN to the site's HTTPS origin.");
    }
    app.disable("x-powered-by");
    if (env.RENDER === "true") app.set("trust proxy", 1);

    app.get("/healthz", (_req, res) => res.json({ status: "ok" }));

    const requests = new Map();
    app.use((req, res, next) => {
        res.set("X-Content-Type-Options", "nosniff");
        res.set("Referrer-Policy", "no-referrer");
        res.set("X-Frame-Options", "DENY");
        const requestId = randomUUID();
        res.set("X-Request-ID", requestId);
        if (production) {
            const started = Date.now();
            res.on("finish", () => console.log(JSON.stringify({
                requestId, method: req.method, path: req.path,
                status: res.statusCode, durationMs: Date.now() - started
            })));
        }

        const route = req.path.toLowerCase();
        res.set("Cache-Control", "private, no-store");
        const isApi = route.startsWith("/api/") ||
            ["/scrapepage", "/sellermeta", "/sellergames"].includes(route.replace(/\/$/, ""));
        if (isApi) {
            res.set("Cache-Control", "no-store");
            if (production) {
                const now = Date.now();
                for (const [ip, entry] of requests) {
                    if (entry.until <= now) requests.delete(ip);
                }
                const ip = req.ip || req.socket.remoteAddress;
                let entry = requests.get(ip);
                if (!entry) {
                    if (requests.size >= 10000) return res.status(503).json({ error: "Please retry shortly." });
                    entry = { count: 0, until: now + 60000 };
                    requests.set(ip, entry);
                }
                if (++entry.count > 120) {
                    res.set("Retry-After", String(Math.ceil((entry.until - now) / 1000)));
                    return res.status(429).json({ error: "Too many requests. Please wait a minute." });
                }
            }
        }

        if (!["GET", "HEAD", "OPTIONS"].includes(req.method) || /^\/scrapepage\/?$/.test(route)) {
            const origin = req.get("origin");
            if (production && (req.get("sec-fetch-site") === "cross-site" ||
                (origin && origin !== (publicOrigin || `${req.protocol}://${req.get("host")}`)))) {
                return res.status(403).json({ error: "Cross-site requests are not allowed." });
            }
        }
        next();
    });
    configureEmailAccess(app, env, options.access);
}

module.exports = { configureHosting };
