const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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
      (menu.match(/<a href="#locked-sentences" data-locked-practice="sentences"[^>]*>جمله‌ها<\/a>/g) || []).length,
      1,
      `${page} should have one locked sentence menu entry`
    );
    assert.equal(
      (menu.match(/<a href="#locked-passages" data-locked-practice="passages"[^>]*>تمرین روان‌خوانی<\/a>/g) || []).length,
      1,
      `${page} should have one locked reading-practice menu entry`
    );
    assert.doesNotMatch(menu, /href="letters\.html"/, `${page} should not list signs in the top menu`);
    assert.doesNotMatch(menu, /href="progress\.html"|کارنامه/, `${page} should not list the report card in the top menu`);
    assert.doesNotMatch(menu, /href="about\.html"|درباره/, `${page} should not list the about page in the top menu`);
    assert.equal((menu.match(/<li>/g) || []).length, 5, `${page} should have five primary navigation links`);
  }
});

test('every class-one page shows the updated site brand in its header', () => {
  const pages = fs.readdirSync(class1).filter(name => name.endsWith('.html'));
  for (const page of pages) {
    const html = readPage(page);
    const header = html.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0];
    assert.ok(header, `${page} should have a site header`);
    assert.match(header, /<span class="brand-text">آموزش نشانه ها - کلاس اول <small>دبستان دکتر حافظی<\/small><\/span>/);
    assert.doesNotMatch(header, /<span class="brand-text">روان‌خوانی کلاس اول/);
  }
});

test('the first signs section and lesson 2 show the requested labels', () => {
  const lessonsPage = readPage('lessons.html');
  const sectionPage = readPage('section.html');
  const lessonsSource = fs.readFileSync(path.join(class1, 'assets/js/lessons.js'), 'utf8');
  const { LESSONS, LESSON_PARTS } = new Function(`${lessonsSource}\nreturn { LESSONS, LESSON_PARTS };`)();
  const lessonTwo = LESSONS.find(lesson => lesson.n === 2);

  assert.equal(LESSON_PARTS[0].title, 'نشانه‌ها - بخش اول');
  assert.match(lessonsPage, /aria-label="نشانه‌ها - بخش اول"/);
  assert.match(lessonsPage, /<span>نشانه‌ها -<\/span>\s*<strong>بخش اول<\/strong>/);
  assert.match(sectionPage, /id="sectionTitle">نشانه‌ها - بخش اول<\/h1>/);
  assert.deepEqual(lessonTwo.letters.map(letter => letter.g), ['د', 'اَ']);
  assert.equal(lessonTwo.title, 'د و اَ');
});

test('learning paths and parent tips use balanced responsive tile grids', () => {
  const html = readPage('index.html');
  const pathsSection = html.match(/<section aria-labelledby="partsTitle"[\s\S]*?<\/section>/)?.[0];
  const iconTypes = [...(pathsSection || '').matchAll(/class="tile-icon path-icon path-icon--(book|signs|words|sentences)" aria-hidden="true">([\s\S]*?)<\/span>/g)];
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');

  assert.ok(pathsSection, 'the learning paths section should exist');
  assert.match(pathsSection, /<div class="tiles tiles--paths">/);
  assert.match(html, /<div class="tiles tiles--tips" id="tipsGrid"><\/div>/);
  assert.deepEqual(iconTypes.map(([, type]) => type), ['book', 'signs', 'words', 'sentences']);
  assert.equal((pathsSection.match(/<svg\b/g) || []).length, 4);
  assert.doesNotMatch(pathsSection, /📚|🔤|🃏|💬/);
  assert.match(stylesheet, /\.tile-icon\.path-icon\s*\{[^}]*width:\s*70px;[^}]*height:\s*70px;/s);
  assert.match(stylesheet, /\.path-icon__paper\s*\{[^}]*stroke:\s*var\(--path-color\);/s);
  assert.match(stylesheet, /\.tiles--paths,\s*\.tiles--tips\s*\{\s*grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\);\s*\}/);
  assert.match(stylesheet, /@media\s*\(max-width:\s*1100px\)[\s\S]*?\.tiles--paths,\s*\.tiles--tips\s*\{\s*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);\s*\}/);
  assert.match(stylesheet, /@media\s*\(max-width:\s*560px\)[\s\S]*?\.tiles--paths,\s*\.tiles--tips\s*\{\s*grid-template-columns:\s*1fr;\s*\}/);
});

test('the Mj_Faraz textbook font is bundled and loaded on every class-one page', () => {
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
  const font = fs.readFileSync(path.join(class1, 'assets/fonts/Mj_Faraz.ttf'));
  const pages = fs.readdirSync(class1).filter(name => name.endsWith('.html'));

  assert.equal(font.readUInt32BE(0), 0x00010000, 'the bundled font should be a valid TrueType file');
  assert.ok(stylesheet.includes('font-family: "Mj_Faraz";'));
  assert.ok(stylesheet.includes('src: url("../fonts/Mj_Faraz.ttf") format("truetype");'));
  assert.ok(stylesheet.includes('--font: "Mj_Faraz"'));
  assert.ok(stylesheet.includes('--font-round: "Mj_Faraz"'));

  for (const page of pages) {
    assert.ok(readPage(page).includes('mj-faraz-1-readability-2-lalezar-ui-1-persian-joining-1-homepage-lalezar-1-messages-lalezar-3-section-pages-1-lesson-zoom-tip-1-lesson-fonts-'), `${page} should request a current class-one stylesheet`);
  }
});

test('lesson word chips and sentence prompts use larger text for readability', () => {
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
  const ruleFor = selector => {
    const start = stylesheet.indexOf(`${selector} {`);
    const end = stylesheet.indexOf('\n}', start);
    assert.ok(start >= 0 && end > start, `${selector} should have a style rule`);
    return stylesheet.slice(start, end);
  };
  const wordChipRule = ruleFor('.word-chip');
  const sentenceTextRule = ruleFor('.lesson-sentence .txt');

  assert.ok(wordChipRule.includes('font-size: 1.75rem;'));
  assert.ok(stylesheet.includes('.word-chip { font-size: 1.7rem; }'), 'mobile word chips should also be enlarged');
  assert.ok(sentenceTextRule.includes('font-size: 1.6rem;'));
  assert.ok(sentenceTextRule.includes('font-weight: 800;'));
});

test('lesson pages show an accessible floating zoom reminder with the requested text', () => {
  const lessonPage = readPage('lesson.html');
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
  const reminder = lessonPage.match(/<aside class="lesson-zoom-tip" role="note" aria-label="راهنمای بزرگ‌نمایی">([\s\S]*?)<\/aside>/)?.[1];

  assert.ok(reminder, 'the shared lesson page should include the floating note on every lesson');
  assert.match(reminder, /اگر کلمات و جملات کوچک هستند لطفا زوم کنید/);
  assert.match(reminder, /class="lesson-zoom-tip__icon" aria-hidden="true"/);
  assert.match(reminder, /class="lesson-zoom-tip__text">اگر کلمات و جملات کوچک هستند لطفا زوم کنید<\/span>/);
  assert.match(stylesheet, /@font-face\s*\{[^}]*font-family:\s*"IRANSans_Bold";[^}]*src:\s*url\("\.\.\/fonts\/IRANSans_Bold\.ttf"\)[^}]*font-weight:\s*700;/s);
  assert.match(stylesheet, /\.lesson-zoom-tip\s*\{[^}]*position:\s*fixed;[^}]*width:\s*max-content;[^}]*max-width:\s*calc\(100vw\s*-\s*24px\);[^}]*font-family:\s*var\(--font-site-ui\);[^}]*pointer-events:\s*none;/s);
  assert.match(stylesheet, /\.lesson-zoom-tip__text\s*\{[^}]*font-family:\s*"IRANSans_Bold",\s*Tahoma,\s*sans-serif;[^}]*font-weight:\s*700;[^}]*white-space:\s*nowrap;/s);
  assert.match(stylesheet, /@media\s*\(max-width:\s*560px\)\s*\{[^}]*\.lesson-zoom-tip\s*\{[^}]*width:\s*max-content;[^}]*max-width:\s*calc\(100vw\s*-\s*20px\);[^}]*font-size:\s*clamp\(0\.58rem,\s*3\.2vw,\s*0\.77rem\);/s);
  assert.match(stylesheet, /@media\s*\(max-width:\s*320px\)\s*\{[^}]*\.lesson-zoom-tip\s*\{[^}]*gap:\s*6px;[^}]*padding:\s*6px;/s);
  const zoomFontPath = path.join(class1, 'assets/fonts/IRANSans_Bold.ttf');
  assert.ok(fs.existsSync(zoomFontPath), 'the supplied IRANSans Bold font should be bundled locally');
  assert.ok(fs.statSync(zoomFontPath).size > 50000, 'the local font file should contain the supplied font data');
  assert.match(stylesheet, /@media print\s*\{[^}]*\.lesson-zoom-tip\s*\{\s*display:\s*none\s*!important;/s);
});

test('class-one navigation, sign lists and game-launch controls use the self-hosted Lalezar font', () => {
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
  assert.ok(stylesheet.includes("@import url('/fonts/lalezar.css');"));
  assert.ok(stylesheet.includes('--font-site-ui: "Lalezar", Tahoma, sans-serif;'));

  const ruleFor = selector => {
    const start = stylesheet.indexOf(`${selector} {`);
    const end = stylesheet.indexOf('\n}', start);
    assert.ok(start >= 0 && end > start, `${selector} should have a style rule`);
    return stylesheet.slice(start, end);
  };
  for (const selector of ['.brand', '.nav a', '.letter-btn', '.syllabus-sign-chip']) {
    assert.match(ruleFor(selector), /font-family:\s*var\(--font-site-ui\);/);
  }
  for (const selector of [
    '.word-builder-launch',
    '.lesson-word-builder-launch-wrap .word-builder-launch',
    '.lesson-balloon-launch',
    '.lesson-text-hunt-launch',
    '.lesson-sign-writing-launch'
  ]) {
    assert.match(ruleFor(selector), /font:\s*800\s+0\.\d+rem\s+var\(--font-site-ui\);/);
  }
  assert.match(stylesheet, /\.word-builder-controls button,\s*\.lesson-balloon-game__controls button,\s*\.lesson-text-hunt-game__controls button,\s*\.lesson-sign-writing-tool \{\s*font-family: var\(--font-site-ui\);/);
});

test('lesson and game interfaces use Lalezar while textbook signs and reading content use Mj_Faraz', () => {
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
  const lessonPage = readPage('lesson.html');
  const lessonFontDefaults = stylesheet.match(/body\[data-page="lesson"\]\s*\{([^}]*)\}/)?.[1];
  const typographyStart = stylesheet.indexOf('/* Lesson typography:');
  const typography = stylesheet.slice(typographyStart);

  assert.match(lessonPage, /<body data-page="lesson">/);
  assert.ok(lessonFontDefaults, 'the shared lesson page should have a font override');
  assert.match(lessonFontDefaults, /--font:\s*var\(--font-site-ui\);/);
  assert.match(lessonFontDefaults, /--font-round:\s*var\(--font-site-ui\);/);

  const ruleFor = selector => {
    const start = stylesheet.indexOf(`${selector} {`);
    const end = stylesheet.indexOf('}', start);
    assert.ok(start >= 0 && end > start, `${selector} should have a style rule`);
    return stylesheet.slice(start, end);
  };
  for (const selector of ['.toast', '.locked-practice-card__title', '.locked-practice-card__message', '.lesson-word-audio-hint', '#lessonMeta']) {
    assert.match(ruleFor(selector), /font-family:\s*var\(--font-site-ui\);/);
  }
  assert.match(ruleFor('.lesson-text p'), /font-family:\s*var\(--font-round\);/);

  const spokenRuleStart = typography.indexOf('body[data-page="lesson"] #lessonTitle,');
  const spokenRuleEnd = typography.indexOf('\n}', spokenRuleStart);
  const spokenRule = typography.slice(spokenRuleStart, spokenRuleEnd);
  assert.ok(spokenRuleStart >= 0 && spokenRuleEnd > spokenRuleStart, 'lesson title, signs, spoken words and sentences should have a scoped textbook-font rule');
  for (const selector of [
    '#lessonTitle',
    '#lessonLetters .letter-tile b',
    '#lessonWords .word-chip[data-say]',
    '#lessonSentences .lesson-sentence .txt',
    '.lesson-balloon-launch__text b',
    '.lesson-text-hunt-launch__text b',
    '.lesson-sign-writing-launch__text b'
  ]) {
    assert.ok(spokenRule.includes(selector), `${selector} should use Mj_Faraz`);
  }
  assert.match(spokenRule, /font-family:\s*var\(--font-textbook\);/);

  const gameRuleStart = typography.indexOf('/* Preserve the textbook font for the actual signs, sounds, and reading passages inside games. */');
  const gameRuleEnd = typography.indexOf('\n}', gameRuleStart);
  const gameRule = typography.slice(gameRuleStart, gameRuleEnd);
  assert.ok(gameRuleStart >= 0 && gameRuleEnd > gameRuleStart, 'game signs and lesson text should keep a scoped textbook-font rule');
  for (const gameSelector of [
    '.word-builder-built-word',
    '.word-builder-slot',
    '.word-builder-sound',
    '.lesson-balloon-game__target-label strong',
    '.lesson-balloon__sign',
    '.lesson-text-hunt-game__target-label strong',
    '.lesson-text-hunt-board__target-form strong',
    '.lesson-text-hunt-board__text',
    '.lesson-sign-writing-game__target-label strong',
    '.lesson-sign-writing-form strong',
    '.lesson-sign-writing-board__guide'
  ]) {
    assert.ok(gameRule.includes(gameSelector), `${gameSelector} should keep Mj_Faraz`);
  }
  assert.match(gameRule, /font-family:\s*var\(--font-textbook\)\s*!important;/);

  const gameUiRuleStart = typography.indexOf('/* The labels circled in the lesson screenshots are interface copy, so they use Lalezar. */');
  const gameUiRuleEnd = typography.indexOf('\n}', gameUiRuleStart);
  const gameUiRule = typography.slice(gameUiRuleStart, gameUiRuleEnd);
  assert.ok(gameUiRuleStart >= 0 && gameUiRuleEnd > gameUiRuleStart, 'game headings, prompts, scores and controls should have a scoped Lalezar rule');
  for (const gameUiSelector of [
    '.word-builder-kicker',
    '.word-builder-head h3',
    '.word-builder-progress-row > span',
    '.word-builder-prompt',
    '.word-builder-feedback',
    '.word-builder-controls button',
    '.word-builder-finish h3',
    '.word-builder-finish__note',
    '.lesson-balloon-game__kicker',
    '.lesson-balloon-game__head h3',
    '.lesson-balloon-game__prompt',
    '.lesson-balloon-game__target-label',
    '.lesson-balloon-game__status',
    '.lesson-balloon-game__controls button',
    '.lesson-text-hunt-game__kicker',
    '.lesson-text-hunt-game__head h3',
    '.lesson-text-hunt-game__prompt',
    '.lesson-text-hunt-game__target-label',
    '.lesson-text-hunt-game__progress-text',
    '.lesson-text-hunt-game__status',
    '.lesson-text-hunt-game__controls button',
    '.lesson-text-hunt-board__target-card > span:first-child',
    '.lesson-text-hunt-board__target-form small',
    '.lesson-sign-writing-game__kicker',
    '.lesson-sign-writing-game__head h3',
    '.lesson-sign-writing-game__prompt',
    '.lesson-sign-writing-game__target-label',
    '.lesson-sign-writing-game__progress-text',
    '.lesson-sign-writing-game__status',
    '.lesson-sign-writing-game__tools button',
    '.lesson-sign-writing-form',
    '.lesson-sign-writing-form > span',
    '.lesson-sign-writing-tool small',
    '.lesson-sign-writing-board__hint'
  ]) {
    assert.ok(gameUiRule.includes(gameUiSelector), `${gameUiSelector} should use Lalezar`);
  }
  assert.match(gameUiRule, /font-family:\s*var\(--font-site-ui\)\s*!important;/);

  const messageRuleStart = stylesheet.indexOf('/* All class-one system notices, dialog copy, and live status messages use Lalezar. */');
  const messageRuleEnd = stylesheet.indexOf('}', messageRuleStart);
  assert.ok(messageRuleStart >= 0 && messageRuleEnd > messageRuleStart, 'general interface messages should have a shared Lalezar rule');
  const messageRule = stylesheet.slice(messageRuleStart, messageRuleEnd);
  for (const selector of [
    '.lesson-block-note',
    '.word-builder-launch__hint',
    '.lesson-balloon-launch__hint',
    '.locked-practice-card__button',
    '[role="status"]',
    '[role="status"] *',
    '[aria-live="polite"] *',
    '[role="alertdialog"]',
    '[role="alertdialog"] *'
  ]) {
    assert.ok(messageRule.includes(selector), `${selector} should use Lalezar for all class-one notices`);
  }
  assert.doesNotMatch(messageRule, /\.word-builder-prompt|\.lesson-balloon-game__prompt|\.lesson-text-hunt-game__prompt|\.lesson-sign-writing-game__prompt/);
  assert.match(messageRule, /font-family:\s*var\(--font-site-ui\)\s*!important;/);

  const rootStart = stylesheet.indexOf(':root {');
  const rootEnd = stylesheet.indexOf('}', rootStart);
  assert.ok(rootStart >= 0 && rootEnd > rootStart, 'the textbook font variables should remain defined');
  assert.match(stylesheet.slice(rootStart, rootEnd), /--font:\s*"Mj_Faraz"/);
  assert.match(stylesheet.slice(rootStart, rootEnd), /--font-textbook:\s*"Mj_Faraz"/);
});

test('the report-card page and all links to it are removed', () => {
  const app = fs.readFileSync(path.join(class1, 'assets/js/app.js'), 'utf8');
  const data = fs.readFileSync(path.join(class1, 'assets/js/data.js'), 'utf8');
  const redirects = fs.readFileSync(path.join(root, 'static/_redirects'), 'utf8');

  assert.equal(fs.existsSync(path.join(class1, 'progress.html')), false, 'the report-card page should be deleted');
  assert.match(redirects, /^\/class1\/progress\s+\/class1\/\s+301$/m);
  assert.match(redirects, /^\/class1\/progress\/\s+\/class1\/\s+301$/m);
  assert.match(redirects, /^\/class1\/progress\.html\s+\/class1\/\s+301$/m);

  const pages = fs.readdirSync(class1).filter(name => name.endsWith('.html'));
  assert.ok(pages.includes('index.html'));
  for (const page of pages) {
    const html = readPage(page);
    assert.doesNotMatch(html, /href="[^"]*progress(?:\.html)?(?:[?#][^"]*)?"/i, `${page} should not link to the deleted page`);
    assert.doesNotMatch(html, /کارنامه/, `${page} should not advertise the deleted report-card feature`);
  }
  assert.doesNotMatch(app, /initProgress|page === "progress"|progress\.html|کارنامه/);
  assert.doesNotMatch(data, /کارنامه/);
  const homeFooter = readPage('index.html').match(/<footer class="site-footer">[\s\S]*?<\/footer>/)?.[0];
  assert.ok(homeFooter, 'the homepage footer should remain');
  assert.doesNotMatch(homeFooter, /progress|کارنامه/);
});

test('legacy report history is reduced to the latest local practice result', () => {
  const latest = { id: 'latest', title: 'گربه‌ی من', wpm: 42 };
  const older = { id: 'older', title: 'روز بارانی', wpm: 35 };
  const storage = {
    value: JSON.stringify({ records: [latest, older], sentencesDone: { '1:0': true } }),
    getItem() { return this.value; },
    setItem(_key, value) { this.value = String(value); }
  };
  const context = vm.createContext({
    document: { readyState: 'loading', addEventListener() {} },
    window: {},
    localStorage: storage
  });

  vm.runInContext(fs.readFileSync(path.join(class1, 'assets/js/app.js'), 'utf8'), context, { filename: 'app.js' });
  const state = JSON.parse(vm.runInContext('JSON.stringify(appState)', context));
  const saved = JSON.parse(storage.value);

  assert.equal(state.lastPassageResult.id, 'latest');
  assert.deepEqual(state.sentencesDone, { '1:0': true });
  assert.equal(Object.hasOwn(state, 'records'), false, 'the application should no longer keep report history');
  assert.equal(Object.hasOwn(saved, 'records'), false, 'legacy report history should be removed from local storage');
  assert.equal(saved.lastPassageResult.id, 'latest', 'the homepage should retain only the most recent result');
});

test('class-one homepage uses Lalezar for body text and headings', () => {
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
  const homeFontRule = stylesheet.match(/body\[data-page="home"\]\s*\{([^}]*)\}/)?.[1];

  assert.ok(homeFontRule, 'the homepage should have a scoped font override');
  assert.match(homeFontRule, /--font:\s*var\(--font-site-ui\);/);
  assert.match(homeFontRule, /--font-round:\s*var\(--font-site-ui\);/);
  assert.match(readPage('index.html'), /<body data-page="home">/);
});

test('the about page uses the locally hosted IRANSans family for every text element', () => {
  const page = readPage('about.html');
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
  const iransansStylesheet = path.join(root, 'static/fonts/iransans.css');
  assert.ok(fs.existsSync(iransansStylesheet), 'the shared IRANSans face stylesheet should be present');
  const iransansCss = fs.readFileSync(iransansStylesheet, 'utf8');
  const ruleStart = stylesheet.indexOf('/* صفحه‌ی «درباره» به‌طور کامل از IRANSans محلی استفاده می‌کند');
  const ruleEnd = stylesheet.indexOf('\n}', ruleStart);

  assert.match(page, /<body data-page="about">/);
  assert.match(page, /<link rel="stylesheet" href="\/fonts\/iransans\.css">/);
  assert.match(page, /about-iransans-1/);
  assert.match(iransansCss, /font-family:\s*'IRANSans'/);
  const fontFiles = [...iransansCss.matchAll(/url\('([^']+\.ttf)'\)/g)].map(match => match[1]);
  assert.ok(fontFiles.includes('IRANSans.ttf'), 'the regular IRANSans face should be declared');
  assert.ok(fontFiles.includes('IRANSans_Bold.ttf'), 'the bold IRANSans face should be declared');
  for (const file of fontFiles) {
    assert.ok(fs.existsSync(path.join(root, 'static/fonts', file)), `${file} should be locally available`);
  }
  assert.ok(ruleStart >= 0 && ruleEnd > ruleStart, 'the about page should have a dedicated font rule');
  const rule = stylesheet.slice(ruleStart, ruleEnd);
  for (const selector of [
    'body[data-page="about"]',
    'body[data-page="about"] *',
    'body[data-page="about"]::before',
    'body[data-page="about"]::after',
    'body[data-page="about"] *::before',
    'body[data-page="about"] *::after'
  ]) {
    assert.ok(rule.includes(selector), `${selector} should use IRANSans`);
  }
  assert.match(rule, /font-family:\s*"IRANSans", Tahoma, sans-serif !important;/);
});

test('the first-section chooser and section lesson lists use Lalezar, including the future second section', () => {
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
  const sectionPageFontRule = stylesheet.match(/body\[data-page="lessons"\],\s*body\[data-page="section"\]\s*\{([^}]*)\}/)?.[1];
  assert.ok(sectionPageFontRule, 'both section-selection pages should have a shared font override');
  assert.match(sectionPageFontRule, /--font:\s*var\(--font-site-ui\);/);
  assert.match(sectionPageFontRule, /--font-round:\s*var\(--font-site-ui\);/);
  assert.match(readPage('lessons.html'), /<body data-page="lessons">/);
  assert.match(readPage('section.html'), /<body data-page="section">/);
  assert.match(readPage('lessons.html'), /aria-label="نشانه‌ها - بخش اول"/);
  assert.match(readPage('lessons.html'), /aria-label="نشانه‌ها بخش دوم، به زودی در دسترس است"/);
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
    const stylesheetBaseVersion = page === 'index.html'
      ? 'class1-storybook-home-1-mj-faraz-1-readability-2-lalezar-ui-1-persian-joining-1-homepage-lalezar-1-messages-lalezar-3-section-pages-1-lesson-zoom-tip-1-lesson-fonts-1-live-stats-art-redesign-1'
      : page === 'lesson.html'
        ? 'class1-lesson-word-hint-spacing-1-mj-faraz-1-readability-2-lalezar-ui-1-persian-joining-1-homepage-lalezar-1-messages-lalezar-3-section-pages-1-lesson-zoom-tip-1-lesson-fonts-2-game-ui-lalezar'
        : page === 'words.html'
          ? 'class1-game-launch-labels-1-mj-faraz-1-readability-2-lalezar-ui-1-persian-joining-1-homepage-lalezar-1-messages-lalezar-3-section-pages-1-lesson-zoom-tip-1-lesson-fonts-1-words-reminder-button-lalezar-1'
          : 'class1-game-launch-labels-1-mj-faraz-1-readability-2-lalezar-ui-1-persian-joining-1-homepage-lalezar-1-messages-lalezar-3-section-pages-1-lesson-zoom-tip-1-lesson-fonts-1';
    const wordsPageFontVersion = page === 'words.html' ? '-words-page-lalezar-1-flash-word-mj-faraz-larger-1-flash-word-live-region-override-1' : '';
    const pathGridVersion = page === 'index.html' ? '-learning-path-and-tips-grid-1' : '';
    const wordDripVersion = page === 'lesson.html' ? '-word-drip-game-1' : '';
    const iranSansZoomTipVersion = page === 'lesson.html' ? '-iransans-zoom-tip-text-only-1' : '';
    const dripTileMobileSizeVersion = page === 'lesson.html' ? '-drip-tile-mobile-size-1' : '';
    const wordDripCloseVersion = page === 'lesson.html' ? '-word-drip-close-x-1' : '';
    const zoomTipOneLineVersion = page === 'lesson.html' ? '-zoom-tip-one-line-1' : '';
    const pictureWordGameVersion = page === 'lesson.html' ? '-picture-word-game-1' : '';
    const aboutFontVersion = page === 'about.html' ? '-about-iransans-1' : '';
    const stylesheetVersion = `${stylesheetBaseVersion}-all-messages-lalezar-1${wordsPageFontVersion}${pathGridVersion}${wordDripVersion}${iranSansZoomTipVersion}${dripTileMobileSizeVersion}${wordDripCloseVersion}${zoomTipOneLineVersion}${pictureWordGameVersion}${aboutFontVersion}`;
    assert.ok(readPage(page).includes(`href="assets/css/style.css?v=${stylesheetVersion}"`), `${page} should load its current styles`);
  }
});

test('each page keeps its matching menu option marked current in pale green', () => {
  const appSource = fs.readFileSync(path.join(class1, 'assets/js/app.js'), 'utf8');
  const initHeaderSource = appSource.match(/function initHeader\(\) \{[\s\S]*?\n\}/)?.[0];
  assert.ok(initHeaderSource, 'the header should determine the current navigation link');
  const runInitHeader = new Function('$', '$$', 'document', `${initHeaderSource}\ninitHeader();`);
  const expectedCurrentByPage = {
    'index.html': 'index.html',
    'lessons.html': 'lessons.html',
    'lesson.html': 'lessons.html',
    'section.html': 'lessons.html',
    'words.html': 'words.html',
    'sentences.html': '#locked-sentences',
    'passages.html': '#locked-passages',
    'about.html': null,
    'numbers.html': null,
    'number-lesson.html': null,
    'letters.html': null
  };

  for (const [page, expectedHref] of Object.entries(expectedCurrentByPage)) {
    const html = readPage(page);
    const menu = menuFrom(html);
    const pageType = html.match(/<body[^>]*data-page="([^"]+)"/)?.[1];
    const markupLinks = [...menu.matchAll(/<a href="([^"]+)"([^>]*)>/g)];
    const staticCurrent = markupLinks
      .filter(([, , attrs]) => /\baria-current="page"/.test(attrs))
      .map(([, href]) => href);
    const links = markupLinks.map(([, href, attrs]) => ({
      href,
      attrs: /\baria-current="page"/.test(attrs) ? { 'aria-current': 'page' } : {},
      getAttribute(name) { return name === 'href' ? this.href : this.attrs[name] || null; },
      setAttribute(name, value) { this.attrs[name] = value; },
      removeAttribute(name) { delete this.attrs[name]; }
    }));

    assert.ok(pageType, `${page} should declare its page type`);
    runInitHeader(() => null, () => links, { body: { dataset: { page: pageType } } });
    const currentLinks = links
      .filter(link => link.attrs['aria-current'] === 'page')
      .map(link => link.getAttribute('href'));
    const expected = expectedHref ? [expectedHref] : [];

    assert.deepEqual(staticCurrent, expected, `${page} should render its current menu destination in the markup`);
    assert.deepEqual(currentLinks, expected, `${page} should keep only its matching menu destination current`);
    const appVersion = page === 'words.html' ? 'class1-words-intro-2-lalezar-confirm' : 'class1-course-lock-3-number-learning-lock';
    assert.ok(html.includes(`src="assets/js/app.js?v=${appVersion}"`), `${page} should load the current-page navigation behavior`);
  }

  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
  assert.match(stylesheet, /\.nav a\[aria-current="page"\],\s*\.nav a:active\s*\{[^}]*background:\s*linear-gradient\(135deg,\s*#eaf7ec,\s*#dff1e3\);[^}]*color:\s*#166534;/s);
});

test('homepage displays the total number of lesson words and loads lesson data before app initialization', () => {
  const html = readPage('index.html');
  const lessonsScript = 'assets/js/lessons.js?v=lesson-07-content-6-added-reading-sentences';
  const appScript = 'assets/js/app.js';
  const lessonSource = fs.readFileSync(path.join(class1, 'assets/js/lessons.js'), 'utf8');
  const { LESSONS } = new Function(`${lessonSource}\nreturn { LESSONS };`)();
  const totalWords = LESSONS.reduce((sum, lesson) => sum + lesson.words.length, 0);

  assert.equal(totalWords, 434);
  assert.ok(html.includes('<b id="countWords">۴۳۴</b> کلمه'));
  assert.ok(html.includes(lessonsScript), 'the homepage should load lesson word data');
  assert.ok(html.indexOf(lessonsScript) < html.indexOf(appScript), 'lesson data should load before app.js counts words');
});

test('the homepage welcomes students and directs them to the signs list', () => {
  const html = readPage('index.html');
  const menu = menuFrom(html);
  const hero = html.match(/<section class="hero hero--adventure[^"]*"[\s\S]*?<\/section>/)?.[0];
  const nonMenuHtml = html.replace(menu, '');
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
  const learningStylesheet = fs.readFileSync(path.join(class1, 'assets/css/number-learning.css'), 'utf8');

  assert.ok(menu);
  assert.ok(hero);
  assert.match(menu, /<a href="#locked-passages" data-locked-practice="passages"[^>]*>تمرین روان‌خوانی<\/a>/);
  assert.match(nonMenuHtml, /<a class="tile tile--coral" href="#locked-sentences" data-locked-practice="sentences"[^>]*>/);
  assert.doesNotMatch(nonMenuHtml, /href="#locked-passages"/);
  assert.match(hero, /مطابق کتاب فارسی اول دبستان/);
  assert.match(hero, /<img\s+class="hero-banner__image"\s+src="assets\/media\/class1-learning-adventure\.webp"\s+alt="[^"]+"\s+width="1751"\s+height="898"\s+fetchpriority="high"\s+decoding="async">/);
  assert.match(hero, /<h1 id="heroTitle" class="hero-title">دنیای شیرین نشانه‌ها منتظرته!<\/h1>/);
  assert.match(hero, /دانش آموز عزیز، با هم نشانه‌ها را کشف می‌کنیم، کلمه می‌سازیم و جمله می‌خوانیم\. هر روز چند دقیقه کافی است؛ از همین‌جا قدم‌به‌قدم پیش برو\./);
  assert.match(stylesheet, /\.hero--storybook\s*\{[^}]*display:\s*block/s);
  assert.match(stylesheet, /\.hero-banner__image\s*\{[^}]*width:\s*100%[^}]*height:\s*auto/s);
  assert.match(stylesheet, /\.hero--storybook \.hero-actions\s*\{\s*display:\s*grid/);
  assert.equal((hero.match(/<a\b/g) || []).length, 2);
  assert.match(hero, /<a class="hero-signs-cta hero-learning-circle" href="lessons\.html" aria-label="آموزش نشانه‌ها">/);
  assert.match(hero, /آموزش نشانه‌ها/);
  assert.match(hero, /<a class="hero-numbers-cta hero-learning-circle" href="#locked-numbers" data-locked-practice="numbers" aria-label="آموزش اعداد از یک تا ده" aria-haspopup="dialog" aria-disabled="true">/);
  assert.match(hero, /آموزش اعداد/);
  assert.match(learningStylesheet, /\.hero-actions \.hero-learning-circle[^}]*border-radius:\s*50%/s);
  assert.match(learningStylesheet, /\.hero-actions \.hero-numbers-cta\.hero-learning-circle/);
  assert.match(stylesheet, /\.hero-signs-cta\s*\{[^}]*background:\s*linear-gradient\(135deg,\s*#087e72/);
  assert.doesNotMatch(hero, /hero-stage|مرحله‌ی <b>۱<\/b> از ۲۲|بزن بریم، <span>درس ۱!|شروع درس ۱|اولین کلمه‌مان|از بخش اول شروع می‌کنیم/);
  assert.match(hero, /<b id="countLessons">۲۲<\/b> درس کتاب/);
  assert.match(hero, /<b id="countNegareh">۱۰<\/b> نگاره/);
  assert.match(hero, /<b id="countLetters">۳۳<\/b> نشانه/);
  assert.match(hero, /<div class="hero-stats" role="group" aria-label="آمار مسیر یادگیری">/);
  assert.match(hero, /<b id="countWords">۴۳۴<\/b> کلمه/);
  assert.doesNotMatch(hero, /hero-illustration|hero-art/);
  const heroImage = fs.readFileSync(path.join(class1, 'assets/media/class1-learning-adventure.webp'));
  assert.equal(heroImage.toString('ascii', 0, 4), 'RIFF');
  assert.equal(heroImage.toString('ascii', 8, 12), 'WEBP');
});

test('lesson cards have one entry link and display their signs without making them clickable', () => {
  const lessonApp = fs.readFileSync(path.join(class1, 'assets/js/lesson-app.js'), 'utf8');
  const sectionPage = lessonApp.match(/function initSectionPage\(\) \{[\s\S]*?\n\}/)?.[0];
  const cardMarkup = sectionPage?.match(/<article class="syllabus-lesson-card[\s\S]*?<\/article>/)?.[0];
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');

  assert.ok(sectionPage, 'the section page should generate its lesson cards');
  assert.ok(cardMarkup, 'each lesson card should have a single template');
  assert.equal((cardMarkup.match(/<a\b/g) || []).length, 1, 'the lesson-entry button should be the card’s only link');
  assert.match(cardMarkup, /<h2 class="syllabus-lesson-card__number">درس <b>\$\{faNum\(lesson\.n\)\}<\/b><\/h2>/);
  assert.match(sectionPage, /const locked = isLockedLessonNumber\(lesson\.n\);/);
  assert.match(sectionPage, /const lessonUrl = locked \? `#locked-lesson-\$\{lesson\.n\}`/);
  assert.match(sectionPage, /class="syllabus-lesson-card__open\$\{locked \? " syllabus-lesson-card__open--locked" : ""\}" href="\$\{lessonUrl\}"/);
  assert.match(sectionPage, /class="syllabus-sign-chip">\$\{escapeHtml\(letter\.g\)\}/);
  assert.match(cardMarkup, /class="syllabus-sign-list" role="group" aria-label="نشانه‌های درس/);
  assert.doesNotMatch(sectionPage, /lesson\.title|syllabus-sign-button|&amp;sign=|<a class="syllabus-sign/);
  assert.match(stylesheet, /\.syllabus-lesson-card__number\s*\{[^}]*font-size:\s*1\.08rem;[^}]*font-weight:\s*900;/s);
  assert.match(stylesheet, /\.syllabus-lesson-card__number b\s*\{[^}]*width:\s*34px;[^}]*height:\s*34px;[^}]*font-size:\s*1\.15rem;/s);
  assert.match(stylesheet, /\.syllabus-lesson-card__open\s*\{[^}]*min-height:\s*52px;[^}]*background:\s*linear-gradient\(135deg,\s*#087e72[^}]*font-size:\s*1rem;[^}]*font-weight:\s*900;/s);
  assert.match(stylesheet, /\.syllabus-lesson-card__open span\s*\{[^}]*width:\s*30px;[^}]*height:\s*30px;[^}]*background:\s*#fff;/s);
  assert.match(stylesheet, /\.syllabus-lesson-card__open:focus-visible/);
  assert.match(stylesheet, /\.syllabus-sign-chip\s*\{[^}]*cursor:\s*default;/s);
  assert.doesNotMatch(stylesheet, /\.syllabus-sign-button|\.syllabus-lesson-card__title-wrap/);
  assert.match(stylesheet, /@media\s*\(max-width:\s*520px\)\s*\{[\s\S]*?\.syllabus-lesson-card__number\s*\{[^}]*font-size:\s*1rem;/);
  assert.match(stylesheet, /@media\s*\(max-width:\s*520px\)\s*\{[\s\S]*?\.syllabus-lesson-card__open\s*\{\s*min-height:\s*48px;/);
  assert.match(stylesheet, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.syllabus-lesson-card__open\s*\{\s*transition:\s*none;/);

  const list = { innerHTML: '', hidden: false, addEventListener() {} };
  const title = { textContent: '' };
  const main = { hidden: false, setAttribute() {} };
  const elements = { '#sectionLessons': list, '#sectionEmpty': { hidden: true }, '#sectionTitle': title, '#main': main };
  const runSectionPage = new Function(
    '$', 'LESSONS', 'LESSON_PARTS', 'location', 'document', 'faNum', 'escapeHtml', 'isLockedLessonNumber', 'showLockedPracticeNotice', 'showLockedCoursePage',
    `${sectionPage}\ninitSectionPage();`
  );
  const escapeHtml = text => String(text).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  runSectionPage(
    selector => elements[selector] || null,
    [{ n: 1, part: 'p1', title: 'آب', letters: [{ g: 'آ' }, { g: 'ب' }] }],
    [{ id: 'p1', title: 'نشانه‌های بخش اول' }],
    { search: '?part=p1' },
    { title: '' },
    value => String(value),
    escapeHtml,
    n => Number(n) >= 8 && Number(n) <= 15,
    () => {},
    () => {}
  );
  const renderedCard = list.innerHTML.match(/<article class="syllabus-lesson-card">([\s\S]*?)<\/article>/)?.[1];
  assert.ok(renderedCard, 'the section page should render a lesson card');
  assert.equal((renderedCard.match(/<a\b/g) || []).length, 1);
  assert.match(renderedCard, /<h2 class="syllabus-lesson-card__number">درس <b>1<\/b><\/h2>/);
  assert.doesNotMatch(renderedCard, /آب/, 'the repeated lesson title should not appear beside the lesson number');
  assert.match(renderedCard, /href="lesson\.html\?n=1&amp;part=p1"/);
  assert.match(renderedCard, /<span class="syllabus-sign-chip">آ<\/span>/);
  assert.match(renderedCard, /<span class="syllabus-sign-chip">ب<\/span>/);
});
