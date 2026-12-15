const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const class1 = path.join(root, 'static/class1');
const appSource = fs.readFileSync(path.join(class1, 'assets/js/app.js'), 'utf8');
const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
const lockedMessage = 'هنوز درسمون به اینجا نرسیده وقتی درسمون به اینجا رسید،قفل این گزینه هم باز میشه';

function makeLink(href, dataset = {}) {
  const attributes = { href };
  const classes = new Set();
  return {
    dataset: { ...dataset },
    classList: { add(name) { classes.add(name); }, contains(name) { return classes.has(name); } },
    getAttribute(name) { return attributes[name] ?? null; },
    setAttribute(name, value) { attributes[name] = String(value); },
    removeAttribute(name) { delete attributes[name]; },
    attributes,
    classes
  };
}

function makeNavigationHarness(links) {
  const documentHandlers = {};
  const document = {
    readyState: 'loading',
    body: { dataset: {}, classList: { add() {}, remove() {} } },
    querySelectorAll(selector) { return selector === 'a[href]' ? links : []; },
    addEventListener(name, handler) { documentHandlers[name] = handler; },
    querySelector() { return null; }
  };
  const context = vm.createContext({
    document,
    window: { location: { href: 'https://school.example/class1/index.html', origin: 'https://school.example' } },
    URL,
    localStorage: { getItem() { return null; }, setItem() {} },
    setTimeout() { return 1; },
    clearTimeout() {}
  });
  vm.runInContext(appSource, context, { filename: 'app.js' });
  return { context, documentHandlers };
}

test('all links to sentences and passages stay on-page, advertise the lock, and keep the pages hidden', () => {
  const pages = fs.readdirSync(class1).filter(name => name.endsWith('.html'));
  for (const page of pages) {
    const html = fs.readFileSync(path.join(class1, page), 'utf8');
    assert.doesNotMatch(html, /href="(?:[^"#]*\/)?(?:sentences|passages)\.html(?:[?#][^"]*)?"/, `${page} must not link directly to a locked page`);
    for (const [, attributes] of html.matchAll(/<a\b([^>]*data-locked-practice="(?:sentences|passages)"[^>]*)>/g)) {
      const practice = attributes.match(/data-locked-practice="(sentences|passages)"/)?.[1];
      const href = attributes.match(/href="([^"]+)"/)?.[1];
      assert.equal(href, `#locked-${practice}`, `${page} should link to its matching in-page lock`);
      assert.match(attributes, /aria-disabled="true"/);
      assert.match(attributes, /aria-haspopup="dialog"/);
    }
  }

  assert.doesNotMatch(appSource, /href="(?:[^"#]*\/)?(?:sentences|passages)\.html(?:[?#][^"]*)?"/, 'script-generated links must not point directly to locked pages');
  assert.match(appSource, /<a class="btn btn--primary is-locked-practice-link" href="#locked-passages" data-locked-practice="passages"/);

  for (const page of ['sentences.html', 'passages.html']) {
    const html = fs.readFileSync(path.join(class1, page), 'utf8');
    assert.match(html, /<main id="main" hidden>/, `${page} content should remain hidden while locked`);
  }
  assert.match(appSource, /page === "sentences" \|\| page === "passages"[\s\S]*?showLockedPracticeNotice\(true\)/);
});

test('clicking either locked destination prevents navigation and shows the notice', () => {
  const sentences = makeLink('#locked-sentences', { lockedPractice: 'sentences' });
  const passages = makeLink('passages.html?from=progress');
  const words = makeLink('words.html');
  const { context, documentHandlers } = makeNavigationHarness([sentences, passages, words]);
  const notices = [];
  context.showLockedPracticeNotice = lockedPage => notices.push(Boolean(lockedPage));
  context.initLockedPracticeNavigation();

  assert.equal(sentences.getAttribute('aria-disabled'), 'true');
  assert.equal(sentences.getAttribute('aria-haspopup'), 'dialog');
  assert.equal(sentences.classes.has('is-locked-practice-link'), true);
  assert.equal(passages.dataset.lockedPractice, 'passages');
  assert.equal(passages.getAttribute('href'), '#locked-passages', 'legacy or dynamic links are rewritten to an in-page target');
  assert.equal(passages.getAttribute('target'), null, 'locked links must not open a new tab');

  for (const link of [sentences, passages]) {
    let prevented = false;
    documentHandlers.click({
      target: { closest(selector) { return selector === 'a[href]' ? link : null; } },
      preventDefault() { prevented = true; }
    });
    assert.equal(prevented, true);
  }
  let normalLinkPrevented = false;
  documentHandlers.click({
    target: { closest(selector) { return selector === 'a[href]' ? words : null; } },
    preventDefault() { normalLinkPrevented = true; }
  });
  assert.equal(normalLinkPrevented, false, 'unlocked navigation should keep working');
  assert.deepEqual(notices, [false, false]);
});

test('number learning stays locked from the home CTA and direct number-page links', () => {
  const home = fs.readFileSync(path.join(class1, 'index.html'), 'utf8');
  assert.match(home, /href="#locked-numbers" data-locked-practice="numbers"[^>]*aria-haspopup="dialog" aria-disabled="true"/);
  assert.match(appSource, /const LOCKED_NUMBER_LEARNING_MESSAGE = "عزیزم، هنوز این قسمت کامل نشده";/);

  const numbers = makeLink('#locked-numbers', { lockedPractice: 'numbers' });
  const numberCatalog = makeLink('numbers.html');
  const numberLesson = makeLink('number-lesson.html?n=3');
  const { context, documentHandlers } = makeNavigationHarness([numbers, numberCatalog, numberLesson]);
  const notices = [];
  context.showLockedPracticeNotice = (lockedPage, options) => notices.push({
    lockedPage: Boolean(lockedPage),
    options: JSON.parse(JSON.stringify(options || {}))
  });
  context.initLockedPracticeNavigation();

  for (const link of [numbers, numberCatalog, numberLesson]) {
    assert.equal(link.getAttribute('aria-disabled'), 'true');
    assert.equal(link.getAttribute('aria-haspopup'), 'dialog');
    assert.equal(link.getAttribute('href'), '#locked-numbers');
    let prevented = false;
    documentHandlers.click({
      target: { closest(selector) { return selector === 'a[href]' ? link : null; } },
      preventDefault() { prevented = true; }
    });
    assert.equal(prevented, true);
  }

  assert.deepEqual(notices, Array.from({ length: 3 }, () => ({
    lockedPage: false,
    options: {
      message: 'عزیزم، هنوز این قسمت کامل نشده',
      title: 'آموزش اعداد فعلاً قفل است'
    }
  })));
  assert.match(appSource, /const numberLearningLocked = page === "numbers" \|\| page === "number-lesson";/);
  assert.match(appSource, /if \(page === "sentences" \|\| page === "passages" \|\| numberLearningLocked\)/);
  assert.match(appSource, /if \(numberLearningLocked\) \{[\s\S]*?showLockedPracticeNotice\(true, \{[\s\S]*?message: LOCKED_NUMBER_LEARNING_MESSAGE,[\s\S]*?returnUrl: "index.html"/);
  assert.match(fs.readFileSync(path.join(class1, 'assets/js/number-learning.js'), 'utf8'), /if \(document\.getElementById\("main"\)\?\.hidden\) return;/);
});

test('locked notice uses the requested message with an illustrated, responsive modal', () => {
  assert.ok(appSource.includes(lockedMessage));
  assert.match(appSource, /role="alertdialog" aria-modal="true"/);
  assert.match(appSource, /locked-practice-card__badge/);
  assert.match(appSource, /window\.location\.replace\(lockedPracticeNotice\.dataset\.returnUrl \|\| "index\.html"\)/);
  assert.match(stylesheet, /\.locked-practice-overlay\s*\{[^}]*position:\s*fixed;[^}]*z-index:\s*1200;/s);
  assert.match(stylesheet, /\.locked-practice-card__message\s*\{[^}]*font-family:\s*var\(--font-site-ui\);[^}]*line-height:\s*2\.05;/s);
  assert.match(stylesheet, /\.nav a\.is-locked-practice-link::after/);
  assert.match(stylesheet, /\.tile\.is-locked-practice-link::after/);
  assert.match(stylesheet, /@media \(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.locked-practice-overlay/);
});
