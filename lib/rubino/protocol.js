// ─────────────────────────────────────────────────────────────────────────────
// ارتباط با API روبیکا: کشف نشانی مراکز داده، رمزنگاری و ورود با شمارهٔ موبایل.
//
// API رسمیِ عمومی برای ورود کاربر/روبینو منتشر نشده؛ این بخش با پروتکل
// استفاده‌شده در کلاینت‌های وب روبیکا سازگار شده و ممکن است با تغییر سرویس نیاز
// به به‌روزرسانی داشته باشد.
//
// نکتهٔ مهم دربارهٔ دسترسی شبکه: هر درخواست با یک تایم‌اوت کوتاه به چند مرکز
// داده (DC) امتحان می‌شود و هر بار آخرین DCِ سالم اولویت می‌گیرد؛ اگر همه
// بی‌پاسخ بودند، خطای فارسی روشن با فهرست تلاش‌ها برمی‌گردد (نه ۵۰۲ مبهم).
// ─────────────────────────────────────────────────────────────────────────────
import {
  aesDecrypt,
  aesEncrypt,
  changeAuthType,
  generateLoginKeyPair,
  randomString,
  rsaOaepDecrypt,
  rsaSign,
} from './crypto.js';
import {
  classifyNetworkError,
  networkKindLabel,
  rubikaFetchDetailed,
  transportInfo,
} from './transport.js';

// کلاینت PWA برای درخواست‌های رمزنگاری‌شدهٔ ورود/حساب.
export const CLIENTS = {
  web: {
    app_name: 'Main',
    app_version: '2.4.6',
    platform: 'PWA',
    package: 'm.rubika.ir',
    lang_code: 'fa',
  },
  // روبینو، برخلاف API رمزنگاری‌شدهٔ ورود، از API نسخهٔ صفر استفاده می‌کند.
  android: {
    app_name: 'Main',
    app_version: '3.0.9',
    platform: 'Android',
    package: 'app.rbmain.a',
    lang_code: 'fa',
    temp_code: '10',
  },
};

export const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/102.0.0.0 Safari/537.36';

const GET_DC_URL = 'https://getdcmess.iranlms.ir/';
const LEGACY_DC_URL = 'https://getdcmess.iranlms.ir';
// اگر کشف DC جواب نداد، این میزبان‌های شناخته‌شده به‌ترتیب امتحان می‌شوند.
const DC_FALLBACKS = [
  'https://messengerg2c3.iranlms.ir/',
  'https://messengerg2c4.iranlms.ir/',
  'https://messengerg2c5.iranlms.ir/',
];
const DEFAULT_TIMEOUT_MS = 45000; // برای درخواست‌های طولانی (آپلود/پست)
const DISCOVERY_TIMEOUT_MS = 5000;
const DEFAULT_ATTEMPT_TIMEOUT_MS = 8000;
const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_TOTAL_BUDGET_MS = 22000;
const MAX_ATTEMPT_TIMEOUT_MS = 20000;
const DC_CACHE_MS = 10 * 60 * 1000;
const DC_FALLBACK_CACHE_MS = 60 * 1000;
// ── مهلت نهایی کل فراخوانی ───────────────────────────────────────────────────
// سکوی Cloudflare درخواست‌هایی که تا حدود ۳۰ ثانیه پاسخ ندهند با صفحهٔ خطای
// عمومی (۵۰۲) می‌بندد؛ پس کل زنجیرهٔ «کشف DC + تلاش مراکز داده + رله» باید
// پیش از آن با پیام فارسی روشن تمام شود. ۲۴ ثانیه، حاشیهٔ امن برای KV و رمزنگاری
// باقی می‌گذارد و با RUBINO_HARD_DEADLINE_MS (۸ تا ۲۸ ثانیه) قابل تنظیم است.
const DEFAULT_HARD_DEADLINE_MS = 24000;
const MIN_HARD_DEADLINE_MS = 8000;
const MAX_HARD_DEADLINE_MS = 28000;
const DEADLINE_SAFETY_MS = 400;

export class RubikaError extends Error {
  constructor(message, { status = 0, statusDet = null, method = null, network = false, attempts = null, hint = null, kind = null, via = null } = {}) {
    super(message);
    this.name = 'RubikaError';
    this.status = status;
    this.statusDet = statusDet;
    this.method = method;
    this.network = network;
    this.attempts = attempts;
    this.hint = hint;
    this.kind = kind;
    this.via = via;
  }
}

const STATUS_MESSAGES = {
  NOT_REGISTERED: 'این نشست دیگر معتبر نیست؛ دوباره با شمارهٔ موبایل به حساب وصل شوید.',
  INVALID_INPUT: 'روبیکا اطلاعات ورود را نپذیرفت؛ شماره و کد را بررسی کنید.',
  TOO_REQUESTS: 'روبیکا درخواست‌های زیاد را موقتاً محدود کرده؛ چند دقیقه بعد دوباره امتحان کنید.',
  INVALID_AUTH: 'نشست معتبر نیست یا با حساب دیگری ساخته شده است؛ دوباره وصل شوید.',
  INVALID_PASS_KEY: 'رمز دومرحله‌ای اشتباه است.',
  PASS_KEY_INVALID: 'رمز دومرحله‌ای اشتباه است.',
  SEND_PASS_KEY: 'این حساب رمز دومرحله‌ای دارد؛ رمز را وارد کنید.',
  CodeIsInvalid: 'کد ورود اشتباه یا منقضی شده است.',
  CODE_IS_INVALID: 'کد ورود اشتباه یا منقضی شده است.',
  PHONE_NUMBER_INVALID: 'شمارهٔ موبایل روبیکا معتبر نیست؛ شماره را با 09 وارد کنید.',
  INVALID_PHONE_NUMBER: 'شمارهٔ موبایل روبیکا معتبر نیست؛ شماره را با 09 وارد کنید.',
};

// ── تنظیمات قابل کنترل با متغیر محیطی (بدون نیاز به تغییر کد) ────────────────
function intEnv(env, key, fallback, min, max) {
  const raw = env && env[key];
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** تایم‌اوت هر تلاش روی یک DC (پیش‌فرض ۸ ثانیه، قابل تنظیم ۳ تا ۲۰ ثانیه). */
export function dcAttemptTimeoutMs(env) {
  return intEnv(env, 'RUBINO_DC_TIMEOUT_MS', DEFAULT_ATTEMPT_TIMEOUT_MS, 3000, MAX_ATTEMPT_TIMEOUT_MS);
}

/** حداکثر تعداد DC برای هر درخواست (پیش‌فرض ۳). */
export function dcMaxAttempts(env) {
  return intEnv(env, 'RUBINO_DC_ATTEMPTS', DEFAULT_MAX_ATTEMPTS, 1, 6);
}

/** بودجهٔ زمانی کل تلاش‌ها تا خطای روشن برگردد (پیش‌فرض ۲۲ ثانیه). */
export function dcTotalBudgetMs(env) {
  return intEnv(env, 'RUBINO_DC_BUDGET_MS', DEFAULT_TOTAL_BUDGET_MS, 5000, 45000);
}

/**
 * مهلت نهایی کل فراخوانی (کشف DC + همهٔ تلاش‌ها، مستقیم یا رله).
 * همیشه زیر سقف ~۳۰ ثانیه‌ای سکوی Cloudflare می‌ماند تا به‌جای ۵۰۲ صفحهٔ
 * عمومی Cloudflare، پیام خطای فارسی خود پنل برگردد.
 */
export function hardDeadlineMs(env) {
  return intEnv(env, 'RUBINO_HARD_DEADLINE_MS', DEFAULT_HARD_DEADLINE_MS, MIN_HARD_DEADLINE_MS, MAX_HARD_DEADLINE_MS);
}

/** مهر زمانی مطلق (epoch ms) پایان مهلت نهایی برای شروع یک فراخوانی تازه. */
export function createHardDeadline(env) {
  return Date.now() + hardDeadlineMs(env);
}

function remainingUnderDeadline(deadlineMs) {
  if (!deadlineMs || !Number.isFinite(deadlineMs)) return Infinity;
  return deadlineMs - Date.now() - DEADLINE_SAFETY_MS;
}

export function dcSettings(env) {
  return {
    attemptTimeoutMs: dcAttemptTimeoutMs(env),
    maxAttempts: dcMaxAttempts(env),
    totalBudgetMs: dcTotalBudgetMs(env),
    hardDeadlineMs: hardDeadlineMs(env),
    transport: transportInfo(env),
  };
}

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

export function hostOf(url) {
  try {
    return new URL(String(url)).host;
  } catch {
    return String(url || '');
  }
}

function networkError(err, method) {
  const kind = (err && err.kind) || classifyNetworkError(err);
  const label = networkKindLabel(kind);
  const via = (err && err.via) || 'direct';
  const viaText = via === 'relay' ? 'مسیر جایگزین (سرور مدرسه)' : 'مسیر مستقیم Cloudflare';
  return new RubikaError(
    kind === 'timeout'
      ? `پاسخ سرور روبیکا در ${viaText} دیر شد (timeout). این خطا به دسترسی شبکهٔ سرور پنل مربوط است، نه به کد پیامک.`
      : `ارتباط با سرور روبیکا برقرار نشد (${label} — ${viaText}). این خطا به شبکهٔ خروجی سرور پنل مربوط است، نه شماره یا کد پیامک.`,
    { method, network: true, kind, via }
  );
}

function endpointUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== 'https:' || !(host === 'iranlms.ir' || host.endsWith('.iranlms.ir'))) return null;
    parsed.pathname = parsed.pathname || '/';
    return parsed.href.endsWith('/') ? parsed.href : `${parsed.href}/`;
  } catch {
    return null;
  }
}

function valuesFromApiMap(map) {
  if (Array.isArray(map)) return map.map((item) => (typeof item === 'string' ? item : item?.url));
  if (map && typeof map === 'object') return Object.values(map).map((item) => (typeof item === 'string' ? item : item?.url));
  return [];
}

/** پاسخ‌های getdcmess بین نسخه‌ها نام فیلد متفاوت دارند؛ اولویت DC پیش‌فرض حفظ می‌شود. */
export function parseDataCenterUrls(payload) {
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : payload;
  if (!data || typeof data !== 'object') return [];

  const apiMap = data.API || data.api || data.apis || {};
  const mapEntries = apiMap && typeof apiMap === 'object' && !Array.isArray(apiMap) ? apiMap : {};
  const preferred = [];
  const add = (candidate) => {
    const url = endpointUrl(candidate);
    if (url && !preferred.includes(url)) preferred.push(url);
  };
  const addCode = (code) => {
    if (code == null) return;
    add(mapEntries[String(code)]);
  };

  const defaultApis = Array.isArray(data.default_apis) ? data.default_apis : [];
  for (const code of defaultApis) addCode(code);
  if (data.default_api != null) {
    const defaultApi = String(data.default_api);
    if (/^https:\/\//i.test(defaultApi)) add(defaultApi);
    else addCode(defaultApi);
  }

  // پاسخ قدیمی getDCs: فهرست URLها مستقیماً زیر default_api_urls می‌آید.
  const oldDefaults = data.default_api_urls;
  for (const value of valuesFromApiMap(oldDefaults)) add(value);
  for (const value of valuesFromApiMap(data.default_api_url ? [data.default_api_url] : [])) add(value);

  // اگر سرویس مقدار پیش‌فرض اعلام نکرد، از ترتیب خودش استفاده می‌کنیم.
  for (const value of valuesFromApiMap(apiMap)) add(value);
  return preferred;
}

// ── کشف مراکز داده ──────────────────────────────────────────────────────────
let cachedApiUrls = null;
let cachedApiUrlsAt = 0;
let cachedDiscovery = null;
let lastGoodDc = null;
let dcCursor = 0;

function discoveryHeaders() {
  return {
    Accept: 'application/json',
    'User-Agent': USER_AGENT,
    Origin: `https://${CLIENTS.web.package}`,
    Referer: `https://${CLIENTS.web.package}/`,
  };
}

async function probeDiscoverySource({ label, url, init, env, timeoutMs, deadlineMs }) {
  const started = nowMs();
  try {
    const { response, via } = await rubikaFetchDetailed(env, url, init, { timeoutMs, deadlineMs });
    const text = await response.text();
    let payload = null;
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
    const urls = payload ? parseDataCenterUrls(payload) : [];
    return {
      label,
      url,
      host: hostOf(url),
      via,
      ok: Boolean(response.ok && urls.length),
      httpStatus: response.status,
      latencyMs: Math.round(nowMs() - started),
      urls,
      kind: urls.length ? null : 'protocol',
      error: urls.length ? null : 'پاسخ، نشانی مرکز داده نداشت',
    };
  } catch (err) {
    return {
      label,
      url,
      host: hostOf(url),
      via: (err && err.via) || 'direct',
      ok: false,
      httpStatus: (err && err.httpStatus) || 0,
      latencyMs: Math.round(nowMs() - started),
      urls: [],
      kind: (err && err.kind) || classifyNetworkError(err),
      error: (err && err.message) || String(err),
    };
  }
}

/**
 * کشف نشانی DCها با تلاش روی endpoint فعلی (GET) و در صورت لزوم روش قدیمی (POST).
 * خروجی شامل گزارش هر تلاش است تا صفحهٔ «بررسی تشخیصی» بتواند وضعیت را نشان دهد.
 */
export async function discoverDataCenters(env, { forceRefresh = false, timeoutMs = DISCOVERY_TIMEOUT_MS, deadlineMs = null } = {}) {
  if (!forceRefresh && cachedDiscovery && Date.now() - cachedApiUrlsAt < cachedDiscovery.ttlMs) {
    return { ...cachedDiscovery, fromCache: true };
  }

  const sources = [];
  const first = await probeDiscoverySource({
    label: 'getdcmess (GET)',
    url: GET_DC_URL,
    init: { method: 'GET', headers: discoveryHeaders() },
    env,
    timeoutMs,
    deadlineMs,
  });
  sources.push(first);

  // اگر اصلاً به سرور نرسیدیم، تلاش دوم (POST) فقط زمان را تلف می‌کند.
  const reached = first.httpStatus > 0;
  // پروب دوم فقط وقتی جا دارد که مهلت نهایی هنوز برای یک تایم‌اوت کامل باز باشد؛
  // وگرنه همان فهرست پشتیبان استفاده می‌شود تا کل فراخوانی از سقف ۳۰ ثانیه رد نشود.
  const roomForSecond = remainingUnderDeadline(deadlineMs) >= timeoutMs + 500;
  if (!first.urls.length && (reached || first.ok) && roomForSecond) {
    const second = await probeDiscoverySource({
      label: 'getDCs (POST)',
      url: LEGACY_DC_URL,
      init: {
        method: 'POST',
        headers: { ...discoveryHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_version: '4', client: CLIENTS.web, method: 'getDCs' }),
      },
      env,
      timeoutMs,
      deadlineMs,
    });
    sources.push(second);
  }

  const discovered = [];
  for (const source of sources) {
    for (const url of source.urls) if (!discovered.includes(url)) discovered.push(url);
  }
  const usedFallback = discovered.length === 0;
  const urls = usedFallback ? [...DC_FALLBACKS] : discovered;
  const ttlMs = usedFallback ? DC_FALLBACK_CACHE_MS : DC_CACHE_MS;

  const result = {
    urls,
    sources,
    usedFallback,
    discoveredAt: new Date().toISOString(),
    ttlMs,
    fromCache: false,
  };

  cachedApiUrls = urls;
  cachedApiUrlsAt = Date.now();
  cachedDiscovery = result;
  return result;
}

/** کشف DC به روش فعلی (GET) و پشتیبانی از پاسخ/درخواست قدیمی getDCs. */
export async function getApiUrls({ forceRefresh = false, env = null } = {}) {
  return [...(await discoverDataCenters(env, { forceRefresh })).urls];
}

export async function getApiUrl({ env = null, forceRefresh = false } = {}) {
  return (await getApiUrls({ env, forceRefresh }))[0];
}

/** پاک کردن کش کشف DC (پس از تغییر تنظیمات یا برای بررسی تشخیصی تازه). */
export function clearDcCache() {
  cachedApiUrls = null;
  cachedApiUrlsAt = 0;
  cachedDiscovery = null;
  lastGoodDc = null;
  dcCursor = 0;
}

/** وضعیت آخرین تلاش‌ها برای صفحهٔ بررسی تشخیصی. */
export function dcMemoryState() {
  return {
    lastGoodDc,
    discoveredAt: cachedDiscovery ? cachedDiscovery.discoveredAt : null,
    cachedUrls: cachedApiUrls ? [...cachedApiUrls] : [],
    usedFallback: cachedDiscovery ? Boolean(cachedDiscovery.usedFallback) : false,
  };
}

function mergeCandidates(primary) {
  const list = [];
  const seen = new Set();
  for (const url of [...primary, ...DC_FALLBACKS]) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    list.push(url);
  }
  return list;
}

function rotate(list, offset) {
  if (!list.length) return [];
  const start = ((offset % list.length) + list.length) % list.length;
  return [...list.slice(start), ...list.slice(0, start)];
}

/**
 * ترتیب کاندیدها: آخرین DCِ سالم اول، بقیه با چرخش بین درخواست‌ها.
 * چرخش باعث می‌شود اگر سه DCِ اول همیشه مسدود باشند، درخواست‌های بعدی
 * DCهای دیگر را هم امتحان کنند (قفل‌شدن روی یک میزبان حذف می‌شود).
 */
function orderedCandidates(primary, limit) {
  const merged = mergeCandidates(primary);
  const head = lastGoodDc && merged.includes(lastGoodDc) ? [lastGoodDc] : [];
  const tail = rotate(merged.filter((url) => url !== lastGoodDc), dcCursor);
  dcCursor = (dcCursor + 1) % Math.max(merged.length, 1);
  return [...head, ...tail].slice(0, Math.max(limit, 1));
}

// ── ارسال و خواندن پاسخ ─────────────────────────────────────────────────────
/**
 * ارسال JSON به یک DC مشخص و تبدیل پاسخ به خطای فارسی.
 * خطاهای شبکه با network=true علامت می‌خورند تا لایهٔ بالاتر بتواند DC بعدی را
 * امتحان کند؛ خطاهای پروتکل (مثل کد اشتباه) تکراری فرستاده نمی‌شوند.
 */
export async function postJson(url, body, { client = CLIENTS.web, method = null, env = null, timeoutMs = DEFAULT_TIMEOUT_MS, deadlineMs = null } = {}) {
  const isAndroid = client?.platform === 'Android';
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': isAndroid ? 'okhttp/3.12.1' : USER_AGENT,
  };
  if (!isAndroid && client?.package) {
    headers.Origin = `https://${client.package}`;
    headers.Referer = `https://${client.package}/`;
  }

  let res;
  let via = 'direct';
  let latencyMs = 0;
  try {
    const detailed = await rubikaFetchDetailed(
      env,
      url,
      { method: 'POST', headers, body: JSON.stringify(body), redirect: 'error' },
      { timeoutMs, deadlineMs }
    );
    res = detailed.response;
    via = detailed.via;
    latencyMs = detailed.latencyMs;
  } catch (err) {
    throw networkError(err, method);
  }

  let text;
  try {
    text = await res.text();
  } catch {
    throw new RubikaError('خواندن پاسخ سرور روبیکا نیمه‌کاره ماند؛ دوباره تلاش کنید.', {
      status: res.status,
      method,
      network: true,
      kind: 'network',
      via,
    });
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new RubikaError('پاسخ سرور روبیکا قابل خواندن نبود؛ احتمالاً نشانی مرکز داده یا دسترسی شبکه مشکل دارد.', {
      status: res.status,
      method,
      network: res.status >= 500 || res.status === 0,
      kind: 'protocol',
      via,
    });
  }

  if (!res.ok && (!parsed?.status || String(parsed.status).toUpperCase() === 'OK')) {
    throw new RubikaError(`سرور روبیکا پاسخ HTTP ${res.status} داد.`, {
      status: res.status,
      method,
      network: res.status >= 500 || res.status === 0,
      kind: res.status >= 500 ? 'http' : 'protocol',
      via,
    });
  }
  if (parsed && parsed.status && String(parsed.status).toUpperCase() !== 'OK') {
    const det = parsed.status_det || parsed.status;
    throw new RubikaError(STATUS_MESSAGES[det] || `روبیکا خطا داد: ${det}`, {
      status: res.status,
      statusDet: det,
      method,
    });
  }
  return { parsed, via, latencyMs, host: hostOf(url), httpStatus: res.status };
}

function attemptSummary(result) {
  if (result.ok) return `پاسخ داد (${result.latencyMs}ms)`;
  const label = networkKindLabel(result.kind);
  if (result.kind === 'timeout') return `${label} — ${Math.round(result.timeoutMs / 1000)} ثانیه`;
  if (result.httpStatus) return `${label} (HTTP ${result.httpStatus})`;
  return label;
}

/**
 * ارسال یک درخواست به چند DC با تایم‌اوت کوتاه؛ اولین پاسخ معتبر برنده است.
 * خطاهای پروتکل (مثلاً «کد ورود اشتباه») بدون تلاش دوباره برگردانده می‌شوند.
 */
export async function postToDataCenters(body, { client = CLIENTS.web, method = null, env = null, deadlineMs = null } = {}) {
  // یک مهلت نهایی واحد برای کل فراخوانی: کشف DC و همهٔ تلاش‌ها (مستقیم/رله)
  // باید پیش از این مهر زمانی پاسخ بدهند، وگرنه سکوی Cloudflare خودش درخواست
  // را با ۵۰۲ صفحهٔ عمومی می‌بندد.
  const deadline = deadlineMs || createHardDeadline(env);
  const discovery = await discoverDataCenters(env, { deadlineMs: deadline });
  const candidates = orderedCandidates(discovery.urls, dcMaxAttempts(env));
  const perAttempt = dcAttemptTimeoutMs(env);
  const budget = dcTotalBudgetMs(env);
  const startedAt = Date.now();
  const transport = transportInfo(env);
  const relayFallback = transport.mode === 'fallback' && transport.relay.ready;
  const budgetVia = transport.mode === 'direct' ? 'direct' : 'relay';
  const attempts = [];
  let lastError = null;

  for (const url of candidates) {
    // هم بودجهٔ تنظیم‌شده با متغیر محیطی و هم مهلت نهایی سکو رعایت می‌شود.
    const remaining = Math.min(budget - (Date.now() - startedAt), remainingUnderDeadline(deadline));
    if (remaining < 1500) {
      attempts.push({
        host: hostOf(url),
        ok: false,
        via: budgetVia,
        kind: 'budget',
        httpStatus: 0,
        latencyMs: 0,
        timeoutMs: 0,
        summary: networkKindLabel('budget'),
        error: 'بودجهٔ زمانی کل تلاش‌ها پیش از سقف سکو تمام شد',
      });
      break;
    }
    // اگر رله هم فعال است، هر مسیر سهم زمانی جداگانه می‌گیرد تا کل تلاش از بودجه بیرون نزند.
    const perLeg = relayFallback ? Math.max(2500, Math.round(Math.min(perAttempt, remaining) / 2)) : Math.min(perAttempt, remaining);
    const started = nowMs();
    try {
      const result = await postJson(url, body, { client, method, env, timeoutMs: perLeg, deadlineMs: deadline });
      lastGoodDc = url;
      attempts.push({
        host: result.host,
        ok: true,
        via: result.via,
        httpStatus: result.httpStatus,
        latencyMs: result.latencyMs,
        timeoutMs: perLeg,
        summary: attemptSummary({ ok: true, latencyMs: result.latencyMs }),
      });
      return { ...result, attempts };
    } catch (err) {
      lastError = err;
      const attempt = {
        host: hostOf(url),
        ok: false,
        via: (err && err.via) || 'direct',
        kind: (err && err.kind) || 'network',
        httpStatus: (err && err.status) || 0,
        latencyMs: Math.round(nowMs() - started),
        timeoutMs: perLeg,
        error: (err && err.message) || String(err),
      };
      attempt.summary = attemptSummary(attempt);
      attempts.push(attempt);
      // خطای پروتکل یعنی سرور پاسخ داده؛ همان خطا برگردانده می‌شود و
      // نباید به «شبکه مسدود است» تبدیل شود.
      if (!err || err.network !== true) {
        if (err) err.attempts = attempts;
        throw err;
      }
    }
  }

  const detail = attempts.map((a) => `${a.host} → ${a.summary}`).join(' · ');
  const seconds = Math.round(perAttempt / 1000);
  const message =
    `ارتباط با مراکز دادهٔ روبیکا برقرار نشد. ${attempts.length} مسیر امتحان شد (سقف هر تلاش ${seconds} ثانیه) ` +
    'و هیچ‌کدام پاسخ معتبر نداد. این خطا مربوط به شبکهٔ خروجی سرور پنل است، نه شماره یا کد پیامک.' +
    (detail ? `\nجزئیات تلاش‌ها: ${detail}` : '') +
    '\nبرای دیدن وضعیت هر DC، در بخش «اتصال حساب» روی «بررسی تشخیصی شبکه» بزنید. اگر همهٔ مسیرها بسته بود، مسیر جایگزین امن از سرور مدرسه (RUBINO_UPSTREAM_URL) را تنظیم کنید.';
  throw new RubikaError(message, {
    status: (lastError && lastError.status) || 0,
    method,
    network: true,
    attempts,
    kind: (lastError && lastError.kind) || 'network',
  });
}

/** درخواست امضاشده با نشست حساب: auth در بستهٔ بیرونی رمزِ نوع می‌شود؛ AES از auth خام مشتق می‌شود. */
export async function sendSecure({ auth, privatePkcs8, method, input = {}, client = CLIENTS.web, env = null }) {
  const dataEnc = await aesEncrypt(auth, JSON.stringify({ method, input, client }));
  const sign = await rsaSign(privatePkcs8, dataEnc);
  const { parsed: res } = await postToDataCenters(
    { api_version: '6', auth: changeAuthType(auth), data_enc: dataEnc, sign },
    { client, method, env }
  );
  if (res && res.data_enc) {
    try {
      return JSON.parse(await aesDecrypt(auth, res.data_enc));
    } catch {
      throw new RubikaError('رمزگشایی پاسخ روبیکا ناموفق بود.', { method });
    }
  }
  return res;
}

/** درخواست‌های مرحلهٔ ورود با tmp_session؛ AES از خودِ tmp_session مشتق می‌شود. */
export async function sendTmp({ tmp, method, input = {}, client = CLIENTS.web, env = null }) {
  const dataEnc = await aesEncrypt(tmp, JSON.stringify({ method, input, client }));
  const { parsed: res } = await postToDataCenters(
    { api_version: '6', tmp_session: tmp, data_enc: dataEnc },
    { client, method, env }
  );
  let out = res;
  if (res && res.data_enc) {
    try {
      out = JSON.parse(await aesDecrypt(tmp, res.data_enc));
    } catch {
      throw new RubikaError('رمزگشایی پاسخ روبیکا ناموفق بود.', { method });
    }
  }
  if (!out || typeof out !== 'object') throw new RubikaError('پاسخ ورود روبیکا ساختار درستی نداشت.', { method });
  out.tmp = tmp;
  return out;
}

/** ارقام فارسی و عربی را به رقم لاتین تبدیل می‌کند. */
export function normalizeDigits(input) {
  return String(input ?? '').replace(/[\u06f0-\u06f9\u0660-\u0669]/g, (digit) => {
    const code = digit.charCodeAt(0);
    return String(code >= 0x06f0 && code <= 0x06f9 ? code - 0x06f0 : code - 0x0660);
  });
}

/** روبیکا برای شماره‌های ایران کد کشور 98 و بدون + می‌خواهد. */
export function normalizePhone(input) {
  let digits = normalizeDigits(input).replace(/\D/g, '');
  if (digits.startsWith('0098')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 11) digits = `98${digits.slice(1)}`;
  else if (digits.length === 10 && digits.startsWith('9')) digits = `98${digits}`;

  if (!/^989\d{9}$/.test(digits)) {
    throw new RubikaError('شمارهٔ موبایل ایران معتبر نیست؛ آن را مثل 09123456789 یا +989123456789 وارد کنید.', {
      statusDet: 'PHONE_NUMBER_INVALID',
      method: 'sendCode',
    });
  }
  return digits;
}

function passKeyStatus(status) {
  return ['SendPassKey', 'SEND_PASS_KEY'].includes(String(status || ''));
}

// ── مراحل ورود ─────────────────────────────────────────────────────────────
export async function sendCode(phone, { passKey = null, type = 'SMS', env = null } = {}) {
  const normalizedPhone = normalizePhone(phone);
  // tmp_session باید یک راز تصادفی خام باشد؛ کلید AES از آن مشتق می‌شود.
  const tmp = randomString(32, 'abcdefghijklmnopqrstuvwxyz0123456789');
  const res = await sendTmp({
    tmp,
    method: 'sendCode',
    input: { phone_number: normalizedPhone, pass_key: passKey || null, send_type: type },
    env,
  });
  const data = res.data || {};
  const status = data.status || data.status_det || res.status_det || res.status || null;
  return {
    tmp: res.tmp,
    phone: normalizedPhone,
    status,
    phoneCodeHash: data.phone_code_hash || data.phoneCodeHash || null,
    hintPassKey: data.hint_pass_key || data.hintPassKey || null,
  };
}

export async function signIn({ phone, code, phoneCodeHash, tmp, env = null }) {
  const normalizedPhone = normalizePhone(phone);
  const normalizedCode = normalizeDigits(code).replace(/\D/g, '');
  if (!/^\d{4,6}$/.test(normalizedCode)) {
    throw new RubikaError('کد ورود باید ۴ تا ۶ رقم باشد.', { statusDet: 'CODE_IS_INVALID', method: 'signIn' });
  }
  if (!tmp || !phoneCodeHash) {
    throw new RubikaError('درخواست ورود منقضی یا ناقص است؛ دوباره کد بگیرید.', { method: 'signIn' });
  }

  const keys = await generateLoginKeyPair();
  const res = await sendTmp({
    tmp,
    method: 'signIn',
    input: {
      phone_number: normalizedPhone,
      phone_code_hash: phoneCodeHash,
      phone_code: normalizedCode,
      public_key: keys.publicKeyParam,
    },
    env,
  });
  const data = res.data || {};
  const status = data.status || data.status_det || res.status_det || res.status;
  if (String(status).toUpperCase() !== 'OK') {
    throw new RubikaError(
      STATUS_MESSAGES[status] || STATUS_MESSAGES[String(status || '').toUpperCase()] || `ورود ناموفق بود: ${status || 'پاسخ نامشخص'}`,
      { statusDet: status, method: 'signIn' }
    );
  }
  if (!data.auth) throw new RubikaError('روبیکا ورود را تأیید کرد اما نشست حساب را برنگرداند.', { method: 'signIn' });
  let auth;
  try {
    auth = await rsaOaepDecrypt(keys.oaepPrivateKey, data.auth);
  } catch {
    throw new RubikaError('ساخت نشست ورود از پاسخ روبیکا ناموفق بود؛ دوباره کد بگیرید.', { method: 'signIn' });
  }
  if (typeof auth !== 'string' || auth.length !== 32) {
    throw new RubikaError('نشست برگشتی روبیکا معتبر نیست؛ دوباره وارد شوید.', { method: 'signIn' });
  }
  return { auth, privatePkcs8: keys.privatePkcs8 };
}

export async function registerDevice({ auth, privatePkcs8, env = null }) {
  const digits = (USER_AGENT.match(/\d+/g) || []).join('');
  try {
    return await sendSecure({
      auth,
      privatePkcs8,
      method: 'registerDevice',
      input: {
        token_type: 'Firebase',
        token: '',
        app_version: `PW_${CLIENTS.web.app_version}`,
        lang_code: 'fa',
        system_version: 'Windows 10',
        device_model: 'Chrome 102',
        device_hash: `2${digits}`,
      },
      env,
    });
  } catch {
    // ثبت دستگاه برای استفاده از روبینو اختیاری است.
    return null;
  }
}

export async function callMethod({ auth, privatePkcs8, method, input = {}, client = CLIENTS.web, env = null }) {
  const res = await sendSecure({ auth, privatePkcs8, method, input, client, env });
  if (res && res.status && String(res.status).toUpperCase() !== 'OK') {
    const det = res.status_det || res.status;
    throw new RubikaError(STATUS_MESSAGES[det] || `خطای روبیکا: ${det}`, { statusDet: det, method });
  }
  return res;
}

export { passKeyStatus, DC_FALLBACKS, DISCOVERY_TIMEOUT_MS, DEFAULT_TIMEOUT_MS };
