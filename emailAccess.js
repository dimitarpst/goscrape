const { createHmac, randomBytes, timingSafeEqual } = require("node:crypto");
const express = require("express");

/*
 * Who may use the site: anyone who proves they own an email address, by
 * clicking the sign-in link Supabase Auth emails them, after passing a
 * Cloudflare Turnstile check. ALLOWED_EMAILS can narrow it to a list of
 * addresses or @domains. Admission is remembered in a signed, HttpOnly cookie
 * that is renewed for 400 days on every use. Changing SESSION_SECRET signs
 * everyone out.
 */

const COOKIE_AGE = 400 * 24 * 60 * 60 * 1000;
const TURNSTILE_VERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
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

/** Supabase Auth sends the email and vouches for the token; Cloudflare checks the captcha. */
function createProviders(env) {
    let client;
    const supabase = () => {
        if (!client) {
            const { createClient } = require("@supabase/supabase-js");
            client = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY || env.SUPABASE_KEY, {
                auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
            });
        }
        return client;
    };
    return {
        async sendSignInEmail(email, redirectTo) {
            const { error } = await supabase().auth.signInWithOtp({
                email,
                options: { emailRedirectTo: redirectTo, shouldCreateUser: true }
            });
            if (error) throw new Error(error.message);
        },
        async emailForToken(accessToken) {
            const { data, error } = await supabase().auth.getUser(accessToken);
            if (error) return null;
            return data?.user?.email ?? null;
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

function configureEmailAccess(app, env, providers = createProviders(env)) {
    const production = env.NODE_ENV === "production";
    if (production) {
        if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
            throw new Error("Set SESSION_SECRET to a long random string before publishing.");
        }
        if (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET) {
            throw new Error("Set TURNSTILE_SITE_KEY and TURNSTILE_SECRET so sign-in is protected by a captcha.");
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
        const redirectTo = `${origin || `${req.protocol}://${req.get("host")}`}/auth`;
        try {
            await providers.sendSignInEmail(email, redirectTo);
        } catch (error) {
            console.error("Sign-in email failed:", error.message);
            return res.status(502).json({ error: "Could not send the email. Try again in a minute." });
        }
        res.json({ ok: true });
    });

    app.post("/api/auth/session", json, async (req, res) => {
        const token = req.body?.accessToken;
        if (typeof token !== "string" || !token) return res.status(400).json({ error: "Missing sign-in token." });
        const email = normalizeEmail(await providers.emailForToken(token));
        if (!isEmail(email)) return res.status(401).json({ error: "This sign-in link is invalid or has expired." });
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

module.exports = { configureEmailAccess, allowedBy, issueSession, readSession };
