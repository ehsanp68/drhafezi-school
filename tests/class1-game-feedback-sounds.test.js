const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const class1 = path.join(root, 'static/class1');
const soundSource = fs.readFileSync(path.join(class1, 'assets/js/lesson-game-sounds.js'), 'utf8');
const lessonHtml = fs.readFileSync(path.join(class1, 'lesson.html'), 'utf8');

function makeAudioHarness({ state = 'running', available = true } = {}) {
  const oscillators = [];
  const bufferSources = [];
  const filters = [];
  const panners = [];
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

  class MockBufferSource {
    constructor() {
      this.buffer = null;
      this.startTime = null;
      this.offset = null;
      this.duration = null;
      this.stopTime = null;
      bufferSources.push(this);
    }

    connect() {}
    start(time, offset, duration) {
      this.startTime = time;
      this.offset = offset;
      this.duration = duration;
    }
    stop(time) { this.stopTime = time; }
  }

  class MockBiquadFilter {
    constructor() {
      this.type = '';
      this.frequency = { value: 0 };
      this.Q = { value: 0 };
      filters.push(this);
    }

    connect() {}
  }

  class MockStereoPanner {
    constructor() {
      this.pan = { value: 0 };
      panners.push(this);
    }

    connect() {}
  }

  class MockAudioContext {
    constructor() {
      contextCount += 1;
      this.state = state;
      this.currentTime = 7;
      this.sampleRate = 48000;
      this.destination = {};
    }

    createOscillator() { return new MockOscillator(); }
    createGain() { return new MockGain(); }
    createBufferSource() { return new MockBufferSource(); }
    createBiquadFilter() { return new MockBiquadFilter(); }
    createStereoPanner() { return new MockStereoPanner(); }
    createBuffer(channelCount, frameCount, sampleRate) {
      const channels = Array.from({ length: channelCount }, () => new Float32Array(frameCount));
      return {
        length: frameCount,
        duration: frameCount / sampleRate,
        getChannelData(channel) { return channels[channel]; }
      };
    }

    resume() {
      resumeCount += 1;
      this.state = 'running';
      return Promise.resolve();
    }
  }

  const window = available ? { AudioContext: MockAudioContext } : {};
  const context = vm.createContext({ window });
  vm.runInContext(soundSource, context, { filename: 'lesson-game-sounds.js' });
  return {
    window,
    oscillators,
    bufferSources,
    filters,
    panners,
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
  assert.equal(harness.contextCount, 1, 'game sounds should reuse one audio context');
  assert.equal(harness.oscillators.length, 4);
  assert.deepEqual(harness.oscillators.slice(2).map(oscillator => oscillator.type), ['triangle', 'triangle']);
  assert.deepEqual(
    harness.oscillators.slice(2).map(oscillator => oscillator.frequency.events.map(event => event.value)),
    [[246.94, 196], [185, 155.56]],
    'the retry tone should be lower and descend'
  );
  assert.ok(harness.oscillators.every(oscillator => oscillator.stopTime - oscillator.startTime <= 0.22));
  assert.equal(harness.bufferSources.length, 0, 'ordinary answers should not trigger applause');
});

test('completing a game plays a rising cheer phrase with a crowd-like applause', () => {
  const harness = makeAudioHarness();

  assert.equal(harness.window.playLessonGameFeedbackSound('celebration'), true);
  assert.equal(harness.contextCount, 1);
  assert.equal(harness.oscillators.length, 4);
  assert.deepEqual(harness.oscillators.map(oscillator => oscillator.type), ['sine', 'sine', 'sine', 'sine']);
  assert.deepEqual(
    harness.oscillators.map(oscillator => oscillator.frequency.events[0].value),
    [523.25, 659.25, 783.99, 1046.5],
    'the victory phrase should rise in four bright steps'
  );
  assert.deepEqual(harness.oscillators.map(oscillator => oscillator.startTime), [7, 7.09, 7.18, 7.27]);
  assert.ok(harness.oscillators.every(oscillator => oscillator.stopTime > oscillator.startTime));

  assert.ok(harness.bufferSources.length >= 30, 'the applause should contain a lively sequence of claps');
  assert.equal(harness.filters.length, harness.bufferSources.length);
  assert.equal(harness.panners.length, harness.bufferSources.length);
  assert.ok(harness.filters.every(filter => filter.type === 'bandpass'), 'filtered noise should create the clap texture');
  assert.ok(harness.panners.some(panner => panner.pan.value < 0));
  assert.ok(harness.panners.some(panner => panner.pan.value > 0));
  assert.ok(harness.bufferSources.every(source => source.buffer?.length > 0));
  assert.ok(harness.bufferSources.every(source => source.startTime >= 7 && source.startTime < 9.1));
  assert.ok(harness.bufferSources.every(source => source.duration >= 0.045 && source.duration <= 0.07));
  assert.ok(harness.bufferSources.every(source => source.stopTime > source.startTime));
});

test('a suspended mobile audio context resumes on the learner interaction', async () => {
  const harness = makeAudioHarness({ state: 'suspended' });

  assert.equal(harness.window.playLessonGameFeedbackSound('correct'), true);
  await Promise.resolve();
  assert.equal(harness.resumeCount, 1);
  assert.equal(harness.oscillators.length, 2);
});

test('unsupported Web Audio and unknown result types fail safely without interrupting a game', () => {
  const unsupported = makeAudioHarness({ available: false });
  assert.equal(unsupported.window.playLessonGameFeedbackSound('correct'), false);
  assert.equal(unsupported.window.playLessonGameFeedbackSound('incorrect'), false);
  assert.equal(unsupported.window.playLessonGameFeedbackSound('celebration'), false);

  const available = makeAudioHarness();
  assert.equal(available.window.playLessonGameFeedbackSound('neutral'), false);
  assert.equal(available.contextCount, 0, 'an unknown outcome should not create an audio context');
});

test('every lesson game loads the shared sound helper before game interactions initialize', () => {
  const expectedScripts = [
    'lesson-game-sounds.js?v=lesson-game-applause-sfx-2',
    'lesson-balloon-game.js?v=lesson-game-applause-sfx-2',
    'lesson-text-hunt-game.js?v=lesson-game-applause-sfx-2',
    'lesson-sign-writing-game.js?v=lesson-game-applause-sfx-2',
    'lesson-app.js?v=lesson-game-applause-sfx-2'
  ];
  const positions = expectedScripts.map(script => lessonHtml.indexOf(script));

  assert.ok(positions.every(position => position >= 0), 'the lesson should load the helper and all four games');
  assert.deepEqual(positions, [...positions].sort((left, right) => left - right));
});
