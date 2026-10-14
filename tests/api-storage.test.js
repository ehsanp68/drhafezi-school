const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../functions/api/storage.js'), 'utf8')
  .replace(/\bexport async function\b/g, 'async function')
  .replace(/\bexport function\b/g, 'function');

function loadApi(fetchMock) {
  const context = { Response, URL, fetch: fetchMock, Date, console };
  vm.runInNewContext(source + '\nthis.api = { onRequestGet };', context);
  return context.api;
}

function makeRequest(authorization = 'Bearer panel-secret') {
  return {
    url: 'https://drhafezi-school.ir/api/storage',
    headers: { get: name => name === 'Authorization' ? authorization : null }
  };
}

const REPO_URL = 'https://api.github.com/repos/ehsanp68/drhafezi-school';
const MB = 1024 * 1024;

function mockGithub({ repoSizeKb = 204800, files = [], truncated = false, repoStatus = 200, treeStatus = 200 } = {}) {
  return async url => {
    const target = String(url);
    if (target === REPO_URL) {
      return new Response(JSON.stringify({ size: repoSizeKb }), { status: repoStatus });
    }
    if (target.includes('/git/trees/main')) {
      if (treeStatus === 404) return new Response(JSON.stringify({ message: 'no commit' }), { status: 404 });
      return new Response(JSON.stringify({ tree: files, truncated }), { status: treeStatus });
    }
    return new Response(JSON.stringify({ message: 'not found' }), { status: 404 });
  };
}

function sampleTree() {
  return [
    { type: 'blob', path: 'static/images/uploads/1-school.jpg', size: 30 * MB },
    { type: 'blob', path: 'static/images/uploads/2-trip.png', size: 10 * MB },
    { type: 'blob', path: 'content/news/yelda.md', size: 2 * 1024 },
    { type: 'blob', path: 'content/gallery/sports.md', size: 1 * 1024 },
    { type: 'blob', path: 'static/images/hero.jpg', size: 5 * MB },
    { type: 'blob', path: 'hugo.toml', size: 3 * MB },
    { type: 'tree', path: 'static/images' },
    { type: 'blob', path: 'static/images/uploads/skipped-no-size.svg' }
  ];
}

test('storage endpoint refuses requests without the panel password', async () => {
  const api = loadApi(mockGithub());
  const response = await api.onRequestGet({
    request: makeRequest('Bearer wrong-password'),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh-token' }
  });
  assert.equal(response.status, 401);
});

test('storage endpoint reports what is missing when GH_TOKEN is not configured', async () => {
  const api = loadApi(mockGithub());
  const response = await api.onRequestGet({
    request: makeRequest(),
    env: { PANEL_PASSWORD: 'panel-secret' }
  });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /پیکربندی نشده/);
});

test('storage endpoint measures the repository against the 1 GB GitHub recommendation and splits usage', async () => {
  const api = loadApi(mockGithub({ repoSizeKb: 204800, files: sampleTree() })); // 200 مگابایت با تاریخچه
  const response = await api.onRequestGet({
    request: makeRequest(),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh-token', CF_PAGES_BRANCH: 'main' }
  });

  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.ok, true);
  assert.equal(data.branch, 'main');

  // ۲۰۴,۸۰۰ کیلوبایت × ۱۰۲۴ = ۲۰۰ مگابایت و سقف ۱ گیگابایت → ۱۹.۵ درصد
  assert.equal(data.repoSizeBytes, 204800 * 1024);
  assert.equal(data.budget.totalBytes, 1024 * MB);
  assert.equal(data.budget.source, 'github-recommended');
  assert.equal(data.budget.maxFileBytes, 100 * MB);
  assert.equal(data.usedPercent, 19.5);

  assert.equal(data.uploadsBytes, 40 * MB);
  assert.equal(data.contentBytes, 3 * 1024);
  assert.equal(data.otherBytes, 8 * MB); // فقط حجم فایل‌های درخت شاخه، نه تاریخچه
  assert.equal(data.filesBytes, 48 * MB + 3 * 1024);
  assert.equal(data.fileCount, 6); // ورودی‌های بدون size و پوشه‌ها شمرده نمی‌شوند
  assert.equal(data.treeTruncated, false);

  assert.deepEqual(
    data.largestFiles.map(file => file.path),
    [
      'static/images/uploads/1-school.jpg',
      'static/images/uploads/2-trip.png',
      'static/images/hero.jpg',
      'hugo.toml',
      'content/news/yelda.md',
      'content/gallery/sports.md'
    ]
  );
});

test('storage endpoint accepts a custom budget through GITHUB_BUDGET_MB', async () => {
  const api = loadApi(mockGithub({ repoSizeKb: 204800 }));
  const response = await api.onRequestGet({
    request: makeRequest(),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh-token', CF_PAGES_BRANCH: 'main', GITHUB_BUDGET_MB: '5120' }
  });
  const data = await response.json();
  assert.equal(data.budget.totalBytes, 5 * 1024 * MB);
  assert.equal(data.budget.source, 'custom');
  assert.equal(data.usedPercent, 3.9);
});

test('storage endpoint survives an empty branch without reporting a failure', async () => {
  const api = loadApi(mockGithub({ repoSizeKb: 0, treeStatus: 404 }));
  const response = await api.onRequestGet({
    request: makeRequest(),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh-token', CF_PAGES_BRANCH: 'main' }
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.repoSizeBytes, 0);
  assert.equal(data.usedPercent, 0);
  assert.deepEqual(data.largestFiles, []);
});

test('storage endpoint surfaces repository errors instead of showing a fake full disk', async () => {
  const api = loadApi(mockGithub({ repoStatus: 500 }));
  const response = await api.onRequestGet({
    request: makeRequest(),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh-token', CF_PAGES_BRANCH: 'main' }
  });
  assert.equal(response.status, 500);
  assert.match((await response.json()).error, /ناموفق بود/);
});
