// تست سرتاسری پنل روبینو روی Cloudflare Pages Functions
// یک «سرور روبیکای تقلبی» همان پروتکل واقعی را پیاده می‌کند تا رمزنگاری،
// امضا، ورود، آپلود و متدهای روبینو واقعاً سنجیده شوند.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const nodeCrypto = require('node:crypto');

const lib = (name) => import(path.join(__dirname, '../lib/rubino', name));
const apiModule = () => import(path.join(__dirname, '../functions/rubino/api/[[path]].js'));

const DC_URL = 'https://getdcmess.iranlms.ir';
const API_URL = 'https://messengerg2c3.iranlms.ir/';
const isRubinoUrl = (url) => /^https:\/\/rubino(?:[1-9]|10)\.iranlms\.ir\/$/.test(url);
const UPLOAD_URL = 'https://upload.iranlms.ir/UploadFile.ashx';

class MemoryKV {
  constructor() {
    this.map = new Map();
  }
  async get(key, type) {
    const value = this.map.get(key);
    if (value === undefined) return null;
    return type === 'json' ? JSON.parse(value) : value;
  }
  async put(key, value, opts) {
    this.map.set(key, String(value));
    this.lastOptions = opts;
  }
  async delete(key) {
    this.map.delete(key);
  }
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
}

/**
 * سرور تقلبی روبیکا/روبینو. همهٔ درخواست‌ها ثبت می‌شوند تا بتوان بررسی کرد
 * که کلاینت دقیقاً همان چیزی را می‌فرستد که پروتکل می‌خواهد.
 */
async function installFakeRubika({ uploadUrl = UPLOAD_URL } = {}) {
  const { aesDecrypt, aesEncrypt, changeAuthType, fromBase64, toBase64, utf8 } = await lib('crypto.js');
  const calls = [];
  const state = {
    auth: 'Zx8Kq2Lm4Np7Rt1Vw3Yb6Cd9Ef5Gh0Jk',
    posts: [],
  };

  const originalFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    const target = String(url);
    const bodyText = typeof init.body === 'string' ? init.body : '';
    let body = {};
    try {
      body = bodyText ? JSON.parse(bodyText) : {};
    } catch {
      body = {};
    }
    calls.push({ url: target, method: init.method || 'GET', body, headers: init.headers || {} });

    // ── فهرست سرورها ──
    if (target.startsWith(DC_URL)) {
      return jsonResponse({ status: 'OK', data: { API: { '1': API_URL }, default_api: '1', default_apis: ['1'] } });
    }

    // ── آپلود فایل ──
    if (target === uploadUrl) {
      return jsonResponse({ status: 'OK', data: { hash_file_receive: 'hash-receive-1' } });
    }

    // ── متدهای روبینو (بدون رمزنگاری) ──
    if (isRubinoUrl(target)) {
      const { method, data } = body;
      const ok = (payload) => jsonResponse({ status: 'OK', data: payload });
      if (method === 'getProfileList') {
        return ok({
          profiles: [
            { id: 'pr-1', name: 'دبستان دکتر حافظی', username: 'drhafezi_school', follower_count: 1840, following_count: 96, post_count: 2, is_default: true },
            { id: 'pr-2', name: 'صفحهٔ دوم', username: 'second', follower_count: 12 },
          ],
        });
      }
      if (method === 'getMyProfileInfo') {
        return ok({ profile: { id: data.profile_id, name: 'دبستان دکتر حافظی', bio: 'مدرسه', email: 'info@x.ir', follower_count: 1840, post_count: 2 } });
      }
      if (method === 'getRecentFollowingPosts') {
        return ok({
          posts: [
            { post_id: 'post-2', profile_id: 'pr-1', caption: 'پست دوم', post_type: 'Video', created_time: 1700000000, like_count: 5, comment_count: 2, view_count: 40 },
            { post_id: 'post-1', profile_id: 'pr-1', caption: 'پست اول', post_type: 'Picture', created_time: 1699000000, like_count: 9 },
          ],
        });
      }
      if (method === 'getProfilesStories') {
        return ok({ stories: [{ story_id: 'st-1', story_type: 'Picture', created_time: 1700000100, view_count: 22, duration: 15 }] });
      }
      if (method === 'getComments') {
        return ok({ comments: [{ comment_id: 'c-1', post_id: data.post_id, author_name: 'مریم', content: 'عالی بود', created_time: 1700000200 }] });
      }
      if (method === 'addComment') {
        return ok({ comment_id: 'c-2' });
      }
      if (method === 'likePostAction') {
        return ok({ ok: true });
      }
      if (method === 'updateProfile') {
        return ok({ ok: true });
      }
      if (method === 'requestUploadFile') {
        return ok({ file_id: 'file-1', hash_file_request: 'hash-request-1', server_url: uploadUrl });
      }
      if (method === 'addPost') {
        const post = {
          post_id: 'post-new',
          profile_id: data.profile_id,
          caption: data.caption,
          post_type: data.post_type,
          created_time: 1700000500,
          share_link: 'https://rubika.ir/post/post-new',
        };
        state.posts.push(post);
        return ok({ post });
      }
      if (method === 'addStory') {
        return ok({ story: { story_id: 'st-new', story_type: data.story_type, duration: data.duration } });
      }
      return jsonResponse({ status: 'ERROR', status_det: 'INVALID_INPUT' });
    }

    // ── متدهای روبیکا (رمزنگاری‌شده) ──
    if (target === API_URL) {
      const isTmp = Boolean(body.tmp_session);
      const keySource = isTmp ? body.tmp_session : changeAuthType(body.auth);
      let inner;
      try {
        inner = JSON.parse(await aesDecrypt(keySource, body.data_enc));
      } catch (err) {
        return jsonResponse({ status: 'ERROR', status_det: 'INVALID_INPUT' });
      }
      const ok = async (payload) =>
        jsonResponse({ status: 'OK', data_enc: await aesEncrypt(keySource, JSON.stringify({ status: 'OK', data: payload })) });

      if (inner.method === 'sendCode') {
        return ok({ status: 'OK', phone_code_hash: 'code-hash-1' });
      }
      if (inner.method === 'signIn') {
        // سرور کلید عمومی را از درخواست می‌گیرد و auth را با آن رمز می‌کند
        const publicPem = Buffer.from(changeAuthType(inner.input.public_key), 'base64').toString('utf8');
        const publicKey = await crypto.subtle.importKey(
          'spki',
          fromBase64(publicPem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')),
          { name: 'RSA-OAEP', hash: 'SHA-1' },
          false,
          ['encrypt']
        );
        const encrypted = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, utf8(state.auth));
        return ok({ status: 'OK', auth: toBase64(encrypted) });
      }
      if (inner.method === 'registerDevice') {
        return ok({ status: 'OK' });
      }
      if (inner.method === 'getProfileList') {
        return ok({ profiles: [{ id: 'pr-1', name: 'دبستان دکتر حافظی', is_default: true }] });
      }
      return jsonResponse({ status: 'ERROR', status_det: 'INVALID_INPUT' });
    }

    return jsonResponse({ status: 'ERROR', status_det: 'UNKNOWN_URL' });
  };

  return {
    calls,
    state,
    restore() {
      global.fetch = originalFetch;
    },
  };
}

function makeContext({ url, method = 'GET', body, headers = {}, env, formData }) {
  const init = { method, headers };
  if (formData) init.body = formData;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { ...headers, 'Content-Type': 'application/json' };
  }
  return { request: new Request(url, init), env };
}

async function loginToken(handler, env) {
  const res = await handler(makeContext({
    url: 'https://drhafezi-school.ir/rubino/api/login',
    method: 'POST',
    body: { password: 'panel-secret' },
    env,
  }));
  const data = await res.json();
  return data.token;
}

function authHeaders(token) {
  return { Authorization: `Bearer ${token}` };
}

function pngBuffer(width = 4, height = 3) {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

test('پروتکل: changeAuthType همان الگوریتم رسمی روبیکاست', async () => {
  const { changeAuthType } = await lib('crypto.js');
  assert.equal(changeAuthType('abcdefghijklmnopqrstuvwxyz012345'), 'gfedcbazyxwvutsrqponmlkjih321098');
  assert.equal(changeAuthType('MDEyMzQ1Njc4OWFiY2RlZmdoaWo='), 'RAZiRhN2Qxe9PHYyF1MvEudsgHs=');
  // این تابع معکوس خودش است
  const sample = 'Zx8Kq2Lm4Np7Rt1Vw3Yb6Cd9Ef5Gh0Jk';
  assert.equal(changeAuthType(changeAuthType(sample)), sample);
});

test('پروتکل: شماره‌های ایران با ارقام فارسی/عربی و قالب بین‌المللی درست نرمال می‌شوند', async () => {
  const { normalizePhone } = await lib('protocol.js');
  assert.equal(normalizePhone('۰۹۱۲۳۴۵۶۷۸۹'), '989123456789');
  assert.equal(normalizePhone('٠٩١٢٣٤٥٦٧٨٩'), '989123456789');
  assert.equal(normalizePhone('+98 912-345-6789'), '989123456789');
  assert.equal(normalizePhone('0098 (912) 345 6789'), '989123456789');
  assert.throws(() => normalizePhone('12345'), /شمارهٔ موبایل/);
});

test('پروتکل: کشف DC پاسخ جدید و قدیمی را می‌خواند و فقط HTTPS امن را می‌پذیرد', async () => {
  const { parseDataCenterUrls } = await lib('protocol.js');
  assert.deepEqual(
    parseDataCenterUrls({ data: { API: { a: API_URL, b: 'http://bad.iranlms.ir/' }, default_api: 'a', default_apis: ['a'] } }),
    [API_URL]
  );
  assert.deepEqual(
    parseDataCenterUrls({ data: { default_api_urls: { a: API_URL, b: 'https://messengerg2c4.iranlms.ir/' } } }),
    [API_URL, 'https://messengerg2c4.iranlms.ir/']
  );
});

test('پروتکل: AES-256-CBC و امضای RSA مثل نسخهٔ رسمی کار می‌کنند', async () => {
  const { aesDecrypt, aesEncrypt, changeAuthType, generateLoginKeyPair, rsaSign, fromBase64 } = await lib('crypto.js');
  const auth = 'Zx8Kq2Lm4Np7Rt1Vw3Yb6Cd9Ef5Gh0Jk';
  const key = changeAuthType(auth);
  const payload = JSON.stringify({ method: 'getProfileList', input: { limit: 5 } });
  const cipher = await aesEncrypt(key, payload);
  assert.equal(Buffer.from(cipher, 'base64').length % 16, 0, 'طول ciphertext باید مضرب ۱۶ باشد');
  assert.equal(await aesDecrypt(key, cipher), payload);

  // امضا با کلید خصوصی ساخته‌شده در ورود، با کلید عمومی همان جفت‌کلید بررسی می‌شود
  const keys = await generateLoginKeyPair();
  const publicPem = Buffer.from(changeAuthType(keys.publicKeyParam), 'base64').toString('utf8');
  const signKey = await crypto.subtle.importKey(
    'pkcs8',
    fromBase64(keys.privatePkcs8),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    true,
    ['sign']
  );
  const verifyKey = await crypto.subtle.importKey(
    'spki',
    fromBase64(publicPem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  void signKey;
  const signature = await rsaSign(keys.privatePkcs8, cipher);
  const valid = await crypto.subtle.verify(
    { name: 'RSASSA-PKCS1-v1_5' },
    verifyKey,
    fromBase64(signature),
    new TextEncoder().encode(cipher)
  );
  assert.equal(valid, true);
});

test('پروتکل: کلید خصوصی PEM قدیمی (PKCS#1) به PKCS#8 تبدیل می‌شود', async () => {
  const { normalizePrivateKeyToPkcs8, importSignKey, toBase64 } = await lib('crypto.js');
  const { privateKey } = nodeCrypto.generateKeyPairSync('rsa', { modulusLength: 1024 });
  const pkcs1Pem = privateKey.export({ type: 'pkcs1', format: 'pem' });
  const pkcs8 = normalizePrivateKeyToPkcs8(pkcs1Pem);
  const imported = await importSignKey(pkcs8);
  assert.equal(imported.algorithm.name, 'RSASSA-PKCS1-v1_5');

  // همان کلید به شکل PKCS#8 هم باید همان نتیجه را بدهد
  const pkcs8Pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  assert.equal(normalizePrivateKeyToPkcs8(pkcs8Pem), pkcs8);
  assert.equal(normalizePrivateKeyToPkcs8(toBase64(Buffer.from(pkcs8, 'base64'))), pkcs8);
});

test('توکن ورود پنل امضا دارد و تاریخ انقضا را رعایت می‌کند', async () => {
  const { signPanelToken, verifyPanelToken } = await import(path.join(__dirname, '../lib/rubino/panel-store.js'));
  const env = { RUBINO_PANEL_PASSWORD: 'secret-1', SESSION_SECRET: 'random-salt' };
  const token = await signPanelToken(env, 1);
  assert.ok(await verifyPanelToken(env, token));
  assert.equal(await verifyPanelToken(env, token + 'x'), null);
  assert.equal(await verifyPanelToken({ ...env, SESSION_SECRET: 'other-salt' }, token), null);
  assert.equal(await verifyPanelToken(env, ''), null);
});

test('ذخیره‌سازی نشست: رمزنگاری AES-GCM، رمزگشایی و مهاجرت نشست قدیمی', async () => {
  const { saveSession, readSession } = await import(path.join(__dirname, '../lib/rubino/panel-store.js'));
  const env = { SESSION_SECRET: 'session-test-secret', RUBINO_PANEL_PASSWORD: 'panel-test', RUBINO_KV: new MemoryKV() };
  const session = { auth: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6', privatePkcs8: 'private-key', phone: '989123456789' };
  await saveSession(env, session);
  const stored = env.RUBINO_KV.map.get('rubino:session');
  assert.match(stored, /^rubino:encrypted:v3:/, 'نوشتن باید با کلید PBKDF2 (v3) باشد');
  assert.equal(stored.includes(session.auth), false);
  assert.equal((await readSession(env)).auth, session.auth);
  await assert.rejects(() => readSession({ ...env, SESSION_SECRET: 'wrong-secret' }), /SESSION_SECRET/);

  const legacyEnv = { ...env, RUBINO_KV: new MemoryKV() };
  legacyEnv.RUBINO_KV.map.set('rubino:session', JSON.stringify(session));
  assert.equal((await readSession(legacyEnv)).auth, session.auth);
  assert.match(legacyEnv.RUBINO_KV.map.get('rubino:session'), /^rubino:encrypted:v3:/, 'نشست قدیمی باید خودکار رمز شود');
});

test('مهاجرت پوشش v1 (کلید SHA-256 خام) به v3 (PBKDF2 سبک) بدون قفل‌شدن نشست', async () => {
  const { readSession } = await import(path.join(__dirname, '../lib/rubino/panel-store.js'));
  const { toBase64, utf8 } = await lib('crypto.js');
  const env = { SESSION_SECRET: 'session-test-secret', RUBINO_PANEL_PASSWORD: 'panel-test', RUBINO_KV: new MemoryKV() };
  const session = { auth: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6', privatePkcs8: 'private-key', phone: '989123456789' };

  // پوشش v1 را دقیقاً با الگوریتم منتشرشدهٔ قبلی بازسازی می‌کنیم:
  const digest = await crypto.subtle.digest('SHA-256', utf8(`drhafezi-rubino-storage|${env.SESSION_SECRET}`));
  const legacyKey = await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: utf8('drhafezi-rubino-kv-v1') },
    legacyKey,
    utf8(JSON.stringify(session))
  );
  env.RUBINO_KV.map.set('rubino:session', `rubino:encrypted:v1:${toBase64(iv)}.${toBase64(encrypted)}`);

  assert.equal((await readSession(env)).auth, session.auth);
  assert.match(env.RUBINO_KV.map.get('rubino:session'), /^rubino:encrypted:v3:/, 'v1 باید در خواندن به v3 برسد');
  assert.equal((await readSession(env)).auth, session.auth, 'پس از مهاجرت هم باید خوانده شود');
  await assert.rejects(() => readSession({ ...env, SESSION_SECRET: 'wrong-secret' }), /SESSION_SECRET/);
});

test('قدرت SESSION_SECRET: دسته‌بندی missing/weak/ok بدون افشای مقدار', async () => {
  const { sessionSecretStrength } = await import(path.join(__dirname, '../lib/rubino/panel-store.js'));
  assert.equal(sessionSecretStrength({}), 'missing');
  assert.equal(sessionSecretStrength({ SESSION_SECRET: '' }), 'missing');
  assert.equal(sessionSecretStrength({ SESSION_SECRET: 'hafezi1405' }), 'weak');
  assert.equal(sessionSecretStrength({ SESSION_SECRET: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }), 'weak', 'تکراری بلند هم ضعیف است');
  assert.equal(sessionSecretStrength({ SESSION_SECRET: 'Ab3$kL9!xQw7@zP2' }), 'ok');
  assert.equal(sessionSecretStrength({ SESSION_SECRET: 'x9Kf2mQp7Zr4Ld8sWa1Bc5Hv3Nt6Yu0J' }), 'ok');
});

test('توکن قدیمی (کلید بدون PBKDF2) دیگر پذیرفته نمی‌شود؛ توکن تازه کار می‌کند', async () => {
  const { signPanelToken, verifyPanelToken } = await import(path.join(__dirname, '../lib/rubino/panel-store.js'));
  const { hmacBase64, toBase64, utf8 } = await lib('crypto.js');
  const env = { RUBINO_PANEL_PASSWORD: 'secret-1', SESSION_SECRET: 'random-salt' };

  // توکن با الگوریتم قدیمی: HMAC با کلید خام «rubino-panel|<secret>|drhafezi»
  const body = toBase64(utf8(JSON.stringify({ scope: 'panel', exp: Date.now() + 3600_000 })))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const legacyMac = (await hmacBase64('rubino-panel|random-salt|drhafezi', body))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.equal(await verifyPanelToken(env, `${body}.${legacyMac}`), null, 'امضای قدیمی نباید معتبر باشد');

  const token = await signPanelToken(env, 1);
  assert.ok(await verifyPanelToken(env, token));
});

test('Rubino upload refuses to forward auth headers to untrusted server URLs', async () => {
  const fake = await installFakeRubika({ uploadUrl: 'https://evil.example/UploadFile.ashx' });
  try {
    const { uploadMedia } = await lib('rubino-api.js');
    await assert.rejects(
      () => uploadMedia({ auth: fake.state.auth, profileId: 'pr-1', bytes: new Uint8Array([1]), fileName: 'photo.jpg' }),
      /نشانی امن/
    );
    assert.equal(fake.calls.some((call) => call.url.includes('evil.example')), false);
  } finally {
    fake.restore();
  }
});

test('API: ورود پنل، اتصال حساب، پست، استوری، نظرات و قطع اتصال', async () => {
  const fake = await installFakeRubika();
  const handler = (await apiModule()).onRequest;
  const env = { RUBINO_PANEL_PASSWORD: 'panel-secret', SESSION_SECRET: 'random-salt', RUBINO_KV: new MemoryKV() };
  const base = 'https://drhafezi-school.ir/rubino/api';

  try {
    // رمز اشتباه
    const bad = await handler(makeContext({ url: `${base}/login`, method: 'POST', body: { password: 'nope' }, env }));
    assert.equal(bad.status, 401);

    // رمز درست
    const token = await loginToken(handler, env);
    assert.ok(token && token.includes('.'));
    const auth = authHeaders(token);

    // بدون توکن → ۴۰۱
    const denied = await handler(makeContext({ url: `${base}/session`, env }));
    assert.equal(denied.status, 401);
    assert.equal((await denied.json()).code, 'PANEL_AUTH');

    // آمادگی پنل
    const health = await (await handler(makeContext({ url: `${base}/health`, env }))).json();
    assert.equal(health.storeReady, true);
    assert.equal(health.hasPassword, true);
    assert.equal(health.sessionSecretConfigured, true, 'SESSION_SECRET اعمال‌شده باید در health دیده شود');
    assert.equal(health.sessionSecretStrength, 'weak', '«random-salt» کوتاه است و باید هشدار بگیرد (نه قفل)');
    assert.equal(health.ready, true);

    // هنوز به روبینو وصل نیست
    const s0 = await (await handler(makeContext({ url: `${base}/session`, headers: auth, env }))).json();
    assert.equal(s0.connected, false);

    // ارسال کد
    const sendCode = await handler(makeContext({
      url: `${base}/connect/send-code`,
      method: 'POST',
      headers: auth,
      body: { phone: '09123456789' },
      env,
    }));
    const sendData = await sendCode.json();
    assert.equal(sendCode.status, 200);
    assert.equal(sendData.phone, '989123456789');
    assert.match(sendData.challengeId, /^[a-z0-9]{40}$/);
    assert.equal(sendData.expiresInSeconds, 600);
    assert.equal('tmp' in sendData, false, 'نشست موقت نباید به مرورگر فرستاده شود');
    assert.equal('phoneCodeHash' in sendData, false, 'هش کد ورود نباید به مرورگر فرستاده شود');
    const pendingRecord = env.RUBINO_KV.map.get(`rubino:pending:${sendData.challengeId}`);
    assert.match(pendingRecord, /^rubino:encrypted:v3:/, 'اطلاعات موقت ورود باید در KV رمز شود');
    assert.equal(pendingRecord.includes('code-hash-1'), false);

    // تأیید کد: شناسهٔ opaque به جای tmp/hash فرستاده می‌شود؛ سرور challenge رمز‌شده را از KV می‌خواند.
    const verify = await handler(makeContext({
      url: `${base}/connect/verify`,
      method: 'POST',
      headers: auth,
      body: { challengeId: sendData.challengeId, code: '12345' },
      env,
    }));
    const verifyData = await verify.json();
    assert.equal(verify.status, 200, JSON.stringify(verifyData));
    assert.equal(verifyData.session.connected, true);
    assert.equal(verifyData.session.profileId, 'pr-1');
    assert.equal(verifyData.session.profiles.length, 2);
    const sessionRecord = env.RUBINO_KV.map.get('rubino:session');
    assert.equal(sessionRecord !== undefined, true, 'نشست باید در KV ذخیره شود');
    assert.match(sessionRecord, /^rubino:encrypted:v3:/, 'نشست حساب باید در KV رمز شود');
    assert.equal(sessionRecord.includes(fake.state.auth), false, 'auth خام نباید در KV دیده شود');
    assert.equal(env.RUBINO_KV.map.has(`rubino:pending:${sendData.challengeId}`), false, 'challenge پس از ورود باید پاک شود');

    const { aesDecrypt, changeAuthType } = await lib('crypto.js');
    const secureRequest = fake.calls.find((call) => call.url === API_URL && call.body.api_version === '6' && call.body.auth);
    assert.ok(secureRequest, 'ثبت دستگاه باید درخواست امضاشدهٔ PWA بفرستد');
    assert.equal(secureRequest.body.auth, changeAuthType(fake.state.auth), 'فیلد auth بیرونی باید از نوع رمز‌شده باشد');
    const securePayload = JSON.parse(await aesDecrypt(fake.state.auth, secureRequest.body.data_enc));
    assert.equal(securePayload.method, 'registerDevice', 'کلید AES باید از auth خام مشتق شود');
    assert.equal(securePayload.client.package, 'm.rubika.ir');
    assert.equal(fake.calls.find((call) => call.url === DC_URL + '/').method, 'GET', 'DC از endpoint فعلی خوانده شود');

    // پروفایل
    const profile = await (await handler(makeContext({ url: `${base}/profile`, headers: auth, env }))).json();
    assert.equal(profile.profile.name, 'دبستان دکتر حافظی');
    assert.equal(profile.profile.followers, 1840);

    // ویرایش پروفایل
    const updated = await handler(makeContext({
      url: `${base}/profile`,
      method: 'PUT',
      headers: auth,
      body: { name: 'دبستان دکتر حافظی', bio: 'مدرسهٔ نمونه' },
      env,
    }));
    assert.equal(updated.status, 200);

    // پست‌ها
    const posts = await (await handler(makeContext({ url: `${base}/posts?limit=10`, headers: auth, env }))).json();
    assert.equal(posts.posts.length, 2);
    assert.equal(posts.posts[0].isVideo, true);
    assert.equal(posts.posts[0].likes, 5);
    assert.equal(posts.posts[1].createdAt, 1699000000000, 'زمان ثانیه‌ای باید به میلی‌ثانیه تبدیل شود');

    // ساخت پست با آپلود واقعی multipart
    const form = new FormData();
    form.append('file', new Blob([pngBuffer(1080, 1350)], { type: 'image/png' }), 'post.png');
    form.append('caption', 'اولین پست از پنل');
    const created = await handler(makeContext({
      url: `${base}/posts`,
      method: 'POST',
      headers: auth,
      formData: form,
      env,
    }));
    const createdData = await created.json();
    assert.equal(created.status, 200, JSON.stringify(createdData));
    assert.equal(createdData.post.caption, 'اولین پست از پنل');
    assert.equal(createdData.post.shareLink, 'https://rubika.ir/post/post-new');

    // بررسی اینکه آپلود با ابعاد درست و نوع درست رفته است
    const uploadCall = fake.calls.find((c) => c.url === UPLOAD_URL);
    assert.ok(uploadCall, 'فایل باید به سرور آپلود روبینو برود');
    const addPostCall = fake.calls.find((c) => isRubinoUrl(c.url) && c.body.method === 'addPost');
    assert.equal(addPostCall.body.data.width, '1080');
    assert.equal(addPostCall.body.data.height, '1350');
    assert.equal(addPostCall.body.data.post_type, 'Picture');
    assert.equal(addPostCall.body.data.profile_id, 'pr-1');
    assert.equal(addPostCall.body.data.is_multi_file, false);

    // ویدیو باید تصویر پیش‌نمایش جداگانه و فیلدهای snapshot/duration داشته باشد.
    const videoForm = new FormData();
    videoForm.append('file', new Blob([Buffer.from('fake-video')], { type: 'video/mp4' }), 'clip.mp4');
    videoForm.append('thumbnail', new Blob([pngBuffer(640, 360)], { type: 'image/jpeg' }), 'clip-thumbnail.jpg');
    videoForm.append('width', '1920');
    videoForm.append('height', '1080');
    videoForm.append('duration', '8.5');
    const videoPost = await handler(makeContext({
      url: `${base}/posts`, method: 'POST', headers: auth, formData: videoForm, env,
    }));
    assert.equal(videoPost.status, 200);
    const videoAddPost = fake.calls.filter((call) => isRubinoUrl(call.url) && call.body.method === 'addPost').at(-1);
    assert.equal(videoAddPost.body.data.post_type, 'Video');
    assert.equal(videoAddPost.body.data.snapshot_file_id, 'file-1');
    assert.equal(videoAddPost.body.data.snapshot_hash_file_receive, 'hash-receive-1');
    assert.equal(videoAddPost.body.data.duration, '8.5');
    assert.equal(videoAddPost.body.data.width, '1920');
    assert.equal(videoAddPost.body.data.height, '1080');
    const videoUploadRequests = fake.calls.filter((call) => isRubinoUrl(call.url) && call.body.method === 'requestUploadFile');
    assert.equal(videoUploadRequests.at(-1).body.data.file_type, 'Picture', 'thumbnail باید جداگانه به‌صورت Picture آپلود شود');

    // استوری
    const storyForm = new FormData();
    storyForm.append('file', new Blob([pngBuffer(1080, 1920)], { type: 'image/png' }), 'story.png');
    storyForm.append('duration', '30');
    const story = await handler(makeContext({
      url: `${base}/stories`,
      method: 'POST',
      headers: auth,
      formData: storyForm,
      env,
    }));
    assert.equal(story.status, 200);
    const addStoryCall = fake.calls.find((c) => isRubinoUrl(c.url) && c.body.method === 'addStory');
    assert.equal(addStoryCall.body.data.duration, '30');
    assert.equal(addStoryCall.body.data.height, '1920');

    const storyVideoForm = new FormData();
    storyVideoForm.append('file', new Blob([Buffer.from('fake-story-video')], { type: 'video/mp4' }), 'story.mp4');
    storyVideoForm.append('thumbnail', new Blob([pngBuffer(360, 640)], { type: 'image/jpeg' }), 'story-thumbnail.jpg');
    storyVideoForm.append('duration', '10');
    storyVideoForm.append('width', '360');
    storyVideoForm.append('height', '640');
    const videoStory = await handler(makeContext({
      url: `${base}/stories`, method: 'POST', headers: auth, formData: storyVideoForm, env,
    }));
    assert.equal(videoStory.status, 200);
    const videoAddStory = fake.calls.filter((call) => isRubinoUrl(call.url) && call.body.method === 'addStory').at(-1);
    assert.equal(videoAddStory.body.data.story_type, 'Video');
    assert.equal(videoAddStory.body.data.snapshot_file_id, 'file-1');

    // استوری‌ها
    const stories = await (await handler(makeContext({ url: `${base}/stories`, headers: auth, env }))).json();
    assert.equal(stories.stories.length, 1);
    assert.equal(stories.stories[0].id, 'st-1');

    // نظرات
    const comments = await (await handler(makeContext({
      url: `${base}/comments?postId=post-1`,
      headers: auth,
      env,
    }))).json();
    assert.equal(comments.comments[0].author, 'مریم');
    assert.equal(comments.comments[0].text, 'عالی بود');

    const reply = await handler(makeContext({
      url: `${base}/comments`,
      method: 'POST',
      headers: auth,
      body: { postId: 'post-1', text: 'ممنون از نظر شما' },
      env,
    }));
    assert.equal(reply.status, 200);
    const addCommentCall = fake.calls.find((c) => isRubinoUrl(c.url) && c.body.method === 'addComment');
    assert.equal(addCommentCall.body.data.content, 'ممنون از نظر شما');

    // لایک
    const like = await handler(makeContext({
      url: `${base}/like`,
      method: 'POST',
      headers: auth,
      body: { postId: 'post-1', like: true },
      env,
    }));
    assert.equal(like.status, 200);

    // انتخاب صفحهٔ فعال
    const selected = await handler(makeContext({
      url: `${base}/profiles/select`,
      method: 'POST',
      headers: auth,
      body: { profileId: 'pr-2' },
      env,
    }));
    assert.equal(selected.status, 200);
    assert.equal((await selected.json()).session.profileId, 'pr-2');

    // صفحهٔ ناموجود
    const badProfile = await handler(makeContext({
      url: `${base}/profiles/select`,
      method: 'POST',
      headers: auth,
      body: { profileId: 'nope' },
      env,
    }));
    assert.equal(badProfile.status, 400);

    // قطع اتصال
    const off = await (await handler(makeContext({ url: `${base}/disconnect`, method: 'POST', headers: auth, env }))).json();
    assert.equal(off.ok, true);
    assert.equal(env.RUBINO_KV.map.get('rubino:session'), undefined);
  } finally {
    fake.restore();
  }
});

test('API: بدون KV، پنل راهنمای راه‌اندازی برمی‌گرداند', async () => {
  const handler = (await apiModule()).onRequest;
  const env = { RUBINO_PANEL_PASSWORD: 'panel-secret', SESSION_SECRET: 'x' };
  const token = await loginToken(handler, env);

  const health = await (await handler(makeContext({ url: 'https://drhafezi-school.ir/rubino/api/health', env }))).json();
  assert.equal(health.storeReady, false);

  const session = await (await handler(makeContext({
    url: 'https://drhafezi-school.ir/rubino/api/session',
    headers: authHeaders(token),
    env,
  }))).json();
  assert.equal(session.connected, false);
  assert.equal(session.storeReady, false);

  const profile = await handler(makeContext({
    url: 'https://drhafezi-school.ir/rubino/api/profile',
    headers: authHeaders(token),
    env,
  }));
  assert.equal(profile.status, 503);
  assert.equal((await profile.json()).code, 'NO_STORE');
});

test('API: تا زمان تنظیم SESSION_SECRET کد ورود ارسال نمی‌شود', async () => {
  const handler = (await apiModule()).onRequest;
  const env = { RUBINO_PANEL_PASSWORD: 'panel-secret', RUBINO_KV: new MemoryKV() };
  const token = await loginToken(handler, env);
  const res = await handler(makeContext({
    url: 'https://drhafezi-school.ir/rubino/api/connect/send-code',
    method: 'POST',
    headers: authHeaders(token),
    body: { phone: '09123456789' },
    env,
  }));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, 'SESSION_SECRET_MISSING');

  env.RUBINO_KV.map.set('rubino:session', JSON.stringify({ auth: 'Zx8Kq2Lm4Np7Rt1Vw3Yb6Cd9Ef5Gh0Jk', profileId: 'pr-1' }));
  const publish = await handler(makeContext({
    url: 'https://drhafezi-school.ir/rubino/api/posts',
    method: 'GET',
    headers: authHeaders(token),
    env,
  }));
  assert.equal(publish.status, 503);
  assert.equal((await publish.json()).code, 'SESSION_SECRET_MISSING', 'legacy plaintext نشست نباید برای API حساب استفاده شود');
});

test('رمز پنل روبینو از PANEL_PASSWORD جدا است', async () => {
  const { resolvePanelPassword, checkPanelPassword, panelPasswordInfo } = await import(
    path.join(__dirname, '../lib/rubino/panel-store.js')
  );

  // متغیر مستقل
  const dedicated = { RUBINO_PANEL_PASSWORD: 'rubino-1234', PANEL_PASSWORD: 'site-secret' };
  assert.equal(resolvePanelPassword(dedicated).source, 'dedicated');
  assert.equal(resolvePanelPassword(dedicated).password, 'rubino-1234');
  assert.equal(checkPanelPassword(dedicated, 'rubino-1234'), true);
  assert.equal(checkPanelPassword(dedicated, 'site-secret'), false, 'رمز پنل سایت نباید کار کند');
  assert.equal(checkPanelPassword(dedicated, 'site-secret-rubino'), false);

  // بدون متغیر مستقل: PANEL_PASSWORD + -rubino
  const derived = { PANEL_PASSWORD: 'hafezi1405@#@' };
  assert.equal(resolvePanelPassword(derived).source, 'derived');
  assert.equal(resolvePanelPassword(derived).password, 'hafezi1405@#@-rubino');
  assert.equal(checkPanelPassword(derived, 'hafezi1405@#@-rubino'), true);
  assert.equal(checkPanelPassword(derived, 'hafezi1405@#@'), false, 'رمز خام پنل سایت نباید کار کند');
  assert.equal(panelPasswordInfo(derived).ready, true);

  // هیچ رمزی نیست
  const empty = {};
  assert.equal(resolvePanelPassword(empty).source, 'missing');
  assert.equal(panelPasswordInfo(empty).ready, false);
  assert.equal(checkPanelPassword(empty, ''), false);
});

test('API: رمز پنل روبینو با رمز پنل سایت قاطی نمی‌شود', async () => {
  const handler = (await apiModule()).onRequest;
  const env = { PANEL_PASSWORD: 'site-secret', SESSION_SECRET: 'x', RUBINO_KV: new MemoryKV() };
  const url = 'https://drhafezi-school.ir/rubino/api/login';

  // رمز خام پنل سایت رد می‌شود
  const raw = await handler(makeContext({ url, method: 'POST', body: { password: 'site-secret' }, env }));
  assert.equal(raw.status, 401);

  // رمز مستقل تنظیم‌شده هم بر رمز مشتق‌شده اولویت دارد
  const dedicated = await handler(makeContext({
    url,
    method: 'POST',
    body: { password: 'site-secret-rubino' },
    env: { ...env, RUBINO_PANEL_PASSWORD: 'rubino-secret' },
  }));
  assert.equal(dedicated.status, 401);

  const okDedicated = await handler(makeContext({
    url,
    method: 'POST',
    body: { password: 'rubino-secret' },
    env: { ...env, RUBINO_PANEL_PASSWORD: 'rubino-secret' },
  }));
  assert.equal(okDedicated.status, 200);

  // «رمز پنل سایت + -rubino» زمانی کار می‌کند که متغیر مستقل نباشد
  const okDerived = await handler(makeContext({ url, method: 'POST', body: { password: 'site-secret-rubino' }, env }));
  assert.equal(okDerived.status, 200);

  // وضعیت رمز در health اعلام می‌شود
  const health = await (await handler(makeContext({ url: 'https://drhafezi-school.ir/rubino/api/health', env }))).json();
  assert.equal(health.passwordSource, 'derived');
  assert.equal(health.hasPassword, true);
});

test('API: بدون رمز پنل، ورود بسته است', async () => {
  const handler = (await apiModule()).onRequest;
  const res = await handler(makeContext({
    url: 'https://drhafezi-school.ir/rubino/api/login',
    method: 'POST',
    body: { password: 'anything' },
    env: {},
  }));
  assert.equal(res.status, 503);
});

test('Rubino response handling preserves HTTP/network failures and API status details', async () => {
  const originalFetch = global.fetch;
  const { rubinoCall } = await lib('rubino-api.js');
  try {
    global.fetch = async () => new Response('upstream unavailable', { status: 502 });
    await assert.rejects(
      () => rubinoCall('auth', 'getProfileList'),
      (err) => err.status === 502 && err.network === true && /مرکز داده/.test(err.message)
    );

    global.fetch = async () => new Response(JSON.stringify({ status: 'OK', data: { posts: [] } }), { status: 502 });
    await assert.rejects(
      () => rubinoCall('auth', 'getProfileList'),
      (err) => err.status === 502 && err.network === true
    );

    global.fetch = async () => new Response(JSON.stringify({ status: 'ERROR', status_det: 'TOO_REQUESTS' }), { status: 429 });
    await assert.rejects(
      () => rubinoCall('auth', 'getProfileList'),
      (err) => err.status === 429 && err.network === false && err.statusDet === 'TOO_REQUESTS' && /محدود/.test(err.message)
    );

    global.fetch = async () => new Response('not json', { status: 502 });
    await assert.rejects(
      () => rubinoCall('auth', 'getProfileList'),
      (err) => err.network === true && err.status === 502
    );
  } finally {
    global.fetch = originalFetch;
  }
});

test('panel preserves upstream Rubino 4xx status while mapping transport failures to 502', async () => {
  const { errorResponse } = await lib('panel.js');
  const { RubikaError } = await lib('protocol.js');
  const rateLimited = errorResponse(new RubikaError('rate limited', { status: 429, statusDet: 'TOO_REQUESTS' }));
  assert.equal(rateLimited.status, 429);
  const unreachable = errorResponse(new RubikaError('unreachable', { network: true }));
  assert.equal(unreachable.status, 502);
});

test('API: خطای شبکهٔ روبیکا پیام روشن می‌دهد', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => {
    throw new TypeError('fetch failed');
  };
  const handler = (await apiModule()).onRequest;
  const env = { RUBINO_PANEL_PASSWORD: 'panel-secret', SESSION_SECRET: 'x', RUBINO_KV: new MemoryKV() };
  try {
    const token = await loginToken(handler, env);
    const res = await handler(makeContext({
      url: 'https://drhafezi-school.ir/rubino/api/connect/send-code',
      method: 'POST',
      headers: authHeaders(token),
      body: { phone: '09123456789' },
      env,
    }));
    const data = await res.json();
    assert.equal(res.status, 502);
    assert.equal(data.networkBlocked, true);
    assert.match(data.error, /روبینو|روبیکا/);
  } finally {
    global.fetch = originalFetch;
  }
});
