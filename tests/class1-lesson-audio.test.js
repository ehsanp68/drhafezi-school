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
    this.src = '';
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

  get currentTime() {
    return this._currentTime;
  }

  set currentTime(value) {
    // Browsers can expose the target currentTime before the asynchronous seek is complete.
    this._currentTime = value;
  }

  load() {
    this.readyState = 1;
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

test('local word audio is present and has one valid, ordered clip range per lesson word', () => {
  assert.equal(Object.keys(audioIndex).length, 22);

  for (let lessonNumber = 1; lessonNumber <= 22; lessonNumber += 1) {
    const lesson = LESSONS.find(item => item.n === lessonNumber);
    const audio = audioIndex[lessonNumber];
    assert.ok(audio, `lesson ${lessonNumber} should have a local audio entry`);
    assert.equal(audio.segments.length, lesson.words.length, `lesson ${lessonNumber} should map every word`);
    assert.match(audio.src, /^assets\/audio\/(?:words-\d{2}-\d{2}\.mp3|lesson-(?:03|04)-words\.wav)$/);

    const audioPath = path.join(root, 'static/class1', audio.src);
    const bytes = fs.readFileSync(audioPath);
    assert.ok(bytes.length > 1000, `lesson ${lessonNumber} audio file should not be empty`);
    if (audio.src.endsWith('.mp3')) {
      assert.equal(bytes[0], 0xff, `lesson ${lessonNumber} file should begin with an MP3 frame`);
      assert.equal(bytes[1] & 0xe0, 0xe0, `lesson ${lessonNumber} file should contain an MP3 frame`);
    } else {
      assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `lesson ${lessonNumber} file should have a WAV header`);
      assert.equal(bytes.toString('ascii', 8, 12), 'WAVE', `lesson ${lessonNumber} file should be a WAV file`);
    }

    let previousEnd = 0;
    for (const [index, segment] of audio.segments.entries()) {
      assert.equal(segment.length, 2);
      assert.ok(Number.isFinite(segment[0]) && Number.isFinite(segment[1]));
      assert.ok(segment[0] >= previousEnd, `lesson ${lessonNumber} word ${index} must not overlap the preceding clip`);
      assert.ok(segment[1] > segment[0], `lesson ${lessonNumber} word ${index} must have a positive duration`);
      previousEnd = segment[1];
    }

    for (const [wordIndex, override] of Object.entries(audio.wordOverrides || {})) {
      assert.equal(override.word, lesson.words[Number(wordIndex)], `lesson ${lessonNumber} override must name the displayed word`);
      const overrideBytes = fs.readFileSync(path.join(root, 'static/class1', override.src));
      assert.equal(overrideBytes.toString('ascii', 0, 4), 'RIFF');
      assert.equal(overrideBytes.toString('ascii', 8, 12), 'WAVE');
    }
  }
});

test('lesson 1 has a local audio clip for every taught sign and sentence', () => {
  const lesson = LESSONS.find(item => item.n === 1);
  const audio = practiceAudioIndex[1];

  assert.ok(audio, 'lesson 1 should have a local practice-audio entry');
  assert.equal(audio.signs.length, lesson.letters.length);
  assert.equal(audio.sentences.length, lesson.sentences.length);
  assert.equal(lesson.letters[1].ex, 'اسب و ابر', 'the displayed example for ا should match its short-a sound');

  audio.signs.forEach((clip, index) => {
    const letter = lesson.letters[index];
    const expectedText = index === 1
      ? 'اَ، مثل اسب، مثل ابر.'
      : index === 2
        ? 'بِ مِثْل بابا.'
        : `${letter.g}، مثل ${letter.ex}.`;
    const audioVersion = index === 1 ? '?v=3' : index === 2 ? '?v=13' : '';
    const expectedSrc = `assets/audio/lesson-01/sign-${String(index + 1).padStart(2, '0')}.mp3${audioVersion}`;
    assert.equal(clip.text, expectedText);
    assert.equal(clip.src, expectedSrc);
    assert.ok(fs.readFileSync(path.join(root, 'static/class1', clip.src.split('?')[0])).length > 1000, `${clip.text} should have an audio file`);
  });

  audio.sentences.forEach((clip, index) => {
    assert.equal(clip.text, lesson.sentences[index]);
    assert.equal(clip.src, `assets/audio/lesson-01/sentence-${String(index + 1).padStart(2, '0')}.mp3`);
    assert.ok(fs.readFileSync(path.join(root, 'static/class1', clip.src)).length > 1000, `${clip.text} should have an audio file`);
  });
});

test('lesson 2 has a local audio clip for its taught sign and all sentence-building prompts', () => {
  const lesson = LESSONS.find(item => item.n === 2);
  const audio = practiceAudioIndex[2];

  assert.ok(audio, 'lesson 2 should have a local practice-audio entry');
  assert.equal(audio.signs.length, lesson.letters.length);
  assert.equal(audio.sentences.length, lesson.sentences.length);
  assert.equal(audio.signs[0].text, 'دَ، مِثْل داد.');
  assert.equal(audio.signs[0].src, 'assets/audio/lesson-02/sign-01.mp3');
  assert.ok(fs.readFileSync(path.join(root, 'static/class1', audio.signs[0].src)).length > 1000);

  audio.sentences.forEach((clip, index) => {
    assert.equal(clip.text, lesson.sentences[index]);
    assert.equal(clip.src, `assets/audio/lesson-02/sentence-${String(index + 1).padStart(2, '0')}.mp3`);
    assert.ok(fs.readFileSync(path.join(root, 'static/class1', clip.src)).length > 1000, `${clip.text} should have an audio file`);
  });
});

test('lesson 2 sign tap plays its local recording and falls back to speech', () => {
  const clip = practiceAudioIndex[2].signs[0];
  const { context, audioPlayers, speechCalls } = createLessonAudioContext();
  vm.runInContext(`playLessonSign(2, 0, ${JSON.stringify(clip.text)})`, context);

  assert.equal(audioPlayers.length, 1);
  assert.equal(audioPlayers[0].src, `https://school.example/class1/${clip.src}`);
  assert.equal(audioPlayers[0].playCount, 1);
  audioPlayers[0].onerror();
  assert.deepEqual(speechCalls, [{ text: clip.text, rate: 0.72 }]);
});

test('lesson 2 sentence buttons play their dedicated recordings and use speech as a fallback', () => {
  for (const [index, clip] of practiceAudioIndex[2].sentences.entries()) {
    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonSentence(2, ${index}, ${JSON.stringify(clip.text)})`, context);

    assert.equal(audioPlayers.length, 1);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${clip.src}`);
    assert.equal(audioPlayers[0].playCount, 1);
    audioPlayers[0].onerror();
    assert.deepEqual(speechCalls, [{ text: clip.text, rate: 0.78 }]);
  }
});

test('lesson 1 sign taps play their dedicated recordings and use speech as a fallback', () => {
  for (const [index, clip] of practiceAudioIndex[1].signs.entries()) {
    const { context, audioPlayers, speechCalls } = createLessonAudioContext();
    vm.runInContext(`playLessonSign(1, ${index}, ${JSON.stringify(clip.text)})`, context);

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
    assert.deepEqual(speechCalls, [{ text: clip.text, rate: 0.78 }]);
  }
});

test('lessons without local sign or sentence clips retain the browser speech fallback', () => {
  const { context, audioPlayers, speechCalls } = createLessonAudioContext();
  vm.runInContext('playLessonSign(3, 0, "م، مثل بادام")', context);
  vm.runInContext('playLessonSentence(3, 0, "باد آمد.")', context);

  assert.equal(audioPlayers.length, 0);
  assert.deepEqual(speechCalls, [
    { text: 'م، مثل بادام', rate: 0.72 },
    { text: 'باد آمد.', rate: 0.78 }
  ]);
});

test('lesson page routes sign and sentence audio controls through their lesson and item indexes', () => {
  const lessonHtml = fs.readFileSync(path.join(root, 'static/class1/lesson.html'), 'utf8');
  assert.match(lessonHtml, /assets\/js\/lessons\.js\?v=lesson-01-alef-sound-1/);
  assert.match(lessonHtml, /assets\/js\/lesson-practice-audio\.js\?v=lesson-practice-audio-16/);
  assert.match(lessonAppSource, /data-sign-index="\$\{index\}"/);
  assert.match(lessonAppSource, /playLessonSign\(n, Number\(tile\.dataset\.signIndex\), tile\.dataset\.say\)/);
  assert.match(lessonAppSource, /playLessonSentence\(n, i, lesson\.sentences\[i\]\)/);
});

test('lesson 3 audio labels and isolated waveform slots match the displayed word order', () => {
  const lesson = LESSONS.find(item => item.n === 3);
  const audio = audioIndex[3];
  const wav = fs.readFileSync(path.join(root, 'static/class1', audio.src));
  const dataStart = wav.indexOf(Buffer.from('data')) + 8;
  const sampleRate = wav.readUInt32LE(24);
  const sampleCount = wav.readUInt32LE(dataStart - 4) / 2;

  assert.deepEqual(audio.wordLabels, lesson.words);
  assert.ok(dataStart >= 44, 'lesson 3 WAV should include a valid PCM data chunk');
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');

  for (const [index, word] of lesson.words.entries()) {
    const [start, end] = audio.segments[index];
    const startFrame = Math.floor(start * sampleRate);
    const endFrame = Math.ceil(end * sampleRate);
    let squareSum = 0;
    let samples = 0;
    for (let frame = startFrame; frame < endFrame; frame += 1) {
      const value = wav.readInt16LE(dataStart + frame * 2);
      squareSum += value * value;
      samples += 1;
    }
    assert.ok(Math.sqrt(squareSum / samples) > 100, `lesson 3 word ${index + 1} (${word}) should contain audible speech`);
    assert.ok(endFrame <= sampleCount, `lesson 3 word ${index + 1} must stay inside the WAV file`);

    const nextSegment = audio.segments[index + 1];
    if (nextSegment) {
      const gapStart = endFrame;
      const gapEnd = Math.floor(nextSegment[0] * sampleRate);
      for (let frame = gapStart; frame < gapEnd; frame += 1) {
        assert.equal(wav.readInt16LE(dataStart + frame * 2), 0, `word ${index + 1} audio must be isolated from the next word`);
      }
    }
  }
});

test('lesson 4 audio labels and isolated waveform slots match the displayed word order', () => {
  const lesson = LESSONS.find(item => item.n === 4);
  const audio = audioIndex[4];
  const wav = fs.readFileSync(path.join(root, 'static/class1', audio.src));
  const dataStart = wav.indexOf(Buffer.from('data')) + 8;
  const sampleRate = wav.readUInt32LE(24);
  const sampleCount = wav.readUInt32LE(dataStart - 4) / 2;

  assert.equal(audio.src, 'assets/audio/lesson-04-words.wav');
  assert.deepEqual(audio.wordLabels, lesson.words);
  assert.equal(audio.segments.length, lesson.words.length);
  assert.ok(dataStart >= 44);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');

  for (const [index, word] of lesson.words.entries()) {
    const [start, end] = audio.segments[index];
    const startFrame = Math.floor(start * sampleRate);
    const endFrame = Math.ceil(end * sampleRate);
    let squareSum = 0;
    let samples = 0;
    for (let frame = startFrame; frame < endFrame; frame += 1) {
      const value = wav.readInt16LE(dataStart + frame * 2);
      squareSum += value * value;
      samples += 1;
    }
    assert.ok(Math.sqrt(squareSum / samples) > 100, `lesson 4 word ${index + 1} (${word}) should contain speech`);
    assert.ok(endFrame <= sampleCount, `lesson 4 word ${index + 1} should stay inside the WAV file`);

    const nextSegment = audio.segments[index + 1];
    if (nextSegment) {
      const gapEnd = Math.floor(nextSegment[0] * sampleRate);
      for (let frame = endFrame; frame < gapEnd; frame += 1) {
        assert.equal(wav.readInt16LE(dataStart + frame * 2), 0, `lesson 4 word ${index + 1} should be isolated`);
      }
    }
  }
});

test('lesson 5 overrides only بار، دار، درمان with dedicated single-word recordings', () => {
  const lesson = LESSONS.find(item => item.n === 5);
  const audio = audioIndex[5];
  const overrides = audio.wordOverrides;
  const expectedWords = ['بار', 'دار', 'درمان'];

  assert.deepEqual(Object.keys(overrides), ['16', '17', '18']);
  assert.deepEqual(Object.values(overrides).map(override => override.word), expectedWords);

  for (const [wordIndex, override] of Object.entries(overrides)) {
    assert.equal(lesson.words[Number(wordIndex)], override.word);
    const wav = fs.readFileSync(path.join(root, 'static/class1', override.src));
    const dataStart = wav.indexOf(Buffer.from('data')) + 8;
    const sampleRate = wav.readUInt32LE(24);
    const frameCount = wav.readUInt32LE(dataStart - 4) / 2;
    let squareSum = 0;
    for (let frame = 0; frame < frameCount; frame += 1) {
      const sample = wav.readInt16LE(dataStart + frame * 2);
      squareSum += sample * sample;
    }
    assert.ok(frameCount / sampleRate > 0.25, `${override.word} should have a clear standalone recording`);
    assert.ok(Math.sqrt(squareSum / frameCount) > 100, `${override.word} recording should contain audible speech`);
  }
});

test('clicking lesson 5 بار، دار، درمان starts the matching standalone file at the beginning', () => {
  const audio = audioIndex[5];

  for (const [wordIndex, override] of Object.entries(audio.wordOverrides)) {
    const { context, audioPlayers } = createLessonAudioContext();
    vm.runInContext(`playLessonWord(5, ${wordIndex}, ${JSON.stringify(override.word)})`, context);

    assert.equal(audioPlayers.length, 1);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${override.src}`);
    assert.equal(audioPlayers[0].currentTime, 0);
    assert.equal(audioPlayers[0].playCount, 1);
    assert.equal(audioPlayers[0].paused, false);
    assert.equal(audioPlayers[0].listeners.get('seeked')?.size || 0, 0, `${override.word} must not seek through the combined lesson file`);
  }
});

test('lessons 6 and 7 have one audible standalone recording for every displayed word', () => {
  for (const lessonNumber of [6, 7]) {
    const lesson = LESSONS.find(item => item.n === lessonNumber);
    const overrides = audioIndex[lessonNumber].wordOverrides;
    assert.deepEqual(Object.keys(overrides), lesson.words.map((_, index) => String(index)));

    lesson.words.forEach((word, wordIndex) => {
      const override = overrides[wordIndex];
      assert.equal(override.word, word);
      assert.equal(
        override.src,
        `assets/audio/lesson-${String(lessonNumber).padStart(2, '0')}/word-${String(wordIndex + 1).padStart(2, '0')}.wav`
      );

      const wav = fs.readFileSync(path.join(root, 'static/class1', override.src));
      const dataChunk = wav.indexOf(Buffer.from('data'));
      assert.ok(dataChunk >= 36, `${word} should have a valid WAV data chunk`);
      const sampleRate = wav.readUInt32LE(24);
      const frameCount = wav.readUInt32LE(dataChunk + 4) / 2;
      let squareSum = 0;
      for (let frame = 0; frame < frameCount; frame += 1) {
        const sample = wav.readInt16LE(dataChunk + 8 + frame * 2);
        squareSum += sample * sample;
      }
      assert.ok(frameCount / sampleRate > 0.25, `${word} should have a clear one-word recording`);
      assert.ok(frameCount / sampleRate < 2, `${word} should not include multiple words`);
      assert.ok(Math.sqrt(squareSum / frameCount) > 100, `${word} recording should contain audible speech`);
    });
  }
});

test('clicking every lesson 6 and 7 word plays only its matching standalone file', () => {
  for (const lessonNumber of [6, 7]) {
    const lesson = LESSONS.find(item => item.n === lessonNumber);
    const overrides = audioIndex[lessonNumber].wordOverrides;

    lesson.words.forEach((word, wordIndex) => {
      const override = overrides[wordIndex];
      const { context, audioPlayers } = createLessonAudioContext();
      vm.runInContext(`playLessonWord(${lessonNumber}, ${wordIndex}, ${JSON.stringify(word)})`, context);

      assert.equal(audioPlayers.length, 1, `clicking ${word} should use one audio player`);
      const player = audioPlayers[0];
      assert.equal(player.src, `https://school.example/class1/${override.src}`);
      assert.equal(player.currentTime, 0, `${word} should start at the beginning of its own file`);
      assert.equal(player.playCount, 1, `clicking ${word} should start its own recording once`);
      assert.equal(player.paused, false);
      assert.equal(player.listeners.get('seeked')?.size || 0, 0, `${word} must not seek through a shared lesson recording`);
    });
  }
});

test('every lesson 3 and 4 word click plays only its matching clip after its seek completes', () => {
  for (const lessonNumber of [3, 4]) {
    const lesson = LESSONS.find(item => item.n === lessonNumber);
    const audio = audioIndex[lessonNumber];
    const expectedSource = `assets/audio/lesson-${String(lessonNumber).padStart(2, '0')}-words.wav`;

    assert.equal(audio.src, expectedSource);
    assert.deepEqual(audio.wordLabels, lesson.words);
    assert.equal(audio.segments.length, lesson.words.length);

    lesson.words.forEach((word, wordIndex) => {
      const { context, audioPlayers } = createLessonAudioContext();
      const [start, end] = audio.segments[wordIndex];
      vm.runInContext(`playLessonWord(${lessonNumber}, ${wordIndex}, ${JSON.stringify(word)})`, context);

      assert.equal(audioPlayers.length, 1);
      const player = audioPlayers[0];
      assert.equal(player.src, `https://school.example/class1/${audio.src}`);
      assert.equal(player.currentTime, start, `${word} should seek to its own clip start`);
      assert.ok(end > start, `${word} should have its own non-empty clip`);

      if (start > 0.02) {
        assert.equal(player.playCount, 0, `${word} must wait for the browser seek event`);
        assert.equal(player.seeking, false, `${word} must not play just because currentTime reports the target`);
        player.dispatch('seeked');
      }

      assert.equal(player.playCount, 1, `clicking ${word} should start exactly one clip`);
      assert.equal(player.paused, false);
      player.currentTime = end;
      player.seeking = false;
      player.dispatch('timeupdate');
      assert.equal(player.paused, true, `playback of ${word} should stop before the next word`);
    });
  }
});

test('lesson word buttons pass their explicit word index to playback', () => {
  assert.match(lessonAppSource, /data-word-index="\$\{i\}"/);
  assert.match(lessonAppSource, /Number\(chip\.dataset\.wordIndex\)/);
});

test('the read-all button plays lesson 3 and 4 recordings from the first through last word', () => {
  for (const lessonNumber of [3, 4]) {
    const { context, audioPlayers } = createLessonAudioContext();
    const lesson = LESSONS.find(item => item.n === lessonNumber);
    const audio = audioIndex[lessonNumber];

    vm.runInContext(`playAllLessonWords(${lessonNumber}, ${JSON.stringify(lesson.words)})`, context);

    assert.equal(audioPlayers.length, 1);
    assert.equal(audioPlayers[0].src, `https://school.example/class1/${audio.src}`);
    assert.equal(audioPlayers[0].currentTime, audio.segments[0][0]);
    assert.equal(audioPlayers[0].playCount, 1);
    audioPlayers[0].currentTime = audio.segments.at(-1)[1];
    audioPlayers[0].dispatch('timeupdate');
    assert.equal(audioPlayers[0].paused, true);
  }
});
