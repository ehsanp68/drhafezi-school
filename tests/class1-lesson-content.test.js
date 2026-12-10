const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'static/class1/assets/js/lessons.js'), 'utf8');
const { LESSONS } = new Function(`${source}\nreturn { LESSONS };`)();
const readingMarkPattern = /[\u064B-\u0650\u0652\u0670]/;

function lessonTextEntries(lesson) {
  return [
    ...lesson.words,
    ...lesson.sentences,
    ...lesson.letters.map(letter => letter.ex),
    ...(lesson.text ? [lesson.text] : [])
  ];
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

test('lesson content keeps only sparse, useful reading marks', () => {
  const entries = LESSONS.flatMap(lessonTextEntries);
  let markedEntries = 0;

  for (const lesson of LESSONS) {
    for (const value of lessonTextEntries(lesson)) {
      assert.doesNotMatch(value, /[أإ]/, `lesson ${lesson.n} should use plain alef: ${value}`);
      if (readingMarkPattern.test(value)) markedEntries += 1;
    }
  }

  assert.ok(markedEntries > 0, 'some marks should remain where they support decoding');
  assert.ok(
    markedEntries < entries.length / 3,
    `marks should be selective; ${markedEntries} of ${entries.length} entries still have short-vowel marks`
  );

  for (const [lessonNumber, word] of [[2, 'بَد'], [8, 'سُوسَن'], [9, 'کِتاب'], [12, 'قَلَم']]) {
    const lesson = LESSONS.find(item => item.n === lessonNumber);
    assert.ok(lesson.words.includes(word), `lesson ${lessonNumber} should retain the word ${word}`);
    assert.match(word, readingMarkPattern, `${word} should keep its useful pronunciation cue`);
  }
});
