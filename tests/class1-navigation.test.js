const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const class1 = path.join(root, 'static/class1');
const readPage = name => fs.readFileSync(path.join(class1, name), 'utf8');
const menuFrom = html => html.match(/<nav class="nav" id="siteNav"[^>]*>[\s\S]*?<\/nav>/)?.[0];

test('every class-one page has a top-menu entry for reading-fluency practice', () => {
  const pages = fs.readdirSync(class1).filter(name => name.endsWith('.html'));
  assert.ok(pages.length > 0);

  for (const page of pages) {
    const menu = menuFrom(readPage(page));
    assert.ok(menu, `${page} should have the class-one top menu`);
    assert.equal(
      (menu.match(/<a href="passages\.html">تمرین روان‌خوانی<\/a>/g) || []).length,
      1,
      `${page} should have one reading-practice menu entry`
    );
    assert.doesNotMatch(menu, /href="letters\.html"/, `${page} should not list signs in the top menu`);
  }
});

test('the homepage routes reading practice only through its top menu and keeps the lesson-one start button', () => {
  const html = readPage('index.html');
  const menu = menuFrom(html);
  const hero = html.match(/<section class="hero"[\s\S]*?<\/section>/)?.[0];
  const nonMenuHtml = html.replace(menu, '');

  assert.ok(menu);
  assert.ok(hero);
  assert.match(menu, /<a href="passages\.html">تمرین روان‌خوانی<\/a>/);
  assert.doesNotMatch(nonMenuHtml, /href="passages\.html"/);
  assert.equal((hero.match(/<a\b/g) || []).length, 1);
  assert.match(hero, /href="lessons\.html">▶ شروع از درس ۱<\/a>/);
});
