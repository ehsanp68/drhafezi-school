const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const nodeCrypto = require('node:crypto');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

const COUNTERS_KEY = 'drhafezi-site-visits:v1:counters';
const PRESENCE_KEY = 'drhafezi-site-visits:v1:presence';
const LEGACY_KEY = 'drhafezi-site-visits:v1';

// KVNamespace کلاودفلر: getWithMetadata دارد (و همین آن را از سطل R2 جدا می‌کند)
function mockKv(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    map,
    puts: 0,
    async get(key) { return map.has(key) ? map.get(key) : null; },
    async getWithMetadata(key) { return { value: map.has(key) ? map.get(key) : null, metadata: null }; },
    async put(key, value) { this.puts += 1; map.set(key, typeof value === 'string' ? value : String(value)); },
    async delete(key) { map.delete(key); }
  };
}

// R2Bucket کلاودفلر: get() یک بدنه برمی‌گرداند (نه رشته) و createMultipartUpload دارد
function mockR2(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    map,
    puts: 0,
    async get(key) {
      if (!map.has(key)) return null;
      const value = map.get(key);
      return {
        async text() { return value; },
        async json() { return JSON.parse(value); },
        async arrayBuffer() { return new TextEncoder().encode(value).buffer; }
      };
    },
    async put(key, value) { this.puts += 1; map.set(key, typeof value === 'string' ? value : String(value)); },
    async delete(key) { map.delete(key); },
    async head(key) { return map.has(key) ? { key } : null; },
    async list() { return { objects: [...map.keys()].map(key => ({ key })), truncated: false }; },
    createMultipartUpload() { throw new Error('not used in tests'); },
    resumeMultipartUpload() { throw new Error('not used in tests'); }
  };
}

// پیوند عجیبی که فقط get/put/delete دارد (نمی‌دانیم چیست) — قابل استفاده است ولی KV/R2 نیست
function mockOddBinding() {
  const map = new Map();
  return {
    map,
    async get(key) { return map.has(key) ? map.get(key) : null; },
    async put(key, value) { map.set(key, value); },
    async delete(key) { map.delete(key); }
  };
}

// پروکسی کلاودفلر مثل ASSETS: همه متدها «هستند» ولی صدا زدنشان خطا می‌دهد
function mockFetcherProxy() {
  const calls = [];
  const stub = name => () => { calls.push(name); return Promise.reject(new Error('The RPC receiver does not implement the method "' + name + '"')); };
  return {
    calls,
    get: stub('get'),
    put: stub('put'),
    delete: stub('delete'),
    getWithMetadata: stub('getWithMetadata'),
    createMultipartUpload: stub('createMultipartUpload'),
    fetch: () => Promise.reject(new Error('nope'))
  };
}

// رمزنگاری مرورگر/کلاودفلر (crypto.subtle) در تست با نسخه Node شبیه‌سازی می‌شود
function mockCrypto() {
  return {
    subtle: {
      digest: async (algorithm, bytes) => {
        const hash = nodeCrypto.createHash('sha256').update(Buffer.from(bytes)).digest();
        return hash.buffer.slice(hash.byteOffset, hash.byteOffset + hash.byteLength);
      }
    }
  };
}

function hashOfIp(ip, salt) {
  return nodeCrypto.createHash('sha256')
    .update(Buffer.from((salt || 'drhafezi-visit-salt') + '|' + ip, 'utf8'))
    .digest().subarray(0, 8).toString('hex');
}

// بارگذاری همان کد تابع کلاودفلر در یک محیط ایزوله با کنترل زمان
function loadApi(now, extraGlobals) {
  const src = read('functions/api/visit.js')
    .replace(/\bexport async function\b/g, 'async function')
    .replace(/\bexport function\b/g, 'function');
  let current = new Date(now);
  class TestDate extends Date {
    constructor(...args) { super(...(args.length ? args : [current.getTime()])); }
    static now() { return current.getTime(); }
  }
  const ctx = Object.assign({ Response, Request, URL, Date: TestDate }, extraGlobals || {});
  vm.runInNewContext(src + '\nthis.h = { onRequestGet, onRequestPost, onRequestOptions };', ctx);
  ctx.setTime = iso => { current = new Date(iso); };
  return ctx;
}

function makeRequest(url, auth, body, extraHeaders) {
  const headers = Object.assign({}, extraHeaders);
  return {
    url,
    headers: { get: key => (key === 'Authorization' ? (auth || null) : (headers[key] || null)) },
    text: async () => (body === undefined || body === null ? '' : (typeof body === 'string' ? body : JSON.stringify(body)))
  };
}

const post = (ctx, env, body, url) =>
  ctx.h.onRequestPost({ request: makeRequest(url || 'https://drhafezi-school.ir/api/visit', null, body), env });

const getStats = (ctx, env, auth, query) =>
  ctx.h.onRequestGet({
    request: makeRequest('https://drhafezi-school.ir/api/visit' + (query || ''), auth, undefined),
    env
  });

const countersOf = store => JSON.parse(store.map.get(COUNTERS_KEY));
const presenceOf = store => JSON.parse(store.map.get(PRESENCE_KEY));

/* ────────────────────────────── تست‌های اصلی ────────────────────────────── */

test('a view is counted, saved in KV and repeated hits from the same visitor are ignored', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  const first = await (await post(ctx, env, { visitorId: 'visitor-a', path: '/news/?from=telegram#top' })).json();
  assert.equal(first.ok, true);
  assert.equal(first.counted, true);
  assert.equal(first.total, 1);
  assert.equal(first.today, 1);
  assert.equal(first.uniqueToday, 1);
  assert.equal(first.online, 1);
  assert.equal(first.week, 1);
  assert.equal(first.month, 1);
  assert.equal(first.storage, 'kv');
  assert.equal(first.timezone, 'Asia/Tehran');
  assert.ok(first.updatedAt);

  // همان بازدیدکننده بلافاصله بعد: بازدید جدید شمرده نمی‌شود ولی حضور تازه می‌شود
  const repeat = await (await post(ctx, env, { visitorId: 'visitor-a', path: '/news/' })).json();
  assert.equal(repeat.total, 1);
  assert.equal(repeat.counted, undefined);
  assert.equal(repeat.online, 1);

  // بازدیدکننده دوم
  const second = await (await post(ctx, env, { visitorId: 'visitor-b', path: '/about/' })).json();
  assert.equal(second.total, 2);
  assert.equal(second.uniqueToday, 2);
  assert.equal(second.online, 2);

  // شمارنده‌ها و حضور در دو کلید جدا ذخیره می‌شوند
  const counters = countersOf(kv);
  assert.equal(counters.total, 2);
  assert.equal(counters.views['2026-10-13'], 2);
  assert.deepEqual(Object.keys(counters.paths).sort(), ['/about/', '/news/']);
  assert.equal(counters.firstSeen, '2026-10-13T09:00:00.000Z');
  const presence = presenceOf(kv);
  assert.deepEqual(Object.keys(presence.visitors).sort(), ['visitor-a', 'visitor-b']);
  assert.equal(presence.visitors['visitor-a'].v, Date.parse('2026-10-13T09:00:00Z'));
  assert.ok(kv.puts >= 4, 'هر بازدید شمارنده و حضور را می‌نویسد');
  assert.equal(kv.map.has(LEGACY_KEY), false, 'قالب قدیمی استفاده نمی‌شود');
});

test('ping keeps a visitor online without touching the visit counters', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  await post(ctx, env, { visitorId: 'visitor-a', path: '/' });
  const countersBefore = kv.map.get(COUNTERS_KEY);
  const putsBefore = kv.puts;
  ctx.setTime('2026-10-13T09:20:00Z'); // حضور قبلی از پنجره «آنلاین» خارج شده است

  const ping = await (await post(ctx, env, { visitorId: 'visitor-a', path: '/', ping: true })).json();
  assert.equal(ping.total, 1, 'تپش نباید بازدید جدید بسازد');
  assert.equal(ping.today, 1);
  assert.equal(ping.online, 1, 'تپش باید بازدیدکننده را آنلاین نگه دارد');
  assert.equal(kv.map.get(COUNTERS_KEY), countersBefore, 'تپش شمارنده‌ها را دوباره نمی‌نویسد');
  assert.equal(kv.puts, putsBefore + 1, 'تپش فقط کلید حضور را می‌نویسد');

  const later = await (await post(ctx, env, { visitorId: 'visitor-a', path: '/news/' })).json();
  assert.equal(later.total, 2, 'بازدید واقعی بعد از گذشت زمان شمرده می‌شود');
  assert.equal(later.counted, true);
});

test('online counts only visitors from the last five minutes', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T10:00:00Z');

  await post(ctx, env, { visitorId: 'a', path: '/' });
  ctx.setTime('2026-10-13T10:02:00Z');
  await post(ctx, env, { visitorId: 'b', path: '/' });
  assert.equal((await (await getStats(ctx, env)).json()).online, 2);

  ctx.setTime('2026-10-13T10:06:30Z'); // نفر a بیرون از پنجره ۵ دقیقه‌ای، نفر b داخل آن
  assert.equal((await (await getStats(ctx, env)).json()).online, 1);

  ctx.setTime('2026-10-13T10:30:00Z');
  assert.equal((await (await getStats(ctx, env)).json()).online, 0);
});

test('GET only reads: it never counts a visit or writes to storage', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T07:00:00Z');

  const empty = await (await getStats(ctx, env)).json();
  assert.equal(empty.total, 0);
  assert.equal(empty.online, 0);
  assert.equal(empty.ok, true);
  assert.equal(empty.storage, 'kv');
  assert.equal(kv.map.size, 0);
  assert.equal(kv.puts, 0);
});

test('details are protected by the panel password and include a 14-day series', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');
  await post(ctx, env, { visitorId: 'a', path: '/' });
  await post(ctx, env, { visitorId: 'b', path: '/gallery/' });
  ctx.setTime('2026-10-13T09:01:00Z');
  await post(ctx, env, { visitorId: 'b', path: '/gallery/' });
  ctx.setTime('2026-10-13T09:02:00Z');
  await post(ctx, env, { visitorId: 'b', path: '/panel/' });

  const denied = await getStats(ctx, env, null, '?details=1');
  assert.equal(denied.status, 401);
  assert.equal((await denied.json()).error, 'عدم دسترسی');

  const allowed = await getStats(ctx, env, 'Bearer pw', '?details=1');
  assert.equal(allowed.status, 200);
  const data = await allowed.json();
  assert.equal(data.daily.length, 14);
  assert.deepEqual(data.daily.map(d => d.date).slice(-1), ['2026-10-13']);
  assert.equal(data.daily[data.daily.length - 1].views, 4);
  assert.equal(data.daily[data.daily.length - 1].visitors, 2);
  assert.equal(data.pages[0].path, '/gallery/', 'page with most views comes first');
  assert.equal(data.pages.find(p => p.path === '/panel/').views, 1);
  assert.equal(data.pages.find(p => p.path === '/').views, 1);
  assert.equal(data.busiestDay.date, '2026-10-13');
  assert.deepEqual(data.store, { kind: 'kv', name: 'STATS_KV' });

  const withoutDetails = await (await getStats(ctx, env, null)).json();
  assert.equal(withoutDetails.daily, undefined, 'سری روزانه فقط برای پنل می‌آید');
  assert.equal(withoutDetails.pages, undefined);
  assert.equal(withoutDetails.store, undefined, 'نام پیوند ذخیره‌سازی عمومی نیست');
});

test('day keys follow Tehran midnight, not UTC', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T20:29:00Z'); // ۲۳:۵۹ به وقت تهران
  await post(ctx, env, { visitorId: 'late', path: '/' });
  let counters = countersOf(kv);
  assert.equal(counters.views['2026-10-13'], 1);

  ctx.setTime('2026-10-13T20:31:00Z'); // ۰۰:۰۱ روز بعد به وقت تهران
  await post(ctx, env, { visitorId: 'early', path: '/' });
  counters = countersOf(kv);
  assert.equal(counters.views['2026-10-14'], 1);
  assert.equal(counters.views['2026-10-13'], 1);
});

test('old history is trimmed so the stored documents stay small', async () => {
  const counters = {
    firstSeen: '2020-01-02T00:00:00.000Z',
    total: 4000,
    views: { '2020-01-02': 12, '2026-10-10': 4, '2026-10-13': 2 },
    uniq: { '2020-01-02': { c: 9, ids: { old: 1 } }, '2026-10-13': { c: 1, ids: { seen: 1 } } },
    paths: { '/': { c: 3 } },
    ips: { deadbeef: { d: '2020-01-02', c: 10 }, cafebabe: { d: '2026-10-13', c: 1 } }
  };
  const presence = {
    visitors: { stale: { s: Date.parse('2020-01-02T00:00:00Z'), v: 0 }, fresh: { s: Date.parse('2026-10-13T08:59:00Z'), v: 0 } }
  };
  const kv = mockKv({ [COUNTERS_KEY]: JSON.stringify(counters), [PRESENCE_KEY]: JSON.stringify(presence) });
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  const data = await (await post(ctx, env, { visitorId: 'newbie', path: '/' })).json();
  assert.equal(data.total, 4001);
  assert.equal(data.week, 4 + 2 + 1);
  assert.equal(data.month, 4 + 2 + 1);
  assert.equal(data.uniqueWeek, 1 + 1);

  const saved = countersOf(kv);
  assert.deepEqual(Object.keys(saved.views).sort(), ['2026-10-10', '2026-10-13']);
  assert.deepEqual(Object.keys(saved.uniq), ['2026-10-13']);
  assert.deepEqual(Object.keys(saved.ips), ['cafebabe']);
  assert.deepEqual(Object.keys(presenceOf(kv).visitors).sort(), ['fresh', 'newbie']);
});

test('paths are normalised and long paths are cut', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  await post(ctx, env, { visitorId: 'a', path: 'news/' });
  await post(ctx, env, { visitorId: 'b', path: '?utm=x' });
  await post(ctx, env, { visitorId: 'c', path: '/' + 'x'.repeat(500) });

  const paths = Object.keys(countersOf(kv).paths);
  assert.ok(paths.includes('/news/'), paths.join(','));
  assert.ok(paths.includes('/'));
  const longPath = paths.find(p => p.length > 100);
  assert.equal(longPath.length, 200, 'مسیرهای بلند بریده می‌شوند');
  assert.ok(!paths.some(p => p.includes('utm')), 'query string ذخیره نمی‌شود');
});

test('a visit without visitorId or with a broken body still works', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  const res = await post(ctx, env, '{not json');
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.total, 1);
  assert.equal(data.storage, 'kv');

  const empty = await (await post(ctx, env, undefined)).json();
  assert.equal(empty.total, 2, 'بدون بدنه هم یک بازدید شمرده می‌شود');
});

test('privacy signals skip counting entirely', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  // بازدید معمولی شمرده می‌شود
  const normal = await (await post(ctx, env, { visitorId: 'a', path: '/' })).json();
  assert.equal(normal.total, 1);
  assert.equal(kv.map.size, 2);

  ctx.setTime('2026-10-13T09:05:00Z');
  const dntData = await (await ctx.h.onRequestPost({
    request: makeRequest('https://drhafezi-school.ir/api/visit', null, { visitorId: 'b', path: '/' }, { DNT: '1' }),
    env
  })).json();
  assert.equal(dntData.total, 1, 'با DNT بازدید شمرده نمی‌شود');
  assert.equal(countersOf(kv).total, 1, 'با DNT چیزی در حافظه تغییر نمی‌کند');

  const prefetch = await (await ctx.h.onRequestPost({
    request: makeRequest('https://drhafezi-school.ir/api/visit', null, { visitorId: 'c', path: '/' }, { 'Sec-Purpose': 'prefetch' }),
    env
  })).json();
  assert.equal(prefetch.total, 1, 'پیش‌بارگذاری مرورگر شمرده نمی‌شود');
  assert.equal(countersOf(kv).total, 1);
});

test('an R2 bucket works as the store and its body objects are read correctly', async () => {
  const r2 = mockR2();
  const env = { PANEL_PASSWORD: 'pw', SITE_BUCKET: r2 };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  const first = await (await post(ctx, env, { visitorId: 'a', path: '/gallery/' })).json();
  assert.equal(first.storage, 'r2');
  assert.equal(first.counted, true);
  assert.equal(first.total, 1);

  // یک نمونه تازه (مثل درخواست بعدی روی کلاودفلر) باید همان عددها را از سطل بخواند
  const fresh = loadApi('2026-10-13T09:01:00Z');
  const again = await (await post(fresh, env, { visitorId: 'b', path: '/gallery/' })).json();
  assert.equal(again.storage, 'r2');
  assert.equal(again.total, 2, 'عددهای ذخیره‌شده در R2 خوانده می‌شوند (بدنه ← متن)');
  assert.equal(again.uniqueToday, 2);
  assert.equal(again.online, 2);

  const summary = await (await getStats(fresh, env)).json();
  assert.equal(summary.total, 2);
  assert.equal(summary.online, 2);
});

test('a binding that looks like the ASSETS proxy is never used as the store', async () => {
  const proxy = mockFetcherProxy();
  const ctx = loadApi('2026-10-13T09:00:00Z');
  const env = { PANEL_PASSWORD: 'pw', ASSETS: proxy };

  const data = await (await post(ctx, env, { visitorId: 'a', path: '/' })).json();
  assert.equal(data.ok, true);
  assert.equal(data.storage, 'memory', 'ASSETS انبار آمار نیست (خواندن آزمایشی خطا می‌دهد)');
  assert.equal(data.total, 1);
  assert.ok(proxy.calls.includes('get'), 'برای تشخیص، یک خواندن آزمایشی انجام می‌شود');
  assert.ok(!proxy.calls.includes('put'), 'هرگز در ASSETS چیزی نوشته نمی‌شود');

  // حتی اگر ASSETS اول فهرست باشد، انبار واقعی (KV) برنده می‌شود
  const kv = mockKv();
  const ctx2 = loadApi('2026-10-13T09:00:00Z');
  const data2 = await (await post(ctx2, { ASSETS: mockFetcherProxy(), STATS_KV: kv, PANEL_PASSWORD: 'pw' },
    { visitorId: 'a', path: '/' })).json();
  assert.equal(data2.storage, 'kv');
  assert.equal(countersOf(kv).total, 1);
});

test('a working custom binding is used and reported as an own store', async () => {
  const odd = mockOddBinding();
  const ctx = loadApi('2026-10-13T09:00:00Z');
  const env = { PANEL_PASSWORD: 'pw', MY_STORAGE: odd };

  const data = await (await post(ctx, env, { visitorId: 'a', path: '/' })).json();
  assert.equal(data.storage, 'store');
  assert.equal(data.total, 1);
  assert.equal(countersOf(odd).total, 1, 'در انبار متصل نوشته می‌شود');
});

test('the storage probe runs once per instance, not on every request', async () => {
  let probeReads = 0;
  const kv = mockKv();
  const originalGet = kv.get.bind(kv);
  kv.get = async key => {
    if (key.indexOf('probe-does-not-exist') !== -1) probeReads += 1;
    return originalGet(key);
  };
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  await post(ctx, env, { visitorId: 'a', path: '/' });
  await post(ctx, env, { visitorId: 'b', path: '/news/' });
  await getStats(ctx, env);
  assert.equal(probeReads, 1, 'خواندن آزمایشی فقط یک بار برای هر نمونه انجام می‌شود');
});

test('a named KV namespace wins over an R2 bucket', async () => {
  const kv = mockKv();
  const r2 = mockR2();
  const ctx = loadApi('2026-10-13T09:00:00Z');
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv, SITE_BUCKET: r2 };

  const data = await (await post(ctx, env, { visitorId: 'a', path: '/' })).json();
  assert.equal(data.storage, 'kv');
  assert.equal(kv.map.size, 2);
  assert.equal(r2.map.size, 0);
});

test('data stored by the older single-document version is migrated, not lost', async () => {
  const legacy = {
    firstSeen: '2026-10-01T08:00:00.000Z',
    total: 41,
    views: { '2026-10-12': 5, '2026-10-13': 3 },
    uniq: { '2026-10-13': { c: 2, ids: { old1: 1, old2: 1 } } },
    visitors: { old1: { s: Date.parse('2026-10-13T08:50:00Z'), v: 0 } },
    paths: { '/news/': { c: 4 } },
    ips: { cafebabe: { d: '2026-10-13', c: 2 } }
  };
  const kv = mockKv({ [LEGACY_KEY]: JSON.stringify(legacy) });
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  const data = await (await post(ctx, env, { visitorId: 'new1', path: '/' })).json();
  assert.equal(data.total, 42, 'عددهای قبلی حفظ می‌شوند و بازدید تازه اضافه می‌شود');
  assert.equal(data.today, 4);
  assert.equal(data.firstSeen, '2026-10-01T08:00:00.000Z');

  assert.equal(countersOf(kv).total, 42);
  assert.ok(presenceOf(kv).visitors.old1, 'حضور قدیمی هم منتقل می‌شود');
  assert.equal(kv.map.has(LEGACY_KEY), false, 'سند قدیمی بعد از انتقال پاک می‌شود');

  const summary = await (await getStats(loadApi('2026-10-13T09:02:00Z'), env, 'Bearer pw', '?details=1')).json();
  assert.equal(summary.total, 42);
  assert.equal(summary.pages.find(p => p.path === '/news/').views, 4);
});

test('a KV binding with another name is still found, and memory fallback works', async () => {
  const kv = mockKv();
  const named = loadApi('2026-10-13T09:00:00Z');
  const namedData = await (await post(named, { PANEL_PASSWORD: 'pw', MY_STORAGE: kv }, { visitorId: 'a', path: '/' })).json();
  assert.equal(namedData.storage, 'kv');
  assert.equal(namedData.total, 1);

  const memoryCtx = loadApi('2026-10-13T09:00:00Z');
  const memoryData = await (await post(memoryCtx, { PANEL_PASSWORD: 'pw' }, { visitorId: 'a', path: '/' })).json();
  assert.equal(memoryData.storage, 'memory');
  assert.equal(memoryData.total, 1);
  const memoryAgain = await (await getStats(memoryCtx, { PANEL_PASSWORD: 'pw' })).json();
  assert.equal(memoryAgain.total, 1, 'در حالت حافظه موقت اعداد همان نمونه دیده می‌شوند');
});

test('broken JSON inside storage never breaks the endpoint', async () => {
  const kv = mockKv({ [COUNTERS_KEY]: 'this-is-not-json', [PRESENCE_KEY]: '[]' });
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  const data = await (await post(ctx, env, { visitorId: 'a', path: '/' })).json();
  assert.equal(data.total, 1);
  assert.equal(data.today, 1);
  assert.equal(countersOf(kv).views['2026-10-13'], 1);
});

test('a configured but unavailable store returns an explicit error instead of resetting statistics', async () => {
  const env = {
    PANEL_PASSWORD: 'pw',
    STATS_KV: {
      async get() { throw new Error('KV down'); },
      async getWithMetadata() { throw new Error('KV down'); },
      async put() { throw new Error('KV down'); },
      async delete() {}
    }
  };
  const ctx = loadApi('2026-10-13T09:00:00Z');
  const res = await post(ctx, env, { visitorId: 'a', path: '/' });
  assert.equal(res.status, 503);
  const data = await res.json();
  assert.equal(data.ok, false);
  assert.equal(data.total, undefined);
  const read = await getStats(ctx, env);
  assert.equal(read.status, 503);
  assert.equal((await read.json()).ok, false);
});

test('the visitor IP is only ever stored as a short hash, and the daily cap protects the numbers', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z', { crypto: mockCrypto(), TextEncoder });
  const ip = '203.0.113.7';
  const hash = hashOfIp(ip);
  const withIp = (body) => ctx.h.onRequestPost({
    request: makeRequest('https://drhafezi-school.ir/api/visit', null, body,
      { 'CF-Connecting-IP': ip, 'X-Forwarded-For': ip + ', 10.0.0.1' }),
    env
  });

  const first = await (await withIp({ visitorId: 'v1', path: '/' })).json();
  assert.equal(first.total, 1);
  const raw = kv.map.get(COUNTERS_KEY);
  assert.deepEqual(Object.keys(JSON.parse(raw).ips), [hash], 'فقط هش ۱۶ کاراکتری IP ذخیره می‌شود');
  assert.equal(raw.includes(ip), false, 'IP خام هرگز در حافظه ذخیره نمی‌شود');
  assert.equal(hash.length, 16);

  // همان IP، بازدیدکننده دیگر: بازدید شمرده می‌شود ولی هش تکراری ساخته نمی‌شود
  ctx.setTime('2026-10-13T09:01:00Z');
  const second = await (await withIp({ visitorId: 'v2', path: '/' })).json();
  assert.equal(second.total, 2);
  assert.equal(Object.keys(JSON.parse(kv.map.get(COUNTERS_KEY)).ips).length, 1);

  // با پر شدن سقف روزانه همان IP، دیگر شمرده نمی‌شود (ضد تقلب) ولی پاسخ سالم است
  const seeded = JSON.parse(kv.map.get(COUNTERS_KEY));
  seeded.ips[hash] = { d: '2026-10-13', c: 500 };
  await kv.put(COUNTERS_KEY, JSON.stringify(seeded));
  ctx.setTime('2026-10-13T09:02:00Z');
  const capped = await (await withIp({ visitorId: 'v3', path: '/' })).json();
  assert.equal(capped.ok, true);
  assert.equal(capped.total, 2, 'بعد از رسیدن به سقف، بازدید جدید شمرده نمی‌شود');
  assert.equal(capped.today, 2);
});

test('a lagging KV read never makes the live numbers drop', async () => {
  // شبیه‌سازی تأخیر KV: خواندن همیشه مقدار قبلی را برمی‌گرداند، نوشتن سر جایش می‌رود
  const map = new Map();
  let reads = 0;
  const lagging = {
    map,
    async get(key) {
      reads += 1;
      if (reads === 1) return null;          // نخستین خواندن (آزمون تشخیص) خالی است
      const current = map.get(key);
      const previous = map.get(key + '::prev');
      map.set(key + '::prev', current);
      return previous === undefined ? null : previous;
    },
    async getWithMetadata(key) { return { value: await this.get(key), metadata: null }; },
    async put(key, value) { map.set(key, value); },
    async delete(key) {}
  };
  const ctx = loadApi('2026-10-13T09:00:00Z');
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: lagging };

  const first = await (await post(ctx, env, { visitorId: 'v1', path: '/' })).json();
  ctx.setTime('2026-10-13T09:05:00Z');
  const second = await (await post(ctx, env, { visitorId: 'v2', path: '/' })).json();
  const summary = await (await getStats(ctx, env)).json();

  assert.equal(first.total, 1);
  assert.equal(second.total, 2, 'با وجود خواندن عقب‌مانده، شمارش پایین نمی‌آید');
  assert.equal(summary.total, 2);
  assert.equal(summary.uniqueToday, 2);
  assert.equal(summary.online, 2, 'بازدیدکننده‌های همین نمونه آنلاین می‌مانند');
});

test('CORS preflight allows GET and POST', async () => {
  const ctx = loadApi('2026-10-13T09:00:00Z');
  const response = ctx.h.onRequestOptions();
  assert.match(response.headers.get('Access-Control-Allow-Methods'), /GET, POST/);
});


test('failed writes are not acknowledged or kept as successful local counters', async () => {
  const kv = mockKv();
  kv.put = async () => { throw new Error('quota exceeded'); };
  const ctx = loadApi('2026-10-13T09:00:00Z');
  const env = { STATS_KV: kv };
  const response = await post(ctx, env, { visitorId: 'a', path: '/' });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).ok, false);
  assert.equal((await (await getStats(ctx, env)).json()).total, 0);
});

test('a store read failure is not silently treated as an empty counter', async () => {
  const kv = mockKv();
  const ctx = loadApi('2026-10-13T09:00:00Z');
  const env = { STATS_KV: kv };
  await post(ctx, env, { visitorId: 'a', path: '/' });
  kv.get = async () => { throw new Error('storage down'); };
  const response = await getStats(ctx, env);
  assert.equal(response.status, 503);
  const data = await response.json();
  assert.equal(data.ok, false);
  assert.equal(data.total, undefined);
});

test('Tehran day keys do not depend on locale punctuation or field order', async () => {
  const intl = { DateTimeFormat: class {
    format() { return '10/13/2026'; }
    formatToParts() { return [{ type: 'month', value: '10' }, { type: 'day', value: '13' }, { type: 'year', value: '2026' }]; }
  } };
  const ctx = loadApi('2026-10-13T09:00:00Z', { Intl: intl });
  const kv = mockKv();
  const result = await (await post(ctx, { STATS_KV: kv }, { visitorId: 'a', path: '/' })).json();
  assert.equal(result.today, 1);
  assert.equal(result.week, 1);
  assert.equal(result.month, 1);
  assert.equal(countersOf(kv).views['2026-10-13'], 1);
});


test('a subsequent read preserves firstSeen and a later page view increments saved counters', async () => {
  const kv = mockKv();
  const ctx = loadApi('2026-10-13T09:00:00Z');
  const env = { STATS_KV: kv };
  const first = await (await post(ctx, env, { visitorId: 'a', path: '/' })).json();
  const read = await (await getStats(ctx, env)).json();
  assert.equal(read.firstSeen, first.firstSeen);
  ctx.setTime('2026-10-13T09:00:20Z');
  const second = await (await post(ctx, env, { visitorId: 'a', path: '/news/' })).json();
  assert.equal(second.total, 2);
  assert.equal(second.uniqueToday, 1);
  const cold = loadApi('2026-10-13T09:00:21Z');
  assert.equal((await (await getStats(cold, env)).json()).total, 2);
});
