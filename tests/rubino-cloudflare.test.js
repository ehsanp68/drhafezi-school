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
const RUBINO_URL = 'https://rubino12.iranlms.ir/';
const UPLOAD_URL = 'https://upload.test/UploadFile.ashx';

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
async function installFakeRubika() {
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
    calls.push({ url: target, body, headers: init.headers || {} });

    // ── فهرست سرورها ──
    if (target.startsWith(DC_URL)) {
      return jsonResponse({ status: 'OK', data: { default_api_urls: { a: API_URL } } });
    }

    // ── آپلود فایل ──
    if (target === UPLOAD_URL) {
      return jsonResponse({ status: 'OK', data: { hash_file_receive: 'hash-receive-1' } });
    }

    // ── متدهای روبینو (بدون رمزنگاری) ──
    if (target === RUBINO_URL) {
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
      if (method === 'getProfilePosts') {
        return ok({
          posts: [
            { post_id: 'post-2', profile_id: 'pr-1', caption: 'پست دوم', post_type: 'Video', created_time: 1700000000, like_count: 5, comment_count: 2, view_count: 40 },
            { post_id: 'post-1', profile_id: 'pr-1', caption: 'پست اول', post_type: 'Picture', created_time: 1699000000, like_count: 9 },
          ],
        });
      }
      if (method === 'getProfileStories') {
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
        return ok({ file_id: 'file-1', hash_file_request: 'hash-request-1', server_url: UPLOAD_URL });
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
    assert.equal(sendData.phoneCodeHash, 'code-hash-1');

    // تأیید کد (کل جریان رمزنگاری: AES + RSA-OAEP + امضا)
    const verify = await handler(makeContext({
      url: `${base}/connect/verify`,
      method: 'POST',
      headers: auth,
      body: { phone: '09123456789', code: '12345', phoneCodeHash: sendData.phoneCodeHash, tmp: sendData.tmp },
      env,
    }));
    const verifyData = await verify.json();
    assert.equal(verify.status, 200, JSON.stringify(verifyData));
    assert.equal(verifyData.session.connected, true);
    assert.equal(verifyData.session.profileId, 'pr-1');
    assert.equal(verifyData.session.profiles.length, 2);
    assert.equal(env.RUBINO_KV.map.get('rubino:session') !== undefined, true, 'نشست باید در KV ذخیره شود');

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
    const addPostCall = fake.calls.find((c) => c.url === RUBINO_URL && c.body.method === 'addPost');
    assert.equal(addPostCall.body.data.width, '1080');
    assert.equal(addPostCall.body.data.height, '1350');
    assert.equal(addPostCall.body.data.post_type, 'Picture');
    assert.equal(addPostCall.body.data.profile_id, 'pr-1');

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
    const addStoryCall = fake.calls.find((c) => c.url === RUBINO_URL && c.body.method === 'addStory');
    assert.equal(addStoryCall.body.data.duration, '30');
    assert.equal(addStoryCall.body.data.height, '1920');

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
    const addCommentCall = fake.calls.find((c) => c.url === RUBINO_URL && c.body.method === 'addComment');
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
