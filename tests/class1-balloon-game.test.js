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
  const launcher = makeNode();
  const game = makeNode();
  game.hidden = true;
  const targetButtons = [];
  const targets = makeNode();
  Object.defineProperty(targets, 'innerHTML', {
    get() { return this._html || ''; },
    set(html) {
      this._html = html;
      targetButtons.length = 0;
      for (const [, sign] of html.matchAll(/data-target-sign="([^"]+)"/g)) {
        targetButtons.push(makeNode({ targetSign: sign }));
      }
    }
  });
  targets.querySelectorAll = selector => selector === '[data-target-sign]' ? targetButtons : [];

  const prompt = makeNode();
  const targetLabel = makeNode();
  const targetCaption = makeNode();
  const balloonButton = makeNode();
  const balloonSign = makeNode();
  const status = makeNode();
  const stage = makeNode();
  const startButton = makeNode({ balloonAction: 'start' });
  const restartButton = makeNode({ balloonAction: 'restart' });
  restartButton.hidden = true;
  const nodes = new Map([
    ['[data-balloon-prompt]', prompt],
    ['[data-balloon-target-label]', targetLabel],
    ['[data-balloon-target-caption]', targetCaption],
    ['[data-balloon-button]', balloonButton],
    ['[data-balloon-sign]', balloonSign],
    ['[data-balloon-status]', status],
    ['[data-balloon-stage]', stage],
    ['[data-balloon-action="start"]', startButton],
    ['[data-balloon-action="restart"]', restartButton]
  ]);
  game.querySelector = selector => nodes.get(selector) || null;

  const elements = new Map([
    ['#lessonBalloonBlock', section],
    ['#startLessonBalloonGame', launcher],
    ['#lessonBalloonGame', game],
    ['#lessonBalloonTargets', targets]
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

  const click = (matcher, element) => game.handlers.click({
    target: {
      closest(selector) { return selector === matcher ? element : null; }
    }
  });
  const clickAction = action => {
    const button = action === 'start' ? startButton : action === 'restart' ? restartButton : makeNode({ balloonAction: 'close' });
    click('[data-balloon-action]', button);
  };
  const chooseTarget = sign => {
    const button = targetButtons.find(item => item.dataset.targetSign === sign);
    assert.ok(button, `target ${sign} should be an option`);
    click('[data-target-sign]', button);
  };
  const clickBalloon = () => click('[data-balloon-button]', balloonButton);
  const advance = () => [...timers.values()][0]?.callback();

  return {
    context, section, launcher, game, targets, targetButtons, prompt, targetLabel, targetCaption,
    balloonButton, balloonSign, status, stage, startButton, restartButton, timers,
    clickAction, chooseTarget, clickBalloon, advance
  };
}

test('the lesson page offers the balloon game and loads its script before lesson initialization', () => {
  assert.match(lessonHtml, /id="lessonBalloonBlock"[^>]*hidden/);
  assert.match(lessonHtml, /بازی ۱: بادکنک نشانه‌ها/);
  assert.match(lessonHtml, /id="startLessonBalloonGame"[^>]*aria-expanded="false"[^>]*aria-controls="lessonBalloonGame"/);
  assert.match(lessonHtml, /id="lessonBalloonGame" hidden role="region" aria-labelledby="lessonBalloonGameTitle"/);
  assert.match(lessonHtml, /data-balloon-button/);
  assert.match(lessonHtml, /درس‌های قبل هم بین بادکنک‌ها می‌آیند/);
  assert.ok(lessonHtml.indexOf('lesson-balloon-game.js?v=lesson1-balloon-game-1') < lessonHtml.indexOf('lesson-app.js?v=lesson-cards-button-only-3'));
  assert.match(lessonHtml, /style\.css\?v=class1-lesson-balloon-game-1/);
  assert.match(lessonAppSource, /initWordBuilder\(lesson\);\s*if \(typeof initLessonBalloonGame === "function"\) initLessonBalloonGame\(lesson\);/);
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

test('the game appears in all lessons and only offers that lesson’s new signs as targets', () => {
  for (const lesson of lessons) {
    const harness = makeGameHarness();
    harness.context.lessonInput = lesson;
    vm.runInContext('initLessonBalloonGame(lessonInput)', harness.context);

    assert.equal(harness.section.hidden, false, `lesson ${lesson.n} should show its balloon game`);
    assert.deepEqual(
      harness.targetButtons.map(button => button.dataset.targetSign),
      lesson.letters.map(letter => letter.g),
      `lesson ${lesson.n} should target its own newly learned signs`
    );
    assert.ok(harness.targets.innerHTML.includes('aria-label='), `lesson ${lesson.n} choices should have accessible names`);
  }
});

test('a correct click wins, a wrong click is encouraging, and closing stops the timer', () => {
  const harness = makeGameHarness();
  const lessonOne = lessons.find(lesson => lesson.n === 1);
  harness.context.lessonInput = lessonOne;
  vm.runInContext('initLessonBalloonGame(lessonInput)', harness.context);

  harness.launcher.handlers.click();
  assert.equal(harness.game.hidden, false);
  assert.equal(harness.launcher.getAttribute('aria-expanded'), 'true');
  assert.equal(harness.startButton.focused, true);
  assert.equal(harness.targetLabel.textContent, 'آ');

  harness.chooseTarget('ب');
  assert.equal(harness.targetLabel.textContent, 'ب');
  assert.equal(harness.targetButtons.find(button => button.dataset.targetSign === 'ب').getAttribute('aria-pressed'), 'true');

  harness.clickAction('start');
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
  assert.equal(harness.restartButton.focused, true);
  assert.equal(harness.stage.classList.contains('is-won'), true);

  harness.clickAction('restart');
  assert.equal(harness.restartButton.hidden, true);
  assert.equal(harness.timers.size, 1, 'the child can play another round');
  harness.clickAction('close');
  assert.equal(harness.game.hidden, true);
  assert.equal(harness.launcher.getAttribute('aria-expanded'), 'false');
  assert.equal(harness.launcher.focused, true);
  assert.equal(harness.timers.size, 0, 'closing should clean up the timer');
});

test('single-sign lessons still have prior signs to catch and the shadda target is visible', () => {
  const secondLesson = lessons.find(lesson => lesson.n === 2);
  const lessonTwo = makeGameHarness();
  lessonTwo.context.lessonInput = secondLesson;
  vm.runInContext('initLessonBalloonGame(lessonInput)', lessonTwo.context);
  assert.deepEqual(lessonTwo.targetButtons.map(button => button.dataset.targetSign), ['د']);

  lessonTwo.launcher.handlers.click();
  lessonTwo.clickAction('start');
  assert.notEqual(lessonTwo.balloonSign.textContent, 'د');
  let advances = 0;
  while (lessonTwo.balloonSign.textContent !== 'د' && advances < 8) {
    lessonTwo.advance();
    advances += 1;
  }
  assert.equal(lessonTwo.balloonSign.textContent, 'د');

  const shaddaLesson = lessons.find(lesson => lesson.n === 16);
  const lessonSixteen = makeGameHarness();
  lessonSixteen.context.lessonInput = shaddaLesson;
  vm.runInContext('initLessonBalloonGame(lessonInput)', lessonSixteen.context);
  assert.match(lessonSixteen.targets.innerHTML, /تشدید روی چ/);
  assert.match(lessonSixteen.targets.innerHTML, />\s*چّ\s*<\/button>/);
  assert.equal(lessonSixteen.targetButtons[0].dataset.targetSign, 'ّ');
});
