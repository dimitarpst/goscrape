const { createHash, timingSafeEqual, randomUUID } = require("node:crypto");

function sameSecret(actual, expected) {
    return timingSafeEqual(
        createHash("sha256").update(actual).digest(),
        createHash("sha256").update(expected).digest()
    );
}

function configureHosting(app, env = process.env) {
    const production = env.NODE_ENV === "production";
    const username = env.ADMIN_USER || "admin";
    const password = env.ADMIN_PASSWORD || "";
    if (production && password.length < 16) {
        throw new Error("Set ADMIN_PASSWORD to at least 16 characters before publishing.");
    }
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
        res.set("Referrer-Policy", "strict-origin-when-cross-origin");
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
        const isApi = route.startsWith("/api/") ||
            ["/scrapepage", "/sellermeta", "/sellergames", "/admin"].includes(route.replace(/\/$/, ""));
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

        const needsAdmin = !["GET", "HEAD", "OPTIONS"].includes(req.method) ||
            /^\/api\/chat(?:\/|$)/.test(route) ||
            /^\/(scrapepage|admin)\/?$/.test(route);
        let authorized = !production && !password;
        const authorization = req.get("authorization") || "";
        if (password && /^Basic /i.test(authorization)) {
            const decoded = Buffer.from(authorization.slice(6), "base64").toString("utf8");
            authorized = sameSecret(decoded, `${username}:${password}`);
        }
        res.locals.isAdmin = authorized;
        if (needsAdmin) {
            const origin = req.get("origin");
            if ((production || password) && (req.get("sec-fetch-site") === "cross-site" ||
                (origin && origin !== (publicOrigin || `${req.protocol}://${req.get("host")}`)))) {
                return res.status(403).json({ error: "Cross-site admin requests are not allowed." });
            }
            if (!authorized) {
                res.set("WWW-Authenticate", 'Basic realm="goscrape admin", charset="UTF-8"');
                return res.status(401).json({ error: "Administrator login required." });
            }
        }
        next();
    });
    app.get("/admin", (_req, res) => res.redirect("/"));
    app.get("/api/access", (_req, res) => res.json({ canManage: res.locals.isAdmin }));
}

module.exports = { configureHosting };
