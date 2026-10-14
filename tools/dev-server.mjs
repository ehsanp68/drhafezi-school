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

/* ───────── پیش‌نمایش فوتر: همان بلوک آمار بازدید سایت ───────── */

function footerVisitsBlock() {
  const source = fs.readFileSync(path.join(ROOT, 'layouts/partials/footer.html'), 'utf8');
  const start = source.indexOf('<div class="footer-column footer-visits"');
  if (start === -1) return '<p>بلوک آمار بازدید پیدا نشد.</p>';
  const end = source.indexOf('  <div class="footer-bottom">', start);
  return source.slice(start, end);
}

function previewPage() {
  const css = fs.readFileSync(path.join(ROOT, 'assets/css/extended/custom.css'), 'utf8');
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>پیش‌نمایش محلی — آمار بازدید زنده</title>
  <link rel="stylesheet" href="/fonts/iransans.css">
  <style>${css}</style>
  <style>
    body { margin: 0; background: #eef2fa; font-family: 'IRANSans', Tahoma, sans-serif; }
    .dev-note { max-width: 1400px; margin: 24px auto 0; padding: 16px 20px; border-radius: 14px; background: #fff; box-shadow: var(--shadow); line-height: 2; }
    .dev-note h1 { font-size: 1.3rem; color: var(--blue-primary, #1e40af); margin: 0 0 8px; }
    .dev-note code { background: #f1f5fd; padding: 2px 6px; border-radius: 6px; direction: ltr; display: inline-block; }
    .dev-links { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 10px; }
    .dev-links a { padding: 10px 18px; border-radius: 12px; background: linear-gradient(135deg, #1e40af, #3b82f6); color: #fff; text-decoration: none; }
    .site-footer { margin-bottom: 0; }
  </style>
</head>
<body>
  <div class="dev-note">
    <h1>🎯 پیش‌نمایش محلی «آمار بازدید زنده»</h1>
    <p>این صفحه بلوک واقعی «آمار بازدید» فوتر سایت است. هر بار بازکردن یا به‌روزرسانی این صفحه، یک بازدید در <code>/api/visit</code> ثبت می‌شود؛
       عددها هر ۶۰ ثانیه و با دکمه ↻ تازه می‌شوند. «وضعیت ذخیره‌سازی» در پنل نشان می‌دهد اعداد کجا نگه‌داری می‌شوند.</p>
    <p>برای دیدن کارت‌های «آمار بازدید سایت» در پنل مدیریت: <code>/panel/</code> — رمز محلی: <code>${PANEL_PASSWORD}</code></p>
    <div class="dev-links">
      <a href="/panel/">🔐 ورود به پنل مدیریت</a>
      <a href="/api/visit?details=1">📄 پاسخ خام API (بدون رمز ← خطای ۴۰۱)</a>
    </div>
  </div>

  <footer class="site-footer">
    <div class="footer-inner">
      <div class="footer-column">
        <h3>دسترسی سریع</h3>
        <ul>
          <li><a href="/">🏠 صفحه اصلی</a></li>
          <li><a href="/news/">📰 اخبار و رویدادها</a></li>
          <li><a href="/gallery/">🖼️ گالری تصاویر</a></li>
          <li><a href="/about/">🏫 درباره ما</a></li>
          <li><a href="/contact/">📞 تماس با ما</a></li>
        </ul>
      </div>
      <div class="footer-column footer-contact">
        <h3>تماس با ما</h3>
        <p>📍 تهران، خیابان طوس، مدرسه دکتر حافظی</p>
        <p>📞 ۰۲۱۶۶۸۷۳۳۶۳</p>
      </div>
${footerVisitsBlock()}
    </div>
    <div class="footer-bottom">
      <p>کلیه حقوق این پرتال برای دبستان دکتر حافظی محفوظ است.</p>
    </div>
  </footer>
  <script src="/js/site-visits.js" defer></script>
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
