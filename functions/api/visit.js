// آمار بازدید زنده سایت — دبستان دکتر حافظی
//
//   GET  /api/visit              → خلاصه آمار (برای فوتر سایت و کارت‌های پنل)
//   GET  /api/visit?details=1    → خلاصه + نمودار ۱۴ روز اخیر + پربازدیدترین صفحه‌ها (نیازمند رمز پنل)
//   POST /api/visit              → ثبت بازدید (خیلی سبک؛ نتیجه همان خلاصه آمار)
//   POST /api/visit  {ping:true} → فقط اعلام حضور («آنلاین») بدون شمردن بازدید جدید
//
// ذخیره‌سازی (به ترتیب اولویت؛ هر کدام نبود، بعدی):
//   ۱) فضای KV کلاودفلر (پیوند STATS_KV یا VISITS_KV یا KV)
//   ۲) سطل R2 کلاودفلر (پیوند STATS_BUCKET یا VISITS_BUCKET یا R2 یا BUCKET)
//   ۳) کش کلاودفلر (موقت و منطقه‌ای)
//   ۴) حافظه همین نمونه (فقط اجرای محلی؛ ماندگار نیست)
// شمارنده‌ها و «حضور آنلاین» در دو کلید جدا نگه‌داری می‌شوند تا نوشتن‌های پرتکرار حضور،
// عددهای بازدید را خراب نکنند.
//
// هیچ داده شخصی ذخیره نمی‌شود: شناسه بازدیدکننده فقط یک رشته تصادفی در مرورگر خودش است و
// IP فقط به‌صورت هش برای جلوگیری از تقلب شمرده می‌شود.

const COUNTERS_KEY = 'drhafezi-site-visits:v1:counters';
const PRESENCE_KEY = 'drhafezi-site-visits:v1:presence';
const LEGACY_KEY = 'drhafezi-site-visits:v1';        // قالب قدیمی (یک سند یکجا) برای انتقال داده
const CACHE_BASE = 'https://site-visits.internal.drhafezi/v1';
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

function emptyCounters() {
  return { firstSeen: null, total: 0, views: {}, uniq: {}, paths: {}, ips: {} };
}

function emptyPresence() {
  return { visitors: {} };
}

function parseCounters(raw) {
  const doc = emptyCounters();
  if (!raw || typeof raw !== 'object') return doc;
  doc.firstSeen = typeof raw.firstSeen === 'string' ? raw.firstSeen : null;
  doc.total = Number.isFinite(Number(raw.total)) ? Math.max(0, Math.floor(Number(raw.total))) : 0;
  ['views', 'uniq', 'paths', 'ips'].forEach(function (key) {
    if (raw[key] && typeof raw[key] === 'object') doc[key] = raw[key];
  });
  // سازگاری با قالب قدیمی که «حضور» را هم داخل همین سند نگه می‌داشت
  if (raw.visitors && typeof raw.visitors === 'object') {
    doc.legacyVisitors = raw.visitors;
  }
  return doc;
}

function parsePresence(raw) {
  const doc = emptyPresence();
  if (raw && typeof raw === 'object' && raw.visitors && typeof raw.visitors === 'object') {
    doc.visitors = raw.visitors;
  }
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
    const parts = tehranFormatter.formatToParts(date);
    const part = type => parts.find(item => item.type === type).value;
    return part('year') + '-' + part('month') + '-' + part('day');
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

/* ───────────────────────────── ذخیره‌سازی ───────────────────────────── */

// نکته مهم: برخی پیوندهای کلاودفلر (مثل ASSETS برای فایل‌های استاتیک) هر متدی را «موجود» نشان
// می‌دهند ولی هنگام صدا زدن خطا می‌دهند؛ پس نمی‌توان به typeof اعتماد کرد. به‌جایش یک خواندن
// آزمایشی انجام می‌شود: انبار واقعی برای کلید ناموجود null برمی‌گرداند.
const PROBE_KEY = 'drhafezi-site-visits:probe-does-not-exist';
const NAMED_KV = ['STATS_KV', 'VISITS_KV', 'KV'];
const NAMED_R2 = ['STATS_BUCKET', 'VISITS_BUCKET', 'R2', 'BUCKET'];

async function probeStore(binding) {
  try {
    const missing = await binding.get(PROBE_KEY);
    if (missing !== null && missing !== undefined) return null;
  } catch (error) {
    return null; // پیوند انبار نیست (مثلاً ASSETS): کلید ناموجود را نمی‌تواند بخواند
  }
  try {
    // KV کلاودفلر getWithMetadata دارد؛ سطل R2 ندارد
    const withMeta = await binding.getWithMetadata(PROBE_KEY);
    if (withMeta && typeof withMeta === 'object' && 'value' in withMeta) return 'kv';
  } catch (error) {}
  try {
    if (typeof binding.createMultipartUpload === 'function' || typeof binding.resumeMultipartUpload === 'function') {
      return 'r2';
    }
    if (typeof binding.put === 'function' && typeof binding.delete === 'function') return 'store';
  } catch (error) {}
  return null;
}

async function detectStore(env) {
  const source = env || {};
  const order = [];
  const push = (name, binding, weight) => {
    if (binding && typeof binding === 'object') order.push({ name: name, binding: binding, weight: weight });
  };

  NAMED_KV.forEach((name, index) => push(name, source[name], index));
  NAMED_R2.forEach((name, index) => push(name, source[name], 20 + index));
  Object.keys(source).sort().forEach(name => {
    if (NAMED_KV.indexOf(name) !== -1 || NAMED_R2.indexOf(name) !== -1) return;
    push(name, source[name], 40); // ASSETS و بقیه هم آزمایش می‌شوند و اگر انبار نباشند رد می‌شوند
  });

  order.sort((a, b) => a.weight - b.weight);
  for (const candidate of order) {
    const kind = await probeStore(candidate.binding);
    if (kind) return { kind: kind, name: candidate.name, handle: candidate.binding };
  }

  // اگر یک پیوند مشخص تنظیم شده اما خراب است، به حافظه موقت سقوط نکنیم.
  if (order.some(candidate => NAMED_KV.includes(candidate.name) || NAMED_R2.includes(candidate.name))) {
    throw new Error('فضای ذخیره‌سازی تنظیم‌شده در دسترس نیست');
  }

  try {
    if (typeof caches !== 'undefined' && caches.default &&
        typeof caches.default.match === 'function' && typeof caches.default.put === 'function') {
      return { kind: 'cache', name: 'caches.default' };
    }
  } catch (error) {}
  return { kind: 'memory', name: 'memory' };
}

// نتیجه تشخیص برای هر نمونه یک‌بار حساب می‌شود تا خواندن آزمایشی در هر درخواست تکرار نشود
// (فقط انبارهای واقعی کش می‌شوند تا اگر پیوندی بعداً اضافه شد، زودتر پیدا شود).
let storeCache = { signature: null, store: null };

async function resolveStore(env) {
  const source = env || {};
  const signature = Object.keys(source).sort().join(',');
  if (storeCache.store && storeCache.signature === signature &&
      source[storeCache.store.name] === storeCache.store.handle) return storeCache.store;
  recentWrites.clear();
  const store = await detectStore(source);
  if (store.kind === 'kv' || store.kind === 'r2' || store.kind === 'store') {
    storeCache = { signature: signature, store: store };
  }
  return store;
}

const memoryStore = new Map();

// فضای KV کلاودفلر «سرانجام همگام» است؛ ممکن است خواندن بلافاصله بعد از نوشتن، مقدار قدیمی را
// برگرداند. برای اینکه عددها روی سایت «زنده» به‌نظر برسند، آخرین چیزی که همین نمونه نوشته را نگه
// می‌داریم و اگر انبار عقب‌تر بود، همان را ترجیح می‌دهیم (ادغام رو به جلو، هرگز شمارنده‌ای کم نمی‌شود).
const recentWrites = new Map();
const RECENT_WRITE_TTL = 10 * 60 * 1000;

function rememberWrite(key, text) {
  if (recentWrites.size > 4) recentWrites.clear();
  recentWrites.set(key, { text: text, at: Date.now() });
}

function recentWrite(key) {
  const entry = recentWrites.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > RECENT_WRITE_TTL) { recentWrites.delete(key); return null; }
  return entry.text;
}

// شمارنده‌ها و حضور را «به سمت جلو» ادغام می‌کند: بزرگ‌ترین عدد و تازه‌ترین بازدیدکننده برنده است.
function mergeForward(stored, recent) {
  if (!stored || typeof stored !== 'object') return recent;
  if (!recent || typeof recent !== 'object') return stored;
  const out = {};
  Object.keys(stored).concat(Object.keys(recent)).forEach(name => {
    const a = stored[name];
    const b = recent[name];
    if (typeof a === 'string' || typeof b === 'string') {
      // تاریخ شروع باید رشته باقی بماند، نه یک شیء خالی.
      out[name] = typeof a === 'string' && typeof b === 'string'
        ? (a < b ? a : b) : (typeof a === 'string' ? a : b);
    } else if (typeof a === 'number' || typeof b === 'number') {
      out[name] = Math.max(typeof a === 'number' ? a : 0, typeof b === 'number' ? b : 0);
    } else {
      const am = a && typeof a === 'object' ? a : {};
      const bm = b && typeof b === 'object' ? b : {};
      const merged = Object.assign({}, am);
      Object.keys(bm).forEach(id => {
        const seen = merged[id];
        const incoming = bm[id];
        if (!seen) { merged[id] = incoming; return; }
        const seenCount = seen && typeof seen.c === 'number' ? seen.c : null;
        const incomingCount = incoming && typeof incoming.c === 'number' ? incoming.c : null;
        if (seenCount !== null && incomingCount !== null) {
          merged[id] = incomingCount > seenCount ? incoming : seen;   // شمارش روزانه: بزرگ‌تر برنده
          return;
        }
        const seenLast = seen && (seen.s || seen.last || seen.lastSeen || seen.ts || 0);
        const incomingLast = incoming && (incoming.s || incoming.last || incoming.lastSeen || incoming.ts || 0);
        merged[id] = incomingLast > seenLast ? incoming : seen;      // حضور: تازه‌تر برنده، در تساوی انبار معتبر است
      });
      out[name] = merged;
    }
  });
  return out;
}

// مقدار خوانده‌شده از R2 یک بدنه است (نه رشته)؛ اینجا همه حالت‌ها به رشته تبدیل می‌شوند.
async function toText(value) {
  if (value == null) return null;
  if (typeof value === 'string') return value;
  if (typeof value.text === 'function') return await value.text();          // R2ObjectBody
  if (typeof ArrayBuffer !== 'undefined' && value instanceof ArrayBuffer) {
    return new TextDecoder().decode(value);
  }
  if (typeof value.json === 'function') return JSON.stringify(await value.json());
  return null;
}

async function storeGet(store, key) {
  const local = recentWrite(key);
  try {
    if (store.kind === 'memory') return memoryStore.get(key) || local || null;
    if (store.kind === 'cache') {
      const hit = await caches.default.match(new Request(CACHE_BASE + '/' + key));
      return hit ? await hit.text() : local || null;
    }
    const stored = await toText(await store.handle.get(key));
    if (!local) return stored;
    const flagged = store.kind === 'kv' || store.kind === 'store';
    if (!flagged) return stored;                       // R2 خواندنش بی‌درنگ به‌روز است
    if (!stored) return local;
    const merged = mergeForward(parseJson(stored), parseJson(local));
    return merged ? JSON.stringify(merged) : stored;
  } catch (e) {
    throw new Error('خواندن از فضای ذخیره‌سازی آمار ناموفق بود');
  }
}

async function storePut(store, key, text) {
  if (store.kind === 'memory') { memoryStore.set(key, text); return; }
  if (store.kind === 'cache') {
    await caches.default.put(new Request(CACHE_BASE + '/' + key), new Response(text, {
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=31536000' }
    }));
    return;
  }
  await store.handle.put(key, text);
  rememberWrite(key, text);
}

async function storeDelete(store, key) {
  try {
    if (store.kind === 'memory') { memoryStore.delete(key); return; }
    if (store.kind === 'cache') { await caches.default.delete(new Request(CACHE_BASE + '/' + key)); return; }
    await store.handle.delete(key);
  } catch (e) {}
}

function parseJson(text) {
  if (!text || typeof text !== 'string') return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (e) {
    return null;
  }
}

// خواندن وضعیت کامل: شمارنده‌ها + حضور. اگر داده‌ای با قالب قدیمی مانده باشد، منتقل می‌شود.
async function readState(store) {
  const [countersText, presenceText] = await Promise.all([
    storeGet(store, COUNTERS_KEY),
    storeGet(store, PRESENCE_KEY)
  ]);
  let countersText2 = countersText;
  let migratedVisitors = null;
  if (!countersText2) {
    const legacyText = await storeGet(store, LEGACY_KEY);
    const legacy = parseJson(legacyText);
    if (legacy) {
      countersText2 = legacyText;
      migratedVisitors = legacy.visitors && typeof legacy.visitors === 'object' ? legacy.visitors : null;
    }
  }
  const counters = parseCounters(parseJson(countersText2));
  const presence = parsePresence(parseJson(presenceText));
  if (!presenceText && migratedVisitors) presence.visitors = migratedVisitors;
  if (!presenceText && counters.legacyVisitors) presence.visitors = counters.legacyVisitors;
  delete counters.legacyVisitors;
  return { counters: counters, presence: presence, migrated: Boolean(countersText2 && !countersText) };
}

async function persist(store, key, value) {
  await storePut(store, key, JSON.stringify(value));
}

/* ─────────────────────────────── محاسبه آمار ─────────────────────────────── */

function summarize(state, nowMs, todayKey) {
  const counters = state.counters || emptyCounters();
  const presence = state.presence || emptyPresence();
  let week = 0;
  let month = 0;
  let uniqueWeek = 0;
  let uniqueMonth = 0;
  dayKeysBackwards(todayKey, 30).forEach(function (key, index) {
    const views = todayCount(counters.views, key);
    const unique = todayCount(counters.uniq, key);
    month += views;
    uniqueMonth += unique;
    if (index < 7) { week += views; uniqueWeek += unique; }
  });

  let online = 0;
  const visitors = presence.visitors || {};
  Object.keys(visitors).forEach(function (id) {
    if (lastSeenOf(visitors[id]) >= nowMs - ONLINE_WINDOW_MS) online += 1;
  });

  return {
    ok: true,
    online: online,
    today: todayCount(counters.views, todayKey),
    week: week,
    month: month,
    total: counters.total || 0,
    uniqueToday: todayCount(counters.uniq, todayKey),
    uniqueWeek: uniqueWeek,
    uniqueMonth: uniqueMonth,
    firstSeen: counters.firstSeen,
    updatedAt: new Date(nowMs).toISOString(),
    timezone: 'Asia/Tehran'
  };
}

function detailsOf(state, todayKey) {
  const counters = state.counters || emptyCounters();
  const daily = dayKeysBackwards(todayKey, DAILY_CHART_DAYS).reverse().map(function (key) {
    return { date: key, views: todayCount(counters.views, key), visitors: todayCount(counters.uniq, key) };
  });
  const pages = Object.keys(counters.paths || {}).map(function (path) {
    const entry = counters.paths[path] || {};
    return { path: path, views: Number(entry.c) || 0 };
  }).sort(function (a, b) { return b.views - a.views; }).slice(0, TOP_PAGES);

  const busiest = daily.reduce(function (best, item) {
    return item.views > best.views ? item : best;
  }, { date: todayKey, views: 0, visitors: 0 });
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

function trimState(state, todayKey, nowMs) {
  const counters = state.counters;
  const presence = state.presence;

  const keepSet = {};
  dayKeysBackwards(todayKey, KEEP_DAYS).forEach(function (key) { keepSet[key] = true; });
  Object.keys(counters.views || {}).forEach(function (key) {
    if (!keepSet[key]) delete counters.views[key];
  });

  const uniqueKeep = {};
  dayKeysBackwards(todayKey, UNIQUE_KEEP_DAYS).forEach(function (key) { uniqueKeep[key] = true; });
  Object.keys(counters.uniq || {}).forEach(function (key) {
    if (!uniqueKeep[key]) { delete counters.uniq[key]; return; }
    const entry = counters.uniq[key];
    if (entry && typeof entry === 'object' && entry.ids && !Number.isFinite(Number(entry.c))) {
      entry.c = Object.keys(entry.ids).length;
    }
  });

  Object.keys(presence.visitors || {}).forEach(function (id) {
    if (!(lastSeenOf(presence.visitors[id]) >= nowMs - RECENT_KEEP_MS)) delete presence.visitors[id];
  });

  const paths = Object.keys(counters.paths || {});
  if (paths.length > MAX_PATHS) {
    paths.sort(function (a, b) { return (Number(counters.paths[b].c) || 0) - (Number(counters.paths[a].c) || 0); });
    paths.slice(MAX_PATHS).forEach(function (path) { delete counters.paths[path]; });
  }

  const ipKeep = {};
  dayKeysBackwards(todayKey, IP_KEEP_DAYS).forEach(function (key) { ipKeep[key] = true; });
  Object.keys(counters.ips || {}).forEach(function (hash) {
    const entry = counters.ips[hash];
    if (!entry || !ipKeep[entry.d]) delete counters.ips[hash];
  });
  return state;
}

// خروجی: { counted, reason } — چه چیزی شمرده شد (برای تست‌ها و شفافیت)
function applyVisit(state, options) {
  const nowMs = options.nowMs;
  const todayKey = options.todayKey;
  const visitorId = options.visitorId;
  const path = options.path;
  const counters = state.counters;
  const presence = state.presence;

  if (!counters.firstSeen) counters.firstSeen = new Date(nowMs).toISOString();
  const entry = presence.visitors[visitorId] && typeof presence.visitors[visitorId] === 'object'
    ? presence.visitors[visitorId]
    : { s: 0, v: 0 };
  const previousView = Number(entry.v) || 0;
  entry.s = nowMs;
  presence.visitors[visitorId] = entry;

  // تپش (ping) فقط حضور را تازه می‌کند و بازدید شمرده نمی‌شود
  if (options.ping) return { counted: false, reason: 'ping' };

  // یک نفر در بازه کوتاه چند بار شمرده نمی‌شود (رفرش پشت‌سرهم، ضد تقلب)
  if (previousView && nowMs - previousView < MIN_VIEW_GAP_MS) return { counted: false, reason: 'too-soon' };

  if (options.ipHash) {
    const ipEntry = counters.ips[options.ipHash];
    if (ipEntry && ipEntry.d === todayKey && Number(ipEntry.c) >= IP_DAILY_CAP) {
      return { counted: false, reason: 'ip-cap' };
    }
    counters.ips[options.ipHash] = {
      d: todayKey,
      c: ipEntry && ipEntry.d === todayKey ? Number(ipEntry.c) + 1 : 1
    };
  }

  entry.v = nowMs;

  counters.views[todayKey] = todayCount(counters.views, todayKey) + 1;
  counters.total = (Number(counters.total) || 0) + 1;

  const uniqueEntry = counters.uniq[todayKey] && typeof counters.uniq[todayKey] === 'object'
    ? counters.uniq[todayKey]
    : { c: 0, ids: {} };
  uniqueEntry.ids = uniqueEntry.ids || {};
  if (!uniqueEntry.ids[visitorId]) {
    uniqueEntry.ids[visitorId] = 1;
    uniqueEntry.c = Object.keys(uniqueEntry.ids).length;
  }
  counters.uniq[todayKey] = uniqueEntry;

  const pageEntry = counters.paths[path] || { c: 0 };
  pageEntry.c = (Number(pageEntry.c) || 0) + 1;
  pageEntry.last = nowMs;
  counters.paths[path] = pageEntry;

  return { counted: true, reason: 'view' };
}

async function trackRequest(context, body, ping) {
  const request = context.request;
  const env = context.env || {};
  const store = await resolveStore(env);
  const nowMs = Date.now();
  const todayKey = tehranDayKey(new Date(nowMs));
  const state = await readState(store);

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
    const result = applyVisit(state, {
      nowMs: nowMs,
      todayKey: todayKey,
      visitorId: sanitizeVisitor(body && body.visitorId),
      path: sanitizePath(body && body.path),
      ping: ping,
      ipHash: ipHash
    });
    counted = result.counted;
    trimState(state, todayKey, nowMs);
    // خطای ذخیره‌سازی نباید به‌عنوان آمار موفق (یا صفر) گزارش شود.
    if (counted) {
      await persist(store, COUNTERS_KEY, state.counters);
      if (state.migrated) await storeDelete(store, LEGACY_KEY);
    }
    await persist(store, PRESENCE_KEY, state.presence);
  }

  return { summary: summarize(state, nowMs, todayKey), counted: counted, storage: store.kind };
}

/* ──────────────────────────────── هندلرها ──────────────────────────────── */

export async function onRequestGet(context) {
  const { request, env = {} } = context;
  const url = new URL(request.url);
  const wantsDetails = ['1', 'true', 'yes'].indexOf(String(url.searchParams.get('details') || '').toLowerCase()) !== -1;

  if (wantsDetails && !checkPanelAuth(request, env)) {
    return jsonResponse({ ok: false, error: 'عدم دسترسی' }, 401);
  }

  const nowMs = Date.now();
  const todayKey = tehranDayKey(new Date(nowMs));
  try {
    const store = await resolveStore(env);
    const state = await readState(store);
    const summary = summarize(state, nowMs, todayKey);
    summary.storage = store.kind;
    if (wantsDetails) {
      const details = detailsOf(state, todayKey);
      summary.daily = details.daily;
      summary.pages = details.pages;
      summary.busiestDay = details.busiestDay;
      summary.store = { kind: store.kind, name: store.name };
    }
    return jsonResponse(summary);
  } catch (error) {
    return jsonResponse({ ok: false, error: 'خواندن آمار بازدید ناموفق بود؛ اتصال فضای ذخیره‌سازی را بررسی کنید.' }, 503);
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
    // خطا فقط در بخش آمار نشان داده می‌شود و مانع نمایش صفحه نیست.
    return jsonResponse({ ok: false, error: 'ثبت بازدید ناموفق بود؛ اتصال فضای ذخیره‌سازی را بررسی کنید.' }, 503);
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
