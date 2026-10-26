// ─────────────────────────────────────────────────────────────────────────────
// service.js — لایهٔ میانی پنل: همهٔ کارهایی که پنل انجام می‌دهد اینجا جمع شده‌اند
// تا سرور (server.js) ساده بماند و حالت نمایشی (mock) هم از همان‌جا انتخاب شود.
// ─────────────────────────────────────────────────────────────────────────────
import * as rubika from './rubika.js';
import * as rubino from './rubino.js';
import mock from './mock.js';
import { readSession, saveSession, patchSession, clearSession } from './store.js';
import { detectKind, readDimensions, rubinoType } from './media.js';

export const IS_MOCK = process.env.RUBINO_MOCK === '1';

function requireSession() {
  const session = readSession();
  if (!session || !session.auth) {
    const err = new Error('حساب روبینو وصل نیست. ابتدا از بخش «اتصال حساب» وصل شوید.');
    err.status = 401;
    err.code = 'NOT_CONNECTED';
    throw err;
  }
  return session;
}

function requireProfile(session) {
  const id = session.profileId || rubino.pickProfileId({ profiles: session.profiles });
  if (!id) {
    const err = new Error('هیچ صفحهٔ روبینویی برای این حساب پیدا نشد.');
    err.status = 400;
    throw err;
  }
  return id;
}

// ── نرمال‌سازی پاسخ‌های روبینو (ساختار پاسخ‌ها بین نسخه‌ها کمی فرق دارد) ──
function num(...vals) {
  for (const v of vals) if (typeof v === 'number' && Number.isFinite(v)) return v;
  return 0;
}

function normalizeTime(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return Date.now();
  return n > 1e12 ? n : n * 1000;
}

export function normalizeProfile(p) {
  if (!p) return null;
  return {
    id: p.id || p.profile_id || p.profileId || null,
    name: p.name || p.title || p.first_name || 'بدون نام',
    username: p.username || p.user_name || null,
    bio: p.bio || p.description || '',
    email: p.email || '',
    followers: num(p.follower_count, p.followers_count, p.follower, p.followers),
    following: num(p.following_count, p.followings_count, p.following),
    posts: num(p.post_count, p.posts_count, p.post),
    isDefault: Boolean(p.is_default || p.is_default_profile),
  };
}

export function normalizePost(p, fallbackProfileId) {
  const id = p.post_id || p.postId || p.id || null;
  const profileId = p.profile_id || p.profileId || fallbackProfileId || null;
  const caption = p.caption ?? p.text ?? p.content ?? '';
  const type = (p.post_type || p.postType || p.type || 'Picture').toString();
  return {
    id,
    profileId,
    caption,
    type,
    isVideo: /video/i.test(type),
    createdAt: normalizeTime(p.created_time || p.createdTime || p.date || p.send_time),
    likes: num(p.like_count, p.likes_count, p.like, p.likes),
    comments: num(p.comment_count, p.comments_count, p.comments),
    views: num(p.view_count, p.viewCount, p.seen_count, p.views),
    shareLink: p.share_link || p.shareLink || p.share_string || (id ? `https://rubika.ir/post/${id}` : null),
    raw: p,
  };
}

function normalizeComment(c) {
  return {
    id: c.comment_id || c.id || null,
    postId: c.post_id || c.postId || null,
    author: c.author_name || c.name || c.sender_name || c.profile_name || 'کاربر روبینو',
    text: c.content ?? c.text ?? '',
    createdAt: normalizeTime(c.created_time || c.time || c.date),
  };
}

function rawList(data, keys) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  for (const k of keys) {
    if (Array.isArray(data[k])) return data[k];
    if (data[k] && Array.isArray(data[k].posts)) return data[k].posts;
  }
  const firstArray = Object.values(data).find((v) => Array.isArray(v));
  return firstArray || [];
}

// ── وضعیت اتصال ────────────────────────────────────────────────────────────
export function connectionState() {
  const session = readSession();
  if (!session || !session.auth) return { connected: false, mock: IS_MOCK };
  return {
    connected: true,
    mock: IS_MOCK,
    phone: session.phone || null,
    connectedAt: session.connectedAt || null,
    profileId: session.profileId || null,
    profiles: (session.profiles || []).map(normalizeProfile).filter(Boolean),
    accountName: session.accountName || null,
  };
}

// ── ورود/اتصال حساب ────────────────────────────────────────────────────────
export async function requestLoginCode(phone, passKey) {
  if (IS_MOCK) return mock.sendCode(phone);
  const res = await rubika.sendCode(phone, { passKey });
  if (res.status === 'SendPassKey') {
    const err = new Error('این حساب رمز دومرحله‌ای دارد؛ رمز را وارد کنید.');
    err.status = 401;
    err.code = 'NEED_PASS_KEY';
    err.hint = res.hintPassKey;
    throw err;
  }
  if (!res.phoneCodeHash) {
    throw new Error('روبیکا کد ورود را نفروست؛ شمارهٔ موبایل را بررسی کنید.');
  }
  return res;
}

export async function verifyLoginCode({ phone, code, phoneCodeHash, tmp }) {
  if (IS_MOCK) {
    const account = await mock.signIn();
    const session = saveSession({
      auth: account.auth,
      privateKey: account.privateKey,
      phone: phone || '989120000000',
      profileId: mock.profile.id,
      profiles: [mock.profile],
      accountName: mock.profile.name,
      connectedAt: new Date().toISOString(),
    });
    return connectionStateOf(session);
  }
  const account = await rubika.signIn({ phone, code, phoneCodeHash, tmp });
  try {
    await rubika.registerDevice({ auth: account.auth, privateKey: account.privateKey });
  } catch {
    /* ثبت دستگاه اختیاری است و نباید جلوی ورود را بگیرد */
  }
  const session = saveSession({
    auth: account.auth,
    privateKey: account.privateKey,
    phone: rubika.normalizePhone(phone),
    connectedAt: new Date().toISOString(),
  });
  await refreshProfiles(session);
  return connectionState();
}

/** اتصال با نشست آماده (auth + کلید خصوصی) — راه جایگزین وقتی کد پیامکی نمی‌آید */
export async function connectWithSession({ auth, privateKey, phone }) {
  const cleanAuth = String(auth || '').trim();
  const cleanKey = String(privateKey || '').replace(/\\n/g, '\n').trim();
  if (cleanAuth.length !== 32) {
    const err = new Error('auth باید دقیقاً ۳۲ کاراکتر باشد.');
    err.status = 400;
    throw err;
  }
  if (!cleanKey.includes('BEGIN RSA PRIVATE KEY') && !cleanKey.includes('BEGIN PRIVATE KEY')) {
    const err = new Error('کلید خصوصی معتبر نیست (باید با BEGIN RSA PRIVATE KEY شروع شود).');
    err.status = 400;
    throw err;
  }
  const session = saveSession({
    auth: cleanAuth,
    privateKey: cleanKey,
    phone: phone || null,
    connectedAt: new Date().toISOString(),
  });
  await refreshProfiles(session);
  return connectionState();
}

export async function refreshProfiles(sessionArg) {
  const session = sessionArg || requireSession();
  if (IS_MOCK) {
    const profiles = mock.profiles();
    patchSession({ profiles, profileId: profiles[0].id, accountName: profiles[0].name });
    return profiles.map(normalizeProfile);
  }
  const data = await rubino.getProfileList(session.auth, { limit: 30 });
  const rawProfiles = rawList(data, ['profiles', 'profile_list', 'list']);
  const profiles = rawProfiles.map(normalizeProfile).filter((p) => p && p.id);
  const activeId =
    session.profileId && profiles.some((p) => p.id === session.profileId)
      ? session.profileId
      : (profiles.find((p) => p.isDefault) || profiles[0])?.id || null;
  patchSession({
    profiles: rawProfiles,
    profileId: activeId,
    accountName: profiles.find((p) => p.id === activeId)?.name || null,
  });
  return profiles;
}

export function selectProfile(profileId) {
  const session = requireSession();
  const exists = (session.profiles || []).some((p) => (p.id || p.profile_id) === profileId);
  if (!exists) {
    const err = new Error('این صفحه در حساب شما نیست.');
    err.status = 400;
    throw err;
  }
  patchSession({ profileId });
  return connectionState();
}

export function disconnect() {
  clearSession();
  return { connected: false };
}

// ── پروفایل ────────────────────────────────────────────────────────────────
export async function getProfileInfo() {
  const session = requireSession();
  const profileId = requireProfile(session);
  if (IS_MOCK) return normalizeProfile(await mock.profileInfo());
  const data = await rubino.getMyProfileInfo(session.auth, profileId);
  const candidate = data?.profile || data?.my_profile || data?.profile_info || data;
  return normalizeProfile(candidate);
}

export async function updateProfileInfo({ name, bio, email }) {
  const session = requireSession();
  const profileId = requireProfile(session);
  if (IS_MOCK) return normalizeProfile(await mock.updateProfile({ name, bio, email }));
  await rubino.updateProfile(session.auth, profileId, { name, bio, email });
  return getProfileInfo();
}

// ── پست‌ها ─────────────────────────────────────────────────────────────────
export async function listPosts(limit = 30) {
  const session = requireSession();
  const profileId = requireProfile(session);
  if (IS_MOCK) return mock.listPosts(limit);
  const data = await rubino.getProfilePosts(session.auth, profileId, { targetProfileId: profileId, limit });
  return rawList(data, ['posts', 'post_list']).map((p) => normalizePost(p, profileId));
}

export async function createPost({ buffer, fileName, mime, caption = '' }) {
  const session = requireSession();
  const profileId = requireProfile(session);
  const kind = detectKind(fileName, mime);
  if (!kind) {
    const err = new Error('فقط عکس (JPG/PNG/WebP) یا ویدیو (MP4/MOV) قابل ارسال است.');
    err.status = 400;
    throw err;
  }
  const dims = readDimensions(buffer, kind);
  if (IS_MOCK) return normalizePost(await mock.createPost({ caption, kind }), mock.profile.id);
  const result = await rubino.addPost({
    auth: session.auth,
    profileId,
    buffer,
    fileName,
    caption,
    postType: rubinoType(kind),
    width: dims.width,
    height: dims.height,
  });
  const post = result?.post || result;
  return normalizePost(post && typeof post === 'object' ? post : {}, profileId);
}

// ── استوری‌ها ──────────────────────────────────────────────────────────────
export async function listStories() {
  const session = requireSession();
  const profileId = requireProfile(session);
  if (IS_MOCK) return mock.listStories();
  const data = await rubino.getProfileStories(session.auth, profileId);
  return rawList(data, ['stories', 'story_list']).map((s) => ({
    id: s.story_id || s.id || null,
    type: s.story_type || s.type || 'Picture',
    createdAt: normalizeTime(s.created_time || s.date),
    views: num(s.view_count, s.views_count, s.view),
    duration: num(s.duration, 15),
  }));
}

export async function createStory({ buffer, fileName, mime, duration = 15 }) {
  const session = requireSession();
  const profileId = requireProfile(session);
  const kind = detectKind(fileName, mime);
  if (!kind) {
    const err = new Error('فقط عکس یا ویدیو برای استوری قابل ارسال است.');
    err.status = 400;
    throw err;
  }
  const dims = readDimensions(buffer, kind);
  if (IS_MOCK) return mock.createStory({ kind, duration });
  const result = await rubino.addStory({
    auth: session.auth,
    profileId,
    buffer,
    fileName,
    storyType: rubinoType(kind),
    width: dims.width,
    height: dims.height,
    duration,
  });
  return result?.story || result;
}

// ── کامنت‌ها ───────────────────────────────────────────────────────────────
export async function listComments({ postId, postProfileId }) {
  const session = requireSession();
  const profileId = requireProfile(session);
  if (IS_MOCK) return mock.listComments();
  const data = await rubino.getComments(session.auth, profileId, {
    postId,
    postProfileId: postProfileId || profileId,
  });
  return rawList(data, ['comments', 'comment_list']).map(normalizeComment);
}

export async function replyComment({ postId, postProfileId, text }) {
  const session = requireSession();
  const profileId = requireProfile(session);
  if (!text || !String(text).trim()) {
    const err = new Error('متن پاسخ خالی است.');
    err.status = 400;
    throw err;
  }
  if (IS_MOCK) return mock.addComment({ postId, text });
  await rubino.addComment(session.auth, profileId, {
    postId,
    postProfileId: postProfileId || profileId,
    text: String(text).trim(),
  });
  return { ok: true };
}

export async function toggleLike({ postId, postProfileId, like }) {
  const session = requireSession();
  const profileId = requireProfile(session);
  if (IS_MOCK) return { ok: true };
  await rubino.likePost(session.auth, profileId, { postId, postProfileId: postProfileId || profileId, like });
  return { ok: true };
}

function connectionStateOf() {
  return connectionState();
}
