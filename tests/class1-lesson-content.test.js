const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'static/class1/assets/js/lessons.js'), 'utf8');
const { LESSONS } = new Function(`${source}\nreturn { LESSONS };`)();
const wordPattern = /[\u0621-\u063A\u0641-\u064A\u0671-\u06D3][\u0621-\u063A\u0641-\u064A\u0671-\u06D3\u064B-\u0655\u0670]*(?:\u200C[\u0621-\u063A\u0641-\u064A\u0671-\u06D3\u064B-\u0655\u0670]*)*/gu;
const harakaPattern = /[\u064B-\u0652\u0670]/;

function assertVocalized(text, label) {
  for (const match of text.matchAll(wordPattern)) {
    assert.match(match[0], harakaPattern, `${label}: «${match[0]}» should include a reading mark`);
  }
}

test('lesson sentence practice has at least six sentences wherever the taught signs allow it', () => {
  assert.equal(LESSONS.length, 22);
  for (const lesson of LESSONS) {
    const minimum = lesson.n === 1 ? 2 : lesson.n === 2 ? 4 : 6;
    assert.ok(
      lesson.sentences.length >= minimum,
      `lesson ${lesson.n} needs at least ${minimum} sentences; found ${lesson.sentences.length}`
    );
  }
});

test('lesson vocabulary, sentences, letter examples and short texts include reading marks', () => {
  for (const lesson of LESSONS) {
    lesson.words.forEach((word, index) => assertVocalized(word, `lesson ${lesson.n}, word ${index + 1}`));
    lesson.sentences.forEach((sentence, index) => assertVocalized(sentence, `lesson ${lesson.n}, sentence ${index + 1}`));
    lesson.letters.forEach((letter, index) => assertVocalized(letter.ex, `lesson ${lesson.n}, letter example ${index + 1}`));
    if (lesson.text) assertVocalized(lesson.text, `lesson ${lesson.n}, short text`);
  }
});
