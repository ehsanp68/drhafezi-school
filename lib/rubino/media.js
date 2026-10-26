// ─────────────────────────────────────────────────────────────────────────────
// lib/rubino/media.js — تشخیص نوع فایل و اندازهٔ تصویر (برای ارسال width/height درست)
// ─────────────────────────────────────────────────────────────────────────────
// (بدون وابستگی — فقط توابع خالص)
export const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp']);
export const VIDEO_EXT = new Set(['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', '3gp']);

export function extOf(fileName) {
  const parts = String(fileName || '').toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() : '';
}

export function detectKind(fileName, mime = '') {
  const ext = extOf(fileName);
  if (IMAGE_EXT.has(ext) || mime.startsWith('image/')) return 'image';
  if (VIDEO_EXT.has(ext) || mime.startsWith('video/')) return 'video';
  return null;
}

/** نوع رسانه در پروتکل روبینو */
export function rubinoType(kind) {
  return kind === 'video' ? 'Video' : 'Picture';
}

/** اندازهٔ تصویر/ویدیو را از سر فایل می‌خواند؛ در صورت شکست ۱۰۸۰×۱۰۸۰ */
export function readDimensions(buffer, kind) {
  try {
    if (kind === 'image') {
      const jpeg = readJpeg(buffer);
      if (jpeg) return jpeg;
      const png = readPng(buffer);
      if (png) return png;
      const webp = readWebp(buffer);
      if (webp) return webp;
      const gif = readGif(buffer);
      if (gif) return gif;
    }
  } catch {
    /* نادیده بگیر */
  }
  return { width: 1080, height: 1080 };
}

const u16be = (b, i) => (b[i] << 8) | b[i + 1];
const u16le = (b, i) => b[i] | (b[i + 1] << 8);
const u32be = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const u32le = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const u24le = (b, i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const ascii = (b, start, end) => String.fromCharCode(...b.subarray(start, end));

function readPng(b) {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) {
    return { width: u32be(b, 16), height: u32be(b, 20) };
  }
  return null;
}

function readGif(b) {
  if (b.length > 10 && ascii(b, 0, 3) === 'GIF') {
    return { width: u16le(b, 6), height: u16le(b, 8) };
  }
  return null;
}

function readWebp(b) {
  if (b.length > 30 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') {
    const fmt = ascii(b, 12, 16);
    if (fmt === 'VP8X') return { width: 1 + u24le(b, 24), height: 1 + u24le(b, 27) };
    if (fmt === 'VP8 ') return { width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
    if (fmt === 'VP8L') {
      const bits = u32le(b, 21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

function readJpeg(b) {
  if (!(b.length > 4 && b[0] === 0xff && b[1] === 0xd8)) return null;
  let i = 2;
  while (i < b.length - 9) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const marker = b[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = u16be(b, i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: u16be(b, i + 5), width: u16be(b, i + 7) };
    }
    i += 2 + len;
  }
  return null;
}
