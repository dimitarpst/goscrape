// Who may connect, and the email that lets them: the same allowlist rules and Brevo sending as the website's
// emailAccess.js. An empty ALLOWED_EMAILS lets anyone who can open the emailed link in, exactly like the website.
const BREVO_SEND = "https://api.brevo.com/v3/smtp/email";

export function normalizeEmail(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

export function isEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function entries(list: string | undefined): string[] {
  return String(list ?? "").split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean);
}

/** "friend@example.com, @govrse.app" → predicate. Like the website, an empty list allows any address. */
export function allowedBy(list: string | undefined): (email: string) => boolean {
  const allowed = entries(list);
  if (allowed.length === 0) return () => true;
  return (email) => allowed.some((entry) => (entry.startsWith("@") ? email.endsWith(entry) : entry === email));
}

/** The one address that may sign in, when the list is exactly one address: then the page needn't ask for it. */
export function singleAllowed(list: string | undefined): string | null {
  const allowed = entries(list);
  return allowed.length === 1 && !allowed[0].startsWith("@") && isEmail(allowed[0]) ? allowed[0] : null;
}

// Where tokens may go: the AI apps whose hosts are listed (https; Claude's claude.ai and claude.com when unset), and
// apps on this computer over http (e.g. Claude Code). Add another AI app's host to REDIRECT_HOSTS to allow it.
const DEFAULT_REDIRECT_HOSTS = "claude.ai,claude.com";

export function redirectHostsFrom(list: string | undefined): Set<string> {
  return new Set(
    String(list || DEFAULT_REDIRECT_HOSTS)
      .split(",")
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function allowedRedirect(uri: string, hosts: Set<string>): boolean {
  try {
    const u = new URL(uri);
    return (u.protocol === "https:" && hosts.has(u.hostname)) || (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname));
  } catch {
    return false;
  }
}

export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The approval email in goscrape's look (emailAccess.js's sign-in email): dark, one gold button, nothing else. */
export function approvalEmail({ link, client, host, minutes }: { link: string; client: string; host: string; minutes: number }) {
  const safeLink = escapeHtml(link);
  const safeClient = escapeHtml(client);
  return {
    subject: "Connect an AI to goscrape?",
    text: `${client} asked to connect to goscrape.\n\nOpen this link to allow or deny it:\n${link}\n\nIt works once and expires in ${minutes} minutes. If you didn't just start connecting goscrape in your AI app, ignore this email and nothing happens.`,
    html: `<!doctype html><html lang="en"><body style="margin:0;padding:32px 16px;background:#17130b;font-family:Roboto,Helvetica,Arial,sans-serif;color:#ece1d4">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:440px">
<tr><td style="padding:0 0 28px;font-size:28px;font-weight:700;letter-spacing:-0.5px"><span style="color:#efbf6d">go</span><span style="color:#ece1d4">scrape</span></td></tr>
<tr><td style="background:#241f17;border-radius:28px;padding:36px 32px">
<p style="margin:0 0 8px;font-size:26px;line-height:32px;font-weight:700">Connect your AI?</p>
<p style="margin:0 0 28px;font-size:16px;line-height:24px;color:#d2c5b4"><strong style="color:#ece1d4">${safeClient}</strong> asked to use goscrape: read prices, start scrapes, and add or remove sellers. Open the link to allow or deny it, on any device. It works once and expires in ${minutes} minutes.</p>
<a href="${safeLink}" style="display:block;background:#efbf6d;color:#422c00;text-decoration:none;text-align:center;font-size:17px;font-weight:600;line-height:56px;border-radius:28px">Review the request</a>
<p style="margin:28px 0 0;font-size:13px;line-height:20px;color:#9a8f80">If the button doesn't work, copy this into your browser:<br><a href="${safeLink}" style="color:#d2c5b4;word-break:break-all">${safeLink}</a></p>
</td></tr>
<tr><td style="padding:24px 8px 0;font-size:13px;line-height:20px;color:#9a8f80">You're getting this because someone asked ${escapeHtml(host)} to connect an AI app with your email. If it wasn't you, ignore it and nothing happens.</td></tr>
</table></td></tr></table></body></html>`,
  };
}

export interface MailEnv {
  BREVO_API_KEY?: string;
  MAIL_FROM?: string;
  MAIL_FROM_NAME?: string;
  BREVO_TEMPLATE_ID?: string;
  DEV_LOG_LINKS?: string;
}

/** Sends the approval email through Brevo. With DEV_LOG_LINKS=1 and no Brevo key, prints the link instead. */
export async function sendApprovalEmail(
  env: MailEnv,
  to: string,
  content: { link: string; client: string; host: string; minutes: number },
  fetcher: typeof fetch = fetch,
): Promise<void> {
  if (env.DEV_LOG_LINKS === "1") console.log(`[dev] sign-in link for ${to}: ${content.link}`);
  if (!env.BREVO_API_KEY || !env.MAIL_FROM) {
    if (env.DEV_LOG_LINKS === "1") return;
    throw new Error("BREVO_API_KEY and MAIL_FROM must be set to send sign-in emails");
  }
  const message = env.BREVO_TEMPLATE_ID
    ? { templateId: Number(env.BREVO_TEMPLATE_ID), params: { link: content.link, email: to } }
    : (({ subject, html, text }) => ({ subject, htmlContent: html, textContent: text }))(approvalEmail(content));
  const response = await fetcher(BREVO_SEND, {
    method: "POST",
    headers: { "content-type": "application/json", "api-key": env.BREVO_API_KEY },
    body: JSON.stringify({
      sender: { name: env.MAIL_FROM_NAME || "goscrape", email: env.MAIL_FROM },
      to: [{ email: to }],
      tags: ["goscrape-mcp-sign-in"],
      ...message,
    }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Brevo ${response.status}: ${detail.slice(0, 200)}`);
  }
}
