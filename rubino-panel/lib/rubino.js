// ─────────────────────────────────────────────────────────────────────────────
// rubino.js — متدهای شبکهٔ اجتماعی روبینو (همان پروتکل اپ رسمی)
//
// تفاوت مهم با پیام‌رسان روبیکا: درخواست‌های روبینو رمزنگاری نمی‌شوند و به
// سرویس rubino12.iranlms.ir می‌روند؛ فقط «auth» حساب لازم است.
// ─────────────────────────────────────────────────────────────────────────────
import { CLIENTS, RUBINO_URL, RubikaError, USER_AGENT, randomString } from './rubika.js';

const CHUNK = 131072; // ۱۲۸ کیلوبایت — اندازهٔ هر بخش آپلود طبق پروتکل

function rnd() {
  return Math.floor(100000 + Math.random() * 899999999);
}

async function rubinoCall(auth, method, data = {}, { timeoutMs = 60000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(RUBINO_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Origin: 'https://web.rubika.ir',
        Referer: 'https://web.rubika.ir/',
        'User-Agent': USER_AGENT,
      },
      body: JSON.stringify({ api_version: '0', auth, client: CLIENTS.android, method, data }),
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw new RubikaError('پاسخ روبینو خیلی دیر شد؛ دوباره تلاش کنید.');
    throw new RubikaError('ارتباط با سرور روبینو برقرار نشد. اتصال اینترنت سرور (و محل جغرافیایی آن) را بررسی کنید.');
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new RubikaError('پاسخ روبینو قابل خواندن نبود (احتمالاً محدودیت شبکه/فیلتر).', { raw: text.slice(0, 300) });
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
    throw new RubikaError(map[det] || `روبینو خطا داد: ${det}`, { statusDet: det, raw: json });
  }
  return json.data ?? json;
}

// ── آپلود فایل ──────────────────────────────────────────────────────────────
/** آپلود بایت‌ها به‌صورت تکه‌تکه و برگرداندن [requestInfo, hash_file_receive] */
export async function uploadMedia({ auth, profileId, buffer, fileName, fileType = 'Picture' }) {
  const size = buffer.byteLength;
  const requestInfo = await rubinoCall(auth, 'requestUploadFile', {
    file_name: fileName,
    file_size: size,
    file_type: fileType,
    profile_id: profileId,
  });

  const fileId = requestInfo.file_id;
  const hashFileRequest = requestInfo.hash_file_request;
  const serverUrl = requestInfo.server_url;
  if (!fileId || !hashFileRequest || !serverUrl) {
    throw new RubikaError('روبینو آدرس آپلود فایل را برنگرداند.');
  }

  const totalParts = Math.max(1, Math.ceil(size / CHUNK));
  let last = null;
  for (let part = 1; part <= totalParts; part++) {
    const start = (part - 1) * CHUNK;
    const chunk = buffer.subarray(start, Math.min(start + CHUNK, size));
    const headers = {
      auth,
      'chunk-size': String(chunk.byteLength),
      'part-number': String(part),
      'total-part': String(totalParts),
      'file-id': String(fileId),
      'hash-file-request': hashFileRequest,
      'content-type': 'application/octet-stream',
      'content-length': String(chunk.byteLength),
      'accept-encoding': 'gzip',
      'user-agent': 'okhttp/3.12.1',
    };

    let ok = false;
    let lastErr = null;
    for (let attempt = 0; attempt < 3 && !ok; attempt++) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 120000);
        const res = await fetch(serverUrl, { method: 'POST', headers, body: chunk, signal: controller.signal });
        clearTimeout(timer);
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
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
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
  return { requestInfo, fileId, hashFileReceive };
}

// ── پست و استوری ────────────────────────────────────────────────────────────
export async function addPost({ auth, profileId, buffer, fileName, caption = '', postType = 'Picture', width, height }) {
  const { fileId, hashFileReceive } = await uploadMedia({
    auth,
    profileId,
    buffer,
    fileName,
    fileType: postType,
  });
  const data = {
    caption: caption || null,
    file_id: fileId,
    hash_file_receive: hashFileReceive,
    height: String(Math.round(height || 1080)),
    width: String(Math.round(width || 1080)),
    is_multi_file: null,
    post_type: postType,
    rnd: rnd(),
    thumbnail_file_id: fileId,
    thumbnail_hash_file_receive: hashFileReceive,
    profile_id: profileId,
  };
  return rubinoCall(auth, 'addPost', data, { timeoutMs: 120000 });
}

export async function addStory({ auth, profileId, buffer, fileName, storyType = 'Picture', width, height, duration = 15 }) {
  const { fileId, hashFileReceive } = await uploadMedia({ auth, profileId, buffer, fileName, fileType: storyType });
  const data = {
    duration: String(duration),
    file_id: fileId,
    hash_file_receive: hashFileReceive,
    height: String(Math.round(height || 1920)),
    width: String(Math.round(width || 1080)),
    profile_id: profileId,
    rnd: rnd(),
    story_type: storyType,
    thumbnail_file_id: fileId,
    thumbnail_hash_file_receive: hashFileReceive,
  };
  return rubinoCall(auth, 'addStory', data, { timeoutMs: 120000 });
}

// ── خواندن اطلاعات ──────────────────────────────────────────────────────────
export function getProfileList(auth, { limit = 20 } = {}) {
  return rubinoCall(auth, 'getProfileList', { equal: false, limit, sort: 'FromMax' });
}

export function getMyProfileInfo(auth, profileId) {
  return rubinoCall(auth, 'getMyProfileInfo', { profile_id: profileId });
}

export function getProfilePosts(auth, profileId, { targetProfileId, limit = 30 } = {}) {
  return rubinoCall(auth, 'getProfilePosts', {
    equal: false,
    limit,
    sort: 'FromMax',
    target_profile_id: targetProfileId || profileId,
    profile_id: profileId,
  });
}

export function getProfileStories(auth, profileId, limit = 50) {
  return rubinoCall(auth, 'getProfileStories', { limit, profile_id: profileId });
}

export function getComments(auth, profileId, { postId, postProfileId, limit = 50 }) {
  return rubinoCall(auth, 'getComments', {
    equal: false,
    limit,
    sort: 'FromMax',
    post_id: postId,
    profile_id: profileId,
    post_profile_id: postProfileId || profileId,
  });
}

export function addComment(auth, profileId, { postId, postProfileId, text }) {
  return rubinoCall(auth, 'addComment', {
    content: text,
    post_id: postId,
    post_profile_id: postProfileId || profileId,
    rnd: String(rnd()),
    profile_id: profileId,
  });
}

export function likePost(auth, profileId, { postId, postProfileId, like = true }) {
  return rubinoCall(auth, 'likePostAction', {
    action_type: like ? 'Like' : 'Unlike',
    post_id: postId,
    post_profile_id: postProfileId || profileId,
    profile_id: profileId,
  });
}

export function updateProfile(auth, profileId, { name, bio, email }) {
  const data = { profile_id: profileId };
  if (name) data.name = name;
  if (bio !== undefined) data.bio = bio;
  if (email !== undefined) data.email = email;
  return rubinoCall(auth, 'updateProfile', data);
}

export function getShareLink(auth, profileId, { postId, postProfileId }) {
  return rubinoCall(auth, 'getShareLink', {
    post_id: postId,
    post_profile_id: postProfileId || profileId,
    profile_id: profileId,
  });
}

export function getRecentPosts(auth, profileId, { limit = 30 } = {}) {
  return rubinoCall(auth, 'getRecentFollowingPosts', {
    equal: false,
    limit,
    sort: 'FromMax',
    profile_id: profileId,
  });
}

export function isExistUsername(auth, username) {
  return rubinoCall(auth, 'isExistUsername', { username: String(username).replace('@', '') });
}

export function pickProfileId(list) {
  const profiles = list?.profiles || list?.profile_list || [];
  const arr = Array.isArray(profiles) ? profiles : Object.values(profiles);
  const preferred = arr.find((p) => p?.is_default || p?.is_default_profile) || arr[0];
  return preferred?.id || preferred?.profile_id || null;
}

export function randomRnd() {
  return randomString(16);
}

export default {
  addComment,
  addPost,
  addStory,
  getComments,
  getMyProfileInfo,
  getProfileList,
  getProfilePosts,
  getProfileStories,
  getRecentPosts,
  getShareLink,
  isExistUsername,
  likePost,
  pickProfileId,
  updateProfile,
  uploadMedia,
};
