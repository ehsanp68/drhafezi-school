// ─────────────────────────────────────────────────────────────────────────────
// lib/rubino/panel.js — منطق مشترک پنل روبینو روی Cloudflare Pages Functions
// (معادل functions/api/rubino/*.js)
// ─────────────────────────────────────────────────────────────────────────────
import { changeAuthType, normalizePrivateKeyToPkcs8 } from './crypto.js';
import * as protocol from './protocol.js';
import * as api from './rubino-api.js';
import { detectKind, readDimensions, rubinoType } from './media.js';
import { clearSession, readSession, saveSession, verifyPanelToken } from './panel-store.js';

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
  if (err && err.name === 'RubikaError') {
    return json(
      {
        error: err.message,
        code: err.network ? 'NETWORK_BLOCKED' : err.statusDet || 'RUBIKA_ERROR',
        networkBlocked: Boolean(err.network),
      },
      err.network ? 502 : 400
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

export async function refreshProfiles(env) {
  const session = requireSessionRecord(await readSession(env));
  const data = await api.getProfileList(session.auth, 30);
  const rawProfiles = api.rawList(data, ['profiles', 'profile_list', 'list']);
  const profiles = rawProfiles.map(api.normalizeProfile).filter((p) => p && p.id);
  const activeId =
    session.profileId && profiles.some((p) => p.id === session.profileId)
      ? session.profileId
      : (profiles.find((p) => p.isDefault) || profiles[0])?.id || null;
  await saveSession(env, {
    ...session,
    profiles: rawProfiles,
    profileId: activeId,
    accountName: profiles.find((p) => p.id === activeId)?.name || null,
  });
  return { profiles, activeProfileId: activeId };
}

export async function selectProfile(env, profileId) {
  const session = requireSessionRecord(await readSession(env));
  const exists = (session.profiles || []).some((p) => (p.id || p.profile_id) === profileId);
  if (!exists) throw new PanelError(400, 'این صفحه در حساب شما نیست.');
  await saveSession(env, { ...session, profileId });
  return connectionState(env);
}

export async function disconnect(env) {
  await clearSession(env);
  return { connected: false };
}

// ── ورود حساب ───────────────────────────────────────────────────────────────
export async function startLogin(env, { phone, passKey }) {
  if (!phone) throw new PanelError(400, 'شمارهٔ موبایل را وارد کنید.');
  const result = await protocol.sendCode(phone, { passKey: passKey || null });
  if (result.status === 'SendPassKey') {
    throw new PanelError(401, 'این حساب رمز دومرحله‌ای دارد؛ رمز را وارد کنید.', {
      code: 'NEED_PASS_KEY',
      hint: result.hintPassKey || null,
    });
  }
  if (!result.phoneCodeHash) throw new PanelError(400, 'روبیکا کد ورود را نفرستاد؛ شمارهٔ موبایل را بررسی کنید.');
  return { tmp: result.tmp, phone: result.phone, phoneCodeHash: result.phoneCodeHash, hintPassKey: result.hintPassKey };
}

export async function verifyLogin(env, { phone, code, phoneCodeHash, tmp }) {
  if (!phone || !code || !phoneCodeHash || !tmp) throw new PanelError(400, 'اطلاعات ورود ناقص است.');
  const account = await protocol.signIn({ phone, code, phoneCodeHash, tmp });
  await protocol.registerDevice(account);
  await saveSession(env, {
    auth: account.auth,
    privatePkcs8: account.privatePkcs8,
    phone: protocol.normalizePhone(phone),
    connectedAt: new Date().toISOString(),
  });
  await refreshProfiles(env);
  return connectionState(env);
}

/** اتصال با نشست آماده (auth + کلید خصوصی) — راه جایگزین وقتی کد پیامکی نمی‌آید */
export async function connectWithSession(env, { auth, privateKey, phone }) {
  const cleanAuth = String(auth || '').trim();
  if (cleanAuth.length !== 32) throw new PanelError(400, 'auth باید دقیقاً ۳۲ کاراکتر باشد.');
  let privatePkcs8;
  try {
    privatePkcs8 = normalizePrivateKeyToPkcs8(privateKey);
  } catch (err) {
    throw new PanelError(400, 'کلید خصوصی معتبر نیست: ' + err.message);
  }
  // آزمون کلید: یک درخواست ساده به روبینو
  try {
    await protocol.callMethod({ auth: cleanAuth, privatePkcs8, method: 'getProfileList', input: { equal: false, limit: 5, sort: 'FromMax' } });
  } catch (err) {
    throw new PanelError(400, 'این نشست کار نمی‌کند: ' + err.message);
  }
  await saveSession(env, {
    auth: cleanAuth,
    privatePkcs8,
    phone: phone ? protocol.normalizePhone(phone) : null,
    connectedAt: new Date().toISOString(),
  });
  await refreshProfiles(env);
  return connectionState(env);
}

// ── پروفایل ────────────────────────────────────────────────────────────────
export async function getProfileInfo(env) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  const data = await api.getMyProfileInfo(session.auth, profileId);
  const candidate = data?.profile || data?.my_profile || data?.profile_info || data;
  return api.normalizeProfile(candidate);
}

export async function updateProfileInfo(env, { name, bio, email }) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  await api.updateProfile(session.auth, profileId, { name, bio, email });
  return getProfileInfo(env);
}

// ── پست‌ها ─────────────────────────────────────────────────────────────────
export async function listPosts(env, limit = 30) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  const data = await api.getProfilePosts(session.auth, profileId, Math.min(Math.max(Number(limit) || 30, 1), 60));
  return api.rawList(data, ['posts', 'post_list']).map((p) => api.normalizePost(p, profileId));
}

export async function createPost(env, { file, caption }) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  if (!file) throw new PanelError(400, 'فایلی انتخاب نشده است.');
  const fileName = file.name || 'image.jpg';
  const kind = detectKind(fileName, file.type || '');
  if (!kind) throw new PanelError(400, 'فقط عکس (JPG/PNG/WebP) یا ویدیو (MP4/MOV) قابل ارسال است.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const dims = readDimensions(bytes, kind);
  const result = await api.addPost({
    auth: session.auth,
    profileId,
    bytes,
    fileName,
    caption: String(caption || ''),
    postType: rubinoType(kind),
    width: dims.width,
    height: dims.height,
  });
  const post = result?.post || result;
  return api.normalizePost(post && typeof post === 'object' ? post : {}, profileId);
}

// ── استوری ─────────────────────────────────────────────────────────────────
export async function listStories(env) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  const data = await api.getProfileStories(session.auth, profileId);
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

export async function createStory(env, { file, duration }) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  if (!file) throw new PanelError(400, 'فایلی انتخاب نشده است.');
  const fileName = file.name || 'story.jpg';
  const kind = detectKind(fileName, file.type || '');
  if (!kind) throw new PanelError(400, 'فقط عکس یا ویدیو برای استوری قابل ارسال است.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const dims = readDimensions(bytes, kind);
  const result = await api.addStory({
    auth: session.auth,
    profileId,
    bytes,
    fileName,
    storyType: rubinoType(kind),
    width: dims.width,
    height: dims.height,
    duration: Math.min(Math.max(Number(duration) || 15, 1), 60),
  });
  return result?.story || result;
}

// ── نظرات و لایک ────────────────────────────────────────────────────────────
export async function listComments(env, { postId, postProfileId }) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  if (!postId) throw new PanelError(400, 'شناسهٔ پست لازم است.');
  const data = await api.getComments(session.auth, profileId, { postId, postProfileId });
  return api.rawList(data, ['comments', 'comment_list']).map(api.normalizeComment);
}

export async function replyComment(env, { postId, postProfileId, text }) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  if (!postId) throw new PanelError(400, 'شناسهٔ پست لازم است.');
  if (!text || !String(text).trim()) throw new PanelError(400, 'متن پاسخ خالی است.');
  await api.addComment(session.auth, profileId, { postId, postProfileId, text: String(text).trim() });
  return { ok: true };
}

export async function toggleLike(env, { postId, postProfileId, like }) {
  const session = requireSessionRecord(await readSession(env));
  const profileId = requireProfileId(session);
  if (!postId) throw new PanelError(400, 'شناسهٔ پست لازم است.');
  await api.likePost(session.auth, profileId, { postId, postProfileId, like: like !== false });
  return { ok: true };
}

export { changeAuthType };
