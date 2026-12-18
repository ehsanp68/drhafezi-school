const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const class1 = path.join(root, 'static/class1');
const lessonDataSource = fs.readFileSync(path.join(class1, 'assets/js/lessons.js'), 'utf8');
const gameSource = fs.readFileSync(path.join(class1, 'assets/js/lesson-balloon-game.js'), 'utf8');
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

function makeGameHarness() {
  const timers = new Map();
  const section = makeNode();
  section.hidden = true;
  const launchers = makeNode();
  const launchButtons = [];
  Object.defineProperty(launchers, 'innerHTML', {
    get() { return this._html || ''; },
    set(html) {
      this._html = html;
      launchButtons.length = 0;
      for (const [, sign] of html.matchAll(/data-balloon-launch-sign="([^"]+)"/g)) {
        launchButtons.push(makeNode({ balloonLaunchSign: sign }));
      }
    }
  });
  launchers.querySelectorAll = selector => selector === '[data-balloon-launch-sign]' ? launchButtons : [];

  const game = makeNode();
  game.hidden = true;
  const prompt = makeNode();
  const targetLabel = makeNode();
  const targetCaption = makeNode();
  const balloonButton = makeNode();
  const balloonSign = makeNode();
  const feedback = makeNode();
  feedback.hidden = true;
  const status = makeNode();
  const stage = makeNode();
  const restartButton = makeNode({ balloonAction: 'restart' });
  restartButton.hidden = true;
  const closeButton = makeNode({ balloonAction: 'close' });
  const nodes = new Map([
    ['[data-balloon-prompt]', prompt],
    ['[data-balloon-target-label]', targetLabel],
    ['[data-balloon-target-caption]', targetCaption],
    ['[data-balloon-button]', balloonButton],
    ['[data-balloon-sign]', balloonSign],
    ['[data-balloon-feedback]', feedback],
    ['[data-balloon-status]', status],
    ['[data-balloon-stage]', stage],
    ['[data-balloon-action="restart"]', restartButton]
  ]);
  game.querySelector = selector => nodes.get(selector) || null;

  const elements = new Map([
    ['#lessonBalloonBlock', section],
    ['#lessonBalloonLaunchers', launchers],
    ['#lessonBalloonGame', game]
  ]);
  const document = { querySelector: selector => elements.get(selector) || null };
  let nextTimer = 0;
  const feedbackSounds = [];
  const context = vm.createContext({
    document,
    window: { playLessonGameFeedbackSound(result) { feedbackSounds.push(result); } },
    setInterval(callback, delay) {
      const id = ++nextTimer;
      timers.set(id, { callback, delay });
      return id;
    },
    clearInterval(id) { timers.delete(id); }
  });
  vm.runInContext(lessonDataSource, context, { filename: 'lessons.js' });
  vm.runInContext(gameSource, context, { filename: 'lesson-balloon-game.js' });

  const clickLauncher = sign => {
    const button = launchButtons.find(item => item.dataset.balloonLaunchSign === sign);
    assert.ok(button, `there should be a separate launcher for ${sign}`);
    launchers.handlers.click({
      target: { closest: selector => selector === '[data-balloon-launch-sign]' ? button : null }
    });
    return button;
  };
  const clickAction = action => {
    const button = action === 'restart' ? restartButton : closeButton;
    game.handlers.click({
      target: { closest: selector => selector === '[data-balloon-action]' ? button : null }
    });
  };
  const clickBalloon = () => game.handlers.click({
    target: { closest: selector => selector === '[data-balloon-button]' ? balloonButton : null }
  });
  const advance = () => [...timers.values()][0]?.callback();

  return {
    context, section, launchers, launchButtons, game, prompt, targetLabel, targetCaption,
    balloonButton, balloonSign, feedback, status, stage, restartButton, timers, feedbackSounds,
    clickLauncher, clickAction, clickBalloon, advance
  };
}

function getBalloonForms(harness, sign) {
  harness.context.formTarget = sign;
  return JSON.parse(vm.runInContext(
    'JSON.stringify(lessonBalloonSignForms(formTarget, lessonInput))',
    harness.context
  ));
}

function waitForBalloonForm(harness, expectedForm, maxAdvances = 12) {
  let advances = 0;
  while (harness.balloonSign.textContent !== expectedForm && advances < maxAdvances) {
    harness.advance();
    advances += 1;
  }
  assert.equal(harness.balloonSign.textContent, expectedForm, 'the requested sign form should arrive after a short wait');
  return advances;
}

test('the lesson page offers one balloon-game launcher per sign and loads its script before lesson initialization', () => {
  assert.match(lessonHtml, /id="lessonBalloonBlock"[^>]*hidden/);
  assert.match(lessonHtml, /بازی ۱: بادکنک نشانه‌ها/);
  assert.match(lessonHtml, /id="lessonBalloonLaunchers"[^>]*role="group"/);
  assert.doesNotMatch(lessonHtml, /id="startLessonBalloonGame"|id="lessonBalloonTargets"/);
  assert.match(lessonHtml, /id="lessonBalloonGame" hidden role="region" aria-labelledby="lessonBalloonGameTitle"/);
  assert.match(lessonHtml, /data-balloon-button/);
  assert.match(lessonHtml, /data-balloon-feedback hidden aria-hidden="true"/);
  assert.doesNotMatch(lessonHtml, /پاسخ درست تیک سبز و پاسخ اشتباه ضربدر قرمز می‌گیرد/);
  assert.doesNotMatch(lessonHtml, /برای هر نشانه یک دکمه‌ی جداست/);
  assert.doesNotMatch(lessonHtml, /چهار راند بازی می‌کنی/);
  assert.doesNotMatch(lessonHtml, /هر ۱\.۳ ثانیه عوض می‌شود/);
  assert.ok(lessonHtml.indexOf('lesson-game-sounds.js?v=lesson-game-custom-applause-sfx-3') < lessonHtml.indexOf('lesson-balloon-game.js?v=lesson-game-custom-applause-sfx-3'));
  assert.ok(lessonHtml.indexOf('lesson-balloon-game.js?v=lesson-game-custom-applause-sfx-3') < lessonHtml.indexOf('lesson-text-hunt-game.js?v=lesson-game-custom-applause-sfx-3'));
  assert.ok(lessonHtml.indexOf('lesson-text-hunt-game.js?v=lesson-game-custom-applause-sfx-3') < lessonHtml.indexOf('lesson-sign-writing-game.js?v=lesson-game-custom-applause-sfx-3'));
  assert.ok(lessonHtml.indexOf('lesson-sign-writing-game.js?v=lesson-game-custom-applause-sfx-3') < lessonHtml.indexOf('lesson-app.js?v=lesson-game-custom-applause-sfx-3-word-letter-forms-1'));
  assert.match(lessonHtml, /style\.css\?v=class1-lesson-word-hint-spacing-1/);
  assert.match(lessonAppSource, /initWordBuilder\(lesson\);\s*if \(typeof initLessonBalloonGame === "function"\) initLessonBalloonGame\(lesson\);\s*if \(typeof initLessonTextHuntGame === "function"\) initLessonTextHuntGame\(lesson\);/);
  assert.match(stylesheet, /\.lesson-balloon-launchers\s*\{/);
  assert.match(stylesheet, /\.lesson-balloon-game__stage\s*\{/);
  assert.match(stylesheet, /\.lesson-balloon-game__feedback\.is-correct\s*\{[^}]*color:\s*#15803d;[^}]*background:\s*#dcfce7;/s);
  assert.match(stylesheet, /\.lesson-balloon-game__feedback\.is-incorrect\s*\{[^}]*color:\s*#b91c1c;[^}]*background:\s*#fee2e2;/s);
  assert.match(stylesheet, /@keyframes lesson-balloon-float/);
  assert.match(stylesheet, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.lesson-balloon\s*\{ animation: none;/);
});

test('balloons use current and recently taught signs, with the target appearing after at least one decoy', () => {
  const context = vm.createContext({});
  vm.runInContext(lessonDataSource, context, { filename: 'lessons.js' });
  vm.runInContext(gameSource, context, { filename: 'lesson-balloon-game.js' });

  for (const lesson of lessons) {
    context.lessonInput = lesson;
    const pool = JSON.parse(vm.runInContext('JSON.stringify(getLessonBalloonSigns(lessonInput, LESSONS))', context));
    const currentSigns = lesson.letters.map(letter => letter.g);
    assert.ok(currentSigns.every(sign => pool.includes(sign)), `lesson ${lesson.n} targets should be included`);
    assert.ok(pool.length <= currentSigns.length + 4, `lesson ${lesson.n} should keep distractors manageable`);

    for (const target of currentSigns) {
      context.balloonPool = pool;
      context.targetSign = target;
      const cycle = JSON.parse(vm.runInContext('JSON.stringify(buildLessonBalloonCycle(balloonPool, targetSign, () => 0))', context));
      assert.equal(cycle.length, pool.length);
      assert.deepEqual([...cycle].sort(), [...pool].sort());
      if (pool.length > 1) assert.notEqual(cycle[0], target, `lesson ${lesson.n} target ${target} should not appear immediately`);
      assert.equal(cycle.filter(sign => sign === target).length, 1);
    }
  }

  const shaddaLesson = lessons.find(lesson => lesson.n === 16);
  context.lessonInput = shaddaLesson;
  assert.equal(vm.runInContext('lessonBalloonDisplaySign("ّ", lessonInput)', context), 'چّ');
  assert.equal(vm.runInContext('LESSON_BALLOON_CHANGE_MS', context), 1300, 'the sign should change every 1.3 seconds');
  assert.equal(vm.runInContext('LESSON_BALLOON_ROUND_COUNT', context), 4, 'each game should have four rounds');

  const lessonFive = lessons.find(lesson => lesson.n === 5);
  context.lessonInput = lessonFive;
  const noonForms = JSON.parse(vm.runInContext('JSON.stringify(lessonBalloonSignForms("ن", lessonInput))', context));
  assert.deepEqual(noonForms.map(form => form.codePointAt(0)), [0xFEE5, 0xFEE6, 0xFEE7, 0xFEE8]);
  assert.notEqual(noonForms[0], noonForms[1], 'noon should have different isolated and final forms');
  const alifForms = JSON.parse(vm.runInContext('JSON.stringify(lessonBalloonSignForms("اُ", lessonInput))', context));
  assert.deepEqual(alifForms.map(form => Array.from(form)[0].codePointAt(0)), [0xFE8D, 0xFE8E]);

  const positionalEntries = JSON.parse(vm.runInContext('JSON.stringify(Object.entries(LESSON_BALLOON_POSITIONAL_FORMS))', context));
  const twoFormLetters = new Set(['آ', 'ا', 'د', 'ذ', 'ر', 'ز', 'و', 'ژ']);
  for (const [sign, forms] of positionalEntries) {
    assert.equal(forms.length, twoFormLetters.has(sign) ? 2 : 4, `${sign} should expose every joining form`);
    assert.equal(new Set(forms).size, forms.length, `${sign} should not repeat a form`);
  }
  const lessonSigns = [...new Set(lessons.flatMap(lesson => lesson.letters.map(letter => letter.g)))];
  for (const sign of lessonSigns.filter(sign => sign !== 'ّ' && sign !== 'خوا')) {
    context.formTarget = sign;
    const forms = JSON.parse(vm.runInContext('JSON.stringify(lessonBalloonSignForms(formTarget, lessonInput))', context));
    if (sign === 'اَ') {
      assert.deepEqual(forms, ['اَ'], 'short-a alif should keep its one non-joining written form');
    } else {
      assert.ok(forms.length > 1, `the game should expose all positional forms of ${sign}`);
    }
  }
});

test('every lesson gets one separate launcher per newly learned sign', () => {
  for (const lesson of lessons) {
    const harness = makeGameHarness();
    harness.context.lessonInput = lesson;
    vm.runInContext('initLessonBalloonGame(lessonInput)', harness.context);

    assert.equal(harness.section.hidden, false, `lesson ${lesson.n} should show its balloon game`);
    assert.deepEqual(
      harness.launchButtons.map(button => button.dataset.balloonLaunchSign),
      lesson.letters.map(letter => letter.g),
      `lesson ${lesson.n} needs a separate game launcher for each sign`
    );
    for (const { g } of lesson.letters) {
      const display = g === 'ّ' ? 'چّ' : g;
      const description = g === 'ّ' ? 'تشدید روی' : 'نشانه‌ی';
      assert.ok(harness.launchers.innerHTML.includes(`بازی بادکنک ${description} <b>${display}</b>`));
      assert.ok(harness.launchers.innerHTML.includes(`aria-label="بازی بادکنک ${description} ${display}"`));
      assert.ok(harness.launchers.innerHTML.includes('<span class="lesson-balloon-launch__hint" aria-hidden="true">شروع کن</span>'));
      assert.ok(harness.launchers.innerHTML.includes(`data-balloon-launch-sign="${g}"`));
    }
    assert.doesNotMatch(harness.launchers.innerHTML, /class="lesson-balloon-launch__text">شروع/);
  }

  const lessonFive = makeGameHarness();
  lessonFive.context.lessonInput = lessons.find(lesson => lesson.n === 5);
  vm.runInContext('initLessonBalloonGame(lessonInput)', lessonFive.context);
  assert.match(lessonFive.launchers.innerHTML, /بازی بادکنک نشانه‌ی <b>ر<\/b>/);
  assert.match(lessonFive.launchers.innerHTML, /بازی بادکنک نشانه‌ی <b>ن<\/b>/);
});

test('every lesson gives immediate red-cross and green-check feedback for balloon answers', () => {
  for (const lesson of lessons) {
    const harness = makeGameHarness();
    const targetSign = lesson.letters[0].g;
    harness.context.lessonInput = lesson;
    vm.runInContext('initLessonBalloonGame(lessonInput)', harness.context);
    harness.clickLauncher(targetSign);

    assert.equal(harness.feedback.hidden, true, `lesson ${lesson.n} should start without stale feedback`);
    harness.clickBalloon();
    assert.equal(harness.feedback.hidden, false, `lesson ${lesson.n} should show a mark after a wrong click`);
    assert.equal(harness.feedback.textContent, '✕', `lesson ${lesson.n} should show a red cross for a wrong click`);
    assert.equal(harness.feedback.classList.contains('is-incorrect'), true);
    assert.equal(harness.feedback.classList.contains('is-correct'), false);
    assert.deepEqual(harness.feedbackSounds, ['incorrect']);
    harness.clickBalloon();
    assert.equal(harness.feedback.textContent, '✕', `lesson ${lesson.n} should keep reporting repeated wrong clicks`);
    assert.deepEqual(harness.feedbackSounds, ['incorrect', 'incorrect']);

    const targetForm = getBalloonForms(harness, targetSign)[0];
    waitForBalloonForm(harness, targetForm);
    harness.clickBalloon();
    assert.equal(harness.feedback.textContent, '✓', `lesson ${lesson.n} should show a green check for the target`);
    assert.equal(harness.feedback.classList.contains('is-correct'), true);
    assert.equal(harness.feedback.classList.contains('is-incorrect'), false);
    assert.match(harness.status.textContent, /درست بود|هر چهار دور را کامل کردی/);
    assert.deepEqual(harness.feedbackSounds, ['incorrect', 'incorrect', 'correct']);

    harness.clickAction('close');
    assert.equal(harness.feedback.hidden, true, `lesson ${lesson.n} should clear feedback when closed`);
    assert.equal(harness.timers.size, 0);
  }
});

test('clicking a sign-specific launcher starts the matching game and four correct rounds win', () => {
  const harness = makeGameHarness();
  harness.context.lessonInput = lessons.find(lesson => lesson.n === 1);
  vm.runInContext('initLessonBalloonGame(lessonInput)', harness.context);

  const meemLauncher = harness.clickLauncher('ب');
  assert.equal(harness.game.hidden, false);
  assert.equal(meemLauncher.getAttribute('aria-expanded'), 'true');
  assert.equal(harness.targetLabel.textContent, 'ب');
  assert.equal(harness.balloonButton.disabled, false);
  assert.equal(harness.balloonButton.focused, true);
  assert.equal(harness.timers.size, 1);
  assert.equal([...harness.timers.values()][0].delay, 1300);
  assert.notEqual(harness.balloonSign.textContent, 'ب');
  assert.match(harness.prompt.textContent, /دور 1 از 4/);

  harness.clickBalloon();
  assert.match(harness.status.textContent, /منتظر نشانه‌ی «ب» بمان/);
  assert.equal(harness.feedback.textContent, '✕');
  assert.equal(harness.feedback.classList.contains('is-incorrect'), true);
  assert.deepEqual(harness.feedbackSounds, ['incorrect']);
  assert.equal(harness.timers.size, 1, 'a miss should not end the game');

  const meemForms = getBalloonForms(harness, 'ب');
  assert.equal(meemForms.length, 4);
  for (const [index, form] of meemForms.entries()) {
    waitForBalloonForm(harness, form);
    harness.clickBalloon();
    assert.equal(harness.feedback.textContent, '✓');
    assert.equal(harness.feedback.classList.contains('is-correct'), true);

    if (index < 3) {
      assert.match(harness.prompt.textContent, new RegExp(`دور ${index + 2} از 4`));
      assert.equal(harness.restartButton.hidden, true, 'the restart button should wait until all four rounds are complete');
      assert.equal(harness.timers.size, 1, 'the next round should begin automatically');
    }
  }

  assert.deepEqual(harness.feedbackSounds, ['incorrect', 'correct', 'correct', 'correct', 'celebration']);
  assert.equal(harness.feedbackSounds.filter(sound => sound === 'celebration').length, 1, 'the final successful round should play one celebration');
  assert.match(harness.status.textContent, /آفرین! هر چهار دور را کامل کردی/);
  assert.match(harness.prompt.textContent, /هر چهار دور/);
  assert.equal(harness.timers.size, 0, 'finishing the fourth round should stop the changing signs');
  assert.equal(harness.balloonButton.disabled, true);
  assert.equal(harness.restartButton.hidden, false);
  assert.equal(harness.stage.classList.contains('is-won'), true);

  harness.clickAction('restart');
  assert.match(harness.prompt.textContent, /دور 1 از 4/);
  assert.equal(harness.feedback.hidden, true, 'a new game should clear the previous mark');
  assert.equal(harness.restartButton.hidden, true);
  assert.equal(harness.timers.size, 1, 'restarting should begin a fresh four-round game');

  const alefLauncher = harness.clickLauncher('آ');
  assert.equal(harness.restartButton.hidden, true);
  assert.equal(harness.targetLabel.textContent, 'آ');
  assert.match(harness.prompt.textContent, /دور 1 از 4/);
  assert.equal(alefLauncher.getAttribute('aria-expanded'), 'true');
  assert.equal(meemLauncher.getAttribute('aria-expanded'), 'false');
  assert.equal(harness.timers.size, 1, 'choosing another sign should start a fresh four-round game');

  harness.clickAction('close');
  assert.equal(harness.game.hidden, true);
  assert.equal(harness.feedback.hidden, true);
  assert.equal(alefLauncher.getAttribute('aria-expanded'), 'false');
  assert.equal(alefLauncher.focused, true);
  assert.equal(harness.timers.size, 0, 'closing should clean up the timer');
});

test('the noon launcher shows every positional shape across its four rounds', () => {
  const harness = makeGameHarness();
  harness.context.lessonInput = lessons.find(lesson => lesson.n === 5);
  vm.runInContext('initLessonBalloonGame(lessonInput)', harness.context);

  const noonLauncher = harness.clickLauncher('ن');
  assert.equal(harness.targetLabel.textContent, 'ن');
  assert.equal(noonLauncher.getAttribute('aria-expanded'), 'true');
  const forms = getBalloonForms(harness, 'ن');
  assert.deepEqual(forms.map(form => form.codePointAt(0)), [0xFEE5, 0xFEE6, 0xFEE7, 0xFEE8]);

  for (const [index, form] of forms.entries()) {
    waitForBalloonForm(harness, form);
    harness.clickBalloon();
    if (index < forms.length - 1) {
      assert.match(harness.status.textContent, new RegExp(`دور ${index + 1} از 4 کامل شد`));
      assert.equal(harness.restartButton.hidden, true);
    }
  }

  assert.match(harness.status.textContent, /هر چهار دور را کامل کردی/);
  assert.equal(harness.restartButton.hidden, false);
  assert.equal(harness.timers.size, 0);
});

test('lesson 2 balloon game covers its moved alif sign and tashdid has its own labeled launcher', () => {
  const lessonTwo = makeGameHarness();
  lessonTwo.context.lessonInput = lessons.find(lesson => lesson.n === 2);
  vm.runInContext('initLessonBalloonGame(lessonInput)', lessonTwo.context);
  assert.deepEqual(lessonTwo.launchButtons.map(button => button.dataset.balloonLaunchSign), ['د', 'اَ']);
  assert.match(lessonTwo.launchers.innerHTML, /بازی بادکنک نشانه‌ی <b>اَ<\/b>/);
  assert.match(lessonTwo.launchers.innerHTML, /aria-label="بازی بادکنک نشانه‌ی اَ"/);

  lessonTwo.clickLauncher('د');
  assert.equal(lessonTwo.targetLabel.textContent, 'د');
  const dalForms = getBalloonForms(lessonTwo, 'د');
  assert.notEqual(lessonTwo.balloonSign.textContent, dalForms[0]);
  waitForBalloonForm(lessonTwo, dalForms[0]);

  lessonTwo.clickLauncher('اَ');
  assert.equal(lessonTwo.targetLabel.textContent, 'اَ');
  const alifForms = getBalloonForms(lessonTwo, 'اَ');
  assert.deepEqual(alifForms, ['اَ'], 'short-a alif should appear only in its single unjoined form');
  assert.ok(!alifForms[0].includes('ـ'));
  waitForBalloonForm(lessonTwo, alifForms[0]);
  assert.match(lessonTwo.balloonButton.getAttribute('aria-label'), /اَ/);

  const lessonSixteen = makeGameHarness();
  lessonSixteen.context.lessonInput = lessons.find(lesson => lesson.n === 16);
  vm.runInContext('initLessonBalloonGame(lessonInput)', lessonSixteen.context);
  assert.equal(lessonSixteen.launchButtons[0].dataset.balloonLaunchSign, 'ّ');
  assert.match(lessonSixteen.launchers.innerHTML, /بازی بادکنک تشدید روی <b>چّ<\/b>/);
  assert.match(lessonSixteen.launchers.innerHTML, /<span class="lesson-balloon-launch__hint" aria-hidden="true">شروع کن<\/span>/);
});
