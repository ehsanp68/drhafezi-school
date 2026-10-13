// آمار بازدید زنده سایت — دبستان دکتر حافظی
//
//   GET  /api/visit              → خلاصه آمار (برای فوتر سایت و کارت‌های پنل)
//   GET  /api/visit?details=1    → خلاصه + نمودار ۱۴ روز اخیر + پربازدیدترین صفحه‌ها (نیازمند رمز پنل)
//   POST /api/visit              → ثبت بازدید (خیلی سبک؛ نتیجه همان خلاصه آمار)
//   POST /api/visit  {ping:true} → فقط اعلام حضور («آنلاین») بدون شمردن بازدید جدید
//
// ذخیره‌سازی: اول KV (پیوند STATS_KV یا هر پیوند KV دیگری که وصل شود)، بعد کش کلاودفلر و
// در نهایت حافظه همین نمونه (فقط برای اجرای محلی و آزمایش).
// هیچ داده شخصی ذخیره نمی‌شود: شناسه بازدیدکننده فقط یک رشته تصادفی در مرورگر خودش است و
// IP فقط به‌صورت هش برای جلوگیری از تقلب شمرده می‌شود.

const DOC_KEY = 'drhafezi-site-visits:v1';
const CACHE_URL = 'https://site-visits.internal.drhafezi/v1';
const KEEP_DAYS = 90;              // نگه‌داشتن آمار روزانه
const UNIQUE_KEEP_DAYS = 7;        // نگه‌داشتن فهرست شناسه‌ها برای شمارش یکتا
const ONLINE_WINDOW_MS = 5 * 60 * 1000;   // «آنلاین» = حضور در ۵ دقیقه اخیر
const RECENT_KEEP_MS = 30 * 60 * 1000;    // پاک‌سازی سابقه حضور
const MIN_VIEW_GAP_MS = 15 * 1000;        // فاصله کمینه دو بازدید شمرده‌شده از یک نفر
const MAX_PATHS = 80;              // تعداد مسیرهای نگه‌داشته‌شده
const MAX_PATH_LEN = 200;
const MAX_VISITOR_LEN = 64;
const IP_DAILY_CAP = 500;          // سقف بازدید شمرده‌شده از یک IP در روز (ضد تقلب)
const IP_KEEP_DAYS = 3;
const DAILY_CHART_DAYS = 14;
const TOP_PAGES = 8;
const DAY_MS = 24 * 60 * 60 * 1000;

/* ────────────────────────────── ابزار پایه ────────────────────────────── */

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: Object.assign({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Access-Control-Allow-Origin': '*'
    }, extraHeaders)
  });
}

function checkPanelAuth(request, env) {
  const auth = request && request.headers ? request.headers.get('Authorization') : null;
  return Boolean(env && env.PANEL_PASSWORD && auth && auth === 'Bearer ' + env.PANEL_PASSWORD);
}

function emptyDoc() {
  return { v: 1, firstSeen: null, total: 0, views: {}, uniq: {}, visitors: {}, paths: {}, ips: {} };
}

function parseDoc(raw) {
  if (!raw) return emptyDoc();
  let parsed = null;
  try { parsed = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { parsed = null; }
  if (!parsed || typeof parsed !== 'object') return emptyDoc();
  const doc = emptyDoc();
  doc.firstSeen = typeof parsed.firstSeen === 'string' ? parsed.firstSeen : null;
  doc.total = Number.isFinite(Number(parsed.total)) ? Math.max(0, Math.floor(Number(parsed.total))) : 0;
  ['views', 'uniq', 'visitors', 'recent', 'paths', 'ips'].forEach(function (key) {
    if (parsed[key] && typeof parsed[key] === 'object') doc[key] = parsed[key];
  });
  return doc;
}

// روز جاری به وقت تهران؛ اگر Intl در دسترس نبود، با اختلاف ثابت +۳:۳۰ حساب می‌شود.
let tehranFormatter = null;
function tehranDayKey(date) {
  try {
    if (!tehranFormatter) {
      tehranFormatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit'
      });
    }
    return tehranFormatter.format(date);
  } catch (e) {
    return new Date(date.getTime() + (3 * 60 + 30) * 60 * 1000).toISOString().slice(0, 10);
  }
}

function dayKeysBackwards(todayKey, count) {
  const start = Date.parse(todayKey + 'T00:00:00Z');
  const keys = [];
  for (let i = 0; i < count; i++) keys.push(new Date(start - i * DAY_MS).toISOString().slice(0, 10));
  return keys;
}

function sanitizeVisitor(value) {
  const text = String(value == null ? '' : value).replace(/[^A-Za-z0-9_-]/g, '').slice(0, MAX_VISITOR_LEN);
  return text || ('anon-' + Math.random().toString(36).slice(2, 12));
}

function sanitizePath(value) {
  let path = String(value == null ? '' : value).trim();
  if (!path) path = '/';
  path = path.split('#')[0].split('?')[0];
  if (path.charAt(0) !== '/') path = '/' + path;
  return path.slice(0, MAX_PATH_LEN);
}

// هر بازدیدکننده یک رکورد { s: آخرین فعالیت، v: آخرین بازدید شمرده‌شده } دارد.
function lastSeenOf(entry) {
  if (entry == null) return 0;
  if (typeof entry === 'object') return Number(entry.s) || 0;
  return Number(entry) || 0; // سازگاری با قالب قدیمی که فقط زمان حضور را نگه می‌داشت
}

function todayCount(map, key) {
  const value = map && map[key];
  if (value == null) return 0;
  const num = typeof value === 'object' ? Number(value.c) : Number(value);
  return Number.isFinite(num) ? num : 0;
}

/* ───────────────────────── ذخیره‌سازی (KV یا حافظه موقت) ───────────────────────── */

function isKvLike(binding) {
  return Boolean(binding) &&
    typeof binding.get === 'function' &&
    typeof binding.put === 'function' &&
    typeof binding.delete === 'function';
}

// در کلاودفلر پیوند KV با نام STATS_KV توصیه می‌شود؛ اگر نام دیگری هم داده شود پیدا می‌شود.
function resolveStore(env) {
  const source = env || {};
  if (isKvLike(source.STATS_KV)) return { kind: 'kv', kv: source.STATS_KV };
  if (isKvLike(source.VISITS_KV)) return { kind: 'kv', kv: source.VISITS_KV };
  if (isKvLike(source.KV)) return { kind: 'kv', kv: source.KV };
  for (const key of Object.keys(source)) {
    if (isKvLike(source[key])) return { kind: 'kv', kv: source[key] };
  }
  try {
    if (typeof caches !== 'undefined' && caches.default &&
        typeof caches.default.match === 'function' && typeof caches.default.put === 'function') {
      return { kind: 'cache' };
    }
  } catch (e) {}
  // آخرین حالت (مثلاً اجرای محلی): حافظه خود این نمونه؛ اعداد زنده‌اند ولی ماندگار نیستند.
  return { kind: 'memory' };
}

const memoryDoc = { value: null };

async function readDoc(store) {
  try {
    if (store.kind === 'kv') return parseDoc(await store.kv.get(DOC_KEY));
    if (store.kind === 'cache') {
      const hit = await caches.default.match(new Request(CACHE_URL));
      if (!hit) return emptyDoc();
      return parseDoc(await hit.text());
    }
  } catch (e) {
    return memoryDoc.value ? parseDoc(memoryDoc.value) : emptyDoc();
  }
  return memoryDoc.value ? parseDoc(memoryDoc.value) : emptyDoc();
}

async function writeDoc(store, doc) {
  const text = JSON.stringify(doc);
  if (store.kind === 'memory') { memoryDoc.value = text; return; }
  if (store.kind === 'kv') { await store.kv.put(DOC_KEY, text); return; }
  await caches.default.put(new Request(CACHE_URL), new Response(text, {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=31536000' }
  }));
}

/* ─────────────────────────────── محاسبه آمار ─────────────────────────────── */

function summarize(doc, nowMs, todayKey) {
  let week = 0;
  let month = 0;
  let uniqueWeek = 0;
  let uniqueMonth = 0;
  const keys = dayKeysBackwards(todayKey, 30);
  keys.forEach(function (key, index) {
    const views = todayCount(doc.views, key);
    const unique = todayCount(doc.uniq, key);
    month += views;
    uniqueMonth += unique;
    if (index < 7) { week += views; uniqueWeek += unique; }
  });

  let online = 0;
  const visitors = doc.visitors || {};
  Object.keys(visitors).forEach(function (id) {
    if (lastSeenOf(visitors[id]) >= nowMs - ONLINE_WINDOW_MS) online += 1;
  });

  return {
    ok: true,
    online: online,
    today: todayCount(doc.views, todayKey),
    week: week,
    month: month,
    total: doc.total || 0,
    uniqueToday: todayCount(doc.uniq, todayKey),
    uniqueWeek: uniqueWeek,
    uniqueMonth: uniqueMonth,
    firstSeen: doc.firstSeen,
    updatedAt: new Date(nowMs).toISOString(),
    timezone: 'Asia/Tehran'
  };
}

function detailsOf(doc, todayKey) {
  const daily = dayKeysBackwards(todayKey, DAILY_CHART_DAYS).reverse().map(function (key) {
    return { date: key, views: todayCount(doc.views, key), visitors: todayCount(doc.uniq, key) };
  });
  const pages = Object.keys(doc.paths || {}).map(function (path) {
    const entry = doc.paths[path] || {};
    return { path: path, views: Number(entry.c) || 0 };
  }).sort(function (a, b) { return b.views - a.views; }).slice(0, TOP_PAGES);

  const busiest = daily.reduce(function (best, item) { return item.views > best.views ? item : best; }, { date: todayKey, views: 0, visitors: 0 });
  return { daily: daily, pages: pages, busiestDay: busiest };
}

/* ─────────────────────────────── ثبت بازدید ─────────────────────────────── */

function hashIp(request, env) {
  try {
    const headers = request && request.headers;
    if (!headers || typeof headers.get !== 'function') return null;
    const ip = headers.get('CF-Connecting-IP') || (headers.get('X-Forwarded-For') || '').split(',')[0].trim();
    if (!ip) return null;
    if (typeof crypto === 'undefined' || !crypto.subtle || typeof TextEncoder === 'undefined') return null;
    const salt = (env && env.VISIT_SALT) ? String(env.VISIT_SALT) : 'drhafezi-visit-salt';
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + ip)).then(function (buffer) {
      return Array.from(new Uint8Array(buffer)).slice(0, 8).map(function (b) {
        return b.toString(16).padStart(2, '0');
      }).join('');
    });
  } catch (e) {
    return null;
  }
}

function trimDoc(doc, todayKey, nowMs) {
  const keep = dayKeysBackwards(todayKey, KEEP_DAYS);
  const keepSet = {};
  keep.forEach(function (key) { keepSet[key] = true; });

  Object.keys(doc.views || {}).forEach(function (key) {
    if (!keepSet[key]) delete doc.views[key];
  });

  const uniqueKeep = {};
  dayKeysBackwards(todayKey, UNIQUE_KEEP_DAYS).forEach(function (key) { uniqueKeep[key] = true; });
  Object.keys(doc.uniq || {}).forEach(function (key) {
    if (!uniqueKeep[key]) { delete doc.uniq[key]; return; }
    const entry = doc.uniq[key];
    if (entry && typeof entry === 'object' && entry.ids && !Number.isFinite(Number(entry.c))) {
      entry.c = Object.keys(entry.ids).length;
    }
  });

  Object.keys(doc.visitors || {}).forEach(function (id) {
    if (!(lastSeenOf(doc.visitors[id]) >= nowMs - RECENT_KEEP_MS)) delete doc.visitors[id];
  });
  Object.keys(doc.recent || {}).forEach(function (id) { delete doc.recent[id]; }); // قالب قدیمی

  const paths = Object.keys(doc.paths || {});
  if (paths.length > MAX_PATHS) {
    paths.sort(function (a, b) { return (Number(doc.paths[b].c) || 0) - (Number(doc.paths[a].c) || 0); });
    paths.slice(MAX_PATHS).forEach(function (path) { delete doc.paths[path]; });
  }

  const ipKeep = {};
  dayKeysBackwards(todayKey, IP_KEEP_DAYS).forEach(function (key) { ipKeep[key] = true; });
  Object.keys(doc.ips || {}).forEach(function (hash) {
    const entry = doc.ips[hash];
    if (!entry || !ipKeep[entry.d]) delete doc.ips[hash];
  });
  return doc;
}

// خروجی: { counted, reason } — چه چیزی شمرده شد (برای تست‌ها و شفافیت)
function applyVisit(doc, options) {
  const nowMs = options.nowMs;
  const todayKey = options.todayKey;
  const visitorId = options.visitorId;
  const path = options.path;

  if (!doc.firstSeen) doc.firstSeen = new Date(nowMs).toISOString();
  doc.visitors = doc.visitors || {};
  const entry = doc.visitors[visitorId] && typeof doc.visitors[visitorId] === 'object'
    ? doc.visitors[visitorId]
    : { s: 0, v: 0 };
  const previousView = Number(entry.v) || 0;
  entry.s = nowMs;
  doc.visitors[visitorId] = entry;

  // تپش (ping) فقط حضور را تازه می‌کند و بازدید شمرده نمی‌شود
  if (options.ping) return { counted: false, reason: 'ping' };

  // یک نفر در بازه کوتاه چند بار شمرده نمی‌شود (رفرش پشت‌سرهم، ضد تقلب)
  if (previousView && nowMs - previousView < MIN_VIEW_GAP_MS) return { counted: false, reason: 'too-soon' };

  if (options.ipHash) {
    const ipEntry = doc.ips[options.ipHash];
    if (ipEntry && ipEntry.d === todayKey && Number(ipEntry.c) >= IP_DAILY_CAP) {
      return { counted: false, reason: 'ip-cap' };
    }
    doc.ips[options.ipHash] = { d: todayKey, c: ipEntry && ipEntry.d === todayKey ? Number(ipEntry.c) + 1 : 1 };
  }

  entry.v = nowMs;

  doc.views[todayKey] = todayCount(doc.views, todayKey) + 1;
  doc.total = (Number(doc.total) || 0) + 1;

  const uniqueEntry = doc.uniq[todayKey] && typeof doc.uniq[todayKey] === 'object' ? doc.uniq[todayKey] : { c: 0, ids: {} };
  uniqueEntry.ids = uniqueEntry.ids || {};
  if (!uniqueEntry.ids[visitorId]) {
    uniqueEntry.ids[visitorId] = 1;
    uniqueEntry.c = Object.keys(uniqueEntry.ids).length;
  }
  doc.uniq[todayKey] = uniqueEntry;

  const pageEntry = doc.paths[path] || { c: 0 };
  pageEntry.c = (Number(pageEntry.c) || 0) + 1;
  pageEntry.last = nowMs;
  doc.paths[path] = pageEntry;

  return { counted: true, reason: 'view' };
}

async function trackRequest(context, body, ping) {
  const request = context.request;
  const env = context.env || {};
  const store = resolveStore(env);
  const nowMs = Date.now();
  const todayKey = tehranDayKey(new Date(nowMs));
  const doc = await readDoc(store);

  const headers = request && request.headers ? request.headers : null;
  const dnt = headers && typeof headers.get === 'function'
    ? String(headers.get('DNT') || headers.get('Sec-GPC') || '')
    : '';
  const prefetch = headers && typeof headers.get === 'function'
    ? String(headers.get('Sec-Purpose') || headers.get('Purpose') || '')
    : '';
  const skipCounting = dnt === '1' || prefetch.indexOf('prefetch') !== -1;

  let counted = false;
  if (!skipCounting) {
    const ipHash = await hashIp(request, env);
    const result = applyVisit(doc, {
      nowMs: nowMs,
      todayKey: todayKey,
      visitorId: sanitizeVisitor(body && body.visitorId),
      path: sanitizePath(body && body.path),
      ping: ping,
      ipHash: ipHash
    });
    counted = result.counted;
    trimDoc(doc, todayKey, nowMs);
    try { await writeDoc(store, doc); } catch (e) {}
  }

  return {
    summary: summarize(doc, nowMs, todayKey),
    counted: counted,
    storage: store.kind,
    skipped: skipCounting
  };
}

/* ──────────────────────────────── هندلرها ──────────────────────────────── */

export async function onRequestGet(context) {
  const { request, env = {} } = context;
  const url = new URL(request.url);
  const wantsDetails = ['1', 'true', 'yes'].indexOf(String(url.searchParams.get('details') || '').toLowerCase()) !== -1;

  if (wantsDetails && !checkPanelAuth(request, env)) {
    return jsonResponse({ ok: false, error: 'عدم دسترسی' }, 401);
  }

  const store = resolveStore(env);
  const nowMs = Date.now();
  const todayKey = tehranDayKey(new Date(nowMs));
  try {
    const doc = await readDoc(store);
    const summary = summarize(doc, nowMs, todayKey);
    summary.storage = store.kind;
    if (wantsDetails) {
      const details = detailsOf(doc, todayKey);
      summary.daily = details.daily;
      summary.pages = details.pages;
      summary.busiestDay = details.busiestDay;
    }
    return jsonResponse(summary);
  } catch (error) {
    return jsonResponse(Object.assign(summarize(emptyDoc(), nowMs, todayKey), {
      storage: store.kind,
      warning: error && error.message ? error.message : 'خطا در خواندن آمار'
    }));
  }
}

export async function onRequestPost(context) {
  const { request, env = {} } = context;
  let body = {};
  try {
    const text = await request.text();
    body = text ? JSON.parse(text) : {};
  } catch (e) {
    body = {};
  }
  if (!body || typeof body !== 'object') body = {};

  try {
    const result = await trackRequest(context, body, body.ping === true);
    const summary = result.summary;
    summary.storage = result.storage;
    if (result.counted) summary.counted = true;
    return jsonResponse(summary);
  } catch (error) {
    // ثبت آمار هرگز نباید صفحه سایت را به‌هم بزند
    const nowMs = Date.now();
    return jsonResponse(Object.assign(summarize(emptyDoc(), nowMs, tehranDayKey(new Date(nowMs))), {
      storage: resolveStore(env).kind,
      warning: error && error.message ? error.message : 'خطا در ثبت بازدید'
    }));
  }
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Origin': '*'
    }
  });
}
