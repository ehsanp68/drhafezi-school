// ─────────────────────────────────────────────────────────────────────────────
// API پنل روبینو — همهٔ مسیرهای /rubino/api/*
//
//   POST   /rubino/api/login             ورود با رمز پنل
//   GET    /rubino/api/health            بررسی آمادگی پنل (KV، رمز)
//   GET    /rubino/api/session           وضعیت اتصال حساب روبینو
//   GET    /rubino/api/diagnostics       بررسی تشخیصی مسیر شبکه تا روبیکا/روبینو
//   POST   /rubino/api/connect/send-code ارسال کد ورود روبیکا
//   POST   /rubino/api/connect/verify    تأیید کد و ذخیرهٔ نشست
//   POST   /rubino/api/connect/session   اتصال با auth و کلید خصوصی
//   POST   /rubino/api/disconnect        قطع اتصال حساب
//   GET    /rubino/api/profiles          به‌روزرسانی فهرست صفحه‌ها
//   POST   /rubino/api/profiles/select   انتخاب صفحهٔ فعال
//   GET|PUT /rubino/api/profile          خواندن/ویرایش پروفایل صفحه
//   GET|POST /rubino/api/posts           پست‌ها / ساخت پست (multipart)
//   GET|POST /rubino/api/stories         استوری‌ها / ساخت استوری
//   GET|POST /rubino/api/comments        نظرات / پاسخ
//   POST   /rubino/api/like              لایک/برداشتن لایک
// ─────────────────────────────────────────────────────────────────────────────
import * as panel from '../../../lib/rubino/panel.js';
import { runDiagnostics } from '../../../lib/rubino/diagnostics.js';
import { dcSettings } from '../../../lib/rubino/protocol.js';
import { transportInfo } from '../../../lib/rubino/transport.js';
import { checkPanelPassword, panelPasswordInfo, sessionEncryptionReady, sessionSecretStrength, signPanelToken, storeReady } from '../../../lib/rubino/panel-store.js';

const MAX_UPLOAD_BYTES = 60 * 1024 * 1024; // سقف امن برای حافظهٔ Workers

function routeOf(request) {
  const path = new URL(request.url).pathname;
  return path.replace(/^\/rubino\/api\/?/, '').replace(/\/+$/, '');
}

export async function onRequest(context) {
  const { request, env } = context;
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') return panel.corsPreflight();

  const route = routeOf(request);

  try {
    // ── مسیرهای عمومی ──
    if (route === 'health' && method === 'GET') {
      const password = panelPasswordInfo(env);
      const kvReady = storeReady(env);
      const secretReady = sessionEncryptionReady(env);
      const dc = dcSettings(env);
      return panel.json({
        ok: true,
        ready: password.ready && kvReady && secretReady,
        hasPassword: password.ready,
        passwordSource: password.source,
        passwordHint: password.hint,
        storeReady: kvReady,
        sessionEncryption: 'AES-GCM (PBKDF2)',
        sessionSecretConfigured: secretReady,
        sessionSecretStrength: sessionSecretStrength(env),
        maxUploadMB: MAX_UPLOAD_BYTES / 1024 / 1024,
        transport: transportInfo(env),
        dc: {
          attemptTimeoutMs: dc.attemptTimeoutMs,
          maxAttempts: dc.maxAttempts,
          totalBudgetMs: dc.totalBudgetMs,
          hardDeadlineMs: dc.hardDeadlineMs,
        },
      });
    }

    if (route === 'login' && method === 'POST') {
      const passwordInfo = panelPasswordInfo(env);
      if (!passwordInfo.ready) {
        throw new panel.PanelError(503, 'رمز پنل روبینو تنظیم نشده است؛ RUBINO_PANEL_PASSWORD را در تنظیمات Cloudflare اضافه کنید.');
      }
      const body = await panel.readJson(request);
      if (!checkPanelPassword(env, body.password)) {
        throw new panel.PanelError(401, 'رمز پنل روبینو اشتباه است.');
      }
      const token = await signPanelToken(env, 12);
      return panel.json({ token, expiresInHours: 12, storeReady: storeReady(env) });
    }

    // ── از اینجا به بعد ورود پنل لازم است ──
    await panel.requirePanel(request, env);

    // بررسی تشخیصی به KV و SESSION_SECRET نیاز ندارد؛ همان‌جا که پنل هنوز
    // راه‌اندازی نشده هم باید بشود مسیر شبکه را سنجید.
    if (route === 'diagnostics' && method === 'GET') {
      const url = new URL(request.url);
      const scope = url.searchParams.get('scope') === 'full' ? 'full' : 'quick';
      const result = await runDiagnostics(env, { cf: request.cf || null, scope });
      return panel.json(result);
    }

    if (!storeReady(env) && route !== 'session') {
      throw new panel.PanelError(503, 'فضای ذخیره‌سازی امن (KV با نام RUBINO_KV) روی Cloudflare وصل نیست.', {
        code: 'NO_STORE',
      });
    }

    if (
      !sessionEncryptionReady(env) &&
      ['connect/send-code', 'connect/verify', 'connect/session', 'profiles', 'profiles/select', 'profile', 'posts', 'stories', 'comments', 'like'].includes(route)
    ) {
      throw new panel.PanelError(503, 'برای نگهداری رمزگذاری‌شدهٔ نشست حساب، ابتدا SESSION_SECRET را در Cloudflare تعریف و دوباره انتشار دهید.', {
        code: 'SESSION_SECRET_MISSING',
      });
    }

    if (route === 'session' && method === 'GET') {
      return panel.json(storeReady(env) ? await panel.connectionState(env) : { connected: false, storeReady: false });
    }

    if (route === 'disconnect' && method === 'POST') {
      return panel.json({ ok: true, session: await panel.disconnect(env) });
    }

    if (route === 'connect/send-code' && method === 'POST') {
      const body = await panel.readJson(request);
      return panel.json({ ok: true, ...(await panel.startLogin(env, body)) });
    }

    if (route === 'connect/verify' && method === 'POST') {
      const body = await panel.readJson(request);
      return panel.json({ ok: true, session: await panel.verifyLogin(env, body) });
    }

    if (route === 'connect/session' && method === 'POST') {
      const body = await panel.readJson(request);
      return panel.json({ ok: true, session: await panel.connectWithSession(env, body) });
    }

    if (route === 'profiles' && method === 'GET') {
      return panel.json({ ...(await panel.refreshProfiles(env)), session: await panel.connectionState(env) });
    }

    if (route === 'profiles/select' && method === 'POST') {
      const body = await panel.readJson(request);
      return panel.json({ ok: true, session: await panel.selectProfile(env, String(body.profileId || '')) });
    }

    if (route === 'profile' && method === 'GET') {
      return panel.json({ profile: await panel.getProfileInfo(env) });
    }

    if (route === 'profile' && method === 'PUT') {
      const body = await panel.readJson(request);
      return panel.json({ ok: true, profile: await panel.updateProfileInfo(env, body) });
    }

    if (route === 'posts' && method === 'GET') {
      const limit = new URL(request.url).searchParams.get('limit') || 30;
      return panel.json({ posts: await panel.listPosts(env, limit) });
    }

    if (route === 'posts' && method === 'POST') {
      const upload = await readUpload(request);
      return panel.json({ ok: true, post: await panel.createPost(env, upload) });
    }

    if (route === 'stories' && method === 'GET') {
      return panel.json({ stories: await panel.listStories(env) });
    }

    if (route === 'stories' && method === 'POST') {
      const upload = await readUpload(request);
      return panel.json({ ok: true, story: await panel.createStory(env, upload) });
    }

    if (route === 'comments' && method === 'GET') {
      const url = new URL(request.url);
      return panel.json({
        comments: await panel.listComments(env, {
          postId: url.searchParams.get('postId'),
          postProfileId: url.searchParams.get('postProfileId'),
        }),
      });
    }

    if (route === 'comments' && method === 'POST') {
      const body = await panel.readJson(request);
      return panel.json({ ok: true, result: await panel.replyComment(env, body) });
    }

    if (route === 'like' && method === 'POST') {
      const body = await panel.readJson(request);
      return panel.json({ ok: true, result: await panel.toggleLike(env, body) });
    }

    return panel.json({ error: 'مسیر پیدا نشد: /rubino/api/' + route }, 404);
  } catch (err) {
    return panel.errorResponse(err);
  }
}

/** خواندن فایل و فیلدهای فرم چندبخشی */
async function readUpload(request) {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.includes('multipart/form-data')) {
    throw new panel.PanelError(400, 'فایل باید به‌صورت multipart/form-data ارسال شود.');
  }
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared && declared > MAX_UPLOAD_BYTES + 6 * 1024 * 1024) {
    throw new panel.PanelError(413, 'حجم فایل بیشتر از ۶۰ مگابایت است.');
  }
  let form;
  try {
    form = await request.formData();
  } catch {
    throw new panel.PanelError(400, 'خواندن فایل ناموفق بود (حجم زیاد یا قطع ارتباط).');
  }
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new panel.PanelError(400, 'فایلی انتخاب نشده است.');
  if (file.size > MAX_UPLOAD_BYTES) throw new panel.PanelError(413, 'حجم فایل بیشتر از ۶۰ مگابایت است.');
  const thumbnail = form.get('thumbnail');
  if (thumbnail && typeof thumbnail !== 'string' && thumbnail.size > 5 * 1024 * 1024) {
    throw new panel.PanelError(413, 'حجم تصویر پیش‌نمایش ویدیو بیشتر از ۵ مگابایت است.');
  }
  return {
    file,
    thumbnail: thumbnail && typeof thumbnail !== 'string' ? thumbnail : null,
    caption: form.get('caption'),
    duration: form.get('duration'),
    width: form.get('width'),
    height: form.get('height'),
  };
}
