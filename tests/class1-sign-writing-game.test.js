const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const class1 = path.join(root, 'static/class1');
const lessonDataSource = fs.readFileSync(path.join(class1, 'assets/js/lessons.js'), 'utf8');
const balloonGameSource = fs.readFileSync(path.join(class1, 'assets/js/lesson-balloon-game.js'), 'utf8');
const writingGameSource = fs.readFileSync(path.join(class1, 'assets/js/lesson-sign-writing-game.js'), 'utf8');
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
    disabled: false,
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

function makeWritingHarness(lesson) {
  const section = makeNode();
  section.hidden = true;
  const launchers = makeNode();
  const launcherButtons = [];
  Object.defineProperty(launchers, 'innerHTML', {
    get() { return this._html || ''; },
    set(html) {
      this._html = html;
      launcherButtons.length = 0;
      for (const [, sign] of html.matchAll(/data-writing-launch-sign="([^"]+)"/g)) {
        launcherButtons.push(makeNode({ writingLaunchSign: sign }));
      }
    }
  });
  launchers.querySelectorAll = selector => selector === '[data-writing-launch-sign]' ? launcherButtons : [];

  const game = makeNode();
  game.hidden = true;
  const formsWrap = makeNode();
  const formButtons = [];
  Object.defineProperty(formsWrap, 'innerHTML', {
    get() { return this._html || ''; },
    set(html) {
      this._html = html;
      formButtons.length = 0;
      for (const [, index] of html.matchAll(/data-writing-form-index="(\d+)"/g)) {
        const snippet = html.match(new RegExp(`<button[^>]*data-writing-form-index="${index}"[^>]*>`))?.[0] || '';
        const button = makeNode({ writingFormIndex: index });
        button.disabled = /\sdisabled(?:\s|>)/.test(snippet);
        formButtons.push(button);
      }
    }
  });
  formsWrap.querySelectorAll = selector => selector === '[data-writing-form-index]' ? formButtons : [];

  const board = makeNode();
  const guide = makeNode();
  const prompt = makeNode();
  const targetLabel = makeNode();
  const formLabel = makeNode();
  const progressText = makeNode();
  const progressBar = makeNode();
  const progressFill = makeNode();
  const status = makeNode();
  const clearButton = makeNode({ writingAction: 'clear' });
  clearButton.disabled = true;
  const nextButton = makeNode({ writingAction: 'next' });
  const nextLabel = makeNode();
  nextButton.disabled = true;
  const closeButton = makeNode({ writingAction: 'close' });

  const drawCalls = [];
  const drawingContext = {
    lineWidth: 0,
    setTransform(...args) { drawCalls.push(['setTransform', ...args]); },
    scale(...args) { drawCalls.push(['scale', ...args]); },
    clearRect(...args) { drawCalls.push(['clearRect', ...args]); },
    beginPath() { drawCalls.push(['beginPath']); },
    moveTo(...args) { drawCalls.push(['moveTo', ...args]); },
    lineTo(...args) { drawCalls.push(['lineTo', ...args]); },
    arc(...args) { drawCalls.push(['arc', ...args]); },
    stroke() { drawCalls.push(['stroke']); },
    fill() { drawCalls.push(['fill']); }
  };
  const canvas = makeNode();
  canvas.width = 0;
  canvas.height = 0;
  canvas.pointerCaptures = [];
  canvas.getContext = () => drawingContext;
  canvas.getBoundingClientRect = () => ({ left: 10, top: 20, width: 320, height: 300 });
  canvas.setPointerCapture = pointerId => canvas.pointerCaptures.push(pointerId);

  const nodes = new Map([
    ['[data-writing-forms]', formsWrap],
    ['[data-writing-board]', board],
    ['[data-writing-canvas]', canvas],
    ['[data-writing-guide]', guide],
    ['[data-writing-prompt]', prompt],
    ['[data-writing-target]', targetLabel],
    ['[data-writing-form-label]', formLabel],
    ['[data-writing-progress-text]', progressText],
    ['[data-writing-progressbar]', progressBar],
    ['[data-writing-progress-fill]', progressFill],
    ['[data-writing-status]', status],
    ['[data-writing-action="clear"]', clearButton],
    ['[data-writing-action="next"]', nextButton],
    ['[data-writing-next-label]', nextLabel],
    ['[data-writing-action="close"]', closeButton]
  ]);
  game.querySelector = selector => nodes.get(selector) || null;

  const elements = new Map([
    ['#lessonSignWritingBlock', section],
    ['#lessonSignWritingLaunchers', launchers],
    ['#lessonSignWritingGame', game]
  ]);
  const resizeListeners = [];
  const feedbackSounds = [];
  const context = vm.createContext({
    document: { querySelector: selector => elements.get(selector) || null },
    window: {
      devicePixelRatio: 2,
      playLessonGameFeedbackSound(result) { feedbackSounds.push(result); },
      addEventListener(name, handler) { resizeListeners.push({ name, handler }); }
    }
  });
  vm.runInContext(lessonDataSource, context, { filename: 'lessons.js' });
  vm.runInContext(balloonGameSource, context, { filename: 'lesson-balloon-game.js' });
  vm.runInContext(writingGameSource, context, { filename: 'lesson-sign-writing-game.js' });
  context.lessonInput = lesson;
  vm.runInContext('initLessonSignWritingGame(lessonInput)', context);

  const clickLauncher = sign => {
    const button = launcherButtons.find(item => item.dataset.writingLaunchSign === sign);
    assert.ok(button, `there should be a writing launcher for ${sign}`);
    launchers.handlers.click({ target: { closest: selector => selector === '[data-writing-launch-sign]' ? button : null } });
    return button;
  };
  const clickForm = index => {
    const button = formButtons.find(item => Number(item.dataset.writingFormIndex) === index);
    assert.ok(button, `form ${index} should be visible`);
    formsWrap.handlers.click({ target: { closest: selector => selector === '[data-writing-form-index]' ? button : null } });
    return button;
  };
  const clickAction = action => {
    const button = nodes.get(`[data-writing-action="${action}"]`);
    assert.ok(button, `${action} action should exist`);
    game.handlers.click({ target: { closest: selector => selector === '[data-writing-action]' ? button : null } });
    return button;
  };
  const drawLongStroke = () => {
    let prevented = 0;
    canvas.handlers.pointerdown({ pointerId: 17, clientX: 30, clientY: 40, preventDefault() { prevented += 1; } });
    canvas.handlers.pointermove({ pointerId: 17, clientX: 175, clientY: 155, preventDefault() { prevented += 1; } });
    canvas.handlers.pointerup({ pointerId: 17, clientX: 250, clientY: 230, preventDefault() { prevented += 1; } });
    return prevented;
  };
  const drawShortStroke = () => {
    canvas.handlers.pointerdown({ pointerId: 18, clientX: 30, clientY: 40, preventDefault() {} });
    canvas.handlers.pointerup({ pointerId: 18, clientX: 36, clientY: 44, preventDefault() {} });
  };

  return {
    context, section, launchers, launcherButtons, game, formsWrap, formButtons, board, canvas,
    guide, prompt, targetLabel, formLabel, progressText, progressBar, progressFill, status,
    clearButton, nextButton, nextLabel, closeButton, drawingContext, drawCalls, feedbackSounds,
    resizeListeners, clickLauncher, clickForm, clickAction, drawLongStroke, drawShortStroke
  };
}

test('lesson pages include a pointer-based handwriting board with accessible launchers and controls', () => {
  assert.match(lessonHtml, /id="lessonSignWritingBlock"[^>]*hidden/);
  assert.match(lessonHtml, /بازی ۳: نشانه‌نویسی/);
  assert.match(lessonHtml, /id="lessonSignWritingLaunchers"[^>]*role="group"/);
  assert.match(lessonHtml, /id="lessonSignWritingGame" hidden role="region"/);
  assert.match(lessonHtml, /data-writing-canvas role="img" tabindex="0"/);
  assert.match(lessonHtml, /data-writing-action="clear"/);
  assert.doesNotMatch(lessonHtml, /data-writing-action="speak"/);
  assert.doesNotMatch(lessonHtml, /<small>بشنو<\/small>/);
  assert.match(lessonHtml, /class="lesson-sign-writing-tool__eraser" viewBox="0 0 48 48"/);
  assert.match(lessonHtml, /data-writing-next-label>شکل بعدی<\/small>/);
  assert.match(lessonHtml, /data-writing-action="next"/);
  assert.ok(lessonHtml.indexOf('lesson-game-sounds.js?v=lesson-game-custom-applause-sfx-3') < lessonHtml.indexOf('lesson-balloon-game.js?v=lesson-game-custom-applause-sfx-3'));
  assert.ok(lessonHtml.indexOf('lesson-balloon-game.js?v=lesson-game-custom-applause-sfx-3') < lessonHtml.indexOf('lesson-sign-writing-game.js?v=lesson-game-custom-applause-sfx-3'));
  assert.ok(lessonHtml.indexOf('lesson-sign-writing-game.js?v=lesson-game-custom-applause-sfx-3') < lessonHtml.indexOf('lesson-app.js?v=lesson-game-custom-applause-sfx-3-word-letter-forms-1'));
  assert.match(lessonAppSource, /if \(typeof initLessonSignWritingGame === "function"\) initLessonSignWritingGame\(lesson\);/);
  assert.match(stylesheet, /\.lesson-sign-writing-board__canvas\s*\{[^}]*touch-action:\s*none;/s);
  assert.match(stylesheet, /\.lesson-sign-writing-board__guide\s*\{/);
  assert.match(stylesheet, /\.lesson-sign-writing-game__workspace\s*\{[^}]*100px;/);
  assert.match(stylesheet, /\.lesson-sign-writing-tool\s*\{[^}]*min-height:\s*82px;/);
  assert.match(stylesheet, /\.lesson-sign-writing-tool__eraser\s*\{[^}]*width:\s*42px;[^}]*height:\s*42px;/);
  assert.match(stylesheet, /@media \(max-width: 720px\)[\s\S]*?\.lesson-sign-writing-game__workspace/);
  assert.match(stylesheet, /\.lesson-sign-writing-tool \{ width: 116px; min-height: 76px; \}/);
});

test('every lesson gets one writing launcher per new sign, with all forms available after launch', () => {
  for (const lesson of lessons.filter(item => item.letters?.length)) {
    const harness = makeWritingHarness(lesson);
    const targetSigns = [...new Set(lesson.letters.map(letter => String(letter.g).trim()).filter(Boolean))];
    assert.deepEqual(harness.launcherButtons.map(button => button.dataset.writingLaunchSign), targetSigns, `lesson ${lesson.n} should expose every sign once`);
    assert.ok(harness.launchers.innerHTML.includes('<span class="lesson-sign-writing-launch__hint" aria-hidden="true">شروع کن</span>'));

    for (const sign of targetSigns) {
      const expectedForms = JSON.parse(vm.runInContext('JSON.stringify(lessonSignWritingForms(signInput, lessonInput))', Object.assign(harness.context, { signInput: sign, lessonInput: lesson })));
      harness.clickLauncher(sign);
      assert.equal(harness.game.hidden, false, `lesson ${lesson.n} sign ${sign} should open the writing board`);
      assert.equal(harness.formButtons.length, expectedForms.length, `lesson ${lesson.n} sign ${sign} should offer each positional shape`);
      assert.equal(harness.guide.textContent, expectedForms[0].glyph, `lesson ${lesson.n} sign ${sign} should show its first tracing guide`);
    }
  }
});

test('every lesson distinguishes a short retry stroke from a registered form and celebrates single-form wins', () => {
  for (const lesson of lessons.filter(item => item.letters?.length)) {
    const harness = makeWritingHarness(lesson);
    const targetSign = lesson.letters[0].g;
    const formCount = vm.runInContext('lessonSignWritingForms(targetSignInput, lessonInput).length', Object.assign(harness.context, { targetSignInput: targetSign }));
    harness.clickLauncher(targetSign);
    harness.drawShortStroke();
    harness.drawLongStroke();
    const successSound = formCount === 1 ? 'celebration' : 'correct';
    assert.deepEqual(harness.feedbackSounds, ['incorrect', successSound], `lesson ${lesson.n} should sound the retry and correct completion outcome`);
  }
});

test('lesson 2 sign-writing buttons, form choices, and tracing guide show short-a on alif', () => {
  const lesson = lessons.find(item => item.n === 2);
  const harness = makeWritingHarness(lesson);
  assert.match(harness.launchers.innerHTML, /نوشتن <b>اَ<\/b>/);
  assert.match(harness.launchers.innerHTML, /aria-label="شروع بازی نوشتن نشانه‌ی اَ"/);

  const forms = JSON.parse(vm.runInContext('JSON.stringify(lessonSignWritingForms("اَ", lessonInput))', harness.context));
  assert.deepEqual(forms, [{ glyph: 'اَ', label: '', index: 0 }]);

  harness.clickLauncher('اَ');
  assert.equal(harness.targetLabel.textContent, 'اَ');
  assert.equal(harness.guide.textContent, 'اَ');
  assert.match(harness.formsWrap.innerHTML, /<strong dir="rtl">اَ<\/strong>/);
  assert.doesNotMatch(harness.formsWrap.innerHTML, /ـاَ|شکل آخر/);
});

test('writing launchers and guide include each lesson sign with all of its positional glyph forms', () => {
  const lesson = lessons.find(item => item.n === 5);
  const harness = makeWritingHarness(lesson);
  assert.equal(harness.section.hidden, false);
  assert.deepEqual(harness.launcherButtons.map(button => button.dataset.writingLaunchSign), lesson.letters.map(letter => letter.g));
  assert.equal(harness.canvas.width, 640, 'the canvas should scale with the screen pixel ratio');
  assert.equal(harness.canvas.height, 600);
  assert.deepEqual(harness.drawCalls.find(call => call[0] === 'setTransform'), ['setTransform', 2, 0, 0, 2, 0, 0]);

  const noonForms = JSON.parse(vm.runInContext('JSON.stringify(lessonSignWritingForms("ن", lessonInput))', harness.context));
  assert.deepEqual(noonForms.map(form => form.label), ['تنها', 'آخر', 'اول', 'میانی']);
  const launcher = harness.clickLauncher('ن');
  assert.equal(harness.game.hidden, false);
  assert.equal(launcher.getAttribute('aria-expanded'), 'true');
  assert.equal(harness.targetLabel.textContent, 'ن');
  assert.equal(harness.guide.textContent, noonForms[0].glyph);
  assert.equal(harness.formButtons.length, 4);
  assert.match(harness.formsWrap.innerHTML, /تنها/);
  assert.match(harness.formsWrap.innerHTML, /میانی/);
  assert.equal(harness.progressBar.getAttribute('aria-valuemax'), '4');
  assert.equal(harness.canvas.getAttribute('aria-label').includes('انگشت یا ماوس'), true);
});

test('unregistered short writing strokes play the retry sound and a completed trace plays the positive sound', () => {
  const harness = makeWritingHarness(lessons.find(item => item.n === 5));
  harness.clickLauncher('ن');

  harness.drawShortStroke();
  assert.equal(harness.nextButton.disabled, true);
  assert.match(harness.status.textContent, /مسیر بلندتر/);
  assert.deepEqual(harness.feedbackSounds, ['incorrect']);

  harness.drawLongStroke();
  assert.equal(harness.nextButton.disabled, false);
  assert.deepEqual(harness.feedbackSounds, ['incorrect', 'correct']);
});

test('touch or mouse drawing captures the pointer, records a form, advances, clears, and closes accessibly', () => {
  const lesson = lessons.find(item => item.n === 5);
  const harness = makeWritingHarness(lesson);
  const launcher = harness.clickLauncher('ن');

  assert.equal(harness.drawLongStroke(), 3, 'pointer events should prevent page scrolling while drawing');
  assert.deepEqual(harness.canvas.pointerCaptures, [17]);
  assert.ok(harness.drawCalls.some(call => call[0] === 'lineTo'), 'the canvas should render the drawn path');
  assert.equal(harness.nextButton.disabled, false);
  assert.equal(harness.progressBar.getAttribute('aria-valuenow'), '1');
  assert.match(harness.status.textContent, /نوشتی/);
  assert.deepEqual(harness.feedbackSounds, ['correct'], 'registering a written form should play the positive sound');

  harness.clickAction('next');
  assert.equal(harness.formLabel.textContent, 'آخر');
  assert.notEqual(harness.guide.textContent, '');
  assert.equal(harness.progressBar.getAttribute('aria-valuenow'), '1');
  assert.equal(harness.nextButton.disabled, true, 'the next shape stays unavailable until the student writes it');

  harness.clickForm(2);
  assert.equal(harness.formLabel.textContent, 'اول');
  harness.drawLongStroke();
  assert.equal(harness.progressBar.getAttribute('aria-valuenow'), '2');
  assert.deepEqual(harness.feedbackSounds, ['correct', 'correct']);
  harness.clickAction('clear');
  assert.equal(harness.progressBar.getAttribute('aria-valuenow'), '1', 'clearing an already completed shape removes its progress');
  assert.equal(harness.nextButton.disabled, true);

  harness.clickAction('close');
  assert.equal(harness.game.hidden, true);
  assert.equal(launcher.getAttribute('aria-expanded'), 'false');
  assert.equal(launcher.focused, true);
});

test('pointer-up keeps its final segment and cancelled gestures leave no partial stroke behind', () => {
  const harness = makeWritingHarness(lessons.find(item => item.n === 5));
  harness.clickLauncher('ن');

  harness.canvas.handlers.pointerdown({ pointerId: 8, clientX: 30, clientY: 40, button: 0, preventDefault() {} });
  harness.canvas.handlers.pointerup({ pointerId: 8, clientX: 130, clientY: 140, preventDefault() {} });
  assert.equal(harness.nextButton.disabled, false, 'the pointer-up position should complete a quick stroke even without pointer-move events');
  assert.ok(harness.drawCalls.some(call => call[0] === 'lineTo'));

  harness.clickAction('clear');
  harness.canvas.handlers.pointerdown({ pointerId: 9, clientX: 35, clientY: 45, button: 0, preventDefault() {} });
  harness.canvas.handlers.pointermove({ pointerId: 9, clientX: 170, clientY: 160, preventDefault() {} });
  harness.canvas.handlers.pointercancel({ pointerId: 9, clientX: 170, clientY: 160, preventDefault() {} });
  assert.equal(harness.nextButton.disabled, true, 'a cancelled touch or mouse gesture must not count as a completed shape');
  assert.equal(harness.clearButton.disabled, true, 'cancelled strokes are removed from the board');
  assert.equal(harness.progressBar.getAttribute('aria-valuenow'), '0');
  assert.match(harness.status.textContent, /متوقف شد/);
});

test('all positional shapes can be completed and restarted, including single-form marks', () => {
  const lesson = lessons.find(item => item.n === 5);
  const harness = makeWritingHarness(lesson);
  harness.clickLauncher('ن');

  for (let index = 0; index < 4; index += 1) {
    harness.drawLongStroke();
    assert.equal(harness.nextButton.disabled, false);
    if (index < 3) {
      harness.clickAction('next');
      assert.equal(harness.formLabel.textContent, ['آخر', 'اول', 'میانی'][index]);
    }
  }
  assert.equal(harness.progressBar.getAttribute('aria-valuenow'), '4');
  assert.deepEqual(harness.feedbackSounds, ['correct', 'correct', 'correct', 'celebration'], 'the last completed form should play the celebration');
  harness.clickAction('next');
  assert.match(harness.status.textContent, /همه‌ی شکل‌ها/);
  assert.match(harness.nextLabel.textContent, /دوباره/);
  assert.equal(harness.nextButton.getAttribute('aria-label'), 'شروع دوباره‌ی تمرین نوشتن');
  harness.clickAction('next');
  assert.equal(harness.progressBar.getAttribute('aria-valuenow'), '0');
  assert.equal(harness.formLabel.textContent, 'تنها');

  const simpleHarness = makeWritingHarness(lessons.find(item => item.n === 2));
  simpleHarness.clickLauncher('د');
  assert.equal(simpleHarness.formButtons.length, 2, 'the non-joining dal still has isolated and final practice forms');
});
