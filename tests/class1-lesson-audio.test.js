const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const assets = path.join(root, 'static/class1/assets');
const lessonDataSource = fs.readFileSync(path.join(assets, 'js/lessons.js'), 'utf8');
const audioIndexSource = fs.readFileSync(path.join(assets, 'js/lesson-word-audio.js'), 'utf8');
const lessonAppSource = fs.readFileSync(path.join(assets, 'js/lesson-app.js'), 'utf8');
const { LESSONS } = new Function(`${lessonDataSource}\nreturn { LESSONS };`)();
const audioIndex = new Function(`${audioIndexSource}\nreturn LESSON_WORD_AUDIO;`)();

class MockAudio {
  constructor(instances) {
    instances.push(this);
    this.src = '';
    this.duration = 120;
    this.readyState = 0;
    this.currentTime = 0;
    this.paused = true;
    this.playCount = 0;
    this.pauseCount = 0;
    this.listeners = new Map();
    this.onloadedmetadata = null;
    this.onerror = null;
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
    escapeHtml(value) { return String(value); }
  });

  vm.runInContext(lessonDataSource, context, { filename: 'lessons.js' });
  vm.runInContext(audioIndexSource, context, { filename: 'lesson-word-audio.js' });
  vm.runInContext(lessonAppSource, context, { filename: 'lesson-app.js' });
  return { context, audioPlayers };
}

test('local word audio is present and has one valid, ordered clip range per lesson word', () => {
  assert.equal(Object.keys(audioIndex).length, 22);

  for (let lessonNumber = 1; lessonNumber <= 22; lessonNumber += 1) {
    const lesson = LESSONS.find(item => item.n === lessonNumber);
    const audio = audioIndex[lessonNumber];
    assert.ok(audio, `lesson ${lessonNumber} should have a local audio entry`);
    assert.equal(audio.segments.length, lesson.words.length, `lesson ${lessonNumber} should map every word`);
    assert.match(audio.src, /^assets\/audio\/words-\d{2}-\d{2}\.mp3$/);

    const audioPath = path.join(root, 'static/class1', audio.src);
    const bytes = fs.readFileSync(audioPath);
    assert.ok(bytes.length > 1000, `lesson ${lessonNumber} audio file should not be empty`);
    assert.equal(bytes[0], 0xff, `lesson ${lessonNumber} file should begin with an MP3 frame`);
    assert.equal(bytes[1] & 0xe0, 0xe0, `lesson ${lessonNumber} file should contain an MP3 frame`);

    let previousEnd = 0;
    for (const [index, segment] of audio.segments.entries()) {
      assert.equal(segment.length, 2);
      assert.ok(Number.isFinite(segment[0]) && Number.isFinite(segment[1]));
      assert.ok(segment[0] >= previousEnd, `lesson ${lessonNumber} word ${index} must not overlap the preceding clip`);
      assert.ok(segment[1] > segment[0], `lesson ${lessonNumber} word ${index} must have a positive duration`);
      previousEnd = segment[1];
    }
  }
});

test('playing a lesson word seeks to its recorded local Persian-audio clip', () => {
  const { context, audioPlayers } = createLessonAudioContext();
  const lessonNumber = 3;
  const wordIndex = 2;
  const [start, end] = audioIndex[lessonNumber].segments[wordIndex];

  vm.runInContext(`playLessonWord(${lessonNumber}, ${wordIndex}, 'آدم')`, context);

  assert.equal(audioPlayers.length, 1);
  const player = audioPlayers[0];
  assert.equal(player.src, `https://school.example/class1/${audioIndex[lessonNumber].src}`);
  assert.equal(player.currentTime, start);
  assert.equal(player.playCount, 1);
  assert.equal(player.paused, false);

  player.currentTime = end;
  player.dispatch('timeupdate');
  assert.equal(player.paused, true, 'playback should stop at the end of the selected word');
});

test('the read-all button can play the lesson word recording from its first to last word', () => {
  const { context, audioPlayers } = createLessonAudioContext();
  const lessonNumber = 3;
  const audio = audioIndex[lessonNumber];

  vm.runInContext(`playAllLessonWords(${lessonNumber}, ['بادام', 'سبد', 'آدم'])`, context);

  assert.equal(audioPlayers.length, 1);
  assert.equal(audioPlayers[0].currentTime, audio.segments[0][0]);
  assert.equal(audioPlayers[0].playCount, 1);
  audioPlayers[0].currentTime = audio.segments.at(-1)[1];
  audioPlayers[0].dispatch('timeupdate');
  assert.equal(audioPlayers[0].paused, true);
});
