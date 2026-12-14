const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const PERSIAN_DIGITS = /^[\u06F0-\u06F9\u0660-\u0669\u066B\u066C\s٬,]+$/;

/* ───────── یک DOM ساده و کافی برای تست اسکریپت‌های مرورگر ───────── */

function createElement(tag) {
  const el = {
    tagName: tag || 'div',
    textContent: '',
    children: [],
    style: {},
    hidden: false,
    open: false,
    title: '',
    isFragment: false,
    attributes: {},
    handlers: {},
    offsetWidth: 10,
    offsetParent: {},
    classList: {
      names: new Set(),
      add(...list) { list.forEach(name => this.names.add(name)); },
      remove(...list) { list.forEach(name => this.names.delete(name)); },
      contains(name) { return this.names.has(name); },
      toggle(name, on) {
        const next = on === undefined ? !this.names.has(name) : Boolean(on);
        if (next) this.names.add(name); else this.names.delete(name);
        return next;
      }
    },
    appendChild(child) {
      if (child && child.isFragment) this.children.push(...child.children);
      else this.children.push(child);
      return child;
    },
    replaceChildren(child) { this.children = child ? this.children.slice() : []; },
    addEventListener(type, callback) { (this.handlers[type] = this.handlers[type] || []).push(callback); },
    dispatch(type, event) { (this.handlers[type] || []).forEach(callback => callback(event || {})); },
    click() { this.dispatch('click', {}); },
    setAttribute(key, value) { this.attributes[key] = value; },
    getClientRects() { return [{ width: 10, height: 10 }]; },
    querySelectorAll() { return []; }
  };
  return el;
}

function createDom() {
  const elements = {};
  const document = {
    readyState: 'complete',
    hidden: false,
    getElementById(id) { return (elements[id] = elements[id] || createElement('div')); },
    createElement(tag) { return createElement(tag); },
    createDocumentFragment() { const fragment = createElement('#fragment'); fragment.isFragment = true; return fragment; },
    addEventListener() {},
    querySelectorAll() { return []; }
  };
  return { document, elements };
}

function memoryStorage() {
  const map = {};
  return {
    map,
    getItem(key) { return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null; },
    setItem(key, value) { map[key] = String(value); },
    removeItem(key) { delete map[key]; }
  };
}

/* ────────────── اسکریپت آمار زندهٔ سایت (static/js/site-visits.js) ────────────── */

function loadFooterScript(options) {
  const dom = createDom();
  const local = options.localStorage || memoryStorage();
  const session = options.sessionStorage || memoryStorage();
  const calls = [];
  const fetchImpl = options.fetchImpl || (async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 200, json: async () => (options.summary || { online: 3, today: 12, week: 68, month: 240, total: 1234 }) };
  });
  const window = { crypto: undefined, localStorage: local, sessionStorage: session };
  const context = {
    window,
    document: dom.document,
    location: { pathname: options.path || '/news/' },
    fetch: (url, init) => { if (fetchImpl === options.fetchImpl) calls.push({ url, init }); return fetchImpl(url, init); },
    Intl,
    console,
    setTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    Date,
    Math
  };
  window.window = window;
  vm.runInNewContext(read('static/js/site-visits.js'), context);
  return { window, elements: dom.elements, calls, localStorage: local, sessionStorage: session };
}

test('the homepage has a featured live-stats panel at the bottom, while inner pages keep the compact footer version', () => {
  const home = read('layouts/index.html');
  const footer = read('layouts/partials/footer.html');
  const css = read('assets/css/extended/custom.css');
  const homeCss = css.slice(css.indexOf('/* کارت ویژهٔ آمار زنده در انتهای صفحهٔ نخست */'));

  assert.ok(home.indexOf('id="siteVisits"') > home.indexOf('id="homeMiddleSection"'), 'the stats panel should follow the homepage content');
  assert.match(home, /<section class="home-visit-statistics" id="siteVisits" aria-labelledby="homeVisitStatisticsTitle">/);
  for (const id of ['siteVisitDot', 'siteVisitUpdated', 'siteVisitOnline', 'siteVisitToday', 'siteVisitWeek', 'siteVisitMonth', 'siteVisitTotal']) {
    assert.match(home, new RegExp('id="' + id + '"'), id);
  }
  assert.doesNotMatch(home, /id="siteVisitRefresh"|class="home-visit-refresh"/);
  assert.match(footer, /\{\{ if not \.IsHome \}\}[\s\S]*?<section class="footer-column footer-visits" id="siteVisits"[\s\S]*?<\/section>\s*\{\{ end \}\}/);
  assert.match(footer, /footer-inner\{\{ if \.IsHome \}\} footer-inner--home\{\{ end \}\}/);
  assert.match(homeCss, /\.home-visit-panel\s*\{[\s\S]*?border-radius:[^;]+;[\s\S]*?box-shadow:/);
  assert.match(homeCss, /\.home-visit-dashboard\s*\{[\s\S]*?display:\s*grid/);
  assert.match(homeCss, /@media \(max-width: 480px\)[\s\S]*?\.home-visit-stat-card/);
  assert.match(homeCss, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.home-visit-statistics/);
});

test('inner-page footer keeps live visit targets instead of hard-coded numbers', () => {
  const footer = read('layouts/partials/footer.html');
  assert.match(footer, /id="siteVisits"/);
  assert.match(footer, /<script src="\/js\/site-visits\.js" defer><\/script>/);
  assert.doesNotMatch(footer, /siteVisitRefresh|footer-visits-refresh/);
  for (const id of ['siteVisitOnline', 'siteVisitToday', 'siteVisitWeek', 'siteVisitMonth', 'siteVisitTotal', 'siteVisitUpdated']) {
    assert.match(footer, new RegExp('id="' + id + '"'), id);
  }
  assert.doesNotMatch(footer, /۲ نفر|۶۸۳|۱۹<\//, 'عددهای ساختگی قبلی باید حذف شده باشند');
  assert.match(footer, /آنلاین در سایت/);
  assert.match(footer, /مجموع بازدید/);
});

test('the class-one landing page renders each live statistic from the shared visit API', () => {
  const page = read('static/class1/index.html');
  const css = read('static/class1/assets/css/style.css');
  const script = read('static/js/site-visits.js');
  const statsCard = page.match(/<section class="class1-visits" id="siteVisits"[\s\S]*?<\/section>/)?.[0];

  assert.ok(statsCard, 'the live-stats card should be present on the class-one landing page');
  assert.ok(page.indexOf('id="siteVisits"') > page.indexOf('id="nextTitle"'), 'the card should follow the class-one page content');
  for (const id of ['siteVisitDot', 'siteVisitUpdated', 'siteVisitOnline', 'siteVisitToday', 'siteVisitWeek', 'siteVisitMonth', 'siteVisitTotal']) {
    assert.equal((statsCard.match(new RegExp('id="' + id + '"', 'g')) || []).length, 1, id);
  }
  assert.doesNotMatch(statsCard, /siteVisitRefresh|به‌روزرسانی آمار/);
  assert.match(statsCard, /فعال در پنج دقیقهٔ اخیر/);
  assert.match(statsCard, /class="class1-visits__art"[\s\S]*?<svg/);
  assert.ok((statsCard.match(/<svg\b/g) || []).length >= 6, 'the stats card should include custom vector artwork and metric icons');
  assert.match(page, /<script src="\/js\/site-visits\.js" defer><\/script>/);
  assert.match(script, /var ENDPOINT = '\/api\/visit';/);
  assert.match(css, /\.class1-visits__dashboard\s*\{[\s\S]*?display:\s*grid/);
  assert.match(css, /\.class1-visits__panel::before\s*\{/);
  for (const period of ['today', 'week', 'month', 'total']) {
    assert.match(css, new RegExp('\\.class1-visits__stat-card--' + period + '\\s*\\{'));
  }
  assert.match(css, /@media \(max-width: 480px\)[\s\S]*?\.class1-visits__stats/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.class1-visits__live-dot/);
});

test('the site stats script reports a visit once and shows live numbers', async () => {
  const page = loadFooterScript({ path: '/gallery/' });
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.equal(page.calls.length, 1, 'فقط یک درخواست در هر بازدید صفحه');
  assert.equal(page.calls[0].url, '/api/visit');
  assert.equal(page.calls[0].init.method, 'POST');
  const body = JSON.parse(page.calls[0].init.body);
  assert.equal(body.path, '/gallery/');
  assert.match(body.visitorId, /^[A-Za-z0-9_-]{6,}$/);
  assert.equal(body.ping, undefined);

  assert.equal(page.elements.siteVisitOnline.textContent, new Intl.NumberFormat('fa-IR').format(3));
  assert.equal(page.elements.siteVisitToday.textContent, new Intl.NumberFormat('fa-IR').format(12));
  assert.equal(page.elements.siteVisitWeek.textContent, new Intl.NumberFormat('fa-IR').format(68));
  assert.equal(page.elements.siteVisitMonth.textContent, new Intl.NumberFormat('fa-IR').format(240));
  assert.equal(page.elements.siteVisitTotal.textContent, new Intl.NumberFormat('fa-IR').format(1234));
  assert.ok(PERSIAN_DIGITS.test(page.elements.siteVisitTotal.textContent), page.elements.siteVisitTotal.textContent);
  assert.match(page.elements.siteVisitUpdated.textContent, /زنده/);
  assert.equal(page.elements.siteVisitDot.classList.contains('is-offline'), false);

  assert.equal(page.localStorage.getItem('drhafeziVisitorId'), body.visitorId, 'شناسه بازدیدکننده ذخیره می‌شود');
  assert.equal(page.sessionStorage.getItem('drhafeziVisitReported'), null, 'پرچم نشست جلوی بازدید صفحه‌های بعدی را نمی‌گیرد');
});

test('each page reports a view even with the old session flag, and manual refresh only reads numbers', async () => {
  const local = memoryStorage();
  const session = memoryStorage();
  session.setItem('drhafeziVisitReported', '1');
  local.setItem('drhafeziVisitorId', 'abc123def456');
  const summary = { online: 1, today: 1, week: 1, month: 1, total: 9 };

  const page = loadFooterScript({ localStorage: local, sessionStorage: session, summary });
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.equal(page.calls.length, 1);
  assert.equal(page.calls[0].init.method, 'POST');
  assert.equal(JSON.parse(page.calls[0].init.body).ping, undefined, 'هر نمایش صفحه باید درخواست ثبت بازدید بفرستد');
  assert.equal(JSON.parse(page.calls[0].init.body).visitorId, 'abc123def456');

  await page.window.refreshSiteVisits();
  assert.equal(page.calls.length, 2);
  assert.equal(page.calls[1].init.method, 'GET', 'به‌روزرسانی دستی فقط آمار را می‌خواند');
});

test('when the API is unavailable the stats panel shows dashes and an honest notice', async () => {
  const page = loadFooterScript({ fetchImpl: async () => { throw new Error('offline'); } });
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.equal(page.elements.siteVisitTotal.textContent, '—');
  assert.equal(page.elements.siteVisitOnline.textContent, '—');
  assert.match(page.elements.siteVisitUpdated.textContent, /در دسترس نیست/);
  assert.ok(page.elements.siteVisitDot.classList.contains('is-offline'));
});

/* ────────────── اسکریپت پنل (static/panel/visit-stats.js) ────────────── */

function loadPanelScript(options = {}) {
  const dom = createDom();
  const calls = [];
  const summary = options.summary || {
    ok: true,
    online: 2,
    today: 15,
    week: 90,
    month: 400,
    total: 5000,
    uniqueToday: 7,
    storage: options.storage || 'kv',
    updatedAt: '2026-10-13T09:00:00.000Z'
  };
  const details = options.details || {
    online: 2, today: 15, week: 90, month: 400, total: 5000, uniqueToday: 7, storage: options.storage || 'kv',
    updatedAt: '2026-10-13T09:00:00.000Z',
    daily: [
      { date: '2026-10-12', views: 4, visitors: 2 },
      { date: '2026-10-13', views: 15, visitors: 7 }
    ],
    pages: [{ path: '/news/', views: 40 }, { path: '/', views: 25 }]
  };

  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (String(url).indexOf('details=1') !== -1) {
      if (options.detailsDenied) return { ok: false, status: 401, json: async () => ({ error: 'عدم دسترسی' }) };
      return { ok: true, status: 200, json: async () => details };
    }
    return { ok: true, status: 200, json: async () => summary };
  };

  const context = {
    window: { refreshVisitStats: null },
    document: dom.document,
    fetch: fetchImpl,
    Intl,
    console,
    setTimeout,
    setInterval: () => 0,
    MutationObserver: function () { return { observe() {} }; },
    localStorage: { getItem: () => options.token || '', setItem() {}, removeItem() {} },
    authToken: options.token || '',
    Date,
    Math
  };
  vm.runInNewContext(read('static/panel/visit-stats.js'), context);
  return { window: context.window, elements: dom.elements, calls };
}

const fa = value => new Intl.NumberFormat('fa-IR').format(value);

test('panel home keeps only news and gallery in «وضعیت محتوای سایت»', () => {
  const html = read('static/panel/index.html');
  const liveStats = read('static/panel/live-stats.js');

  assert.match(html, /id="liveStatNews"/);
  assert.match(html, /id="liveStatGallery"/);
  for (const id of ['liveStatStudents', 'liveStatTeachers', 'liveStatClasses']) {
    assert.doesNotMatch(html, new RegExp('id="' + id + '"'), id + ' باید از پنل حذف شده باشد');
    assert.doesNotMatch(liveStats, new RegExp(id), id + ' نباید در اسکریپت بماند');
  }
  assert.doesNotMatch(html, /data-stat="students"/);
  assert.doesNotMatch(html, /data-stat="teachers"/);
  assert.doesNotMatch(html, /data-stat="classes"/);
  // تب «آمار» ویرایش درباره ما باید دست‌نخورده بماند
  assert.match(html, /id="stat_students_num"/);
  assert.match(html, /id="stat_teachers_num"/);
  assert.match(html, /id="stat_classes_num"/);
});

test('panel home has a live «آمار بازدید سایت» section wired to /api/visit', () => {
  const html = read('static/panel/index.html');
  assert.match(html, /<h3 id="homeVisitsTitle">آمار بازدید سایت<\/h3>/);
  assert.match(html, /id="visitsRefresh"/);
  assert.match(html, /id="homeVisitsMore"/);
  for (const id of ['visitStatOnline', 'visitStatToday', 'visitStatUniqueToday', 'visitStatWeek', 'visitStatMonth', 'visitStatTotal']) {
    assert.match(html, new RegExp('id="' + id + '"'), id);
  }
  assert.match(html, /<script src="\/panel\/visit-stats\.js" defer><\/script>/);
});

test('panel visit section renders live numbers in Persian', async () => {
  const panel = loadPanelScript();
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.equal(panel.calls[0].url, '/api/visit');
  assert.equal(panel.elements.visitStatOnline.textContent, fa(2));
  assert.equal(panel.elements.visitStatToday.textContent, fa(15));
  assert.equal(panel.elements.visitStatUniqueToday.textContent, fa(7));
  assert.equal(panel.elements.visitStatWeek.textContent, fa(90));
  assert.equal(panel.elements.visitStatMonth.textContent, fa(400));
  assert.equal(panel.elements.visitStatTotal.textContent, fa(5000));
  assert.match(panel.elements.visitsUpdated.textContent, /زنده/);
  assert.match(panel.elements.homeVisitsStorage.textContent, /دائمی/);
  assert.equal(panel.elements.homeVisitsStorage.classList.contains('is-warning'), false);
  assert.equal(panel.elements.homeVisitsError.hidden, true);
});

test('opening the details box loads the chart and top pages with the panel password', async () => {
  const panel = loadPanelScript({ token: 'secret-pass' });
  await new Promise(resolve => setTimeout(resolve, 10));

  panel.elements.homeVisitsMore.open = true;
  panel.elements.homeVisitsMore.dispatch('toggle');
  await new Promise(resolve => setTimeout(resolve, 10));

  const detailCall = panel.calls.find(call => String(call.url).includes('details=1'));
  assert.ok(detailCall, 'جزئیات باید از /api/visit?details=1 گرفته شود');
  assert.equal(detailCall.init.headers.Authorization, 'Bearer secret-pass');

  const bars = panel.elements.visitDailyChart.children;
  assert.equal(bars.length, 2);
  assert.equal(bars[1].title.includes('۱۵'), true, bars[1].title);
  assert.match(bars[0].children[1].style.height, /^\d+px$/);

  const rows = panel.elements.visitTopPages.children;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].children[0].textContent, 'اخبار و رویدادها');
  assert.equal(rows[0].children[1].textContent, fa(40) + ' بازدید');
  assert.equal(rows[1].children[0].children[0].textContent, '/', 'مسیر اصلی در کنار نام فارسی می‌آید');
});

test('a stale panel session shows a clear message instead of an empty chart', async () => {
  const panel = loadPanelScript({ detailsDenied: true });
  await new Promise(resolve => setTimeout(resolve, 10));

  panel.elements.homeVisitsMore.open = true;
  panel.elements.homeVisitsMore.dispatch('toggle');
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.equal(panel.elements.homeVisitsError.hidden, false);
  assert.match(panel.elements.homeVisitsError.textContent, /دوباره وارد شوید/);
});

test('without KV or R2 the panel explains how to switch to permanent storage', async () => {
  const panel = loadPanelScript({ storage: 'cache' });
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.equal(panel.elements.homeVisitsStorage.classList.contains('is-warning'), true);
  assert.match(panel.elements.homeVisitsStorage.textContent, /STATS_KV/);
  assert.match(panel.elements.homeVisitsStorage.textContent, /R2/);
});

test('an R2 bucket is reported as permanent, exact storage', async () => {
  const panel = loadPanelScript({ storage: 'r2' });
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.equal(panel.elements.homeVisitsStorage.classList.contains('is-warning'), false);
  assert.match(panel.elements.homeVisitsStorage.textContent, /R2 کلاودفلر/);
  assert.match(panel.elements.homeVisitsStorage.textContent, /دقیق‌ترین/);
});

test('refresh button forces a fresh read', async () => {
  const panel = loadPanelScript();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(panel.calls.length, 1);

  panel.elements.visitsRefresh.click();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(panel.calls.length, 2);
  assert.equal(panel.calls[1].init.method, undefined, 'خواندن ساده با GET');
});


test('failed or warning API responses never render a fake zero in the homepage or footer stats', async () => {
  for (const summary of [{ ok: false, error: 'storage down', total: 0 }, { ok: true, warning: 'storage down', online: 0, today: 0, week: 0, month: 0, total: 0 }, {}]) {
    const page = loadFooterScript({ summary });
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(page.elements.siteVisitTotal.textContent, '—');
    assert.match(page.elements.siteVisitUpdated.textContent, /در دسترس نیست/);
  }
});

test('panel surfaces legacy API warnings instead of presenting successful zero statistics', async () => {
  const panel = loadPanelScript({ summary: { ok: true, warning: 'storage down', total: 0 } });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(panel.elements.homeVisitsError.hidden, false);
  assert.match(panel.elements.homeVisitsError.textContent, /storage down/);
  assert.match(panel.elements.visitsUpdated.textContent, /خطا/);
});

test('panel branding, logout and menus use accessible local vector icons', () => {
  const html = read('static/panel/index.html');
  assert.match(html, /<h1>پنل مدیریت وب سایت دبستان دکتر حافظی<\/h1>/);
  assert.match(html, /class="btn logout-btn" onclick="logout\(\)"/);
  const menu = html.split('id="mainMenu"')[1].split('<!-- صفحه نخست')[0];
  assert.equal((menu.match(/<svg /g) || []).length, 8);
  assert.equal((menu.match(/role="button" tabindex="0"/g) || []).length, 8);
  assert.doesNotMatch(menu, /📰|📢|📝|🖼️|☎️/);
  const header = read('layouts/partials/header.html');
  assert.equal((header.match(/<svg /g) || []).length, 10);
  assert.equal((header.match(/aria-hidden="true"/g) || []).length, 10);
});

test('panel management menu follows the requested top-to-bottom order', () => {
  const html = read('static/panel/index.html');
  const menu = html.split('id="mainMenu"')[1].split('<!-- صفحه نخست')[0];
  const actions = [...menu.matchAll(/onclick="showSection\('([^']+)'\)"/g)].map(match => match[1]);
  const labels = [...menu.matchAll(/<h3>(.*?)<\/h3>/g)].map(match => match[1]);

  assert.deepEqual(actions, ['news', 'gallery', 'slider', 'homeConfig', 'middle', 'about', 'contactInfo', 'backup']);
  assert.deepEqual(labels, [
    'مدیریت اخبار',
    'مدیریت گالری',
    'مدیریت اسلایدر صفحه اول',
    'مدیریت بنر و اخبار فوری',
    'ویرایش بخش میانی سایت',
    'ویرایش درباره ما',
    'ویرایش اطلاعات تماس مدرسه',
    'پشتیبان‌گیری و خروجی محتوا'
  ]);
});

test('panel management menu icons use sleek duotone SVGs and per-section color themes', () => {
  const html = read('static/panel/index.html');
  const menu = html.split('id="mainMenu"')[1].split('<!-- صفحه نخست')[0];
  const svgs = [...menu.matchAll(/<svg [\s\S]*?<\/svg>/g)].map(match => match[0]);
  assert.equal(svgs.length, 8);
  for (const svg of svgs) {
    assert.match(svg, /fill-opacity="0\./, 'هر آیکون باید لایه دوتون داشته باشد');
  }
  for (const section of ['news', 'gallery', 'slider', 'homeConfig', 'middle', 'about', 'contactInfo', 'backup']) {
    assert.match(html, new RegExp(`\\.menu-item\\[onclick\\*="${section}"\\]\\s*\\{[\\s\\S]*?--icon-color:`));
  }
});

