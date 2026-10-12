
<<<<<<< HEAD
// ─── تشخیص شاخه هدف (داینامیک) ───
// از متغیر محیطی Cloudflare (CF_PAGES_BRANCH) یا URL پیش‌نمایش استفاده می‌کنه
function getBranch(context) {
  // اولویت ۱: متغیر محیطی Cloudflare Pages (همیشه موجوده)
  if (context.env && context.env.CF_PAGES_BRANCH) {
    return context.env.CF_PAGES_BRANCH;
  }
  // اولویت ۲: تشخیص از hostname URL (برای پیش‌نمایش‌ها)
=======
function getBranch(context) {
  if (context.env && context.env.CF_PAGES_BRANCH) {
    return context.env.CF_PAGES_BRANCH;
  }
>>>>>>> dev
  try {
    const url = context.request ? new URL(context.request.url) : null;
    if (url && (url.hostname.includes('-preview.pages.dev') || url.hostname.includes('dev.'))) {
      return 'dev';
    }
  } catch (e) {}
<<<<<<< HEAD
  // پیش‌فرض: شاخه اصلی
=======
>>>>>>> dev
  return 'main';
}

// تابع لیست اخبار و گالری از GitHub API
const REPO = 'ehsanp68/drhafezi-school';
<<<<<<< HEAD
=======

>>>>>>> dev
function checkAuth(request, env) {
  const auth = request.headers.get('Authorization');
  return auth && auth === 'Bearer ' + env.PANEL_PASSWORD;
}

export async function onRequestGet(context) {
  const { request, env } = context;
  if (!checkAuth(request, env)) {
    return new Response(JSON.stringify({ error: 'عدم دسترسی' }), { 
      status: 401,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
    });
  }
  
  try {
    const url = new URL(request.url);
    const type = url.searchParams.get('type') || 'news'; // news یا gallery
    const folder = type === 'gallery' ? 'content/gallery' : 'content/news';
    
    const response = await fetch(`https://api.github.com/repos/${REPO}/contents/${folder}?ref=${getBranch(context)}`, {
      headers: {
        'Authorization': `Bearer ${env.GH_TOKEN}`,
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'drhafezi-panel',
        'X-GitHub-Api-Version': '2022-11-28'
      }
    });
    
    if (!response.ok) {
      // پوشه خالی است یا وجود ندارد
      return new Response(JSON.stringify({ items: [] }), {
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
      });
    }
    
    const files = await response.json();
    
    // فقط فایل‌های .md
    const mdFiles = files.filter(f => f.name.endsWith('.md') && f.name !== '_index.md');
    
    // خواندن محتوای هر فایل
    const items = await Promise.all(mdFiles.map(async (file) => {
      try {
        const fileResp = await fetch(file.download_url);
        const text = await fileResp.text();
        
        // استخراج front matter
        const match = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
        let meta = {};
        let body = '';
        
        if (match) {
          // تجزیه ساده YAML
          match[1].split('\n').forEach(line => {
            const m = line.match(/^([^:]+):\s*(.+)$/);
            if (m) meta[m[1].trim()] = m[2].trim().replace(/^"(.*)"$/, '$1');
          });
          body = match[2];
        }
        
        return {
          file: file.name,
          title: meta.title || file.name,
          date: meta.date || '',
          category: meta.category || '',
          image: meta.image || '',
          summary: meta.summary || meta.description || '',
          body: body
        };
      } catch (e) {
        return null;
      }
    }));
    
    return new Response(JSON.stringify({ 
      items: items.filter(i => i !== null) 
    }), {
      headers: { 
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*'
      }
    });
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
