import type { OAuthStore, SignInStore } from "./stores.ts";

export interface Env {
  /** Supabase project URL and its secret (service) key: every table is RLS-locked, like the website's. */
  SUPABASE_URL: string;
  SUPABASE_KEY: string;
  /** The website on Render. Links to app pages start here; scrapes wake it through Supabase (wake_website). */
  RENDER_URL: string;
  /** This Worker's own https origin, e.g. https://scrape-mcp.govrse.app (http://localhost:8790 in dev). */
  PUBLIC_ORIGIN: string;
  /** Comma-separated hosts AI apps may return to after sign-in (https). Unset: claude.ai,claude.com. */
  REDIRECT_HOSTS?: string;
  /** Who may connect: "me@example.com, @example.org". Empty means nobody (unlike the website). */
  ALLOWED_EMAILS?: string;
  /** Brevo transactional email, the same account and sender as the website's sign-in links. */
  BREVO_API_KEY?: string;
  MAIL_FROM?: string;
  MAIL_FROM_NAME?: string;
  /** Optional Brevo template; it receives params.link and params.email. */
  BREVO_TEMPLATE_ID?: string;
  /** Dev only ("1" in .dev.vars): print sign-in links to the console instead of needing Brevo. */
  DEV_LOG_LINKS?: string;
  OAUTH_STORE: DurableObjectNamespace<OAuthStore>;
  SIGN_INS: DurableObjectNamespace<SignInStore>;
}
