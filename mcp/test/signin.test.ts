// Who may connect, the approval email, and the bits of the sign-in that don't need a Worker.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeEntities } from "../src/kaleoz.ts";
import { allowedBy, allowedRedirect, approvalEmail, isEmail, normalizeEmail, randomToken, redirectHostsFrom, sendApprovalEmail, sha256Hex, singleAllowed } from "../src/signin.ts";

test("ALLOWED_EMAILS: addresses and @domains like the website, and empty lets any address in, also like the website", () => {
  const allowed = allowedBy(" Me@Example.com, @govrse.app ");
  assert.equal(allowed("me@example.com"), true);
  assert.equal(allowed("anyone@govrse.app"), true);
  assert.equal(allowed("me@example.org"), false);
  assert.equal(allowedBy("")("me@example.com"), true);
  assert.equal(allowedBy(undefined)("me@example.com"), true);
});

test("REDIRECT_HOSTS: only listed AI apps (Claude by default) and local apps may finish sign-in", () => {
  const claudeOnly = redirectHostsFrom(undefined);
  assert.equal(allowedRedirect("https://claude.ai/api/mcp/auth_callback", claudeOnly), true);
  assert.equal(allowedRedirect("https://claude.com/api/mcp/auth_callback", claudeOnly), true);
  assert.equal(allowedRedirect("http://localhost:6274/callback", claudeOnly), true);
  assert.equal(allowedRedirect("https://chatgpt.com/connector_platform_oauth_redirect", claudeOnly), false);
  assert.equal(allowedRedirect("http://claude.ai/callback", claudeOnly), false);
  assert.equal(allowedRedirect("not a url", claudeOnly), false);

  const withAnother = redirectHostsFrom(" claude.ai, ChatGPT.com ");
  assert.equal(allowedRedirect("https://chatgpt.com/connector_platform_oauth_redirect", withAnother), true);
  assert.equal(allowedRedirect("https://claude.com/api/mcp/auth_callback", withAnother), false);
});

test("one allowed address means the page needn't ask for it", () => {
  assert.equal(singleAllowed("Me@Example.com"), "me@example.com");
  assert.equal(singleAllowed("me@example.com, you@example.com"), null);
  assert.equal(singleAllowed("@govrse.app"), null);
  assert.equal(singleAllowed(""), null);
});

test("emails are normalised and checked", () => {
  assert.equal(normalizeEmail("  Me@Example.COM "), "me@example.com");
  assert.equal(isEmail("me@example.com"), true);
  assert.equal(isEmail("me@example"), false);
  assert.equal(isEmail("not an email"), false);
});

test("tokens are 256 random bits in the shape the link page accepts; only their hash is stored", async () => {
  const a = randomToken();
  assert.match(a, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(a, randomToken());
  assert.match(await sha256Hex(a), /^[0-9a-f]{64}$/);
});

test("the approval email escapes what it shows", () => {
  const mail = approvalEmail({ link: "https://mcp.example/authorize/email#token=a&b", client: "<Claude>", host: "mcp.example", minutes: 10 });
  assert.match(mail.html, /&#60;Claude&#62;/);
  assert.match(mail.html, /token=a&#38;b/);
  assert.match(mail.text, /expires in 10 minutes/);
  assert.ok(!mail.html.includes("<Claude>"));
});

test("Brevo gets the website's sender and either the template or the message", async () => {
  const sent: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return new Response("{}", { status: 201 });
  }) as unknown as typeof fetch;
  const content = { link: "https://x/authorize/email#token=t", client: "Claude", host: "x", minutes: 10 };
  await sendApprovalEmail({ BREVO_API_KEY: "key", MAIL_FROM: "noreply@gotrippin.app" }, "me@example.com", content, fetcher);
  const plain = JSON.parse(String(sent[0].init.body));
  assert.equal(sent[0].url, "https://api.brevo.com/v3/smtp/email");
  assert.equal((sent[0].init.headers as Record<string, string>)["api-key"], "key");
  assert.deepEqual(plain.sender, { name: "goscrape", email: "noreply@gotrippin.app" });
  assert.deepEqual(plain.to, [{ email: "me@example.com" }]);
  assert.match(plain.htmlContent, /Review the request/);
  await sendApprovalEmail({ BREVO_API_KEY: "key", MAIL_FROM: "a@b.co", MAIL_FROM_NAME: "gs", BREVO_TEMPLATE_ID: "7" }, "me@example.com", content, fetcher);
  const templated = JSON.parse(String(sent[1].init.body));
  assert.deepEqual([templated.templateId, templated.params.link, templated.sender.name, templated.htmlContent], [7, content.link, "gs", undefined]);
  const failing = (async () => new Response("bad key", { status: 401 })) as unknown as typeof fetch;
  await assert.rejects(sendApprovalEmail({ BREVO_API_KEY: "key", MAIL_FROM: "a@b.co" }, "me@example.com", content, failing), /Brevo 401: bad key/);
  await assert.rejects(sendApprovalEmail({}, "me@example.com", content, fetcher), /BREVO_API_KEY and MAIL_FROM/);
});

test("in dev without Brevo the link is printed instead", async () => {
  const logged: string[] = [];
  const original = console.log;
  console.log = (line: string) => void logged.push(line);
  try {
    await sendApprovalEmail({ DEV_LOG_LINKS: "1" }, "me@example.com", { link: "http://localhost/l", client: "Claude", host: "localhost", minutes: 10 }, (() => assert.fail("no Brevo call")) as never);
  } finally {
    console.log = original;
  }
  assert.deepEqual(logged, ["[dev] sign-in link for me@example.com: http://localhost/l"]);
});

test("store names read from Kaleoz have their entities decoded", () => {
  assert.equal(decodeEntities("Tom &amp; Jerry&#39;s &#x41;&lt;3"), "Tom & Jerry's A<3");
  assert.equal(decodeEntities("&unknown; stays"), "&unknown; stays");
});
