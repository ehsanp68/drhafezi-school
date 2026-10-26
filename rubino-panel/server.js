// ─────────────────────────────────────────────────────────────────────────────
// سرور پنل مدیریت روبینو — دبستان دکتر حافظی
//
// اجرا:  npm install && npm start
// آدرس پیش‌فرض:  http://localhost:8787/rubino/
// ─────────────────────────────────────────────────────────────────────────────
import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as service from './lib/service.js';
import { sessionFile } from './lib/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const BASE_PATH = ('/' + (process.env.BASE_PATH || '/rubino').replace(/^\/+|\/+$/g, '')).replace(/\/$/, '') || '';
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || 80);
const SESSION_HOURS = Number(process.env.PANEL_SESSION_HOURS || 12);

const PANEL_PASSWORD = process.env.PANEL_PASSWORD || '';
if (!PANEL_PASSWORD) {
  console.warn('\n⚠️  متغیر PANEL_PASSWORD تنظیم نشده است. یک رمز موقت ساخته شد؛ برای استفادهٔ واقعی آن را تنظیم کنید.');
}
const PASSWORD = PANEL_PASSWORD || crypto.randomBytes(9).toString('base64url');
const TOKEN_SECRET = process.env.SESSION_SECRET || crypto
  .createHash('sha256')
  .update('rubino-panel|' + PASSWORD + '|' + (process.env.SESSION_SECRET_SALT || 'drhafezi'))
  .digest();

// ── توکن ورود پنل (HMAC، بدون نیاز به دیتابیس) ─────────────────────────────
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(body).digest('base64url');
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function bearer(req) {
  const header = req.get('authorization') || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

function requirePanelAuth(req, res, next) {
  const payload = verifyToken(bearer(req));
  if (!payload) return res.status(401).json({ error: 'نشست پنل منقضی شده است؛ دوباره وارد شوید.', code: 'PANEL_AUTH' });
  req.panel = payload;
  next();
}

// ── محدودیت سادهٔ تلاش ورود ────────────────────────────────────────────────
const attempts = new Map();
function throttle(key) {
  const now = Date.now();
  const entry = attempts.get(key) || { count: 0, first: now };
  if (now - entry.first > 10 * 60 * 1000) {
    entry.count = 0;
    entry.first = now;
  }
  entry.count += 1;
  attempts.set(key, entry);
  return entry.count > 12;
}
function resetThrottle(key) {
  attempts.delete(key);
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(express.json({ limit: '2mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
});

const router = express.Router();

function asyncRoute(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

function fail(status, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  err.extra = extra;
  return err;
}

// ── عمومی ───────────────────────────────────────────────────────────────────
router.get('/health', (req, res) => {
  res.json({
    ok: true,
    mock: service.IS_MOCK,
    hasPassword: Boolean(PANEL_PASSWORD),
    maxUploadMB: MAX_UPLOAD_MB,
    sessionFile: path.basename(sessionFile()),
    time: new Date().toISOString(),
  });
});

router.post('/login', (req, res) => {
  const ip = req.ip || 'unknown';
  if (throttle(ip)) return res.status(429).json({ error: 'تلاش‌های ناموفق زیاد بود؛ ۱۰ دقیقه بعد دوباره امتحان کنید.' });
  const password = String(req.body?.password || '');
  const a = Buffer.from(password);
  const b = Buffer.from(PASSWORD);
  const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!ok) return res.status(401).json({ error: 'رمز پنل اشتباه است.' });
  resetThrottle(ip);
  const token = sign({ scope: 'panel', exp: Date.now() + SESSION_HOURS * 3600 * 1000 });
  res.json({ token, expiresInHours: SESSION_HOURS, mock: service.IS_MOCK });
});

// ── همهٔ مسیرهای بعدی نیاز به ورود دارند ───────────────────────────────────
router.use(requirePanelAuth);

router.get('/session', (req, res) => {
  res.json(service.connectionState());
});

router.post('/connect/send-code', asyncRoute(async (req, res) => {
  const { phone, passKey } = req.body || {};
  if (!phone) throw fail(400, 'شمارهٔ موبایل را وارد کنید.');
  const result = await service.requestLoginCode(phone, passKey || null);
  res.json({
    ok: true,
    tmp: result.tmp,
    phone: result.phone,
    phoneCodeHash: result.phoneCodeHash,
    hintPassKey: result.hintPassKey || null,
  });
}));

router.post('/connect/verify', asyncRoute(async (req, res) => {
  const { phone, code, phoneCodeHash, tmp } = req.body || {};
  if (!phone || !code || !phoneCodeHash || !tmp) throw fail(400, 'اطلاعات ورود ناقص است.');
  const state = await service.verifyLoginCode({ phone, code, phoneCodeHash, tmp });
  res.json({ ok: true, session: state });
}));

router.post('/connect/session', asyncRoute(async (req, res) => {
  const { auth, privateKey, phone } = req.body || {};
  const state = await service.connectWithSession({ auth, privateKey, phone });
  res.json({ ok: true, session: state });
}));

router.post('/disconnect', (req, res) => {
  res.json({ ok: true, session: service.disconnect() });
});

router.get('/profiles', asyncRoute(async (req, res) => {
  const state = service.connectionState();
  if (!state.connected) return res.json({ profiles: [] });
  const profiles = await service.refreshProfiles();
  res.json({ profiles, activeProfileId: service.connectionState().profileId });
}));

router.post('/profiles/select', (req, res) => {
  res.json({ ok: true, session: service.selectProfile(String(req.body?.profileId || '')) });
});

router.get('/profile', asyncRoute(async (req, res) => {
  res.json({ profile: await service.getProfileInfo() });
}));

router.put('/profile', asyncRoute(async (req, res) => {
  const { name, bio, email } = req.body || {};
  res.json({ ok: true, profile: await service.updateProfileInfo({ name, bio, email }) });
}));

router.get('/posts', asyncRoute(async (req, res) => {
  const limit = Math.min(Number(req.query.limit || 30), 60);
  res.json({ posts: await service.listPosts(limit) });
}));

router.post('/posts', upload.single('file'), asyncRoute(async (req, res) => {
  if (!req.file) throw fail(400, 'فایلی انتخاب نشده است.');
  const post = await service.createPost({
    buffer: req.file.buffer,
    fileName: req.file.originalname || 'image.jpg',
    mime: req.file.mimetype || '',
    caption: String(req.body?.caption || ''),
  });
  res.json({ ok: true, post });
}));

router.get('/stories', asyncRoute(async (req, res) => {
  res.json({ stories: await service.listStories() });
}));

router.post('/stories', upload.single('file'), asyncRoute(async (req, res) => {
  if (!req.file) throw fail(400, 'فایلی انتخاب نشده است.');
  const story = await service.createStory({
    buffer: req.file.buffer,
    fileName: req.file.originalname || 'story.jpg',
    mime: req.file.mimetype || '',
    duration: Math.min(Math.max(Number(req.body?.duration || 15), 1), 60),
  });
  res.json({ ok: true, story });
}));

router.get('/comments', asyncRoute(async (req, res) => {
  const { postId, postProfileId } = req.query;
  if (!postId) throw fail(400, 'شناسهٔ پست لازم است.');
  res.json({ comments: await service.listComments({ postId, postProfileId }) });
}));

router.post('/comments', asyncRoute(async (req, res) => {
  const { postId, postProfileId, text } = req.body || {};
  if (!postId) throw fail(400, 'شناسهٔ پست لازم است.');
  res.json({ ok: true, result: await service.replyComment({ postId, postProfileId, text }) });
}));

router.post('/like', asyncRoute(async (req, res) => {
  const { postId, postProfileId, like } = req.body || {};
  if (!postId) throw fail(400, 'شناسهٔ پست لازم است.');
  res.json({ ok: true, result: await service.toggleLike({ postId, postProfileId, like: like !== false }) });
}));

// ── فایل‌های ایستا (رابط کاربری) ───────────────────────────────────────────
// اگر کسی ریشهٔ سرور را باز کرد، به مسیر پنل هدایت شود
app.get('/', (req, res) => res.redirect(`${BASE_PATH || ''}/`));

app.use(BASE_PATH || '/', express.static(path.join(__dirname, 'public'), { index: 'index.html', maxAge: '1h' }));

app.use(`${BASE_PATH}/api`, router);

// ── مدیریت خطا ─────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE'
      ? `حجم فایل بیشتر از ${MAX_UPLOAD_MB} مگابایت است.`
      : 'خطا در دریافت فایل: ' + err.message;
    return res.status(413).json({ error: msg });
  }
  const status = err.status || 500;
  if (status >= 500) console.error('[panel]', err);
  res.status(status).json({ error: err.message || 'خطای سرور', code: err.code, hint: err.hint, ...(err.extra || {}) });
});

app.listen(PORT, HOST, () => {
  console.log(`\n✅ پنل روبینو روی http://${HOST}:${PORT}${BASE_PATH || '/'} اجرا شد`);
  if (service.IS_MOCK) console.log('🧪 حالت نمایشی (RUBINO_MOCK=1) — ارسال واقعی به روبینو انجام نمی‌شود.');
  if (!PANEL_PASSWORD) console.log(`🔑 رمز موقت پنل: ${PASSWORD}\n`);
});
