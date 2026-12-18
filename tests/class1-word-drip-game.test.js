const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const class1 = path.join(root, 'static/class1');
const lessonsSource = fs.readFileSync(path.join(class1, 'assets/js/lessons.js'), 'utf8');
const gameSource = fs.readFileSync(path.join(class1, 'assets/js/lesson-word-drip-game.js'), 'utf8');
const letterFormsSource = fs.readFileSync(path.join(class1, 'assets/js/lesson-word-letter-forms.js'), 'utf8');
const lessonHtml = fs.readFileSync(path.join(class1, 'lesson.html'), 'utf8');
const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
const lessons = new Function(`${lessonsSource}\nreturn LESSONS;`)();
const excludedWords = new Set([
  '\u0633\u06cc\u0645\u0627\u0646',
  '\u0633\u06cc\u0631',
  '\u06cc\u0627\u0631',
  '\u062f\u0646\u06cc\u0627',
  '\u0632\u06cc\u0627\u0631\u062a',
  '\u0632\u06cc\u0627\u062f',
  '\u0632\u06cc\u0631',
  '\u0631\u06cc\u0632',
  '\u0645\u062a\u06cc\u0646'
]);

function normalizeWord(word) {
  return String(word).normalize('NFC').replace(/[\u064B-\u065F\u0670]/g, '').replace(/[\u200c\u200d]/g, '');
}

function makeHarness(lessonNumber, wordOverride = null) {
  const feedbackSounds = [];
  const spokenWords = [];
  const launcher = {
    attributes: {},
    handlers: {},
    addEventListener(name, handler) { this.handlers[name] = handler; },
    setAttribute(name, value) { this.attributes[name] = value; },
    focusCount: 0,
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
    '#startLessonWordDrip': launcher,
    '#lessonWordDripGame': game,
    '#lessonWordDripBlock': block
  };
  const window = {
    location: { search: `?n=${lessonNumber}` },
    playLessonWord(number, index, word) { spokenWords.push({ number, index, word }); },
    playLessonGameFeedbackSound(result) { feedbackSounds.push(result); },
    speak(word) { spokenWords.push({ fallback: word }); }
  };
  const document = {
    readyState: 'loading',
    body: { dataset: { page: 'lesson' } },
    addEventListener() {},
    querySelector(selector) { return elements[selector] || null; }
  };
  const context = vm.createContext({ document, window });

  vm.runInContext(lessonsSource, context, { filename: 'lessons.js' });
  vm.runInContext(letterFormsSource, context, { filename: 'lesson-word-letter-forms.js' });
  vm.runInContext(gameSource, context, { filename: 'lesson-word-drip-game.js' });
  let activeWords;
  if (wordOverride) {
    context.wordDripLessonOverride = wordOverride;
    activeWords = wordOverride;
    vm.runInContext(`initLessonWordDripGame({ n: ${lessonNumber}, words: wordDripLessonOverride })`, context);
  } else {
    activeWords = lessons.find(item => item.n === lessonNumber).words;
    vm.runInContext(`initLessonWordDripGame(LESSONS.find(item => item.n === ${lessonNumber}))`, context);
  }

  function dispatch(button, selector) {
    game.handlers.click({
      target: {
        closest(candidate) { return candidate === selector ? button : null; }
      }
    });
  }

  function clickAction(action) {
    dispatch({ dataset: { dripAction: action }, disabled: false }, '[data-drip-action]');
  }

  function clickTile(index) {
    dispatch({ dataset: { dripTileIndex: String(index) }, disabled: false }, '[data-drip-tile-index]');
  }

  function currentWord() {
    const match = game.innerHTML.match(/<strong class="lesson-word-drip__word"[^>]*data-word-index="(\d+)"[^>]*>(.*?)<\/strong>/);
    if (!match) return null;
    return { sourceIndex: Number(match[1]), text: activeWords[Number(match[1])] };
  }

  return { context, launcher, game, block, feedbackSounds, spokenWords, clickAction, clickTile, currentWord };
}

function soundsFor(harness, word) {
  harness.context.wordDripTestWord = word;
  return vm.runInContext('splitLessonWordDripIntoSounds(wordDripTestWord)', harness.context);
}

function completeCurrentWord(harness) {
  const word = harness.currentWord();
  assert.ok(word, 'a word should be displayed for reading');
  harness.clickAction('hide');
  assert.match(harness.game.innerHTML, /class="lesson-word-drip__word"[^>]*hidden aria-hidden="true"/);
  assert.match(harness.game.innerHTML, /data-drip-tile-index=/);

  const sounds = soundsFor(harness, word.text);
  sounds.forEach((_, index) => harness.clickTile(index));
  assert.match(harness.game.innerHTML, /data-drip-action="continue"/);
  const assembled = harness.game.innerHTML.match(/class="lesson-word-drip__assembled"[^>]*>([^<]*)<\/span>/);
  assert.ok(assembled, 'the completed spelling should be displayed for self-check');
  assert.equal(assembled[1], word.text);
  harness.clickAction('continue');
  return word;
}

test('word-drip tiles use the requested forward-joining forms when building زیبا', () => {
  const harness = makeHarness(6, ['زیبا']);
  harness.launcher.handlers.click();
  harness.clickAction('hide');

  const labels = [...harness.game.innerHTML.matchAll(/data-drip-tile-index="(\d+)"[^>]*><span>(.*?)<\/span>/g)]
    .sort((left, right) => Number(left[1]) - Number(right[1]))
    .map((match) => match[2]);
  assert.deepEqual(labels, ['ز', 'یـ', 'بـ', 'ا']);
});

test('the word-drip activity is available on every lesson and keeps reading words in the textbook font', () => {
  assert.equal(lessons.length, 22);
  assert.match(lessonHtml, /id="lessonWordDripBlock"/);
  assert.match(lessonHtml, /بازی ۵: قطره‌چین واژه‌ها/);
  assert.match(lessonHtml, /id="startLessonWordDrip"[^>]*aria-expanded="false"[^>]*aria-controls="lessonWordDripGame"/);
  assert.match(lessonHtml, /id="lessonWordDripGame" hidden role="region" aria-labelledby="lessonWordDripTitle"/);
  assert.ok(lessonHtml.indexOf('lesson-word-drip-game.js?v=lesson-word-drip-game-3-letter-forms') < lessonHtml.indexOf('lesson-app.js?v=lesson-game-custom-applause-sfx-3-word-letter-forms-1'));

  assert.match(stylesheet, /body\[data-page="lesson"\] \.lesson-word-drip__instruction,[\s\S]*?\.lesson-word-drip__controls button,[\s\S]*?\{\s*font-family:\s*var\(--font-site-ui\) !important;/);
  assert.match(stylesheet, /body\[data-page="lesson"\] \.lesson-word-drip__word,[\s\S]*?\.lesson-word-drip__drop > span\s*\{\s*font-family:\s*var\(--font-textbook\) !important;/);
  assert.match(stylesheet, /\.lesson-word-drip__drop\s*>\s*span\s*\{[^}]*font-size:\s*1\.42rem;/s);
  assert.match(stylesheet, /@media\s*\(max-width:\s*560px\)\s*\{[\s\S]*?\.lesson-word-drip__drop\s*>\s*span\s*\{\s*font-size:\s*1\.6rem;\s*\}/);
  assert.match(stylesheet, /\.lesson-word-drip__listen\s*\{[^}]*font-family:\s*var\(--font-site-ui\);/s);
});

test('the word-drip game shows an accessible close X and returns to its launcher when closed', () => {
  const harness = makeHarness(1);
  harness.launcher.handlers.click();

  const closeButtonPattern = /<button class="lesson-word-drip__close" type="button" data-drip-action="close" aria-label="بستن بازی قطره‌چین واژه‌ها" title="بستن بازی"><span aria-hidden="true">×<\/span><\/button>/;
  assert.equal(harness.game.hidden, false);
  assert.match(harness.game.innerHTML, closeButtonPattern);
  assert.match(stylesheet, /\.lesson-word-drip__close\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;[^}]*cursor:\s*pointer;/s);
  assert.match(stylesheet, /\.lesson-word-drip__close:focus-visible\s*\{[^}]*outline:\s*3px solid/s);

  harness.clickAction('hide');
  assert.match(harness.game.innerHTML, closeButtonPattern, 'the close X should stay available during word building');
  harness.clickAction('close');
  assert.equal(harness.game.hidden, true);
  assert.equal(harness.launcher.attributes['aria-expanded'], 'false');
  assert.equal(harness.launcher.focusCount, 1);

  const endOfRoundHarness = makeHarness(1);
  endOfRoundHarness.launcher.handlers.click();
  let completedWords = 0;
  while (endOfRoundHarness.currentWord() && completedWords < 5) {
    completeCurrentWord(endOfRoundHarness);
    completedWords += 1;
  }
  assert.match(endOfRoundHarness.game.innerHTML, closeButtonPattern, 'the close X should remain available between rounds or at game completion');
});

test('lesson words split into complete, readable letter drops without losing marks or joiners', () => {
  const harness = makeHarness(1);

  for (const lesson of lessons) {
    for (const word of lesson.words) {
      const sounds = soundsFor(harness, word);
      assert.ok(sounds.length > 0, `${word} should have one or more drops`);
      assert.equal(sounds.map(sound => sound.value).join(''), word, `${word} should rebuild exactly`);
      assert.ok(sounds.every(sound => sound.label.length > 0), `${word} should not create an empty drop`);
    }
  }

  assert.deepEqual(Array.from(soundsFor(harness, 'خواهر'), sound => sound.label), ['خوا', 'ه', 'ر']);
  assert.deepEqual(Array.from(soundsFor(harness, 'بچّه'), sound => sound.label), ['ب', 'چّ', 'ه']);
  assert.deepEqual(Array.from(soundsFor(harness, 'بَستَنی'), sound => sound.label), ['بَ', 'س', 'تَ', 'ن', 'ی']);
  assert.equal(soundsFor(harness, 'سایه‌دار').map(sound => sound.value).join(''), 'سایه‌دار');
  assert.ok(!soundsFor(harness, 'سایه‌دار').some(sound => sound.label.includes('\u200c')));
});

test('each lesson can complete all allowed words across short rounds without changing lesson content', () => {
  for (const lesson of lessons) {
    const harness = makeHarness(lesson.n);
    const expectedIndexes = lesson.words
      .map((word, index) => ({ word, index }))
      .filter(({ word }) => !excludedWords.has(normalizeWord(word)))
      .map(({ index }) => index)
      .sort((left, right) => left - right);
    const seenIndexes = [];

    harness.launcher.handlers.click();
    assert.equal(harness.game.hidden, false, `lesson ${lesson.n} should open the game`);
    assert.equal(harness.launcher.attributes['aria-expanded'], 'true');

    let guard = expectedIndexes.length + Math.ceil(expectedIndexes.length / 5) + 8;
    while (guard > 0 && !/آفرین! واژه‌های این درس را کامل کردی/.test(harness.game.innerHTML)) {
      guard -= 1;
      const current = harness.currentWord();
      if (!current) {
        if (/data-drip-action="next-round"/.test(harness.game.innerHTML)) {
          harness.clickAction('next-round');
          continue;
        }
        assert.fail(`lesson ${lesson.n} left the activity without a word or a next-round control`);
      }
      assert.ok(!seenIndexes.includes(current.sourceIndex), `lesson ${lesson.n} should not repeat a word before finishing the run`);
      seenIndexes.push(current.sourceIndex);
      const started = completeCurrentWord(harness);
      assert.equal(started.text, current.text);
    }

    assert.ok(guard > 0, `lesson ${lesson.n} should finish within the expected number of words`);
    assert.deepEqual(seenIndexes.slice().sort((left, right) => left - right), expectedIndexes, `lesson ${lesson.n} should cover each allowed word exactly once`);
    assert.ok(harness.feedbackSounds.includes('celebration'), `lesson ${lesson.n} should celebrate completion`);
    assert.equal(harness.block.hidden, false);
  }
});

test('the child can retry a mixed-up word and hear the existing per-word audio by original index', () => {
  const lesson = lessons.find(item => item.n === 3);
  const harness = makeHarness(lesson.n);
  harness.launcher.handlers.click();
  const word = harness.currentWord();
  const sounds = soundsFor(harness, word.text);
  const incorrectIndex = sounds.findIndex((sound, index) => index > 0 && !word.text.startsWith(sound.value));
  assert.notEqual(incorrectIndex, -1);

  harness.clickAction('hide');
  harness.clickTile(incorrectIndex);
  assert.match(harness.game.innerHTML, /این چینش درست نشد/);
  assert.ok(harness.feedbackSounds.includes('incorrect'));
  assert.doesNotMatch(harness.game.innerHTML, /class="lesson-word-drip__assembled"/);

  const lessonSix = lessons.find(item => item.n === 6);
  const zibaIndex = lessonSix.words.indexOf('زیبا');
  assert.notEqual(zibaIndex, -1, 'the existing lesson-6 word should remain available in the game data');
  const zibaHarness = makeHarness(lessonSix.n);
  zibaHarness.launcher.handlers.click();
  let guard = lessonSix.words.length + 4;
  while (guard > 0) {
    guard -= 1;
    const current = zibaHarness.currentWord();
    if (!current) {
      if (/data-drip-action="next-round"/.test(zibaHarness.game.innerHTML)) {
        zibaHarness.clickAction('next-round');
        continue;
      }
      break;
    }
    if (current.sourceIndex === zibaIndex) {
      zibaHarness.clickAction('listen');
      assert.deepEqual(zibaHarness.spokenWords.at(-1), { number: 6, index: zibaIndex, word: 'زیبا' });
      return;
    }
    completeCurrentWord(zibaHarness);
  }
  assert.fail('lesson 6 should eventually include the existing word and its mapped audio call');
});

test('rejected vocabulary is not surfaced by the new activity', () => {
  const lessonEight = lessons.find(item => item.n === 8);
  const harness = makeHarness(lessonEight.n);
  harness.launcher.handlers.click();
  const normalizedExcluded = [...excludedWords];

  const current = harness.currentWord();
  assert.ok(current);
  assert.ok(!normalizedExcluded.includes(normalizeWord(current.text)), 'a rejected vocabulary item should not appear as the current word');
  for (const forbidden of excludedWords) {
    assert.ok(!gameSource.includes(forbidden), 'the exclusion list should not duplicate rejected words as visible vocabulary');
  }
});
