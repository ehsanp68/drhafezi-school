const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../functions/api/list.js'), 'utf8')
  .replace(/\bexport async function\b/g, 'async function')
  .replace(/\bexport function\b/g, 'function');

function loadApi(fetchMock) {
  const context = { Response, URL, fetch: fetchMock, atob, btoa, escape, unescape, Date, console };
  vm.runInNewContext(source + '\nthis.api = { onRequestGet };', context);
  return context.api;
}

function makeRequest(url = 'https://drhafezi-school.ir/api/list?type=news') {
  return {
    url,
    headers: { get: name => name === 'Authorization' ? 'Bearer panel-secret' : null }
  };
}

test('list endpoint includes news grades and all backup fields', async () => {
  const markdown = [
    '---',
    'title: "خبر مدرسه"',
    'date: 2026-10-01',
    'category: "آموزشی"',
    'image: ""',
    'summary: "خلاصه"',
    'grades: "۱،۲"',
    '---',
    '',
    'متن کامل خبر'
  ].join('\n');
  const fetchMock = async url => {
    if (String(url).includes('/contents/content/news?')) {
      return new Response(JSON.stringify([{ name: 'news.md', url: 'https://api.github.com/file/news' }]), { status: 200 });
    }
    return new Response(JSON.stringify({ content: Buffer.from(markdown, 'utf8').toString('base64') }), { status: 200 });
  };
  const api = loadApi(fetchMock);
  const response = await api.onRequestGet({
    request: makeRequest(),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh-token', CF_PAGES_BRANCH: 'main' }
  });

  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.items.length, 1);
  assert.equal(data.items[0].file, 'news.md');
  assert.equal(data.items[0].title, 'خبر مدرسه');
  assert.equal(data.items[0].date, '2026-10-01');
  assert.equal(data.items[0].grades, '۱،۲');
  assert.equal(data.items[0].body, 'متن کامل خبر');
});

test('list endpoint returns repository errors instead of an empty list that could become a destructive backup', async () => {
  const api = loadApi(async () => new Response(JSON.stringify({ message: 'forbidden' }), { status: 403 }));
  const response = await api.onRequestGet({
    request: makeRequest(),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh-token', CF_PAGES_BRANCH: 'main' }
  });

  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /ناموفق بود/);
});

test('list endpoint refuses a partial export when an individual content file cannot be read', async () => {
  const fetchMock = async url => {
    if (String(url).includes('/contents/content/news?')) {
      return new Response(JSON.stringify([{ name: 'broken.md', url: 'https://api.github.com/file/broken' }]), { status: 200 });
    }
    return new Response(JSON.stringify({ message: 'not found' }), { status: 200 });
  };
  const api = loadApi(fetchMock);
  const response = await api.onRequestGet({
    request: makeRequest(),
    env: { PANEL_PASSWORD: 'panel-secret', GH_TOKEN: 'gh-token', CF_PAGES_BRANCH: 'main' }
  });

  assert.equal(response.status, 502);
  assert.match((await response.json()).error, /خروجی ناقص ساخته نشد/);
});
