const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const assets = path.join(root, 'static/class1/assets');
const lessonDataSource = fs.readFileSync(path.join(assets, 'js/lessons.js'), 'utf8');
const audioIndexSource = fs.readFileSync(path.join(assets, 'js/lesson-word-audio.js'), 'utf8');
const practiceAudioIndexSource = fs.readFileSync(path.join(assets, 'js/lesson-practice-audio.js'), 'utf8');
const lessonAppSource = fs.readFileSync(path.join(assets, 'js/lesson-app.js'), 'utf8');
const { LESSONS } = new Function(`${lessonDataSource}\nreturn { LESSONS };`)();
const audioIndex = new Function(`${audioIndexSource}\nreturn LESSON_WORD_AUDIO;`)();
const practiceAudioIndex = new Function(`${practiceAudioIndexSource}\nreturn LESSON_PRACTICE_AUDIO;`)();

class MockAudio {
  constructor(instances) {
    instances.push(this);
    this._src = '';
    this.duration = 120;
    this.readyState = 0;
    this._currentTime = 0;
    this.seeking = false;
    this.paused = true;
    this.playCount = 0;
    this.pauseCount = 0;
    this.listeners = new Map();
    this.onloadedmetadata = null;
    this.onerror = null;
  }

  get src() {
    return this._src;
  }

  set src(value) {
    if (value === this._src) return;
    this._src = value;
    this.readyState = 0;
    this.duration = Number.NaN;
    this.seeking = false;
  }

  get currentTime() {
    return this._currentTime;
  }

  set currentTime(value) {
    // Browsers can expose the target currentTime before the asynchronous seek is complete.
    if (this.readyState >= 1 && Math.abs(this._currentTime - value) > 0.02) this.seeking = true;
    this._currentTime = value;
  }

  load() {
    this.readyState = 1;
    this.duration = 120;
    if (this.onloadedmetadata) this.onloadedmetadata();
  }

  play() {
    this.playCount += 1;
    this.paused = false;
  }

  pause() {
    this.pauseCount += 1;
    this.paused = true;
  }

  addEventListener(name, callback) {
    if (!this.listeners.has(name)) this.listeners.set(name, new Set());
    this.listeners.get(name).add(callback);
  }

  removeEventListener(name, callback) {
    this.listeners.get(name)?.delete(callback);
  }

  dispatch(name) {
    for (const callback of this.listeners.get(name) || []) callback();
  }
}

function createLessonAudioContext() {
  const audioPlayers = [];
  const speechCalls = [];
  const context = vm.createContext({
    Audio: class extends MockAudio {
      constructor() { super(audioPlayers); }
    },
    URL,
    document: {
      baseURI: 'https://school.example/class1/lesson.html',
      readyState: 'loading',
      addEventListener() {}
    },
    window: { speechSynthesis: { cancel() {} } },
    setTimeout() { return 1; },
    clearTimeout() {},
    escapeHtml(value) { return String(value); },
    speak(text, rate) { speechCalls.push({ text, rate }); return true; }
  });

  vm.runInContext(lessonDataSource, context, { filename: 'lessons.js' });
  vm.runInContext(audioIndexSource, context, { filename: 'lesson-word-audio.js' });
  vm.runInContext(practiceAudioIndexSource, context, { filename: 'lesson-practice-audio.js' });
  vm.runInContext(lessonAppSource, context, { filename: 'lesson-app.js' });
  return { context, audioPlayers, speechCalls };
}

test('clicking lesson words highlights the last selected button in green', () => {
  const lesson = LESSONS[0];
  const playedWords = [];
  const wordChips = lesson.words.slice(0, 2).map((word, index) => {
    const classes = new Set();
    return {
      dataset: { wordIndex: String(index), say: word },
      classList: {
        add(name) { classes.add(name); },
        remove(name) { classes.delete(name); },
        contains(name) { return classes.has(name); }
      },
      animate() {}
    };
  });
  const wordsWrap = {
    handlers: {},
    addEventListener(name, handler) { this.handlers[name] = handler; },
    querySelectorAll(selector) {
      assert.equal(selector, '.word-chip.is-selected');
      return wordChips.filter(chip => chip.classList.contains('is-selected'));
    }
  };
  const document = {
    title: '',
    readyState: 'loading',
    addEventListener() {},
    querySelector(selector) { return selector === '#lessonWords' ? wordsWrap : null; }
  };
  const context = vm.createContext({
    LESSONS,
    LESSON_PARTS: [{ id: lesson.part, title: 'بخش نخست' }],
    URLSearchParams,
    location: { search: `?n=${lesson.n}` },
    document,
    $: selector => document.querySelector(selector),
    appState: {},
    faNum: value => String(value),
    escapeHtml: value => String(value)
  });
  vm.runInContext(lessonAppSource, context, { filename: 'lesson-app.js' });
  context.playLessonWord = (lessonNumber, wordIndex, word) => playedWords.push({ lessonNumber, wordIndex, word });
  vm.runInContext('initLessonPage()', context);

  const clickWord = chip => wordsWrap.handlers.click({ target: { closest: selector => selector === '.word-chip' ? chip : null } });
  clickWord(wordChips[0]);
  assert.equal(wordChips[0].classList.contains('is-selected'), true);
  assert.equal(wordChips[1].classList.contains('is-selected'), false);
  clickWord(wordChips[1]);
  assert.equal(wordChips[0].classList.contains('is-selected'), false);
  assert.equal(wordChips[1].classList.contains('is-selected'), true);
  assert.deepEqual(playedWords, [
    { lessonNumber: lesson.n, wordIndex: 0, word: lesson.words[0] },
    { lessonNumber: lesson.n, wordIndex: 1, word: lesson.words[1] }
  ]);

  const stylesheet = fs.readFileSync(path.join(assets, 'css/style.css'), 'utf8');
  assert.match(stylesheet, /\.word-chip\.is-selected\s*\{[^}]*background:\s*#f0f7f0;[^}]*color:\s*#1b5e20;/);
  assert.match(stylesheet, /\.lesson-sign-highlight\s*\{[^}]*color:\s*#c62828;/);
});

test('word audio mappings cover every lesson with explicit silent-word exceptions', () => {
  assert.equal(Object.keys(audioIndex).length, 22);
  const silentLessons = [];

  for (let lessonNumber = 1; lessonNumber <= 22; lessonNumber += 1) {
    const lesson = LESSONS.find(item => item.n === lessonNumber);
    const audio = audioIndex[lessonNumber];
    const overrides = audio?.wordOverrides || {};
    const silentWords = new Set(audio?.silentWords || []);
    const hasSegments = Array.isArray(audio?.segments);
    assert.ok(audio, `lesson ${lessonNumber} should have a word-audio entry`);
    if (audio.silent) {
      silentLessons.push(lessonNumber);
      assert.equal(audio.src, undefined, `lesson ${lessonNumber} should not have a shared word recording`);
      assert.equal(audio.segments, undefined, `lesson ${lessonNumber} should not have word segments`);
      assert.deepEqual(overrides, {}, `lesson ${lessonNumber} should not map standalone word recordings`);
      continue;
    }
    assert.notEqual(audio.silent, true, `lesson ${lessonNumber} should not leave its words silent`);
    if (audio.wordLabels) assert.deepEqual(audio.wordLabels, lesson.words, `lesson ${lessonNumber} labels should match the displayed words`);
    assert.ok(hasSegments || Object.keys(overrides).length > 0, `lesson ${lessonNumber} must map each recorded word to audio`);

    if (audio.src) {
      assert.match(audio.src, /^assets\/audio\/(?:words-\d{2}-\d{2}\.mp3|lesson-(?:03|04)-words\.wav(?:\?v=[\w-]+)?|lesson-06\/words\.wav(?:\?v=[\w-]+)?)$/);
      const audioPath = audio.src.split('?')[0];
      const bytes = fs.readFileSync(path.join(root, 'static/class1', audioPath));
      assert.ok(bytes.length > 1000, `lesson ${lessonNumber} audio file should not be empty`);
      if (audioPath.endsWith('.mp3')) {
        assert.equal(bytes[0], 0xff, `lesson ${lessonNumber} file should begin with an MP3 frame`);
        assert.equal(bytes[1] & 0xe0, 0xe0, `lesson ${lessonNumber} file should contain an MP3 frame`);
      } else {
        assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `lesson ${lessonNumber} file should have a WAV header`);
        assert.equal(bytes.toString('ascii', 8, 12), 'WAVE', `lesson ${lessonNumber} file should be a WAV file`);
      }
    }

    if (hasSegments) {
      assert.equal(audio.segments.length, lesson.words.length, `lesson ${lessonNumber} should map every word`);
      let previousEnd = 0;
      for (const [index, segment] of audio.segments.entries()) {
        assert.equal(segment.length, 2);
        assert.ok(Number.isFinite(segment[0]) && Number.isFinite(segment[1]));
        assert.ok(segment[0] >= previousEnd, `lesson ${lessonNumber} word ${index} must not overlap the preceding clip`);
        assert.ok(segment[1] > segment[0], `lesson ${lessonNumber} word ${index} must have a positive duration`);
        previousEnd = segment[1];
      }
    }

    for (let wordIndex = 0; wordIndex < lesson.words.length; wordIndex += 1) {
      const override = overrides[wordIndex];
      const segment = audio.segments?.[wordIndex];
      if (silentWords.has(wordIndex)) {
        assert.equal(segment, undefined, `lesson ${lessonNumber} word ${wordIndex} should not have a shared recording segment`);
        assert.equal(override, undefined, `lesson ${lessonNumber} word ${wordIndex} should not map to a standalone recording`);
        continue;
      }
      assert.ok(segment || override?.src, `lesson ${lessonNumber} word ${wordIndex} must have audio unless explicitly silent`);
      if (!override) continue;

      assert.equal(override.word, lesson.words[wordIndex], `lesson ${lessonNumber} override must name the displayed word`);
      const overridePath = override.src.split('?')[0];
      const overrideBytes = fs.readFileSync(path.join(root, 'static/class1', overridePath));
      assert.ok(overrideBytes.length > 1000, `lesson ${lessonNumber} override should not be empty`);
      if (overridePath.endsWith('.mp3')) {
        let frameOffset = 0;
        if (overrideBytes.toString('ascii', 0, 3) === 'ID3') {
          const tagSize = ((overrideBytes[6] & 0x7f) << 21)
            | ((overrideBytes[7] & 0x7f) << 14)
            | ((overrideBytes[8] & 0x7f) << 7)
            | (overrideBytes[9] & 0x7f);
          frameOffset = 10 + tagSize;
        }
        assert.equal(overrideBytes[frameOffset], 0xff);
        assert.equal(overrideBytes[frameOffset + 1] & 0xe0, 0xe0);
      } else {
        assert.equal(overrideBytes.toString('ascii', 0, 4), 'RIFF');
        assert.equal(overrideBytes.toString('ascii', 8, 12), 'WAVE');
      }
    }
  }

  assert.deepEqual(silentLessons, [], 'no full lesson should be silently disabled; exceptions should be word-specific');
});

test('word audio stays at 80% while sentence playback slows to 72% in every lesson', () => {
  for (const lesson of LESSONS) {
    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonWord(${lesson.n}, 0, ${JSON.stringify(lesson.words[0])})`, context);

    if (audioIndex[lesson.n].silent) {
      assert.equal(audioPlayers.length, 0, `lesson ${lesson.n} words should remain silent`);
      assert.deepEqual(speechCalls, [], `lesson ${lesson.n} should not use speech synthesis either`);
    } else {
      assert.equal(audioPlayers.length, 1, `lesson ${lesson.n} should play its word audio`);
      assert.equal(audioPlayers[0].playbackRate, 0.8, `lesson ${lesson.n} words should play at 80% speed`);
      assert.deepEqual(speechCalls, []);
    }
  }

  for (const lesson of LESSONS) {
    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonSentence(${lesson.n}, 0, ${JSON.stringify(lesson.sentences[0])})`, context);
    const localClip = practiceAudioIndex[lesson.n]?.sentences?.[0]?.src;

    if (localClip) {
      assert.equal(audioPlayers.length, 1, `lesson ${lesson.n} should play its local sentence recording`);
      assert.equal(audioPlayers[0].playbackRate, 0.72, `lesson ${lesson.n} sentence recording should play at 72% speed`);
      assert.deepEqual(speechCalls, []);
    } else {
      assert.equal(audioPlayers.length, 0, `lesson ${lesson.n} should use the speech fallback`);
      assert.deepEqual(speechCalls, [{ text: lesson.sentences[0], rate: 0.72 }]);
    }
  }
});

test('a lesson primes its shared word track and its first click plays immediately', () => {
  assert.match(lessonAppSource, /preloadLessonWordTrack\(n\)/, 'lesson initialization should prime the active lesson audio');
  const { context, audioPlayers, speechCalls } = createLessonAudioContext();
  vm.runInContext('preloadLessonWordTrack(8)', context);

  assert.equal(audioPlayers.length, 1);
  const player = audioPlayers[0];
  assert.equal(player.src, 'https://school.example/class1/assets/audio/words-07-08.mp3');
  assert.equal(player.preload, 'auto');
  assert.equal(player.readyState, 1, 'the lesson track should be requested as the page opens');

  vm.runInContext('playLessonWord(8, 1, "شهری")', context);
  const firstClickPlayer = audioPlayers[0];
  assert.equal(firstClickPlayer.playCount, 1, 'play() should be called synchronously on the first word click');
  assert.equal(firstClickPlayer.muted, true, 'the player should stay muted until the requested word seek completes');
  assert.equal(firstClickPlayer.currentTime, audioIndex[8].segments[1][0]);
  assert.equal(firstClickPlayer.seeking, true, 'the browser should finish positioning on the selected word asynchronously');
  firstClickPlayer.seeking = false;
  firstClickPlayer.dispatch('seeked');
  assert.equal(firstClickPlayer.muted, false, 'the preloaded track should unmute only after seeking');
  assert.deepEqual(speechCalls, []);
});

test('a segmented word starts muted on the click and becomes audible only after its seek completes', () => {
  const { context, audioPlayers, speechCalls } = createLessonAudioContext();
  vm.runInContext('playLessonWord(1, 1, "بابا")', context);

  const player = audioPlayers[0];
  const [start, end] = audioIndex[1].segments[1];
  assert.equal(player.playCount, 1, 'the browser must receive play() in the click gesture');
  assert.equal(player.muted, true, 'the beginning of the shared track must not leak before seeking');

  player.readyState = 1;
  player.duration = 120;
  player.seeking = true;
  player.onloadedmetadata();
  assert.equal(player.listeners.get('seeked')?.size, 1, 'the word should wait for the actual seeked event');
  assert.equal(player.muted, true);

  player.currentTime = start - 1;
  player.seeking = false;
  player.dispatch('seeked');
  assert.equal(player.muted, true, 'a stale seek event must not unmute the wrong part of the track');
  assert.equal(player.listeners.get('seeked')?.size, 1, 'the listener should keep waiting for the requested position');

  player.currentTime = start;
  player.seeking = false;
  player.dispatch('seeked');
  assert.equal(player.muted, false, 'the selected word should become audible once the seek completes');
  assert.deepEqual(speechCalls, []);

  player.currentTime = end;
  player.seeking = false;
  player.dispatch('timeupdate');
  assert.equal(player.paused, true, 'the selected segment should stop before the following word');
});

test('unusable end-of-track word ranges fall back to the displayed Persian word', () => {
  for (const lessonNumber of [8, 10, 18, 20, 22]) {
    const lesson = LESSONS.find(item => item.n === lessonNumber);
    const wordIndex = lesson.words.length - 1;
    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    const word = lesson.words[wordIndex];

    vm.runInContext(`playLessonWord(${lessonNumber}, ${wordIndex}, ${JSON.stringify(word)})`, context);

    assert.equal(audioPlayers.length, 0, `lesson ${lessonNumber}'s ${word} clip is too short to play`);
    assert.deepEqual(speechCalls, [{ text: word, rate: 0.72 }]);
  }
});

test('clicking every displayed word routes to its matching recording or safe speech fallback', () => {
  for (const lesson of LESSONS) {
    const lessonAudio = audioIndex[lesson.n];
    for (const [wordIndex, word] of lesson.words.entries()) {
      const override = lessonAudio.wordOverrides?.[wordIndex];
      const segment = lessonAudio.segments?.[wordIndex];
      const { context, audioPlayers, speechCalls } = createLessonAudioContext();

      vm.runInContext(`playLessonWord(${lesson.n}, ${wordIndex}, ${JSON.stringify(word)})`, context);

      if (lessonAudio.silent || lessonAudio.silentWords?.includes(wordIndex)) {
        assert.equal(audioPlayers.length, 0, `lesson ${lesson.n} word ${word} should be silent`);
        assert.deepEqual(speechCalls, [], `lesson ${lesson.n} word ${word} should not use a speech fallback`);
      } else if (override?.src) {
        assert.equal(audioPlayers.length, 1, `lesson ${lesson.n} word ${word} should use its standalone recording`);
        assert.equal(audioPlayers[0].src, `https://school.example/class1/${override.src}`);
        assert.equal(audioPlayers[0].currentTime, 0);
        assert.equal(audioPlayers[0].playCount, 1);
        assert.deepEqual(speechCalls, []);
      } else if (segment[1] - segment[0] < 0.18) {
        assert.equal(audioPlayers.length, 0, `lesson ${lesson.n} word ${word} should not play a truncated clip`);
        assert.deepEqual(speechCalls, [{ text: word, rate: 0.72 }]);
      } else {
        assert.equal(audioPlayers.length, 1, `lesson ${lesson.n} word ${word} should use its mapped track`);
        assert.equal(audioPlayers[0].src, `https://school.example/class1/${lessonAudio.src}`);
        assert.equal(audioPlayers[0].currentTime, segment[0], `lesson ${lesson.n} word ${word} should seek to its own start`);
        assert.equal(audioPlayers[0].playCount, 1);
        assert.equal(audioPlayers[0].playbackRate, 0.8);
        assert.deepEqual(speechCalls, []);
      }
    }
  }
});

test('lesson 1 keeps local audio for sentence practice without sign recordings', () => {
  const lesson = LESSONS.find(item => item.n === 1);
  const audio = practiceAudioIndex[1];

  assert.ok(audio, 'lesson 1 should have a local practice-audio entry');
  assert.equal(audio.signs, undefined, 'lesson 1 signs should not have audio recordings');
  assert.equal(audio.sentences.length, lesson.sentences.length);
  assert.ok(!lesson.letters.some(letter => letter.g === 'ا'), 'the short-a alif card should now be in lesson 2');

  audio.sentences.forEach((clip, index) => {
    assert.equal(clip.text, lesson.sentences[index]);
    assert.equal(clip.src, `assets/audio/lesson-01/sentence-${String(index + 1).padStart(2, '0')}.mp3`);
    assert.ok(fs.readFileSync(path.join(root, 'static/class1', clip.src)).length > 1000, `${clip.text} should have an audio file`);
  });
});

test('lesson 2 keeps the two remaining sentence prompts and removes the standalone آب sentence', () => {
  const lesson = LESSONS.find(item => item.n === 2);
  const audio = practiceAudioIndex[2];

  assert.ok(audio, 'lesson 2 should have a local practice-audio entry');
  assert.equal(audio.signs, undefined, 'lesson 2 signs should not have audio recordings');
  assert.equal(lesson.letters.find(letter => letter.g === 'اَ')?.ex, 'اَبر و اَسب', 'lesson 2 should include the moved short-a example');
  assert.deepEqual(lesson.sentences, ['بابا آب داد.', 'دادا آب داد.']);
  assert.ok(!lesson.sentences.includes('آب.'));
  assert.equal(audio.sentences.length, lesson.sentences.length);
  assert.equal(fs.existsSync(path.join(assets, 'audio/lesson-02/sentence-02.mp3')), false);

  const expectedSources = [
    'assets/audio/lesson-02/sentence-01.mp3',
    'assets/audio/lesson-02/sentence-03.mp3?v=lesson-02-dada-sentence-2'
  ];
  audio.sentences.forEach((clip, index) => {
    assert.equal(clip.text, lesson.sentences[index]);
    assert.equal(clip.src, expectedSources[index]);
    const audioPath = clip.src.split('?')[0];
    assert.ok(fs.readFileSync(path.join(root, 'static/class1', audioPath)).length > 1000, `${clip.text} should have an audio file`);
  });
});

test('lesson 2 word buttons play their six dedicated recordings', () => {
  const lesson = LESSONS.find(item => item.n === 2);
  const audio = audioIndex[2];
  const recordingDirectory = path.join(assets, 'audio/lesson-02');
  const expectedFiles = lesson.words.map((_, index) => `word-${String(index + 1).padStart(2, '0')}.mp3`);
  const expectedSources = [
    'assets/audio/lesson-02/word-01.mp3',
    'assets/audio/lesson-02/word-02.mp3?v=lesson-02-pronunciation-fix-1',
    'assets/audio/lesson-02/word-03.mp3?v=lesson-02-volume-boost-1',
    'assets/audio/lesson-02/word-04.mp3',
    'assets/audio/lesson-02/word-05.mp3?v=lesson-02-pronunciation-fix-1',
    'assets/audio/lesson-02/word-06.mp3'
  ];

  assert.deepEqual(lesson.words, ['باد', 'داد', 'اَدَب', 'آباد', 'دادا', 'آداب']);
  assert.equal(audio.silent, undefined);
  assert.equal(audio.src, undefined);
  assert.equal(audio.segments, undefined);
  assert.deepEqual(audio.wordLabels, lesson.words);
  assert.deepEqual(Object.keys(audio.wordOverrides), lesson.words.map((_, index) => String(index)));
  assert.deepEqual(
    fs.readdirSync(recordingDirectory).filter(file => /^word-\d+\.mp3$/.test(file)).sort(),
    expectedFiles,
    'lesson 2 should include one standalone recording for each displayed word'
  );

  for (const [wordIndex, word] of lesson.words.entries()) {
    const override = audio.wordOverrides[wordIndex];
    const expectedSource = expectedSources[wordIndex];
    assert.deepEqual(override, { word, src: expectedSource });

    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonWord(2, ${wordIndex}, ${JSON.stringify(word)})`, context);
    assert.equal(audioPlayers.length, 1, `${word} should start its own recording`);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${expectedSource}`);
    assert.equal(audioPlayers[0].currentTime, 0);
    assert.equal(audioPlayers[0].playbackRate, 0.8);
    assert.equal(audioPlayers[0].playCount, 1);
    assert.deepEqual(speechCalls, []);
  }
});

test('lesson 2 sentence buttons play their dedicated recordings and use speech as a fallback', () => {
  for (const [index, clip] of practiceAudioIndex[2].sentences.entries()) {
    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonSentence(2, ${index}, ${JSON.stringify(clip.text)})`, context);

    assert.equal(audioPlayers.length, 1);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${clip.src}`);
    assert.equal(audioPlayers[0].playCount, 1);
    audioPlayers[0].onerror();
    assert.deepEqual(speechCalls, [{ text: clip.text, rate: 0.72 }]);
  }
});

test('lesson 1 sentence buttons play their dedicated recordings and use speech as a fallback', () => {
  for (const [index, clip] of practiceAudioIndex[1].sentences.entries()) {
    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonSentence(1, ${index}, ${JSON.stringify(clip.text)})`, context);

    assert.equal(audioPlayers.length, 1);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${clip.src}`);
    assert.equal(audioPlayers[0].playCount, 1);
    audioPlayers[0].onerror();
    assert.deepEqual(speechCalls, [{ text: clip.text, rate: 0.72 }]);
  }
});

test('lesson 3 sentence buttons play the matching local Persian recordings', () => {
  const lesson = LESSONS.find(item => item.n === 3);
  const audio = practiceAudioIndex[3];
  assert.equal(audio.sentences.length, lesson.sentences.length);

  assert.deepEqual(lesson.sentences, ['باد آمَد.', 'بابا بادام داد.', 'آدَم آمَد.', 'اَسَد با داس آمَد.', 'اَسَد بادام داد.']);
  assert.deepEqual(audio.sentences.map(clip => clip.src), [
    'assets/audio/lesson-03/sentence-01.mp3',
    'assets/audio/lesson-03/sentence-02.mp3',
    'assets/audio/lesson-03/sentence-05.mp3',
    'assets/audio/lesson-03/sentence-07.mp3?v=lesson-03-sentence-volume-boost-1',
    'assets/audio/lesson-03/sentence-08.mp3?v=lesson-03-sentence-volume-boost-1'
  ]);
  assert.ok(!lesson.sentences.includes('سام آمد.'));
  assert.ok(!lesson.sentences.some(sentence => sentence.includes('ماما')));
  for (const removedRecording of ['sentence-03.mp3', 'sentence-04.mp3', 'sentence-06.mp3']) {
    assert.ok(!fs.existsSync(path.join(root, 'static/class1/assets/audio/lesson-03', removedRecording)));
  }

  audio.sentences.forEach((clip, index) => {
    assert.equal(clip.text, lesson.sentences[index]);
    assert.ok(fs.readFileSync(path.join(root, 'static/class1', clip.src.split('?')[0])).length > 1000, `${clip.text} should have a local audio file`);

    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonSentence(3, ${index}, ${JSON.stringify(clip.text)})`, context);
    assert.equal(audioPlayers.length, 1);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${clip.src}`);
    assert.equal(audioPlayers[0].playCount, 1);
    assert.deepEqual(speechCalls, []);
  });
});

test('lesson 4 sentence buttons play the matching local Persian recordings', () => {
  const lesson = LESSONS.find(item => item.n === 4);
  const audio = practiceAudioIndex[4];
  assert.equal(audio.sentences.length, lesson.sentences.length);
  assert.deepEqual(lesson.sentences, [
    'او با تو اَست.',
    'بابا توت داد.',
    'او آب داد.',
    'او با ما اَست.',
    'او دوست ما بود.',
    'بابا با تو بود.'
  ]);

  const expectedSources = [
    'assets/audio/lesson-04/sentence-01.mp3',
    'assets/audio/lesson-04/sentence-02.mp3',
    'assets/audio/lesson-04/sentence-03.mp3',
    'assets/audio/lesson-04/sentence-04.mp3',
    'assets/audio/lesson-04/sentence-05.mp3?v=lesson-04-bud-sentences-1',
    'assets/audio/lesson-04/sentence-06.mp3?v=lesson-04-bud-sentences-1'
  ];
  audio.sentences.forEach((clip, index) => {
    assert.equal(clip.text, lesson.sentences[index]);
    assert.equal(clip.src, expectedSources[index]);
    assert.ok(fs.readFileSync(path.join(root, 'static/class1', clip.src.split('?')[0])).length > 1000, `${clip.text} should have a local audio file`);

    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonSentence(4, ${index}, ${JSON.stringify(clip.text)})`, context);
    assert.equal(audioPlayers.length, 1);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${clip.src}`);
    assert.equal(audioPlayers[0].playCount, 1);
    assert.deepEqual(speechCalls, []);
  });
});

test('lesson 5 sentence buttons play all seven dedicated recordings', () => {
  const lesson = LESSONS.find(item => item.n === 5);
  const audio = practiceAudioIndex[5];
  const expectedSources = [
    'assets/audio/lesson-05/sentence-01.mp3',
    'assets/audio/lesson-05/sentence-02.mp3',
    'assets/audio/lesson-05/sentence-03.mp3',
    'assets/audio/lesson-05/sentence-04.mp3',
    'assets/audio/lesson-05/sentence-05.mp3',
    'assets/audio/lesson-05/sentence-06.mp3',
    'assets/audio/lesson-05/sentence-07.mp3'
  ];

  assert.deepEqual(lesson.sentences, [
    'باران آمَد.',
    'بابا نان داد.',
    'مادَر نان داد.',
    'نان دَر تَنور اَست.',
    'ماست سَرد اَست.',
    'بابا با مادَر اَست.',
    'باران، نَم‌نَم، می‌بارید.'
  ]);
  assert.equal(audio.sentences.length, lesson.sentences.length);
  assert.deepEqual(audio.sentences.map(clip => clip.src), expectedSources);

  audio.sentences.forEach((clip, index) => {
    assert.equal(clip.text, lesson.sentences[index]);
    assert.ok(fs.readFileSync(path.join(root, 'static/class1', clip.src)).length > 1000, `${clip.text} should have a local audio file`);
    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonSentence(5, ${index}, ${JSON.stringify(clip.text)})`, context);
    assert.equal(audioPlayers.length, 1);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${clip.src}`);
    assert.equal(audioPlayers[0].playCount, 1);
    assert.deepEqual(speechCalls, []);
  });
});

test('lesson 6 plays all fifteen remaining dedicated sentence recordings', () => {
  const lesson = LESSONS.find(item => item.n === 6);
  const audio = practiceAudioIndex[6];
  const expectedSources = [
    'assets/audio/lesson-06/sentence-01.mp3',
    'assets/audio/lesson-06/sentence-02.mp3?v=lesson-06-est-separated-2',
    'assets/audio/lesson-06/sentence-03.mp3?v=lesson-06-est-separated-2',
    'assets/audio/lesson-06/sentence-04.mp3',
    'assets/audio/lesson-06/sentence-05.mp3',
    'assets/audio/lesson-06/sentence-06.mp3',
    'assets/audio/lesson-06/sentence-07.mp3?v=lesson-06-added-sentences-2',
    'assets/audio/lesson-06/sentence-08.mp3?v=lesson-06-sentence-08-volume-2',
    'assets/audio/lesson-06/sentence-09.mp3?v=lesson-06-added-sentences-2',
    'assets/audio/lesson-06/sentence-10.mp3?v=lesson-06-added-sentences-2',
    'assets/audio/lesson-06/sentence-11.mp3?v=lesson-06-added-sentences-2',
    'assets/audio/lesson-06/sentence-12.mp3?v=lesson-06-voiceover-2',
    'assets/audio/lesson-06/sentence-13.mp3?v=lesson-06-voiceover-2',
    'assets/audio/lesson-06/sentence-14.mp3?v=lesson-06-voiceover-2',
    'assets/audio/lesson-06/sentence-15.mp3?v=lesson-06-voiceover-2'
  ];
  const newSentences = [
    'ساناز با سوزَن دامَن می‌دوزَد.',
    'اَمیر میز می‌سازَد.',
    'دیروز باران می‌بارید.',
    'آن سیب زیبا اَست.'
  ];
  const removedSentences = [
    'اَمیر دَر بازی سوت زَد.',
    'زَمین سَرسَبز اَست.'
  ];

  assert.deepEqual(lesson.sentences.slice(-newSentences.length), newSentences);
  assert.ok(removedSentences.every(sentence => !lesson.sentences.includes(sentence)), 'removed lesson-6 sentences should not be displayed');
  assert.ok(removedSentences.every(sentence => !audio.sentences.some(clip => clip.text === sentence)), 'removed sentence voiceovers should not be mapped');
  for (const filename of ['sentence-16.mp3', 'sentence-17.mp3']) {
    assert.equal(fs.existsSync(path.join(root, 'static/class1/assets/audio/lesson-06', filename)), false, `${filename} voiceover should be deleted`);
  }
  assert.ok(lesson.sentences.every(sentence => sentence.endsWith('.')), 'every lesson-6 sentence should end in a period');
  assert.equal(audio.sentences.length, expectedSources.length, 'every lesson-6 sentence should have a local recording');
  assert.deepEqual(audio.sentences.map(clip => clip.src), expectedSources);

  audio.sentences.forEach((clip, index) => {
    assert.equal(clip.text, lesson.sentences[index]);
    const audioFile = fs.readFileSync(path.join(root, 'static/class1', clip.src.split('?')[0]));
    assert.ok(audioFile.length > 1000, `${clip.text} should have a local audio file`);
    if (index >= 6) {
      let frameOffset = 0;
      if (audioFile.toString('ascii', 0, 3) === 'ID3') {
        const tagSize = ((audioFile[6] & 0x7f) << 21)
          | ((audioFile[7] & 0x7f) << 14)
          | ((audioFile[8] & 0x7f) << 7)
          | (audioFile[9] & 0x7f);
        frameOffset = 10 + tagSize;
      }
      assert.equal(audioFile[frameOffset], 0xff, `${clip.text} should start with an MP3 frame`);
      assert.equal(audioFile[frameOffset + 1] & 0xe0, 0xe0, `${clip.text} should have a valid MP3 frame`);
    }
    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonSentence(6, ${index}, ${JSON.stringify(clip.text)})`, context);
    assert.equal(audioPlayers.length, 1);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${clip.src}`);
    assert.equal(audioPlayers[0].playCount, 1);
    assert.deepEqual(speechCalls, []);
  });

});

test('lesson 7 plays all nine sentences from their matching local recordings', () => {
  const lesson = LESSONS.find(item => item.n === 7);
  const audio = practiceAudioIndex[7];
  const expectedSentences = [
    'شَب اَست.',
    'مادَرم شام داد.',
    'اِمروز دیر بِه دَبِستان رِسیدَم.',
    'سِتارِه دَر آسِمان می‌تابَد.',
    'اِسمِ بَرادَرِ آزادِه، اَمین اَست.',
    'او اَز مَدرِسه زود آمَد.',
    'مَن نامِه‌ای بِه سِتارِه دادَم.',
    'ایرانِ ما با سَربازِ ایرانی، آباد اَست.',
    'بِه روزِ مادَر، سِه روز ماندِه اَست.'
  ];
  const expectedSources = [
    'assets/audio/lesson-07/sentence-01.mp3',
    'assets/audio/lesson-07/sentence-02.mp3?v=lesson-07-mother-sham-1',
    'assets/audio/lesson-07/sentence-06.mp3',
    'assets/audio/lesson-07/sentence-07.mp3',
    'assets/audio/lesson-07/sentence-08.mp3',
    'assets/audio/lesson-07/sentence-09.mp3',
    'assets/audio/lesson-07/sentence-10.mp3',
    'assets/audio/lesson-07/sentence-11.mp3',
    'assets/audio/lesson-07/sentence-12.mp3'
  ];
  const removedSentences = [
    'ما دَر شَهر هَستیم.',
    'ماهی دَر آب اَست.',
    'هَوا سَرد اَست.',
    'مادَر شام داد.'
  ];

  assert.deepEqual(lesson.sentences, expectedSentences);
  assert.ok(removedSentences.every(sentence => !lesson.sentences.includes(sentence)));
  assert.deepEqual(audio.sentences.map(clip => clip.text), expectedSentences);
  assert.deepEqual(audio.sentences.map(clip => clip.src), expectedSources);
  assert.equal(fs.existsSync(path.join(assets, 'audio/lesson-07/sentence-03.mp3')), false);
  assert.equal(fs.existsSync(path.join(assets, 'audio/lesson-07/sentence-04.mp3')), false);
  assert.equal(fs.existsSync(path.join(assets, 'audio/lesson-07/sentence-05.mp3')), false);

  audio.sentences.forEach((clip, index) => {
    const audioFile = fs.readFileSync(path.join(root, 'static/class1', clip.src.split('?')[0]));
    assert.ok(audioFile.length > 1000, `${clip.text} should have a local audio file`);
    let frameOffset = 0;
    if (audioFile.toString('ascii', 0, 3) === 'ID3') {
      const tagSize = ((audioFile[6] & 0x7f) << 21)
        | ((audioFile[7] & 0x7f) << 14)
        | ((audioFile[8] & 0x7f) << 7)
        | (audioFile[9] & 0x7f);
      frameOffset = 10 + tagSize;
    }
    assert.equal(audioFile[frameOffset], 0xff, `${clip.text} should start with an MP3 frame`);
    assert.equal(audioFile[frameOffset + 1] & 0xe0, 0xe0, `${clip.text} should have a valid MP3 frame`);

    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonSentence(7, ${index}, ${JSON.stringify(clip.text)})`, context);
    assert.equal(audioPlayers.length, 1);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${clip.src}`);
    assert.equal(audioPlayers[0].playCount, 1);
    assert.equal(audioPlayers[0].playbackRate, 0.72);
    assert.deepEqual(speechCalls, []);
  });
});

test('lessons without local sentence clips retain the browser speech fallback', () => {
  const { context, audioPlayers, speechCalls } = createLessonAudioContext();
  vm.runInContext('playLessonSentence(8, 0, "دیوار را دیدم.")', context);

  assert.equal(audioPlayers.length, 0);
  assert.deepEqual(speechCalls, [{ text: 'دیوار را دیدم.', rate: 0.72 }]);
});

test('lesson pages keep sign cards silent while sentence practice uses local audio', () => {
  const lessonHtml = fs.readFileSync(path.join(root, 'static/class1/lesson.html'), 'utf8');
  const lettersHtml = fs.readFileSync(path.join(root, 'static/class1/letters.html'), 'utf8');
  const appSource = fs.readFileSync(path.join(assets, 'js/app.js'), 'utf8');

  assert.ok(lessonHtml.includes('assets/js/lessons.js?v=lesson-07-content-6-added-reading-sentences'));
  assert.ok(lessonHtml.includes('assets/js/lesson-word-audio.js?v=lesson-07-word-audio-5-selected-sample-voice'));
  assert.ok(lessonHtml.includes('assets/js/lesson-practice-audio.js?v=lesson-07-sentence-voiceover-5-new-sentences'));
  assert.ok(lessonHtml.includes('assets/js/lesson-app.js?v=lesson-07-target-heh-highlight-2'));
  assert.ok(lessonHtml.includes('assets/css/style.css?v=class1-lesson-word-hint-spacing-1-mj-faraz-1-readability-2-lalezar-ui-1-persian-joining-1-homepage-lalezar-1-messages-lalezar-3-section-pages-1-lesson-zoom-tip-1-lesson-fonts-2-game-ui-lalezar-all-messages-lalezar-1-word-drip-game-1-iransans-zoom-tip-text-only-1-drip-tile-mobile-size-1-word-drip-close-x-1-zoom-tip-one-line-1-picture-word-game-1'));
  assert.ok(lessonHtml.includes('با کلیک روی هر کلمه صدای آن را بشنوید'));
  assert.ok(lessonHtml.indexOf('id="wordsTitle"') < lessonHtml.indexOf('با کلیک روی هر کلمه صدای آن را بشنوید'));
  assert.ok(lessonHtml.indexOf('با کلیک روی هر کلمه صدای آن را بشنوید') < lessonHtml.indexOf('id="lessonWords"'));
  assert.ok(!lessonHtml.includes('روی هر نشانه بزنید تا صدا را بشنوید'));
  assert.ok(lessonAppSource.includes('<div class="letter-tile'));
  assert.ok(!lessonAppSource.includes('playLessonSign'));
  assert.ok(!lessonAppSource.includes('data-sign-index'));
  assert.ok(lessonAppSource.includes('playLessonSentence(n, i, lesson.sentences[i])'));

  assert.ok(!lettersHtml.includes('روی هر نشانه بزنید تا صدای آن را بشنوید'));
  assert.ok(!lettersHtml.includes('برای شنیدن، کلیک کنید'));
  assert.ok(lettersHtml.includes('app.js?v=class1-course-lock-3-number-learning-lock'));
  assert.ok(!appSource.includes('speakLetters'));
  assert.ok(appSource.includes('speakExampleWords'));
});

test('lesson 3 maps every word to a dedicated recording and preserves its sentence audio', () => {
  const lesson = LESSONS.find(item => item.n === 3);
  const audio = audioIndex[3];
  const sharedAudioPath = path.join(assets, 'audio/lesson-03-words.wav');
  const sentenceAudio = practiceAudioIndex[3]?.sentences || [];

  assert.deepEqual(lesson.words, ['بادام', 'سَبَد', 'آدَم', 'سام', 'اَسباب', 'داس', 'اَسَد', 'آدامس']);
  assert.ok(!lesson.words.includes('ماما'));
  assert.equal(fs.existsSync(path.join(assets, 'audio/lesson-03/word-06.mp3')), false, 'the removed ماما recording should not remain');
  assert.doesNotMatch(JSON.stringify(lesson), /اسم/);
  assert.notEqual(audio.silent, true);
  assert.equal(audio.silentWords, undefined, 'all lesson 3 words should have audio');
  assert.equal(audio.src, undefined);
  assert.equal(audio.segments, undefined);
  assert.equal(fs.existsSync(sharedAudioPath), false, 'lesson 3 should use standalone word recordings');
  assert.deepEqual(Object.entries(audio.wordOverrides).map(([index, override]) => [index, override.word, override.src]), [
    ['0', 'بادام', 'assets/audio/lesson-03/word-01.mp3?v=lesson-03-words-voice-1'],
    ['1', 'سَبَد', 'assets/audio/lesson-03/word-02.mp3?v=lesson-03-fa-pronunciation-5'],
    ['2', 'آدَم', 'assets/audio/lesson-03/word-03.mp3?v=lesson-03-words-voice-1'],
    ['3', 'سام', 'assets/audio/lesson-03/word-05.mp3?v=lesson-03-fa-pronunciation-5'],
    ['4', 'اَسباب', 'assets/audio/lesson-03/word-07.mp3?v=lesson-03-word-volume-boost-1'],
    ['5', 'داس', 'assets/audio/lesson-03/word-08.mp3?v=lesson-03-added-words-1'],
    ['6', 'اَسَد', 'assets/audio/lesson-03/word-09.mp3?v=lesson-03-word-volume-boost-1'],
    ['7', 'آدامس', 'assets/audio/lesson-03/word-10.mp3?v=lesson-03-adamas-voice-2']
  ]);
  assert.equal(fs.existsSync(path.join(assets, 'audio/lesson-03/word-10.mp3')), true, 'آدامس should have its dedicated recording');
  assert.equal(sentenceAudio.length, lesson.sentences.length, 'sentence recordings should remain available');

  for (const [wordIndex, override] of Object.entries(audio.wordOverrides)) {
    assert.equal(override.word, lesson.words[Number(wordIndex)]);
    const filePath = path.join(root, 'static/class1', override.src.split('?')[0]);
    assert.ok(fs.existsSync(filePath), `${override.word} recording should exist`);
  }

  for (const clip of sentenceAudio) {
    const filePath = path.join(root, 'static/class1', clip.src.split('?')[0]);
    assert.ok(fs.existsSync(filePath), `${clip.text} sentence audio should remain`);
  }
});

test('lesson 4 removes two word chips and boosts the requested word recordings', () => {
  const lesson = LESSONS.find(item => item.n === 4);
  const audio = audioIndex[4];
  const expectedWords = ['تاب', 'توت', 'ماست', 'دَست', 'دوست', 'دود', 'اَست', 'سود', 'بَست', 'بود'];
  const sourceWordIndexes = [0, 1, 4, 5, 6, 7, 8, 9, 10, 11];
  const boostedSourceWordIndexes = new Set([0, 1, 5, 6, 8, 9, 10]);
  const sharedWav = fs.readFileSync(path.join(root, 'static/class1/assets/audio/lesson-04-words.wav'));
  const sharedDataStart = sharedWav.indexOf(Buffer.from('data')) + 8;
  const sharedSampleRate = sharedWav.readUInt32LE(24);
  const sharedSegments = [[0, 0.58], [0.83, 1.42], [1.67, 2.2], [2.45, 3.02], [3.27, 4.03], [4.28, 4.81], [5.06, 5.57], [5.82, 6.47], [6.72, 7.21], [7.46, 7.92], [8.17, 8.71]];

  assert.deepEqual(lesson.words, expectedWords);
  assert.ok(lesson.sentences.includes('او با تو اَست.'), 'sentence practice should remain unchanged');
  assert.deepEqual(Object.keys(audio.wordOverrides), expectedWords.map((_, index) => String(index)));
  assert.deepEqual(Object.values(audio.wordOverrides).map(override => override.word), expectedWords);
  for (const removedWord of ['آداب', 'او', 'بو', 'تا', 'دوتا', 'تو', 'مو']) {
    assert.ok(!lesson.words.includes(removedWord), `${removedWord} should be removed from lesson 4 words`);
    assert.ok(!Object.values(audio.wordOverrides).some(override => override.word === removedWord), `${removedWord} should not have a lesson-4 word-audio mapping`);
  }

  for (const [index, word] of expectedWords.entries()) {
    const sourceWordIndex = sourceWordIndexes[index];
    const sourceFileNumber = sourceWordIndex + 1;
    const isBoosted = boostedSourceWordIndexes.has(sourceWordIndex);
    const version = isBoosted ? '?v=lesson-04-volume-boost-1' : '';
    const override = audio.wordOverrides[index];
    assert.equal(override.src, `assets/audio/lesson-04/word-${String(sourceFileNumber).padStart(2, '0')}.wav${version}`);
    const wav = fs.readFileSync(path.join(root, 'static/class1', override.src.split('?')[0]));
    const dataChunk = wav.indexOf(Buffer.from('data'));
    assert.ok(dataChunk >= 36, `${word} should have a valid WAV data chunk`);
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
    const dataStart = dataChunk + 8;
    const channels = wav.readUInt16LE(22);
    const sampleRate = wav.readUInt32LE(24);
    const sampleWidth = wav.readUInt16LE(34) / 8;
    const dataLength = wav.readUInt32LE(dataChunk + 4);
    const frameCount = dataLength / (channels * sampleWidth);
    const duration = frameCount / sampleRate;
    assert.equal(channels, 1, `${word} should be mono`);
    assert.equal(sampleWidth, 2, `${word} should use 16-bit PCM`);
    assert.ok(duration > 0.25 && duration < 2, `${word} should be a short standalone clip`);

    const clipPcm = wav.subarray(dataStart, dataStart + dataLength);
    let speechPcm = clipPcm;
    if (sourceWordIndex < sharedSegments.length) {
      const [start, end] = sharedSegments[sourceWordIndex];
      const startFrame = Math.round(start * sharedSampleRate);
      const endFrame = Math.round(end * sharedSampleRate);
      const expectedPcm = sharedWav.subarray(sharedDataStart + startFrame * 2, sharedDataStart + endFrame * 2);
      speechPcm = clipPcm.subarray(0, expectedPcm.length);
      if (isBoosted) {
        let sourceSquareSum = 0;
        let boostedSquareSum = 0;
        let boostedPeak = 0;
        const samples = expectedPcm.length / 2;
        for (let frame = 0; frame < samples; frame += 1) {
          const sourceValue = expectedPcm.readInt16LE(frame * 2);
          const boostedValue = speechPcm.readInt16LE(frame * 2);
          sourceSquareSum += sourceValue * sourceValue;
          boostedSquareSum += boostedValue * boostedValue;
          boostedPeak = Math.max(boostedPeak, Math.abs(boostedValue));
        }
        const sourceRms = Math.sqrt(sourceSquareSum / samples);
        const boostedRms = Math.sqrt(boostedSquareSum / samples);
        assert.ok(boostedRms > sourceRms * 3, `${word} should be substantially louder than its original sample`);
        assert.ok(boostedRms >= 2500 && boostedRms <= 2700, `${word} should be normalized near -22 dBFS without clipping`);
        assert.ok(boostedPeak <= 30000, `${word} should retain peak headroom`);
      } else {
        assert.deepEqual(speechPcm, expectedPcm, `${word}'s original speech samples should remain unchanged`);
      }
      const silence = clipPcm.subarray(expectedPcm.length);
      assert.equal(silence.length, Math.round(0.25 * sampleRate) * 2, `${word} should have isolated trailing silence`);
      assert.ok(silence.every(sample => sample === 0), `${word} should not include any following word`);
    }

    let squareSum = 0;
    const samples = speechPcm.length / 2;
    for (let frame = 0; frame < samples; frame += 1) {
      const value = speechPcm.readInt16LE(frame * 2);
      squareSum += value * value;
    }
    assert.ok(Math.sqrt(squareSum / samples) > 100, `${word} should contain audible speech`);
  }
});

test('clicking every lesson 4 word plays only its standalone file', () => {
  const lesson = LESSONS.find(item => item.n === 4);
  const overrides = audioIndex[4].wordOverrides;

  lesson.words.forEach((word, wordIndex) => {
    const override = overrides[wordIndex];
    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonWord(4, ${wordIndex}, ${JSON.stringify(word)})`, context);

    assert.equal(audioPlayers.length, 1);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${override.src}`);
    assert.equal(audioPlayers[0].currentTime, 0);
    assert.equal(audioPlayers[0].playCount, 1);
    assert.equal(audioPlayers[0].paused, false);
    assert.equal(audioPlayers[0].listeners.get('seeked')?.size || 0, 0);
    assert.deepEqual(speechCalls, []);
  });
});

test('lesson 5 has an isolated standalone recording for every displayed word', () => {
  const lesson = LESSONS.find(item => item.n === 5);
  const audio = audioIndex[5];
  const overrides = audio.wordOverrides;
  const expectedWords = ['نان', 'باران', 'نور', 'آرام', 'مَرد', 'مادَر', 'مَردم', 'نَرم', 'سَرد', 'دانا', 'دور', 'اَنار', 'تابان', 'نام', 'دَرمان'];
  const sourceFiles = [1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 19];

  assert.deepEqual(lesson.words, expectedWords);
  assert.ok(!lesson.words.includes('نانوا'), 'نانوا should be removed from lesson 5 word chips');
  assert.ok(!Object.values(overrides).some(override => override.word === 'نانوا'), 'نانوا should not keep a standalone word-audio mapping');
  assert.equal(fs.existsSync(path.join(assets, 'audio/lesson-05/word-15.wav')), false, 'the standalone نانوا audio file should be removed');
  assert.equal(fs.existsSync(path.join(assets, 'audio/lesson-05/word-17.wav')), false, 'the removed بار audio should not remain');
  assert.equal(fs.existsSync(path.join(assets, 'audio/lesson-05/word-18.wav')), false, 'the removed دار audio should not remain');
  assert.equal(audio.src, undefined, 'lesson 5 should no longer play from the shared words recording');
  assert.equal(audio.segments, undefined, 'lesson 5 should not seek through shared word ranges');
  assert.deepEqual(Object.keys(overrides), expectedWords.map((_, index) => String(index)));
  assert.deepEqual(Object.values(overrides).map(override => override.word), expectedWords);
  assert.ok(!lesson.words.includes('تنور'), 'تنور should be removed from lesson 5 word chips');
  assert.ok(!Object.values(overrides).some(override => override.word === 'تنور'), 'تنور should not keep a standalone word-audio mapping');
  assert.equal(fs.existsSync(path.join(assets, 'audio/lesson-05/word-03.wav')), false, 'the standalone تنور audio file should be removed');
  assert.ok(lesson.sentences.includes('نان دَر تَنور اَست.'), 'the sentence practice that contains تنور should stay');

  for (const [wordIndex, override] of Object.entries(overrides)) {
    assert.equal(lesson.words[Number(wordIndex)], override.word);
    const cacheVersion = override.word === 'دَرمان' ? '?v=lesson-05-word-19-volume-1' : '';
    const expectedSource = `assets/audio/lesson-05/word-${String(sourceFiles[Number(wordIndex)]).padStart(2, '0')}.wav${cacheVersion}`;
    assert.equal(override.src, expectedSource);
    const wavPath = override.src.split('?')[0];
    const wav = fs.readFileSync(path.join(root, 'static/class1', wavPath));
    const dataChunk = wav.indexOf(Buffer.from('data'));
    assert.ok(dataChunk >= 36, `${override.word} should have a valid WAV data chunk`);
    const sampleRate = wav.readUInt32LE(24);
    const frameCount = wav.readUInt32LE(dataChunk + 4) / 2;
    const dataStart = dataChunk + 8;
    assert.equal(sampleRate, 44100);
    assert.equal(wav.readUInt16LE(22), 1, `${override.word} should be mono`);
    assert.equal(wav.readUInt16LE(34), 16, `${override.word} should use 16-bit PCM`);
    let squareSum = 0;
    for (let frame = 0; frame < frameCount; frame += 1) {
      const sample = wav.readInt16LE(dataStart + frame * 2);
      squareSum += sample * sample;
    }
    assert.ok(frameCount / sampleRate > 0.25, `${override.word} should have a clear standalone recording`);
    assert.ok(frameCount / sampleRate < 2, `${override.word} clip should contain only one word`);
    assert.ok(Math.sqrt(squareSum / frameCount) > 100, `${override.word} recording should contain audible speech`);
    if (override.word === 'دَرمان') {
      assert.ok(Math.sqrt(squareSum / frameCount) > 2500, 'دَرمان should be normalized to a clearly audible level');
    }

    if (sourceFiles[Number(wordIndex)] <= 16) {
      const trailingSilenceFrames = Math.round(sampleRate * 0.2);
      for (let frame = frameCount - trailingSilenceFrames; frame < frameCount; frame += 1) {
        assert.equal(wav.readInt16LE(dataStart + frame * 2), 0, `${override.word} should end cleanly before any following word`);
      }
    }
  }
});

test('clicking every lesson 5 word starts only its matching standalone file', () => {
  const lesson = LESSONS.find(item => item.n === 5);
  const audio = audioIndex[5];

  lesson.words.forEach((word, wordIndex) => {
    const override = audio.wordOverrides[wordIndex];
    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonWord(5, ${wordIndex}, ${JSON.stringify(word)})`, context);

    assert.equal(audioPlayers.length, 1, `${word} should use a standalone audio file`);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${override.src}`);
    assert.equal(audioPlayers[0].currentTime, 0, `${word} should start at the beginning of its own clip`);
    assert.equal(audioPlayers[0].playCount, 1);
    assert.equal(audioPlayers[0].paused, false);
    assert.equal(audioPlayers[0].listeners.get('seeked')?.size || 0, 0, `${word} should not seek through shared audio`);
    assert.deepEqual(speechCalls, []);
  });
});

test('lesson 6 keeps standalone audio for its remaining and newly added words', () => {
  const lesson = LESSONS.find(item => item.n === 6);
  const lessonAudio = audioIndex[6];
  const overrides = lessonAudio.wordOverrides;
  const removedWords = ['یار', 'دنیا', 'زیارَت', 'زیاد', 'زیر', 'ریز', 'مَتین', 'آواز', 'ارزان'];
  const removedAudioFiles = ['word-02.wav', 'word-03.wav', 'word-06.wav', 'word-07.wav', 'word-12.wav', 'word-13.wav', 'word-16.wav', 'word-17.wav', 'word-46.wav'];
  const expectedAudioFileNames = [
    'word-01.wav', 'word-04.wav', 'word-05.wav', 'word-08.wav', 'word-09.wav', 'word-10.wav', 'word-11.wav', 'word-14.wav', 'word-15.wav',
    'word-18.wav', 'word-19.wav', 'word-20.wav', 'word-21.wav', 'word-22.wav', 'word-23.wav', 'word-24.wav', 'word-25.wav', 'word-26.wav',
    'word-27.wav', 'word-28.wav', 'word-29.wav', 'word-30.wav', 'word-31.wav', 'word-32.wav', 'word-33.wav', 'word-34.wav', 'word-35.wav',
    'word-36.wav', 'word-37.wav', 'word-38.wav', 'word-39.wav', 'word-40.wav', 'word-41.wav', 'word-42.wav', 'word-43.wav', 'word-44.wav',
    'word-45.wav', 'word-47.wav', 'word-48.wav', 'word-49.wav', 'word-50.wav', 'word-51.wav', 'word-52.wav', 'word-53.wav'
  ];

  assert.equal(lessonAudio.silent, undefined);
  assert.equal(lessonAudio.src, undefined, 'lesson 6 should not depend on seeking through a shared track');
  assert.equal(lessonAudio.segments, undefined, 'standalone clips should remove mobile seek timing issues');
  assert.deepEqual(lessonAudio.wordLabels, lesson.words);
  assert.deepEqual(Object.keys(overrides), lesson.words.map((_, index) => String(index)));
  assert.deepEqual(lesson.words.map((_, index) => path.basename(overrides[index].src.split('?')[0])), expectedAudioFileNames);
  for (const word of removedWords) {
    assert.ok(!lesson.words.includes(word), `${word} should be removed from lesson 6`);
    assert.ok(!lessonAudio.wordLabels.includes(word), `${word} should have no word-audio label`);
    assert.ok(!Object.values(overrides).some(override => override.word === word), `${word} should have no word-audio override`);
  }
  for (const audioFile of removedAudioFiles) {
    assert.ok(!fs.existsSync(path.join(root, 'static/class1/assets/audio/lesson-06', audioFile)), `${audioFile} should be deleted`);
  }
  assert.ok(!Object.values(overrides).some(override => override.word === 'آواز'), 'آواز should not have a lesson-word audio mapping');
  assert.equal(practiceAudioIndex[6].sentences.length, lesson.sentences.length, 'all sentence recordings should remain available');
  assert.deepEqual(practiceAudioIndex[6].sentences.map(clip => clip.text), lesson.sentences);

  const preloadHarness = createLessonAudioContext();
  vm.runInContext('preloadLessonWordTrack(6)', preloadHarness.context);
  assert.equal(preloadHarness.audioPlayers.length, 0, 'lesson 6 should not create a shared seek-based player');

  lesson.words.forEach((word, wordIndex) => {
    const override = overrides[wordIndex];
    const audioVersion = wordIndex >= 30 ? 'lesson-06-added-words-1' : 'lesson-06-standalone-2';
    const expectedSrc = `assets/audio/lesson-06/${expectedAudioFileNames[wordIndex]}?v=${audioVersion}`;
    assert.equal(override.word, word, `${word} should map to its displayed word index`);
    assert.equal(override.src, expectedSrc);

    const wav = fs.readFileSync(path.join(root, 'static/class1', expectedSrc.split('?')[0]));
    const dataChunk = wav.indexOf(Buffer.from('data'));
    assert.ok(dataChunk >= 36, `${word} should have a valid WAV data chunk`);
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
    const sampleRate = wav.readUInt32LE(24);
    const frameCount = wav.readUInt32LE(dataChunk + 4) / 2;
    const duration = frameCount / sampleRate;
    assert.equal(sampleRate, 44100, `${word} should use a standard mobile-friendly sample rate`);
    assert.equal(wav.readUInt16LE(22), 1, `${word} should be mono`);
    assert.equal(wav.readUInt16LE(34), 16, `${word} should use 16-bit PCM`);
    assert.ok(duration > 0.18 && duration < 2, `${word} should contain only one brief word clip`);

    let squareSum = 0;
    for (let frame = 0; frame < frameCount; frame += 1) {
      const value = wav.readInt16LE(dataChunk + 8 + frame * 2);
      squareSum += value * value;
    }
    assert.ok(Math.sqrt(squareSum / frameCount) > 100, `${word} should contain audible speech, not silence`);

    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonWord(6, ${wordIndex}, ${JSON.stringify(word)})`, context);
    assert.equal(audioPlayers.length, 1, `${word} should use exactly one audio file`);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${expectedSrc}`);
    assert.equal(audioPlayers[0].currentTime, 0, `${word} should start at its own file beginning, without seeking`);
    assert.equal(audioPlayers[0].playbackRate, 0.8, `${word} should keep the existing lesson-word playback rate`);
    assert.equal(audioPlayers[0].playCount, 1, `${word} should request playback once`);
    assert.equal(audioPlayers[0].listeners.get('seeked')?.size || 0, 0, `${word} should not depend on mobile seek events`);
    assert.deepEqual(speechCalls, [], `${word} should use its exact local clip without a TTS fallback`);
  });
});

test('lesson 6 keeps the generic word-audio hint now that recordings are available', () => {
  const lesson = LESSONS.find(item => item.n === 6);
  const wordAudioHint = { hidden: false };
  const document = {
    title: '',
    readyState: 'loading',
    addEventListener() {},
    querySelector(selector) { return selector === '.lesson-word-audio-hint' ? wordAudioHint : null; }
  };
  const context = vm.createContext({
    LESSONS,
    LESSON_PARTS: [{ id: lesson.part, title: 'بخش نخست' }],
    LESSON_WORD_AUDIO: audioIndex,
    URLSearchParams,
    location: { search: '?n=6' },
    document,
    $: selector => document.querySelector(selector),
    appState: {},
    faNum: value => String(value),
    escapeHtml: value => String(value)
  });
  vm.runInContext(lessonAppSource, context, { filename: 'lesson-app.js' });
  vm.runInContext('initLessonPage()', context);

  assert.equal(wordAudioHint.hidden, false);
});

test('lesson 7 removes audio for deleted words and keeps standalone recordings for the rest', () => {
  const lesson = LESSONS.find(item => item.n === 7);
  const lessonAudio = audioIndex[7];
  const overrides = lessonAudio.wordOverrides;
  const sourceRecordingNumbers = [1, 2, 3, 4, 6, 9, 10, 11, 12, 15, 16, 18, 19, 20, 22, 55, 28, 29, 30, 32, 34, 54, 36, 37, 38, 39, 40, 41, 53, 43, 51, 52];
  const removedWords = [
    'مهرَبان', 'هَسته', 'نوش', 'اِنسان', 'اِدارِه', 'آمادِه', 'ریزِه', 'روزنامِه',
    'ناهار', 'هَشت', 'هَوا', 'مِهر', 'هوش'
  ];
  const removedAudioFiles = [
    'word-05.wav', 'word-07.wav', 'word-08.wav', 'word-13.wav', 'word-14.wav', 'word-17.wav',
    'word-21.wav', 'word-23.wav', 'word-24.wav', 'word-25.wav', 'word-26.wav', 'word-27.wav',
    'word-31.wav', 'word-33.wav', 'word-35.wav', 'word-42.wav', 'word-44.wav', 'word-45.wav',
    'word-46.wav', 'word-47.wav', 'word-48.wav', 'word-49.wav', 'word-50.wav'
  ];

  assert.equal(lessonAudio.src, undefined, 'lesson 7 should not retain a shared track containing removed words');
  assert.equal(lessonAudio.segments, undefined, 'lesson 7 should not have fallback segments for removed words');
  assert.deepEqual(Object.keys(overrides), lesson.words.map((_, index) => String(index)));
  assert.deepEqual(Object.values(overrides).map(({ word }) => word), lesson.words);
  assert.deepEqual(
    Object.values(overrides).map(({ src }) => path.basename(src)),
    sourceRecordingNumbers.map(number => `word-${String(number).padStart(2, '0')}.wav`)
  );

  for (const removedWord of removedWords) {
    assert.ok(!lesson.words.includes(removedWord), `${removedWord} should not be displayed`);
    assert.ok(!Object.values(overrides).some(({ word }) => word === removedWord), `${removedWord} should not have an audio mapping`);
  }
  for (const filename of removedAudioFiles) {
    assert.equal(fs.existsSync(path.join(assets, 'audio/lesson-07', filename)), false, `${filename} should be deleted`);
  }

  lesson.words.forEach((word, wordIndex) => {
    const expectedSrc = `assets/audio/lesson-07/word-${String(sourceRecordingNumbers[wordIndex]).padStart(2, '0')}.wav`;
    assert.equal(overrides[wordIndex].word, word);
    assert.equal(overrides[wordIndex].src, expectedSrc);
    const recording = fs.readFileSync(path.join(root, 'static/class1', expectedSrc));
    assert.ok(recording.length > 1000, `${word} should have a non-empty standalone recording`);
    assert.equal(recording.toString('ascii', 0, 4), 'RIFF');
    assert.equal(recording.toString('ascii', 8, 12), 'WAVE');
  });
});

test('clicking every lesson 7 word plays only its matching standalone file', () => {
  const lesson = LESSONS.find(item => item.n === 7);
  const overrides = audioIndex[7].wordOverrides;

  lesson.words.forEach((word, wordIndex) => {
    const override = overrides[wordIndex];
    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonWord(7, ${wordIndex}, ${JSON.stringify(word)})`, context);

    assert.equal(audioPlayers.length, 1, `clicking ${word} should use one audio player`);
    const player = audioPlayers[0];
    assert.equal(player.src, `https://school.example/class1/${override.src}`);
    assert.equal(player.currentTime, 0, `${word} should start at the beginning of its own file`);
    assert.equal(player.playCount, 1, `clicking ${word} should start its own recording once`);
    assert.equal(player.paused, false);
    assert.equal(player.listeners.get('seeked')?.size || 0, 0, `${word} must not seek through a shared lesson recording`);
    assert.deepEqual(speechCalls, []);
  });
});

test('lesson 3 plays a dedicated recording for every word without speech fallback', () => {
  const lesson = LESSONS.find(item => item.n === 3);
  const audio = audioIndex[3];

  lesson.words.forEach((word, wordIndex) => {
    const override = audio.wordOverrides[wordIndex];
    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonWord(3, ${wordIndex}, ${JSON.stringify(word)})`, context);

    assert.ok(override, `${word} should have a dedicated recording`);
    assert.equal(audioPlayers.length, 1, `clicking ${word} should start its own recording`);
    const player = audioPlayers[0];
    assert.equal(player.src, `https://school.example/class1/${override.src}`);
    assert.equal(player.currentTime, 0, `${word} should start at the beginning of its file`);
    assert.equal(player.playCount, 1, `${word} should play once`);
    assert.equal(player.playbackRate, 0.8, `${word} should use the class-one word playback rate`);
    assert.equal(player.paused, false);
    assert.equal(player.listeners.get('seeked')?.size || 0, 0, `${word} should not seek through a shared lesson recording`);
    assert.deepEqual(speechCalls, [], `${word} should not fall back to browser speech synthesis`);
  });
});

test('lesson word buttons pass their explicit word index to playback', () => {
  assert.match(lessonAppSource, /data-word-index="\$\{i\}"/);
  assert.match(lessonAppSource, /Number\(chip\.dataset\.wordIndex\)/);
});
