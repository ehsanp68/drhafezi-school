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
    assert.doesNotMatch(menu, /href="progress\.html"|کارنامه/, `${page} should not list the report card in the top menu`);
    assert.doesNotMatch(menu, /href="about\.html"|درباره/, `${page} should not list the about page in the top menu`);
    assert.equal((menu.match(/<li>/g) || []).length, 5, `${page} should have five primary navigation links`);
  }
});

test('class-one mobile navigation is always visible in the sticky top header', () => {
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
  const mobileStart = stylesheet.indexOf('@media (max-width: 1024px) {');
  const mobileEnd = stylesheet.indexOf('\n}', mobileStart);
  const mobileStyles = stylesheet.slice(mobileStart, mobileEnd);
  const pages = fs.readdirSync(class1).filter(name => name.endsWith('.html'));

  assert.notEqual(mobileStart, -1, 'the mobile navigation rules should exist');
  assert.ok(mobileEnd > mobileStart, 'mobile navigation rules should be closed');
  assert.match(stylesheet, /\.site-header\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;/s);
  assert.match(stylesheet, /\.nav\s*\{[^}]*border-radius:\s*999px;[^}]*background:\s*linear-gradient\(/s);
  assert.match(stylesheet, /\.nav a::before\s*\{[^}]*background:\s*var\(--nav-accent\);/s);
  assert.match(stylesheet, /\.nav a\[aria-current="page"\],\s*\.nav a:active\s*\{[^}]*background:\s*linear-gradient\(135deg,\s*#eaf7ec,\s*#dff1e3\);[^}]*color:\s*#166534;/s);
  assert.match(stylesheet, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(mobileStyles, /\.nav-toggle\s*\{\s*display:\s*none;/);
  assert.match(mobileStyles, /\.nav\s*\{[^}]*position:\s*static;[^}]*display:\s*block;/s);
  assert.match(mobileStyles, /\.nav\s*\{[^}]*flex:\s*1 0 100%;/s);
  assert.match(mobileStyles, /\.nav ul\s*\{[^}]*flex-wrap:\s*wrap;/s);
  for (const page of pages) {
    assert.match(readPage(page), /href="assets\/css\/style\.css\?v=class1-nav-soft-green-2"/, `${page} should load the refreshed navigation styles`);
  }
});

test('every selected top-menu destination is marked current and shown in green', () => {
  const appSource = fs.readFileSync(path.join(class1, 'assets/js/app.js'), 'utf8');
  const initHeaderSource = appSource.match(/function initHeader\(\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(initHeaderSource, 'the header should determine the current navigation link');
  const runInitHeader = new Function('$', '$$', 'location', `${initHeaderSource}\ninitHeader();`);
  const homeMenu = menuFrom(readPage('index.html'));
  const hrefs = [...homeMenu.matchAll(/<a href="([^"]+)"/g)].map(([, href]) => href);
  const expectedHrefs = ['index.html', 'lessons.html', 'words.html', 'sentences.html', 'passages.html'];

  assert.deepEqual(hrefs, expectedHrefs);
  for (const href of hrefs) {
    const links = hrefs.map(linkHref => ({
      attrs: {},
      getAttribute(name) { return name === 'href' ? linkHref : this.attrs[name] || null; },
      setAttribute(name, value) { this.attrs[name] = value; }
    }));
    const pathname = href === 'index.html' ? '/class1/' : `/class1/${href}`;

    runInitHeader(() => null, () => links, { pathname });
    assert.deepEqual(
      links.filter(link => link.attrs['aria-current'] === 'page').map(link => link.getAttribute('href')),
      [href],
      `${href} should be marked as the current menu destination`
    );
  }

  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
  assert.match(stylesheet, /\.nav a\[aria-current="page"\],\s*\.nav a:active\s*\{[^}]*background:\s*linear-gradient\(135deg,\s*#eaf7ec,\s*#dff1e3\);[^}]*color:\s*#166534;/s);
});

test('homepage displays the total number of lesson words and loads lesson data before app initialization', () => {
  const html = readPage('index.html');
  const lessonsScript = 'assets/js/lessons.js?v=home-lesson-word-count-1';
  const appScript = 'assets/js/app.js';
  const lessonSource = fs.readFileSync(path.join(class1, 'assets/js/lessons.js'), 'utf8');
  const { LESSONS } = new Function(`${lessonSource}\nreturn { LESSONS };`)();
  const totalWords = LESSONS.reduce((sum, lesson) => sum + lesson.words.length, 0);

  assert.equal(totalWords, 405);
  assert.ok(html.includes('<b id="countWords">۴۰۵</b> کلمه'));
  assert.ok(html.includes(lessonsScript), 'the homepage should load lesson word data');
  assert.ok(html.indexOf(lessonsScript) < html.indexOf(appScript), 'lesson data should load before app.js counts words');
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
