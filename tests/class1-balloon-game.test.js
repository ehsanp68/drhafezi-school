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
  const context = vm.createContext({
    document,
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
    balloonButton, balloonSign, status, stage, restartButton, timers,
    clickLauncher, clickAction, clickBalloon, advance
  };
}

test('the lesson page offers one balloon-game launcher per sign and loads its script before lesson initialization', () => {
  assert.match(lessonHtml, /id="lessonBalloonBlock"[^>]*hidden/);
  assert.match(lessonHtml, /بازی ۱: بادکنک نشانه‌ها/);
  assert.match(lessonHtml, /id="lessonBalloonLaunchers"[^>]*role="group"/);
  assert.doesNotMatch(lessonHtml, /id="startLessonBalloonGame"|id="lessonBalloonTargets"/);
  assert.match(lessonHtml, /id="lessonBalloonGame" hidden role="region" aria-labelledby="lessonBalloonGameTitle"/);
  assert.match(lessonHtml, /data-balloon-button/);
  assert.match(lessonHtml, /برای هر نشانه یک دکمه‌ی جداست/);
  assert.ok(lessonHtml.indexOf('lesson-balloon-game.js?v=lesson1-balloon-game-2') < lessonHtml.indexOf('lesson-app.js?v=lesson-cards-button-only-3'));
  assert.match(lessonHtml, /style\.css\?v=class1-lesson-balloon-game-2/);
  assert.match(lessonAppSource, /initWordBuilder\(lesson\);\s*if \(typeof initLessonBalloonGame === "function"\) initLessonBalloonGame\(lesson\);/);
  assert.match(stylesheet, /\.lesson-balloon-launchers\s*\{/);
  assert.match(stylesheet, /\.lesson-balloon-game__stage\s*\{/);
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
  assert.equal(vm.runInContext('LESSON_BALLOON_CHANGE_MS', context), 1100, 'the sign should change at a steady, child-friendly pace');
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
      assert.ok(harness.launchers.innerHTML.includes(`شروع بازی بادکنک ${description} <b>${display}</b>`));
      assert.ok(harness.launchers.innerHTML.includes(`data-balloon-launch-sign="${g}"`));
    }
  }

  const lessonFive = makeGameHarness();
  lessonFive.context.lessonInput = lessons.find(lesson => lesson.n === 5);
  vm.runInContext('initLessonBalloonGame(lessonInput)', lessonFive.context);
  assert.match(lessonFive.launchers.innerHTML, /شروع بازی بادکنک نشانه‌ی <b>ر<\/b>/);
  assert.match(lessonFive.launchers.innerHTML, /شروع بازی بادکنک نشانه‌ی <b>ن<\/b>/);
});

test('clicking a sign-specific launcher starts the matching round and a correct click wins', () => {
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
  assert.equal([...harness.timers.values()][0].delay, 1100);
  assert.notEqual(harness.balloonSign.textContent, 'ب');

  harness.clickBalloon();
  assert.match(harness.status.textContent, /منتظر نشانه‌ی «ب» بمان/);
  assert.equal(harness.timers.size, 1, 'a miss should not end the game');

  let advances = 0;
  while (harness.balloonSign.textContent !== 'ب' && advances < 8) {
    harness.advance();
    advances += 1;
  }
  assert.equal(harness.balloonSign.textContent, 'ب', 'the target should arrive after a short wait');
  harness.clickBalloon();

  assert.match(harness.status.textContent, /آفرین! درست روی نشانه‌ی «ب» زدی/);
  assert.equal(harness.timers.size, 0, 'a win should stop the changing signs');
  assert.equal(harness.balloonButton.disabled, true);
  assert.equal(harness.restartButton.hidden, false);
  assert.equal(harness.stage.classList.contains('is-won'), true);

  const alefLauncher = harness.clickLauncher('آ');
  assert.equal(harness.restartButton.hidden, true);
  assert.equal(harness.targetLabel.textContent, 'آ');
  assert.equal(alefLauncher.getAttribute('aria-expanded'), 'true');
  assert.equal(meemLauncher.getAttribute('aria-expanded'), 'false');
  assert.equal(harness.timers.size, 1, 'choosing another sign should start its own round');

  harness.clickAction('close');
  assert.equal(harness.game.hidden, true);
  assert.equal(alefLauncher.getAttribute('aria-expanded'), 'false');
  assert.equal(alefLauncher.focused, true);
  assert.equal(harness.timers.size, 0, 'closing should clean up the timer');
});

test('single-sign lessons use prior signs as decoys and tashdid has its own labeled launcher', () => {
  const lessonTwo = makeGameHarness();
  lessonTwo.context.lessonInput = lessons.find(lesson => lesson.n === 2);
  vm.runInContext('initLessonBalloonGame(lessonInput)', lessonTwo.context);
  assert.deepEqual(lessonTwo.launchButtons.map(button => button.dataset.balloonLaunchSign), ['د']);

  lessonTwo.clickLauncher('د');
  assert.equal(lessonTwo.targetLabel.textContent, 'د');
  assert.notEqual(lessonTwo.balloonSign.textContent, 'د');
  let advances = 0;
  while (lessonTwo.balloonSign.textContent !== 'د' && advances < 8) {
    lessonTwo.advance();
    advances += 1;
  }
  assert.equal(lessonTwo.balloonSign.textContent, 'د');

  const lessonSixteen = makeGameHarness();
  lessonSixteen.context.lessonInput = lessons.find(lesson => lesson.n === 16);
  vm.runInContext('initLessonBalloonGame(lessonInput)', lessonSixteen.context);
  assert.equal(lessonSixteen.launchButtons[0].dataset.balloonLaunchSign, 'ّ');
  assert.match(lessonSixteen.launchers.innerHTML, /شروع بازی بادکنک تشدید روی <b>چّ<\/b>/);
});
