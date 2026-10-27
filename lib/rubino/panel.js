// ─────────────────────────────────────────────────────────────────────────────
// lib/rubino/panel.js — منطق مشترک پنل روبینو روی Cloudflare Pages Functions
// (معادل functions/api/rubino/*.js)
// ─────────────────────────────────────────────────────────────────────────────
import { changeAuthType, normalizePrivateKeyToPkcs8, randomString } from './crypto.js';
import * as protocol from './protocol.js';
import * as api from './rubino-api.js';
import { detectKind, readDimensions, rubinoType } from './media.js';
import {
  clearPendingLogin,
  clearSession,
  readPendingLogin,
  readSession,
  savePendingLogin,
  saveSession,
  SessionStoreError,
  verifyPanelToken,
} from './panel-store.js';

export const IS_MOCK = () => false; // حالت نمایشی در نسخهٔ Cloudflare لازم نیست

export class PanelError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export function corsPreflight() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '86400',
    },
  });
}

/** بررسی ورود پنل (Bearer token) */
export async function requirePanel(request, env) {
  const header = request.headers.get('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const payload = await verifyPanelToken(env, token);
  if (!payload) throw new PanelError(401, 'نشست پنل منقضی شده است؛ دوباره وارد شوید.', { code: 'PANEL_AUTH' });
  return payload;
}

/** خواندن بدنهٔ JSON با پیام خطای فارسی */
export async function readJson(request) {
  try {
    return (await request.json()) || {};
  } catch {
    throw new PanelError(400, 'بدنهٔ درخواست معتبر نیست (باید JSON باشد).');
  }
}

/** پاسخ خطای یکدست برای همهٔ APIهای روبینو */
export function errorResponse(err) {
  if (err instanceof PanelError) {
    return json({ error: err.message, ...err.extra }, err.status);
  }
  if (err && err.name === 'SessionStoreError') {
    return json({ error: err.message, code: 'SESSION_STORE' }, 503);
  }
  if (err && err.name === 'RubikaError') {
    const status = err.network ? 502 : err.status >= 400 && err.status < 500 ? err.status : 400;
    // خطای شبکه با فهرست تلاش‌ها و راهنمای اقدام برمی‌گردد تا به‌جای «۵۰۲ مبهم»
    // مدیر دقیقاً بداند کدام مراکز داده امتحان شده‌اند و قدم بعدی چیست.
    return json(
      {
        error: err.message,
        code: err.network ? 'NETWORK_BLOCKED' : err.statusDet || 'RUBIKA_ERROR',
        networkBlocked: Boolean(err.network),
        attempts: Array.isArray(err.attempts) ? err.attempts : undefined,
        hint: err.network
          ? 'در پنل → «اتصال حساب» → «بررسی تشخیصی شبکه» را اجرا کنید؛ اگر همهٔ مسیرهای مستقیم بسته بودند، مسیر جایگزین از سرور مدرسه را تنظیم کنید.'
          : err.hint || undefined,
        diagnostics: err.network ? '/rubino/api/diagnostics' : undefined,
      },
      status
    );
  }
  console.error('[rubino]', err);
  return json({ error: (err && err.message) || 'خطای سرور' }, 500);
}

// ── نشست ────────────────────────────────────────────────────────────────────
export async function connectionState(env) {
  const session = await readSession(env);
  if (!session || !session.auth) return { connected: false };
  return {
    connected: true,
    phone: session.phone || null,
    connectedAt: session.connectedAt || null,
    profileId: session.profileId || null,
    profiles: (session.profiles || []).map(api.normalizeProfile).filter(Boolean),
    accountName: session.accountName || null,
    warning: session.profileWarning || null,
  };
}

function requireSessionRecord(session) {
  if (!session || !session.auth) {
    throw new PanelError(401, 'حساب روبینو وصل نیست. ابتدا از بخش «اتصال حساب» وصل شوید.', { code: 'NOT_CONNECTED' });
  }
  return session;
}

export function requireProfileId(session) {
  const id = session.profileId || api.pickProfileId(session.profiles || []);
  if (!id) throw new PanelError(400, 'هیچ صفحهٔ روبینویی برای این حساب پیدا نشد.');
  return id;
}

function profileSnapshot(rawProfiles, preferredId = null) {
  const profiles = rawProfiles.map(api.normalizeProfile).filter((profile) => profile && profile.id);
  const activeId = profiles.some((profile) => profile.id === preferredId)
    ? preferredId
    : (profiles.find((profile) => profile.isDefault) || profiles[0])?.id || null;
  return {
    rawProfiles,
    profiles,
    profileId: activeId,
    accountName: profiles.find((profile) => profile.id === activeId)?.name || null,
  };
}

export async function refreshProfiles(env) {
  const session = requireSessionRecord(await readSession(env));
  const data = await api.getProfileList(session.auth, 30, { env });
  const rawProfiles = api.rawList(data, ['profiles', 'profile_list', 'list']);
  const snapshot = profileSnapshot(rawProfiles, session.profileId);
  const profileWarning = snapshot.profiles.length
    ? null
    : 'ورود انجام شده، اما برای این شماره صفحهٔ روبینویی پیدا نشد. روبینو را در اپ باز کنید، صفحهٔ موردنظر را بسازید یا فعال کنید و دوباره صفحه‌ها را تازه‌سازی کنید.';
  await saveSession(env, {
    ...session,
    profiles: snapshot.rawProfiles,
    profileId: snapshot.profileId,
    accountName: snapshot.accountName,
    profileWarning,
  });
  return { profiles: snapshot.profiles, activeProfileId: snapshot.profileId };
}

export async function selectProfile(env, profileId) {
  const session = requireSessionRecord(await readSession(env));
  const exists = (session.profiles || []).some((p) => (p.id || p.profile_id) === profileId);
  if (!exists) throw new PanelError(400, 'این صفحه در حساب شما نیست.');
  await saveSession(env, { ...session, profileId, profileWarning: null });
  return connectionState(env);
}

export async function disconnect(env) {
  await clearSession(env);
  return { connected: false };
}

// ── ورود حساب ───────────────────────────────────────────────────────────────
export async function startLogin(env, { phone, passKey }) {
  let normalizedPhone;
  try {
    normalizedPhone = protocol.normalizePhone(phone);
  } catch (err) {
    throw new PanelError(400, err.message, { code: 'PHONE_NUMBER_INVALID' });
  }

  const result = await protocol.sendCode(normalizedPhone, { passKey: passKey || null, env });
  if (protocol.passKeyStatus(result.status)) {
    throw new PanelError(401, 'این حساب رمز دومرحله‌ای دارد؛ رمز را وارد و دوباره درخواست کد کنید.', {
      code: 'NEED_PASS_KEY',
      hint: result.hintPassKey || null,
    });
  }
  if (!result.phoneCodeHash || !result.tmp) {
    throw new PanelError(400, 'روبیکا کد ورود را نفرستاد؛ شماره را بررسی کنید یا چند دقیقه بعد دوباره تلاش کنید.');
  }

  // رازها و phone_code_hash در KV رمز می‌شوند؛ مرورگر فقط شناسهٔ موقت را می‌گیرد.
  const challengeId = randomString(40, 'abcdefghijklmnopqrstuvwxyz0123456789');
  await savePendingLogin(env, challengeId, {
    tmp: result.tmp,
    phone: result.phone,
    phoneCodeHash: result.phoneCodeHash,
    createdAt: new Date().toISOString(),
  });
  return { challengeId, phone: result.phone, expiresInSeconds: 600 };
}

export async function verifyLogin(env, { challengeId, code }) {
  const id = String(challengeId || '').trim();
  if (!id || !code) throw new PanelError(400, 'شناسهٔ ورود یا کد پیامک‌شده وارد نشده است.');
  const pending = await readPendingLogin(env, id);
  if (!pending?.phone || !pending?.tmp || !pending?.phoneCodeHash) {
    throw new PanelError(400, 'درخواست ورود منقضی شده است؛ دوباره کد بگیرید.', { code: 'LOGIN_CHALLENGE_EXPIRED' });
  }

  const account = await protocol.signIn({
    phone: pending.phone,
    code,
    phoneCodeHash: pending.phoneCodeHash,
    tmp: pending.tmp,
    env,
  });
  await protocol.registerDevice({ ...account, env });
  await clearPendingLogin(env, id);

  // اول نشست معتبر را نگه می‌داریم؛ اگر بارگیری فهرست صفحه‌ها موقتاً خطا داد،
  // مدیر مجبور به ورود دوباره و گرفتن کد تازه نیست و می‌تواند فهرست را دوباره بخواند.
  await saveSession(env, {
    auth: account.auth,
    privatePkcs8: account.privatePkcs8,
    phone: pending.phone,
    connectedAt: new Date().toISOString(),
    profiles: [],
    profileId: null,
    accountName: null,
    profileWarning: null,
  });
  try {
    await refreshProfiles(env);
  } catch (err) {
    const session = await readSession(env);
    await saveSession(env, {
      ...session,
      profileWarning: `ورود روبیکا موفق شد، اما فهرست صفحه‌های روبینو بارگیری نشد. «تازه‌سازی صفحه‌ها» را بزنید. (${err.message})`,
    });
  }
  return connectionState(env);
}

/** اتصال پیشرفته با نشست موجود؛ برای API روبینو auth کافی است، کلید خصوصی اختیاری است. */
export async function connectWithSession(env, { auth, privateKey, phone }) {
  const cleanAuth = String(auth || '').trim();
  if (cleanAuth.length !== 32) throw new PanelError(400, 'auth باید دقیقاً ۳۲ کاراکتر باشد.');
  let privatePkcs8 = null;
  if (privateKey) {
    try {
      privatePkcs8 = normalizePrivateKeyToPkcs8(privateKey);
    } catch (err) {
      throw new PanelError(400, 'کلید خصوصی معتبر نیست: ' + err.message);
    }
  }

  try {
    await api.getProfileList(cleanAuth, 5, { env });
  } catch (err) {
    throw new PanelError(400, 'این نشست به روبینو وصل نشد: ' + err.message);
  }
  await saveSession(env, {
    auth: cleanAuth,
    privatePkcs8,
    phone: phone ? protocol.normalizePhone(phone) : null,
    connectedAt: new Date().toISOString(),
    profiles: [],
    profileId: null,
    accountName: null,
  });
  try {
    await refreshProfiles(env);
  } catch (err) {
    const session = await readSession(env);
    await saveSession(env, {
      ...session,
      profileWarning: `نشست تأیید شد، اما فهرست صفحه‌های روبینو بارگیری نشد. دوباره تازه‌سازی کنید. (${err.message})`,
    });
  }
  return connectionState(env);
}

// ── پروفایل ────────────────────────────────────────────────────────────────
export async function getProfileInfo(env) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  const data = await api.getMyProfileInfo(session.auth, profileId, { env });
  const candidate = data?.profile || data?.my_profile || data?.profile_info || data;
  return api.normalizeProfile(candidate);
}

export async function updateProfileInfo(env, { name, bio, email }) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  await api.updateProfile(session.auth, profileId, { name, bio, email }, { env });
  return getProfileInfo(env);
}

// ── پست‌ها ─────────────────────────────────────────────────────────────────
export async function listPosts(env, limit = 30) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  const data = await api.getProfilePosts(session.auth, profileId, Math.min(Math.max(Number(limit) || 30, 1), 60), { env });
  return api.rawList(data, ['posts', 'post_list']).map((p) => api.normalizePost(p, profileId));
}

export async function createPost(env, { file, caption, thumbnail, width, height, duration }) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  if (!file) throw new PanelError(400, 'فایلی انتخاب نشده است.');
  const fileName = file.name || 'image.jpg';
  const kind = detectKind(fileName, file.type || '');
  if (!kind) throw new PanelError(400, 'فقط عکس (JPG/PNG/WebP) یا ویدیو (MP4/MOV) قابل ارسال است.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const measured = readDimensions(bytes, kind);
  const thumbBytes = thumbnail && typeof thumbnail !== 'string'
    ? new Uint8Array(await thumbnail.arrayBuffer())
    : null;
  const result = await api.addPost({
    auth: session.auth,
    profileId,
    bytes,
    fileName,
    caption: String(caption || ''),
    postType: rubinoType(kind),
    width: Number(width) > 0 ? Number(width) : measured.width,
    height: Number(height) > 0 ? Number(height) : measured.height,
    duration,
    thumbnailBytes: thumbBytes,
    thumbnailFileName: thumbnail?.name || 'post-thumbnail.jpg',
    env,
  });
  const post = result?.post || result;
  return api.normalizePost(post && typeof post === 'object' ? post : {}, profileId);
}

// ── استوری ─────────────────────────────────────────────────────────────────
export async function listStories(env) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  const data = await api.getProfileStories(session.auth, profileId, 50, { env });
  return api.rawList(data, ['stories', 'story_list']).map((s) => {
    const normalized = api.normalizePost(s, profileId);
    return {
      id: s.story_id || s.id || null,
      type: s.story_type || s.type || 'Picture',
      createdAt: normalized.createdAt,
      views: normalized.views,
      duration: Number(s.duration) || 15,
    };
  });
}

export async function createStory(env, { file, duration, thumbnail, width, height }) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  if (!file) throw new PanelError(400, 'فایلی انتخاب نشده است.');
  const fileName = file.name || 'story.jpg';
  const kind = detectKind(fileName, file.type || '');
  if (!kind) throw new PanelError(400, 'فقط عکس یا ویدیو برای استوری قابل ارسال است.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const measured = readDimensions(bytes, kind);
  const thumbBytes = thumbnail && typeof thumbnail !== 'string'
    ? new Uint8Array(await thumbnail.arrayBuffer())
    : null;
  const result = await api.addStory({
    auth: session.auth,
    profileId,
    bytes,
    fileName,
    storyType: rubinoType(kind),
    width: Number(width) > 0 ? Number(width) : measured.width,
    height: Number(height) > 0 ? Number(height) : measured.height,
    duration: Math.min(Math.max(Number(duration) || 15, 5), 60),
    thumbnailBytes: thumbBytes,
    thumbnailFileName: thumbnail?.name || 'story-thumbnail.jpg',
    env,
  });
  return result?.story || result;
}

// ── نظرات و لایک ────────────────────────────────────────────────────────────
export async function listComments(env, { postId, postProfileId }) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  if (!postId) throw new PanelError(400, 'شناسهٔ پست لازم است.');
  const data = await api.getComments(session.auth, profileId, { postId, postProfileId }, { env });
  return api.rawList(data, ['comments', 'comment_list']).map(api.normalizeComment);
}

export async function replyComment(env, { postId, postProfileId, text }) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  if (!postId) throw new PanelError(400, 'شناسهٔ پست لازم است.');
  if (!text || !String(text).trim()) throw new PanelError(400, 'متن پاسخ خالی است.');
  await api.addComment(session.auth, profileId, { postId, postProfileId, text: String(text).trim() }, { env });
  return { ok: true };
}

export async function toggleLike(env, { postId, postProfileId, like }) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  if (!postId) throw new PanelError(400, 'شناسهٔ پست لازم است.');
  await api.likePost(session.auth, profileId, { postId, postProfileId, like: like !== false }, { env });
  return { ok: true };
}

export { changeAuthType };
