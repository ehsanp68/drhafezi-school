// ─────────────────────────────────────────────────────────────────────────────
// lib/rubino/transport.js — لایهٔ انتقال درخواست‌های روبیکا/روبینو
//
// دو مسیر خروج:
//   ۱) مستقیم: از خود Cloudflare به میزبان‌های روبیکا (پیش‌فرض).
//   ۲) مسیر جایگزین امن: از سرور ایرانیِ خود مدرسه که با HMAC-SHA256 امضا
//      می‌شود. این مسیر یک «پراکسی عمومی» نیست؛ فقط میزبان‌های iranlms.ir و
//      rubika.ir را می‌پذیرد، هر درخواست باید امضای معتبر و timestamp تازه
//      داشته باشد و توکن رله هرگز در مرورگر قرار نمی‌گیرد.
//
// تنظیم در Cloudflare (Workers & Pages → Settings → Variables and Secrets):
//   RUBINO_UPSTREAM_URL    = https://relay.drhafezi-school.ir/relay
//   RUBINO_UPSTREAM_TOKEN  = یک راز مشترک بلند (حداقل ۳۲ نویسه)
//   RUBINO_UPSTREAM_MODE   = fallback (پیش‌فرض) | only
//
// سرور رله: tools/rubino-relay.mjs
// ─────────────────────────────────────────────────────────────────────────────
import { fromBase64, hmacBase64, toBase64, utf8 } from './crypto.js';

/** سقف زمان اضافه‌ای که برای رفت‌وبرگشت به رله در نظر گرفته می‌شود. */
const RELAY_OVERHEAD_MS = 5000;
const RELAY_MIN_TIMEOUT_MS = 3000;
const RELAY_TIMEOUT_MS = 30000;
const TOKEN_MIN_LENGTH = 32;
/**
 * حاشیهٔ امن پیش از مهلت نهایی: پاسخ باید چند صد میلی‌ثانیه زودتر برگشته باشد
 * تا رمزگشایی/تبدیل پاسخ و نوشتن KV هم در همان بازهٔ زمانی سکوی Cloudflare جا شود.
 */
const DEADLINE_SAFETY_MS = 400;

// فقط هدرهای لازم پروتکل روبیکا به رله می‌روند؛ نه کوکی، نه Authorization پنل.
const RELAY_HEADER_ALLOWLIST = [
  'content-type',
  'accept',
  'user-agent',
  'auth',
  'chunk-size',
  'part-number',
  'total-part',
  'file-id',
  'hash-file-request',
  'origin',
  'referer',
];

export class TransportError extends Error {
  constructor(message, { kind = 'network', via = 'direct', host = '', latencyMs = 0, httpStatus = 0, detail = '' } = {}) {
    super(message);
    this.name = 'TransportError';
    this.kind = kind;
    this.via = via;
    this.host = host;
    this.latencyMs = latencyMs;
    this.httpStatus = httpStatus;
    this.detail = detail;
    this.network = true;
  }
}

/**
 * متن خطای شبکه/فچ را به یک دستهٔ قابل‌نمایش تبدیل می‌کند.
 * در Node/undici علت واقعی (ENOTFOUND، ECONNREFUSED، …) داخل err.cause است و
 * متن بیرونی فقط «fetch failed» است؛ پس cause هم بررسی می‌شود.
 */
export function classifyNetworkError(err) {
  const name = String((err && err.name) || '');
  const cause = (err && err.cause) || null;
  const parts = [
    name,
    (err && err.message) || '',
    cause && cause.code,
    cause && cause.errno,
    cause && cause.message,
  ].filter(Boolean);
  const text = parts.join(' ').toLowerCase();
  if (name === 'TimeoutError' || name === 'AbortError' || /timeout|timed out|aborted|abort/.test(text)) return 'timeout';
  if (/enotfound|eai_again|\bdns\b|name_not_resolved|name not resolved|getaddrinfo|nodename nor servname/.test(text)) return 'dns';
  if (/certificate|cert_|cert\b|\btls\b|\bssl\b|handshake|alt_names/.test(text)) return 'tls';
  if (/econnrefused|connection refused|econnreset|connection reset|network is unreachable|ehostunreach|unreachable/.test(text)) return 'connect';
  if (/relay|رله/.test(text)) return 'relay';
  return 'network';
}

/** برچسب فارسی دستهٔ خطا برای نمایش در پنل. */
export function networkKindLabel(kind) {
  switch (kind) {
    case 'timeout':
      return 'بی‌پاسخ (timeout)';
    case 'dns':
      return 'خطای DNS';
    case 'tls':
      return 'خطای TLS';
    case 'connect':
      return 'اتصال برقرار نشد';
    case 'relay':
      return 'مسیر جایگزین پاسخ نداد';
    case 'budget':
      return 'بودجهٔ زمانی تمام شد';
    case 'http':
      return 'پاسخ HTTP ناموفق';
    case 'protocol':
      return 'پاسخ غیرمنتظره از سرور';
    default:
      return 'خطای شبکه';
  }
}

export function isTransportError(err) {
  return Boolean(err && (err instanceof TransportError || err.network === true));
}

function hostOf(url) {
  try {
    return new URL(String(url)).host;
  } catch {
    return String(url || '');
  }
}

function nowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

/**
 * زمان باقی‌مانده تا مهلت نهایی (میلی‌ثانیه)؛ بدون مهلت = بی‌نهایت.
 * مهلت‌ها مطلق و بر پایهٔ Date.now() ساخته می‌شوند (نه performance.now که
 * از زمان بوت ایزولت شروع می‌شود)، پس اینجا هم همان ساعت ملاک است.
 */
export function deadlineRemaining(deadlineMs) {
  if (!deadlineMs || !Number.isFinite(deadlineMs)) return Infinity;
  return deadlineMs - Date.now();
}

/**
 * تایم‌اوت مؤثر هر fetch: هرگز از مهلت نهایی کل درخواست عبور نمی‌کند.
 * اگر مهلت گذشته باشد (یا کمتر از کمینهٔ لازم مانده باشد)، خطای «بودجه» می‌دهد
 * تا همان‌جا متوقف شویم و سکوی Cloudflare درخواست را با ۵۰۲ مبهم نکُشد.
 */
export function effectiveTimeout(timeoutMs, deadlineMs, minMs = 0, via = 'direct') {
  const remaining = deadlineRemaining(deadlineMs);
  if (!Number.isFinite(remaining)) return Math.max(minMs, timeoutMs);
  const capped = Math.min(timeoutMs, remaining - DEADLINE_SAFETY_MS);
  if (capped <= minMs) {
    throw new TransportError('مهلت زمانی کل درخواست پیش از ارسال این درخواست تمام شد.', {
      kind: 'budget',
      via,
      detail: `remaining=${Math.round(remaining)}ms`,
    });
  }
  return Math.max(minMs, capped);
}

function isLocalHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

/**
 * پیکربندی مسیر جایگزین. بدون URL یا با توکن کوتاه، رله غیرفعال نمایش داده
 * می‌شود (پنل قفل نمی‌شود) تا تنظیم ناقص، عیب‌یابی را سخت نکند.
 */
export function upstreamConfig(env) {
  const rawUrl = String((env && env.RUBINO_UPSTREAM_URL) || '').trim();
  const token = String((env && env.RUBINO_UPSTREAM_TOKEN) || '').trim();
  const modeRaw = String((env && env.RUBINO_UPSTREAM_MODE) || 'fallback').trim().toLowerCase();
  const mode = modeRaw === 'only' || modeRaw === 'relay' ? 'only' : 'fallback';

  if (!rawUrl) return { configured: false, ready: false, mode, url: null, host: null, token: '', reason: 'url-missing' };

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { configured: true, ready: false, mode, url: null, host: null, token: '', reason: 'url-invalid' };
  }
  const secure = parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLocalHost(parsed.hostname));
  if (!secure || parsed.username || parsed.password) {
    return { configured: true, ready: false, mode, url: null, host: parsed.host || null, token: '', reason: 'url-insecure' };
  }
  if (token.length < TOKEN_MIN_LENGTH) {
    return { configured: true, ready: false, mode, url: parsed.href, host: parsed.host, token: '', reason: 'token-missing' };
  }
  return { configured: true, ready: true, mode, url: parsed.href, host: parsed.host, token, reason: null };
}

/** اطلاعات بدون راز برای health و پنل (توکن هرگز فرستاده نمی‌شود). */
export function upstreamPublicInfo(env) {
  const cfg = upstreamConfig(env);
  return {
    configured: cfg.configured,
    ready: cfg.ready,
    mode: cfg.mode,
    host: cfg.host,
    reason: cfg.reason,
  };
}

/** وضعیت کلی مسیر خروج برای نمایش در پنل و `/rubino/api/health`. */
export function transportInfo(env) {
  const cfg = upstreamConfig(env);
  return {
    mode: cfg.ready ? (cfg.mode === 'only' ? 'relay' : 'fallback') : 'direct',
    direct: true,
    relay: upstreamPublicInfo(env),
  };
}

function headerEntries(headers) {
  if (!headers) return [];
  if (typeof headers.forEach === 'function' && !Array.isArray(headers)) {
    const out = [];
    headers.forEach((value, key) => out.push([String(key).toLowerCase(), String(value)]));
    return out;
  }
  return Object.entries(headers).map(([key, value]) => [String(key).toLowerCase(), String(value)]);
}

function relayHeaders(headers) {
  const out = {};
  for (const [key, value] of headerEntries(headers)) {
    if (RELAY_HEADER_ALLOWLIST.includes(key)) out[key] = value;
  }
  return out;
}

async function bodyToBytes(body) {
  if (body === undefined || body === null) return null;
  if (typeof body === 'string') return utf8(body);
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
  if (typeof Blob !== 'undefined' && body instanceof Blob) return new Uint8Array(await body.arrayBuffer());
  throw new TransportError('بدنهٔ این نوع درخواست برای مسیر جایگزین پشتیبانی نمی‌شود.', { kind: 'relay', via: 'relay' });
}

async function directFetch(url, init, timeoutMs, deadlineMs = null) {
  const started = nowMs();
  try {
    const effective = effectiveTimeout(timeoutMs, deadlineMs);
    return await fetch(url, { ...init, signal: AbortSignal.timeout(effective) });
  } catch (err) {
    // خطای مهلت نهایی پیش از fetch ساخته می‌شود؛ همان را دست‌نخورده نگه می‌داریم
    // تا kind='budget' به لایهٔ بالایی و گزارش تلاش‌ها برسد.
    if (err instanceof TransportError && err.kind === 'budget') throw err;
    throw new TransportError(
      `ارتباط مستقیم با ${hostOf(url)} برقرار نشد.`,
      {
        kind: classifyNetworkError(err),
        via: 'direct',
        host: hostOf(url),
        latencyMs: Math.round(nowMs() - started),
        httpStatus: 0,
        detail: [(err && err.message) || String(err), err && err.cause && err.cause.message].filter(Boolean).join(' — '),
      }
    );
  }
}

/**
 * اجرای درخواست از مسیر جایگزین (سرور مدرسه).
 * بدنه: { url, method, headers, bodyBase64 } — امضا: HMAC-SHA256 روی
 * «timestamp.payload» با RUBINO_UPSTREAM_TOKEN.
 */
async function relayFetch(config, url, init, timeoutMs, deadlineMs = null) {
  const started = nowMs();
  const headers = relayHeaders(init && init.headers);
  let bodyBytes;
  try {
    bodyBytes = await bodyToBytes(init && init.body);
  } catch (err) {
    throw err instanceof TransportError
      ? err
      : new TransportError('آماده‌سازی بدنه برای مسیر جایگزین ناموفق بود.', { kind: 'relay', via: 'relay', host: config.host });
  }
  const payload = JSON.stringify({
    url,
    method: String((init && init.method) || 'GET').toUpperCase(),
    headers,
    bodyBase64: bodyBytes && bodyBytes.byteLength ? toBase64(bodyBytes) : '',
  });
  const timestamp = String(Date.now());
  const signature = await hmacBase64(config.token, `${timestamp}.${payload}`);

  // سربار رفت‌وبرگشت رله در تایم‌اوت لحاظ می‌شود، ولی هرگز از مهلت نهایی کل
  // درخواست (که سکوی Cloudflare را به ۵۰۲ مبهم می‌رساند) عبور نمی‌کند.
  const relayTimeout = effectiveTimeout(
    Math.max(RELAY_MIN_TIMEOUT_MS, timeoutMs) + RELAY_OVERHEAD_MS,
    deadlineMs,
    RELAY_MIN_TIMEOUT_MS,
    'relay'
  );

  let res;
  try {
    res = await fetch(config.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'drhafezi-rubino-relay-client/1',
        'X-Relay-Timestamp': timestamp,
        'X-Relay-Signature': signature,
      },
      body: payload,
      redirect: 'error',
      signal: AbortSignal.timeout(relayTimeout),
    });
  } catch (err) {
    throw new TransportError('مسیر جایگزین (سرور مدرسه) پاسخ نداد.', {
      kind: 'relay',
      via: 'relay',
      host: config.host,
      latencyMs: Math.round(nowMs() - started),
      detail: (err && err.message) || String(err),
    });
  }

  let text;
  try {
    text = await res.text();
  } catch {
    throw new TransportError('خواندن پاسخ مسیر جایگزین ناموفق بود.', {
      kind: 'relay',
      via: 'relay',
      host: config.host,
      latencyMs: Math.round(nowMs() - started),
    });
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new TransportError('پاسخ مسیر جایگزین قابل خواندن نبود (باید JSON باشد).', {
      kind: 'relay',
      via: 'relay',
      host: config.host,
      httpStatus: res.status,
      latencyMs: Math.round(nowMs() - started),
    });
  }
  if (!res.ok || data.error) {
    throw new TransportError(
      `مسیر جایگزین خطا داد${data.error ? `: ${data.error}` : ` (HTTP ${res.status})`}.`,
      {
        kind: 'relay',
        via: 'relay',
        host: config.host,
        httpStatus: res.status,
        latencyMs: Math.round(nowMs() - started),
      }
    );
  }

  let bytes;
  try {
    bytes = data.bodyBase64 ? fromBase64(data.bodyBase64) : new Uint8Array(0);
  } catch {
    throw new TransportError('بدنهٔ پاسخ مسیر جایگزین معتبر نبود.', {
      kind: 'relay',
      via: 'relay',
      host: config.host,
      httpStatus: res.status,
    });
  }
  const responseHeaders = new Headers({ 'Content-Type': (data.headers && data.headers['content-type']) || 'application/json' });
  return new Response(bytes, { status: Number(data.status) || 200, headers: responseHeaders });
}

/**
 * درخواست با انتخاب خودکار مسیر.
 *   via: 'auto' | 'direct' | 'relay'
 * در حالت auto: اگر رله فقط-رله تنظیم شده باشد همه‌چیز از رله می‌رود؛ وگرنه
 * اول مستقیم تلاش می‌شود و در صورت خطای شبکه (نه خطای پروتکل) رله امتحان می‌شود.
 */
export async function rubikaFetchDetailed(env, url, init = {}, { timeoutMs = 15000, via = 'auto', deadlineMs = null } = {}) {
  const cfg = upstreamConfig(env);
  const started = nowMs();
  const host = hostOf(url);

  if (via !== 'direct' && cfg.ready && (cfg.mode === 'only' || via === 'relay')) {
    const response = await relayFetch(cfg, url, init, timeoutMs, deadlineMs);
    return { response, via: 'relay', host, latencyMs: Math.round(nowMs() - started) };
  }

  try {
    const response = await directFetch(url, init, timeoutMs, deadlineMs);
    return { response, via: 'direct', host, latencyMs: Math.round(nowMs() - started) };
  } catch (err) {
    if (via === 'direct' || !cfg.ready) throw err;
    const response = await relayFetch(cfg, url, init, timeoutMs, deadlineMs);
    return { response, via: 'relay', host, latencyMs: Math.round(nowMs() - started) };
  }
}

/** نسخهٔ سادهٔ rubikaFetchDetailed که فقط Response برمی‌گرداند. */
export async function rubikaFetch(env, url, init = {}, options = {}) {
  return (await rubikaFetchDetailed(env, url, init, options)).response;
}

export const RELAY_DEFAULTS = {
  timeoutMs: RELAY_TIMEOUT_MS,
  headerAllowlist: RELAY_HEADER_ALLOWLIST,
  tokenMinLength: TOKEN_MIN_LENGTH,
};
