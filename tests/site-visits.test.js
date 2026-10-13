const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const nodeCrypto = require('node:crypto');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

const DOC_KEY = 'drhafezi-site-visits:v1';

// KV قلابی درست مثل KVNamespace کلاودفلر (get/put/delete)
function mockKv(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    map,
    puts: 0,
    async get(key) { return map.has(key) ? map.get(key) : null; },
    async put(key, value) { this.puts += 1; map.set(key, typeof value === 'string' ? value : String(value)); },
    async delete(key) { map.delete(key); }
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

  const saved = JSON.parse(kv.map.get(DOC_KEY));
  assert.equal(saved.total, 2);
  assert.equal(saved.views['2026-10-13'], 2);
  assert.deepEqual(Object.keys(saved.paths).sort(), ['/about/', '/news/']);
  assert.equal(saved.firstSeen, '2026-10-13T09:00:00.000Z');
  assert.ok(kv.puts >= 2);
});

test('ping keeps a visitor online without counting another view', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  await post(ctx, env, { visitorId: 'visitor-a', path: '/' });
  ctx.setTime('2026-10-13T09:20:00Z'); // حضور قبلی از پنجره «آنلاین» خارج شده است

  const ping = await (await post(ctx, env, { visitorId: 'visitor-a', path: '/', ping: true })).json();
  assert.equal(ping.total, 1, 'تپش نباید بازدید جدید بسازد');
  assert.equal(ping.today, 1);
  assert.equal(ping.online, 1, 'تپش باید بازدیدکننده را آنلاین نگه دارد');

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

  const withoutDetails = await (await getStats(ctx, env, null)).json();
  assert.equal(withoutDetails.daily, undefined, 'سری روزانه فقط برای پنل می‌آید');
  assert.equal(withoutDetails.pages, undefined);
});

test('day keys follow Tehran midnight, not UTC', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T20:29:00Z'); // ۲۳:۵۹ به وقت تهران
  await post(ctx, env, { visitorId: 'late', path: '/' });
  let saved = JSON.parse(kv.map.get(DOC_KEY));
  assert.equal(saved.views['2026-10-13'], 1);

  ctx.setTime('2026-10-13T20:31:00Z'); // ۰۰:۰۱ روز بعد به وقت تهران
  await post(ctx, env, { visitorId: 'early', path: '/' });
  saved = JSON.parse(kv.map.get(DOC_KEY));
  assert.equal(saved.views['2026-10-14'], 1);
  assert.equal(saved.views['2026-10-13'], 1);
});

test('old history is trimmed so the stored document stays small', async () => {
  const oldVisitor = { s: Date.parse('2020-01-02T00:00:00Z'), v: 0 };
  const seeded = {
    v: 1,
    firstSeen: '2020-01-02T00:00:00.000Z',
    total: 4000,
    views: { '2020-01-02': 12, '2026-10-10': 4, '2026-10-13': 2 },
    uniq: { '2020-01-02': { c: 9, ids: { old: 1 } }, '2026-10-13': { c: 1, ids: { seen: 1 } } },
    visitors: { stale: oldVisitor, fresh: { s: Date.parse('2026-10-13T08:59:00Z'), v: 0 } },
    paths: { '/': { c: 3 } },
    ips: { deadbeef: { d: '2020-01-02', c: 10 }, cafebabe: { d: '2026-10-13', c: 1 } }
  };
  const kv = mockKv({ [DOC_KEY]: JSON.stringify(seeded) });
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  const data = await (await post(ctx, env, { visitorId: 'newbie', path: '/' })).json();
  assert.equal(data.total, 4001);
  assert.equal(data.week, 4 + 2 + 1);
  assert.equal(data.month, 4 + 2 + 1);
  assert.equal(data.uniqueWeek, 1 + 1);

  const saved = JSON.parse(kv.map.get(DOC_KEY));
  assert.deepEqual(Object.keys(saved.views).sort(), ['2026-10-10', '2026-10-13']);
  assert.deepEqual(Object.keys(saved.uniq), ['2026-10-13']);
  assert.deepEqual(Object.keys(saved.visitors).sort(), ['fresh', 'newbie']);
  assert.deepEqual(Object.keys(saved.ips), ['cafebabe']);
});

test('paths are normalised and long paths are cut', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  await post(ctx, env, { visitorId: 'a', path: 'news/' });
  await post(ctx, env, { visitorId: 'b', path: '?utm=x' });
  await post(ctx, env, { visitorId: 'c', path: '/' + 'x'.repeat(500) });

  const saved = JSON.parse(kv.map.get(DOC_KEY));
  const paths = Object.keys(saved.paths);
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
  assert.equal(kv.map.size, 1);

  ctx.setTime('2026-10-13T09:05:00Z');
  const dntData = await (await ctx.h.onRequestPost({
    request: makeRequest('https://drhafezi-school.ir/api/visit', null, { visitorId: 'b', path: '/' }, { DNT: '1' }),
    env
  })).json();
  assert.equal(dntData.total, 1, 'با DNT بازدید شمرده نمی‌شود');
  assert.equal(JSON.parse(kv.map.get(DOC_KEY)).total, 1, 'با DNT چیزی در حافظه تغییر نمی‌کند');

  const prefetch = await (await ctx.h.onRequestPost({
    request: makeRequest('https://drhafezi-school.ir/api/visit', null, { visitorId: 'c', path: '/' }, { 'Sec-Purpose': 'prefetch' }),
    env
  })).json();
  assert.equal(prefetch.total, 1, 'پیش‌بارگذاری مرورگر شمرده نمی‌شود');
  assert.equal(JSON.parse(kv.map.get(DOC_KEY)).total, 1);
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

test('broken JSON inside KV never breaks the endpoint', async () => {
  const kv = mockKv({ [DOC_KEY]: 'this-is-not-json' });
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z');

  const data = await (await post(ctx, env, { visitorId: 'a', path: '/' })).json();
  assert.equal(data.total, 1);
  assert.equal(data.today, 1);
  assert.ok(JSON.parse(kv.map.get(DOC_KEY)).views['2026-10-13'] === 1);
});

test('storage failure does not break the page response', async () => {
  const env = {
    PANEL_PASSWORD: 'pw',
    STATS_KV: {
      async get() { throw new Error('KV down'); },
      async put() { throw new Error('KV down'); },
      async delete() {}
    }
  };
  const ctx = loadApi('2026-10-13T09:00:00Z');
  const res = await post(ctx, env, { visitorId: 'a', path: '/' });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(typeof data.total, 'number');
});

test('CORS preflight allows GET and POST', async () => {
  const ctx = loadApi('2026-10-13T09:00:00Z');
  const response = ctx.h.onRequestOptions();
  assert.match(response.headers.get('Access-Control-Allow-Methods'), /GET, POST/);
});

test('the visitor IP is only ever stored as a short hash, and the daily cap protects the numbers', async () => {
  const kv = mockKv();
  const env = { PANEL_PASSWORD: 'pw', STATS_KV: kv };
  const ctx = loadApi('2026-10-13T09:00:00Z', { crypto: mockCrypto(), TextEncoder });
  const ip = '203.0.113.7';
  const hash = hashOfIp(ip);
  const withIp = (body, visitorId) => ctx.h.onRequestPost({
    request: makeRequest('https://drhafezi-school.ir/api/visit', null, body, { 'CF-Connecting-IP': ip, 'X-Forwarded-For': ip + ', 10.0.0.1' }),
    env
  });

  const first = await (await withIp({ visitorId: 'v1', path: '/' })).json();
  assert.equal(first.total, 1);
  const raw = kv.map.get(DOC_KEY);
  assert.deepEqual(Object.keys(JSON.parse(raw).ips), [hash], 'فقط هش ۱۶ کاراکتری IP ذخیره می‌شود');
  assert.equal(raw.includes(ip), false, 'IP خام هرگز در حافظه ذخیره نمی‌شود');
  assert.equal(hash.length, 16);

  // همان IP، بازدیدکننده دیگر: بازدید شمرده می‌شود ولی هش تکراری ساخته نمی‌شود
  ctx.setTime('2026-10-13T09:01:00Z');
  const second = await (await withIp({ visitorId: 'v2', path: '/' })).json();
  assert.equal(second.total, 2);
  assert.equal(Object.keys(JSON.parse(kv.map.get(DOC_KEY)).ips).length, 1);

  // با پر شدن سقف روزانه همان IP، دیگر شمرده نمی‌شود (ضد تقلب) ولی پاسخ سالم است
  const seeded = JSON.parse(kv.map.get(DOC_KEY));
  seeded.ips[hash] = { d: '2026-10-13', c: 500 };
  await kv.put(DOC_KEY, JSON.stringify(seeded));
  ctx.setTime('2026-10-13T09:02:00Z');
  const capped = await (await withIp({ visitorId: 'v3', path: '/' })).json();
  assert.equal(capped.ok, true);
  assert.equal(capped.total, 2, 'بعد از رسیدن به سقف، بازدید جدید شمرده نمی‌شود');
  assert.equal(capped.today, 2);
});
