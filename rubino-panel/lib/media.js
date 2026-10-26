// ─────────────────────────────────────────────────────────────────────────────
// media.js — تشخیص نوع فایل و اندازهٔ تصویر/ویدیو (برای ارسال width/height درست)
// ─────────────────────────────────────────────────────────────────────────────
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

function readPng(b) {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) {
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  return null;
}

function readGif(b) {
  if (b.length > 10 && b.toString('ascii', 0, 3) === 'GIF') {
    return { width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
  }
  return null;
}

function readWebp(b) {
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const fmt = b.toString('ascii', 12, 16);
    if (fmt === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (fmt === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (fmt === 'VP8L') {
      const bits = b.readUInt32LE(21);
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
    const len = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}
