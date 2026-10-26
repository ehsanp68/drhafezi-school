// ─────────────────────────────────────────────────────────────────────────────
// lib/rubino/protocol.js — ارتباط با سرورهای روبیکا (ورود، امضای درخواست‌ها)
//   همان جریان کتابخانهٔ رسمی‌نما: sendCode → signIn → registerDevice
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

export const CLIENTS = {
  web: { app_name: 'Main', app_version: '4.3.3', platform: 'Web', package: 'web.rubika.ir', lang_code: 'fa' },
  android: { app_name: 'Main', app_version: '2.9.8', platform: 'Android', package: 'app.rbmain.a', lang_code: 'fa' },
};

export const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/113.0';

const GET_DC_URL = 'https://getdcmess.iranlms.ir';
export const RUBINO_URL = 'https://rubino12.iranlms.ir/';
const DC_FALLBACK = 'https://messengerg2c3.iranlms.ir/';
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
  NOT_REGISTERED: 'این نشست (session) دیگر معتبر نیست؛ دوباره به حساب وصل شوید.',
  INVALID_INPUT: 'اطلاعات ارسالی به روبیکا نامعتبر بود.',
  TOO_REQUESTS: 'روبیکا موقتاً درخواست‌های زیاد را محدود کرده؛ چند دقیقه بعد دوباره امتحان کنید.',
  INVALID_AUTH: 'نشست معتبر نیست یا ورود با شمارهٔ دیگر انجام شده است.',
  INVALID_PASS_KEY: 'رمز دومرحله‌ای اشتباه است.',
  CodeIsInvalid: 'کد ورود اشتباه یا منقضی شده است.',
  CODE_IS_INVALID: 'کد ورود اشتباه یا منقضی شده است.',
};

function networkError(err, method) {
  if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return new RubikaError(
      'ارتباط با سرور روبیکا طولانی شد (timeout). معمولاً یعنی سرورهای روبیکا به Cloudflare دسترسی نمی‌دهند.',
      { method, network: true }
    );
  }
  return new RubikaError(
    'ارتباط با سرور روبیکا برقرار نشد. اگر پنل روی Cloudflare اجرا می‌شود، احتمالاً روبیکا IPهای خارج از ایران را می‌بندد.',
    { method, network: true }
  );
}

export async function postJson(url, body, { platform = 'web.rubika.ir', method = null } = {}) {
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
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw networkError(err, method);
  }

  const text = await res.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new RubikaError('پاسخ سرور روبیکا قابل خواندن نبود (احتمالاً صفحهٔ خطای شبکه یا مسدودسازی).', {
      status: res.status,
      method,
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

let cachedApiUrl = null;

export async function getApiUrl() {
  if (cachedApiUrl) return cachedApiUrl;
  try {
    const res = await fetch(GET_DC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
      body: JSON.stringify({ api_version: 4, client: CLIENTS.web, method: 'getDCs' }),
      signal: AbortSignal.timeout(15000),
    });
    const json = await res.json();
    const urls = Object.values(json?.data?.default_api_urls || {}).filter((u) => typeof u === 'string');
    if (urls.length) {
      cachedApiUrl = urls[Math.floor(Math.random() * urls.length)];
      return cachedApiUrl;
    }
  } catch {
    /* آدرس پیش‌فرض */
  }
  return DC_FALLBACK;
}

/** درخواست امضاشده با نشست واقعی حساب */
export async function sendSecure({ auth, privatePkcs8, method, input = {}, client = CLIENTS.web }) {
  const url = await getApiUrl();
  const dataEnc = await aesEncrypt(changeAuthType(auth), JSON.stringify({ method, input, client }));
  const sign = await rsaSign(privatePkcs8, dataEnc);
  const res = await postJson(url, { api_version: '6', auth, data_enc: dataEnc, sign }, { platform: client.package, method });
  if (res && res.data_enc) {
    try {
      return JSON.parse(await aesDecrypt(changeAuthType(auth), res.data_enc));
    } catch {
      throw new RubikaError('رمزگشایی پاسخ روبیکا ناموفق بود.', { method });
    }
  }
  return res;
}

/** درخواست مرحلهٔ ورود (با tmp_session) */
export async function sendTmp({ tmp, method, input = {}, client = CLIENTS.web }) {
  const url = await getApiUrl();
  const dataEnc = await aesEncrypt(tmp, JSON.stringify({ method, input, client }));
  const res = await postJson(url, { api_version: '6', tmp_session: tmp, data_enc: dataEnc }, { platform: client.package, method });
  let out = res;
  if (res && res.data_enc) {
    try {
      out = JSON.parse(await aesDecrypt(tmp, res.data_enc));
    } catch {
      throw new RubikaError('رمزگشایی پاسخ روبیکا ناموفق بود.', { method });
    }
  }
  out.tmp = tmp;
  return out;
}

export function normalizePhone(input) {
  const digits = String(input || '').replace(/[^\d]/g, '');
  if (digits.startsWith('0098')) return '98' + digits.slice(4);
  if (digits.startsWith('98')) return digits;
  if (digits.startsWith('0')) return '98' + digits.slice(1);
  if (digits.length === 10) return '98' + digits;
  return digits;
}

// ── مراحل ورود ─────────────────────────────────────────────────────────────
export async function sendCode(phone, { passKey = null, type = 'SMS' } = {}) {
  const tmp = changeAuthType(randomString(32, 'abcdefghijklmnopqrstuvwxyz0123456789'));
  const res = await sendTmp({
    tmp,
    method: 'sendCode',
    input: { phone_number: normalizePhone(phone), pass_key: passKey, send_type: type },
  });
  const data = res.data || {};
  return {
    tmp: res.tmp,
    phone: normalizePhone(phone),
    status: data.status,
    phoneCodeHash: data.phone_code_hash,
    hintPassKey: data.hint_pass_key || null,
  };
}

export async function signIn({ phone, code, phoneCodeHash, tmp }) {
  const keys = await generateLoginKeyPair();
  const res = await sendTmp({
    tmp,
    method: 'signIn',
    input: {
      phone_number: normalizePhone(phone),
      phone_code_hash: phoneCodeHash,
      phone_code: String(code),
      public_key: keys.publicKeyParam,
    },
  });
  const data = res.data || {};
  if (String(data.status).toUpperCase() !== 'OK') {
    throw new RubikaError(
      STATUS_MESSAGES[data.status] || `ورود ناموفق بود: ${data.status}`,
      { statusDet: data.status, method: 'signIn' }
    );
  }
  const auth = await rsaOaepDecrypt(keys.oaepPrivateKey, data.auth);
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
        token_type: 'Web',
        token: '',
        app_version: 'WB_4.3.3',
        lang_code: 'fa',
        system_version: 'Windows 10',
        device_model: 'Firefox 113',
        device_hash: `2${digits}`,
      },
    });
  } catch {
    // ثبت دستگاه اختیاری است و نباید جلوی ورود را بگیرد
    return null;
  }
}

export async function callMethod({ auth, privatePkcs8, method, input = {}, client = CLIENTS.web }) {
  const res = await sendSecure({ auth, privatePkcs8, method, input, client });
  if (res && res.status && String(res.status).toUpperCase() !== 'OK') {
    throw new RubikaError(STATUS_MESSAGES[res.status_det] || `خطای روبیکا: ${res.status_det || res.status}`, {
      statusDet: res.status_det,
      method,
    });
  }
  return res;
}
