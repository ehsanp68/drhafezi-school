const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const class1 = path.join(root, 'static/class1');
const lessonDataSource = fs.readFileSync(path.join(class1, 'assets/js/lessons.js'), 'utf8');
const gameSource = fs.readFileSync(path.join(class1, 'assets/js/lesson-text-hunt-game.js'), 'utf8');
const lessonAppSource = fs.readFileSync(path.join(class1, 'assets/js/lesson-app.js'), 'utf8');
const lessonHtml = fs.readFileSync(path.join(class1, 'lesson.html'), 'utf8');
const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
const lessons = new Function(`${lessonDataSource}\nreturn LESSONS;`)();

function makeNode(dataset = {}) {
  const classes = new Set();
  return {
    dataset: { ...dataset },
    attributes: {},
    handlers: {},
    style: {},
    hidden: false,
    innerHTML: '',
    textContent: '',
    focused: false,
    classList: {
      toggle(name, force) {
        if (force) classes.add(name);
        else classes.delete(name);
      },
      contains(name) { return classes.has(name); }
    },
    addEventListener(name, handler) { this.handlers[name] = handler; },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    getAttribute(name) { return this.attributes[name] ?? null; },
    focus() { this.focused = true; },
    scrollIntoView() {}
  };
}

function makeTextHuntHarness() {
  const section = makeNode();
  section.hidden = true;
  const launchers = makeNode();
  const launchButtons = [];
  Object.defineProperty(launchers, 'innerHTML', {
    get() { return this._html || ''; },
    set(html) {
      this._html = html;
      launchButtons.length = 0;
      for (const [, sign] of html.matchAll(/data-hunt-launch-sign="([^"]+)"/g)) {
        launchButtons.push(makeNode({ huntLaunchSign: sign }));
      }
    }
  });
  launchers.querySelectorAll = selector => selector === '[data-hunt-launch-sign]' ? launchButtons : [];

  const game = makeNode();
  game.hidden = true;
  const prompt = makeNode();
  const targetLabel = makeNode();
  const targetCaption = makeNode();
  const boardTarget = makeNode();
  const progressText = makeNode();
  const progressBar = makeNode();
  const progressFill = makeNode();
  const snail = makeNode();
  const text = makeNode();
  const status = makeNode();
  const restartButton = makeNode({ huntAction: 'restart' });
  restartButton.hidden = true;
  const closeButton = makeNode({ huntAction: 'close' });

  Object.defineProperty(text, 'innerHTML', {
    get() { return this._html || ''; },
    set(html) {
      this._html = html;
      this.occurrences = [];
      for (const [, tag] of html.matchAll(/<span class="lesson-text-hunt__occurrence"([^>]*)>([\s\S]*?)<\/span>/g)) {
        const node = makeNode();
        node.setAttribute('data-hunt-occurrence', '');
        node.setAttribute('data-hunt-index', tag.match(/data-hunt-index="([^"]+)"/)?.[1] || '');
        node.setAttribute('aria-pressed', tag.match(/aria-pressed="([^"]+)"/)?.[1] || 'false');
        node.textContent = tag.replace(/<[^>]+>/g, '');
        this.occurrences.push(node);
      }
    }
  });
  text.querySelector = selector => selector === '[data-hunt-occurrence]' ? text.occurrences[0] || null : null;

  const nodes = new Map([
    ['[data-hunt-prompt]', prompt],
    ['[data-hunt-target-label]', targetLabel],
    ['[data-hunt-target-caption]', targetCaption],
    ['[data-hunt-board-target]', boardTarget],
    ['[data-hunt-progress-text]', progressText],
    ['[data-hunt-progressbar]', progressBar],
    ['[data-hunt-progress-fill]', progressFill],
    ['[data-hunt-snail]', snail],
    ['[data-hunt-text]', text],
    ['[data-hunt-status]', status],
    ['[data-hunt-action="restart"]', restartButton]
  ]);
  game.querySelector = selector => nodes.get(selector) || null;

  const elements = new Map([
    ['#lessonTextHuntBlock', section],
    ['#lessonTextHuntLaunchers', launchers],
    ['#lessonTextHuntGame', game]
  ]);
  const feedbackSounds = [];
  const context = vm.createContext({
    document: { querySelector: selector => elements.get(selector) || null },
    window: { playLessonGameFeedbackSound(result) { feedbackSounds.push(result); } }
  });
  vm.runInContext(lessonDataSource, context, { filename: 'lessons.js' });
  vm.runInContext(gameSource, context, { filename: 'lesson-text-hunt-game.js' });

  const clickLauncher = sign => {
    const button = launchButtons.find(item => item.dataset.huntLaunchSign === sign);
    assert.ok(button, `there should be a separate text-search launcher for ${sign}`);
    launchers.handlers.click({
      target: { closest: selector => selector === '[data-hunt-launch-sign]' ? button : null }
    });
    return button;
  };
  const clickOccurrence = (index) => {
    const occurrence = text.occurrences[index];
    assert.ok(occurrence, `occurrence ${index} should exist`);
    game.handlers.click({
      target: {
        closest: selector => selector === '[data-hunt-occurrence]' ? occurrence : null
      }
    });
    return occurrence;
  };
  const keyOccurrence = (index, key) => {
    const occurrence = text.occurrences[index];
    assert.ok(occurrence, `occurrence ${index} should exist`);
    let prevented = false;
    game.handlers.keydown({
      key,
      target: { closest: selector => selector === '[data-hunt-occurrence]' ? occurrence : null },
      preventDefault() { prevented = true; }
    });
    return { occurrence, prevented };
  };
  const clickAction = action => {
    const button = action === 'restart' ? restartButton : closeButton;
    game.handlers.click({
      target: { closest: selector => selector === '[data-hunt-action]' ? button : null }
    });
  };

  return {
    context, section, launchers, launchButtons, game, prompt, targetLabel, targetCaption,
    boardTarget, progressText, progressBar, progressFill, snail, text, status, feedbackSounds,
    restartButton, clickLauncher, clickOccurrence, keyOccurrence, clickAction,
    clickWrongText() {
      game.handlers.click({
        target: { closest: selector => selector === '[data-hunt-text]' ? text : null }
      });
    }
  };
}

test('lesson page includes the chalkboard text hunt with one launcher per sign and initializes it after loading its script', () => {
  assert.match(lessonHtml, /id="lessonTextHuntBlock"[^>]*hidden/);
  assert.match(lessonHtml, /بازی ۲: شکار نشانه در متن/);
  assert.match(lessonHtml, /id="lessonTextHuntLaunchers"[^>]*role="group"/);
  assert.match(lessonHtml, /id="lessonTextHuntGame" hidden role="region" aria-labelledby="lessonTextHuntGameTitle"/);
  assert.match(lessonHtml, /class="lesson-text-hunt-board__target-forms" data-hunt-board-target role="group" aria-label="شکل‌های نشانه‌ی هدف"/);
  assert.match(lessonHtml, /data-hunt-snail[^>]*aria-hidden="true"[^>]*>\s*<svg viewBox="0 0 84 58" focusable="false">/s);
  assert.doesNotMatch(lessonHtml, /data-hunt-snail[^>]*>\s*🐌/);
  assert.match(lessonHtml, /data-hunt-text dir="rtl"/);
  assert.ok(lessonHtml.indexOf('lesson-text-hunt-game.js?v=lesson-game-custom-applause-sfx-3') < lessonHtml.indexOf('lesson-app.js?v=lesson-game-custom-applause-sfx-3-word-letter-forms-1'));
  assert.match(lessonAppSource, /if \(typeof initLessonTextHuntGame === "function"\) initLessonTextHuntGame\(lesson\);/);
  assert.match(stylesheet, /\.lesson-text-hunt-board__surface\s*\{/);
  assert.match(stylesheet, /\.lesson-text-hunt-board__content\s*\{[^}]*grid-template-columns:\s*116px minmax\(0, 1fr\);/s);
  assert.match(stylesheet, /\.lesson-text-hunt-board__target-card\s*\{/);
  assert.match(stylesheet, /\.lesson-text-hunt-board__target-forms\s*\{[^}]*display:\s*flex;/s);
  assert.match(stylesheet, /\.lesson-text-hunt-board__target-form--single strong\s*\{/);
  assert.match(stylesheet, /@media \(max-width: 560px\)[\s\S]*?\.lesson-text-hunt-board__content \{ grid-template-columns: 84px minmax\(0, 1fr\);/);
  assert.match(stylesheet, /\.lesson-text-hunt-board__snail\s*\{[^}]*width:\s*62px;[^}]*height:\s*46px;/s);
  assert.match(stylesheet, /\.lesson-text-hunt-board__snail svg\s*\{[^}]*overflow:\s*visible;/s);
  assert.match(stylesheet, /\.lesson-text-hunt__line\s*\{[^}]*color:\s*#fff1c9;[^}]*font:\s*900 clamp\(1\.5rem, 4vw, 2rem\)\/1\.9 var\(--font-round\);/s);
  assert.match(stylesheet, /@media \(max-width: 560px\)[\s\S]*?\.lesson-text-hunt-board__snail \{ width: 56px; height: 42px; \}/);
  assert.match(stylesheet, /@media \(max-width: 560px\)[\s\S]*?\.lesson-text-hunt__line \{ font-size: clamp\(1\.28rem, 5\.5vw, 1\.6rem\);/);
  assert.match(stylesheet, /\.lesson-text-hunt__occurrence\s*\{[^}]*text-decoration:\s*none;/s);
  assert.match(stylesheet, /\.lesson-text-hunt__occurrence\.is-found\s*\{/);
  assert.match(stylesheet, /@media \(max-width: 560px\)[\s\S]*?\.lesson-text-hunt-board__content/);
});

test('text hunt uses lesson reading text, includes natural sign forms, and supplies examples for sparse signs', () => {
  const context = vm.createContext({});
  vm.runInContext(lessonDataSource, context, { filename: 'lessons.js' });
  vm.runInContext(gameSource, context, { filename: 'lesson-text-hunt-game.js' });

  const lessonFive = lessons.find(lesson => lesson.n === 5);
  context.lessonInput = lessonFive;
  context.targetSign = 'ن';
  const lines = JSON.parse(vm.runInContext('JSON.stringify(lessonTextHuntLines(lessonInput, targetSign))', context));
  const rendered = JSON.parse(vm.runInContext('JSON.stringify(renderLessonTextHuntLines(lessonTextHuntLines(lessonInput, targetSign), targetSign, lessonInput))', context));
  assert.ok(lines.some(line => line.includes('نان')));
  assert.ok(lines.some(line => line.includes('باران')));
  assert.ok(rendered.occurrenceCount >= 8, 'all noon examples in the lesson sentences should be searchable');
  assert.equal((rendered.html.match(/data-hunt-occurrence/g) || []).length, rendered.occurrenceCount);

  context.lessonInput = lessons.find(lesson => lesson.n === 3);
  context.targetSign = 'س';
  const seenLines = JSON.parse(vm.runInContext('JSON.stringify(lessonTextHuntLines(lessonInput, targetSign))', context));
  assert.ok(seenLines.some(line => line.includes('اَسَد با داس آمَد.')));
  assert.ok(seenLines.some(line => line.includes('اَسَد بادام داد.')));
  assert.ok(!seenLines.some(line => line.includes('ماما')));

  context.huntText = 'سَبَد';
  context.targetSign = 'س';
  const markedSeenRange = JSON.parse(vm.runInContext('JSON.stringify(lessonTextHuntRanges(huntText, targetSign))', context));
  assert.deepEqual(markedSeenRange, [{ start: 0, end: 2 }], 'the searchable occurrence should include its attached fatha');
  const markedSeenHtml = vm.runInContext('renderLessonTextHuntLine(huntText, targetSign, "seen", 0).html', context);
  assert.ok(markedSeenHtml.includes('>سَ</span>بَد'), 'the game should keep a marked sign and its fatha together');

  context.lessonInput = lessons.find(lesson => lesson.n === 8);
  context.targetSign = 'اُ';
  const dammaLines = JSON.parse(vm.runInContext('JSON.stringify(lessonTextHuntLines(lessonInput, targetSign))', context));
  assert.ok(dammaLines.some(line => line.includes('اُردک')));
  assert.ok(dammaLines.some(line => line.includes('آسمان')), 'the board should retain lesson sentences as context');

  context.lessonInput = lessons.find(lesson => lesson.n === 16);
  context.targetSign = 'ّ';
  const shaddaLines = JSON.parse(vm.runInContext('JSON.stringify(lessonTextHuntLines(lessonInput, targetSign))', context));
  context.huntLines = shaddaLines;
  const shaddaRanges = JSON.parse(vm.runInContext('JSON.stringify(lessonTextHuntRanges(huntLines.join(" "), targetSign))', context));
  assert.ok(shaddaRanges.length > 0);
  assert.ok(shaddaRanges.every(range => Array.from(shaddaLines.join(' ').slice(range.start, range.end)).length === 2), 'shadda is clickable together with its base letter');
});

test('lesson 2 displays and hunts the short-a alif sound in its launchers and game', () => {
  const lesson = lessons.find(item => item.n === 2);
  const context = vm.createContext({});
  vm.runInContext(lessonDataSource, context, { filename: 'lessons.js' });
  vm.runInContext(gameSource, context, { filename: 'lesson-text-hunt-game.js' });
  context.lessonInput = lesson;
  context.targetSign = 'اَ';

  assert.equal(vm.runInContext('lessonTextHuntDisplaySign(targetSign, lessonInput)', context), 'اَ');
  assert.equal(vm.runInContext('lessonTextHuntSearchSign(targetSign, lessonInput)', context), 'اَ');
  assert.deepEqual(
    JSON.parse(vm.runInContext('JSON.stringify(lessonTextHuntTargetForms(targetSign, lessonInput))', context)),
    [{ position: 'single', label: '', glyph: 'اَ' }],
    'short-a alif should not have connected/final target forms'
  );
  const lines = JSON.parse(vm.runInContext('JSON.stringify(lessonTextHuntLines(lessonInput, targetSign))', context));
  assert.ok(lines.includes('اَبر و اَسب'), 'the game should use the short-a example from the lesson card');
  assert.ok(lines.some(line => line.includes('اَدَب')), 'the short-a word should remain searchable');
  context.huntLines = lines;
  const rendered = JSON.parse(vm.runInContext('JSON.stringify(renderLessonTextHuntLines(huntLines, targetSign, lessonInput))', context));
  assert.equal(rendered.occurrenceCount, 3, 'only the three short-a alif occurrences should be targets');

  const harness = makeTextHuntHarness();
  harness.context.lessonInput = lesson;
  vm.runInContext('initLessonTextHuntGame(lessonInput)', harness.context);
  assert.match(harness.launchers.innerHTML, /شکار نشانه‌ی <b>اَ<\/b> در متن/);
  assert.match(harness.launchers.innerHTML, /aria-label="شروع بازی پیدا کردن نشانه‌ی اَ در متن"/);
  harness.clickLauncher('اَ');
  assert.equal(harness.targetLabel.textContent, 'اَ');
  assert.match(harness.boardTarget.innerHTML, /اَ/);
  assert.doesNotMatch(harness.boardTarget.innerHTML, /ـاَ|target-form--final/);
  const flattenedHuntText = harness.text.innerHTML.replace(/<[^>]+>/g, '');
  assert.ok(flattenedHuntText.includes('اَبر و اَسب'));
  assert.ok(flattenedHuntText.includes('اَدَب'));
  const displayedTargets = [...harness.text.innerHTML.matchAll(/<span class="lesson-text-hunt__occurrence"[^>]*>([^<]*)<\/span>/g)]
    .map(([, target]) => target);
  assert.deepEqual(displayedTargets, ['اَ', 'اَ', 'اَ']);
  assert.match(harness.prompt.textContent, /اَ/);
  assert.match(harness.status.textContent, /اَ/);
});

test('target cards show final and non-final forms for every multi-form lesson sign', () => {
  const context = vm.createContext({});
  vm.runInContext(lessonDataSource, context, { filename: 'lessons.js' });
  vm.runInContext(gameSource, context, { filename: 'lesson-text-hunt-game.js' });

  const dualJoiningSigns = new Set(['ب', 'م', 'س', 'ت', 'ن', 'ی', 'ه', 'ش', 'ک', 'پ', 'گ', 'ف', 'خ', 'ق', 'ل', 'ج', 'چ', 'ص', 'ع', 'ث', 'ح', 'ض', 'ط', 'غ', 'ظ']);
  const rightJoiningSigns = new Set(['ا', 'آ', 'د', 'ذ', 'ر', 'ز', 'ژ', 'و', 'اُ']);
  const multiFormSigns = new Set([...dualJoiningSigns, ...rightJoiningSigns]);
  const lessonSigns = [...new Set(lessons.flatMap(lesson => lesson.letters.map(letter => letter.g)))];
  for (const sign of lessonSigns) {
    const lesson = lessons.find(item => item.letters.some(letter => letter.g === sign));
    context.lessonInput = lesson;
    context.targetSign = sign;
    const forms = JSON.parse(vm.runInContext('JSON.stringify(lessonTextHuntTargetForms(targetSign, lessonInput))', context));
    const display = JSON.parse(vm.runInContext('JSON.stringify(lessonTextHuntDisplaySign(targetSign, lessonInput))', context));

    if (multiFormSigns.has(sign)) {
      const nonfinalGlyph = dualJoiningSigns.has(sign) ? `${sign}ـ` : display;
      assert.deepEqual(forms, [
        { position: 'nonfinal', label: 'غیرآخر', glyph: nonfinalGlyph },
        { position: 'final', label: 'آخر', glyph: `ـ${display}` }
      ], `${sign} should show both joining forms`);
    } else {
      assert.deepEqual(forms, [{ position: 'single', label: '', glyph: display }], `${sign} should keep its single visible form`);
    }
  }

  context.lessonInput = lessons.find(item => item.n === 5);
  context.targetSign = 'ن';
  const noonHtml = vm.runInContext('renderLessonTextHuntTargetForms(targetSign, lessonInput)', context);
  assert.ok(noonHtml.includes('target-form--nonfinal') && noonHtml.includes('نـ') && noonHtml.includes('غیرآخر'));
  assert.ok(noonHtml.includes('target-form--final') && noonHtml.includes('ـن') && noonHtml.includes('آخر'));
});

test('each lesson gets a separate text-hunt launcher for every newly learned sign', () => {
  for (const lesson of lessons) {
    const harness = makeTextHuntHarness();
    harness.context.lessonInput = lesson;
    vm.runInContext('initLessonTextHuntGame(lessonInput)', harness.context);

    assert.equal(harness.section.hidden, false, `lesson ${lesson.n} should show the text-hunt game`);
    assert.deepEqual(
      harness.launchButtons.map(button => button.dataset.huntLaunchSign),
      lesson.letters.map(letter => letter.g),
      `lesson ${lesson.n} needs an independent text-hunt launcher per sign`
    );
    for (const { g } of lesson.letters) {
      assert.ok(harness.launchers.innerHTML.includes(`data-hunt-launch-sign="${g}"`));
      assert.ok(harness.launchers.innerHTML.includes('<b>'));
      assert.ok(harness.launchers.innerHTML.includes('<span class="lesson-text-hunt-launch__hint" aria-hidden="true">شروع کن</span>'));
    }
  }
  assert.doesNotMatch(gameSource, /lesson-text-hunt-launch__hint[\s\S]*?بزن بریم!/);
  assert.doesNotMatch(stylesheet, /\.lesson-balloon-launch__hint,\s*\.lesson-text-hunt-launch__hint\s*\{\s*display:\s*none;/);
});

test('clicking text occurrences updates progress, finishes, restarts, and returns focus when closed', () => {
  const harness = makeTextHuntHarness();
  harness.context.lessonInput = lessons.find(lesson => lesson.n === 5);
  vm.runInContext('initLessonTextHuntGame(lessonInput)', harness.context);

  const noonLauncher = harness.clickLauncher('ن');
  const occurrenceCount = harness.text.occurrences.length;
  assert.equal(harness.game.hidden, false);
  assert.equal(noonLauncher.getAttribute('aria-expanded'), 'true');
  assert.equal(harness.targetLabel.textContent, 'ن');
  assert.ok(harness.boardTarget.innerHTML.includes('نـ'));
  assert.ok(harness.boardTarget.innerHTML.includes('ـن'));
  assert.ok(harness.boardTarget.innerHTML.includes('غیرآخر'));
  assert.ok(harness.boardTarget.innerHTML.includes('آخر'));
  assert.ok(occurrenceCount >= 8);
  assert.equal(harness.text.occurrences[0].focused, true);
  assert.equal(harness.progressBar.getAttribute('aria-valuenow'), '0');
  assert.equal(harness.progressBar.getAttribute('aria-valuemax'), String(occurrenceCount));
  const occurrenceNumber = String(occurrenceCount).replace(/\d/g, digit => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
  assert.ok(harness.progressText.textContent.includes(`۰ از ${occurrenceNumber} نشانه`));

  const first = harness.clickOccurrence(0);
  assert.equal(first.getAttribute('aria-pressed'), 'true');
  assert.equal(first.classList.contains('is-found'), true);
  assert.equal(harness.progressBar.getAttribute('aria-valuenow'), '1');
  assert.equal(harness.progressFill.style.width, `${Math.round(100 / occurrenceCount)}%`);
  assert.deepEqual(harness.feedbackSounds, ['correct'], 'a correctly found sign should play the positive sound');
  harness.clickOccurrence(0);
  assert.equal(harness.progressBar.getAttribute('aria-valuenow'), '1', 'a found occurrence cannot be counted twice');
  assert.deepEqual(harness.feedbackSounds, ['correct'], 'a duplicate selection should not play another sound');

  for (let index = 1; index < occurrenceCount; index += 1) harness.clickOccurrence(index);
  assert.equal(harness.progressBar.getAttribute('aria-valuenow'), String(occurrenceCount));
  assert.equal(harness.progressFill.style.width, '100%');
  assert.match(harness.prompt.textContent, /همه‌ی نمونه‌ها/);
  assert.match(harness.status.textContent, /همه‌ی نمونه‌ها/);
  const expectedCompletionSounds = Array.from(
    { length: occurrenceCount },
    (_, index) => index === occurrenceCount - 1 ? 'celebration' : 'correct'
  );
  assert.deepEqual(harness.feedbackSounds, expectedCompletionSounds);
  assert.equal(harness.restartButton.hidden, false);

  harness.clickAction('restart');
  assert.equal(harness.progressBar.getAttribute('aria-valuenow'), '0');
  assert.equal(harness.restartButton.hidden, true);
  assert.ok(harness.text.occurrences.every(occurrence => occurrence.getAttribute('aria-pressed') === 'false'));

  harness.clickAction('close');
  assert.equal(harness.game.hidden, true);
  assert.equal(noonLauncher.getAttribute('aria-expanded'), 'false');
  assert.equal(noonLauncher.focused, true);
});

test('wrong text clicks play the retry sound and correct pointer or keyboard selections play the positive sound', () => {
  const harness = makeTextHuntHarness();
  harness.context.lessonInput = lessons.find(lesson => lesson.n === 5);
  vm.runInContext('initLessonTextHuntGame(lessonInput)', harness.context);
  harness.clickLauncher('ن');

  harness.clickWrongText();
  assert.deepEqual(harness.feedbackSounds, ['incorrect']);
  assert.match(harness.status.textContent, /این بخش نشانه‌ی هدف نیست/);

  harness.clickOccurrence(0);
  assert.deepEqual(harness.feedbackSounds, ['incorrect', 'correct']);
  harness.keyOccurrence(1, 'Enter');
  assert.deepEqual(harness.feedbackSounds, ['incorrect', 'correct', 'correct']);
});

test('right and wrong text-hunt picks sound correctly in every lesson', () => {
  for (const lesson of lessons) {
    const harness = makeTextHuntHarness();
    const targetSign = lesson.letters[0].g;
    harness.context.lessonInput = lesson;
    vm.runInContext('initLessonTextHuntGame(lessonInput)', harness.context);
    harness.clickLauncher(targetSign);

    assert.ok(harness.text.occurrences.length > 0, `lesson ${lesson.n} should have a searchable target`);
    harness.clickWrongText();
    harness.clickOccurrence(0);
    const expectedHitSound = harness.text.occurrences.length === 1 ? 'celebration' : 'correct';
    assert.deepEqual(harness.feedbackSounds, ['incorrect', expectedHitSound], `lesson ${lesson.n} should distinguish a miss from a correct hit`);
  }
});

test('text occurrences support keyboard activation and the special shadda sign', () => {
  const harness = makeTextHuntHarness();
  harness.context.lessonInput = lessons.find(lesson => lesson.n === 16);
  vm.runInContext('initLessonTextHuntGame(lessonInput)', harness.context);

  const shaddaLauncher = harness.clickLauncher('ّ');
  assert.equal(harness.targetLabel.textContent, 'چّ');
  assert.equal(harness.launchButtons[0].getAttribute('aria-expanded'), 'true');
  assert.ok(harness.text.occurrences.length > 0);
  const { occurrence, prevented } = harness.keyOccurrence(0, 'Enter');
  assert.equal(prevented, true);
  assert.equal(occurrence.getAttribute('aria-pressed'), 'true');
  assert.equal(harness.progressBar.getAttribute('aria-valuenow'), '1');
  assert.equal(shaddaLauncher.getAttribute('aria-expanded'), 'true');
});
