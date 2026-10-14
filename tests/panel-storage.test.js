const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '../static/panel/storage-stats.js'), 'utf8');

const MB = 1024 * 1024;
const GB = 1024 * MB;

function makeElement() {
  const classes = new Set();
  return {
    children: [],
    textContent: '',
    hidden: true,
    className: '',
    style: {},
    offsetParent: {}, // یعنی «دیده می‌شود» برای isVisible
    getClientRects: () => [{}],
    classList: {
      toggle(name, force) {
        if (force === undefined) force = !classes.has(name);
        if (force) classes.add(name); else classes.delete(name);
        return force;
      },
      has: name => classes.has(name)
    },
    setAttribute(key, value) { this[key] = value; },
    addEventListener() {},
    appendChild(child) { this.children.push(child); },
    replaceChildren(...kids) { this.children = kids; }
  };
}

function loadPanel({ payload, status = 200 }) {
  const elements = {};
  const document = {
    getElementById: id => elements[id] ||= makeElement(),
    createElement: makeElement,
    createDocumentFragment: makeElement,
    addEventListener() {},
    readyState: 'complete'
  };
  // پیش‌ساخت المان‌های واقعی بخش، همان‌طور که در HTML از ابتدا وجود دارند (با «—» آغازین)
  ['storageStatTotal', 'storageStatUsed', 'storageStatFree', 'storageStatUploads', 'storagePartContent', 'storagePartOther']
    .forEach(id => { elements[id] = makeElement(); elements[id].textContent = '—'; });
  const intervals = [];
  const context = {
    Date,
    Intl,
    document,
    window: {},
    fetch: async () => new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } }),
    localStorage: { getItem: () => 'panel-secret' },
    setInterval: fn => intervals.push(fn),
    setTimeout: (fn) => fn()
  };
  vm.runInNewContext(script, context);
  return {
    elements,
    tick: () => intervals.forEach(fn => fn()),
    refresh: force => context.window.refreshStorageInfo(force)
  };
}

function payload(overrides = {}) {
  return Object.assign({
    ok: true,
    branch: 'main',
    repoSizeBytes: 200 * MB,
    uploadsBytes: 40 * MB,
    contentBytes: 3 * 1024,
    otherBytes: 9 * MB,
    filesBytes: 49 * MB,
    fileCount: 6,
    largestFiles: [
      { path: 'static/images/uploads/1-school.jpg', sizeBytes: 30 * MB },
      { path: 'hugo.toml', sizeBytes: 3 * MB }
    ],
    treeTruncated: false,
    budget: {
      totalBytes: GB,
      source: 'github-recommended',
      strongLimitBytes: 5 * GB,
      maxFileBytes: 100 * MB
    },
    usedPercent: 19.5,
    updatedAt: '2026-10-14T08:30:00.000Z'
  }, overrides);
}

test('storage panel renders Persian totals, bar percentage and the largest files list', async () => {
  const page = loadPanel({ payload: payload() });
  await page.refresh(true);

  assert.equal(page.elements.storageStatTotal.textContent, '۱ گیگابایت');
  assert.equal(page.elements.storageStatUsed.textContent, '۲۰۰ مگابایت');
  assert.equal(page.elements.storageStatFree.textContent, '۸۲۴ مگابایت');
  assert.equal(page.elements.storageStatUploads.textContent, '۴۰ مگابایت');
  assert.equal(page.elements.storagePartContent.textContent, '۳ کیلوبایت');
  assert.equal(page.elements.storagePartOther.textContent, '۹ مگابایت');
  assert.equal(page.elements.storagePercent.textContent, '۲۰٪ پر شده');
  assert.equal(page.elements.storageFreeLabel.textContent, '۸۲۴ مگابایت خالی مانده');
  assert.equal(page.elements.storageBarFill.style.width, '19.5%');
  assert.equal(page.elements.storageBar['aria-valuenow'], '20');
  assert.equal(page.elements.storageWarning.hidden, true, 'no warning while the repository is small');
  assert.equal(page.elements.homeStorageError.hidden, true);
  assert.equal(page.elements.storageLargest.children.length, 2);
  assert.match(page.elements.storageLargest.children[0].children[0].textContent, /uploads\/1-school\.jpg/);
  assert.equal(page.elements.storageLargest.children[0].children[1].textContent, '۳۰ مگابایت');
  assert.match(page.elements.storageNote.textContent, /۱ گیگابایت/);
});

test('storage panel warns in orange and red as the repository fills up', async () => {
  const warn = loadPanel({ payload: payload({ usedPercent: 84.2 }) });
  await warn.refresh(true);
  assert.equal(warn.elements.storageBarFill.style.width, '84.2%');
  assert.equal(warn.elements.storageBar.classList.has('is-warn'), true);
  assert.equal(warn.elements.storageWarning.hidden, false);
  assert.match(warn.elements.storageWarning.className, /is-warn/);
  assert.match(warn.elements.storageWarning.textContent, /رو به پر شدن/);

  const danger = loadPanel({ payload: payload({ usedPercent: 98.4 }) });
  await danger.refresh(true);
  assert.equal(danger.elements.storageBarFill.style.width, '98.4%');
  assert.equal(danger.elements.storageBar.classList.has('is-danger'), true);
  assert.match(danger.elements.storageWarning.className, /is-danger/);
  assert.match(danger.elements.storageWarning.textContent, /تقریباً پر شده/);
});

test('storage panel shows a login error instead of silent zeros', async () => {
  const page = loadPanel({ payload: { error: 'عدم دسترسی' }, status: 401 });
  await page.refresh(true);

  assert.equal(page.elements.homeStorageError.hidden, false);
  assert.match(page.elements.homeStorageError.textContent, /نشست پنل معتبر نیست/);
  assert.equal(page.elements.storageStatFree.textContent, '—');
});

test('storage panel explains a custom budget configured on Cloudflare', async () => {
  const page = loadPanel({ payload: payload({ budget: { totalBytes: 5 * GB, source: 'custom', maxFileBytes: 100 * MB } , usedPercent: 4 }) });
  await page.refresh(true);

  assert.equal(page.elements.storageStatTotal.textContent, '۵ گیگابایت');
  assert.match(page.elements.storageNote.textContent, /GITHUB_BUDGET_MB/);
});
