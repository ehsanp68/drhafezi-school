// تست‌های مسیر شبکهٔ پنل روبینو:
//   ۱) تلاش خودکار روی چند DC با تایم‌اوت کوتاه و پیام خطای روشن فارسی
//   ۲) بررسی تشخیصی (`/rubino/api/diagnostics`) با گزارش per-DC و networkBlocked
//   ۳) مسیر جایگزین امن (رلهٔ سرور مدرسه) با امضای HMAC
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const http = require('node:http');
const nodeCrypto = require('node:crypto');

const lib = (name) => import(path.join(__dirname, '../lib/rubino', name));
const apiModule = () => import(path.join(__dirname, '../functions/rubino/api/[[path]].js'));
const relayModule = () => import(path.join(__dirname, '../tools/rubino-relay.mjs'));

const DC_URL = 'https://getdcmess.iranlms.ir';
const DC_OK = 'https://messengerg2c4.iranlms.ir/';
const DC_BLOCKED = 'https://messengerg2c3.iranlms.ir/';
const RUBINO_OK = 'https://rubino1.iranlms.ir/';
const RELAY_TOKEN = 'relay-test-token-0123456789abcdefghijklmnop';

class MemoryKV {
  constructor() {
    this.map = new Map();
  }
  async get(key, type) {
    const value = this.map.get(key);
    if (value === undefined) return null;
    return type === 'json' ? JSON.parse(value) : value;
  }
  async put(key, value) {
    this.map.set(key, String(value));
  }
  async delete(key) {
    this.map.delete(key);
  }
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
}

function makeContext({ url, method = 'GET', body, headers = {}, env, formData }) {
  const init = { method, headers };
  if (formData) init.body = formData;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { ...headers, 'Content-Type': 'application/json' };
  }
  return { request: new Request(url, init), env };
}

async function loginToken(handler, env) {
  const res = await handler(makeContext({
    url: 'https://drhafezi-school.ir/rubino/api/login',
    method: 'POST',
    body: { password: 'panel-secret' },
    env,
  }));
  return (await res.json()).token;
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function close(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

// ─────────────────────────────────────────────────────────────────────────────
// ۱) تلاش روی چند DC
// ─────────────────────────────────────────────────────────────────────────────
test('ورود: درخواست روی چند DC با تایم‌اوت کوتاه تکرار می‌شود و از DC دوم جواب می‌گیرد', async () => {
  const protocol = await lib('protocol.js');
  const { aesDecrypt, aesEncrypt } = await lib('crypto.js');
  protocol.clearDcCache();

  const calls = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    const target = String(url);
    calls.push(target);
    if (target.startsWith(DC_URL)) {
      return jsonResponse({ status: 'OK', data: { API: { '1': DC_BLOCKED, '2': DC_OK }, default_apis: ['1', '2'] } });
    }
    if (target === DC_BLOCKED) throw new TypeError('fetch failed: connect ECONNREFUSED');
    if (target === DC_OK) {
      const body = JSON.parse(init.body);
      const key = body.tmp_session;
      const inner = JSON.parse(await aesDecrypt(key, body.data_enc));
      assert.equal(inner.method, 'sendCode');
      assert.equal(inner.input.phone_number, '989123456789');
      return jsonResponse({
        status: 'OK',
        data_enc: await aesEncrypt(key, JSON.stringify({ status: 'OK', data: { status: 'OK', phone_code_hash: 'hash-2' } })),
      });
    }
    throw new Error('unexpected url ' + target);
  };

  try {
    const env = { RUBINO_DC_TIMEOUT_MS: '3000', RUBINO_DC_ATTEMPTS: '3' };
    const result = await protocol.sendCode('09123456789', { env });
    assert.equal(result.phoneCodeHash, 'hash-2');
    assert.equal(result.phone, '989123456789');
    assert.ok(calls.includes(DC_BLOCKED), 'DC اول باید امتحان شده باشد');
    assert.ok(calls.includes(DC_OK), 'DC دوم باید امتحان شده باشد');
    assert.ok(calls.indexOf(DC_BLOCKED) < calls.indexOf(DC_OK), 'ترتیب تلاش باید از DC اول باشد');

    // دفعهٔ بعد، آخرین DCِ سالم اول امتحان می‌شود (قفل‌شدن روی DC خراب حذف شده است).
    calls.length = 0;
    const second = await protocol.sendCode('09123456789', { env });
    assert.equal(second.phoneCodeHash, 'hash-2');
    assert.equal(calls.find((target) => target.startsWith('https://messenger')), DC_OK);
  } finally {
    global.fetch = originalFetch;
    protocol.clearDcCache();
  }
});

test('خطای شبکه: پیام فارسی روشن، فهرست تلاش‌ها و ۵۰۲ قابل‌فهم به‌جای خطای مبهم', async () => {
  const protocol = await lib('protocol.js');
  const panel = await lib('panel.js');
  protocol.clearDcCache();
  const originalFetch = global.fetch;
  global.fetch = async () => {
    throw new TypeError('fetch failed');
  };

  try {
    let caught = null;
    try {
      await protocol.sendCode('09123456789');
    } catch (err) {
      caught = err;
    }
    assert.ok(caught, 'باید خطا برگردد');
    assert.equal(caught.name, 'RubikaError');
    assert.equal(caught.network, true);
    assert.ok(Array.isArray(caught.attempts) && caught.attempts.length >= 3, 'همهٔ DCهای کاندید باید گزارش شوند');
    assert.match(caught.message, /مراکز دادهٔ روبیکا/);
    assert.match(caught.message, /بررسی تشخیصی شبکه/);
    assert.match(caught.message, /شماره یا کد پیامک/);
    for (const attempt of caught.attempts) {
      assert.ok(attempt.host, 'هر تلاش باید میزبان داشته باشد');
      assert.equal(attempt.ok, false);
      assert.ok(attempt.summary, 'خلاصهٔ فارسی هر تلاش لازم است');
    }

    const response = panel.errorResponse(caught);
    const body = await response.json();
    assert.equal(response.status, 502);
    assert.equal(body.code, 'NETWORK_BLOCKED');
    assert.equal(body.networkBlocked, true);
    assert.equal(body.attempts.length, caught.attempts.length);
    assert.ok(body.hint.includes('بررسی تشخیصی'));
    assert.equal(body.diagnostics, '/rubino/api/diagnostics');
  } finally {
    global.fetch = originalFetch;
    protocol.clearDcCache();
  }
});

test('خطای پروتکل (نه شبکه) تکرار نمی‌شود و به «شبکه مسدود» تبدیل نمی‌شود', async () => {
  const protocol = await lib('protocol.js');
  protocol.clearDcCache();
  const originalFetch = global.fetch;
  const hit = [];
  global.fetch = async (url) => {
    const target = String(url);
    hit.push(target);
    if (target.startsWith(DC_URL)) {
      return jsonResponse({ status: 'OK', data: { API: { '1': DC_BLOCKED, '2': DC_OK }, default_apis: ['1', '2'] } });
    }
    // سرور پاسخ می‌دهد ولی درخواست را رد می‌کند (مثلاً کد اشتباه).
    return jsonResponse({ status: 'ERROR', status_det: 'INVALID_INPUT' });
  };

  try {
    await assert.rejects(
      () => protocol.postToDataCenters({ api_version: '6' }, { method: 'signIn', env: {} }),
      (err) => {
        assert.equal(err.name, 'RubikaError');
        assert.equal(err.network, false, 'خطای پروتکل نباید network علامت بخورد');
        assert.equal(err.statusDet, 'INVALID_INPUT');
        assert.equal(err.attempts.length, 1, 'یک DC کافی است؛ خطای پروتکل روی DC دیگر تکرار نمی‌شود');
        return true;
      }
    );
    const dcHits = hit.filter((target) => target.startsWith('https://messenger'));
    assert.equal(dcHits.length, 1, 'باید فقط یک DC امتحان شود');
  } finally {
    global.fetch = originalFetch;
    protocol.clearDcCache();
  }
});

test('تنظیمات تلاش روی DC با متغیر محیطی کنترل می‌شود و مقدار نامعتبر نادیده گرفته می‌شود', async () => {
  const { dcSettings } = await lib('protocol.js');
  assert.equal(dcSettings({}).attemptTimeoutMs, 8000);
  assert.equal(dcSettings({}).maxAttempts, 3);
  assert.equal(dcSettings({ RUBINO_DC_TIMEOUT_MS: '4000' }).attemptTimeoutMs, 4000);
  assert.equal(dcSettings({ RUBINO_DC_TIMEOUT_MS: '10' }).attemptTimeoutMs, 3000, 'حداقل ۳ ثانیه');
  assert.equal(dcSettings({ RUBINO_DC_TIMEOUT_MS: '999999' }).attemptTimeoutMs, 20000, 'حداکثر ۲۰ ثانیه');
  assert.equal(dcSettings({ RUBINO_DC_ATTEMPTS: '9' }).maxAttempts, 6);
  assert.equal(dcSettings({ RUBINO_DC_ATTEMPTS: 'abc' }).maxAttempts, 3);
});

// ─────────────────────────────────────────────────────────────────────────────
// ۲) بررسی تشخیصی
// ─────────────────────────────────────────────────────────────────────────────
test('بررسی تشخیصی: DC سالم، DC مسدود و وضعیت networkBlocked را نشان می‌دهد', async () => {
  const protocol = await lib('protocol.js');
  const handler = (await apiModule()).onRequest;
  protocol.clearDcCache();
  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    const target = String(url);
    if (target.startsWith(DC_URL)) {
      return jsonResponse({ status: 'OK', data: { API: { '1': DC_BLOCKED, '2': DC_OK }, default_apis: ['1', '2'] } });
    }
    if (target === DC_OK) {
      return jsonResponse({ status: 'ERROR', status_det: 'INVALID_INPUT' });
    }
    if (target === RUBINO_OK) {
      return jsonResponse({ status: 'ERROR', status_det: 'INVALID_AUTH' });
    }
    throw new TypeError('fetch failed: connect ENETUNREACH');
  };

  const env = { RUBINO_PANEL_PASSWORD: 'panel-secret', SESSION_SECRET: 'random-salt', RUBINO_KV: new MemoryKV() };
  try {
    const token = await loginToken(handler, env);
    const res = await handler(makeContext({
      url: 'https://drhafezi-school.ir/rubino/api/diagnostics',
      headers: { Authorization: `Bearer ${token}` },
      env,
    }));
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.verdict, 'ok');
    assert.equal(data.networkBlocked, false);
    assert.equal(data.counts.directDataCenters, 1);
    assert.equal(data.counts.directRubino, 1);
    assert.equal(data.transport.mode, 'direct');

    const okDc = data.dataCenters.find((probe) => probe.host === 'messengerg2c4.iranlms.ir');
    assert.ok(okDc, 'DC سالم باید در گزارش باشد');
    assert.equal(okDc.ok, true);
    assert.equal(okDc.networkBlocked, false);
    assert.equal(okDc.statusDet, 'INVALID_INPUT');
    assert.match(okDc.statusText, /پاسخ داد/);

    const blockedDc = data.dataCenters.find((probe) => probe.host === 'messengerg2c3.iranlms.ir');
    assert.ok(blockedDc);
    assert.equal(blockedDc.ok, false);
    assert.equal(blockedDc.networkBlocked, true);
    assert.ok(blockedDc.statusText.length > 0);
    for (const probe of [...data.dataCenters, ...data.rubino]) {
      assert.equal(typeof probe.networkBlocked, 'boolean', 'هر ردیف باید networkBlocked بولی داشته باشد');
    }

    assert.equal(data.discovery.sources.length >= 1, true);
    assert.equal(data.discovery.sources[0].ok, true);
    assert.match(data.message, /مسیر مستقیم Cloudflare به روبیکا باز است/);
  } finally {
    global.fetch = originalFetch;
    protocol.clearDcCache();
  }
});

test('بررسی تشخیصی: وقتی همه مسیرها بسته‌اند، verdict=blocked و راهنمای مسیر جایگزین می‌دهد', async () => {
  const protocol = await lib('protocol.js');
  const handler = (await apiModule()).onRequest;
  protocol.clearDcCache();
  const originalFetch = global.fetch;
  global.fetch = async () => {
    throw new TypeError('fetch failed');
  };

  // بررسی تشخیصی نباید به KV وابسته باشد؛ دقیقاً وقتی راه‌اندازی ناقص است هم لازم است.
  const env = { RUBINO_PANEL_PASSWORD: 'panel-secret', SESSION_SECRET: 'random-salt' };
  try {
    const token = await loginToken(handler, env);
    const response = await handler(makeContext({
      url: 'https://drhafezi-school.ir/rubino/api/diagnostics',
      headers: { Authorization: `Bearer ${token}` },
      env,
    }));
    assert.equal(response.status, 200, 'بدون KV هم بررسی تشخیصی باید کار کند');
    const data = await response.json();

    assert.equal(data.verdict, 'blocked');
    assert.equal(data.networkBlocked, true);
    assert.equal(data.counts.directDataCenters, 0);
    assert.equal(data.discovery.sources.length, 1, 'وقتی به سرور نرسیدیم، تلاش POST بی‌فایده تکرار نمی‌شود');
    assert.ok(data.recommendations.some((item) => item.includes('RUBINO_UPSTREAM_URL')));
    assert.match(data.message, /بسته است/);
    assert.equal(data.transport.relay.configured, false);
  } finally {
    global.fetch = originalFetch;
    protocol.clearDcCache();
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ۳) مسیر جایگزین امن (رله)
// ─────────────────────────────────────────────────────────────────────────────
test('رله: HMAC، allowlist هدرها و پیکربندی transport درست کار می‌کند', async () => {
  const { rubikaFetch, transportInfo, upstreamConfig, TransportError } = await lib('transport.js');
  const { createRelayServer } = await relayModule();

  const upstream = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ok: true,
        method: req.method,
        url: req.url,
        headers: req.headers,
        bodyText: Buffer.concat(chunks).toString('utf8'),
      }));
    });
  });
  const upstreamPort = await listen(upstream);

  const relay = createRelayServer({
    token: RELAY_TOKEN,
    host: '127.0.0.1',
    port: 0,
    path: '/relay',
    allowedHosts: ['127.0.0.1'],
    maxBytes: 1024 * 1024,
    maxResponseBytes: 1024 * 1024,
    maxSkewMs: 90_000,
    upstreamTimeoutMs: 10_000,
    allowInsecureTargets: true,
    quiet: true,
  });
  const relayPort = await listen(relay);

  const targetUrl = `http://127.0.0.1:${upstreamPort}/api/inner`;
  const env = {
    RUBINO_UPSTREAM_URL: `http://127.0.0.1:${relayPort}/relay`,
    RUBINO_UPSTREAM_TOKEN: RELAY_TOKEN,
    RUBINO_UPSTREAM_MODE: 'only',
  };

  try {
    assert.equal(upstreamConfig(env).ready, true);
    assert.equal(transportInfo(env).mode, 'relay');

    const res = await rubikaFetch(
      env,
      targetUrl,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          auth: 'rubika-auth-value',
          Authorization: 'Bearer panel-token-must-not-leak',
        },
        body: JSON.stringify({ hello: 'world' }),
      },
      { timeoutMs: 5000 }
    );
    const echo = await res.json();
    assert.equal(echo.method, 'POST');
    assert.equal(echo.url, '/api/inner');
    assert.equal(echo.bodyText, JSON.stringify({ hello: 'world' }));
    assert.equal(echo.headers.auth, 'rubika-auth-value', 'هدر auth روبیکا باید منتقل شود');
    assert.equal(echo.headers.authorization, undefined, 'هدر Authorization پنل نباید به رله برود');

    // توکن اشتباه → رله امضا را رد می‌کند
    await assert.rejects(
      () => rubikaFetch({ ...env, RUBINO_UPSTREAM_TOKEN: 'x'.repeat(40) }, targetUrl, { method: 'POST', body: '{}' }, { timeoutMs: 5000 }),
      (err) => {
        assert.ok(err instanceof TransportError);
        assert.equal(err.kind, 'relay');
        assert.equal(err.httpStatus, 401);
        return true;
      }
    );

    // میزبان غیرمجاز برای رله
    await assert.rejects(
      () => rubikaFetch(env, `http://localhost:${upstreamPort}/x`, { method: 'POST', body: '{}' }, { timeoutMs: 5000 }),
      (err) => err.kind === 'relay' && err.httpStatus === 400
    );

    // پیکربندی ناقص قفل نمی‌کند، فقط رله غیرفعال می‌شود.
    const weak = upstreamConfig({ RUBINO_UPSTREAM_URL: 'https://relay.example.ir/relay', RUBINO_UPSTREAM_TOKEN: 'short' });
    assert.equal(weak.configured, true);
    assert.equal(weak.ready, false);
    assert.equal(weak.reason, 'token-missing');
    const insecure = upstreamConfig({ RUBINO_UPSTREAM_URL: 'http://relay.example.ir/relay', RUBINO_UPSTREAM_TOKEN: RELAY_TOKEN });
    assert.equal(insecure.reason, 'url-insecure', 'رلهٔ تولیدی باید https باشد');
  } finally {
    await close(relay);
    await close(upstream);
  }
});

test('رله: timestamp قدیمی (حملهٔ تکرار) رد می‌شود', async () => {
  const { createRelayServer } = await relayModule();
  const relay = createRelayServer({
    token: RELAY_TOKEN,
    host: '127.0.0.1',
    port: 0,
    path: '/relay',
    allowedHosts: ['rubika.ir'],
    maxBytes: 4096,
    maxResponseBytes: 4096,
    maxSkewMs: 30_000,
    upstreamTimeoutMs: 5000,
    allowInsecureTargets: false,
    quiet: true,
  });
  const port = await listen(relay);
  const payload = JSON.stringify({ url: 'https://rubika.ir/x', method: 'GET', headers: {}, bodyBase64: '' });
  const oldTimestamp = String(Date.now() - 120_000);
  const signature = nodeCrypto.createHmac('sha256', RELAY_TOKEN).update(`${oldTimestamp}.${payload}`).digest('base64');

  try {
    const res = await fetch(`http://127.0.0.1:${port}/relay`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Relay-Timestamp': oldTimestamp,
        'X-Relay-Signature': signature,
      },
      body: payload,
    });
    const body = await res.json();
    assert.equal(res.status, 401);
    assert.match(body.error, /timestamp/);

    const health = await (await fetch(`http://127.0.0.1:${port}/health`)).json();
    assert.equal(health.ok, true);
    assert.equal(health.name, 'drhafezi-rubino-relay');
  } finally {
    await close(relay);
  }
});

test('مسیر جایگزین در حالت fallback فقط وقتی مسیر مستقیم خطای شبکه داد استفاده می‌شود', async () => {
  const { rubikaFetch } = await lib('transport.js');
  const { createRelayServer } = await relayModule();

  const upstream = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ via: 'relay-upstream' }));
  });
  const upstreamPort = await listen(upstream);
  const relay = createRelayServer({
    token: RELAY_TOKEN,
    host: '127.0.0.1',
    port: 0,
    path: '/relay',
    allowedHosts: ['127.0.0.1'],
    maxBytes: 4096,
    maxResponseBytes: 4096,
    maxSkewMs: 90_000,
    upstreamTimeoutMs: 10_000,
    allowInsecureTargets: true,
    quiet: true,
  });
  const relayPort = await listen(relay);

  const targetUrl = `http://127.0.0.1:${upstreamPort}/api`;
  const env = {
    RUBINO_UPSTREAM_URL: `http://127.0.0.1:${relayPort}/relay`,
    RUBINO_UPSTREAM_TOKEN: RELAY_TOKEN,
    RUBINO_UPSTREAM_MODE: 'fallback',
  };

  const realFetch = global.fetch;
  let calls = 0;
  // اولین درخواست (مسیر مستقیم) شبیه‌سازی مسدودبودن؛ بقیه عبور داده می‌شوند.
  global.fetch = async (url, init) => {
    calls += 1;
    if (calls === 1) throw new TypeError('fetch failed: connect timeout');
    return realFetch(url, init);
  };

  try {
    const res = await rubikaFetch(env, targetUrl, { method: 'POST', body: '{}' }, { timeoutMs: 5000 });
    assert.deepEqual(await res.json(), { via: 'relay-upstream' });
    assert.ok(calls >= 2, 'بعد از خطای مسیر مستقیم، رله باید امتحان شود');
  } finally {
    global.fetch = realFetch;
    await close(relay);
    await close(upstream);
  }
});

test('health وضعیت مسیر جایگزین را بدون افشای توکن اعلام می‌کند', async () => {
  const handler = (await apiModule()).onRequest;
  const base = { RUBINO_PANEL_PASSWORD: 'panel-secret', SESSION_SECRET: 'random-salt', RUBINO_KV: new MemoryKV() };

  const direct = await (await handler(makeContext({ url: 'https://drhafezi-school.ir/rubino/api/health', env: base }))).json();
  assert.equal(direct.transport.mode, 'direct');
  assert.equal(direct.transport.relay.configured, false);
  assert.equal(direct.dc.maxAttempts, 3);

  const relayEnv = {
    ...base,
    RUBINO_UPSTREAM_URL: 'https://relay.example.ir/relay',
    RUBINO_UPSTREAM_TOKEN: RELAY_TOKEN,
    RUBINO_UPSTREAM_MODE: 'fallback',
  };
  const withRelay = await (await handler(makeContext({ url: 'https://drhafezi-school.ir/rubino/api/health', env: relayEnv }))).json();
  assert.equal(withRelay.transport.mode, 'fallback');
  assert.equal(withRelay.transport.relay.ready, true);
  assert.equal(withRelay.transport.relay.host, 'relay.example.ir');
  assert.equal(JSON.stringify(withRelay).includes(RELAY_TOKEN), false, 'توکن رله هرگز نباید برگردد');
});
