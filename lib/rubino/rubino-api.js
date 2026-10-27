// ─────────────────────────────────────────────────────────────────────────────
// متدهای شبکهٔ اجتماعی روبینو. API نسخهٔ صفر است و با auth خام کار می‌کند.
// نشانی روبینو بین چند DC چرخش دارد؛ به rubino12 ثابت تکیه نمی‌کنیم.
// ─────────────────────────────────────────────────────────────────────────────
import { CLIENTS, RubikaError } from './protocol.js';

const CHUNK = 131072; // ۱۲۸ کیلوبایت در هر بخش آپلود
const CALL_TIMEOUT = 60000;
const RUBINO_DC_COUNT = 10;
let nextDc = Math.floor(Math.random() * RUBINO_DC_COUNT);

function nextRubinoUrl() {
  const url = `https://rubino${nextDc + 1}.iranlms.ir/`;
  nextDc = (nextDc + 1) % RUBINO_DC_COUNT;
  return url;
}

function rnd() {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return 100000 + (bytes[0] % 900000000);
}

function trustedUploadUrl(value) {
  try {
    const url = new URL(String(value || ''));
    const host = url.hostname.toLowerCase();
    const trustedHost = ['iranlms.ir', 'rubika.ir'].some((domain) => host === domain || host.endsWith(`.${domain}`));
    if (url.protocol !== 'https:' || !trustedHost || url.username || url.password) throw new Error('untrusted');
    return url.href;
  } catch {
    throw new RubikaError('روبینو نشانی امن و معتبر برای آپلود فایل برنگرداند.');
  }
}

export async function rubinoCall(auth, method, data = {}, { timeoutMs = CALL_TIMEOUT } = {}) {
  const url = nextRubinoUrl();
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'okhttp/3.12.1',
      },
      body: JSON.stringify({ api_version: '0', auth, client: CLIENTS.android, method, data }),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const timeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    throw new RubikaError(
      timeout
        ? 'پاسخ سرور روبینو خیلی دیر شد (timeout). مسیر شبکهٔ سرور پنل تا روبینو را بررسی کنید.'
        : 'ارتباط با سرور روبینو برقرار نشد؛ دسترسی شبکهٔ سرور پنل و وضعیت مرکز دادهٔ روبینو را بررسی کنید.',
      { method, network: true }
    );
  }

  let text;
  try {
    text = await res.text();
  } catch {
    throw new RubikaError('خواندن پاسخ سرور روبینو نیمه‌کاره ماند؛ مسیر شبکه را دوباره امتحان کنید.', {
      status: res.status,
      method,
      network: true,
    });
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new RubikaError('پاسخ روبینو قابل خواندن نبود؛ نشانی مرکز داده یا مسیر شبکه را بررسی کنید.', {
      status: res.status,
      method,
      network: res.status >= 500,
    });
  }
  if (!res.ok && (!json.status || String(json.status).toUpperCase() === 'OK')) {
    throw new RubikaError(`سرور روبینو پاسخ HTTP ${res.status} داد.`, {
      status: res.status,
      method,
      network: res.status >= 500,
    });
  }
  const ok = !json.status || String(json.status).toUpperCase() === 'OK';
  if (!ok) {
    const det = json.status_det || json.status;
    const map = {
      NOT_REGISTERED: 'نشست حساب معتبر نیست؛ دوباره وصل شوید.',
      INVALID_AUTH: 'نشست حساب معتبر نیست؛ دوباره وصل شوید.',
      TOO_REQUESTS: 'روبینو موقتاً درخواست‌های زیاد را محدود کرده است؛ کمی بعد تلاش کنید.',
      INVALID_INPUT: 'اطلاعات ارسالی به روبینو نامعتبر بود.',
    };
    throw new RubikaError(map[det] || `روبینو خطا داد: ${det}`, { status: res.status, statusDet: det, method });
  }
  return json.data ?? json;
}

// ── آپلود ───────────────────────────────────────────────────────────────────
export async function uploadMedia({ auth, profileId, bytes, fileName, fileType = 'Picture' }) {
  const size = bytes.byteLength;
  const requestInfo = await rubinoCall(auth, 'requestUploadFile', {
    file_name: fileName,
    file_size: size,
    file_type: fileType,
    profile_id: profileId,
  });

  const fileId = requestInfo.file_id;
  const hashFileRequest = requestInfo.hash_file_request;
  const serverUrl = requestInfo.server_url ? trustedUploadUrl(requestInfo.server_url) : null;
  if (!fileId || !hashFileRequest || !serverUrl) {
    throw new RubikaError('روبینو آدرس آپلود فایل را برنگرداند.');
  }

  const totalParts = Math.max(1, Math.ceil(size / CHUNK));
  let last = null;
  for (let part = 1; part <= totalParts; part++) {
    const start = (part - 1) * CHUNK;
    const chunk = bytes.slice(start, Math.min(start + CHUNK, size));
    const headers = {
      auth,
      'chunk-size': String(chunk.byteLength),
      'part-number': String(part),
      'total-part': String(totalParts),
      'file-id': String(fileId),
      'hash-file-request': hashFileRequest,
      'content-type': 'application/octet-stream',
      'accept-encoding': 'gzip',
      'user-agent': 'okhttp/3.12.1',
    };

    let ok = false;
    let lastErr = null;
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      try {
        const res = await fetch(serverUrl, {
          method: 'POST',
          headers,
          body: chunk,
          redirect: 'error',
          signal: AbortSignal.timeout(120000),
        });
        const text = await res.text();
        let json;
        try {
          json = JSON.parse(text);
        } catch {
          throw new Error('پاسخ آپلود نامعتبر بود');
        }
        if (!res.ok || (json.status && String(json.status).toUpperCase() !== 'OK')) {
          throw new Error(json.status_det || `کد ${res.status}`);
        }
        last = json.data;
        ok = true;
      } catch (err) {
        lastErr = err;
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      }
    }
    if (!ok) {
      throw new RubikaError(
        `آپلود فایل در بخش ${part} از ${totalParts} ناموفق بود${lastErr ? ' (' + lastErr.message + ')' : ''}`
      );
    }
  }

  const hashFileReceive = last?.hash_file_receive;
  if (!hashFileReceive) throw new RubikaError('روبینو تأییدیهٔ نهایی آپلود را نداد.');
  return { fileId, hashFileReceive };
}

// ── پست و استوری ────────────────────────────────────────────────────────────
export async function addPost({
  auth,
  profileId,
  bytes,
  fileName,
  caption = '',
  postType = 'Picture',
  width,
  height,
  duration,
  thumbnailBytes = null,
  thumbnailFileName = 'thumbnail.jpg',
}) {
  const media = await uploadMedia({ auth, profileId, bytes, fileName, fileType: postType });
  let thumbnail = media;
  if (/video/i.test(postType) && thumbnailBytes?.byteLength) {
    thumbnail = await uploadMedia({
      auth,
      profileId,
      bytes: thumbnailBytes,
      fileName: thumbnailFileName,
      fileType: 'Picture',
    });
  }

  const data = {
    caption: caption || null,
    file_id: media.fileId,
    hash_file_receive: media.hashFileReceive,
    height: String(Math.round(height || 720)),
    width: String(Math.round(width || 720)),
    is_multi_file: false,
    post_type: postType,
    rnd: rnd(),
    thumbnail_file_id: thumbnail.fileId,
    thumbnail_hash_file_receive: thumbnail.hashFileReceive,
    profile_id: profileId,
  };
  if (/video/i.test(postType)) {
    data.snapshot_file_id = thumbnail.fileId;
    data.snapshot_hash_file_receive = thumbnail.hashFileReceive;
    if (Number.isFinite(Number(duration)) && Number(duration) > 0) data.duration = String(Number(duration));
  }
  return rubinoCall(auth, 'addPost', data, { timeoutMs: 120000 });
}

export async function addStory({
  auth,
  profileId,
  bytes,
  fileName,
  storyType = 'Picture',
  width,
  height,
  duration = 15,
  thumbnailBytes = null,
  thumbnailFileName = 'story-thumbnail.jpg',
}) {
  const media = await uploadMedia({ auth, profileId, bytes, fileName, fileType: storyType });
  let thumbnail = media;
  if (/video/i.test(storyType) && thumbnailBytes?.byteLength) {
    thumbnail = await uploadMedia({
      auth,
      profileId,
      bytes: thumbnailBytes,
      fileName: thumbnailFileName,
      fileType: 'Picture',
    });
  }
  const data = {
    duration: String(duration),
    file_id: media.fileId,
    hash_file_receive: media.hashFileReceive,
    height: String(Math.round(height || 1920)),
    width: String(Math.round(width || 1080)),
    profile_id: profileId,
    rnd: rnd(),
    story_type: storyType,
    thumbnail_file_id: thumbnail.fileId,
    thumbnail_hash_file_receive: thumbnail.hashFileReceive,
  };
  if (/video/i.test(storyType)) {
    data.snapshot_file_id = thumbnail.fileId;
    data.snapshot_hash_file_receive = thumbnail.hashFileReceive;
  }
  return rubinoCall(auth, 'addStory', data, { timeoutMs: 120000 });
}

// ── خواندن/نوشتن اطلاعات ────────────────────────────────────────────────────
export const getProfileList = (auth, limit = 30) =>
  rubinoCall(auth, 'getProfileList', { equal: false, limit, sort: 'FromMax' });

export const getMyProfileInfo = (auth, profileId) => rubinoCall(auth, 'getMyProfileInfo', { profile_id: profileId });

// در پروتکل روبینو، پست‌های صفحه از getRecentFollowingPosts خوانده می‌شوند.
export const getProfilePosts = (auth, profileId, limit = 30) =>
  rubinoCall(auth, 'getRecentFollowingPosts', {
    equal: false,
    limit,
    sort: 'FromMax',
    target_profile_id: profileId,
    profile_id: profileId,
  });

// نام متد در API روبینو جمع است: getProfilesStories.
export const getProfileStories = (auth, profileId, limit = 50) =>
  rubinoCall(auth, 'getProfilesStories', { limit, profile_id: profileId });

export const getComments = (auth, profileId, { postId, postProfileId, limit = 50 }) =>
  rubinoCall(auth, 'getComments', {
    equal: false,
    limit,
    sort: 'FromMax',
    post_id: postId,
    profile_id: profileId,
    post_profile_id: postProfileId || profileId,
  });

export const addComment = (auth, profileId, { postId, postProfileId, text }) =>
  rubinoCall(auth, 'addComment', {
    content: text,
    post_id: postId,
    post_profile_id: postProfileId || profileId,
    rnd: String(rnd()),
    profile_id: profileId,
  });

export const likePost = (auth, profileId, { postId, postProfileId, like = true }) =>
  rubinoCall(auth, 'likePostAction', {
    action_type: like ? 'Like' : 'Unlike',
    post_id: postId,
    post_profile_id: postProfileId || profileId,
    profile_id: profileId,
  });

export const updateProfile = (auth, profileId, { name, bio, email }) => {
  const data = { profile_id: profileId };
  if (name) data.name = name;
  if (bio !== undefined) data.bio = bio;
  if (email !== undefined) data.email = email;
  return rubinoCall(auth, 'updateProfile', data);
};

// ── نرمال‌سازی پاسخ‌ها (ساختار پاسخ‌ها بین نسخه‌ها کمی فرق دارد) ─────────────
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
  const type = (p.post_type || p.postType || p.type || 'Picture').toString();
  return {
    id,
    profileId,
    caption: p.caption ?? p.text ?? p.content ?? '',
    type,
    isVideo: /video/i.test(type),
    createdAt: normalizeTime(p.created_time || p.createdTime || p.date || p.send_time),
    likes: num(p.like_count, p.likes_count, p.like, p.likes),
    comments: num(p.comment_count, p.comments_count, p.comments),
    views: num(p.view_count, p.viewCount, p.seen_count, p.views),
    shareLink: p.share_link || p.shareLink || p.share_string || (id ? `https://rubika.ir/post/${id}` : null),
  };
}

export function normalizeComment(c) {
  return {
    id: c.comment_id || c.id || null,
    postId: c.post_id || c.postId || null,
    author: c.author_name || c.name || c.sender_name || c.profile_name || 'کاربر روبینو',
    text: c.content ?? c.text ?? '',
    createdAt: normalizeTime(c.created_time || c.time || c.date),
  };
}

export function rawList(data, keys) {
  if (!data) return [];
  if (Array.isArray(data)) return data;
  for (const k of keys) {
    if (Array.isArray(data[k])) return data[k];
    if (data[k] && Array.isArray(data[k].posts)) return data[k].posts;
  }
  const firstArray = Object.values(data).find((v) => Array.isArray(v));
  return firstArray || [];
}

export function pickProfileId(profiles) {
  const arr = Array.isArray(profiles) ? profiles : [];
  const preferred = arr.find((p) => p && (p.is_default || p.is_default_profile)) || arr[0];
  return preferred ? preferred.id || preferred.profile_id || null : null;
}
