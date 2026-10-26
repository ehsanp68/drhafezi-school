// ─────────────────────────────────────────────────────────────────────────────
// lib/rubino/crypto.js — رمزنگاری پروتکل روبیکا با Web Crypto (مخصوص Cloudflare)
//
// همان الگوریتم رسمی نسخهٔ ۶: کلید AES-256-CBC از «auth» ساخته می‌شود و
// درخواست‌ها با کلید خصوصی RSA (PKCS#1 v1.5 + SHA-256) امضا می‌شوند.
// کلید خصوصی به‌صورت PKCS#8 ذخیره می‌شود تا در Web Crypto قابل import باشد.
// ─────────────────────────────────────────────────────────────────────────────

export const enc = new TextEncoder();
export const dec = new TextDecoder();

export function utf8(text) {
  return enc.encode(text);
}

export function fromUtf8(bytes) {
  return dec.decode(bytes);
}

/** ArrayBuffer → base64 (بدون شکستن خط) */
export function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

export function fromBase64(b64) {
  const clean = String(b64).replace(/[-_]/g, (c) => (c === '-' ? '+' : '/')).replace(/\s/g, '');
  const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// ── الگوریتم‌های رشته‌ای روبیکا ──────────────────────────────────────────────
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = LOWER.toUpperCase();
const DIGITS = '0123456789';

export function randomString(len, chars = LOWER + UPPER + DIGITS + '-_') {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let out = '';
  for (let i = 0; i < len; i++) out += chars[bytes[i] % chars.length];
  return out;
}

/** تغییر «نوع» رشتهٔ auth — همان تابع رسمی کلاینت روبیکا */
export function changeAuthType(input) {
  let out = '';
  for (const ch of String(input)) {
    if (LOWER.includes(ch)) out += String.fromCharCode(((((32 - (ch.charCodeAt(0) - 97)) % 26) + 26) % 26) + 97);
    else if (UPPER.includes(ch)) out += String.fromCharCode(((((29 - (ch.charCodeAt(0) - 65)) % 26) + 26) % 26) + 65);
    else if (DIGITS.includes(ch)) out += String.fromCharCode(((((13 - (ch.charCodeAt(0) - 48)) % 10) + 10) % 10) + 48);
    else out += ch;
  }
  return out;
}

/** کلید ۳۲ کاراکتری AES از رشتهٔ auth یا tmp */
export function secretKeyString(auth) {
  const e = String(auth);
  const t = e.slice(0, 8);
  const i = e.slice(8, 16);
  const n = e.slice(16, 24) + t + e.slice(24, 32) + i;
  let out = '';
  for (const ch of n) {
    if (ch >= '0' && ch <= '9') out += String.fromCharCode(((ch.charCodeAt(0) - 48 + 5) % 10) + 48);
    else if (ch >= 'a' && ch <= 'z') out += String.fromCharCode(((ch.charCodeAt(0) - 97 + 9) % 26) + 97);
    else out += ch;
  }
  return out;
}

const ZERO_IV = new Uint8Array(16);

async function aesKey(auth) {
  const raw = utf8(secretKeyString(auth));
  if (raw.length !== 32) throw new Error('کلید AES نامعتبر است (طول auth باید ۳۲ باشد).');
  return crypto.subtle.importKey('raw', raw, { name: 'AES-CBC' }, false, ['encrypt', 'decrypt']);
}

// ── AES-256-CBC ─────────────────────────────────────────────────────────────
// نکته: Web Crypto خودش PKCS#7 را اضافه/حذف می‌کند؛ پس با پیاده‌سازی رسمی یکی است.
export async function aesEncrypt(auth, text) {
  const key = await aesKey(auth);
  const cipher = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: ZERO_IV }, key, utf8(text));
  return toBase64(cipher);
}

export async function aesDecrypt(auth, dataB64) {
  const key = await aesKey(auth);
  const plain = await crypto.subtle.decrypt({ name: 'AES-CBC', iv: ZERO_IV }, key, fromBase64(dataB64));
  return fromUtf8(plain);
}

// ── RSA ─────────────────────────────────────────────────────────────────────
const PEM_WRAP = 64;
function pemEncode(label, derBase64) {
  const lines = [];
  for (let i = 0; i < derBase64.length; i += PEM_WRAP) lines.push(derBase64.slice(i, i + PEM_WRAP));
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`;
}

function pemDecode(pem) {
  return pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
}

/**
 * ساخت جفت‌کلید RSA برای ورود.
 * - publicKeyParam: همان چیزی که در متد signIn به روبیکا می‌رود
 *   (base64 از متن PEM کلید عمومی، سپس changeAuthType)
 * - privatePkcs8: برای ذخیره (قابل import در Web Crypto)
 */
export async function generateLoginKeyPair() {
  const sizes = [1024, 2048];
  let pair = null;
  let lastError = null;
  for (const modulusLength of sizes) {
    try {
      pair = await crypto.subtle.generateKey(
        {
          name: 'RSA-OAEP',
          modulusLength,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: 'SHA-1',
        },
        true,
        ['encrypt', 'decrypt']
      );
      break;
    } catch (err) {
      lastError = err;
    }
  }
  if (!pair) throw lastError || new Error('ساخت کلید RSA ناموفق بود.');

  const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const publicPem = pemEncode('PUBLIC KEY', toBase64(spki));
  const publicKeyParam = changeAuthType(toBase64(utf8(publicPem)));

  return {
    publicKeyParam,
    privatePkcs8: toBase64(pkcs8),
    oaepPrivateKey: pair.privateKey,
  };
}

/** کلید خصوصی ذخیره‌شده (PKCS#8 base64) → کلید امضا */
export async function importSignKey(privatePkcs8) {
  return crypto.subtle.importKey(
    'pkcs8',
    fromBase64(privatePkcs8),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

/** کلید خصوصی ذخیره‌شده → کلید رمزگشایی OAEP (برای حالت بازیابی، کمتر لازم است) */
export async function importOaepPrivateKey(privatePkcs8, hash = 'SHA-1') {
  return crypto.subtle.importKey('pkcs8', fromBase64(privatePkcs8), { name: 'RSA-OAEP', hash }, false, ['decrypt']);
}

export async function rsaSign(privatePkcs8, dataText) {
  const key = await importSignKey(privatePkcs8);
  const signature = await crypto.subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, key, utf8(dataText));
  return toBase64(signature);
}

/** رمزگشایی «auth» که سرور با کلید عمومی ما رمز کرده است */
export async function rsaOaepDecrypt(privateKey, dataB64) {
  const bytes = fromBase64(dataB64);
  for (const hash of ['SHA-1', 'SHA-256']) {
    try {
      const key = privateKey.algorithm?.hash?.name === hash
        ? privateKey
        : await importOaepPrivateKey(toBase64(await crypto.subtle.exportKey('pkcs8', privateKey)), hash);
      const plain = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, key, bytes);
      return fromUtf8(plain);
    } catch {
      /* با هش بعدی امتحان می‌کنیم */
    }
  }
  throw new Error('رمزگشایی کلید ورود (OAEP) ناموفق بود.');
}

// ── توکن ورود پنل (بدون دیتابیس، قابل بازبینی روی سرور) ────────────────────
export async function hmacBase64(secret, text) {
  const key = await crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return toBase64(await crypto.subtle.sign('HMAC', key, utf8(text)));
}

export function constantTimeEqual(a, b) {
  const x = utf8(String(a));
  const y = utf8(String(b));
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// ── پشتیبانی از کلید خصوصی PEM قدیمی (PKCS#1) ───────────────────────────────
// ابزارهای غیررسمی روبیکا کلید را به‌صورت «BEGIN RSA PRIVATE KEY» (PKCS#1) می‌دهند،
// ولی Web Crypto فقط PKCS#8 می‌شناسد؛ پس پوشش استاندارد را دستی می‌سازیم.
function derLen(n) {
  if (n < 0x80) return [n];
  const bytes = [];
  let value = n;
  while (value > 0) {
    bytes.unshift(value & 0xff);
    value >>= 8;
  }
  return [0x80 | bytes.length, ...bytes];
}

function derWrap(tag, content) {
  return [tag, ...derLen(content.length), ...content];
}

const RSA_ALGORITHM_ID = [0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00];

function pkcs1ToPkcs8(pkcs1Der) {
  const version = [0x02, 0x01, 0x00];
  const octet = derWrap(0x04, Array.from(pkcs1Der));
  return derWrap(0x30, [...version, ...RSA_ALGORITHM_ID, ...octet]);
}

/**
 * هر شکلی از کلید خصوصی را به base64 استاندارد PKCS#8 تبدیل می‌کند:
 * PEM (PKCS#1 یا PKCS#8) یا base64 خالص.
 */
export function normalizePrivateKeyToPkcs8(input) {
  const text = String(input || '').trim();
  if (!text) throw new Error('کلید خصوصی خالی است.');
  if (text.includes('BEGIN RSA PRIVATE KEY')) {
    const der = fromBase64(pemDecode(text));
    return toBase64(new Uint8Array(pkcs1ToPkcs8(der)));
  }
  if (text.includes('BEGIN PRIVATE KEY')) {
    return toBase64(fromBase64(pemDecode(text)));
  }
  return toBase64(fromBase64(text));
}
