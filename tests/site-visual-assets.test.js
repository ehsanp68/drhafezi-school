const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const staticPath = url => path.join(root, 'static', url.replace(/^\//, ''));

function filesUnder(directory) {
  const absolute = path.join(root, directory);
  if (!fs.existsSync(absolute)) return [];
  return fs.readdirSync(absolute, { withFileTypes: true }).flatMap(entry => {
    const relative = path.join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(relative) : [relative];
  });
}

test('all local image and font assets referenced by page templates, content, and static pages are published', () => {
  const sources = ['layouts', 'data', 'content', 'static/class1', 'static/panel']
    .flatMap(filesUnder)
    .filter(file => /\.(?:css|html|json|md|toml)$/i.test(file));
  const patterns = [
    /\b(?:src|poster|data-src|href)\s*=\s*["'](\/(?:images|fonts)\/[^"'?#\s]+)/gi,
    /url\(\s*["']?(\/(?:images|fonts)\/[^"')?#\s]+)/gi,
    /["']image["']\s*:\s*["'](\/images\/[^"']+)/gi,
    /\bdict\s+["']image["']\s+["'](\/images\/[^"']+)/gi,
    /^\s*image:\s*["']?(\/images\/[^\s"']+)/gim,
    /!\[[^\]]*\]\((\/images\/[^)]+)\)/g
  ];
  const references = new Set();

  for (const source of sources) {
    const text = read(source);
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern)) references.add(match[1]);
    }
  }

  assert.ok(references.size > 0, 'the asset audit should inspect real page references');
  for (const url of references) {
    assert.ok(fs.existsSync(staticPath(url)), `${url} must exist under static/`);
  }

  const classOneLessonImages = filesUnder('static/class1')
    .filter(file => file.endsWith('.js'))
    .flatMap(file => [...read(file).matchAll(/\bimage\s*:\s*["'](assets\/media\/[^"']+)["']/g)].map(match => match[1]));
  assert.ok(classOneLessonImages.length > 0, 'the class-one course should contain media references');
  for (const image of classOneLessonImages) {
    const relativePath = image.split(/[?#]/, 1)[0];
    assert.ok(fs.existsSync(path.join(root, 'static/class1', relativePath)), `${image} must exist for class-one lesson pages`);
  }
});

test('Lalezar is served locally for the home, class-one, dashboard, and admin-panel interfaces', () => {
  const consumers = [
    ['assets/css/extended/custom.css', /@import url\('\/fonts\/lalezar\.css'\);/],
    ['static/class1/assets/css/style.css', /@import url\('\/fonts\/lalezar\.css'\);/],
    ['layouts/dashboard/list.html', /href="\/fonts\/lalezar\.css"/],
    ['static/panel/index.html', /href="\/fonts\/lalezar\.css"/]
  ];

  for (const [file, localReference] of consumers) {
    const text = read(file);
    assert.match(text, localReference, `${file} should load the shared local font stylesheet`);
    assert.doesNotMatch(text, /fonts\.googleapis\.com/i, `${file} should not depend on Google Fonts`);
  }

  const fontCss = read('static/fonts/lalezar.css');
  const fontFiles = [...fontCss.matchAll(/url\(['"]?(\/fonts\/[^)'"\s]+\.woff2)['"]?\)/g)].map(match => match[1]);
  assert.ok(fontFiles.some(file => file.includes('arabic')), 'the Arabic font subset should be present');
  assert.ok(fontFiles.some(file => file.includes('latin')), 'the Latin font subset should be present');
  for (const url of fontFiles) {
    assert.ok(fs.statSync(staticPath(url)).size > 0, `${url} should be a non-empty local WOFF2 file`);
  }
  assert.match(fontCss, /font-display:\s*swap/);
  assert.match(read('static/fonts/Lalezar-OFL.txt'), /SIL OPEN FONT LICENSE/i);
});

test('about-page hero uses an existing school image rather than a broken URL', () => {
  const about = read('layouts/about/single.html');
  const image = about.match(/<img\b[^>]*\bsrc="([^"]+)"/i);
  assert.ok(image, 'the about page should include its hero image');
  assert.equal(image[1], '/images/slider/slide4.jpg');
  assert.ok(fs.existsSync(staticPath(image[1])), `${image[1]} should be published`);
  assert.match(about, /alt="نمای مدرسه و دانش‌آموزان دبستان دکتر حافظی"/);
});
