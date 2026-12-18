const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const class1 = path.join(root, 'static/class1');
const lessonsSource = fs.readFileSync(path.join(class1, 'assets/js/lessons.js'), 'utf8');
const gameSource = fs.readFileSync(path.join(class1, 'assets/js/lesson-picture-word-game.js'), 'utf8');
const lessonHtml = fs.readFileSync(path.join(class1, 'lesson.html'), 'utf8');
const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
const lessons = new Function(`${lessonsSource}\nreturn LESSONS;`)();
const pictureCards = new Function(`${gameSource}\nreturn LESSON_PICTURE_WORD_CARDS;`)();
const excludedWords = new Set([
  '\u0633\u06cc\u0645\u0627\u0646',
  '\u0633\u06cc\u0631',
  '\u06cc\u0627\u0631',
  '\u062f\u0646\u06cc\u0627',
  '\u0632\u06cc\u0627\u0631\u062a',
  '\u0632\u06cc\u0627\u062f',
  '\u0632\u06cc\u0631',
  '\u0631\u06cc\u0632',
  '\u0645\u062a\u06cc\u0646',
  '\u0622\u0648\u0627\u0632'
]);

function normalizeWord(word) {
  return String(word).normalize('NFC').replace(/[\u064B-\u065F\u0670]/g, '').replace(/[\u200c\u200d]/g, '');
}

function makeHarness(lesson) {
  const feedbackSounds = [];
  const launcher = {
    attributes: {},
    handlers: {},
    focusCount: 0,
    addEventListener(name, handler) { this.handlers[name] = handler; },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    focus() { this.focusCount += 1; }
  };
  const game = {
    hidden: true,
    innerHTML: '',
    handlers: {},
    addEventListener(name, handler) { this.handlers[name] = handler; },
    scrollIntoView() {}
  };
  const block = { hidden: false };
  const elements = {
    '#startLessonPictureWord': launcher,
    '#lessonPictureWordGame': game,
    '#lessonPictureWordBlock': block
  };
  const document = {
    readyState: 'loading',
    body: { dataset: { page: 'lesson' } },
    addEventListener() {},
    querySelector(selector) { return elements[selector] || null; }
  };
  const window = {
    location: { search: `?n=${lesson.n}` },
    playLessonGameFeedbackSound(result) { feedbackSounds.push(result); }
  };
  const context = vm.createContext({ document, window, URLSearchParams, Math });
  vm.runInContext(lessonsSource, context, { filename: 'lessons.js' });
  vm.runInContext(gameSource, context, { filename: 'lesson-picture-word-game.js' });
  vm.runInContext(`initLessonPictureWordGame(LESSONS.find(item => item.n === ${lesson.n}))`, context);

  function dispatch(button, selector) {
    game.handlers.click({
      target: {
        closest(candidate) { return candidate === selector ? button : null; }
      }
    });
  }

  function clickChoice(index) {
    dispatch({ dataset: { pictureWordIndex: String(index) }, disabled: false }, '[data-picture-word-index]');
  }

  function clickAction(action) {
    dispatch({ dataset: { pictureAction: action }, disabled: false }, '[data-picture-action]');
  }

  function currentPictureIndex() {
    const match = game.innerHTML.match(/data-picture-card-index="(\d+)"/);
    return match ? Number(match[1]) : -1;
  }

  function currentChoices() {
    return [...game.innerHTML.matchAll(/<button class="lesson-picture-word__choice[^\"]*"[^>]*data-picture-word-index="(\d+)"[^>]*>([\s\S]*?)<\/button>/g)]
      .map(([, index, word]) => ({ index: Number(index), word }));
  }

  return { launcher, game, block, feedbackSounds, clickChoice, clickAction, currentPictureIndex, currentChoices };
}

test('all 22 lessons have illustrated cards mapped only to their own existing vocabulary', () => {
  assert.equal(lessons.length, 22);
  assert.deepEqual(Object.keys(pictureCards).map(Number).sort((first, second) => first - second), lessons.map(lesson => lesson.n));

  for (const lesson of lessons) {
    const cards = pictureCards[lesson.n];
    assert.ok(cards.length >= 4, `lesson ${lesson.n} should have several picture-word rounds`);
    assert.equal(new Set(cards.map(card => card.word)).size, cards.length, `lesson ${lesson.n} should not repeat a picture word`);
    for (const card of cards) {
      assert.ok(lesson.words.includes(card.word), `${card.word} should already be a word from lesson ${lesson.n}`);
      assert.ok(card.picture, `${card.word} should have a visual picture cue`);
      assert.ok(card.alt, `${card.word} should have an accessible picture description`);
      assert.ok(!excludedWords.has(normalizeWord(card.word)), `${card.word} should not reintroduce a rejected word`);
    }
  }
});

test('every lesson plays its picture cards and offers only choices from the same lesson', () => {
  for (const lesson of lessons) {
    const harness = makeHarness(lesson);
    harness.launcher.handlers.click();
    assert.equal(harness.game.hidden, false, `lesson ${lesson.n} should open its picture-word game`);
    assert.equal(harness.launcher.attributes['aria-expanded'], 'true');

    const expectedCards = pictureCards[lesson.n];
    for (let round = 0; round < expectedCards.length; round += 1) {
      const pictureIndex = harness.currentPictureIndex();
      assert.notEqual(pictureIndex, -1, `lesson ${lesson.n} round ${round + 1} should show an image`);
      const expectedWord = expectedCards[pictureIndex].word;
      const choices = harness.currentChoices();
      assert.equal(choices.length, 4, `lesson ${lesson.n} should offer four options per picture`);
      assert.equal(new Set(choices.map(choice => choice.word)).size, choices.length, 'each multiple-choice set should be unique');
      assert.ok(choices.some(choice => choice.word === expectedWord), 'the matching word should be one of the choices');
      for (const choice of choices) {
        assert.ok(lesson.words.includes(choice.word), `${choice.word} should come from lesson ${lesson.n}`);
        assert.ok(!excludedWords.has(normalizeWord(choice.word)), `${choice.word} should not reintroduce a rejected word`);
      }

      const wrongChoice = choices.find(choice => choice.word !== expectedWord);
      harness.clickChoice(wrongChoice.index);
      assert.match(harness.game.innerHTML, /این واژه با تصویر جور نیست/);
      assert.ok(harness.feedbackSounds.includes('incorrect'));

      const correctChoice = harness.currentChoices().find(choice => choice.word === expectedWord);
      harness.clickChoice(correctChoice.index);
      assert.match(harness.game.innerHTML, /آفرین! واژه‌ی درست را پیدا کردی/);
      assert.match(harness.game.innerHTML, /class="lesson-picture-word__choice is-correct"/);
      assert.ok(harness.feedbackSounds.includes('correct'));
      harness.clickAction('next');
    }

    assert.match(harness.game.innerHTML, /همه‌ی تصویرها را با واژه‌ی درست جور کردی/);
    assert.match(harness.game.innerHTML, /data-picture-action="restart"/);
    assert.match(harness.game.innerHTML, /class="lesson-picture-word__close"[^>]*aria-label="بستن بازی تصویر و واژه"/);
    harness.clickAction('close');
    assert.equal(harness.game.hidden, true);
    assert.equal(harness.launcher.attributes['aria-expanded'], 'false');
    assert.equal(harness.launcher.focusCount, 1);
  }
});

test('the shared lesson page loads the image-word game before the lesson app and styles it responsively', () => {
  assert.match(lessonHtml, /id="lessonPictureWordBlock"/);
  assert.match(lessonHtml, /بازی ۶: تصویر و واژه/);
  assert.match(lessonHtml, /id="startLessonPictureWord"[^>]*aria-expanded="false"[^>]*aria-controls="lessonPictureWordGame"/);
  assert.match(lessonHtml, /id="lessonPictureWordGame" hidden role="region" aria-labelledby="lessonPictureWordTitle"/);
  assert.ok(lessonHtml.indexOf('lesson-picture-word-game.js?v=lesson-picture-word-game-2-lesson-06-vocabulary') < lessonHtml.indexOf('lesson-app.js?v=lesson-game-custom-applause-sfx-3-word-letter-forms-1'));
  assert.match(stylesheet, /\.lesson-picture-word__illustration\s*\{[^}]*aspect-ratio:\s*1;[^}]*font-size:\s*clamp\(/s);
  assert.match(stylesheet, /\.lesson-picture-word__choices\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/s);
  assert.match(stylesheet, /body\[data-page="lesson"\] \.lesson-picture-word__choice\s*\{\s*font-family:\s*var\(--font-textbook\) !important;/);
  assert.match(stylesheet, /\.lesson-picture-word__close:focus-visible\s*\{[^}]*outline:/s);
});
