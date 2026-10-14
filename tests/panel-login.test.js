const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../static/panel/index.html'), 'utf8');

// All inline (non-src) scripts of the panel page. If any of them fails to parse,
// the browser drops the whole block, so login() and friends never get defined.
const inlineScripts = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);

test('panel page has inline scripts', () => {
  assert.ok(inlineScripts.length > 0);
});

test('every inline script in the panel page parses', () => {
  inlineScripts.forEach((code, i) => {
    assert.doesNotThrow(() => new vm.Script(code, { filename: `panel-inline-${i}.js` }), `inline script #${i} has a syntax error`);
  });
});

test('login button handler and password submit are wired to login()', () => {
  assert.match(html, /<button id="loginBtn" onclick="login\(\)">/);
  assert.match(html, /id="password"[^>]*onkeydown="if\(event\.key==='Enter'\)login\(\)"/);
  assert.match(inlineScripts.join('\n'), /async function login\(\)/);
});

// همهٔ بلوک‌های @media صفحه با شرط و بدنه‌شان (برای بررسی «فقط موبایل» بودن)
function mediaBlocks(style) {
  const blocks = [];
  let i = 0;
  while (true) {
    const at = style.indexOf('@media', i);
    if (at === -1) break;
    const brace = style.indexOf('{', at);
    const condition = style.slice(at + '@media'.length, brace).replace(/\s+/g, ' ').trim();
    let depth = 0;
    let end = brace;
    for (; end < style.length; end++) {
      if (style[end] === '{') depth++;
      else if (style[end] === '}') { depth--; if (depth === 0) break; }
    }
    blocks.push({ condition, body: style.slice(brace + 1, end) });
    i = brace + 1;
  }
  return blocks;
}

// درک ساده از شرط‌های @media این صفحه: max-width / max-height / orientation / pointer
function matchesProfile(condition, profile) {
  return condition.split(',').some(part => {
    const maxWidth = part.match(/max-width:\s*(\d+)px/);
    const maxHeight = part.match(/max-height:\s*(\d+)px/);
    const orientation = part.match(/orientation:\s*(landscape|portrait)/);
    const needsCoarse = /pointer:\s*coarse/.test(part);

    if (maxWidth && profile.width > Number(maxWidth[1])) return false;
    if (maxHeight && profile.height > Number(maxHeight[1])) return false;
    if (orientation) {
      const isLandscape = profile.width > profile.height;
      if (orientation[1] === 'landscape' && !isLandscape) return false;
      if (orientation[1] === 'portrait' && isLandscape) return false;
    }
    if (needsCoarse && profile.pointer !== 'coarse') return false;
    return true;
  });
}

// ابعاد JPEG بدون هیچ کتابخانه‌ای (خواندن نشانگر SOF)
function jpegSize(file) {
  const buf = fs.readFileSync(file);
  for (let i = 2; i < buf.length - 9;) {
    if (buf[i] !== 0xFF) { i++; continue; }
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    const isSof = marker >= 0xC0 && marker <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(marker);
    if (isSof) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

test('mobile login card fits narrow and short screens', () => {
  assert.match(html, /name="viewport" content="width=device-width, initial-scale=1\.0, viewport-fit=cover"/);

  const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] || '';
  const layout = mediaBlocks(style).find(b => b.condition.includes('max-width: 640px') && b.body.includes('.login-box'));
  assert.ok(layout, 'mobile login styles should be present');
  const loginRule = layout.body.match(/\.login-box\s*\{([^}]*)\}/)?.[1] || '';

  // باکس ورود موبایل باید پایین صفحه و وسط افقی بنشیند — هم‌راستا با چیدمان دسکتاپ (bottom: 6vh)، نه وسط عمودی
  const desktopRule = style.slice(0, style.indexOf('@media')).match(/\.login-box\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(desktopRule, /bottom:\s*6vh/);
  assert.match(loginRule, /bottom:\s*6vh/);
  assert.doesNotMatch(loginRule, /top:\s*50%/);
  assert.match(loginRule, /left:\s*50%/);
  assert.match(loginRule, /transform:\s*translateX\(-50%\)/);
  assert.match(loginRule, /width:\s*min\(500px, calc\(100vw - 32px\)\)/);
  assert.match(loginRule, /max-height:\s*calc\(100dvh - 32px\)/);
  assert.match(loginRule, /overflow-y:\s*auto/);
  assert.match(layout.body, /\.login-box input\s*\{[^}]*font-size:\s*16px/);
  assert.match(layout.body, /\.login-box button\s*\{[^}]*min-height:\s*48px/);
  assert.match(style, /@media \(max-width: 640px\) and \(max-height: 480px\)/);
});

test('the school photo is the login wallpaper on mobile only — never on desktop, never after login', () => {
  const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] || '';
  const blocks = mediaBlocks(style);

  // عکس عمودی مدرسه (mobile-bg.jpg) روی صفحهٔ ورود موبایل
  const wallpaper = blocks.find(b => b.body.includes("url('/images/mobile-bg.jpg')"));
  assert.ok(wallpaper, 'mobile login wallpaper block should exist');
  assert.match(wallpaper.condition, /max-width: 820px/);
  assert.match(wallpaper.condition, /pointer: coarse/);
  assert.doesNotMatch(wallpaper.condition, /pointer: fine/);
  assert.match(wallpaper.body, /body\.login-screen::before\s*\{[^}]*position:\s*fixed[^}]*\}/);
  assert.match(wallpaper.body, /body\.login-screen::before\s*\{[^}]*linear-gradient\(180deg[^}]*\}/);
  assert.match(wallpaper.body, /body\.login-screen\s*\{[^}]*background:\s*#1e3a8a/);

  // کلاس login-screen روی body است و با ورود موفق حذف می‌شود (پس عکس به پنل نمی‌آید)
  assert.match(html, /<body class="login-screen">/);
  const fn = inlineScripts.join('\n').match(/function showDashboard\(\) \{([\s\S]*?)\n    \}/)?.[1] || '';
  assert.match(fn, /document\.body\?\.classList\?\.remove\('login-screen'\)/);

  // دسکتاپ دست‌نخورده: قاعدهٔ سراسری body خارج از هر @media است و عکس افقی را نگه می‌دارد
  const desktopBody = style.slice(0, style.indexOf('@media')).match(/\n\s*body \{([^}]*)\}/)?.[1] || '';
  assert.match(desktopBody, /url\('\/images\/panel-bg\.jpg'\)/);
  assert.ok(!desktopBody.includes('mobile-bg'), 'desktop background must not use the mobile photo');
  assert.ok(!blocks.some(b => b.body.includes("url('/images/mobile-bg.jpg')") && /pointer: fine/.test(b.condition)));

  // گوشی چرخیده (افقی) عکس افقی مدرسه را می‌گیرد، نه برش عمودی را
  const landscape = blocks.find(b => /orientation: landscape/.test(b.condition) && b.body.includes("url('/images/panel-bg.jpg')"));
  assert.ok(landscape, 'landscape phones should fall back to the landscape photo');
  assert.match(landscape.condition, /pointer: coarse/);
  assert.match(landscape.body, /body\.login-screen::before/);
});

test('the login wallpaper media queries pick the right photo per device', () => {
  const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] || '';
  const blocks = mediaBlocks(style);

  // آخرین تصویری که برای لایهٔ login-screen::before در یک دستگاه اعمال می‌شود
  const loginWallpaper = profile => {
    const urls = blocks
      .filter(b => matchesProfile(b.condition, profile) && b.body.includes('body.login-screen::before'))
      .map(b => b.body.match(/body\.login-screen::before\s*\{[^}]*url\('([^']+)'\)/)?.[1])
      .filter(Boolean);
    return urls[urls.length - 1] || null;
  };

  const phone = { width: 390, height: 844, pointer: 'coarse' };          // موبایل عمودی
  const smallPhone = { width: 320, height: 568, pointer: 'coarse' };     // موبایل کوچک
  const landscapePhone = { width: 844, height: 390, pointer: 'coarse' }; // موبایل چرخیده
  const desktop = { width: 1440, height: 900, pointer: 'fine' };         // دسکتاپ
  const narrowDesktop = { width: 420, height: 800, pointer: 'fine' };    // پنجرهٔ باریک دسکتاپ

  assert.equal(loginWallpaper(phone), '/images/mobile-bg.jpg');
  assert.equal(loginWallpaper(smallPhone), '/images/mobile-bg.jpg');
  assert.equal(loginWallpaper(landscapePhone), '/images/panel-bg.jpg');
  assert.equal(loginWallpaper(desktop), null);
  assert.equal(loginWallpaper(narrowDesktop), null);
});

test('the mobile wallpaper file is a portrait photo and the desktop one is landscape', () => {
  const mobile = jpegSize(path.join(__dirname, '../static/images/mobile-bg.jpg'));
  const desktop = jpegSize(path.join(__dirname, '../static/images/panel-bg.jpg'));

  assert.ok(mobile, 'mobile-bg.jpg should be a readable JPEG');
  assert.ok(desktop, 'panel-bg.jpg should be a readable JPEG');
  assert.ok(mobile.height > mobile.width, `mobile wallpaper must be portrait (got ${mobile.width}x${mobile.height})`);
  assert.ok(desktop.width > desktop.height, `desktop wallpaper must be landscape (got ${desktop.width}x${desktop.height})`);
});

test('news edit workflow populates form, sends PUT on save, and supports cancel', async () => {
  const elements = {};
  const makeEl = (id = '') => ({
    id,
    value: '',
    textContent: '',
    innerHTML: '',
    disabled: false,
    style: { display: '' }
  });
  const doc = {
    readyState: 'complete',
    body: { appendChild() {} },
    getElementById(id) { return elements[id] ||= makeEl(id); },
    querySelector(sel) {
      if (sel === '#newsSection .btn-success') return doc.getElementById('newsAddBtn');
      return makeEl(sel);
    },
    querySelectorAll() { return []; },
    createElement(tag) { return makeEl(tag); },
    addEventListener() {}
  };
  const requests = [];
  let storedShamsi = '';
  const windowObj = {
    scrollTo() {},
    PanelShamsiDate: {
      setFromStored(val) { storedShamsi = val; },
      getGregorianValue() { return storedShamsi; },
      clear() { storedShamsi = ''; },
      formatStoredDate(val) { return val; }
    }
  };
  const context = {
    window: windowObj,
    document: doc,
    localStorage: {
      getItem(k) { return k === 'panelAuth' ? 'secret123' : null; },
      setItem() {},
      removeItem() {}
    },
    fetch: async (url, opts = {}) => {
      requests.push({ url, opts });
      if (url.includes('/list?type=news')) {
        return {
          json: async () => ({
            items: [{
              file: '1700000000.md',
              title: 'جشن شکوفه‌ها',
              date: '2026-09-23',
              category: 'فرهنگی',
              image: '/images/test.jpg',
              summary: 'خلاصه خبر',
              body: 'متن کامل خبر'
            }]
          })
        };
      }
      return {
        json: async () => ({ commit: { sha: 'abc123' }, content: { name: '1700000000.md' } })
      };
    },
    setTimeout() {},
    confirm() { return true; },
    alert() {},
    encodeURIComponent,
    console
  };
  Object.assign(windowObj, context);

  vm.runInNewContext(inlineScripts[0], context);

  await context.editNews('1700000000.md');
  assert.equal(windowObj.EDITING_FILENAME, '1700000000.md');
  assert.equal(doc.getElementById('newsTitle').value, 'جشن شکوفه‌ها');
  assert.equal(doc.getElementById('newsCategory').value, 'فرهنگی');
  assert.equal(doc.getElementById('newsAddBtn').textContent, '💾 ذخیره ویرایش');
  assert.equal(doc.getElementById('cancelEditBtn').style.display, 'inline-block');

  doc.getElementById('newsTitle').value = 'جشن شکوفه‌ها (ویرایش شده)';
  await context.addNews();

  const putReq = requests.find(r => r.opts && r.opts.method === 'PUT');
  assert.ok(putReq, 'expected a PUT request when saving edited news');
  assert.equal(putReq.url, '/api/news?file=1700000000.md');
  const putBody = JSON.parse(putReq.opts.body);
  assert.equal(putBody.title, 'جشن شکوفه‌ها (ویرایش شده)');
  assert.equal(putBody.date, '2026-09-23');
  assert.equal(windowObj.EDITING_FILENAME, null, 'editing state resets after save');
  assert.equal(doc.getElementById('newsAddBtn').textContent, '✅ انتشار خبر');
  assert.equal(doc.getElementById('cancelEditBtn').style.display, 'none');
});

test('About V2 editor supports adding and removing Values and Team items and saves them dynamically', async () => {
  const elements = {};
  let bodyHtml = '';

  function syncInputsFromHtml(htmlStr) {
    const inputRegex = /<(input|textarea)\s+id="([^"]+)"(?:[^>]*value="([^"]*)")?[^>]*>([\s\S]*?)?(?:<\/textarea>)?/g;
    let m;
    while ((m = inputRegex.exec(htmlStr)) !== null) {
      const tag = m[1];
      const id = m[2];
      const val = tag === 'textarea' ? (m[4] || '') : (m[3] || '');
      const checked = /checked/.test(m[0]);
      elements[id] = { id, value: val, checked, focus() {} };
    }
  }

  const aev2BodyEl = {
    get innerHTML() { return bodyHtml; },
    set innerHTML(v) {
      bodyHtml = v;
      syncInputsFromHtml(v);
    },
    querySelectorAll() { return []; }
  };
  elements.aev2Body = aev2BodyEl;
  elements.dashboard = { appendChild() {} };
  const saveBtn = { disabled: false, textContent: '' };

  const doc = {
    readyState: 'complete',
    body: { appendChild() {} },
    getElementById(id) { return elements[id] || null; },
    querySelector(sel) {
      if (sel === '.aev2-btn.save') return saveBtn;
      return { style: {} };
    },
    querySelectorAll() { return []; },
    createElement() { return { style: {}, className: '' }; },
    addEventListener() {}
  };

  let savedPayload = null;
  const initialAbout = {
    intro: { title: 'دبستان دکتر حافظی', lead: 'لید', description: 'توضیح', experienceBadge: '17+', experienceText: 'سال' },
    stats: { awards: { icon: '🏆', number: 25, label: 'افتخار' } },
    grades: [{ number: '۱', title: 'پایه اول', description: 'توضیح', icon: '🎒' }],
    values: [{ icon: '🎯', title: 'آموزش با کیفیت', description: 'توضیح اول' }],
    team: [{ avatar: '👨‍💼', name: 'مدیریت مدرسه', role: 'مدیر', description: '۲۵ سال تجربه' }],
    timeline: [{ year: '۱۴۰۵', title: 'امروز', description: 'ادامه مسیر', current: true }],
    message: { title: 'پیام مدیر', text: 'متن پیام', author: 'مدیر', authorNote: 'توضیح' }
  };

  const windowObj = {};
  const context = {
    window: windowObj,
    document: doc,
    fetch: (url, opts = {}) => {
      if (opts.method === 'PUT') {
        savedPayload = JSON.parse(opts.body);
        return Promise.resolve({ json: () => Promise.resolve({ success: true }) });
      }
      return Promise.resolve({ json: () => Promise.resolve(initialAbout) });
    },
    setTimeout() {}
  };
  Object.assign(windowObj, context);

  // inlineScripts[2] is the aboutEditorV2 script
  vm.runInNewContext(inlineScripts[2], context);

  windowObj.loadAboutV2();
  await new Promise(r => setImmediate(r));

  assert.match(aev2BodyEl.innerHTML, /id="addAboutValueBtn"/);
  assert.match(aev2BodyEl.innerHTML, /id="addAboutTeamBtn"/);

  // Add a new Value item and fill it
  windowObj.addAboutValueV2();
  assert.ok(elements.ae_value_1_title, 'second value item fields should be rendered');
  elements.ae_value_1_icon.value = '💡';
  elements.ae_value_1_title.value = 'خلاقیت و نوآوری';
  elements.ae_value_1_desc.value = 'پرورش تفکر خلاق';

  // Add a new Team item and fill it
  windowObj.addAboutTeamV2();
  assert.ok(elements.ae_team_1_name, 'second team item fields should be rendered');
  elements.ae_team_1_avatar.value = '👩‍🏫';
  elements.ae_team_1_name.value = 'معاون پرورشی';
  elements.ae_team_1_role.value = 'امور تربیتی';
  elements.ae_team_1_desc.value = 'برگزاری رویدادهای فرهنگی';

  windowObj.saveAboutV2();
  await new Promise(r => setImmediate(r));

  assert.ok(savedPayload, 'saveAboutV2 should send PUT payload');
  assert.equal(savedPayload.values.length, 2);
  assert.equal(savedPayload.values[1].title, 'خلاقیت و نوآوری');
  assert.equal(savedPayload.team.length, 2);
  assert.equal(savedPayload.team[1].name, 'معاون پرورشی');
});

test('direct image upload populates URL field and shows live preview for news and gallery', async () => {
  const elements = {};
  const makeEl = (id = '') => ({
    id,
    value: '',
    src: '',
    hidden: true,
    disabled: false,
    textContent: '',
    className: '',
    style: {}
  });
  const doc = {
    readyState: 'complete',
    body: { appendChild() {} },
    getElementById(id) { return elements[id] ||= makeEl(id); },
    querySelector() { return makeEl(); },
    querySelectorAll() { return []; },
    createElement() { return makeEl(); },
    addEventListener() {}
  };

  let uploadReq = null;
  const windowObj = {};
  const context = {
    window: windowObj,
    document: doc,
    localStorage: { getItem: () => 'secret-pass' },
    fetch: async (url, opts = {}) => {
      uploadReq = { url, opts };
      return {
        json: async () => ({
          success: true,
          url: '/images/uploads/1700000000-photo.jpg',
          rawUrl: 'https://raw.githubusercontent.com/ehsanp68/drhafezi-school/main/static/images/uploads/1700000000-photo.jpg'
        })
      };
    },
    setTimeout() {}
  };
  Object.assign(windowObj, context);

  vm.runInNewContext(inlineScripts[4], context);

  await windowObj.uploadImageBase64('news', 'photo.jpg', 'data:image/jpeg;base64,aGVsbG8=');
  assert.ok(uploadReq, 'expected POST /api/upload call');
  assert.equal(uploadReq.url, '/api/upload');
  assert.equal(doc.getElementById('newsImage').value, '/images/uploads/1700000000-photo.jpg');
  assert.equal(doc.getElementById('newsImagePreviewBox').hidden, false);
  assert.equal(doc.getElementById('newsImagePreview').src, 'data:image/jpeg;base64,aGVsbG8=');

  windowObj.clearSelectedImage('news');
  assert.equal(doc.getElementById('newsImage').value, '');
  assert.equal(doc.getElementById('newsImagePreviewBox').hidden, true);
});

test('Home Banner and News Ticker editor loads, adds/removes ticker items, and saves to /api/home', async () => {
  const elements = {};
  let bodyHtml = '';

  function syncInputsFromHtml(htmlStr) {
    const inputRegex = /<input\s+([^>]+)>/g;
    let m;
    while ((m = inputRegex.exec(htmlStr)) !== null) {
      const attrs = m[1];
      const idMatch = attrs.match(/id="([^"]+)"/);
      if (!idMatch) continue;
      const id = idMatch[1];
      const valMatch = attrs.match(/value="([^"]*)"/);
      const checked = /\bchecked\b/.test(attrs);
      elements[id] = { id, value: valMatch ? valMatch[1] : '', checked, focus() {} };
    }
  }

  const homeConfigBody = {
    get innerHTML() { return bodyHtml; },
    set innerHTML(v) {
      bodyHtml = v;
      syncInputsFromHtml(v);
    }
  };
  elements.homeConfigBody = homeConfigBody;
  elements.dashboard = { appendChild() {} };
  elements.saveHomeConfigBtn = { disabled: false, textContent: '' };

  const doc = {
    readyState: 'complete',
    body: { appendChild() {} },
    getElementById(id) { return elements[id] || null; },
    querySelector() { return { style: {} }; },
    querySelectorAll() { return []; },
    createElement() { return { style: {}, className: '' }; },
    addEventListener() {}
  };

  let savedHome = null;
  const initialHome = {
    welcome: {
      icon: '🎒',
      title: 'به دبستان پسرانه دکتر حافظی خوش آمدید',
      subtitle: '📚 سال تحصیلی ۱۴۰۵-۱۴۰۶ آغاز شد'
    },
    ticker: {
      enabled: true,
      label: '📢 اخبار فوری',
      items: ['اطلاعیه اول']
    }
  };

  const windowObj = {};
  const context = {
    window: windowObj,
    document: doc,
    localStorage: { getItem: () => 'secret-pass' },
    fetch: (url, opts = {}) => {
      if (opts.method === 'PUT') {
        savedHome = JSON.parse(opts.body);
        return Promise.resolve({ json: () => Promise.resolve({ success: true }) });
      }
      return Promise.resolve({ json: () => Promise.resolve(initialHome) });
    },
    setTimeout() {}
  };
  Object.assign(windowObj, context);

  vm.runInNewContext(inlineScripts[4], context);

  windowObj.loadHomeConfig();
  await new Promise(r => setImmediate(r));

  assert.match(homeConfigBody.innerHTML, /id="addTickerItemBtn"/);
  assert.equal(elements.hc_welcome_title.value, 'به دبستان پسرانه دکتر حافظی خوش آمدید');

  // Edit welcome subtitle and add a new breaking news ticker item
  elements.hc_welcome_subtitle.value = '📚 آغاز سال تحصیلی جدید مبارک باد';
  windowObj.addTickerItem();
  assert.ok(elements.hc_ticker_item_1, 'second ticker item input should be rendered');
  elements.hc_ticker_item_1.value = '🏆 جلسه انجمن اولیا و مربیان روز دوشنبه';

  windowObj.saveHomeConfig();
  await new Promise(r => setImmediate(r));

  assert.ok(savedHome, 'saveHomeConfig should send PUT /api/home');
  assert.equal(savedHome.welcome.subtitle, '📚 آغاز سال تحصیلی جدید مبارک باد');
  assert.deepEqual(savedHome.ticker.items, [
    'اطلاعیه اول',
    '🏆 جلسه انجمن اولیا و مربیان روز دوشنبه'
  ]);
});
