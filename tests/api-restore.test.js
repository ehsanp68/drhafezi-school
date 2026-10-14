const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../functions/api/restore.js'), 'utf8')
  .replace(/\bexport async function\b/g, 'async function')
  .replace(/\bexport function\b/g, 'function');

function loadApi(fetchMock) {
  const context = { Response, URL, TextEncoder, fetch: fetchMock, console };
  vm.runInNewContext(source + '\nthis.api = { onRequestPost, onRequestOptions };', context);
  return context.api;
}

function makeRequest(body, authorization = 'Bearer panel-secret') {
  return new Request('https://drhafezi-school.ir/api/restore', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: authorization },
    body: JSON.stringify(body)
  });
}

function makeGitHubMock(options = {}) {
  const requests = [];
  const originalTree = [
    { path: 'content/news/_index.md', type: 'blob', sha: 'index-news' },
    { path: 'content/news/keep.md', type: 'blob', sha: 'old-news' },
    { path: 'content/news/stale.md', type: 'blob', sha: 'stale-news' },
    { path: 'content/news/archives/nested.md', type: 'blob', sha: 'nested-news' },
    { path: 'content/gallery/_index.md', type: 'blob', sha: 'index-gallery' },
    { path: 'content/gallery/stale.md', type: 'blob', sha: 'stale-gallery' },
    { path: 'data/home.json', type: 'blob', sha: 'home-old' },
    { path: 'data/about.json', type: 'blob', sha: 'about-old' },
    { path: 'data/contact.json', type: 'blob', sha: 'contact-old' },
    { path: 'static/images/uploads/keep.jpg', type: 'blob', sha: 'image' }
  ];

  const fetchMock = async (url, init = {}) => {
    const parsed = new URL(String(url));
    const method = init.method || 'GET';
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push({ url: parsed, method, headers: init.headers || {}, body });

    if (parsed.pathname.endsWith('/git/ref/heads/main') && method === 'GET') {
      return Response.json({ object: { sha: 'commit-old' } });
    }
    if (parsed.pathname.endsWith('/git/commits/commit-old') && method === 'GET') {
      return Response.json({ tree: { sha: 'tree-old' } });
    }
    if (parsed.pathname.endsWith('/git/trees/tree-old') && method === 'GET') {
      return Response.json({ tree: originalTree, truncated: Boolean(options.truncated) });
    }
    if (parsed.pathname.endsWith('/git/trees') && method === 'POST') {
      return Response.json({ sha: 'tree-new' });
    }
    if (parsed.pathname.endsWith('/git/commits') && method === 'POST') {
      return Response.json({ sha: 'commit-new' });
    }
    if (parsed.pathname.endsWith('/git/refs/heads/main') && method === 'PATCH') {
      return Response.json({ ref: 'refs/heads/main', object: { sha: 'commit-new' } });
    }
    return Response.json({ message: 'unexpected GitHub request: ' + method + ' ' + parsed.pathname }, { status: 404 });
  };
  return { fetchMock, requests };
}

function fullBackup() {
  return {
    meta: { site: 'drhafezi-school', kind: 'full', version: 1 },
    news: [{
      file: 'keep.md', title: 'خبر بازیابی', date: '2026-10-01', category: 'آموزشی',
      image: '/images/news.jpg', summary: 'خلاصه', grades: '۱،۲', body: 'متن خبر\nخط دوم'
    }],
    gallery: [{ file: 'g1.md', title: 'تصویر بازیابی', image: '/images/old-photo.jpg', category: 'مدرسه', summary: 'توضیح تصویر' }],
    settings: {
      home: { welcome: { title: 'خانه پشتیبان' }, ticker: { items: [] }, slider: [] },
      about: { intro: { title: 'درباره پشتیبان' } },
      contact: { address: 'تهران', phone: '021', email: '', hours: 'شنبه تا چهارشنبه' }
    }
  };
}

test('restore endpoint rejects unauthenticated requests before contacting GitHub', async () => {
  const github = makeGitHubMock();
  const api = loadApi(github.fetchMock);
  const response = await api.onRequestPost({
    request: makeRequest({ mode: 'replace', backup: fullBackup() }, 'Bearer wrong'),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh-secret', CF_PAGES_BRANCH: 'main' }
  });
  assert.equal(response.status, 401);
  assert.equal(github.requests.length, 0);
});

test('restore endpoint validates the backup and rejects unsafe file paths without a write', async () => {
  const github = makeGitHubMock();
  const api = loadApi(github.fetchMock);
  const backup = fullBackup();
  backup.news[0].file = '../outside.md';
  const response = await api.onRequestPost({
    request: makeRequest({ mode: 'replace', backup }),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh-secret', CF_PAGES_BRANCH: 'main' }
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /نام یکی از فایل‌های خبر/);
  assert.equal(github.requests.length, 0);
});

test('full restore creates one atomic commit, replaces backed up sections, and preserves images and index files', async () => {
  const github = makeGitHubMock();
  const api = loadApi(github.fetchMock);
  const response = await api.onRequestPost({
    request: makeRequest({ mode: 'replace', backup: fullBackup() }),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh-secret', CF_PAGES_BRANCH: 'main' }
  });
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.equal(result.success, true);
  assert.equal(result.commit, 'commit-new');
  assert.deepEqual(JSON.parse(JSON.stringify(result.restored)), {
    news: 1, gallery: 1, settings: ['home', 'about', 'contact']
  });
  assert.deepEqual(JSON.parse(JSON.stringify(result.deleted)), { news: 1, gallery: 1 });
  assert.equal(github.requests.filter(request => request.method === 'POST' && request.url.pathname.endsWith('/git/trees')).length, 1);
  assert.equal(github.requests.filter(request => request.method === 'POST' && request.url.pathname.endsWith('/git/commits')).length, 1);
  assert.equal(github.requests.filter(request => request.method === 'PATCH').length, 1);

  const treeCall = github.requests.find(request => request.method === 'POST' && request.url.pathname.endsWith('/git/trees'));
  assert.equal(treeCall.body.base_tree, 'tree-old');
  const entries = treeCall.body.tree;
  const staleNewsDelete = entries.find(entry => entry.path === 'content/news/stale.md');
  const staleGalleryDelete = entries.find(entry => entry.path === 'content/gallery/stale.md');
  assert.equal(staleNewsDelete.sha, null);
  assert.equal(staleGalleryDelete.sha, null);
  assert.equal(entries.some(entry => entry.path === 'content/news/_index.md'), false);
  assert.equal(entries.some(entry => entry.path === 'content/news/archives/nested.md'), false);
  assert.equal(entries.some(entry => entry.path.startsWith('static/images/')), false);

  const restoredNews = entries.find(entry => entry.path === 'content/news/keep.md');
  assert.match(restoredNews.content, /title: "خبر بازیابی"/);
  assert.match(restoredNews.content, /grades: "۱،۲"/);
  assert.match(restoredNews.content, /متن خبر\nخط دوم/);
  const restoredGallery = entries.find(entry => entry.path === 'content/gallery/g1.md');
  assert.match(restoredGallery.content, /description: "توضیح تصویر"/);
  const home = entries.find(entry => entry.path === 'data/home.json');
  assert.equal(JSON.parse(home.content).welcome.title, 'خانه پشتیبان');

  for (const request of github.requests) {
    assert.equal(request.headers.Authorization, 'Bearer gh-secret');
  }
});

test('settings-only restore leaves news and gallery untouched and does not enumerate the repository tree', async () => {
  const github = makeGitHubMock();
  const api = loadApi(github.fetchMock);
  const backup = fullBackup();
  backup.meta.kind = 'settings';
  delete backup.news;
  delete backup.gallery;
  const response = await api.onRequestPost({
    request: makeRequest({ mode: 'replace', backup }),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh-secret', CF_PAGES_BRANCH: 'main' }
  });

  assert.equal(response.status, 200);
  assert.equal(github.requests.some(request => request.url.pathname.endsWith('/git/trees/tree-old')), false);
  const treeCall = github.requests.find(request => request.method === 'POST' && request.url.pathname.endsWith('/git/trees'));
  assert.deepEqual(treeCall.body.tree.map(entry => entry.path).sort(), ['data/about.json', 'data/contact.json', 'data/home.json']);
});

test('truncated GitHub tree aborts a content restore before any commit is made', async () => {
  const github = makeGitHubMock({ truncated: true });
  const api = loadApi(github.fetchMock);
  const response = await api.onRequestPost({
    request: makeRequest({ mode: 'replace', backup: fullBackup() }),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh-secret', CF_PAGES_BRANCH: 'main' }
  });

  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /هیچ تغییری ثبت نشد/);
  assert.equal(github.requests.some(request => request.method === 'POST' || request.method === 'PATCH'), false);
});
