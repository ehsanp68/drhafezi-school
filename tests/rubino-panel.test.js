const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const lib = (name) => import(path.join(__dirname, '../rubino-panel/lib', name));

// بردار تست پروتکل روبیکا: همان خروجی الگوریتم رسمی changeAuthType
test('changeAuthType matches the official Rubika algorithm', async () => {
  const { changeAuthType } = await lib('rubika.js');
  assert.equal(changeAuthType('abcdefghijklmnopqrstuvwxyz012345'), 'gfedcbazyxwvutsrqponmlkjih321098');
  assert.equal(changeAuthType('MDEyMzQ1Njc4OWFiY2RlZmdoaWo='), 'RAZiRhN2Qxe9PHYyF1MvEudsgHs=');
  assert.equal(changeAuthType('9z8y7x6w5v4u3t2s1r0q9p8o7n6m5l4k'), '4h5i6j7k8l9m0n1o2p3q4r5s6t7u8v9w');
  // ۳۲ کاراکتر auth را باید ۳۲ کاراکتر برگرداند
  assert.equal(changeAuthType('a'.repeat(32)).length, 32);
});

test('Crypt encrypts with AES-256-CBC and decrypts back', async () => {
  const { Crypt } = await lib('rubika.js');
  const enc = new Crypt('A'.repeat(32));
  const payload = JSON.stringify({ method: 'getMyProfileInfo', input: { profile_id: 'x' }, client: { a: 1 } });
  const cipher = enc.encrypt(payload);
  assert.equal(Buffer.from(cipher, 'base64').length % 16, 0, 'طول ciphertext باید مضرب ۱۶ باشد');
  assert.equal(enc.decrypt(cipher), payload);
});

test('RSA sign/verify round-trip like the Rubika sign field', async () => {
  const { generateRsaKeyPair, Crypt } = await lib('rubika.js');
  const keys = generateRsaKeyPair();
  assert.match(keys.privateKey, /BEGIN RSA PRIVATE KEY/);
  const enc = new Crypt('B'.repeat(32), keys.privateKey);
  const dataEnc = enc.encrypt('{"method":"test"}');
  const signature = enc.sign(dataEnc);
  const publicKey = crypto.createPublicKey(keys.privateKey);
  const ok = crypto.verify('sha256', Buffer.from(dataEnc, 'utf8'), publicKey, Buffer.from(signature, 'base64'));
  assert.equal(ok, true);
});

test('RSA-OAEP decrypt recovers the auth string received at sign-in', async () => {
  const { generateRsaKeyPair, decryptRsaOaep } = await lib('rubika.js');
  const keys = generateRsaKeyPair();
  const publicKey = crypto.createPublicKey(keys.privateKey);
  const auth = 'C'.repeat(32);
  const encrypted = crypto
    .publicEncrypt({ key: publicKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(auth, 'utf8'))
    .toString('base64');
  assert.equal(decryptRsaOaep(keys.rawPrivate, encrypted), auth);
});

test('phone numbers are normalized to the 98-prefixed form', async () => {
  const { normalizePhone } = await lib('rubika.js');
  assert.equal(normalizePhone('09123456789'), '989123456789');
  assert.equal(normalizePhone('989123456789'), '989123456789');
  assert.equal(normalizePhone('+98 912 345 6789'), '989123456789');
  assert.equal(normalizePhone('9123456789'), '989123456789');
});

test('image dimensions are read from PNG and JPEG headers', async () => {
  const { readDimensions } = await lib('media.js');

  const png = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(png, 0);
  png.writeUInt32BE(1080, 16);
  png.writeUInt32BE(1350, 20);
  assert.deepEqual(readDimensions(png, 'image'), { width: 1080, height: 1350 });

  // JPEG با یک بلوک SOF0
  const jpeg = Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]),
    Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x58, 0x03, 0x20, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]),
  ]);
  assert.deepEqual(readDimensions(jpeg, 'image'), { width: 800, height: 600 });
});

test('file kind detection separates images, videos and rejects others', async () => {
  const { detectKind, rubinoType } = await lib('media.js');
  assert.equal(detectKind('photo.JPG', ''), 'image');
  assert.equal(detectKind('clip.mp4', ''), 'video');
  assert.equal(detectKind('photo', 'image/png'), 'image');
  assert.equal(detectKind('doc.pdf', 'application/pdf'), null);
  assert.equal(rubinoType('video'), 'Video');
  assert.equal(rubinoType('image'), 'Picture');
});

test('posts and profiles from Rubika are normalized for the panel', async () => {
  const { normalizePost, normalizeProfile } = await lib('service.js');
  const post = normalizePost({
    post_id: 'p1',
    profile_id: 'pr1',
    caption: 'سلام',
    post_type: 'Video',
    created_time: 1700000000, // ثانیه‌ای
    like_count: 12,
    comment_count: 3,
    view_count: 90,
  });
  assert.equal(post.id, 'p1');
  assert.equal(post.isVideo, true);
  assert.equal(post.createdAt, 1700000000000);
  assert.equal(post.likes, 12);
  assert.equal(post.shareLink, 'https://rubika.ir/post/p1');

  const profile = normalizeProfile({ id: 'pr1', name: 'مدرسه', follower_count: 250, post_count: 8 });
  assert.equal(profile.name, 'مدرسه');
  assert.equal(profile.followers, 250);
  assert.equal(profile.posts, 8);
});

test('panel UI and server files exist under /rubino base path', () => {
  const base = path.join(__dirname, '../rubino-panel');
  for (const file of ['server.js', 'public/index.html', 'public/app.js', 'public/style.css', 'Dockerfile']) {
    assert.ok(fs.existsSync(path.join(base, file)), `${file} باید وجود داشته باشد`);
  }
  const app = fs.readFileSync(path.join(base, 'public/app.js'), 'utf8');
  assert.match(app, /'api\/'|"api\/"/, 'آدرس APIها باید نسبی باشد تا زیر /rubino کار کند');
  const server = fs.readFileSync(path.join(base, 'server.js'), 'utf8');
  assert.match(server, /BASE_PATH/, 'مسیر پایه باید قابل تنظیم باشد');
});

test('Cloudflare proxy forwards /rubino/* to RUBINO_PANEL_URL', async () => {
  const mod = await import(path.join(__dirname, '../functions/rubino/[[path]].js'));
  const calls = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init) => {
    calls.push({ url, init });
    return new Response('ok', { status: 200, headers: { 'Content-Type': 'text/html' } });
  };
  try {
    const request = new Request('https://drhafezi-school.ir/rubino/api/session?x=1', { method: 'GET' });
    const res = await mod.onRequest({ request, env: { RUBINO_PANEL_URL: 'http://195.1.2.3:8787/' } });
    assert.equal(res.status, 200);
    assert.equal(calls[0].url, 'http://195.1.2.3:8787/rubino/api/session?x=1');
  } finally {
    global.fetch = originalFetch;
  }

  // بدون تنظیم متغیر، پراکسی باید خطای روشن بدهد
  const res = await mod.onRequest({
    request: new Request('https://drhafezi-school.ir/rubino/'),
    env: {},
  });
  assert.equal(res.status, 503);
});
