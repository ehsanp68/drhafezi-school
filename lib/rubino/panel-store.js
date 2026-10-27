// ─────────────────────────────────────────────────────────────────────────────
// نگهداری نشست روبینو و توکن پنل در Cloudflare KV.
// auth و کلید خصوصی معادل دسترسی کامل به حساب‌اند؛ نشست‌ها و دادهٔ موقت ورود
// پیش از ذخیره با AES-GCM رمز می‌شوند.
// ─────────────────────────────────────────────────────────────────────────────
import { constantTimeEqual, fromBase64, fromUtf8, hmacBase64, toBase64, utf8 } from './crypto.js';

const SESSION_KEY = 'rubino:session';
const KV_BINDING = 'RUBINO_KV';
// v1: کلید AES = SHA-256(secret) — فقط برای خواندن/مهاجرت داده‌های قبلی.
const ENCRYPTED_V1_PREFIX = 'rubino:encrypted:v1:';
// v2: کلید AES از PBKDF2 ‏(۱۰۰ هزار تکرار) — فقط برای خواندن/مهاجرت داده‌های قبلی.
const ENCRYPTED_V2_PREFIX = 'rubino:encrypted:v2:';
// v3: همان PBKDF2 با ۲۵ هزار تکرار. روی پلن رایگان Cloudflare سقف CPU هر
// درخواست فقط ۱۰ میلی‌ثانیه است و ۱۰۰ هزار تکرار (~۲۰ms) خودش باعث خطای ۱۱۰۲
// و ۵۰۲ صفحهٔ عمومی می‌شد؛ ۲۵ هزار تکرار (~۵ms) با حاشیه امن جا می‌شود و چون
// SESSION_SECRET یک راز تصادفی بلند است، قدرت رمزنگاری کافی دارد.
const ENCRYPTED_V3_PREFIX = 'rubino:encrypted:v3:';
const ENCRYPTED_PREFIX = ENCRYPTED_V3_PREFIX;
const STORAGE_AAD = utf8('drhafezi-rubino-kv-v1');
// Cloudflare Workers در PBKDF2 حداکثر ۱۰۰٬۰۰۰ تکرار را پشتیبانی می‌کند.
const PBKDF2_ITERATIONS_V2 = 100_000;
const PBKDF2_ITERATIONS = 25_000;
const STORAGE_SALT_V3 = 'drhafezi-rubino-storage|v3';
const STORAGE_SALT_V2 = 'drhafezi-rubino-storage|v2';
const TOKEN_SALT_V3 = 'drhafezi-rubino-token|v3';

// ── کش درون‌ایزولت کلیدهای مشتق‌شده ─────────────────────────────────────────
// PBKDF2 گران‌ترین بخش CPU هر درخواست بود؛ اما خروجی تا وقتی SESSION_SECRET
// عوض نشده ثابت است. ایزولت‌های Workers بین درخواست‌ها بازاستفاده می‌شوند، پس
// کلید/راز توکن را یک‌بار مشتق و در حافظهٔ همان ایزولت نگه می‌داریم.
const derivedKeyCache = new Map();
const tokenSecretCache = new Map();
const KEY_CACHE_MAX = 8;

function cacheGet(map, key) {
  if (!map.has(key)) return undefined;
  const value = map.get(key);
  // تازه‌سازی ترتیب استفاده (LRU ساده)
  map.delete(key);
  map.set(key, value);
  return value;
}

function cacheSet(map, key, value) {
  if (map.size >= KEY_CACHE_MAX) map.delete(map.keys().next().value);
  map.set(key, value);
}

export class SessionStoreError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SessionStoreError';
  }
}

export function kv(env) {
  return env && env[KV_BINDING] ? env[KV_BINDING] : null;
}

export function storeReady(env) {
  return Boolean(kv(env));
}

export function sessionEncryptionReady(env) {
  return Boolean(String((env && env.SESSION_SECRET) || '').trim());
}

/**
 * برآورد تقریبی قدرت SESSION_SECRET — فقط دسته‌بندی برمی‌گرداند، هرگز خود مقدار را.
 * «weak» یعنی کوتاه/ساده است؛ پنل را قفل نمی‌کنیم (چون PBKDF2 هزینهٔ حدس را بالا
 * می‌برد) ولی در health و رابط کاربری هشدار می‌دهیم تا مدیر آن را تصادفی و بلند کند.
 */
export function sessionSecretStrength(env) {
  const secret = String((env && env.SESSION_SECRET) || '').trim();
  if (!secret) return 'missing';
  const chars = [...secret];
  const length = chars.length;
  const unique = new Set(chars).size;
  let classes = 0;
  if (/[a-z]/.test(secret)) classes += 1;
  if (/[A-Z]/.test(secret)) classes += 1;
  if (/[0-9]/.test(secret)) classes += 1;
  if (/[^a-zA-Z0-9]/.test(secret)) classes += 1;
  if (length >= 32 && unique >= 10) return 'ok';
  if (length >= 24 && classes >= 2 && unique >= 10) return 'ok';
  if (length >= 16 && classes >= 3 && unique >= 10) return 'ok';
  return 'weak';
}

function encryptionSecret(env) {
  const configured = String((env && env.SESSION_SECRET) || '').trim();
  if (!configured) {
    throw new SessionStoreError('برای ذخیرهٔ امن اطلاعات ورود، متغیر SESSION_SECRET را در Cloudflare تنظیم کنید.');
  }
  return configured;
}

/**
 * کلید AES-GCM مشتق از PBKDF2، با کش درون‌ایزولت.
 * خروجی تا عوض‌نشدن SESSION_SECRET ثابت است؛ پس مشتق دوباره فقط CPU را
 * هدر می‌دهد (و در پلن رایگان می‌تواند از سقف ۱۰ms عبور کند).
 */
async function storageKey(env, saltText, iterations) {
  const secret = encryptionSecret(env);
  const cacheKey = `${iterations}|${saltText}|${secret}`;
  const hit = cacheGet(derivedKeyCache, cacheKey);
  if (hit) return hit;
  const base = await crypto.subtle.importKey('raw', utf8(secret), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: utf8(saltText), iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  cacheSet(derivedKeyCache, cacheKey, key);
  return key;
}

/** کلید v3 (پیش‌فرض نوشتن): AES-GCM از PBKDF2 با ۲۵ هزار تکرار */
async function encryptionKey(env) {
  return storageKey(env, STORAGE_SALT_V3, PBKDF2_ITERATIONS);
}

/** کلید v2 (قدیمی، ۱۰۰ هزار تکرار) — فقط برای خواندن/مهاجرت داده‌های قبلی. */
async function encryptionKeyV2(env) {
  return storageKey(env, STORAGE_SALT_V2, PBKDF2_ITERATIONS_V2);
}

/** کلید v1 (قدیمی): SHA-256 خام — فقط برای خواندن دادهٔ قبل از ارتقا */
async function legacyEncryptionKey(env) {
  const source = utf8(`drhafezi-rubino-storage|${encryptionSecret(env)}`);
  const digest = await crypto.subtle.digest('SHA-256', source);
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function encryptJson(env, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: STORAGE_AAD },
    await encryptionKey(env),
    utf8(JSON.stringify(value))
  );
  return `${ENCRYPTED_PREFIX}${toBase64(iv)}.${toBase64(encrypted)}`;
}

async function decryptJson(env, value) {
  let prefix;
  if (value.startsWith(ENCRYPTED_V3_PREFIX)) prefix = ENCRYPTED_V3_PREFIX;
  else if (value.startsWith(ENCRYPTED_V2_PREFIX)) prefix = ENCRYPTED_V2_PREFIX;
  else if (value.startsWith(ENCRYPTED_V1_PREFIX)) prefix = ENCRYPTED_V1_PREFIX;
  else throw new SessionStoreError('ساختار نشست رمزنگاری‌شده معتبر نیست.');

  const [ivText, ciphertextText] = value.slice(prefix.length).split('.');
  if (!ivText || !ciphertextText) throw new SessionStoreError('دادهٔ رمزنگاری‌شدهٔ نشست ناقص است.');
  try {
    const key =
      prefix === ENCRYPTED_V3_PREFIX
        ? await encryptionKey(env)
        : prefix === ENCRYPTED_V2_PREFIX
          ? await encryptionKeyV2(env)
          : await legacyEncryptionKey(env);
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(ivText), additionalData: STORAGE_AAD },
      key,
      fromBase64(ciphertextText)
    );
    return { value: JSON.parse(fromUtf8(plaintext)), legacy: prefix !== ENCRYPTED_V3_PREFIX };
  } catch {
    throw new SessionStoreError(
      'نشست ذخیره‌شده باز نشد؛ SESSION_SECRET را بررسی کنید. اگر این رمز عوض شده، کلید rubino:session را از KV پاک و دوباره وصل شوید.'
    );
  }
}

async function readStoredJson(env, store, key) {
  const raw = await store.get(key);
  if (raw == null || raw === '') return null;
  if (
    typeof raw === 'string' &&
    (raw.startsWith(ENCRYPTED_V3_PREFIX) || raw.startsWith(ENCRYPTED_V2_PREFIX) || raw.startsWith(ENCRYPTED_V1_PREFIX))
  ) {
    const result = await decryptJson(env, raw);
    // دادهٔ v1/v2 در اولین خواندن خودکار به v3 منتقل می‌شود (بدون قفل‌شدن نشست).
    if (result.legacy && sessionEncryptionReady(env)) await store.put(key, await encryptJson(env, result.value));
    return result;
  }

  // مهاجرت خودکار نشست‌هایی که نسخهٔ قدیمی به‌شکل JSON بدون رمز ذخیره کرده بود.
  try {
    const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!value || typeof value !== 'object') return null;
    // نشست‌های قدیمی تا زمان تعریف SECRET قابل خواندن‌اند؛ پس از تعریف آن
    // همان داده در اولین خواندن خودکار به AES-GCM منتقل می‌شود.
    if (sessionEncryptionReady(env)) await store.put(key, await encryptJson(env, value));
    return { value, legacy: true };
  } catch (err) {
    if (err instanceof SessionStoreError) throw err;
    throw new SessionStoreError('خواندن اطلاعات نشست از RUBINO_KV ناموفق بود.');
  }
}

export async function readSession(env) {
  const store = kv(env);
  if (!store) return null;
  const result = await readStoredJson(env, store, SESSION_KEY);
  return result?.value || null;
}

export async function saveSession(env, session) {
  const store = kv(env);
  if (!store) throw new Error('فضای ذخیره‌سازی امن (RUBINO_KV) وصل نیست.');
  const data = { ...session, updatedAt: new Date().toISOString() };
  await store.put(SESSION_KEY, await encryptJson(env, data));
  return data;
}

export async function clearSession(env) {
  const store = kv(env);
  if (store) await store.delete(SESSION_KEY);
}

/** challenge ورود با کد پیامکی؛ فقط شناسهٔ تصادفی آن به مرورگر داده می‌شود. */
export async function savePendingLogin(env, challengeId, payload) {
  const store = kv(env);
  if (!store) throw new Error('فضای ذخیره‌سازی امن (RUBINO_KV) وصل نیست.');
  await store.put(`rubino:pending:${challengeId}`, await encryptJson(env, payload), { expirationTtl: 600 });
}

export async function readPendingLogin(env, challengeId) {
  const store = kv(env);
  if (!store) return null;
  const result = await readStoredJson(env, store, `rubino:pending:${challengeId}`);
  return result?.value || null;
}

export async function clearPendingLogin(env, challengeId) {
  const store = kv(env);
  if (store && challengeId) await store.delete(`rubino:pending:${challengeId}`);
}

// ── رمز ورود پنل روبینو ───────────────────────────────────────────────────
// رمز مستقل: RUBINO_PANEL_PASSWORD؛ در نبود آن PANEL_PASSWORD + پسوند ثابت.
export const PASSWORD_SUFFIX = '-rubino';

export function resolvePanelPassword(env) {
  const dedicated = String((env && env.RUBINO_PANEL_PASSWORD) || '').trim();
  if (dedicated) return { password: dedicated, source: 'dedicated' };

  const shared = String((env && env.PANEL_PASSWORD) || '').trim();
  if (shared) return { password: shared + PASSWORD_SUFFIX, source: 'derived' };

  return { password: '', source: 'missing' };
}

export function panelPasswordInfo(env) {
  const { password, source } = resolvePanelPassword(env);
  return {
    source,
    ready: Boolean(password),
    hint:
      source === 'dedicated'
        ? 'رمز مستقل پنل روبینو (RUBINO_PANEL_PASSWORD) تنظیم شده است.'
        : source === 'derived'
          ? 'رمز مستقل تعریف نشده؛ رمز فعلی «PANEL_PASSWORD + -rubino» است. برای رمز جدا، RUBINO_PANEL_PASSWORD را بگذارید.'
          : 'هیچ رمزی تنظیم نشده است؛ RUBINO_PANEL_PASSWORD را در تنظیمات Cloudflare اضافه کنید.',
  };
}

// ── توکن ورود پنل ──────────────────────────────────────────────────────────
// کلید امضای توکن هم از PBKDF2 می‌آید (salt جدا از کلید ذخیره‌سازی) تا حدس
// آفلاین کلید از روی یک توکنِ قبلی گران شود. پس تغییر SESSION_SECRET همهٔ
// توکن‌های قبلی را باطل می‌کند و مدیر باید یک‌بار دوباره وارد شود — همین درست است.
async function tokenSecret(env) {
  const dedicatedSecret = String((env && env.SESSION_SECRET) || '').trim();
  const base = dedicatedSecret || resolvePanelPassword(env).password;
  const hit = cacheGet(tokenSecretCache, base);
  if (hit) return hit;
  const material = await crypto.subtle.importKey('raw', utf8(base), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: utf8(TOKEN_SALT_V3), iterations: PBKDF2_ITERATIONS },
    material,
    256
  );
  const secret = `rubino-panel|${toBase64(bits)}`;
  cacheSet(tokenSecretCache, base, secret);
  return secret;
}

export async function signPanelToken(env, hours = 12) {
  const payload = { scope: 'panel', exp: Date.now() + hours * 3600 * 1000 };
  const body = toBase64(utf8(JSON.stringify(payload)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const mac = (await hmacBase64(await tokenSecret(env), body)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${body}.${mac}`;
}

export async function verifyPanelToken(env, token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expected = (await hmacBase64(await tokenSecret(env), body)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  if (!constantTimeEqual(mac, expected)) return null;
  try {
    const json = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/')));
    if (!json.exp || json.exp < Date.now()) return null;
    return json;
  } catch {
    return null;
  }
}

export function checkPanelPassword(env, password) {
  const expected = resolvePanelPassword(env).password;
  if (!expected) return false;
  return constantTimeEqual(String(password || ''), expected);
}
