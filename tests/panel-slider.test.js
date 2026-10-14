const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'static/panel/index.html'), 'utf8');
const layout = fs.readFileSync(path.join(root, 'layouts/index.html'), 'utf8');
const homeApiSource = fs.readFileSync(path.join(root, 'functions/api/home.js'), 'utf8');

const inlineScripts = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]);
const sliderController = inlineScripts.find(script => script.includes('saveSliderEditor') && script.includes('downloadBackup'));

/* ─────────────────── تست ۱: وجود بخش اسلایدر در پنل ─────────────────── */

test('admin panel exposes a slider manager reachable from the menu', () => {
  assert.ok(sliderController, 'the slider/backup controller script must exist in the panel');
  assert.match(html, /showSection\('slider'\)/);
  assert.match(html, /id="sliderSection"/);
  assert.match(html, /id="sliderBody"/);
  assert.match(html, /id="saveSliderBtn"/);
  assert.match(sliderController, /window\.loadSliderEditor/);
  assert.match(sliderController, /window\.saveSliderEditor/);
  assert.match(sliderController, /window\.moveSlide/);
  assert.match(sliderController, /window\.removeSlide/);
  assert.match(sliderController, /window\.addSlideRow/);
});

/* ─────────────────── تست ۲: قالب سایت اسلایدها را از داده می‌سازد ─────────────────── */

test('homepage renders slides and dots from data instead of hardcoded markup', () => {
  assert.match(layout, /\{\{ \$slides := \$home\.slider \}\}/);
  assert.match(layout, /range \$i, \$s := \$slides/);
  assert.match(layout, /data-title="\{\{ \$s\.title \}\}"/);
  assert.match(layout, /src="\{\{ \$s\.image \}\}"/);
  // پیش‌فرض‌ها فقط به‌عنوان جایگزینِ نبودِ داده باقی می‌مانند
  assert.match(layout, /\(dict "image" "\/images\/slider\/slide1\.jpg"/);
  // اسلایدهای ثابت قدیمی حذف شده‌اند
  assert.doesNotMatch(layout, /<div class="slide active">\s*<img src="\/images\/slider\/slide1\.jpg"/);
  // همگام‌سازی آنی با پنل
  assert.match(layout, /d\.slider/);
});

/* ─────────────────── اجرای functions/api/home.js با شبیه‌ساز گیت‌هاب ─────────────────── */

function loadHomeApi({ stored }) {
  const calls = [];
  const context = {
    fetch: async (url, options = {}) => {
      calls.push({ url: String(url), options });
      if (options.method === 'PUT') {
        return { ok: true, json: async () => ({ commit: { sha: 'commit-1' } }) };
      }
      if (stored === null) return { status: 404, ok: false };
      return {
        ok: true,
        json: async () => ({
          content: Buffer.from(JSON.stringify(stored), 'utf8').toString('base64'),
          sha: 'sha-123'
        })
      };
    },
    Response, URL, atob, btoa, escape, unescape, console
  };
  const source = homeApiSource
    .replace(/\bexport async function\b/g, 'async function')
    .replace(/\bexport function\b/g, 'function');
  vm.runInNewContext(source + '\nthis.__api = { onRequestGet, onRequestPut };', context);
  return { api: context.__api, calls };
}

const STORED_HOME = {
  welcome: { icon: '🎒', title: 'عنوان بنر ذخیره‌شده', subtitle: 'زیرعنوان ذخیره‌شده' },
  ticker: { enabled: true, label: '📢 اخبار فوری', items: ['مورد یک', 'مورد دو'] }
};

function makeRequest(body, auth) {
  return {
    headers: { get: name => name === 'Authorization' ? (auth || null) : null },
    json: async () => body
  };
}

test('GET /api/home always returns a slider (defaults when unset)', async () => {
  const { api } = loadHomeApi({ stored: STORED_HOME });
  const res = await api.onRequestGet({ env: { GH_TOKEN: 'gh' } });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.welcome.title, 'عنوان بنر ذخیره‌شده');
  assert.equal(data.ticker.items.length, 2);
  assert.equal(data.slider.length, 4);
  assert.equal(data.slider[0].image, '/images/slider/slide1.jpg');
  assert.ok(data.slider[0].title.length > 0);
});

test('PUT /api/home with only a slider keeps stored banner and ticker (partial merge)', async () => {
  const { api, calls } = loadHomeApi({ stored: STORED_HOME });
  const res = await api.onRequestPut({
    request: makeRequest({ slider: [{ image: '/images/uploads/new.jpg', title: 'کپشن تازه', alt: 'توضیح تازه' }] }, 'Bearer panel-secret'),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh' }
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).success, true);

  const write = calls.find(call => call.options.method === 'PUT');
  assert.ok(write, 'the API must write the merged config to GitHub');
  assert.match(write.url, /repos\/ehsanp68\/drhafezi-school\/contents\/data\/home\.json/);
  const saved = JSON.parse(Buffer.from(JSON.parse(write.options.body).content, 'base64').toString('utf8'));
  assert.equal(saved.welcome.title, 'عنوان بنر ذخیره‌شده');
  assert.equal(saved.ticker.items.length, 2);
  assert.deepEqual(saved.slider, [{ image: '/images/uploads/new.jpg', title: 'کپشن تازه', alt: 'توضیح تازه' }]);
});

test('PUT /api/home rejects requests without panel password', async () => {
  const { api, calls } = loadHomeApi({ stored: STORED_HOME });
  const res = await api.onRequestPut({
    request: makeRequest({ slider: [{ image: '/x.jpg' }] }, null),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh' }
  });
  assert.equal(res.status, 401);
  assert.equal(calls.filter(call => call.options.method === 'PUT').length, 0);
});

test('PUT /api/home validates slider entries', async () => {
  const { api } = loadHomeApi({ stored: STORED_HOME });

  const badProtocol = await api.onRequestPut({
    request: makeRequest({ slider: [{ image: 'javascript:alert(1)' }] }, 'Bearer panel-secret'),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh' }
  });
  assert.equal(badProtocol.status, 400);

  const tooMany = await api.onRequestPut({
    request: makeRequest({ slider: Array.from({ length: 9 }, (_, i) => ({ image: '/s' + i + '.jpg' })) }, 'Bearer panel-secret'),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh' }
  });
  assert.equal(tooMany.status, 400);
  assert.match((await tooMany.json()).error, /۸ اسلاید/);
});

test('PUT /api/home restores default slides when an empty slider is saved', async () => {
  const { api, calls } = loadHomeApi({ stored: { ...STORED_HOME, slider: [{ image: '/images/uploads/old.jpg' }] } });
  const res = await api.onRequestPut({
    request: makeRequest({ slider: [] }, 'Bearer panel-secret'),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh' }
  });
  assert.equal(res.status, 200);
  const write = calls.find(call => call.options.method === 'PUT');
  const saved = JSON.parse(Buffer.from(JSON.parse(write.options.body).content, 'base64').toString('utf8'));
  assert.equal(saved.slider.length, 4);
  assert.equal(saved.slider[0].image, '/images/slider/slide1.jpg');
});

/* ─────────────────── تست عملکردی اسکریپت اسلایدر صفحه اول سایت ─────────────────── */

test('homepage slider script rebuilds slides from the live /api/home response', async () => {
  const siteScript = [...layout.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)][0][1];
  assert.ok(siteScript.includes('applySlider'), 'the slider script must be able to rebuild slides');

  const initialMarkup = [
    '<div class="slide active" data-title="عنوان یک"><img src="/images/slider/slide1.jpg"></div>',
    '<div class="slide" data-title="عنوان دو"><img src="/images/slider/slide2.jpg"></div>'
  ].join('');
  const container = { html: initialMarkup };
  const dotsWrap = { html: '<button class="dot active"></button><button class="dot"></button>' };
  const dotEls = [];
  const titleEl = { textContent: '' };

  const makeClassList = () => {
    const set = new Set();
    return { add: (...n) => n.forEach(x => set.add(x)), remove: (...n) => n.forEach(x => set.delete(x)), contains: n => set.has(n) };
  };
  const heroSlider = {
    querySelector(sel) { return sel === '.slider-container' ? container : sel === '.slider-dots' ? dotsWrap : null; },
    querySelectorAll(sel) {
      if (sel === '.slide') {
        const n = (container.html.match(/class="slide/g) || []).length;
        return Array.from({ length: n }, (_, i) => ({
          classList: makeClassList(),
          getAttribute: k => (k === 'data-title' ? 'عنوان ' + (i + 1) : null)
        }));
      }
      if (sel === '.dot') {
        const n = (dotsWrap.html.match(/class="dot/g) || []).length;
        while (dotEls.length < n) dotEls.push({ classList: makeClassList(), addEventListener() {} });
        return dotEls.slice(0, n);
      }
      return [];
    }
  };
  Object.defineProperty(container, 'innerHTML', {
    get() { return container.html; },
    set(v) { container.html = v; }
  });
  Object.defineProperty(container, 'children', {
    get() { return new Array((container.html.match(/class="slide/g) || []).length); }
  });
  Object.defineProperty(dotsWrap, 'innerHTML', {
    get() { return dotsWrap.html; },
    set(v) { dotsWrap.html = v; }
  });

  const apiResponse = {
    welcome: {},
    ticker: {},
    slider: [
      { image: '/images/uploads/a.jpg', title: 'عنوان تازه', alt: 'الف' },
      { image: '/images/uploads/b.jpg', title: '', alt: '' }
    ]
  };
  const sandbox = {
    document: {
      readyState: 'complete',
      getElementById(id) {
        if (id === 'heroSlider') return heroSlider;
        if (id === 'sliderTitle') return titleEl;
        return { addEventListener() {}, style: {}, textContent: '' };
      },
      addEventListener() {}
    },
    fetch: async () => ({ ok: true, json: async () => apiResponse }),
    setInterval: () => 0,
    console
  };
  sandbox.window = sandbox;
  vm.runInContext(siteScript, vm.createContext(sandbox));

  await new Promise(resolve => setTimeout(resolve, 20));

  assert.equal((container.html.match(/class="slide/g) || []).length, 2);
  assert.equal((dotsWrap.html.match(/class="dot/g) || []).length, 2);
  assert.ok(container.html.includes('/images/uploads/a.jpg'));
  assert.ok(container.html.includes('data-title="عنوان تازه"'));
  // عنوان خالی → متن جایگزین «اسلاید ۲»
  assert.ok(container.html.includes('alt="اسلاید 2"'));
  // اولین اسلاید فوری و بقیه تنبل بارگذاری می‌شوند
  assert.ok(container.html.includes('loading="eager" fetchpriority="high"'));
  assert.equal((container.html.match(/loading="lazy"/g) || []).length, 1);
});

/* ─────────────────── تست عملکردی کنترلر پنل ─────────────────── */

function makeElement() {
  const classes = new Set();
  return {
    innerHTML: '',
    textContent: '',
    className: '',
    value: '',
    src: '',
    hidden: false,
    disabled: false,
    style: {},
    classList: {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      contains(name) { return classes.has(name); }
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    appendChild() {},
    remove() {},
    click() {},
    focus() {}
  };
}

function loadPanelController(fetchMock) {
  const elements = {};
  const element = id => (elements[id] ||= makeElement());
  const document = {
    getElementById: id => element(id),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => makeElement(),
    body: { appendChild() {}, removeChild() {} }
  };
  const window = {};
  const context = {
    window,
    document,
    fetch: fetchMock,
    localStorage: { getItem: key => key === 'panelAuth' ? 'panel-secret' : null },
    setTimeout: () => 0,
    Intl,
    console
  };
  vm.runInNewContext(sliderController, context);
  return { window, elements, element };
}

test('slider editor loads slides and saves them through the home API', async () => {
  const requests = [];
  const apiResponses = {
    '/api/home': {
      welcome: { icon: '🎒', title: 'عنوان', subtitle: 'زیرعنوان' },
      ticker: { enabled: true, label: '📢', items: ['الف'] },
      slider: [{ image: '/images/slider/slide1.jpg', title: 'اسلاید اول', alt: 'یک' }]
    }
  };
  const { window, elements } = loadPanelController(async (url, options = {}) => {
    requests.push({ url, options });
    if (options.method === 'PUT') {
      return { ok: true, json: async () => ({ success: true, commit: 'abc' }) };
    }
    return { ok: true, json: async () => JSON.parse(JSON.stringify(apiResponses['/api/home'])) };
  });

  await window.loadSliderEditor();
  assert.match(elements.sliderBody.innerHTML, /\/images\/slider\/slide1\.jpg/);
  assert.match(elements.sliderBody.innerHTML, /data-slide-field="image"/);

  await window.saveSliderEditor();
  const put = requests.find(request => request.options.method === 'PUT');
  assert.ok(put, 'saving the slider must PUT /api/home');
  assert.equal(put.options.headers['Authorization'], 'Bearer panel-secret');
  const body = JSON.parse(put.options.body);
  assert.deepEqual(body.slider, [{ image: '/images/slider/slide1.jpg', title: 'اسلاید اول', alt: 'یک' }]);
  // ذخیرهٔ اسلایدر نباید بنر و تیکر را هم بفرستد (تلفیق در سرور انجام می‌شود)
  assert.equal(body.welcome, undefined);
  assert.equal(body.ticker, undefined);
  assert.match(elements.sliderAlert.textContent, /ذخیره شد/);
});

test('slider editor refuses slides with invalid image addresses', async () => {
  const requests = [];
  const { window, elements } = loadPanelController(async (url, options = {}) => {
    requests.push({ url, options });
    return { ok: true, json: async () => ({ slider: [{ image: 'file:///etc/passwd', title: '', alt: '' }] }) };
  });

  await window.loadSliderEditor();
  await window.saveSliderEditor();
  assert.equal(requests.filter(request => request.options.method === 'PUT').length, 0);
  assert.match(elements.sliderAlert.textContent, /نشانی تصویر/);
});

test('slider editor falls back to the default slides when the stored config has none', async () => {
  const { window, elements } = loadPanelController(async () => ({
    ok: true,
    json: async () => ({ welcome: {}, ticker: {} })
  }));

  await window.loadSliderEditor();
  assert.match(elements.sliderBody.innerHTML, /\/images\/slider\/slide1\.jpg/);
  assert.match(elements.sliderBody.innerHTML, /\/images\/slider\/slide4\.jpg/);
});
