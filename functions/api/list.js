// تابع لیست اخبار و گالری - شاخه‌هوشمند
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
  return auth && auth === 'Bearer ' + env.PANEL_PASSWORD;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!checkAuth(request, env)) {
    return new Response(JSON.stringify({ error: 'عدم دسترسی' }), { status: 401, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
  }
  try {
    const url = new URL(request.url);
    const type = url.searchParams.get('type') || 'news';
    const folder = type === 'gallery' ? 'content/gallery' : 'content/news';
    const branch = getBranch(context);
    const ghHeaders = {
      'Authorization': `Bearer ${env.GH_TOKEN}`,
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'drhafezi-panel',
      'X-GitHub-Api-Version': '2022-11-28',
      'Cache-Control': 'no-cache'
    };
    const response = await fetch(`https://api.github.com/repos/${REPO}/contents/${folder}?ref=${branch}&_=${Date.now()}`, {
      headers: ghHeaders,
      cache: 'no-store'
    });
    if (!response.ok) {
      return new Response(JSON.stringify({ error: 'دریافت فهرست محتوا از مخزن ناموفق بود (' + response.status + ')' }), {
        status: response.status,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }
    const files = await response.json();
    if (!Array.isArray(files)) {
      return new Response(JSON.stringify({ error: 'پاسخ فهرست محتوا از مخزن معتبر نیست' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }
    const mdFiles = files.filter(f => f && typeof f.name === 'string' && f.name.endsWith('.md') && f.name !== '_index.md');
    const items = await Promise.all(mdFiles.map(async (file) => {
      try {
        let text = '';
        if (file.url) {
          const apiResp = await fetch(`${file.url}${file.url.includes('?') ? '&' : '?'}_=${Date.now()}`, {
            headers: ghHeaders,
            cache: 'no-store'
          });
          if (apiResp.ok) {
            const fileData = await apiResp.json();
            if (fileData && fileData.content) {
              text = decodeURIComponent(escape(atob(fileData.content.replace(/\s/g, ''))));
            }
          }
        }
        if (!text && file.download_url) {
          const fileResp = await fetch(`${file.download_url}${file.download_url.includes('?') ? '&' : '?'}_=${Date.now()}`, { cache: 'no-store' });
          text = await fileResp.text();
        }
        const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
        if (!match) return null;
        const meta = {};
        match[1].split(/\r?\n/).forEach(line => {
          const m = line.match(/^([^:]+):\s*(.*)$/);
          if (m) {
            const quoted = m[2].trim().match(/^"(.*)"$/);
            // معکوس کردن escape ای که در نوشتن YAML انجام می‌شود (\\" و \\)
            meta[m[1].trim()] = quoted ? quoted[1].replace(/\\(["\\])/g, '$1') : m[2].trim();
          }
        });
        const body = match[2].trim();
        return {
          file: file.name,
          title: meta.title || file.name,
          date: meta.date || '',
          category: meta.category || '',
          image: meta.image || '',
          summary: meta.summary || meta.description || '',
          grades: meta.grades || '',
          body: body
        };
      } catch (e) {
        return null;
      }
    }));
    if (items.some(item => item === null)) {
      return new Response(JSON.stringify({ error: 'خواندن یکی از فایل‌های محتوا ناموفق بود؛ خروجی ناقص ساخته نشد' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }
    return new Response(JSON.stringify({ items }), { headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
  }
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
