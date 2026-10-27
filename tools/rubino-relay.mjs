#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// tools/rubino-relay.mjs — مسیر جایگزین امن روبیکا از سرور ایرانیِ مدرسه
//
// چرا؟ اگر خروجی سرورهای Cloudflare به روبیکا بسته باشد، پنل نمی‌تواند مستقیم
// به مراکز داده وصل شود. این سرور کوچک روی سرور خود مدرسه (که به روبیکا دسترسی
// دارد) اجرا می‌شود و درخواست‌های امضاشدهٔ پنل را به روبیکا می‌رساند.
//
// این «پراکسی عمومی» نیست:
//   • فقط با توکن مشترک و امضای HMAC-SHA256 کار می‌کند،
//   • timestamp هر درخواست باید تازه باشد (ضد تکرار)،
//   • فقط میزبان‌های iranlms.ir و rubika.ir (قابل تنظیم) را می‌پذیرد،
//   • فقط هدرهای لازم پروتکل روبیکا را منتقل می‌کند،
//   • حجم درخواست و پاسخ سقف دارد و لاگ آن هیچ توکن/بدنه‌ای را ثبت نمی‌کند.
//
// اجرا:
//   RELAY_TOKEN="$(openssl rand -base64 48)" node tools/rubino-relay.mjs
//
// متغیرها:
//   RELAY_TOKEN                 (الزامی، حداقل ۳۲ نویسه) همان مقدار RUBINO_UPSTREAM_TOKEN در Cloudflare
//   RELAY_PORT                  پیش‌فرض 8788
//   RELAY_HOST                  پیش‌فرض 0.0.0.0 (پشت nginx/Caddy بگذارید)
//   RELAY_PATH                  پیش‌فرض /relay
//   RELAY_ALLOWED_HOSTS         پیش‌فرض iranlms.ir,rubika.ir
//   RELAY_MAX_BYTES             پیش‌فرض 8388608 (۸ مگابایت)
//   RELAY_MAX_RESPONSE_BYTES    پیش‌فرض 8388608
//   RELAY_MAX_SKEW_MS           پیش‌فرض 90000
//   RELAY_UPSTREAM_TIMEOUT_MS   پیش‌فرض 125000
//   RELAY_TLS_CERT / RELAY_TLS_KEY  اختیاری؛ اگر هر دو داده شوند، خود سرور https می‌شود.
//   RELAY_ALLOW_HTTP_TARGETS=1  فقط برای آزمایش محلی؛ در تولید روشن نکنید.
// ─────────────────────────────────────────────────────────────────────────────
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

export const VERSION = '1.0.0';
const RELAY_NAME = 'drhafezi-rubino-relay';
const TOKEN_MIN_LENGTH = 32;

const HEADER_ALLOWLIST = new Set([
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
]);

function intFromEnv(env, key, fallback, min, max) {
  const value = Number(env[key]);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function configFromEnv(env = process.env) {
  return {
    token: String(env.RELAY_TOKEN || '').trim(),
    port: intFromEnv(env, 'RELAY_PORT', 8788, 1, 65535),
    host: String(env.RELAY_HOST || '0.0.0.0').trim(),
    path: String(env.RELAY_PATH || '/relay').trim() || '/relay',
    allowedHosts: String(env.RELAY_ALLOWED_HOSTS || 'iranlms.ir,rubika.ir')
      .split(',')
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean),
    maxBytes: intFromEnv(env, 'RELAY_MAX_BYTES', 8 * 1024 * 1024, 1024, 64 * 1024 * 1024),
    maxResponseBytes: intFromEnv(env, 'RELAY_MAX_RESPONSE_BYTES', 8 * 1024 * 1024, 1024, 64 * 1024 * 1024),
    maxSkewMs: intFromEnv(env, 'RELAY_MAX_SKEW_MS', 90_000, 5_000, 15 * 60_000),
    upstreamTimeoutMs: intFromEnv(env, 'RELAY_UPSTREAM_TIMEOUT_MS', 125_000, 5_000, 10 * 60_000),
    tlsCert: env.RELAY_TLS_CERT ? String(env.RELAY_TLS_CERT) : null,
    tlsKey: env.RELAY_TLS_KEY ? String(env.RELAY_TLS_KEY) : null,
    // فقط برای آزمایش محلی: اجازهٔ مقصد http (در تولید هرگز روشن نکنید).
    allowInsecureTargets: env.RELAY_ALLOW_HTTP_TARGETS === '1',
    quiet: env.RELAY_QUIET === '1',
  };
}

function log(config, line) {
  if (config.quiet) return;
  console.log(`[rubino-relay ${new Date().toISOString()}] ${line}`);
}

function hostOf(url) {
  try {
    return new URL(String(url)).host;
  } catch {
    return String(url || '');
  }
}

export function validateTarget(rawUrl, allowedHosts, allowInsecure = false) {
  let url;
  try {
    url = new URL(String(rawUrl || ''));
  } catch {
    return { error: 'نشانی مقصد معتبر نیست.' };
  }
  if (url.protocol !== 'https:' && !(allowInsecure && url.protocol === 'http:')) {
    return { error: 'فقط مقصد https مجاز است.' };
  }
  if (url.username || url.password) return { error: 'نشانی مقصد نباید نام کاربری/رمز داشته باشد.' };
  // در حالت عادی فقط پورت 443؛ حالت آزمایشی محلی اجازهٔ پورت دیگر می‌دهد.
  if (!allowInsecure && url.port && url.port !== '443') return { error: 'پورت مقصد مجاز نیست.' };
  const host = url.hostname.toLowerCase();
  const allowed = allowedHosts.some((domain) => host === domain || host.endsWith(`.${domain}`));
  if (!allowed) return { error: `میزبان مقصد مجاز نیست (${host}).` };
  return { url };
}

export function verifySignature({ token, maxSkewMs }, timestamp, signature, rawBody) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || ts <= 0) return { ok: false, error: 'timestamp درخواست نامعتبر است.' };
  if (Math.abs(Date.now() - ts) > maxSkewMs) return { ok: false, error: 'timestamp درخواست قدیمی یا آینده است.' };
  if (!signature) return { ok: false, error: 'امضای درخواست نیامده است.' };
  const expected = crypto.createHmac('sha256', token).update(`${timestamp}.${rawBody}`).digest();
  let given;
  try {
    given = Buffer.from(String(signature), 'base64');
  } catch {
    return { ok: false, error: 'امضای درخواست معتبر نیست.' };
  }
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return { ok: false, error: 'امضای درخواست معتبر نیست.' };
  }
  return { ok: true };
}

function pickHeaders(rawHeaders) {
  const headers = {};
  if (!rawHeaders || typeof rawHeaders !== 'object') return headers;
  for (const [key, value] of Object.entries(rawHeaders)) {
    const name = String(key).toLowerCase();
    if (!HEADER_ALLOWLIST.has(name)) continue;
    if (value === undefined || value === null) continue;
    headers[name] = String(value);
  }
  return headers;
}

function readBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        const err = new Error('حجم بدنهٔ درخواست بیش از حد مجاز است.');
        err.code = 'E_TOO_LARGE';
        req.destroy();
        reject(err);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

async function handleRelay(req, res, config, rawBody) {
  const timestamp = req.headers['x-relay-timestamp'];
  const signature = req.headers['x-relay-signature'];
  const check = verifySignature(config, timestamp, signature, rawBody);
  if (!check.ok) {
    log(config, `401 ${check.error}`);
    return sendJson(res, 401, { error: check.error });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8') || '{}');
  } catch {
    return sendJson(res, 400, { error: 'بدنهٔ درخواست JSON معتبر نیست.' });
  }

  const target = validateTarget(payload.url, config.allowedHosts, config.allowInsecureTargets === true);
  if (target.error) {
    log(config, `400 ${target.error}`);
    return sendJson(res, 400, { error: target.error });
  }

  const method = String(payload.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'POST') {
    return sendJson(res, 400, { error: 'فقط GET و POST مجاز است.' });
  }

  let body;
  if (payload.bodyBase64) {
    try {
      body = Buffer.from(String(payload.bodyBase64), 'base64');
    } catch {
      return sendJson(res, 400, { error: 'بدنهٔ base64 معتبر نیست.' });
    }
    if (body.length > config.maxBytes) {
      return sendJson(res, 413, { error: 'حجم بدنهٔ درخواست بیش از حد مجاز است.' });
    }
  }

  const started = Date.now();
  let upstream;
  try {
    upstream = await fetch(target.url.href, {
      method,
      headers: pickHeaders(payload.headers),
      body: method === 'GET' ? undefined : body,
      redirect: 'error',
      signal: AbortSignal.timeout(config.upstreamTimeoutMs),
    });
  } catch (err) {
    log(config, `502 ${method} ${hostOf(target.url.href)} — ${(err && err.name) || 'error'}`);
    return sendJson(res, 502, {
      error: `دسترسی رله به مقصد برقرار نشد (${(err && err.message) || 'خطای شبکه'}).`,
      target: hostOf(target.url.href),
    });
  }

  const declared = Number(upstream.headers.get('content-length') || 0);
  if (declared && declared > config.maxResponseBytes) {
    return sendJson(res, 502, { error: 'پاسخ مقصد بیش از حد مجاز بود.' });
  }
  let buffer;
  try {
    buffer = Buffer.from(await upstream.arrayBuffer());
  } catch {
    return sendJson(res, 502, { error: 'خواندن پاسخ مقصد ناموفق بود.' });
  }
  if (buffer.length > config.maxResponseBytes) {
    return sendJson(res, 502, { error: 'پاسخ مقصد بیش از حد مجاز بود.' });
  }

  log(config, `${upstream.status} ${method} ${hostOf(target.url.href)} — ${Date.now() - started}ms`);
  return sendJson(res, 200, {
    status: upstream.status,
    headers: { 'content-type': upstream.headers.get('content-type') || 'application/json' },
    bodyBase64: buffer.toString('base64'),
    latencyMs: Date.now() - started,
  });
}

export function createRelayServer(config) {
  const startedAt = Date.now();
  const handler = async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname === '/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        name: RELAY_NAME,
        version: VERSION,
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
        allowedHosts: config.allowedHosts,
        maxBytes: config.maxBytes,
      });
    }
    if (url.pathname !== config.path) return sendJson(res, 404, { error: 'مسیر پیدا نشد.' });
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'فقط POST مجاز است.' });

    let rawBody;
    try {
      // بدنهٔ رله JSON است و بدنهٔ اصلی base64 (≈۱٫۳۳ برابر بزرگ‌تر) داخل آن می‌آید.
      rawBody = await readBody(req, Math.ceil(config.maxBytes * 1.5) + 8192);
    } catch (err) {
      return sendJson(res, err && err.code === 'E_TOO_LARGE' ? 413 : 400, {
        error: (err && err.message) || 'خواندن درخواست ناموفق بود.',
      });
    }
    try {
      await handleRelay(req, res, config, rawBody);
    } catch (err) {
      log(config, `500 ${(err && err.message) || err}`);
      if (!res.headersSent) sendJson(res, 500, { error: 'خطای داخلی رله.' });
    }
  };

  if (config.tlsCert && config.tlsKey) {
    return https.createServer(
      { cert: fs.readFileSync(config.tlsCert), key: fs.readFileSync(config.tlsKey) },
      handler
    );
  }
  return http.createServer(handler);
}

export function startRelay(config = configFromEnv()) {
  if (config.token.length < TOKEN_MIN_LENGTH) {
    console.error(
      `❌ RELAY_TOKEN تنظیم نشده یا کوتاه است (حداقل ${TOKEN_MIN_LENGTH} نویسه).\n` +
        '   نمونهٔ ساخت توکن: openssl rand -base64 48\n' +
        '   همان مقدار را در Cloudflare به‌عنوان RUBINO_UPSTREAM_TOKEN بگذارید.'
    );
    process.exit(1);
  }
  const server = createRelayServer(config);
  server.listen(config.port, config.host, () => {
    const scheme = config.tlsCert && config.tlsKey ? 'https' : 'http';
    log(config, `آماده روی ${scheme}://${config.host}:${config.port}${config.path} (v${VERSION})`);
    log(config, `میزبان‌های مجاز: ${config.allowedHosts.join(', ')}`);
    if (!(config.tlsCert && config.tlsKey)) {
      log(config, 'بدون TLS اجرا شد؛ حتماً پشت nginx/Caddy با https قرار بگیرد.');
    }
  });
  server.on('error', (err) => {
    console.error('[rubino-relay] خطای سرور:', (err && err.message) || err);
    process.exit(1);
  });
  return server;
}

const isMain = (() => {
  try {
    return process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1]);
  } catch {
    return false;
  }
})();

if (isMain) {
  const server = startRelay();
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      console.log(`\n[rubino-relay] ${signal} — خداحافظ.`);
      server.close(() => process.exit(0));
    });
  }
}
