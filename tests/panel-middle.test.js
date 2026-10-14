const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const defaults = JSON.parse(read('data/home.json')).middle;
const copy = value => JSON.parse(JSON.stringify(value));

function loadApi(stored = {}) {
  const writes = [];
  const reads = [];
  const ctx = { Response, URL, atob, btoa, escape, unescape, console,
    fetch: async (url, options = {}) => {
      if (options.method === 'PUT') {
        writes.push(JSON.parse(Buffer.from(JSON.parse(options.body).content, 'base64').toString()));
        return Response.json({ commit: { sha: 'saved' } });
      }
      reads.push(String(url));
      if (stored === null) return new Response('', { status: 404 });
      return Response.json({ sha: 'old-sha', content: Buffer.from(JSON.stringify(stored)).toString('base64') });
    }
  };
  vm.runInNewContext(read('functions/api/home.js').replace(/export /g, '') + '\nthis.api = { onRequestGet, onRequestPut };', ctx);
  const env = { PANEL_PASSWORD: 'secret', GH_TOKEN: 'token', CF_PAGES_BRANCH: 'arena/1a174f31-drhafezi-school' };
  return { writes, reads, get: () => ctx.api.onRequestGet({ env }),
    put: (body, auth = 'secret') => ctx.api.onRequestPut({ env, request: new Request('https://school.test/api/home', {
      method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth }, body: JSON.stringify(body)
    }) }) };
}

test('middle editor is keyboard-accessible from the panel and homepage is data driven', () => {
  const html = read('static/panel/index.html');
  assert.match(html, /onclick="showSection\('middle'\)"[\s\S]*?<h3>ویرایش بخش میانی سایت<\/h3>/);
  assert.match(html, /id="middleSection" class="content-area"/);
  assert.match(html, /src="\/panel\/middle-editor.js" defer/);
  const layout = read('layouts/index.html');
  assert.match(layout, /\$middle := \$home.middle/);
  assert.match(layout, /range \$middle.cards/);
  assert.match(layout, /home-middle-defaults.html/);
});

test('home GET supplies defaults for old, missing and malformed middle settings', async () => {
  for (const stored of [null, {}, { middle: { cards: [] } }]) {
    assert.deepEqual((await (await loadApi(stored).get()).json()).middle, defaults);
  }
});

test('middle PUT persists every field without overwriting banner, ticker, slider or other keys', async () => {
  const stored = { welcome: { icon: '🌟', title: 'بنر', subtitle: 'زیرعنوان' },
    ticker: { enabled: false, label: 'اخبار', items: ['اطلاعیه'] },
    slider: [{ image: '/slide.jpg', title: 'اسلاید', alt: '' }], extra: { keep: true } };
  const api = loadApi(stored);
  const middle = copy(defaults);
  middle.title = 'عنوان تازه'; middle.subtitle = '';
  middle.cards.forEach((card, i) => Object.assign(card, { title: 'عنوان ' + i, description: 'توضیح\nجدید ' + i,
    image: 'https://school.test/image' + i + '.png', alt: 'جایگزین ' + i }));
  assert.equal((await api.put({ middle })).status, 200);
  assert.deepEqual(api.writes[0], { ...stored, middle });
  assert.ok(api.reads[0].includes('ref=arena/1a174f31-drhafezi-school'));
});

test('saving other home sections preserves custom middle content', async () => {
  const middle = copy(defaults); middle.title = 'دست‌نخورده';
  const api = loadApi({ middle });
  assert.equal((await api.put({ slider: [{ image: '/new.jpg' }] })).status, 200);
  assert.deepEqual(api.writes[0].middle, middle);
});

test('middle PUT requires panel authorization and rejects invalid values before writing', async () => {
  const api = loadApi();
  assert.equal((await api.put({ middle: defaults }, 'wrong')).status, 401);
  const invalid = [null, [], {}, { ...defaults, title: '' }, { ...defaults, title: 'x'.repeat(201) },
    { ...defaults, subtitle: 'x'.repeat(501) }, { ...defaults, cards: defaults.cards.slice(0, 2) }];
  for (const patch of [{ image: 'javascript:alert(1)' }, { image: '//evil.test/a.png' }, { image: '/\\evil.test/a.png' },
    { image: 'https:///bad' }, { image: '' }, { image: '/' + 'a'.repeat(501) }, { title: 3 },
    { description: 'x'.repeat(2001) }, { alt: 'x'.repeat(201) }]) {
    const middle = copy(defaults); Object.assign(middle.cards[0], patch); invalid.push(middle);
  }
  for (const middle of invalid) assert.equal((await api.put({ middle })).status, 400, JSON.stringify(middle));
  assert.equal(api.writes.length, 0);
});

function panel(fetchMock, reader) {
  const elements = {};
  function el(id) {
    return elements[id] ||= { value: '', textContent: '', innerHTML: '', style: {}, disabled: false,
      classList: { add() {}, remove() {} } };
  }
  const ctx = { document: { getElementById: el, querySelector: () => null, querySelectorAll: () => [] },
    localStorage: { getItem: () => 'secret' }, fetch: fetchMock, FileReader: reader };
  ctx.window = ctx;
  vm.runInNewContext(read('static/panel/middle-editor.js'), ctx);
  function fill(middle = defaults) {
    el('middleTitle').value = middle.title; el('middleSubtitle').value = middle.subtitle;
    middle.cards.forEach((card, i) => {
      for (const [field, suffix] of Object.entries({ title: 'Title', description: 'Description', image: 'Image', alt: 'Alt' })) {
        el('middleCard' + i + suffix).value = card[field];
      }
    });
  }
  return { ctx, el, fill };
}

test('editor loads all fields, escapes markup, and saves only middle with authorization', async () => {
  const requests = [];
  const middle = copy(defaults); middle.cards[0].title = '<img src=x onerror="bad()">';
  const { ctx, el, fill } = panel(async (url, options = {}) => {
    requests.push({ url, options });
    return Response.json(options.method === 'PUT' ? { success: true } : { middle });
  });
  await ctx.showSection('middle');
  assert.equal(el('middleSection').style.display, 'block');
  assert.equal(el('saveMiddleBtn').disabled, false);
  assert.match(el('middleFields').innerHTML, /&lt;img src=x onerror=&quot;bad\(\)&quot;&gt;/);
  for (let i = 0; i < 3; i++) {
    for (const suffix of ['Title', 'Description', 'Image', 'Alt', 'File']) assert.ok(el('middleFields').innerHTML.includes('middleCard' + i + suffix));
  }
  fill(middle);
  await ctx.saveMiddleEditor();
  const put = requests.find(r => r.options.method === 'PUT');
  assert.equal(put.options.headers.Authorization, 'Bearer secret');
  assert.deepEqual(JSON.parse(put.options.body), { middle });
  assert.match(el('middleAlert').textContent, /ذخیره شد/);
});

test('editor refuses to save after failed load; reports save failures and retains input', async () => {
  let failLoad = true;
  let puts = 0;
  const { ctx, el, fill } = panel(async (url, options = {}) => {
    if (options.method === 'PUT') { puts++; return Response.json({ error: 'عدم دسترسی' }, { status: 401 }); }
    if (failLoad) throw new Error('offline');
    return Response.json({ middle: defaults });
  });
  await ctx.loadMiddleEditor(); await ctx.saveMiddleEditor();
  assert.equal(puts, 0); assert.equal(el('saveMiddleBtn').disabled, true);
  failLoad = false; await ctx.loadMiddleEditor(); fill();
  await ctx.saveMiddleEditor();
  assert.match(el('middleAlert').textContent, /عدم دسترسی/);
  assert.equal(el('middleTitle').value, defaults.title);
  assert.equal(el('saveMiddleBtn').disabled, false);
});

test('editor validates image URLs and required title without issuing PUT', async () => {
  const requests = [];
  const { ctx, el, fill } = panel(async (url, options = {}) => { requests.push(options); return Response.json({ middle: defaults }); });
  await ctx.loadMiddleEditor(); fill();
  el('middleCard0Image').value = 'javascript:bad()'; await ctx.saveMiddleEditor();
  assert.match(el('middleAlert').textContent, /نشانی تصویر/);
  fill(); el('middleTitle').value = ' '; await ctx.saveMiddleEditor();
  assert.match(el('middleAlert').textContent, /عنوان اصلی/);
  assert.equal(requests.filter(r => r.method === 'PUT').length, 0);
});

test('upload updates the correct card, is authenticated and blocks saves while pending', async () => {
  let reader;
  class Reader { constructor() { reader = this; } readAsDataURL() {} }
  const requests = [];
  const { ctx, el, fill } = panel(async (url, options = {}) => {
    requests.push({ url, options });
    return Response.json(url === '/api/upload' ? { success: true, url: '/images/uploads/new.png' } : { middle: defaults });
  }, Reader);
  await ctx.loadMiddleEditor(); fill();
  ctx.uploadMiddleImage(1, { files: [{ type: 'text/plain', size: 5 }] });
  assert.match(el('middleCard1Status').textContent, /حداکثر/);
  ctx.uploadMiddleImage(1, { files: [{ name: 'photo.png', type: 'image/png', size: 100 }] });
  assert.equal(el('saveMiddleBtn').disabled, true);
  await ctx.saveMiddleEditor();
  assert.equal(requests.filter(r => r.options.method === 'PUT').length, 0);
  await reader.onload({ target: { result: 'data:image/png;base64,eA==' } });
  const upload = requests.find(r => r.url === '/api/upload');
  assert.equal(upload.options.headers.Authorization, 'Bearer secret');
  assert.equal(JSON.parse(upload.options.body).filename, 'photo.png');
  assert.equal(el('middleCard1Image').value, '/images/uploads/new.png');
  assert.equal(el('middleCard1Preview').src, '/images/uploads/new.png');
  assert.equal(el('middleCard0Image').value, defaults.cards[0].image);
  assert.equal(el('saveMiddleBtn').disabled, false);
});

test('homepage live synchronization updates section and escapes card text', async () => {
  const middle = copy(defaults); middle.title = 'عنوان زنده'; middle.subtitle = '';
  middle.cards[0].description = '<script>bad()</script>';
  const elements = {};
  const el = id => elements[id] ||= { textContent: '', innerHTML: '', style: {}, addEventListener() {} };
  const slider = { querySelector: () => null, querySelectorAll: () => [{ classList: { add() {}, remove() {} }, addEventListener() {} }] };
  elements.heroSlider = slider;
  const source = [...read('layouts/index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)][0][1];
  vm.runInNewContext(source, { document: { readyState: 'complete', getElementById: el },
    fetch: async () => Response.json({ middle }), setInterval() {} });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(el('homeMiddleTitle').textContent, middle.title);
  assert.equal(el('homeMiddleSubtitle').textContent, '');
  assert.match(el('homeMiddleCards').innerHTML, /&lt;script&gt;bad\(\)&lt;\/script&gt;/);
  assert.equal((el('homeMiddleCards').innerHTML.match(/class="card"/g) || []).length, 3);
});

const { execFileSync } = require('node:child_process');
const os = require('node:os');
const hasHugo = (() => { try { execFileSync('hugo', ['version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
test('Hugo builds edited middle content and falls back for older home data', { skip: !hasHugo && 'hugo not installed' }, () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'middle-build-'));
  const dataDir = path.join(temporary, 'data');
  fs.cpSync(path.join(root, 'data'), dataDir, { recursive: true });
  fs.copyFileSync(path.join(root, 'hugo.toml'), path.join(temporary, 'hugo.toml'));
  for (const folder of ['layouts', 'assets', 'content', 'static']) {
    fs.symlinkSync(path.join(root, folder), path.join(temporary, folder), 'dir');
  }
  const home = JSON.parse(read('data/home.json'));
  function build() {
    fs.writeFileSync(path.join(dataDir, 'home.json'), JSON.stringify(home));
    execFileSync('hugo', ['--source', temporary, '--destination', path.join(temporary, 'public'), '--quiet'], { stdio: 'pipe' });
    return fs.readFileSync(path.join(temporary, 'public/index.html'), 'utf8');
  }
  try {
    home.middle.title = 'عنوان اختصاصی';
    home.middle.subtitle = '';
    home.middle.cards[0] = { image: '/images/edited.png', title: '<b>عنوان باکس</b>', alt: 'تصویر اختصاصی', description: 'توضیح تازه' };
    let html = build();
    assert.match(html, /<h2 id="homeMiddleTitle">عنوان اختصاصی<\/h2>/);
    assert.match(html, /<p id="homeMiddleSubtitle"><\/p>/);
    assert.match(html, /src="\/images\/edited.png" alt="تصویر اختصاصی"/);
    assert.match(html, /&lt;b&gt;عنوان باکس&lt;\/b&gt;/);
    delete home.middle;
    html = build();
    assert.match(html, /<h2 id="homeMiddleTitle">سرمایه انسانی<\/h2>/);
    assert.match(html, /src="\/images\/human-resources\/teachers.png"/);
  } finally { fs.rmSync(temporary, { recursive: true, force: true }); }
});
