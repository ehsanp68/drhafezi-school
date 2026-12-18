const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const class1 = path.join(root, 'static/class1');
const soundSource = fs.readFileSync(path.join(class1, 'assets/js/lesson-game-sounds.js'), 'utf8');
const lessonHtml = fs.readFileSync(path.join(class1, 'lesson.html'), 'utf8');
const completionAudioPath = 'assets/audio/game-complete-applause.mp3?v=game-complete-custom-1';

function makeAudioHarness({ state = 'running', available = true, audioAvailable = true } = {}) {
  const oscillators = [];
  const audioElements = [];
  let contextCount = 0;
  let resumeCount = 0;

  class MockAudioParam {
    constructor(name) {
      this.name = name;
      this.events = [];
    }

    setValueAtTime(value, time) {
      this.events.push({ kind: 'set', value, time });
    }

    exponentialRampToValueAtTime(value, time) {
      this.events.push({ kind: 'ramp', value, time });
    }
  }

  class MockOscillator {
    constructor() {
      this.type = '';
      this.frequency = new MockAudioParam('frequency');
      this.startTime = null;
      this.stopTime = null;
      oscillators.push(this);
    }

    connect() {}
    start(time) { this.startTime = time; }
    stop(time) { this.stopTime = time; }
  }

  class MockGain {
    constructor() {
      this.gain = new MockAudioParam('gain');
    }

    connect() {}
  }

  class MockAudioContext {
    constructor() {
      contextCount += 1;
      this.state = state;
      this.currentTime = 7;
      this.destination = {};
    }

    createOscillator() { return new MockOscillator(); }
    createGain() { return new MockGain(); }

    resume() {
      resumeCount += 1;
      this.state = 'running';
      return Promise.resolve();
    }
  }

  class MockAudioElement {
    constructor(src) {
      this.src = src;
      this.preload = '';
      this.volume = 1;
      this.currentTime = 0;
      this.loadCount = 0;
      this.pauseCount = 0;
      this.playCount = 0;
      audioElements.push(this);
    }

    load() { this.loadCount += 1; }
    pause() { this.pauseCount += 1; }
    play() {
      this.playCount += 1;
      return Promise.resolve();
    }
  }

  const window = {
    ...(available ? { AudioContext: MockAudioContext } : {}),
    ...(audioAvailable ? { Audio: MockAudioElement } : {})
  };
  const context = vm.createContext({ window });
  vm.runInContext(soundSource, context, { filename: 'lesson-game-sounds.js' });
  return {
    window,
    oscillators,
    audioElements,
    get contextCount() { return contextCount; },
    get resumeCount() { return resumeCount; }
  };
}

test('correct and incorrect game feedback produce distinct, short, softly enveloped tones', () => {
  const harness = makeAudioHarness();

  assert.equal(harness.window.playLessonGameFeedbackSound('correct'), true);
  assert.equal(harness.oscillators.length, 2);
  assert.deepEqual(harness.oscillators.map(oscillator => oscillator.type), ['sine', 'sine']);
  assert.deepEqual(
    harness.oscillators.map(oscillator => oscillator.frequency.events[0].value),
    [659.25, 987.77],
    'the positive chime should rise through two bright notes'
  );
  assert.ok(harness.oscillators.every(oscillator => oscillator.stopTime > oscillator.startTime));

  assert.equal(harness.window.playLessonGameFeedbackSound('incorrect'), true);
  assert.equal(harness.contextCount, 1, 'answer sounds should reuse one audio context');
  assert.equal(harness.oscillators.length, 4);
  assert.deepEqual(harness.oscillators.slice(2).map(oscillator => oscillator.type), ['triangle', 'triangle']);
  assert.deepEqual(
    harness.oscillators.slice(2).map(oscillator => oscillator.frequency.events.map(event => event.value)),
    [[246.94, 196], [185, 155.56]],
    'the retry tone should be lower and descend'
  );
  assert.ok(harness.oscillators.every(oscillator => oscillator.stopTime - oscillator.startTime <= 0.22));
  assert.equal(harness.audioElements[0].playCount, 0, 'ordinary answers should not play the completion track');
});

test('completing a game plays the supplied applause MP3 once and can replay it from the start', () => {
  const harness = makeAudioHarness();
  const audio = harness.audioElements[0];

  assert.equal(harness.audioElements.length, 1, 'one shared audio element should be preloaded');
  assert.equal(audio.src, completionAudioPath);
  assert.equal(audio.preload, 'auto');
  assert.equal(audio.volume, 0.85, 'keep the supplied sound comfortable for learners');
  assert.equal(audio.loadCount, 1);
  assert.equal(harness.window.playLessonGameFeedbackSound('celebration'), true);
  assert.equal(audio.playCount, 1);
  assert.equal(audio.pauseCount, 1);
  assert.equal(audio.currentTime, 0);
  assert.equal(harness.contextCount, 0, 'the victory sound should use the supplied MP3, not generated notes');
  assert.equal(harness.oscillators.length, 0);

  audio.currentTime = 1.2;
  assert.equal(harness.window.playLessonGameFeedbackSound('celebration'), true);
  assert.equal(harness.audioElements.length, 1, 'replaying should reuse the preloaded audio element');
  assert.equal(audio.playCount, 2);
  assert.equal(audio.pauseCount, 2);
  assert.equal(audio.currentTime, 0, 'a fresh win should replay the track from its beginning');
});

test('the supplied completion sound is a local MP3 asset', () => {
  const applausePath = path.join(class1, 'assets/audio/game-complete-applause.mp3');
  const mp3 = fs.readFileSync(applausePath);

  assert.ok(mp3.length > 1000, 'the supplied audio asset should not be empty');
  assert.equal(mp3[0], 0xff, 'the MP3 should start with an MPEG frame sync');
  assert.equal(mp3[1] & 0xe0, 0xe0, 'the MP3 should have a valid frame header');
  assert.ok(soundSource.includes(completionAudioPath), 'the shared sound helper should reference the local asset');
});

test('a suspended mobile audio context resumes on the learner interaction', async () => {
  const harness = makeAudioHarness({ state: 'suspended' });

  assert.equal(harness.window.playLessonGameFeedbackSound('correct'), true);
  await Promise.resolve();
  assert.equal(harness.resumeCount, 1);
  assert.equal(harness.oscillators.length, 2);
});

test('missing audio support fails safely without interrupting a game', () => {
  const withoutWebAudio = makeAudioHarness({ available: false });
  assert.equal(withoutWebAudio.window.playLessonGameFeedbackSound('correct'), false);
  assert.equal(withoutWebAudio.window.playLessonGameFeedbackSound('incorrect'), false);
  assert.equal(withoutWebAudio.window.playLessonGameFeedbackSound('celebration'), true);
  assert.equal(withoutWebAudio.audioElements[0].playCount, 1, 'the MP3 works without Web Audio');

  const withoutHtmlAudio = makeAudioHarness({ audioAvailable: false });
  assert.equal(withoutHtmlAudio.window.playLessonGameFeedbackSound('celebration'), false);
  assert.equal(withoutHtmlAudio.window.playLessonGameFeedbackSound('correct'), true);

  const available = makeAudioHarness();
  assert.equal(available.window.playLessonGameFeedbackSound('neutral'), false);
  assert.equal(available.contextCount, 0, 'an unknown outcome should not create an audio context');
  assert.equal(available.audioElements[0].playCount, 0);
});

test('every lesson game loads the shared sound helper before game interactions initialize', () => {
  const expectedScripts = [
    'lesson-game-sounds.js?v=lesson-game-custom-applause-sfx-3',
    'lesson-word-letter-forms.js?v=lesson-word-letter-forms-1',
    'lesson-balloon-game.js?v=lesson-game-custom-applause-sfx-3',
    'lesson-text-hunt-game.js?v=lesson-game-custom-applause-sfx-3',
    'lesson-sign-writing-game.js?v=lesson-game-custom-applause-sfx-3',
    'lesson-word-drip-game.js?v=lesson-word-drip-game-3-letter-forms',
    'lesson-picture-word-game.js?v=lesson-picture-word-game-2-lesson-06-vocabulary',
    'lesson-app.js?v=lesson-game-custom-applause-sfx-3-word-letter-forms-1'
  ];
  const positions = expectedScripts.map(script => lessonHtml.indexOf(script));

  assert.ok(positions.every(position => position >= 0), 'the lesson should load the helper and all four games');
  assert.deepEqual(positions, [...positions].sort((left, right) => left - right));
});
