// تست‌های رفع خطای ۵۰۲ سکوی Cloudflare:
//   ۱) مهلت نهایی (deadline) کل فراخوانی باید زیر سقف ~۳۰ ثانیه‌ای سکو بماند،
//      حتی وقتی همهٔ مسیرهای شبکه بی‌پاسخ‌اند (مستقیم و رله).
//   ۲) PBKDF2 سبک‌شده (v3) و کش کلیدهای مشتق‌شده برای سقف CPU پلن رایگان.
//   ۳) مهاجرت دادهٔ رمزنگاری‌شدهٔ v2 به v3 بدون قفل‌شدن نشست.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const lib = (name) => import(path.join(__dirname, '../lib/rubino', name));

class MemoryKV {
  constructor() {
    this.map = new Map();
  }
  async get(key) {
    const value = this.map.get(key);
    return value === undefined ? null : value;
  }
  async put(key, value) {
    this.map.set(key, String(value));
  }
  async delete(key) {
    this.map.delete(key);
  }
}

/** fetchای که تا سقف سیگنال AbortSignal صبر می‌کند و بعد timeout می‌دهد. */
function installingHangingFetch() {
  const originalFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' })),
        60000
      );
      init.signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          reject(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }));
        },
        { once: true }
      );
    });
  };
  return () => {
    global.fetch = originalFetch;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// ۱) مهلت نهایی و تنظیمات DC
// ─────────────────────────────────────────────────────────────────────────────
test('مهلت نهایی: پیش‌فرض ۲۴ ثانیه و clamp بین ۸ تا ۲۸ ثانیه', async () => {
  const protocol = await lib('protocol.js');
  assert.equal(protocol.hardDeadlineMs({}), 24000);
  assert.equal(protocol.hardDeadlineMs({ RUBINO_HARD_DEADLINE_MS: '10000' }), 10000);
  assert.equal(protocol.hardDeadlineMs({ RUBINO_HARD_DEADLINE_MS: '1000' }), 8000, 'کمترین مقدار ۸ ثانیه');
  assert.equal(protocol.hardDeadlineMs({ RUBINO_HARD_DEADLINE_MS: '99999' }), 28000, 'بیشترین مقدار ۲۸ ثانیه');
  assert.equal(protocol.hardDeadlineMs({ RUBINO_HARD_DEADLINE_MS: 'abc' }), 24000, 'مقدار نامعتبر → پیش‌فرض');
  assert.equal(protocol.dcSettings({}).hardDeadlineMs, 24000);
});

test('مهلت نهایی: با شبکهٔ بی‌پاسخ، فراخوانی پیش از سقف سکو با خطای فارسی تمام می‌شود', async () => {
  const protocol = await lib('protocol.js');
  protocol.clearDcCache();
  const restore = installingHangingFetch();
  try {
    const deadlineMs = Date.now() + 2500;
    const started = Date.now();
    await assert.rejects(
      () => protocol.postToDataCenters({ api_version: '6' }, { method: 'sendCode', env: {}, deadlineMs }),
      (err) => {
        assert.equal(err.name, 'RubikaError');
        assert.equal(err.network, true);
        assert.ok(Array.isArray(err.attempts) && err.attempts.length >= 1);
        assert.match(err.message, /مراکز دادهٔ روبیکا/);
        assert.match(err.message, /شماره یا کد پیامک/);
        return true;
      }
    );
    const elapsed = Date.now() - started;
    // مهلت ۲.۵ ثانیه بود؛ کل فراخوانی باید با حاشیهٔ امن زیر ~۴ ثانیه تمام شده باشد،
    // نه اینکه منتظر تایم‌اوت ۸ ثانیه‌ای هر DC بماند.
    assert.ok(elapsed < 4000, `انتظار زیر ۴ ثانیه، ولی ${elapsed}ms طول کشید`);
  } finally {
    restore();
    protocol.clearDcCache();
  }
});

test('مهلت نهایی: کشف DC هم با همان مهلت محدود می‌شود (پروب دوم وقتی جا نیست اجرا نمی‌شود)', async () => {
  const protocol = await lib('protocol.js');
  protocol.clearDcCache();
  const seen = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    seen.push(String(url));
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), 60000);
      init.signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('timeout')); }, { once: true });
    });
  };
  try {
    // مهلت کوتاه‌تر از دو پروب کشف (هرکدام ۵ ثانیه)؛ فقط یک پروب باید اجرا شود.
    const started = Date.now();
    const result = await protocol.discoverDataCenters(
      {},
      { forceRefresh: true, timeoutMs: 5000, deadlineMs: Date.now() + 2500 }
    );
    assert.ok(Date.now() - started < 4000, 'کشف DC نباید از مهلت ۲.۵ ثانیه رد شود');
    assert.equal(result.usedFallback, true, 'با کشف ناموفق باید فهرست پشتیبان برگردد');
    const discoveryCalls = seen.filter((u) => u.includes('getdcmess'));
    assert.equal(discoveryCalls.length, 1, 'با مهلت کوتاه نباید پروب دوم کشف اجرا شود');
  } finally {
    global.fetch = originalFetch;
    protocol.clearDcCache();
  }
});

test('لایهٔ انتقال: مهلت گذشته بدون هیچ fetch جدید خطای budget می‌دهد', async () => {
  const transport = await lib('transport.js');
  const originalFetch = global.fetch;
  let called = false;
  global.fetch = async () => {
    called = true;
    return new Response('{}', { status: 200 });
  };
  try {
    await assert.rejects(
      () =>
        transport.rubikaFetchDetailed(
          {},
          'https://messengerg2c3.iranlms.ir/',
          { method: 'POST' },
          { timeoutMs: 5000, deadlineMs: Date.now() - 1000 }
        ),
      (err) => err.name === 'TransportError' && err.kind === 'budget'
    );
    assert.equal(called, false, 'با مهلت گذشته نباید هیچ fetchی زده شود');
  } finally {
    global.fetch = originalFetch;
  }
});

test('لایهٔ انتقال: مسیر رله هم از مهلت نهایی عبور نمی‌کند', async () => {
  const transport = await lib('transport.js');
  const originalFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), 60000);
      init.signal?.addEventListener('abort', () => { clearTimeout(timer); reject(new Error('timeout')); }, { once: true });
    });
  };
  const env = {
    RUBINO_UPSTREAM_URL: 'https://relay.example.ir/relay',
    RUBINO_UPSTREAM_TOKEN: 'x'.repeat(40),
    RUBINO_UPSTREAM_MODE: 'only',
  };
  try {
    const started = Date.now();
    await assert.rejects(
      () =>
        transport.rubikaFetchDetailed(
          env,
          'https://messengerg2c3.iranlms.ir/',
          { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' },
          { timeoutMs: 8000, via: 'relay', deadlineMs: Date.now() + 2500 }
        ),
      (err) => err.name === 'TransportError'
    );
    assert.ok(Date.now() - started < 4000, 'رله باید با مهلت ۲.۵ ثانیه قطع شده باشد');
  } finally {
    global.fetch = originalFetch;
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// ۲) رمزنگاری سبک v3 و کش کلیدها (سقف ۱۰ms CPU پلن رایگان)
// ─────────────────────────────────────────────────────────────────────────────
test('ذخیره‌سازی: نوشتن با پوشش v3 (PBKDF2 سبک) انجام می‌شود', async () => {
  const store = await lib('panel-store.js');
  const env = { SESSION_SECRET: 'deadline-test-secret', RUBINO_KV: new MemoryKV() };
  await store.saveSession(env, { auth: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6', phone: '989123456789' });
  const raw = env.RUBINO_KV.map.get('rubino:session');
  assert.match(raw, /^rubino:encrypted:v3:/);
  assert.equal(raw.includes('A1b2C3d4'), false);
  const read = await store.readSession(env);
  assert.equal(read.auth, 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6');
});

test('ذخیره‌سازی: دادهٔ قدیمی v2 (۱۰۰ هزار تکرار) خوانده و خودکار به v3 مهاجرت می‌کند', async () => {
  const store = await lib('panel-store.js');
  const { toBase64, utf8 } = await lib('crypto.js');
  const env = { SESSION_SECRET: 'deadline-test-secret', RUBINO_KV: new MemoryKV() };
  const session = { auth: 'Zx8Kq2Lm4Np7Rt1Vw3Yb6Cd9Ef5Gh0Jk', phone: '989123456789' };

  // بازسازی دستی پوشش v2 با همان پارامترهای نسخهٔ قبلی
  const base = await crypto.subtle.importKey('raw', utf8(env.SESSION_SECRET), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: utf8('drhafezi-rubino-storage|v2'), iterations: 100000 },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: utf8('drhafezi-rubino-kv-v1') },
    key,
    utf8(JSON.stringify(session))
  );
  env.RUBINO_KV.map.set('rubino:session', `rubino:encrypted:v2:${toBase64(iv)}.${toBase64(encrypted)}`);

  assert.equal((await store.readSession(env)).auth, session.auth);
  assert.match(env.RUBINO_KV.map.get('rubino:session'), /^rubino:encrypted:v3:/, 'v2 باید در خواندن به v3 برسد');
  assert.equal((await store.readSession(env)).auth, session.auth, 'خواندن پس از مهاجرت هم کار کند');
});

test('کش کلیدها: درخواست‌های گرم دوباره PBKDF2 اجرا نمی‌کنند', async () => {
  const store = await lib('panel-store.js');
  const env = { SESSION_SECRET: 'cache-test-secret-42', RUBINO_PANEL_PASSWORD: 'panel-pw', RUBINO_KV: new MemoryKV() };

  const originalDeriveBits = crypto.subtle.deriveBits.bind(crypto.subtle);
  const originalDeriveKey = crypto.subtle.deriveKey.bind(crypto.subtle);
  let deriveBitsCalls = 0;
  let deriveKeyCalls = 0;
  crypto.subtle.deriveBits = (...args) => {
    deriveBitsCalls += 1;
    return originalDeriveBits(...args);
  };
  crypto.subtle.deriveKey = (...args) => {
    deriveKeyCalls += 1;
    return originalDeriveKey(...args);
  };
  try {
    // توکن پنل: اولین امضا یک مشتق، verifyهای بعدی از کش
    const token = await store.signPanelToken(env, 1);
    const bitsAfterSign = deriveBitsCalls;
    assert.ok(bitsAfterSign >= 1);
    await store.verifyPanelToken(env, token);
    await store.verifyPanelToken(env, token);
    assert.equal(deriveBitsCalls, bitsAfterSign, 'verify روی ایزولت گرم نباید PBKDF2 تازه بزند');

    // کلید ذخیره‌سازی: اولین نوشتن یک deriveKey، نوشتن/خواندن بعدی از کش
    await store.saveSession(env, { auth: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6' });
    const keysAfterFirstWrite = deriveKeyCalls;
    assert.ok(keysAfterFirstWrite >= 1);
    await store.saveSession(env, { auth: 'B1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6' });
    await store.readSession(env);
    assert.equal(deriveKeyCalls, keysAfterFirstWrite, 'نوشتن/خواندن دوم نباید کلید PBKDF2 تازه بسازد');
  } finally {
    crypto.subtle.deriveBits = originalDeriveBits;
    crypto.subtle.deriveKey = originalDeriveKey;
  }
});

test('توکن پنل: پس از تغییر SESSION_SECRET توکن قبلی پذیرفته نمی‌شود', async () => {
  const store = await lib('panel-store.js');
  const env = { SESSION_SECRET: 'token-v3-secret', RUBINO_PANEL_PASSWORD: 'panel-pw' };
  const token = await store.signPanelToken(env, 1);
  assert.ok(await store.verifyPanelToken(env, token));
  assert.equal(await store.verifyPanelToken({ ...env, SESSION_SECRET: 'changed-secret' }, token), null);
  assert.equal(await store.verifyPanelToken(env, ''), null);
});
