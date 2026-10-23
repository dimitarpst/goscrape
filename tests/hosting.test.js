const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { configureHosting } = require('../hosting');
const { hashToken } = require('../inviteAccess');
const token = randomBytes(32).toString('base64url');
const config = { NODE_ENV: 'production', PUBLIC_ORIGIN: 'https://scrape.govrse.app', ACCESS_LINK_HASHES: hashToken(token) };
async function serverFor(t, env = config) {
  const app = express(); configureHosting(app, env);
  app.use((_req, res) => res.json({ reachedHandler: true }));
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
}
const accept = (request, value = token) => request('/api/invite/accept', { method: 'POST', headers: { 'content-type': 'application/json', origin: config.PUBLIC_ORIGIN }, body: JSON.stringify({ token: value }) });
test('production requires approved links and HTTPS', () => {
  assert.throws(() => configureHosting(express(), { ...config, ACCESS_LINK_HASHES: '' }), /ACCESS_LINK_HASHES/);
  assert.throws(() => configureHosting(express(), { ...config, PUBLIC_ORIGIN: 'http://example.com' }), /HTTPS/);
});
test('uninvited visitors cannot access pages or APIs and get no password popup', async t => {
  t.mock.method(console, 'log', () => {}); const request = await serverFor(t);
  assert.equal((await request('/healthz')).status, 200);
  assert.equal((await request('/invite')).status, 200);
  assert.deepEqual(await (await request('/api/access')).json(), { canManage: false });
  for (const [path, method] of [['/market','GET'],['/api/sellers','GET'],['/API/CHAT/sessions','GET'],['/scrapePage','GET'],['/api/sellers','POST'],['/api/snapshots/109','DELETE']]) {
    const response = await request(path, { method }); assert.equal(response.status, 401, path);
    assert.equal(response.headers.get('www-authenticate'), null);
    assert.match(response.headers.get('cache-control'), /no-store/);
  }
});
test('link reuse, persistent browser access, restart survival and revocation', async t => {
  t.mock.method(console, 'log', () => {}); const request = await serverFor(t);
  const response = await accept(request); assert.equal(response.status, 200);
  const setCookie = response.headers.get('set-cookie');
  for (const flag of ['HttpOnly','Secure','SameSite=Lax','Max-Age=34560000','Path=/']) assert.ok(setCookie.includes(flag));
  const headers = { cookie: setCookie.split(';')[0] };
  assert.deepEqual(await (await request('/api/access', { headers })).json(), { canManage: true });
  for (const [path, method] of [['/market','GET'],['/api/sellers','POST'],['/api/chat/sessions','GET'],['/scrapePage','GET']]) {
    const result = await request(path, { headers, method }); assert.equal(result.status, 200);
    assert.match(result.headers.get('set-cookie'), /Max-Age=34560000/);
  }
  assert.equal((await accept(request)).status, 200);
  const restarted = await serverFor(t); assert.equal((await restarted('/market', { headers })).status, 200);
  const revoked = await serverFor(t, { ...config, ACCESS_LINK_HASHES: hashToken('another invite') });
  assert.equal((await revoked('/market', { headers })).status, 401);
  assert.equal((await accept(revoked)).status, 401);
  assert.equal((await accept(request, randomBytes(32).toString('base64url'))).status, 401);
  assert.equal((await accept(request, '')).status, 401);
});
test('cross-site actions and invitation redemption are blocked', async t => {
  t.mock.method(console, 'log', () => {}); const request = await serverFor(t);
  const headers = { cookie: `__Host-goscrape_access=${token}`, origin: 'https://evil.example' };
  for (const path of ['/api/sellers','/api/invite/accept']) assert.equal((await request(path, { method: 'POST', headers })).status, 403);
  assert.equal((await request('/scrapePage/', { headers: { cookie: headers.cookie, 'sec-fetch-site': 'cross-site' } })).status, 403);
});
test('API throttling applies and credentials do not enter request logs', async t => {
  const logs = []; t.mock.method(console, 'log', line => logs.push(line)); const request = await serverFor(t);
  for (let i=0;i<120;i++) assert.equal((await request('/api/access?secret=never-log-this', { headers: { cookie: `__Host-goscrape_access=${token}` } })).status, 200);
  assert.equal((await request('/api/access')).status, 429);
  assert.equal((await request('/healthz')).status, 200);
  assert.ok(!logs.join('\n').includes(token)); assert.ok(!logs.join('\n').includes('never-log-this'));
});
test('local development stays accessible', async t => {
  const request = await serverFor(t, { NODE_ENV: 'development' });
  assert.deepEqual(await (await request('/api/access')).json(), { canManage: true });
});
