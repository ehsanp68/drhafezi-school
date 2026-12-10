const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const lessonData = fs.readFileSync(path.join(root, 'static/class1/assets/js/lessons.js'), 'utf8');
const lessonApp = fs.readFileSync(path.join(root, 'static/class1/assets/js/lesson-app.js'), 'utf8');
const context = vm.createContext({
  document: { readyState: 'loading', addEventListener() {} },
  escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[character]));
  }
});

vm.runInContext(lessonData, context, { filename: 'lessons.js' });
vm.runInContext(lessonApp, context, { filename: 'lesson-app.js' });

function highlight(lessonNumber, text) {
  context.lessonNumber = lessonNumber;
  context.inputText = text;
  return vm.runInContext('highlightLessonSigns(inputText, lessonByN(lessonNumber))', context);
}

function highlightedText(html) {
  return [...html.matchAll(/<span class="lesson-sign-highlight">([^<]*)<\/span>/g)]
    .map(match => match[1])
    .join('');
}

function countOccurrences(text, value) {
  let count = 0;
  let index = 0;
  while ((index = text.indexOf(value, index)) !== -1) {
    count += 1;
    index += value.length;
  }
  return count;
}

test('lesson 3 highlights every new م and س in its words and sentences', () => {
  const lesson = vm.runInContext('lessonByN(3)', context);
  const sourceText = [...lesson.words, ...lesson.sentences].join(' ');
  const html = highlight(3, sourceText);
  const expectedCount = (sourceText.match(/[مس]/g) || []).length;
  const actualCount = (highlightedText(html).match(/[مس]/g) || []).length;

  assert.equal(actualCount, expectedCount);
  assert.match(html, /<span class="lesson-sign-highlight">سَ<\/span>/);
  assert.match(html, /<span class="lesson-sign-highlight">م<\/span>/);
  assert.doesNotMatch(html, /<span class="lesson-sign-highlight">د<\/span>/);
  assert.match(highlight(3, 'درس ۳ — م ـ س'), /<span class="lesson-sign-highlight">م<\/span> ـ <span class="lesson-sign-highlight">س<\/span>/);
});

test('multi-letter sign خوا is highlighted as one complete sign', () => {
  const html = highlight(15, 'خواهر، خواب، ژاله');

  assert.equal((html.match(/<span class="lesson-sign-highlight">خوا<\/span>/g) || []).length, 2);
  assert.match(html, /<span class="lesson-sign-highlight">ژ<\/span>اله/);
});

test('combining and vowel signs stay attached to their Arabic letter when colored', () => {
  const shaddaHtml = highlight(16, 'بچّه‌ها، دقّت');
  const dammaHtml = highlight(8, 'اُردک، او');

  assert.match(shaddaHtml, /<span class="lesson-sign-highlight">چّ<\/span>/);
  assert.match(shaddaHtml, /<span class="lesson-sign-highlight">قّ<\/span>/);
  assert.match(dammaHtml, /<span class="lesson-sign-highlight">اُ<\/span>ردک/);
  assert.doesNotMatch(dammaHtml, /<span class="lesson-sign-highlight">او<\/span>/);
});

test('every lesson sign is highlighted across all displayed lesson content', () => {
  for (let lessonNumber = 1; lessonNumber <= 22; lessonNumber += 1) {
    const lesson = vm.runInContext(`lessonByN(${lessonNumber})`, context);
    const values = [
      lesson.title,
      ...lesson.words,
      ...lesson.sentences,
      ...lesson.letters.map(letter => letter.ex),
      ...(lesson.text ? [lesson.text] : [])
    ];
    const sourceText = values.join(' ');
    const coloredText = highlightedText(highlight(lessonNumber, sourceText));

    for (const { g } of lesson.letters) {
      assert.equal(
        countOccurrences(coloredText, g),
        countOccurrences(sourceText, g),
        `lesson ${lessonNumber} should color every occurrence of ${g}`
      );
    }
  }
});

test('highlighted signs use a red text color', () => {
  const stylesheet = fs.readFileSync(path.join(root, 'static/class1/assets/css/style.css'), 'utf8');
  assert.match(stylesheet, /\.lesson-sign-highlight\s*\{[^}]*color:\s*#c62828;/);
});

test('highlighting escapes lesson text before adding red spans', () => {
  const html = highlight(3, '<م & س>');

  assert.equal(
    html,
    '&lt;<span class="lesson-sign-highlight">م</span> &amp; <span class="lesson-sign-highlight">س</span>&gt;'
  );
});
