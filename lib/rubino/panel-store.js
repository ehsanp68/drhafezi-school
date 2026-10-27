// ─────────────────────────────────────────────────────────────────────────────
// نگهداری نشست روبینو و توکن پنل در Cloudflare KV.
// auth و کلید خصوصی معادل دسترسی کامل به حساب‌اند؛ نشست‌ها و دادهٔ موقت ورود
// پیش از ذخیره با AES-GCM رمز می‌شوند.
// ─────────────────────────────────────────────────────────────────────────────
import { constantTimeEqual, fromBase64, fromUtf8, hmacBase64, toBase64, utf8 } from './crypto.js';

const SESSION_KEY = 'rubino:session';
const KV_BINDING = 'RUBINO_KV';
const ENCRYPTED_PREFIX = 'rubino:encrypted:v1:';
const STORAGE_AAD = utf8('drhafezi-rubino-kv-v1');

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

function encryptionSecret(env) {
  const configured = String((env && env.SESSION_SECRET) || '').trim();
  if (!configured) {
    throw new SessionStoreError('برای ذخیرهٔ امن اطلاعات ورود، متغیر SESSION_SECRET را در Cloudflare تنظیم کنید.');
  }
  return configured;
}

async function encryptionKey(env) {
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
  if (typeof value !== 'string' || !value.startsWith(ENCRYPTED_PREFIX)) {
    throw new SessionStoreError('ساختار نشست رمزنگاری‌شده معتبر نیست.');
  }
  const [ivText, ciphertextText] = value.slice(ENCRYPTED_PREFIX.length).split('.');
  if (!ivText || !ciphertextText) throw new SessionStoreError('دادهٔ رمزنگاری‌شدهٔ نشست ناقص است.');
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(ivText), additionalData: STORAGE_AAD },
      await encryptionKey(env),
      fromBase64(ciphertextText)
    );
    return JSON.parse(fromUtf8(plaintext));
  } catch {
    throw new SessionStoreError(
      'نشست ذخیره‌شده باز نشد؛ SESSION_SECRET را بررسی کنید. اگر این رمز عوض شده، کلید rubino:session را از KV پاک و دوباره وصل شوید.'
    );
  }
}

async function readStoredJson(env, store, key) {
  const raw = await store.get(key);
  if (raw == null || raw === '') return null;
  if (typeof raw === 'string' && raw.startsWith(ENCRYPTED_PREFIX)) {
    return { value: await decryptJson(env, raw), legacy: false };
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
async function tokenSecret(env) {
  const dedicatedSecret = String((env && env.SESSION_SECRET) || '').trim();
  const base = dedicatedSecret || resolvePanelPassword(env).password;
  return `rubino-panel|${base}|drhafezi`;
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
