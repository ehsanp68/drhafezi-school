// ─────────────────────────────────────────────────────────────────────────────
// ارتباط با API روبیکا: کشف نشانی مرکز داده، رمزنگاری و ورود با شمارهٔ موبایل.
// API رسمیِ عمومی برای ورود کاربر/روبینو منتشر نشده؛ این بخش با پروتکل
// استفاده‌شده در کلاینت‌های وب روبیکا سازگار شده و ممکن است با تغییر سرویس نیاز
// به به‌روزرسانی داشته باشد.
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
const DC_FALLBACKS = ['https://messengerg2c3.iranlms.ir/'];
const TIMEOUT_MS = 45000;

export class RubikaError extends Error {
  constructor(message, { status = 0, statusDet = null, method = null, network = false } = {}) {
    super(message);
    this.name = 'RubikaError';
    this.status = status;
    this.statusDet = statusDet;
    this.method = method;
    this.network = network;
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

function networkError(err, method) {
  if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return new RubikaError(
      'پاسخ سرور روبیکا دیر شد (timeout). این خطا معمولاً به دسترسی شبکهٔ سرور پنل به روبیکا مربوط است، نه به کد پیامک.',
      { method, network: true }
    );
  }
  return new RubikaError(
    'ارتباط با سرور روبیکا برقرار نشد. دسترسی شبکهٔ سرور پنل، نشانی مرکز داده و محدودیت‌های سمت روبیکا را بررسی کنید.',
    { method, network: true }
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

async function fetchDcJson(url, init) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

let cachedApiUrls = null;
let cachedApiUrlsAt = 0;
const DC_CACHE_MS = 10 * 60 * 1000;

/** کشف DC به روش فعلی (GET) و پشتیبانی از پاسخ/درخواست قدیمی getDCs. */
export async function getApiUrls({ forceRefresh = false } = {}) {
  if (!forceRefresh && cachedApiUrls?.length && Date.now() - cachedApiUrlsAt < DC_CACHE_MS) return [...cachedApiUrls];

  const headers = {
    Accept: 'application/json',
    'User-Agent': USER_AGENT,
    Origin: `https://${CLIENTS.web.package}`,
    Referer: `https://${CLIENTS.web.package}/`,
  };
  let urls = [];

  try {
    const payload = await fetchDcJson(GET_DC_URL, { method: 'GET', headers });
    urls = parseDataCenterUrls(payload);
  } catch {
    // در بعضی نسخه‌های قدیمی فقط روش POST کار می‌کند.
  }

  if (!urls.length) {
    try {
      const payload = await fetchDcJson(LEGACY_DC_URL, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_version: '4', client: CLIENTS.web, method: 'getDCs' }),
      });
      urls = parseDataCenterUrls(payload);
    } catch {
      // در پایان از DC پشتیبان شناخته‌شده استفاده می‌شود و خطای اصلی در درخواست ورود دیده می‌شود.
    }
  }

  cachedApiUrls = urls.length ? urls : [...DC_FALLBACKS];
  cachedApiUrlsAt = Date.now();
  return [...cachedApiUrls];
}

export async function getApiUrl() {
  return (await getApiUrls())[0];
}

/** ارسال JSON؛ PWA از Origin استفاده می‌کند و کلاینت Android از User-Agent بومی. */
export async function postJson(url, body, { client = CLIENTS.web, method = null } = {}) {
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
  try {
    res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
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
    });
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new RubikaError('پاسخ سرور روبیکا قابل خواندن نبود؛ احتمالاً نشانی مرکز داده یا دسترسی شبکه مشکل دارد.', {
      status: res.status,
      method,
      network: res.status >= 500,
    });
  }

  if (!res.ok && (!parsed?.status || String(parsed.status).toUpperCase() === 'OK')) {
    throw new RubikaError(`سرور روبیکا پاسخ HTTP ${res.status} داد.`, {
      status: res.status,
      method,
      network: res.status >= 500,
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
  return parsed;
}

/** درخواست امضاشده با نشست حساب: auth در بستهٔ بیرونی رمزِ نوع می‌شود؛ AES از auth خام مشتق می‌شود. */
export async function sendSecure({ auth, privatePkcs8, method, input = {}, client = CLIENTS.web }) {
  const url = await getApiUrl();
  const dataEnc = await aesEncrypt(auth, JSON.stringify({ method, input, client }));
  const sign = await rsaSign(privatePkcs8, dataEnc);
  const res = await postJson(
    url,
    { api_version: '6', auth: changeAuthType(auth), data_enc: dataEnc, sign },
    { client, method }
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
export async function sendTmp({ tmp, method, input = {}, client = CLIENTS.web }) {
  const url = await getApiUrl();
  const dataEnc = await aesEncrypt(tmp, JSON.stringify({ method, input, client }));
  const res = await postJson(
    url,
    { api_version: '6', tmp_session: tmp, data_enc: dataEnc },
    { client, method }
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
export async function sendCode(phone, { passKey = null, type = 'SMS' } = {}) {
  const normalizedPhone = normalizePhone(phone);
  // tmp_session باید یک راز تصادفی خام باشد؛ کلید AES از آن مشتق می‌شود.
  const tmp = randomString(32, 'abcdefghijklmnopqrstuvwxyz0123456789');
  const res = await sendTmp({
    tmp,
    method: 'sendCode',
    input: { phone_number: normalizedPhone, pass_key: passKey || null, send_type: type },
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

export async function signIn({ phone, code, phoneCodeHash, tmp }) {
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

export async function registerDevice({ auth, privatePkcs8 }) {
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
    });
  } catch {
    // ثبت دستگاه برای استفاده از روبینو اختیاری است.
    return null;
  }
}

export async function callMethod({ auth, privatePkcs8, method, input = {}, client = CLIENTS.web }) {
  const res = await sendSecure({ auth, privatePkcs8, method, input, client });
  if (res && res.status && String(res.status).toUpperCase() !== 'OK') {
    const det = res.status_det || res.status;
    throw new RubikaError(STATUS_MESSAGES[det] || `خطای روبیکا: ${det}`, { statusDet: det, method });
  }
  return res;
}

export { passKeyStatus };
