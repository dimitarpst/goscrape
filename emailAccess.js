const { createHash, createHmac, randomBytes, timingSafeEqual } = require("node:crypto");
const express = require("express");

/*
 * Who may use the site: anyone who proves they own an email address by
 * clicking the sign-in link the server emails them through Brevo, after a
 * Cloudflare Turnstile check when one is configured. ALLOWED_EMAILS narrows it
 * to a list of addresses or @domains. Admission is remembered in a signed,
 * HttpOnly cookie renewed for 400 days on every use; changing SESSION_SECRET
 * signs everyone out. Links work once and expire after an hour.
 */

const COOKIE_AGE = 400 * 24 * 60 * 60 * 1000;
const LINK_AGE = 60 * 60 * 1000;
const TURNSTILE_VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const BREVO_SEND = "https://api.brevo.com/v3/smtp/email";
const API_PATHS = ["/scrapepage", "/sellermeta", "/sellergames"];

function normalizeEmail(value) {
    return String(value || "").trim().toLowerCase();
}

function isEmail(value) {
    return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/** "friend@example.com, @govrse.app" → predicate. An empty list allows everyone. */
function allowedBy(list) {
    const entries = String(list || "").split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean);
    if (entries.length === 0) return () => true;
    return (email) => entries.some((entry) => (entry.startsWith("@") ? email.endsWith(entry) : entry === email));
}

function sign(secret, payload) {
    return createHmac("sha256", secret).update(payload).digest("base64url");
}

function issueSession(secret, email) {
    const payload = `${Buffer.from(email).toString("base64url")}.${Date.now()}`;
    return `${payload}.${sign(secret, payload)}`;
}

function readSession(secret, value) {
    if (!value) return null;
    const parts = value.split(".");
    if (parts.length !== 3) return null;
    const payload = `${parts[0]}.${parts[1]}`;
    const expected = Buffer.from(sign(secret, payload));
    const given = Buffer.from(parts[2]);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    const issued = Number(parts[1]);
    if (!Number.isFinite(issued) || Date.now() - issued > COOKIE_AGE) return null;
    const email = Buffer.from(parts[0], "base64url").toString();
    return isEmail(email) ? email : null;
}

function hashToken(token) {
    return createHash("sha256").update(token).digest("hex");
}

/** Counts hits per key in memory: `allows` checks, `record` counts. */
function throttle(limit, window) {
    const hits = new Map();
    const recent = (key, now) => (hits.get(key) || []).filter((at) => now - at < window);
    return {
        allows: (key) => recent(key, Date.now()).length < limit,
        record: (key) => {
            const now = Date.now();
            const list = recent(key, now);
            list.push(now);
            if (hits.size > 10000) hits.clear();
            hits.set(key, list);
        }
    };
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

/** The sign-in email in goscrape's look: dark, one gold button, nothing else. */
function signInEmail({ link, origin }) {
    const safeLink = escapeHtml(link);
    const host = escapeHtml(new URL(origin).host);
    return {
        subject: "Your goscrape sign-in link",
        text: `Sign in to goscrape\n\nOpen this link to sign in:\n${link}\n\nIt works once and expires in an hour. If you didn't ask for it, ignore this email.`,
        html: `<!doctype html><html lang="en"><body style="margin:0;padding:32px 16px;background:#17130b;font-family:Roboto,Helvetica,Arial,sans-serif;color:#ece1d4">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:440px">
<tr><td style="padding:0 0 28px;font-size:28px;font-weight:700;letter-spacing:-0.5px"><span style="color:#efbf6d">go</span><span style="color:#ece1d4">scrape</span></td></tr>
<tr><td style="background:#241f17;border-radius:28px;padding:36px 32px">
<p style="margin:0 0 8px;font-size:26px;line-height:32px;font-weight:700">Sign in</p>
<p style="margin:0 0 28px;font-size:16px;line-height:24px;color:#d2c5b4">Tap the button to open goscrape on this device. The link works once and expires in an hour.</p>
<a href="${safeLink}" style="display:block;background:#efbf6d;color:#422c00;text-decoration:none;text-align:center;font-size:17px;font-weight:600;line-height:56px;border-radius:28px">Open goscrape</a>
<p style="margin:28px 0 0;font-size:13px;line-height:20px;color:#9a8f80">If the button doesn't work, copy this into your browser:<br><a href="${safeLink}" style="color:#d2c5b4;word-break:break-all">${safeLink}</a></p>
</td></tr>
<tr><td style="padding:24px 8px 0;font-size:13px;line-height:20px;color:#9a8f80">You're getting this because someone typed your email at ${host}. If it wasn't you, ignore it and nothing happens.</td></tr>
</table></td></tr></table></body></html>`
    };
}

/** Brevo sends the email, the database remembers which links are still good, Cloudflare checks the captcha. */
function createProviders(env, db) {
    return {
        async sendSignInEmail(email, link, origin) {
            const message = env.BREVO_TEMPLATE_ID
                ? { templateId: Number(env.BREVO_TEMPLATE_ID), params: { link, email } }
                : (({ subject, html, text }) => ({ subject, htmlContent: html, textContent: text }))(signInEmail({ link, origin }));
            const response = await fetch(BREVO_SEND, {
                method: "POST",
                headers: { "Content-Type": "application/json", "api-key": env.BREVO_API_KEY },
                body: JSON.stringify({
                    sender: { name: env.MAIL_FROM_NAME || "goscrape", email: env.MAIL_FROM },
                    to: [{ email }],
                    tags: ["goscrape-sign-in"],
                    ...message
                })
            });
            if (!response.ok) {
                const detail = await response.text().catch(() => "");
                throw new Error(`Brevo ${response.status}: ${detail.slice(0, 200)}`);
            }
        },
        async rememberLink(email, token, expiresAt) {
            await db.createSignInLink(email, hashToken(token), expiresAt);
        },
        async emailForToken(token) {
            if (typeof token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
            return db.consumeSignInLink(hashToken(token));
        },
        async verifyCaptcha(token, ip) {
            if (!env.TURNSTILE_SECRET) return true;
            if (typeof token !== "string" || !token) return false;
            const response = await fetch(TURNSTILE_VERIFY, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip })
            });
            const result = await response.json().catch(() => ({}));
            return result.success === true;
        }
    };
}

function configureEmailAccess(app, env, providers = createProviders(env, require("./db"))) {
    const production = env.NODE_ENV === "production";
    if (production) {
        if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
            throw new Error("Set SESSION_SECRET to a long random string before publishing.");
        }
        if (!env.BREVO_API_KEY || !isEmail(env.MAIL_FROM || "")) {
            throw new Error("Set BREVO_API_KEY and MAIL_FROM so sign-in emails can be sent.");
        }
        if (!env.TURNSTILE_SECRET || !env.TURNSTILE_SITE_KEY) {
            console.warn("Sign-in runs without a Turnstile captcha until TURNSTILE_SITE_KEY and TURNSTILE_SECRET are set.");
        }
    }
    // Local development without a secret: everyone is admitted and cookies die with the process.
    const devOpen = !production && !env.SESSION_SECRET;
    const secret = env.SESSION_SECRET || randomBytes(32).toString("hex");
    const cookieName = production ? "__Host-goscrape_session" : "goscrape_session";
    const cookieOptions = { httpOnly: true, secure: production, sameSite: "lax", path: "/" };
    const allowed = allowedBy(env.ALLOWED_EMAILS);
    const origin = env.PUBLIC_ORIGIN ? new URL(env.PUBLIC_ORIGIN).origin : null;
    const json = express.json({ limit: "2kb" });
    const perEmail = throttle(3, 15 * 60 * 1000);
    const perIp = throttle(10, 60 * 60 * 1000);

    const sessionEmail = (req) => {
        const cookie = (req.headers.cookie || "").split(";").map((part) => part.trim())
            .find((part) => part.startsWith(`${cookieName}=`));
        return readSession(secret, cookie?.slice(cookieName.length + 1));
    };

    app.get("/api/access", (req, res) => {
        const email = devOpen ? "dev@localhost" : sessionEmail(req);
        res.json({
            canManage: Boolean(email),
            email: email || null,
            turnstileSiteKey: env.TURNSTILE_SITE_KEY || null
        });
    });

    app.post("/api/auth/email", json, async (req, res) => {
        const email = normalizeEmail(req.body?.email);
        if (!isEmail(email)) return res.status(400).json({ error: "Enter a valid email address." });
        if (!(await providers.verifyCaptcha(req.body?.captcha, req.ip))) {
            return res.status(400).json({ error: "The check didn't pass. Try again." });
        }
        if (!allowed(email)) return res.status(403).json({ error: "This email isn't on the list." });
        const ip = req.ip || "?";
        if (!perIp.allows(ip) || !perEmail.allows(email)) {
            return res.status(429).json({ error: "That's a few emails already. Check your inbox, or try again in a while." });
        }
        perIp.record(ip);
        perEmail.record(email);
        const base = origin || `${req.protocol}://${req.get("host")}`;
        const token = randomBytes(32).toString("base64url");
        try {
            await providers.rememberLink(email, token, new Date(Date.now() + LINK_AGE));
            await providers.sendSignInEmail(email, `${base}/auth#token=${token}`, base);
        } catch (error) {
            console.error("Sign-in email failed:", error.message);
            return res.status(502).json({ error: "Could not send the email. Try again in a minute." });
        }
        res.json({ ok: true });
    });

    app.post("/api/auth/session", json, async (req, res) => {
        const email = normalizeEmail(await providers.emailForToken(req.body?.token));
        if (!isEmail(email)) return res.status(401).json({ error: "This sign-in link is invalid, used, or has expired." });
        if (!allowed(email)) return res.status(403).json({ error: "This email isn't on the list." });
        res.cookie(cookieName, issueSession(secret, email), { ...cookieOptions, maxAge: COOKIE_AGE });
        res.json({ ok: true, email });
    });

    app.post("/api/auth/signout", (_req, res) => {
        res.clearCookie(cookieName, cookieOptions);
        res.json({ ok: true });
    });

    app.use((req, res, next) => {
        const email = devOpen ? "dev@localhost" : sessionEmail(req);
        res.locals.isAdmin = Boolean(email);
        res.locals.email = email || null;
        if (email) {
            if (!devOpen) res.cookie(cookieName, issueSession(secret, email), { ...cookieOptions, maxAge: COOKIE_AGE });
            return next();
        }
        const route = req.path.toLowerCase();
        if (route.startsWith("/api/") || API_PATHS.includes(route)) {
            return res.status(401).json({ error: "Sign in to continue." });
        }
        // The app shell and its assets are public; every piece of data is behind the cookie.
        next();
    });
}

module.exports = { configureEmailAccess, allowedBy, issueSession, readSession, signInEmail, hashToken };
