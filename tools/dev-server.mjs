#!/usr/bin/env node
/* سرور پیش‌نمایش محلی — فقط برای توسعه و آزمایش
 * ------------------------------------------------------------------
 * این فایل هیچ نقشی در سایت اصلی ندارد (کلاودفلر Pages آن را منتشر نمی‌کند).
 * کارش این است که توابع واقعی پوشه functions/api را روی کامپیوتر اجرا کند تا
 * «آمار بازدید زنده» و پنل، بدون انتشار سایت، قابل آزمایش باشند.
 *
 * اجرا:   node tools/dev-server.mjs        → http://localhost:8080
 * متغیرها: PORT (پیش‌فرض ۸۰۸۰)، PANEL_PASSWORD، VISIT_STORE (فایل ذخیره آمار)
 *
 * شبیه‌ساز KV: یک فایل JSON ساده در /tmp که نقش KV کلاودفلر را بازی می‌کند.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const PANEL_PASSWORD = process.env.PANEL_PASSWORD || 'hafezi1405@#@';
const VISIT_STORE = process.env.VISIT_STORE || path.join('/tmp', 'drhafezi-dev-visits.json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
};

/* ───────── اجرای همان فایل‌های functions/api بدون نیاز به کلاودفلر ───────── */

function loadFunction(relPath) {
  const source = fs.readFileSync(path.join(ROOT, relPath), 'utf8')
    .replace(/\bexport async function\b/g, 'async function')
    .replace(/\bexport function\b/g, 'function')
    .replace(/\bexport default\b/g, 'const __default =');
  const context = { Response, Request, URL, Headers, Intl, Date, Math, JSON, console, crypto, TextEncoder, setTimeout };
  vm.runInNewContext(
    source + `
this.handlers = {
  onRequestGet: typeof onRequestGet === 'function' ? onRequestGet : undefined,
  onRequestPost: typeof onRequestPost === 'function' ? onRequestPost : undefined,
  onRequestPut: typeof onRequestPut === 'function' ? onRequestPut : undefined,
  onRequestOptions: typeof onRequestOptions === 'function' ? onRequestOptions : undefined
};
`,
    context
  );
  return context.handlers;
}

// نقش KV کلاودفلر را با یک فایل ساده بازی می‌کند
function fileKv(file) {
  const read = () => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return {}; }
  };
  const write = data => fs.writeFileSync(file, JSON.stringify(data, null, 2));
  return {
    async get(key) {
      const data = read();
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    async getWithMetadata(key) {
      const data = read();
      return { value: Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null, metadata: null };
    },
    async put(key, value) {
      const data = read();
      data[key] = String(value);
      write(data);
    },
    async delete(key) {
      const data = read();
      delete data[key];
      write(data);
    },
    async list() { return { keys: Object.keys(read()).map(name => ({ name })) }; }
  };
}

const ENV = { PANEL_PASSWORD, STATS_KV: fileKv(VISIT_STORE) };
const api = {
  visit: loadFunction('functions/api/visit.js'),
  auth: loadFunction('functions/api/auth.js')
};

/* ───────── خواندن فایل‌های محتوا برای پنل (جای GH_TOKEN در حالت محلی) ───────── */

function readFrontMatter(file) {
  const text = fs.readFileSync(file, 'utf8');
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const meta = {};
  let body = '';
  if (match) {
    match[1].split(/\r?\n/).forEach(line => {
      const m = line.match(/^([^:]+):\s*(.*)$/);
      if (!m) return;
      const quoted = m[2].trim().match(/^"(.*)"$/);
      meta[m[1].trim()] = quoted ? quoted[1].replace(/\\(["\\])/g, '$1') : m[2].trim();
    });
    body = match[2].trim();
  }
  return { meta, body };
}

function listFolder(folder) {
  const dir = path.join(ROOT, folder);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter(name => name.endsWith('.md') && name !== '_index.md')
    .map(name => {
      const { meta, body } = readFrontMatter(path.join(dir, name));
      return {
        file: name,
        title: meta.title || name,
        date: meta.date || '',
        category: meta.category || '',
        image: meta.image || '',
        summary: meta.summary || meta.description || '',
        grades: meta.grades || '',
        body
      };
    });
}

function countFolder(folder) {
  return listFolder(folder).length;
}

/* جای GH_TOKEN در حالت محلی: حجم پوشه فعلی سایت را می‌شمارد (تاریخچه گیت شمرده نمی‌شود)
 * تا بخش «فضای ذخیره‌سازی گیت‌هاب» پنل در پیش‌نمایش محلی هم کار کند. */
function localRepoStats() {
  let filesBytes = 0;
  let uploadsBytes = 0;
  let contentBytes = 0;
  let count = 0;
  const largest = [];
  const walk = abs => {
    let entries = [];
    try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch (e) { return; }
    for (const entry of entries) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      const full = path.join(abs, entry.name);
      const rel = path.relative(ROOT, full).split(path.sep).join('/');
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        let size = 0;
        try { size = fs.statSync(full).size; } catch (e) {}
        count += 1;
        filesBytes += size;
        if (rel.startsWith('static/images/uploads/')) uploadsBytes += size;
        else if (rel.startsWith('content/')) contentBytes += size;
        largest.push({ path: rel, sizeBytes: size });
      }
    }
  };
  walk(ROOT);
  largest.sort((a, b) => b.sizeBytes - a.sizeBytes);
  const totalBytes = 1024 * 1024 * 1024; // سقف پیشنهادی گیت‌هاب برای یک مخزن
  return {
    ok: true,
    branch: 'local',
    repoSizeBytes: filesBytes,
    filesBytes,
    fileCount: count,
    uploadsBytes,
    contentBytes,
    otherBytes: filesBytes - uploadsBytes - contentBytes,
    largestFiles: largest.slice(0, 8),
    treeTruncated: false,
    local: true,
    budget: {
      totalBytes,
      source: 'github-recommended',
      strongLimitBytes: 5 * 1024 * 1024 * 1024,
      maxFileBytes: 100 * 1024 * 1024
    },
    usedPercent: Math.round((filesBytes / totalBytes) * 1000) / 10,
    updatedAt: new Date().toISOString()
  };
}


function readData(name) {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', name), 'utf8')); } catch (e) { return {}; }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

/* ───────── پیش‌نمایش فوتر: رندر همان قالب واقعی سایت ───────── */

function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function renderFooterPreview() {
  let html = fs.readFileSync(path.join(ROOT, 'layouts/partials/footer.html'), 'utf8');
  const contact = readData('contact.json');
  const address = contact.address || 'تهران - خیابان آذربایجان - مدرسه دکتر حافظی';
  const phone = contact.phone || '02166873363';
  const phoneHref = phone.replace(/[^0-9+]/g, '').replace(/^0/, '+98');
  const email = contact.email || '';
  const hours = String(contact.hours || 'شنبه تا چهارشنبه: ۷:۳۰ الی ۱۴:۰۰\nپنج‌شنبه و جمعه: تعطیل')
    .split(/\r?\n/).filter(Boolean);

  html = html.replace(/^\{\{ \$contact := \.Site\.Data\.contact \}\}[\s\S]*?\n\n/, '');
  html = html.replace(/\{\{ \$address \}\}/g, escapeHtml(address));
  html = html.replace(/\{\{ \$phoneHref \}\}/g, escapeHtml(phoneHref));
  html = html.replace(/\{\{ \$phone \}\}/g, escapeHtml(phone));
  html = html.replace(/\{\{ with \$email \}\}([\s\S]*?)\{\{ end \}\}/, (_match, block) =>
    email ? block.replace(/\{\{ \. \}\}/g, escapeHtml(email)) : '');
  html = html.replace(/\{\{ range \$line := split \$hours "\\n" \}\}\s*\{\{ if \$line \}\}<p>\{\{ \$line \}\}<\/p>\{\{ end \}\}\s*\{\{ end \}\}/,
    () => hours.map(line => '<p>' + escapeHtml(line) + '</p>').join('\n            '));

  const news = listFolder('content/news').sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 3);
  const newsItems = news.map(item => {
    const slug = encodeURIComponent(item.file.replace(/\.md$/i, ''));
    const meta = item.category || 'اخبار مدرسه';
    return `<li class="footer-news-item"><a class="footer-news-link" href="/news/${slug}/">
      <span class="footer-news-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M14 3v5h5M8.5 13h7M8.5 16.5h7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></span>
      <span class="footer-news-copy"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(meta)}</small></span>
      <svg class="footer-news-arrow" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </a></li>`;
  }).join('\n');
  const newsList = newsItems || '<li class="footer-empty-news">هنوز خبری ثبت نشده است.</li>';
  const listStart = html.indexOf('<ul class="footer-news-list">');
  const listEnd = html.indexOf('</ul>', listStart) + '</ul>'.length;
  if (listStart >= 0 && listEnd >= '</ul>'.length) {
    html = html.slice(0, listStart) + '<ul class="footer-news-list">\n' + newsList + '\n        </ul>' + html.slice(listEnd);
  }

  return html;
}

function renderHeaderPreview() {
  let html = fs.readFileSync(path.join(ROOT, 'layouts/partials/header.html'), 'utf8');
  html = html.replace(/^\{\{-?\s*\$isHome[\s\S]*?-\}\}\s*/m, '');
  html = html.replace(/^\{\{-?\s*\$section[\s\S]*?-\}\}\s*/m, '');
  html = html.replace(/\{\{\s*if \$isHome\s*\}\}\s*class="active"\s*aria-current="page"\{\{\s*end\s*\}\}/g, ' class="active" aria-current="page"');
  html = html.replace(/\{\{\s*if eq \$section "[^"]+"\s*\}\}\s*class="active"\s*aria-current="page"\{\{\s*end\s*\}\}/g, '');
  return html;
}

function previewPage() {
  const css = fs.readFileSync(path.join(ROOT, 'assets/css/extended/custom.css'), 'utf8');
  const header = renderHeaderPreview();
  const footer = renderFooterPreview();
  const home = readData('home.json');
  const welcome = (home && home.welcome) || {};
  const welcomeIcon = escapeHtml(welcome.icon || '🎒');
  const welcomeTitle = escapeHtml(welcome.title || 'به دبستان پسرانه دکتر حافظی خوش آمدید');
  const welcomeSubtitle = escapeHtml(welcome.subtitle || '📚 سال تحصیلی ۱۴۰۵-۱۴۰۶ آغاز شد');
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>پیش‌نمایش فوتر — دبستان دکتر حافظی</title>
  <style>${css}</style>
  <style>
    .dev-note { margin: 1.5rem 0 0; padding: 16px 20px; border-radius: 1.5rem; background: #f8fafc; border: 1px solid #e2e8f0; box-shadow: var(--shadow); line-height: 2; }
    .dev-note h2 { font-size: 1.25rem; color: var(--blue-primary, #1e40af); margin: 0 0 8px; }
    .dev-note code { background: #e0e7ff; padding: 2px 6px; border-radius: 6px; direction: ltr; display: inline-block; }
    .dev-links { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 10px; }
    .dev-links a { padding: 10px 18px; border-radius: 12px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: #fff; text-decoration: none; }
  </style>
</head>
<body>
  ${header}
  <main style="padding-bottom: 1rem;">
    <div class="welcome-banner" id="homeWelcomeBanner">
      <div class="welcome-content">
        <div class="welcome-icon" id="homeWelcomeIcon">${welcomeIcon}</div>
        <div class="welcome-text">
          <h1 id="homeWelcomeTitle">${welcomeTitle}</h1>
          <p id="homeWelcomeSubtitle">${welcomeSubtitle}</p>
        </div>
        <div class="welcome-decoration">
          <span class="deco-star">⭐</span>
          <span class="deco-star">🌟</span>
          <span class="deco-star">✨</span>
        </div>
      </div>
    </div>
    <div class="dev-note">
      <h2>پیش‌نمایش هماهنگی بنر بالای سایت، منوی کناری و فوتر جدید</h2>
      <p>فوتر با همان طیف رنگی بنر بالای سایت، گوشه‌های گرد، عرض غیرسراسری هم‌تراز با محتوای اصلی و بدون تداخل با منوی کناری نمایش داده می‌شود.</p>
      <div class="dev-links">
        <a href="/panel/">ورود به پنل مدیریت</a>
        <a href="/api/visit?details=1">پاسخ خام API آمار بازدید</a>
      </div>
    </div>
  </main>
  ${footer}
</body>
</html>`;
}

/* ───────── سرویس‌دهی ───────── */

function serveStatic(pathname, response) {
  const safePath = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = path.join(ROOT, 'static', safePath);
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
  response.writeHead(200, {
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': 'no-store'
  });
  fs.createReadStream(file).pipe(response);
  return true;
}

// درخواست خام Node را به Request استانداردی که توابع کلاودفلر می‌شناسند تبدیل می‌کند
async function toRequest(incoming) {
  const url = new URL(incoming.url, 'http://' + (incoming.headers.host || 'localhost'));
  const headers = new Headers();
  Object.entries(incoming.headers).forEach(([key, value]) => {
    headers.set(key, Array.isArray(value) ? value.join(', ') : String(value));
  });
  let body;
  if (incoming.method !== 'GET' && incoming.method !== 'HEAD') {
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    if (chunks.length) body = Buffer.concat(chunks);
  }
  return new Request(url, { method: incoming.method, headers, body });
}

async function handleApi(request, response, url) {
  const route = url.pathname.replace(/\/+$/, '');
  const send = async result => {
    if (!result) { response.writeHead(404); response.end('not found'); return; }
    const body = Buffer.from(await result.arrayBuffer());
    const headers = {};
    result.headers.forEach((value, key) => { headers[key] = value; });
    response.writeHead(result.status, headers);
    response.end(body);
  };

  if (route === '/api/visit') {
    if (request.method === 'OPTIONS') return send(api.visit.onRequestOptions());
    if (request.method === 'POST') return send(await api.visit.onRequestPost({ request, env: ENV }));
    return send(await api.visit.onRequestGet({ request, env: ENV }));
  }

  if (route === '/api/auth') {
    if (request.method === 'OPTIONS') return send(api.auth.onRequestOptions());
    return send(await api.auth.onRequestPost({ request, env: ENV }));
  }

  // بقیه مسیرهای پنل فقط برای اینکه پنل در حالت محلی کار کند
  if (route === '/api/stats') {
    if (!api.visit) return send(json({ error: 'خطا' }, 500));
    const token = request.headers.get('Authorization');
    if (token !== 'Bearer ' + PANEL_PASSWORD) return send(json({ error: 'عدم دسترسی' }, 401));
    return send(json({
      news: countFolder('content/news'),
      gallery: countFolder('content/gallery'),
      updatedAt: new Date().toISOString()
    }));
  }

  if (route === '/api/storage') {
    const token = request.headers.get('Authorization');
    if (token !== 'Bearer ' + PANEL_PASSWORD) return send(json({ error: 'عدم دسترسی' }, 401));
    return send(json(localRepoStats()));
  }

  if (route === '/api/list') {
    const token = request.headers.get('Authorization');
    if (token !== 'Bearer ' + PANEL_PASSWORD) return send(json({ error: 'عدم دسترسی' }, 401));
    const type = url.searchParams.get('type') === 'gallery' ? 'gallery' : 'news';
    return send(json({ items: listFolder('content/' + type) }));
  }

  if (route === '/api/restore') {
    return send(json({ error: 'بازیابی در پیش‌نمایش محلی غیرفعال است؛ این قابلیت در سایت منتشرشده با دسترسی مخزن گیت‌هاب کار می‌کند.' }, 501));
  }

  if (route === '/api/about' || route === '/api/home' || route === '/api/contact') {
    const name = route.split('/').pop() + '.json';
    if (request.method === 'PUT' || request.method === 'POST') {
      return send(json({ error: 'در پیش‌نمایش محلی، ذخیره‌سازی غیرفعال است (روی کلاودفلر کار می‌کند)' }, 501));
    }
    return send(json(readData(name)));
  }

  return send(json({ error: 'مسیر آزمایشی در پیش‌نمایش محلی پشتیبانی نمی‌شود' }, 404));
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  try {
    if (url.pathname.startsWith('/api/')) {
      const apiRequest = await toRequest(request);
      return await handleApi(apiRequest, response, url);
    }

    if (url.pathname === '/' || url.pathname === '/index.html') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(previewPage());
      return;
    }

    if (url.pathname.startsWith('/css/extended/')) {
      const css = path.join(ROOT, 'assets', url.pathname.replace('/css/', 'css/'));
      if (fs.existsSync(css)) {
        response.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(fs.readFileSync(css));
        return;
      }
    }

    if (serveStatic(url.pathname, response)) return;
    response.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end('<html dir="rtl"><body style="font-family:Tahoma;padding:40px"><h2>۴۰۴ — این مسیر در پیش‌نمایش محلی نیست</h2>' +
      '<p>صفحه‌های واقعی سایت با Hugo ساخته می‌شوند. برای دیدن آمار زنده: <a href="/">صفحه پیش‌نمایش فوتر</a> یا <a href="/panel/">پنل مدیریت</a></p></body></html>');
  } catch (error) {
    console.error(error);
    response.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ error: error.message }));
  }
});

server.listen(PORT, HOST, () => {
  console.log(`پیش‌نمایش محلی آماده است: http://localhost:${PORT}`);
  console.log(`آمار بازدید در فایل ${VISIT_STORE} نگه‌داری می‌شود.`);
  console.log(`رمز پنل محلی: ${PANEL_PASSWORD}`);
});
