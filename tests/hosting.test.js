const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { once } = require('node:events');
const { configureHosting } = require('../hosting');

const config = {
  NODE_ENV: 'production',
  PUBLIC_ORIGIN: 'https://scrape.govrse.app',
  SESSION_SECRET: 'a'.repeat(48),
  TURNSTILE_SITE_KEY: 'site-key',
  TURNSTILE_SECRET: 'turnstile-secret',
  BREVO_API_KEY: 'brevo-key',
  MAIL_FROM: 'noreply@example.com',
  ALLOWED_EMAILS: 'friend@example.com, @govrse.app',
};

/** Fake Brevo, database and Turnstile: "ok" passes the captcha; links are remembered in a map. */
function fakeProviders() {
  const sent = [];
  const links = new Map();
  return {
    sent,
    links,
    verifyCaptcha: async (token) => token === 'ok',
    rememberLink: async (email, token, expiresAt) => { links.set(token, { email, expiresAt, used: false }); },
    sendSignInEmail: async (email, link, origin) => { sent.push({ email, link, origin }); },
    emailForToken: async (token) => {
      const entry = links.get(token);
      if (!entry || entry.used || entry.expiresAt < new Date()) return null;
      entry.used = true;
      return entry.email;
    },
  };
}

async function serverFor(t, env = config, providers = fakeProviders()) {
  const app = express(); configureHosting(app, env, { access: providers });
  app.use((_req, res) => res.json({ reachedHandler: true }));
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const request = (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
  const post = (path, body, headers = {}) => request(path, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: config.PUBLIC_ORIGIN, ...headers },
    body: JSON.stringify(body),
  });
  return { request, post, providers };
}

test('production requires a session secret, a mail sender and HTTPS; the captcha is optional', t => {
  t.mock.method(console, 'warn', () => {});
  assert.throws(() => configureHosting(express(), { ...config, SESSION_SECRET: '' }, { access: fakeProviders() }), /SESSION_SECRET/);
  assert.throws(() => configureHosting(express(), { ...config, BREVO_API_KEY: '' }, { access: fakeProviders() }), /BREVO_API_KEY/);
  assert.throws(() => configureHosting(express(), { ...config, MAIL_FROM: 'nope' }, { access: fakeProviders() }), /MAIL_FROM/);
  assert.throws(() => configureHosting(express(), { ...config, PUBLIC_ORIGIN: 'http://example.com' }, { access: fakeProviders() }), /HTTPS/);
  configureHosting(express(), { ...config, TURNSTILE_SECRET: '', TURNSTILE_SITE_KEY: '' }, { access: fakeProviders() });
});

test('signed-out visitors get the app shell but no data, and never a password popup', async t => {
  t.mock.method(console, 'log', () => {}); const { request } = await serverFor(t);
  assert.equal((await request('/healthz')).status, 200);
  assert.equal((await request('/')).status, 200);
  assert.equal((await request('/auth')).status, 200);
  assert.deepEqual(await (await request('/api/access')).json(), { canManage: false, email: null, turnstileSiteKey: 'site-key' });
  for (const [path, method] of [['/api/sellers','GET'],['/API/CHAT/sessions','GET'],['/scrapePage','GET'],['/api/sellers','POST'],['/api/snapshots/109','DELETE']]) {
    const response = await request(path, { method }); assert.equal(response.status, 401, path);
    assert.equal(response.headers.get('www-authenticate'), null);
    assert.match(response.headers.get('cache-control'), /no-store/);
  }
});

test('an emailed link admits the browser and the cookie keeps working', async t => {
  t.mock.method(console, 'log', () => {}); const { request, post, providers } = await serverFor(t);

  assert.equal((await post('/api/auth/email', { email: 'not an email', captcha: 'ok' })).status, 400);
  assert.equal((await post('/api/auth/email', { email: 'friend@example.com', captcha: 'bad' })).status, 400);
  assert.equal((await post('/api/auth/email', { email: 'stranger@example.com', captcha: 'ok' })).status, 403);
  assert.equal(providers.sent.length, 0);

  assert.equal((await post('/api/auth/email', { email: ' Friend@Example.com ', captcha: 'ok' })).status, 200);
  assert.equal(providers.sent.length, 1);
  assert.equal(providers.sent[0].email, 'friend@example.com');
  assert.equal(providers.sent[0].origin, 'https://scrape.govrse.app');
  assert.match(providers.sent[0].link, /^https:\/\/scrape\.govrse\.app\/auth#token=[A-Za-z0-9_-]{43}$/);
  const token = providers.sent[0].link.split('#token=')[1];
  assert.equal(providers.links.get(token).email, 'friend@example.com');
  assert.equal((await post('/api/auth/email', { email: 'anyone@govrse.app', captcha: 'ok' })).status, 200);

  assert.equal((await post('/api/auth/session', { token: 'nonsense' })).status, 401);
  const response = await post('/api/auth/session', { token });
  assert.equal(response.status, 200);
  assert.equal((await post('/api/auth/session', { token })).status, 401, 'a link works once');
  const setCookie = response.headers.get('set-cookie');
  for (const flag of ['__Host-goscrape_session=', 'HttpOnly', 'Secure', 'SameSite=Lax', 'Max-Age=34560000', 'Path=/']) assert.ok(setCookie.includes(flag), flag);
  const headers = { cookie: setCookie.split(';')[0] };

  assert.deepEqual(await (await request('/api/access', { headers })).json(), { canManage: true, email: 'friend@example.com', turnstileSiteKey: 'site-key' });
  for (const [path, method] of [['/api/sellers','POST'],['/api/chat/sessions','GET'],['/scrapePage','GET']]) {
    const result = await request(path, { headers, method }); assert.equal(result.status, 200, path);
    assert.match(result.headers.get('set-cookie'), /Max-Age=34560000/);
  }

  const restarted = await serverFor(t); assert.equal((await restarted.request('/api/sellers', { headers })).status, 200);
  const rotated = await serverFor(t, { ...config, SESSION_SECRET: 'b'.repeat(48) });
  assert.equal((await rotated.request('/api/sellers', { headers })).status, 401);

  const signedOut = await post('/api/auth/signout', {}, headers);
  assert.match(signedOut.headers.get('set-cookie'), /__Host-goscrape_session=;/);
});

test('cross-site requests to sign in or act are blocked', async t => {
  t.mock.method(console, 'log', () => {}); const { request } = await serverFor(t);
  const headers = { 'content-type': 'application/json', origin: 'https://evil.example' };
  for (const path of ['/api/sellers', '/api/auth/email', '/api/auth/session']) {
    assert.equal((await request(path, { method: 'POST', headers, body: '{}' })).status, 403, path);
  }
  assert.equal((await request('/scrapePage/', { headers: { 'sec-fetch-site': 'cross-site' } })).status, 403);
});

test('sign-in emails are limited per address and per visitor', async t => {
  t.mock.method(console, 'log', () => {}); const { post } = await serverFor(t);
  for (let i = 0; i < 3; i++) assert.equal((await post('/api/auth/email', { email: 'friend@example.com', captcha: 'ok' })).status, 200);
  assert.equal((await post('/api/auth/email', { email: 'friend@example.com', captcha: 'ok' })).status, 429);
  for (let i = 0; i < 7; i++) assert.equal((await post('/api/auth/email', { email: `p${i}@govrse.app`, captcha: 'ok' })).status, 200);
  assert.equal((await post('/api/auth/email', { email: 'late@govrse.app', captcha: 'ok' })).status, 429);
});

test('API throttling applies and credentials do not enter request logs', async t => {
  const logs = []; t.mock.method(console, 'log', line => logs.push(line)); const { request, post, providers } = await serverFor(t);
  await post('/api/auth/email', { email: 'friend@example.com', captcha: 'ok' });
  const session = await post('/api/auth/session', { token: providers.sent[0].link.split('#token=')[1] });
  const headers = { cookie: session.headers.get('set-cookie').split(';')[0] };
  for (let i = 0; i < 118; i++) assert.equal((await request('/api/access?secret=never-log-this', { headers })).status, 200);
  assert.equal((await request('/api/access')).status, 429);
  assert.equal((await request('/healthz')).status, 200);
  assert.ok(!logs.join('\n').includes(headers.cookie.split('=')[1]));
  assert.ok(!logs.join('\n').includes('never-log-this'));
});

test('local development without a secret stays open', async t => {
  const { request } = await serverFor(t, { NODE_ENV: 'development' });
  assert.deepEqual(await (await request('/api/access')).json(), { canManage: true, email: 'dev@localhost', turnstileSiteKey: null });
  assert.equal((await request('/api/sellers')).status, 200);
});
