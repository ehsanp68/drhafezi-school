
// ─── تشخیص شاخه هدف (داینامیک) ───
// از متغیر محیطی Cloudflare (CF_PAGES_BRANCH) یا URL پیش‌نمایش استفاده می‌کنه
function getBranch(context) {
  // اولویت ۱: متغیر محیطی Cloudflare Pages (همیشه موجوده)
  if (context.env && context.env.CF_PAGES_BRANCH) {
    return context.env.CF_PAGES_BRANCH;
  }
  // اولویت ۲: تشخیص از hostname URL (برای پیش‌نمایش‌ها)
  try {
    const url = context.request ? new URL(context.request.url) : null;
    if (url && (url.hostname.includes('-preview.pages.dev') || url.hostname.includes('dev.'))) {
      return 'dev';
    }
  } catch (e) {}
  // پیش‌فرض: شاخه اصلی
  return 'main';
}

const REPO = 'ehsanp68/drhafezi-school';
const CONFIG_PATH = 'data/about.json';

async function getAboutFile(token) {
  const headers = {
    'Accept': 'application/vnd.github+json',
    'Authorization': `Bearer ${token}`,
    'User-Agent': 'drhafezi-panel',
    'X-GitHub-Api-Version': '2022-11-28',
    'Cache-Control': 'no-cache'
  };
  const url = `https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}?ref=${getBranch(context)}&_=${Date.now()}`;
  const resp = await fetch(url, { headers, cache: 'no-store' });
  if (!resp.ok) throw new Error('Read failed: ' + resp.status);
  const data = await resp.json();
  const content = decodeURIComponent(escape(atob(data.content)));
  return { data: JSON.parse(content), sha: data.sha };
}

async function saveAboutFile(token, sha, data) {
  const content = JSON.stringify(data, null, 2);
  const base64 = btoa(unescape(encodeURIComponent(content)));
  const headers = {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'drhafezi-panel',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  const resp = await fetch(`https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message: 'Update about page content via panel',
      content: base64,
      sha,
      branch: getBranch(context)
    })
  });
  if (!resp.ok) {
    const err = await resp.text();
    throw new Error('Write failed ' + resp.status + ': ' + err);
  }
  return await resp.json();
}

// GET: خواندن داده‌های about
export async function onRequestGet(context) {
  const { env } = context;
  try {
    const { data } = await getAboutFile(env.GH_TOKEN);
    return new Response(JSON.stringify(data), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
}

// PUT: ذخیره داده‌های about
export async function onRequestPut(context) {
  const { request, env } = context;
  try {
    const newData = await request.json();
    const { data: currentData, sha } = await getAboutFile(env.GH_TOKEN);
    const result = await saveAboutFile(env.GH_TOKEN, sha, newData);
    return new Response(JSON.stringify({ success: true, commit: result.commit?.sha }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500, headers: { 'Content-Type': 'application/json' } });
  }
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    },
  });
}
