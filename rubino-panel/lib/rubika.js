// ─────────────────────────────────────────────────────────────────────────────
// rubika.js — پیاده‌سازی پروتکل روبیکا/روبینو با Node.js (بدون وابستگی سنگین)
// بر پایهٔ رمزنگاری رسمی نسخهٔ ۶ روبیکا: AES-256-CBC + امضای RSA (PKCS#1 v1.5)
//
// این فایل «موتور اتصال» پنل است: ورود با شمارهٔ موبایل و کد پیامکی،
// ساخت امضای درخواست‌ها، و فراخوانی متدهای عمومی روبیکا.
// ─────────────────────────────────────────────────────────────────────────────
import crypto from 'node:crypto';

// ── اطلاعات کلاینت‌ها (همه باید مثل اپ رسمی باشد تا سرور قبول کند) ──────────
export const CLIENTS = {
  web: { app_name: 'Main', app_version: '4.3.3', platform: 'Web', package: 'web.rubika.ir', lang_code: 'fa' },
  android: { app_name: 'Main', app_version: '2.9.8', platform: 'Android', package: 'app.rbmain.a', lang_code: 'fa' },
};

export const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/113.0';

const GET_DC_URL = 'https://getdcmess.iranlms.ir';
export const RUBINO_URL = 'https://rubino12.iranlms.ir/';

// ── کمکی‌ها ────────────────────────────────────────────────────────────────
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = LOWER.toUpperCase();
const DIGITS = '0123456789';
const RAND_CHARS = LOWER + UPPER + DIGITS + '-_';

export function randomString(len, chars = RAND_CHARS) {
  let out = '';
  const bytes = crypto.randomBytes(len);
  for (let i = 0; i < len; i++) out += chars[bytes[i] % chars.length];
  return out;
}

/** تغییر «نوع» رشتهٔ auth — همان الگوریتم رسمی کلاینت‌های روبیکا */
export function changeAuthType(input) {
  let out = '';
  for (const ch of String(input)) {
    if (LOWER.includes(ch)) out += String.fromCharCode(((32 - (ch.charCodeAt(0) - 97)) % 26 + 26) % 26 + 97);
    else if (UPPER.includes(ch)) out += String.fromCharCode(((29 - (ch.charCodeAt(0) - 65)) % 26 + 26) % 26 + 65);
    else if (DIGITS.includes(ch)) out += String.fromCharCode(((13 - (ch.charCodeAt(0) - 48)) % 10 + 10) % 10 + 48);
    else out += ch;
  }
  return out;
}

/** کلید ۳۲ بایتی AES از رشتهٔ auth/tmp */
function secret(auth) {
  const e = String(auth);
  const t = e.slice(0, 8);
  const i = e.slice(8, 16);
  let n = e.slice(16, 24) + t + e.slice(24, 32) + i;
  let out = '';
  for (const ch of n) {
    if (ch >= '0' && ch <= '9') out += String.fromCharCode(((ch.charCodeAt(0) - 48 + 5) % 10) + 48);
    else if (ch >= 'a' && ch <= 'z') out += String.fromCharCode(((ch.charCodeAt(0) - 97 + 9) % 26) + 97);
    else out += ch;
  }
  return out;
}

export class Crypt {
  constructor(auth, privateKeyPem = null) {
    this.key = Buffer.from(secret(auth), 'utf8');
    this.iv = Buffer.alloc(16, 0);
    this.privateKeyPem = privateKeyPem;
  }

  encrypt(text) {
    const cipher = crypto.createCipheriv('aes-256-cbc', this.key, this.iv);
    return Buffer.concat([cipher.update(Buffer.from(text, 'utf8')), cipher.final()]).toString('base64');
  }

  decrypt(dataB64) {
    const raw = Buffer.from(String(dataB64).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    const decipher = crypto.createDecipheriv('aes-256-cbc', this.key, this.iv);
    return Buffer.concat([decipher.update(raw), decipher.final()]).toString('utf8');
  }

  sign(dataEnc) {
    if (!this.privateKeyPem) throw new Error('کلید خصوصی حساب موجود نیست');
    const key = crypto.createPrivateKey(this.privateKeyPem);
    return crypto.sign('sha256', Buffer.from(dataEnc, 'utf8'), key).toString('base64');
  }
}

/** ساخت کلید عمومی RSA به همان شکلی که سرور روبیکا انتظار دارد */
export function generateRsaKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 1024 });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
  return {
    publicKey: changeAuthType(Buffer.from(publicPem, 'utf8').toString('base64')),
    privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }),
    rawPrivate: privateKey,
  };
}

export function decryptRsaOaep(rawPrivateKey, dataB64) {
  return crypto
    .privateDecrypt(
      { key: rawPrivateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING },
      Buffer.from(String(dataB64), 'base64')
    )
    .toString('utf8');
}

// ── لایهٔ شبکه ──────────────────────────────────────────────────────────────
export class RubikaError extends Error {
  constructor(message, { status, statusDet, method, raw } = {}) {
    super(message);
    this.name = 'RubikaError';
    this.status = status;
    this.statusDet = statusDet;
    this.method = method;
    this.raw = raw;
  }
}

const STATUS_MESSAGES = {
  NOT_REGISTERED: 'این نشست (session) دیگر معتبر نیست؛ دوباره به حساب وصل شوید.',
  INVALID_INPUT: 'اطلاعات ارسالی به روبیکا نامعتبر بود.',
  TOO_REQUESTS: 'روبیکا موقتاً درخواست‌های زیاد را محدود کرده؛ چند دقیقه بعد دوباره امتحان کنید.',
  INVALID_AUTH: 'نشست معتبر نیست یا ورود با شمارهٔ دیگر انجام شده است.',
  INVALID_PASS_KEY: 'رمز دومرحله‌ای اشتباه است.',
  CODE_IS_INVALID: 'کد ورود اشتباه یا منقضی شده است.',
};

async function postJson(url, body, { platform = 'web.rubika.ir', timeoutMs = 45000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Origin: `https://${platform}`,
        Referer: `https://${platform}/`,
        'User-Agent': USER_AGENT,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw new RubikaError('ارتباط با سرور روبیکا طولانی شد (timeout).');
    throw new RubikaError('ارتباط با سرور روبیکا برقرار نشد. اینترنت/فیلترشکن/محل سرور را بررسی کنید.');
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new RubikaError('پاسخ سرور روبیکا قابل خواندن نبود (احتمالاً یک صفحهٔ خطای شبکه).', {
      status: res.status,
      raw: text.slice(0, 300),
    });
  }
  if (parsed && parsed.status && parsed.status !== 'OK') {
    const det = parsed.status_det;
    throw new RubikaError(STATUS_MESSAGES[det] || `روبیکا خطا داد: ${det || parsed.status}`, {
      status: res.status,
      statusDet: det,
      raw: parsed,
    });
  }
  return parsed;
}

let cachedDcUrl = null;
let cachedDcAt = 0;

/** آدرس یکی از سرورهای روبیکا */
export async function getApiUrl() {
  if (cachedDcUrl && Date.now() - cachedDcAt < 10 * 60 * 1000) return cachedDcUrl;
  const fallback = 'https://messengerg2c3.iranlms.ir/';
  try {
    const res = await fetch(GET_DC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
      body: JSON.stringify({ api_version: 4, client: CLIENTS.web, method: 'getDCs' }),
    });
    const json = await res.json();
    const list = json?.data?.default_api_urls || {};
    const urls = Object.values(list).filter((u) => typeof u === 'string');
    if (urls.length) {
      cachedDcUrl = urls[Math.floor(Math.random() * urls.length)];
      cachedDcAt = Date.now();
      return cachedDcUrl;
    }
  } catch {
    /* از آدرس پیش‌فرض استفاده می‌کنیم */
  }
  return fallback;
}

async function sendSecure({ auth, privateKey, method, input, client = CLIENTS.web, url }) {
  const target = url || (await getApiUrl());
  const enc = new Crypt(changeAuthType(auth), privateKey);
  const dataEnc = enc.encrypt(JSON.stringify({ method, input, client }));
  const outer = { api_version: '6', auth, data_enc: dataEnc, sign: enc.sign(dataEnc) };
  const res = await postJson(target, outer, { platform: client.package });
  if (res && res.data_enc) {
    try {
      return JSON.parse(enc.decrypt(res.data_enc));
    } catch {
      throw new RubikaError('رمزگشایی پاسخ روبیکا ناموفق بود.');
    }
  }
  return res;
}

async function sendTmp({ tmp, method, input, client = CLIENTS.web, url }) {
  const target = url || (await getApiUrl());
  const enc = new Crypt(tmp);
  const dataEnc = enc.encrypt(JSON.stringify({ method, input, client }));
  const res = await postJson(target, { api_version: '6', tmp_session: tmp, data_enc: dataEnc }, { platform: client.package });
  let out = res;
  if (res && res.data_enc) {
    try {
      out = JSON.parse(enc.decrypt(res.data_enc));
    } catch {
      throw new RubikaError('رمزگشایی پاسخ روبیکا ناموفق بود.');
    }
  }
  out.tmp = tmp;
  return out;
}

// ── متدهای ورود ─────────────────────────────────────────────────────────────
export async function sendCode(phoneNumber, { passKey = null, type = 'SMS' } = {}) {
  const phone = normalizePhone(phoneNumber);
  const tmp = changeAuthType(randomString(32, LOWER + DIGITS));
  const res = await sendTmp({
    tmp,
    method: 'sendCode',
    input: { phone_number: phone, pass_key: passKey, send_type: type },
  });
  const data = res.data || {};
  return {
    tmp: res.tmp,
    phone,
    status: data.status,
    phoneCodeHash: data.phone_code_hash,
    hintPassKey: data.hint_pass_key || null,
    raw: res,
  };
}

export function normalizePhone(input) {
  const digits = String(input || '').replace(/[^\d]/g, '');
  if (digits.startsWith('98') && digits.length >= 12) return '98' + digits.slice(2);
  if (digits.startsWith('0098')) return '98' + digits.slice(4);
  if (digits.startsWith('0')) return '98' + digits.slice(1);
  if (digits.length === 10) return '98' + digits;
  return digits;
}

export async function signIn({ phone, code, phoneCodeHash, tmp }) {
  const keys = generateRsaKeyPair();
  const res = await sendTmp({
    tmp,
    method: 'signIn',
    input: {
      phone_number: normalizePhone(phone),
      phone_code_hash: phoneCodeHash,
      phone_code: String(code),
      public_key: keys.publicKey,
    },
  });
  const data = res.data || {};
  if (String(data.status).toUpperCase() !== 'OK') {
    throw new RubikaError(
      data.status === 'CodeIsInvalid' ? STATUS_MESSAGES.CODE_IS_INVALID : `ورود ناموفق بود: ${data.status}`,
      { statusDet: data.status }
    );
  }
  const auth = decryptRsaOaep(keys.rawPrivate, data.auth);
  return { auth, privateKey: keys.privateKey };
}

export async function registerDevice({ auth, privateKey }) {
  const digits = (USER_AGENT.match(/\d+/g) || []).join('');
  return sendSecure({
    auth,
    privateKey,
    method: 'registerDevice',
    input: {
      token_type: 'Web',
      token: '',
      app_version: 'WB_4.3.3',
      lang_code: 'fa',
      system_version: 'Windows 10',
      device_model: 'Firefox 113',
      device_hash: `2${digits}`,
    },
  });
}

// ── فراخوانی عمومی متدها ───────────────────────────────────────────────────
export async function callMethod({ auth, privateKey, method, input = {}, client = CLIENTS.web }) {
  try {
    const res = await sendSecure({ auth, privateKey, method, input, client });
    if (res && res.status && res.status !== 'OK') {
      throw new RubikaError(STATUS_MESSAGES[res.status_det] || `خطای روبیکا: ${res.status_det || res.status}`, {
        statusDet: res.status_det,
        raw: res,
      });
    }
    return res;
  } catch (err) {
    if (err instanceof RubikaError) throw err;
    throw new RubikaError(err.message || 'خطای نامشخص در ارتباط با روبیکا');
  }
}

export default {
  CLIENTS,
  Crypt,
  RubikaError,
  callMethod,
  changeAuthType,
  generateRsaKeyPair,
  getApiUrl,
  normalizePhone,
  randomString,
  registerDevice,
  sendCode,
  signIn,
};
