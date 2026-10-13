// تابع آپلود مستقیم تصویر از گوشی یا کامپیوتر در مخزن گیت‌هاب - شاخه‌هوشمند
const REPO = 'ehsanp68/drhafezi-school';
const ALLOWED_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);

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
  if (!auth || auth !== 'Bearer ' + env.PANEL_PASSWORD) return false;
  return true;
}

function sanitizeFilename(name) {
  const raw = String(name || 'image.jpg').trim();
  const parts = raw.split('.');
  let ext = parts.length > 1 ? parts.pop().toLowerCase() : 'jpg';
  if (!ALLOWED_EXT.has(ext)) ext = 'jpg';
  const base = parts.join('.').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'img';
  return `${Date.now()}-${base}.${ext}`;
}

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!checkAuth(request, env)) {
    return new Response(JSON.stringify({ error: 'عدم دسترسی' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  }
  try {
    const data = await request.json();
    if (!data || !data.contentBase64) {
      return new Response(JSON.stringify({ error: 'فایل تصویر ارسال نشده است' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }
    const cleanBase64 = String(data.contentBase64).replace(/^data:[^;]+;base64,/, '').replace(/\s/g, '');
    if (!cleanBase64) {
      return new Response(JSON.stringify({ error: 'محتوای تصویر نامعتبر است' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }
    const filename = sanitizeFilename(data.filename);
    const branch = getBranch(context);
    const path = `static/images/uploads/${filename}`;
    const response = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}`, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${env.GH_TOKEN}`,
        'Content-Type': 'application/json',
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'drhafezi-panel',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      body: JSON.stringify({
        message: `آپلود تصویر از پنل: ${filename}`,
        content: cleanBase64,
        branch
      })
    });
    const result = await response.json();
    if (!response.ok) {
      return new Response(JSON.stringify({ error: result.message || 'خطا در ذخیره تصویر در گیت‌هاب' }), {
        status: response.status,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }
    const publicUrl = `/images/uploads/${filename}`;
    const rawUrl = result.content?.download_url || `https://raw.githubusercontent.com/${REPO}/${branch}/${path}`;
    return new Response(JSON.stringify({
      success: true,
      url: publicUrl,
      rawUrl,
      filename
    }), {
      status: 201,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  }
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
