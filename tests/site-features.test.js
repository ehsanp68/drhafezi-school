const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const os = require('node:os');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

function loadApi(rel) {
  const src = read(rel)
    .replace(/\bexport async function\b/g, 'async function')
    .replace(/\bexport function\b/g, 'function');
  const ctx = { Response, URL, Date, atob, btoa, escape, unescape, encodeURIComponent, decodeURIComponent, JSON, Promise, fetch: null };
  vm.runInNewContext(src + '\nthis.h = { onRequestGet: typeof onRequestGet !== "undefined" ? onRequestGet : undefined, onRequestPut: typeof onRequestPut !== "undefined" ? onRequestPut : undefined, onRequestPost: typeof onRequestPost !== "undefined" ? onRequestPost : undefined };', ctx);
  return ctx;
}
const b64 = s => Buffer.from(s, 'utf8').toString('base64');

test('stats API counts news and gallery files without _index (prose and labels live in /api/about)', async () => {
  const ctx = loadApi('functions/api/stats.js');
  const calls = [];
  ctx.fetch = async (url) => {
    calls.push(url);
    if (url.includes('/contents/content/news')) return new Response(JSON.stringify([
      { name: '_index.md', type: 'file' }, { name: 'a.md', type: 'file' }, { name: 'b.md', type: 'file' }, { name: 'img', type: 'dir' }
    ]), { status: 200 });
    if (url.includes('/contents/content/gallery')) return new Response(JSON.stringify([{ name: 'g.md', type: 'file' }]), { status: 200 });
    return new Response('{}', { status: 404 });
  };
  const env = { GH_TOKEN: 't', PANEL_PASSWORD: 'pw' };
  const req = (auth) => ({ headers: { get: k => (k === 'Authorization' ? auth : null) } });
  const denied = await ctx.h.onRequestGet({ request: req(null), env });
  assert.equal(denied.status, 401);
  assert.equal(calls.length, 0, 'unauthorized requests must not reach GitHub');

  const ok = await ctx.h.onRequestGet({ request: { ...req('Bearer pw'), url: 'https://x.example/api/stats' }, env });
  assert.equal(ok.status, 200);
  const data = await ok.json();
  assert.equal(data.news, 2);
  assert.equal(data.gallery, 1);
  assert.ok(data.updatedAt);
  // کارت‌های تعداد معلم/دانش‌آموز/کلاس از پنل حذف شده‌اند، پس این API هم آن‌ها را نمی‌خواند
  assert.equal(data.students, undefined);
  assert.equal(data.teachers, undefined);
  assert.equal(data.classes, undefined);
  assert.equal(calls.length, 2, 'فقط دو فراخوانی شمارش انجام می‌شود');
  assert.ok(!calls.some(url => url.includes('data/about.json')));
});

test('gallery PUT updates the same file with a SHA and escapes YAML values', async () => {
  const ctx = loadApi('functions/api/gallery.js');
  const writes = [];
  ctx.fetch = async (url, opts = {}) => {
    if (opts.method === 'PUT') {
      writes.push({ url, body: JSON.parse(opts.body) });
      return new Response(JSON.stringify({ content: { path: 'x' } }), { status: 200 });
    }
    return new Response(JSON.stringify({ sha: 'old-sha' }), { status: 200 });
  };
  const env = { GH_TOKEN: 't', PANEL_PASSWORD: 'pw' };
  const request = (auth, body, url = 'https://x.example/api/gallery?file=1700.md') => ({
    url,
    headers: { get: k => (k === 'Authorization' ? auth : null) },
    json: async () => body
  });
  const denied = await ctx.h.onRequestPut({ request: request(null, {}), env });
  assert.equal(denied.status, 401);
  assert.equal(writes.length, 0);

  const badName = await ctx.h.onRequestPut({ request: request('Bearer pw', { title: 'a', image: 'b' }, 'https://x.example/api/gallery?file=../x.md'), env });
  assert.equal(badName.status, 400);

  const res = await ctx.h.onRequestPut({ request: request('Bearer pw', { title: 'عنوان "ویژه" \\ تست', description: '', image: 'https://e.x/a.jpg', category: 'رویدادها' }), env });
  assert.equal(res.status, 200);
  assert.equal(writes.length, 1);
  assert.match(writes[0].url, /content\/gallery\/1700\.md$/);
  assert.equal(writes[0].body.sha, 'old-sha');
  const markdown = Buffer.from(writes[0].body.content, 'base64').toString('utf8');
  assert.match(markdown, /^title: "عنوان \\"ویژه\\" \\\\ تست"$/m);
  assert.match(markdown, /^category: "رویدادها"$/m);
});

test('list reader reverses YAML escaping so edits round-trip without growing backslashes', () => {
  const src = read('functions/api/list.js');
  const quoted = '"عنوان \\"ویژه\\" \\\\ تست"';
  const line = `title: ${quoted}`;
  const m = line.match(/^([^:]+):\s*(.*)$/);
  const q = m[2].trim().match(/^"(.*)"$/);
  assert.equal(q[1].replace(/\\(["\\])/g, '$1'), 'عنوان "ویژه" \\ تست');
  assert.match(src, /replace\(\/\\\\\(\["\\\\\]\)\/g, '\$1'\)/);
});

test('panel gallery UI: edit button, edit mode form and PUT wiring are present', () => {
  const html = read('static/panel/index.html');
  assert.match(html, /editGallery\('\$\{escapeHtml\(item\.file\)\}'\)/);
  assert.match(html, /id="galleryCancelEditBtn"/);
  assert.match(html, /apiCall\(endpoint, method, data\)/);
  assert.match(html, /'\/gallery\?file=' \+ encodeURIComponent\(editingFile\)/);
});

test('panel home has the site button and content-status cards wired to /api/stats', () => {
  const html = read('static/panel/index.html');
  const js = read('static/panel/live-stats.js');
  assert.match(html, /href="\/" target="_blank" rel="noopener noreferrer">🌐 مشاهده سایت مدرسه ↗/);
  for (const id of ['liveStatNews', 'liveStatGallery']) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
  assert.match(html, /<script src="\/panel\/live-stats\.js" defer><\/script>/);
  assert.match(js, /fetch\('\/api\/stats'/);
  assert.match(js, /'Authorization': 'Bearer ' \+ currentToken\(\)/);
});

test('the three school-number cards are gone from the content-status section', () => {
  const html = read('static/panel/index.html');
  const section = html.slice(html.indexOf('home-live-grid'), html.indexOf('id="homeLiveError"'));
  assert.doesNotMatch(section, /data-stat="(students|teachers|classes)"/);
  assert.match(section, /data-stat="news"/);
  assert.match(section, /data-stat="gallery"/);
});

test('contact section uses the requested title and label', () => {
  const html = read('static/panel/index.html');
  assert.match(html, /☎️ ویرایش اطلاعات تماس مدرسه/);
  assert.match(html, /<h3>ویرایش اطلاعات تماس مدرسه<\/h3>/);
});

test('main-site desktop and mobile menus use the self-hosted Lalezar font', () => {
  const css = read('assets/css/extended/custom.css');
  assert.match(css, /@import url\('\/fonts\/lalezar\.css'\);/);

  for (const selector of ['.desktop-nav a', '.mobile-nav a']) {
    const start = css.indexOf(`${selector} {`);
    const end = css.indexOf('\n}', start);
    assert.ok(start >= 0 && end > start, `${selector} should have a style rule`);
    assert.match(css.slice(start, end), /font-family:\s*'Lalezar', sans-serif !important;/);
  }
});

test('main-site homepage welcome title and subtitle use the Lalezar font', () => {
  const css = read('assets/css/extended/custom.css');

  for (const selector of ['.welcome-text h1', '.welcome-text p']) {
    const start = css.indexOf(`${selector} {`);
    const end = css.indexOf('\n}', start);
    assert.ok(start >= 0 && end > start, `${selector} should have a style rule`);
    assert.match(css.slice(start, end), /font-family:\s*'Lalezar', sans-serif !important;/);
  }
  assert.doesNotMatch(css, /DigiMadasi/);
});

test('public home, navigation, and live messages share the verified local Lalezar face', () => {
  const css = read('assets/css/extended/custom.css');
  const baseTemplate = read('layouts/_default/baseof.html');
  assert.match(baseTemplate, /resources\.Get "css\/extended\/custom\.css"/);
  assert.match(baseTemplate, /\.\s*\|\s*minify\s*\|\s*fingerprint/);
  assert.match(baseTemplate, /href="\{\{ \$styles\.RelPermalink \}\}" integrity="\{\{ \$styles\.Data\.Integrity \}\}"/);
  assert.match(baseTemplate, /errorf "Missing shared stylesheet: assets\/css\/extended\/custom\.css"/);
  assert.match(baseTemplate, /rel="preload" href="\/fonts\/lalezar-arabic-400-normal\.woff2"/);
  assert.doesNotMatch(baseTemplate, /href="\/css\/extended\/custom\.css/);
  assert.match(css, /@import url\('\/fonts\/lalezar\.css'\);/);
  assert.match(css, /body\s*\{[^}]*font-family:\s*'Lalezar', Tahoma, sans-serif !important;/s);
  const blockStart = css.indexOf('/* Match the Lalezar face seen in PR #155');
  assert.ok(blockStart >= 0, 'the shared homepage, menu, and message font rule should exist');
  const fontBlock = css.slice(blockStart);
  for (const selector of [
    '.welcome-banner',
    '.site-header .desktop-nav',
    '.site-header .mobile-nav',
    '.alert',
    '.alert *',
    '.notice',
    '.notice *',
    '.toast',
    '.toast *',
    '.form-message',
    '.form-message *',
    '.form-error',
    '.form-error *',
    '.form-success',
    '.form-success *',
    '[role="alert"]',
    '[role="alert"] *',
    '[role="status"]',
    '[role="status"] *',
    '[role="alertdialog"]',
    '[role="alertdialog"] *',
    '[aria-live]',
    '[aria-live] *'
  ]) {
    assert.ok(fontBlock.includes(selector), `${selector} should use the verified Lalezar font`);
  }
  assert.match(fontBlock, /font-family:\s*'Lalezar', Tahoma, sans-serif !important;/);
});

test('admin-panel alerts, status text and notices use the self-hosted Lalezar font', () => {
  const html = read('static/panel/index.html');
  assert.match(html, /href="\/fonts\/lalezar\.css"/);

  const start = html.indexOf('/* پیام‌های نمایشی پنل از همان فونت Lalezar استفاده می‌کنند. */');
  const end = html.indexOf("font-family: 'Lalezar', Tahoma, Arial, sans-serif !important;", start);
  assert.ok(start >= 0 && end > start, 'the panel should define a dedicated message font rule');
  const messageStyles = html.slice(start, end);
  for (const selector of [
    '.alert',
    '.notice',
    '.notice *',
    '.loading',
    '.menu-item',
    '.menu-item *',
    '.home-hint',
    '.backup-meta',
    '.backup-meta *',
    '.aev2-toast',
    '.aev2-loading',
    '.panel-confirm-dialog',
    '.panel-confirm-dialog *',
    '.shamsi-date-error',
    '.upload-status-hint',
    '#loginError',
    '[role="alert"]',
    '[role="status"]',
    '[aria-live]'
  ]) {
    assert.ok(messageStyles.includes(selector), `${selector} should use Lalezar in the panel`);
  }
  assert.ok(html.includes("font-family: 'Lalezar', Tahoma, Arial, sans-serif !important;", start));
});

test('panel confirmation prompts use the styled site dialog instead of browser confirm', () => {
  const html = read('static/panel/index.html');
  assert.match(html, /<dialog id="panelConfirmDialog" class="panel-confirm-dialog"/);
  assert.match(html, /window\.confirmPanelAction = function \(message, confirmLabel\)/);
  assert.match(html, /await window\.confirmPanelAction\(restoreConfirmation\(/);
  assert.match(html, /await window\.confirmPanelAction\('آیا از حذف این خبر/);
  assert.match(html, /await window\.confirmPanelAction\('آیا از حذف این تصویر/);
  assert.doesNotMatch(html, /\bconfirm\s*\(/);
});

test('legacy dashboard menu and messages use self-hosted Lalezar with styled confirmations and no native popups', () => {
  const dashboard = read('layouts/dashboard/list.html');
  assert.match(dashboard, /href="\/fonts\/lalezar\.css"/);
  assert.match(dashboard, /\*\s*\{[^}]*font-family:\s*'Lalezar', Tahoma, Arial, sans-serif;/s);
  assert.match(dashboard, /id="dashboardToast" class="dashboard-toast" role="status"/);
  assert.match(dashboard, /<dialog id="dashboardConfirmDialog" class="dashboard-confirm"/);
  assert.match(dashboard, /function showDashboardConfirm\(message\)/);
  assert.match(dashboard, /showDashboardToast\('✅ تصویر به گالری اضافه شد!'/);
  assert.doesNotMatch(dashboard, /\b(?:alert|confirm)\s*\(/);
});

test('header marks the current section active on desktop and mobile (template)', () => {
  const header = read('layouts/partials/header.html');
  assert.equal((header.match(/\$isHome/g) || []).length, 3);
  assert.doesNotMatch(header, /<a href="\/" class="active">/);
  for (const sec of ['about', 'news', 'gallery', 'contact']) {
    assert.equal((header.match(new RegExp('eq \\$section "' + sec + '"', 'g')) || []).length, 2, sec);
  }
});

test('footer lists the three newest news items from the site data (template)', () => {
  const footer = read('layouts/partials/footer.html');
  assert.doesNotMatch(footer, /\/news\/[123]\//);
  assert.match(footer, /range first 3 \(where site\.RegularPages "Section" "news"\)\.ByDate\.Reverse/);
  assert.match(footer, /\.RelPermalink/);
});

test('footer styling matches the top welcome banner gradient, is boxed with rounded corners, and does not overlap side menu', () => {
  const css = read('assets/css/extended/custom.css');
  const redesignedFooter = css.slice(css.indexOf('/* ===== بازطراحی شیک و واکنش‌گرای فوتر ===== */'));
  assert.match(redesignedFooter, /background:\s*linear-gradient\(135deg,\s*#667eea 0%,\s*#764ba2 100%\)/);
  assert.match(redesignedFooter, /border-radius:\s*1\.5rem/);
  assert.match(redesignedFooter, /max-width:\s*calc\(1400px - 4rem\)/);
  assert.doesNotMatch(redesignedFooter, /margin-inline-start:\s*-120px/);
  assert.doesNotMatch(redesignedFooter, /width:\s*calc\(100% \+ 120px\)/);
});

const hasHugo = (() => {
  try { execFileSync('hugo', ['version'], { stdio: 'ignore' }); return true; } catch (e) { return false; }
})();

test('built site: active nav, footer news links and contact data (requires hugo)', { skip: !hasHugo && 'hugo not installed' }, () => {
  const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'site-test-'));
  execFileSync('hugo', ['--source', root, '--destination', dest, '--quiet'], { stdio: 'ignore' });
  const page = rel => fs.readFileSync(path.join(dest, rel), 'utf8');
  const active = html => [...html.matchAll(/<a href="([^"]+)"[^>]*class="active"/g)].map(m => m[1]);

  assert.deepEqual([...new Set(active(page('index.html')))], ['/']);
  assert.deepEqual([...new Set(active(page('news/index.html')))], ['/news/']);
  assert.deepEqual([...new Set(active(page('about/index.html')))], ['/about/']);
  assert.deepEqual([...new Set(active(page('contact/index.html')))], ['/contact/']);

  const home = page('index.html');
  assert.equal((home.match(/id="siteVisits"/g) || []).length, 1, 'صفحهٔ نخست باید فقط یک کارت آمار و هدف‌های بدون شناسهٔ تکراری داشته باشد');
  assert.match(home, /class="home-visit-statistics" id="siteVisits"/);
  assert.doesNotMatch(home, /class="footer-column footer-visits"/, 'صفحهٔ نخست از کارت بزرگ استفاده می‌کند، نه خلاصهٔ کوچک فوتر');
  assert.match(page('news/index.html'), /class="footer-column footer-visits" id="siteVisits"/, 'صفحه‌های داخلی خلاصهٔ آمار را در فوتر نگه می‌دارند');
  for (const id of ['siteVisitDot', 'siteVisitUpdated', 'siteVisitOnline', 'siteVisitToday', 'siteVisitWeek', 'siteVisitMonth', 'siteVisitTotal']) {
    assert.equal((home.match(new RegExp('id="' + id + '"', 'g')) || []).length, 1, id + ' باید فقط یک بار در صفحهٔ نخست باشد');
  }
  assert.doesNotMatch(home, /id="siteVisitRefresh"|class="home-visit-refresh"/);

  const footerNews = home.slice(home.indexOf('آخرین اخبار')).split('</ul>')[0];
  const links = [...footerNews.matchAll(/<a href="([^"]+)"/g)].map(m => m[1]);
  assert.equal(links.length, 3);
  for (const link of links) assert.ok(fs.existsSync(path.join(dest, link, 'index.html')), link + ' must exist');

  assert.match(page('contact/index.html'), /02166873363/);
  assert.match(home, /02166873363/);
});
