const { createHash } = require("node:crypto");

const COOKIE_AGE = 400 * 24 * 60 * 60 * 1000;
function hashToken(token) {
    return createHash("sha256").update(token).digest("hex");
}

function configureInviteAccess(app, env) {
    const production = env.NODE_ENV === "production";
    const hashes = new Set((env.ACCESS_LINK_HASHES || "").split(",").map((h) => h.trim()).filter(Boolean));
    if (production && (!hashes.size || [...hashes].some((h) => !/^[a-f0-9]{64}$/.test(h)))) {
        throw new Error("Set ACCESS_LINK_HASHES to the approved invite hashes before publishing.");
    }
    const cookieName = production ? "__Host-goscrape_access" : "goscrape_access";
    const valid = (token) => typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token) && hashes.has(hashToken(token));
    const cookieOptions = { httpOnly: true, secure: production, sameSite: "lax", path: "/", maxAge: COOKIE_AGE };
    const page = `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><title>goscrape · Private access</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#130d0e;color:#f7eeee;font:16px system-ui}main{margin:24px;max-width:420px;padding:40px;border:1px solid #513331;border-radius:24px;background:#211416}h1{font-size:36px;color:#ed9286;margin:0 0 24px}p{line-height:1.6;color:#cbbab9}</style></head><body><main><h1>goscrape</h1><h2>You're invited.</h2><p id="status">Open your private invitation link to access goscrape. Already invited? Use the same link again on this browser.</p></main><script>
const token = location.hash.slice(1);
history.replaceState(null, '', location.pathname);
if (token) {
  document.getElementById('status').textContent = 'Opening your invitation…';
  fetch('/api/invite/accept', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({token})})
    .then(async response => { if (!response.ok) throw new Error(response.status === 429 ? 'Please wait a minute and reopen your invitation.' : 'This invitation is invalid or has been revoked.'); location.replace('/'); })
    .catch(error => { document.getElementById('status').textContent = error.message; });
}
</script></body></html>`;

    app.get("/invite", (_req, res) => res.type("html").send(page));
    app.post("/api/invite/accept", require("express").json({ limit: "1kb" }), (req, res) => {
        if (!valid(req.body?.token)) return res.status(401).json({ error: "Invalid invitation." });
        res.cookie(cookieName, req.body.token, cookieOptions);
        res.json({ ok: true });
    });
    app.use((req, res, next) => {
        const cookie = (req.headers.cookie || "").split(";").map((part) => part.trim())
            .find((part) => part.startsWith(`${cookieName}=`));
        const token = cookie?.slice(cookieName.length + 1);
        const authorized = (!production && hashes.size === 0) || valid(token);
        res.locals.isAdmin = authorized;
        if (req.path.toLowerCase() === "/api/access") return res.json({ canManage: authorized });
        if (authorized) {
            if (token) res.cookie(cookieName, token, cookieOptions);
            return next();
        }
        if (req.path.toLowerCase().startsWith("/api/") || ["/scrapepage", "/sellermeta", "/sellergames"].includes(req.path.toLowerCase())) {
            return res.status(401).json({ error: "Open your private invitation link to continue." });
        }
        res.status(401).type("html").send(page);
    });
    app.get("/admin", (_req, res) => res.redirect("/"));
}

module.exports = { configureInviteAccess, hashToken };
