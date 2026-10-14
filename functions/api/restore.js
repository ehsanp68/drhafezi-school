// بازیابی امن و یک‌مرحله‌ای نسخه پشتیبان پنل در مخزن گیت‌هاب
const REPO = 'ehsanp68/drhafezi-school';
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_ITEMS = 500;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*'
    }
  });
}

function getBranch(context) {
  if (context.env && context.env.CF_PAGES_BRANCH) return context.env.CF_PAGES_BRANCH;
  try {
    const url = context.request ? new URL(context.request.url) : null;
    if (url && (url.hostname.includes('-preview.pages.dev') || url.hostname.includes('dev.'))) return 'dev';
  } catch (e) {}
  return 'main';
}

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validText(value, maxLength, required = false) {
  return typeof value === 'string' && value.length <= maxLength && (!required || value.trim().length > 0);
}

function validateNews(items) {
  if (!Array.isArray(items) || items.length > MAX_ITEMS) return 'فهرست اخبار فایل پشتیبان معتبر نیست یا بیش از حد بزرگ است';
  const filenames = new Set();
  for (const item of items) {
    if (!isRecord(item) || typeof item.file !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}\.md$/.test(item.file) || item.file === '_index.md') {
      return 'نام یکی از فایل‌های خبر نامعتبر است';
    }
    if (filenames.has(item.file)) return 'در فایل پشتیبان نام فایل خبر تکراری است';
    filenames.add(item.file);
    if (!validText(item.title, 500, true) || !isIsoDate(item.date) ||
        !validText(item.category, 200) || !validText(item.image, 2000) ||
        !validText(item.summary, 5000) || !validText(item.body, 200000, true) ||
        (item.grades !== undefined && !validText(item.grades, 1000))) {
      return 'اطلاعات یکی از خبرها ناقص یا نامعتبر است (عنوان، تاریخ و متن خبر را بررسی کنید)';
    }
  }
  return null;
}

function validateGallery(items) {
  if (!Array.isArray(items) || items.length > MAX_ITEMS) return 'فهرست گالری فایل پشتیبان معتبر نیست یا بیش از حد بزرگ است';
  const filenames = new Set();
  for (const item of items) {
    if (!isRecord(item) || typeof item.file !== 'string' ||
        !/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}\.md$/.test(item.file) || item.file === '_index.md') {
      return 'نام یکی از فایل‌های گالری نامعتبر است';
    }
    if (filenames.has(item.file)) return 'در فایل پشتیبان نام فایل گالری تکراری است';
    filenames.add(item.file);
    const description = item.summary === undefined ? item.description : item.summary;
    if (!validText(item.title, 500, true) || !validText(item.image, 3000, true) ||
        !validText(item.category, 200) || !validText(description, 5000)) {
      return 'اطلاعات یکی از تصویرهای گالری ناقص یا نامعتبر است';
    }
  }
  return null;
}

function validateJsonValue(value, depth = 0) {
  if (depth > 20) return 'عمق اطلاعات تنظیمات بیش از حد مجاز است';
  if (value === null || typeof value === 'boolean') return null;
  if (typeof value === 'string') return value.length <= 200000 ? null : 'یکی از متن‌های تنظیمات بیش از حد طولانی است';
  if (typeof value === 'number') return Number.isFinite(value) ? null : 'یکی از عددهای تنظیمات معتبر نیست';
  if (Array.isArray(value)) {
    if (value.length > 1000) return 'یکی از فهرست‌های تنظیمات بیش از حد بزرگ است';
    for (const item of value) {
      const error = validateJsonValue(item, depth + 1);
      if (error) return error;
    }
    return null;
  }
  if (!isRecord(value)) return 'ساختار تنظیمات نامعتبر است';
  const keys = Object.keys(value);
  if (keys.length > 1000) return 'یکی از بخش‌های تنظیمات بیش از حد بزرگ است';
  for (const key of keys) {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') return 'کلید نامعتبر در تنظیمات پیدا شد';
    const error = validateJsonValue(value[key], depth + 1);
    if (error) return error;
  }
  return null;
}

function validateSettings(settings) {
  if (!isRecord(settings) || !isRecord(settings.home) || !isRecord(settings.about) || !isRecord(settings.contact) ||
      !isRecord(settings.home.welcome) || !isRecord(settings.home.ticker) || !Array.isArray(settings.home.slider) ||
      !isRecord(settings.about.intro) ||
      !validText(settings.contact.address, 500, true) || !validText(settings.contact.phone, 50, true) ||
      !validText(settings.contact.email, 254) || !validText(settings.contact.hours, 1200, true)) {
    return 'فایل پشتیبان تنظیمات کامل نیست؛ خانه، درباره ما و همه فیلدهای اطلاعات تماس باید وجود داشته باشند';
  }
  for (const key of ['home', 'about', 'contact']) {
    const error = validateJsonValue(settings[key]);
    if (error) return error;
    if (JSON.stringify(settings[key]).length > 2 * 1024 * 1024) return 'حجم یکی از فایل‌های تنظیمات بیش از حد مجاز است';
  }
  return null;
}

function validateRequest(payload) {
  if (!isRecord(payload) || payload.mode !== 'replace' || !isRecord(payload.backup) || !isRecord(payload.backup.meta)) {
    return { error: 'ساختار درخواست بازیابی معتبر نیست' };
  }
  const backup = payload.backup;
  const kind = backup.meta.kind;
  if (backup.meta.version !== 1 || !['full', 'news', 'gallery', 'settings'].includes(kind)) {
    return { error: 'نسخه فایل پشتیبان پشتیبانی نمی‌شود؛ از فایل JSON خروجی همین پنل استفاده کنید' };
  }

  let error;
  if ((kind === 'full' || kind === 'news') && (error = validateNews(backup.news))) return { error };
  if ((kind === 'full' || kind === 'gallery') && (error = validateGallery(backup.gallery))) return { error };
  if ((kind === 'full' || kind === 'settings') && (error = validateSettings(backup.settings))) return { error };
  if (backup.meta.counts !== undefined) {
    if (!isRecord(backup.meta.counts)) return { error: 'شمارنده‌های فایل پشتیبان معتبر نیستند' };
    for (const key of ['news', 'gallery']) {
      if (Array.isArray(backup[key]) && backup.meta.counts[key] !== undefined &&
          (!Number.isInteger(backup.meta.counts[key]) || backup.meta.counts[key] !== backup[key].length)) {
        return { error: 'تعداد موارد با شمارنده‌های فایل پشتیبان یکسان نیست؛ فایل را دوباره دریافت کنید' };
      }
    }
  }
  return {
    kind,
    news: kind === 'full' || kind === 'news' ? backup.news : null,
    gallery: kind === 'full' || kind === 'gallery' ? backup.gallery : null,
    settings: kind === 'full' || kind === 'settings' ? backup.settings : null
  };
}

// رشته‌های کوتاهِ فراداده خبر/گالری را به شکل امن برای YAML می‌سازد.
function yamlString(value) {
  return '"' + String(value === undefined || value === null ? '' : value)
    .replace(/[\r\n]+/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"') + '"';
}

function buildNewsMarkdown(item) {
  const grades = item.grades === undefined ? '' : item.grades;
  const body = item.body.replace(/\r\n?/g, '\n');
  return `---\ntitle: ${yamlString(item.title)}\ndate: ${item.date}\ncategory: ${yamlString(item.category)}\nimage: ${yamlString(item.image)}\nsummary: ${yamlString(item.summary)}\ngrades: ${yamlString(grades)}\n---\n\n${body}\n`;
}

function buildGalleryMarkdown(item) {
  const description = item.summary === undefined ? item.description : item.summary;
  return `---\ntitle: ${yamlString(item.title)}\ndescription: ${yamlString(description)}\nimage: ${yamlString(item.image)}\ncategory: ${yamlString(item.category)}\n---\n`;
}

function githubHeaders(token, json = false) {
  const headers = {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'drhafezi-panel',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  if (json) headers['Content-Type'] = 'application/json';
  return headers;
}

async function githubRequest(path, token, options = {}) {
  const response = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...options,
    headers: { ...githubHeaders(token, Boolean(options.body)), ...(options.headers || {}) },
    cache: 'no-store'
  });
  let result = {};
  try { result = await response.json(); } catch (e) {}
  if (!response.ok) {
    const detail = result && result.message ? ': ' + result.message : '';
    const error = new Error('خطا در ارتباط با گیت‌هاب (' + response.status + ')' + detail);
    error.status = 502;
    throw error;
  }
  return result;
}

async function restoreBackup(validated, token, branch) {
  const ref = await githubRequest(`/git/ref/heads/${encodeURIComponent(branch)}`, token);
  const headSha = ref && ref.object && ref.object.sha;
  if (!headSha) throw new Error('شاخهٔ مخزن پیدا نشد');

  const commit = await githubRequest(`/git/commits/${encodeURIComponent(headSha)}`, token);
  const baseTreeSha = commit && commit.tree && commit.tree.sha;
  if (!baseTreeSha) throw new Error('نسخه فعلی مخزن خوانده نشد');

  const restoresCollections = validated.news !== null || validated.gallery !== null;
  let currentTree = [];
  if (restoresCollections) {
    const tree = await githubRequest(`/git/trees/${encodeURIComponent(baseTreeSha)}?recursive=1`, token);
    if (tree.truncated) throw new Error('فهرست مخزن برای بازیابی کامل بزرگ است؛ هیچ تغییری ثبت نشد');
    if (!Array.isArray(tree.tree)) throw new Error('فهرست فایل‌های مخزن معتبر نیست؛ هیچ تغییری ثبت نشد');
    currentTree = tree.tree;
  }

  const files = new Map();
  const keepByFolder = {};
  const deleted = { news: 0, gallery: 0 };
  const restored = {};

  if (validated.news !== null) {
    keepByFolder['content/news/'] = new Set();
    validated.news.forEach(item => {
      const filePath = 'content/news/' + item.file;
      keepByFolder['content/news/'].add(filePath);
      files.set(filePath, buildNewsMarkdown(item));
    });
    restored.news = validated.news.length;
  }

  if (validated.gallery !== null) {
    keepByFolder['content/gallery/'] = new Set();
    validated.gallery.forEach(item => {
      const filePath = 'content/gallery/' + item.file;
      keepByFolder['content/gallery/'].add(filePath);
      files.set(filePath, buildGalleryMarkdown(item));
    });
    restored.gallery = validated.gallery.length;
  }

  if (validated.settings !== null) {
    files.set('data/home.json', JSON.stringify(validated.settings.home, null, 2) + '\n');
    files.set('data/about.json', JSON.stringify(validated.settings.about, null, 2) + '\n');
    files.set('data/contact.json', JSON.stringify(validated.settings.contact, null, 2) + '\n');
    restored.settings = ['home', 'about', 'contact'];
  }

  const treeEntries = [];
  for (const [filePath, content] of files) {
    treeEntries.push({ path: filePath, mode: '100644', type: 'blob', content });
  }

  currentTree.forEach(entry => {
    if (!entry || entry.type !== 'blob' || typeof entry.path !== 'string') return;
    for (const folder of Object.keys(keepByFolder)) {
      const name = entry.path.slice(folder.length);
      if (entry.path.startsWith(folder) && !name.includes('/') && name.endsWith('.md') && name !== '_index.md' && !keepByFolder[folder].has(entry.path)) {
        treeEntries.push({ path: entry.path, mode: '100644', type: 'blob', sha: null });
        deleted[folder === 'content/news/' ? 'news' : 'gallery'] += 1;
      }
    }
  });

  const newTree = await githubRequest('/git/trees', token, {
    method: 'POST',
    body: JSON.stringify({ base_tree: baseTreeSha, tree: treeEntries })
  });
  if (!newTree || !newTree.sha) throw new Error('ساخت نسخه بازیابی در گیت‌هاب ناموفق بود');

  const newCommit = await githubRequest('/git/commits', token, {
    method: 'POST',
    body: JSON.stringify({
      message: 'بازیابی نسخه پشتیبان پنل (' + validated.kind + ')',
      tree: newTree.sha,
      parents: [headSha]
    })
  });
  if (!newCommit || !newCommit.sha) throw new Error('ثبت نسخه بازیابی در گیت‌هاب ناموفق بود');

  await githubRequest(`/git/refs/heads/${encodeURIComponent(branch)}`, token, {
    method: 'PATCH',
    body: JSON.stringify({ sha: newCommit.sha, force: false })
  });

  return { branch, commit: newCommit.sha, restored, deleted };
}

export async function onRequestPost(context) {
  const { request, env = {} } = context;
  if (!env.PANEL_PASSWORD) return jsonResponse({ error: 'رمز پنل روی سرور پیکربندی نشده است' }, 503);
  if (request.headers.get('Authorization') !== 'Bearer ' + env.PANEL_PASSWORD) {
    return jsonResponse({ error: 'عدم دسترسی' }, 401);
  }
  if (!env.GH_TOKEN) return jsonResponse({ error: 'دسترسی نوشتن در مخزن گیت‌هاب پیکربندی نشده است' }, 503);

  let raw;
  try {
    raw = await request.text();
  } catch (e) {
    return jsonResponse({ error: 'خواندن فایل پشتیبان ناموفق بود' }, 400);
  }
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'حجم فایل پشتیبان بیشتر از ۸ مگابایت است' }, 413);
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch (e) {
    return jsonResponse({ error: 'JSON فایل پشتیبان معتبر نیست' }, 400);
  }
  const validation = validateRequest(payload);
  if (validation.error) return jsonResponse({ error: validation.error }, 400);

  try {
    const result = await restoreBackup(validation, env.GH_TOKEN, getBranch(context));
    return jsonResponse({ success: true, ...result });
  } catch (error) {
    return jsonResponse({ error: error.message || 'بازیابی فایل پشتیبان ناموفق بود' }, error.status || 502);
  }
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    }
  });
}
