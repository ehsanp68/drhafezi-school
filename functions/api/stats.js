// آمار زنده پنل: تعداد اخبار و تصاویر گالری و عددهای درباره ما - شاخه‌هوشمند (dev/main)
// فقط شمارش انجام می‌شود تا برای به‌روزرسانی دوره‌ای پنل سبک بماند.
const REPO = 'ehsanp68/drhafezi-school';

function getBranch(context) {
  if (context.env && context.env.CF_PAGES_BRANCH) return context.env.CF_PAGES_BRANCH;
  try {
    const url = context.request ? new URL(context.request.url) : null;
    if (url && (url.hostname.includes('-preview.pages.dev') || url.hostname.includes('dev.'))) return 'dev';
  } catch (e) {}
  return 'main';
}

function checkAuth(request, env) {
  const auth = request.headers.get('Authorization');
  return Boolean(env && env.PANEL_PASSWORD && auth && auth === 'Bearer ' + env.PANEL_PASSWORD);
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

function githubHeaders(token) {
  return {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'drhafezi-panel',
    'X-GitHub-Api-Version': '2022-11-28',
    'Cache-Control': 'no-cache'
  };
}

// شمارش فایل‌های Markdown یک پوشه (به‌جز _index.md) مانند تابع list.js
async function countContentFiles(token, folder, branch) {
  const url = `https://api.github.com/repos/${REPO}/contents/${folder}?ref=${encodeURIComponent(branch)}&_=${Date.now()}`;
  const resp = await fetch(url, { headers: githubHeaders(token), cache: 'no-store' });
  if (resp.status === 404) return 0;
  if (!resp.ok) throw new Error('خواندن ' + folder + ' از مخزن ناموفق بود (' + resp.status + ')');
  const files = await resp.json();
  return files.filter(f => f.type === 'file' && f.name.endsWith('.md') && f.name !== '_index.md').length;
}

async function readAboutStats(token, branch) {
  const url = `https://api.github.com/repos/${REPO}/contents/data/about.json?ref=${encodeURIComponent(branch)}&_=${Date.now()}`;
  const resp = await fetch(url, { headers: githubHeaders(token), cache: 'no-store' });
  if (!resp.ok) throw new Error('خواندن درباره ما از مخزن ناموفق بود (' + resp.status + ')');
  const file = await resp.json();
  const text = decodeURIComponent(escape(atob(String(file.content || '').replace(/\s/g, ''))));
  const stats = (JSON.parse(text).stats) || {};
  const num = key => {
    const n = parseInt(stats[key] && stats[key].number, 10);
    return Number.isFinite(n) ? n : 0;
  };
  return { students: num('students'), teachers: num('teachers'), classes: num('classes') };
}

export async function onRequestGet(context) {
  const { request, env = {} } = context;
  if (!checkAuth(request, env)) return jsonResponse({ error: 'عدم دسترسی' }, 401);
  if (!env.GH_TOKEN) return jsonResponse({ error: 'دسترسی مخزن برای خواندن آمار پیکربندی نشده است' }, 503);
  try {
    const branch = getBranch(context);
    const [news, gallery, about] = await Promise.all([
      countContentFiles(env.GH_TOKEN, 'content/news', branch),
      countContentFiles(env.GH_TOKEN, 'content/gallery', branch),
      readAboutStats(env.GH_TOKEN, branch)
    ]);
    return jsonResponse({
      news,
      gallery,
      students: about.students,
      teachers: about.teachers,
      classes: about.classes,
      updatedAt: new Date().toISOString()
    });
  } catch (error) {
    return jsonResponse({ error: error.message || 'خطا در دریافت آمار' }, 500);
  }
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    }
  });
}
