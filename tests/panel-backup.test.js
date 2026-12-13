const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'static/panel/index.html'), 'utf8');

const inlineScripts = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]);
const backupController = inlineScripts.find(script => script.includes('saveSliderEditor') && script.includes('downloadBackup'));

test('admin panel exposes a backup & export section reachable from the menu', () => {
  assert.ok(backupController, 'the slider/backup controller script must exist in the panel');
  assert.match(html, /showSection\('backup'\)/);
  assert.match(html, /id="backupSection"/);
  assert.match(html, /id="backupFullBtn"/);
  assert.match(html, /id="backupCountNews"/);
  assert.match(html, /id="backupCountGallery"/);
  assert.match(html, /id="backupSettingsStatus"/);
  assert.match(html, /id="backupMeta"/);
  assert.match(html, /id="backupRestoreFile"/);
  assert.match(html, /id="backupRestoreBtn"/);
  assert.match(html, /خودِ فایل عکس‌ها یا کد سایت/);
  assert.match(backupController, /window\.downloadBackup/);
  assert.match(backupController, /window\.loadBackupOverview/);
  assert.match(backupController, /window\.handleBackupFileSelected/);
  assert.match(backupController, /window\.restoreBackup/);
  assert.match(backupController, /\/api\/restore/);
  assert.match(backupController, /drhafezi-backup-/);
});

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
  const downloads = [];
  const createdBlobs = [];
  const document = {
    getElementById: id => element(id),
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: tag => {
      const el = makeElement();
      if (tag === 'a') {
        el.href = '';
        el.download = '';
        el.click = function () { downloads.push({ href: el.href, download: el.download }); };
      }
      return el;
    },
    body: { appendChild() {}, removeChild() {} }
  };
  const URL = {
    createObjectURL(blob) { createdBlobs.push(blob); return 'blob:mock-' + createdBlobs.length; },
    revokeObjectURL() {}
  };
  const window = {};
  const context = {
    window,
    document,
    fetch: fetchMock,
    localStorage: { getItem: key => key === 'panelAuth' ? 'panel-secret' : null },
    setTimeout: () => 0,
    Intl,
    Blob,
    URL,
    console
  };
  vm.runInNewContext(backupController, context);
  return { window, elements, downloads, createdBlobs };
}

function apiFetchMock(responses) {
  const requests = [];
  const fetchMock = async (url, options = {}) => {
    requests.push({ url: String(url), options });
    const handler = responses[String(url)];
    if (!handler) throw new Error('unexpected fetch: ' + url);
    return { ok: true, json: async () => JSON.parse(JSON.stringify(handler)) };
  };
  return { requests, fetchMock };
}

test('full backup gathers news, gallery and every settings file into one JSON download', async () => {
  const { requests, fetchMock } = apiFetchMock({
    '/api/list?type=news': { items: [
      { file: 'a.md', title: 'خبر', date: '2026-10-01', category: 'مدرسه', image: '', summary: 'خلاصه', grades: '۱،۲', body: 'متن خبر' },
      { file: 'b.md', title: 'خبر دوم', date: '2026-10-02', category: '', image: '', summary: '', grades: '', body: 'متن دوم' },
      { file: 'c.md', title: 'خبر سوم', date: '2026-10-03', category: '', image: '', summary: '', grades: '', body: 'متن سوم' }
    ] },
    '/api/list?type=gallery': { items: [{ file: 'g1.md', title: 'عکس', image: '/images/g.jpg', summary: 'توضیح', category: 'مدرسه' }] },
    '/api/home': { welcome: { title: 'بنر' }, ticker: { items: ['الف'] }, slider: [{ image: '/s1.jpg' }] },
    '/api/about': { intro: { title: 'درباره ما' } },
    '/api/contact': { address: 'تهران', phone: '021' }
  });
  const { window, elements, downloads, createdBlobs } = loadPanelController(fetchMock);

  await window.downloadBackup('full');

  // همهٔ منابع با احراز هویت پنل خوانده شده‌اند
  const authorized = requests.filter(request => request.options.headers && request.options.headers['Authorization'] === 'Bearer panel-secret');
  assert.ok(authorized.length >= 3, 'news, gallery and contact must be fetched with the panel token');
  assert.ok(requests.some(request => request.url === '/api/list?type=news'));
  assert.ok(requests.some(request => request.url === '/api/list?type=gallery'));
  assert.ok(requests.some(request => request.url === '/api/home'));
  assert.ok(requests.some(request => request.url === '/api/about'));
  assert.ok(requests.some(request => request.url === '/api/contact'));

  assert.equal(downloads.length, 1);
  assert.match(downloads[0].download, /^drhafezi-backup-\d{4}-\d{2}-\d{2}\.json$/);
  assert.equal(downloads[0].href, 'blob:mock-1');

  const payload = JSON.parse(await createdBlobs[0].text());
  assert.equal(payload.meta.kind, 'full');
  assert.equal(payload.meta.counts.news, 3);
  assert.equal(payload.meta.counts.gallery, 1);
  assert.equal(payload.news.length, 3);
  assert.equal(payload.news[0].grades, '۱،۲');
  assert.equal(payload.gallery.length, 1);
  assert.equal(payload.settings.home.welcome.title, 'بنر');
  assert.equal(payload.settings.about.intro.title, 'درباره ما');
  assert.equal(payload.settings.contact.phone, '021');
  assert.match(elements.backupAlert.textContent, /دانلود شد/);
  assert.equal(elements.backupMeta.hidden, false);
  assert.ok(elements.backupMeta.innerHTML.includes('کیلوبایت'));
});

test('news-only backup downloads only news data', async () => {
  const { requests, fetchMock } = apiFetchMock({
    '/api/list?type=news': { items: [{ file: 'a.md' }] }
  });
  const { window, elements, downloads, createdBlobs } = loadPanelController(fetchMock);

  await window.downloadBackup('news');

  assert.equal(requests.length, 1);
  assert.equal(downloads[0].download.includes('-news'), true);
  const payload = JSON.parse(await createdBlobs[0].text());
  assert.equal(payload.meta.kind, 'news');
  assert.equal(payload.news.length, 1);
  assert.equal(payload.settings, undefined);
  assert.equal(payload.gallery, undefined);
  assert.ok(elements.backupNewsBtn.disabled === false, 'the button must be re-enabled');
});

test('backup overview counts content and reports settings health', async () => {
  const { requests, fetchMock } = apiFetchMock({
    '/api/list?type=news': { items: [{ file: 'a.md' }, { file: 'b.md' }] },
    '/api/list?type=gallery': { items: [] },
    '/api/home': { welcome: {} },
    '/api/about': { intro: {} },
    '/api/contact': { address: 'x' }
  });
  const { window, elements } = loadPanelController(fetchMock);

  await window.loadBackupOverview();
  assert.equal(elements.backupCountNews.textContent.includes('۲'), true);
  assert.match(elements.backupCountGallery.textContent, /۰/);
  assert.equal(elements.backupSettingsStatus.textContent, 'آماده دریافت');
});

test('backup errors are shown instead of downloading a broken file', async () => {
  const requests = [];
  const fetchMock = async (url, options = {}) => {
    requests.push({ url: String(url), options });
    if (String(url) === '/api/list?type=news') throw new Error('network down');
    return { ok: true, json: async () => ({ items: [] }) };
  };
  const { window, elements, downloads } = loadPanelController(fetchMock);

  await window.downloadBackup('news');
  assert.equal(downloads.length, 0);
  assert.match(elements.backupAlert.textContent, /خطا در تهیه خروجی/);
  assert.equal(elements.backupNewsBtn.disabled, false);
});

test('a selected JSON backup is parsed and previewed before restoration is enabled', async () => {
  const { window, elements } = loadPanelController(async () => { throw new Error('unexpected fetch'); });
  const backup = {
    meta: { kind: 'full', version: 1, generatedAtShamsi: 'دوشنبه' },
    news: [{ file: 'a.md' }, { file: 'b.md' }],
    gallery: [{ file: 'g.md' }],
    settings: {
      home: { welcome: {}, ticker: {}, slider: [] },
      about: { intro: {} },
      contact: { address: 'تهران', phone: '021', email: '', hours: 'روزهای کاری' }
    }
  };

  await window.handleBackupFileSelected({
    files: [{ name: 'my-backup.json', size: 100, text: async () => JSON.stringify(backup) }]
  });

  assert.equal(elements.backupRestoreBtn.disabled, false);
  assert.match(elements.backupRestorePreview.textContent, /my-backup.json/);
  assert.match(elements.backupRestorePreview.textContent, /اخبار: ۲ مورد/);
  assert.match(elements.backupRestorePreview.textContent, /گالری: ۱ مورد/);
  assert.match(elements.backupAlert.textContent, /فایل پشتیبان بررسی شد/);
});

test('invalid backup files are rejected without enabling the restore button', async () => {
  const { window, elements } = loadPanelController(async () => { throw new Error('unexpected fetch'); });
  await window.handleBackupFileSelected({ files: [{ name: 'broken.json', size: 10, text: async () => '{bad json' }] });
  assert.equal(elements.backupRestoreBtn.disabled, true);
  assert.match(elements.backupRestorePreview.textContent, /JSON معتبر نیست/);
  assert.match(elements.backupAlert.textContent, /JSON معتبر نیست/);
});

test('restoration requires confirmation and sends the selected backup with panel authorization', async () => {
  const { requests, fetchMock } = apiFetchMock({
    '/api/restore': { success: true, deleted: { news: 1, gallery: 0 } },
    '/api/list?type=news': { items: [] },
    '/api/list?type=gallery': { items: [] },
    '/api/home': {},
    '/api/about': {},
    '/api/contact': {}
  });
  const { window, elements } = loadPanelController(fetchMock);
  const backup = {
    meta: { kind: 'news', version: 1 },
    news: [{ file: 'a.md', title: 'خبر', date: '2026-10-01', category: '', image: '', summary: '', body: 'متن' }]
  };
  await window.handleBackupFileSelected({ files: [{ name: 'news.json', size: 100, text: async () => JSON.stringify(backup) }] });

  let prompt = '';
  let confirmLabel = '';
  window.confirmPanelAction = async (message, label) => { prompt = message; confirmLabel = label; return true; };
  await window.restoreBackup();

  const restoreRequest = requests.find(request => request.url === '/api/restore');
  assert.ok(restoreRequest);
  assert.equal(restoreRequest.options.method, 'POST');
  assert.equal(restoreRequest.options.headers.Authorization, 'Bearer panel-secret');
  assert.equal(JSON.parse(restoreRequest.options.body).mode, 'replace');
  assert.equal(JSON.parse(restoreRequest.options.body).backup.meta.kind, 'news');
  assert.match(prompt, /خبرهای فعلی/);
  assert.equal(confirmLabel, 'بله، بازگردانی شود');
  assert.equal(elements.backupRestoreBtn.disabled, true);
  assert.equal(elements.backupRestoreFile.value, '');
  assert.match(elements.backupAlert.textContent, /بازیابی انجام شد/);
});

test('canceling the restore confirmation does not contact the server', async () => {
  const { requests, fetchMock } = apiFetchMock({});
  const { window, elements } = loadPanelController(fetchMock);
  const backup = { meta: { kind: 'news', version: 1 }, news: [] };
  await window.handleBackupFileSelected({ files: [{ name: 'news.json', size: 20, text: async () => JSON.stringify(backup) }] });
  window.confirmPanelAction = async () => false;

  const result = await window.restoreBackup();
  assert.equal(result, false);
  assert.equal(requests.length, 0);
  assert.equal(elements.backupRestoreBtn.disabled, false);
});
