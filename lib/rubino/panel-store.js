// ─────────────────────────────────────────────────────────────────────────────
// lib/rubino/panel-store.js — نشست حساب روبینو و توکن ورود پنل (روی Cloudflare)
//
// جای فایل session.json (نسخهٔ Node) اینجا از فضای KV استفاده می‌شود:
//   R2/KV binding با نام RUBINO_KV → کلید «rubino:session»
//
// چرا KV و نه GitHub؟ توکن ورود روبینو (auth + کلید خصوصی) معادل رمز حساب است؛
// اگر داخل مخزن عمومی گیت‌هاب ذخیره شود، همه می‌توانند پیج را کنترل کنند.
// ─────────────────────────────────────────────────────────────────────────────
import { constantTimeEqual, hmacBase64, toBase64 } from './crypto.js';

const SESSION_KEY = 'rubino:session';
const KV_BINDING = 'RUBINO_KV';

export function kv(env) {
  return env && env[KV_BINDING] ? env[KV_BINDING] : null;
}

export function storeReady(env) {
  return Boolean(kv(env));
}

export async function readSession(env) {
  const store = kv(env);
  if (!store) return null;
  const data = await store.get(SESSION_KEY, 'json');
  if (!data || typeof data !== 'object') return null;
  return data;
}

export async function saveSession(env, session) {
  const store = kv(env);
  if (!store) throw new Error('فضای ذخیره‌سازی امن (RUBINO_KV) وصل نیست.');
  const data = { ...session, updatedAt: new Date().toISOString() };
  await store.put(SESSION_KEY, JSON.stringify(data));
  return data;
}

export async function clearSession(env) {
  const store = kv(env);
  if (store) await store.delete(SESSION_KEY);
}

/** اطلاعات ورود موقت (بین «ارسال کد» و «تأیید کد») با عمر کوتاه */
export async function savePendingLogin(env, tmp, payload) {
  const store = kv(env);
  if (!store) return;
  await store.put(`rubino:pending:${tmp}`, JSON.stringify(payload), { expirationTtl: 600 });
}

export async function readPendingLogin(env, tmp) {
  const store = kv(env);
  if (!store) return null;
  return store.get(`rubino:pending:${tmp}`, 'json');
}

// ── رمز ورود پنل روبینو ───────────────────────────────────────────────────
// PANEL_PASSWORD مال پنل مدیریت سایت است و نباید با پنل روبینو قاطی شود.
// رمز مستقل پنل روبینو: RUBINO_PANEL_PASSWORD
// اگر این متغیر تعریف نشده باشد، برای راحتی «PANEL_PASSWORD + -rubino» پذیرفته
// می‌شود (یعنی رمز پنل سایت + پسوند rubino) و پنل هم همین را اعلام می‌کند.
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
    // طول رمز را لو نمی‌دهیم؛ فقط شکل کلی وضعیت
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
  const body = toBase64(new TextEncoder().encode(JSON.stringify(payload)))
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
