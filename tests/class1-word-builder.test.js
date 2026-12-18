const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const lessonsSource = fs.readFileSync(path.join(root, 'static/class1/assets/js/lessons.js'), 'utf8');
const lessonAppSource = fs.readFileSync(path.join(root, 'static/class1/assets/js/lesson-app.js'), 'utf8');
const letterFormsSource = fs.readFileSync(path.join(root, 'static/class1/assets/js/lesson-word-letter-forms.js'), 'utf8');
const lessons = new Function(`${lessonsSource}\nreturn LESSONS;`)();

function makeGameHarness() {
  const timers = [];
  const spokenSounds = [];
  const feedbackSounds = [];
  const startButton = {
    attributes: {},
    handlers: {},
    addEventListener(name, handler) { this.handlers[name] = handler; },
    setAttribute(name, value) { this.attributes[name] = value; },
    focus() {}
  };
  const gamePanel = {
    hidden: true,
    innerHTML: '',
    handlers: {},
    addEventListener(name, handler) { this.handlers[name] = handler; },
    querySelector() { return null; },
    scrollIntoView() {}
  };

  const context = vm.createContext({
    document: {
      readyState: 'loading',
      addEventListener() {},
      querySelector(selector) {
        if (selector === '#startWordBuilder') return startButton;
        if (selector === '#wordBuilderGame') return gamePanel;
        return null;
      }
    },
    window: { playLessonGameFeedbackSound(result) { feedbackSounds.push(result); } },
    setTimeout(callback) {
      timers.push(callback);
      return timers.length;
    },
    clearTimeout() {},
    speak(value) { spokenSounds.push(value); },
    escapeHtml(value) {
      return String(value).replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
      }[character]));
    },
    faNum(value) { return String(value); }
  });
  vm.runInContext(lessonsSource, context, { filename: 'lessons.js' });
  vm.runInContext(letterFormsSource, context, { filename: 'lesson-word-letter-forms.js' });
  vm.runInContext(lessonAppSource, context, { filename: 'lesson-app.js' });

  function clickSound(index) {
    const button = { dataset: { soundIndex: String(index) }, disabled: false };
    gamePanel.handlers.click({
      target: {
        closest(selector) {
          return selector === '[data-sound-index]' ? button : null;
        }
      }
    });
  }

  function clickAction(action) {
    const button = { dataset: { builderAction: action }, disabled: false };
    gamePanel.handlers.click({
      target: {
        closest(selector) {
          return selector === '[data-builder-action]' ? button : null;
        }
      }
    });
  }

  return { context, gamePanel, startButton, timers, spokenSounds, feedbackSounds, clickSound, clickAction };
}

function soundsFor(context, word) {
  context.wordToSplit = word;
  return JSON.parse(vm.runInContext('JSON.stringify(splitWordIntoSounds(wordToSplit))', context));
}

test('word sound splitting preserves every lesson word and its combining marks', () => {
  const { context } = makeGameHarness();

  for (const lesson of lessons) {
    for (const word of lesson.words) {
      const sounds = soundsFor(context, word);
      assert.ok(sounds.length > 0, `${word} should have at least one sound tile`);
      assert.equal(sounds.map(sound => sound.value).join(''), word, `${word} must rebuild exactly`);
      assert.ok(sounds.every(sound => sound.label.length > 0), `${word} should not show empty sound tiles`);
    }
  }

  assert.deepEqual(soundsFor(context, 'بادام').map(sound => sound.label), ['ب', 'ا', 'د', 'ا', 'م']);
  assert.deepEqual(soundsFor(context, 'خواهر').map(sound => sound.label), ['خوا', 'ه', 'ر']);
  assert.deepEqual(soundsFor(context, 'بچّه').map(sound => sound.label), ['ب', 'چّ', 'ه']);
  assert.deepEqual(soundsFor(context, 'بَستَنی').map(sound => sound.label), ['بَ', 'س', 'تَ', 'ن', 'ی']);
  assert.deepEqual(soundsFor(context, 'مَرد').map(sound => sound.label), ['مَ', 'ر', 'د']);
  assert.equal(soundsFor(context, 'سایه‌دار').map(sound => sound.value).join(''), 'سایه‌دار');
  assert.ok(!soundsFor(context, 'سایه‌دار').some(sound => sound.label.includes('\u200c')));
});

test('word-builder tiles use the requested forward-joining forms for ز and ب in زیبا', () => {
  const { context, gamePanel, startButton } = makeGameHarness();
  vm.runInContext('initWordBuilder({ n: 6, words: ["زیبا"] })', context);
  startButton.handlers.click();

  const labels = [...gamePanel.innerHTML.matchAll(/<button class="word-builder-sound [^"]*"[^>]*>(.*?)<\/button>/g)]
    .map((match) => match[1]);
  assert.deepEqual(labels, ['ز', 'یـ', 'بـ', 'ا']);
});

test('word-builder button and panel are available in every lesson page', () => {
  const html = fs.readFileSync(path.join(root, 'static/class1/lesson.html'), 'utf8');
  const stylesheet = fs.readFileSync(path.join(root, 'static/class1/assets/css/style.css'), 'utf8');

  assert.match(html, /<section class="lesson-block lesson-word-builder-block" id="lessonWordBuilderBlock" aria-labelledby="wordBuilderSectionTitle">/);
  assert.match(html, /id="wordBuilderSectionTitle"[\s\S]*?بازی ۴: کلمه‌سازی/);
  assert.match(html, /id="startWordBuilder"[^>]*aria-label="شروع بازی کلمه‌سازی"[^>]*aria-expanded="false"[^>]*aria-controls="wordBuilderGame"/);
  assert.match(html, /<span class="word-builder-launch__text">بازی کلمه‌سازی<\/span>/);
  assert.match(html, /<span class="word-builder-launch__hint" aria-hidden="true">شروع کن<\/span>/);
  assert.match(html, /<p class="lesson-word-audio-hint">با کلیک روی هر کلمه صدای آن را بشنوید<\/p>/);
  assert.ok(html.indexOf('id="wordsTitle"') < html.indexOf('با کلیک روی هر کلمه صدای آن را بشنوید'));
  assert.ok(html.indexOf('با کلیک روی هر کلمه صدای آن را بشنوید') < html.indexOf('id="lessonWords"'));
  assert.match(html, /id="wordBuilderGame" hidden role="region" aria-labelledby="wordBuilderTitle"/);
  const sectionOrder = [
    'id="lettersBlock"',
    'id="wordsTitle"',
    'id="sentencesTitle"',
    'id="lessonBalloonBlock"',
    'id="lessonTextHuntBlock"',
    'id="lessonSignWritingBlock"',
    'id="lessonWordBuilderBlock"'
  ].map(marker => html.indexOf(marker));
  assert.ok(sectionOrder.every((position, index) => position >= 0 && (index === 0 || sectionOrder[index - 1] < position)), 'lesson sections should appear as signs, words, sentences, then games');
  assert.ok(sectionOrder.at(-1) < html.indexOf('id="lessonTextBlock"'), 'the optional reading passage should follow the games');
  assert.doesNotMatch(html, /پاسخ درست تیک سبز و پاسخ اشتباه ضربدر قرمز می‌گیرد|برای هر نشانه یک دکمه‌ی جداست|نشانه را روی کارت ببین|یک نشانه را انتخاب کن و شکل کم‌رنگش/);
  assert.doesNotMatch(html, /id="speakAllWords"|همه را بخوان/);
  assert.match(html, /assets\/js\/lesson-app\.js\?v=lesson-game-custom-applause-sfx-3-word-letter-forms-1/);
  assert.match(html, /assets\/js\/lesson-practice-audio\.js\?v=lesson-03-sentence-volume-boost-1/);
  assert.match(html, /assets\/css\/style\.css\?v=class1-lesson-word-hint-spacing-1-mj-faraz-1-readability-2-lalezar-ui-1-persian-joining-1-homepage-lalezar-1-messages-lalezar-3-section-pages-1-lesson-zoom-tip-1-lesson-fonts-2-game-ui-lalezar-all-messages-lalezar-1-word-drip-game-1-iransans-zoom-tip-text-only-1-drip-tile-mobile-size-1-word-drip-close-x-1-zoom-tip-one-line-1-picture-word-game-1/);
  assert.match(lessonAppSource, /function initLessonPage\(\)[\s\S]*?initWordBuilder\(lesson\);/);
  assert.match(stylesheet, /\.word-builder-launch\s*\{/);
  assert.match(stylesheet, /\.lesson-word-builder-launch-wrap\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(240px,\s*1fr\)\);/s);
  assert.match(stylesheet, /\.lesson-word-builder-launch-wrap \.word-builder-launch\s*\{[^}]*width:\s*100%;[^}]*min-height:\s*54px;[^}]*font:\s*800 0\.94rem var\(--font-site-ui\);/s);
  assert.match(stylesheet, /\.word-builder-launch__text\s*\{[^}]*flex:\s*1;[^}]*text-align:\s*center;/s);
  assert.match(stylesheet, /\.lesson-sign-writing-launch\s*\{[^}]*min-height:\s*54px;/s);
  assert.match(stylesheet, /\.lesson-word-audio-hint\s*\{[^}]*font-family:\s*var\(--font-site-ui\);[^}]*font-size:\s*clamp\([^;]+;[^}]*text-align:\s*center;/s);
  assert.doesNotMatch(stylesheet, /\.word-builder-launch__hint\s*\{\s*display:\s*none;/);
  assert.match(stylesheet, /\.word-builder-game\s*\{/);
  assert.match(stylesheet, /\.word-builder-built-word\s*\{/);
});

test('lesson word-audio hint has a small shared gap before the word grid on all screen sizes', () => {
  const stylesheet = fs.readFileSync(path.join(root, 'static/class1/assets/css/style.css'), 'utf8');
  const hintRules = [...stylesheet.matchAll(/\.lesson-word-audio-hint\s*\{([^}]*)\}/g)];

  assert.equal(hintRules.length, 1, 'the hint should use one shared desktop-and-mobile rule');
  assert.match(hintRules[0][1], /margin:\s*13px auto 10px;/);
});

test('mobile lesson word grid shows two larger words per row', () => {
  const stylesheet = fs.readFileSync(path.join(root, 'static/class1/assets/css/style.css'), 'utf8');
  const lessonMobileStart = stylesheet.lastIndexOf('@media (max-width: 560px) {', stylesheet.indexOf('.lesson-hero { padding: 18px; }'));
  const lessonMobileEnd = stylesheet.indexOf('\n}', lessonMobileStart);
  const lessonMobileStyles = stylesheet.slice(lessonMobileStart, lessonMobileEnd);

  assert.notEqual(lessonMobileStart, -1, 'lesson-specific mobile styles should exist');
  assert.ok(lessonMobileEnd > lessonMobileStart, 'lesson-specific mobile styles should be closed');
  assert.match(lessonMobileStyles, /\.word-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/);
  assert.match(lessonMobileStyles, /\.word-chip\s*\{[^}]*font-size:\s*1\.7rem;/);
});

test('word builder omits the full-word listen button in all 22 lessons', () => {
  assert.equal(lessons.length, 22);

  for (const lesson of lessons) {
    const { context, gamePanel, startButton } = makeGameHarness();
    vm.runInContext(`initWordBuilder(LESSONS.find(lesson => lesson.n === ${lesson.n}))`, context);
    startButton.handlers.click();

    assert.doesNotMatch(gamePanel.innerHTML, /data-builder-action="listen"|شنیدن کلمه/, `lesson ${lesson.n} should not show the full-word listen button`);
  }

  assert.doesNotMatch(lessonAppSource, /action === "listen"/, 'the removed button should not leave an unused playback handler');
});

test('word-builder sounds correct placements in every lesson without speaking individual tiles', () => {
  for (const lesson of lessons) {
    const { context, startButton, spokenSounds, feedbackSounds, clickSound } = makeGameHarness();
    vm.runInContext(`initWordBuilder(LESSONS.find(lesson => lesson.n === ${lesson.n}))`, context);
    startButton.handlers.click();
    assert.deepEqual(spokenSounds, [], `opening lesson ${lesson.n} should not speak`);
    assert.deepEqual(feedbackSounds, [], `opening lesson ${lesson.n} should not play a result sound`);

    const sounds = soundsFor(context, lesson.words[0]);
    sounds.forEach((_, soundIndex) => clickSound(soundIndex));
    const expectedSounds = Array.from({ length: sounds.length }, (_, soundIndex) =>
      lesson.words.length === 1 && soundIndex === sounds.length - 1 ? 'celebration' : 'correct'
    );
    assert.deepEqual(spokenSounds, [], `building a word in lesson ${lesson.n} should not speak its tiles`);
    assert.deepEqual(feedbackSounds, expectedSounds, `lesson ${lesson.n} should chime for correct placements and celebrate game completion`);
  }
});

test('out-of-order sound choices play the retry tone in every lesson', () => {
  for (const lesson of lessons) {
    const { context, startButton, feedbackSounds, clickSound } = makeGameHarness();
    vm.runInContext(`initWordBuilder(LESSONS.find(lesson => lesson.n === ${lesson.n}))`, context);
    startButton.handlers.click();

    const firstWord = lesson.words[0];
    const sounds = soundsFor(context, firstWord);
    const wrongIndex = sounds.findIndex((sound, index) => index > 0 && !firstWord.startsWith(sound.value));
    assert.notEqual(wrongIndex, -1, `lesson ${lesson.n} should offer a distinct out-of-order choice`);
    clickSound(wrongIndex);
    assert.deepEqual(feedbackSounds, ['incorrect'], `lesson ${lesson.n} should play the retry tone for a wrong placement`);
  }
});

test('clicking sounds builds each word, supports retry and completes the lesson game', () => {
  const { context, gamePanel, startButton, timers, spokenSounds, feedbackSounds, clickSound, clickAction } = makeGameHarness();
  const lesson = lessons.find(item => item.n === 3);
  vm.runInContext('initWordBuilder(LESSONS.find(lesson => lesson.n === 3))', context);

  startButton.handlers.click();
  assert.equal(gamePanel.hidden, false);
  assert.equal(startButton.attributes['aria-expanded'], 'true');
  assert.match(gamePanel.innerHTML, /روی صداها به ترتیب بزن/);

  clickSound(1);
  assert.deepEqual(spokenSounds, [], 'selecting a sound tile should not speak it');
  assert.deepEqual(feedbackSounds, ['incorrect'], 'an out-of-order sound should play the retry sound');
  assert.match(gamePanel.innerHTML, /ترتیب صداها درست نیست/);
  assert.equal(gamePanel.innerHTML.match(/<span class="word-builder-built-word"[^>]*>(.*?)<\/span>/)?.[1], 'ا');
  assert.doesNotMatch(gamePanel.innerHTML, /word-builder-piece/);
  assert.equal(timers.length, 1);
  timers.shift()();
  assert.match(gamePanel.innerHTML, /روی صداها به ترتیب بزن/);
  assert.doesNotMatch(gamePanel.innerHTML, /class="word-builder-built-word"/);

  lesson.words.forEach((word, wordIndex) => {
    const sounds = soundsFor(context, word);
    const feedbackStart = feedbackSounds.length;
    sounds.forEach((_, soundIndex) => clickSound(soundIndex));
    const expectedRoundSounds = Array.from({ length: sounds.length }, (_, soundIndex) =>
      wordIndex === lesson.words.length - 1 && soundIndex === sounds.length - 1 ? 'celebration' : 'correct'
    );
    assert.deepEqual(feedbackSounds.slice(feedbackStart), expectedRoundSounds);
    assert.match(gamePanel.innerHTML, /آفرین! کلمه را درست ساختی/);
    assert.equal(gamePanel.innerHTML.match(/<span class="word-builder-built-word"[^>]*>(.*?)<\/span>/)?.[1], word);
    assert.doesNotMatch(gamePanel.innerHTML, /word-builder-piece/);

    clickAction('next');
    if (wordIndex < lesson.words.length - 1) {
      assert.match(gamePanel.innerHTML, new RegExp(`کلمه‌ی ${wordIndex + 2} از ${lesson.words.length}`));
    }
  });

  assert.match(gamePanel.innerHTML, /آفرین! همه‌ی کلمه‌ها را ساختی/);
  assert.equal(feedbackSounds.filter(sound => sound === 'celebration').length, 1, 'finishing the final word should celebrate only once');
  clickAction('restart');
  assert.match(gamePanel.innerHTML, new RegExp(`کلمه‌ی 1 از ${lesson.words.length}`));
  clickAction('close');
  assert.equal(gamePanel.hidden, true);
  assert.equal(startButton.attributes['aria-expanded'], 'false');
});

test('the game can build every displayed word and celebrates completion in all 22 lessons', () => {
  for (const lesson of lessons) {
    const { context, gamePanel, startButton, feedbackSounds, clickSound, clickAction } = makeGameHarness();
    vm.runInContext(`initWordBuilder(LESSONS.find(lesson => lesson.n === ${lesson.n}))`, context);
    startButton.handlers.click();

    for (const [wordIndex, word] of lesson.words.entries()) {
      const sounds = soundsFor(context, word);
      sounds.forEach((_, soundIndex) => clickSound(soundIndex));
      assert.match(gamePanel.innerHTML, /آفرین! کلمه را درست ساختی/);
      assert.equal(gamePanel.innerHTML.match(/<span class="word-builder-built-word"[^>]*>(.*?)<\/span>/)?.[1], word);
      clickAction('next');
      if (wordIndex < lesson.words.length - 1) {
        assert.match(gamePanel.innerHTML, new RegExp(`کلمه‌ی ${wordIndex + 2} از ${lesson.words.length}`));
      }
    }

    assert.match(gamePanel.innerHTML, /آفرین! همه‌ی کلمه‌ها را ساختی/);
    assert.equal(feedbackSounds.filter(sound => sound === 'celebration').length, 1, `lesson ${lesson.n} should celebrate completion exactly once`);
    assert.equal(feedbackSounds[feedbackSounds.length - 1], 'celebration', `lesson ${lesson.n} should finish with the celebration`);
  }
});
