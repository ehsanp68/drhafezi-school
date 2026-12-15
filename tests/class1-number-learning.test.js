const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  NUMBER_LESSONS,
  toPersianNumber,
  makeNumberChoices,
  makeStarFieldNumbers,
  getNumberSequence
} = require('../static/class1/assets/js/number-learning.js');

const root = path.join(__dirname, '..');
const class1 = path.join(root, 'static/class1');
const readPage = name => fs.readFileSync(path.join(class1, name), 'utf8');

test('the number-learning catalog contains ten distinct lessons from one through ten', () => {
  assert.deepEqual(NUMBER_LESSONS.map(lesson => lesson.value), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(NUMBER_LESSONS.map(lesson => lesson.digit), ['۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹', '۱۰']);
  assert.deepEqual(NUMBER_LESSONS.map(lesson => lesson.word), ['یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه', 'ده']);
  assert.ok(NUMBER_LESSONS.every(lesson => lesson.icon), 'each lesson should have a countable picture');
});

test('the number catalog presents ten separate, correctly linked lesson cards', () => {
  const html = readPage('numbers.html');
  const routes = [...html.matchAll(/href="number-lesson\.html\?n=(\d+)"/g)].map(([, number]) => Number(number));

  assert.deepEqual(routes, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.match(html, /<ol class="number-lessons-grid" aria-label="ده درس جداگانه‌ی آموزش اعداد">/);
  assert.match(html, /ماجراجویی در دنیای عددها/);
  assert.match(html, /<b>۱۰<\/b> درس کوتاه/);
  assert.match(html, /<b>۴<\/b> بازی در هر درس/);
  assert.match(html, /number-learning\.css\?v=class1-number-learning-2-lock-layout/);
});

test('each number lesson template includes counting, tracing, star search, and sequence games', () => {
  const html = readPage('number-lesson.html');
  const ids = [
    'numberCountObjects', 'numberCountChoices', 'numberCountFeedback',
    'numberTraceCanvas', 'clearNumberTrace', 'finishNumberTrace', 'numberTraceStatus',
    'numberStarField', 'numberStarStatus', 'refreshNumberStars',
    'numberSequence', 'numberSequenceChoices', 'numberSequenceStatus'
  ];

  assert.match(html, /<body data-page="number-lesson">/);
  assert.match(html, /assets\/js\/number-learning\.js\?v=class1-number-learning-2-lock-layout/);
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), `${id} should be present in the lesson template`);
  for (const title of ['بشمار و انتخاب کن', 'عدد را با انگشت بنویس', 'شکارچی عددها در آسمان', 'جای خالی دنباله را پر کن']) {
    assert.ok(html.includes(title), `${title} should appear as a separate activity`);
  }
  assert.equal((html.match(/role="status" aria-live="polite"/g) || []).length, 5, 'each game should report feedback accessibly');
  assert.match(html, /id="previousNumberLesson"/);
  assert.match(html, /id="nextNumberLesson"/);
});

test('answer choices always include the lesson number and stay within one to ten', () => {
  for (const lesson of NUMBER_LESSONS) {
    const choices = makeNumberChoices(lesson.value, () => 0.31);
    assert.equal(choices.length, 3);
    assert.equal(new Set(choices).size, 3);
    assert.ok(choices.includes(lesson.value), `number ${lesson.value} should be an answer choice`);
    assert.ok(choices.every(value => value >= 1 && value <= 10), 'distractors should stay in the taught number range');
  }
  assert.deepEqual(makeNumberChoices(1, () => 0), [2, 3, 1]);
  assert.deepEqual(makeNumberChoices(10, () => 0), [9, 8, 10]);
});

test('the star-search game always places exactly three target numbers among fifteen stars', () => {
  for (const lesson of NUMBER_LESSONS) {
    const stars = makeStarFieldNumbers(lesson.value, () => 0.31);
    assert.equal(stars.length, 15);
    assert.equal(stars.filter(value => value === lesson.value).length, 3);
    assert.ok(stars.every(value => value >= 1 && value <= 10));
  }
});

test('number sequences have one missing position that is filled by the lesson number', () => {
  for (const lesson of NUMBER_LESSONS) {
    const sequence = getNumberSequence(lesson.value);
    assert.equal(sequence.filter(value => value === null).length, 1);
    const completed = sequence.map(value => value === null ? lesson.value : value);
    if (lesson.value === 1) assert.deepEqual(completed, [1, 2, 3]);
    else if (lesson.value === 10) assert.deepEqual(completed, [8, 9, 10]);
    else assert.deepEqual(completed, [lesson.value - 1, lesson.value, lesson.value + 1]);
  }
});

test('the home hero keeps number learning locked and lays both circular paths side by side on mobile', () => {
  const html = readPage('index.html');
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/number-learning.css'), 'utf8');
  const hero = html.match(/<section class="hero hero--adventure[^"]*"[\s\S]*?<\/section>/)?.[0];

  assert.ok(hero);
  assert.match(hero, /href="lessons\.html" aria-label="آموزش نشانه‌ها"/);
  assert.match(hero, /href="#locked-numbers" data-locked-practice="numbers" aria-label="آموزش اعداد از یک تا ده" aria-haspopup="dialog" aria-disabled="true"/);
  assert.doesNotMatch(hero, /href="numbers\.html"/);
  assert.match(hero, /آموزش نشانه‌ها/);
  assert.match(hero, /آموزش اعداد/);
  assert.doesNotMatch(hero, /بزن بریم به لیست نشانه‌ها/);
  assert.match(stylesheet, /\.hero-actions \.hero-learning-circle\s*\{[^}]*border-radius:\s*50%;/s);
  assert.match(stylesheet, /\.hero-actions \.hero-numbers-cta\.hero-learning-circle/);
  assert.match(stylesheet, /\.hero-actions \.hero-numbers-cta\.is-locked-practice-link::after/);
  const mobileStart = stylesheet.indexOf('@media (max-width: 560px)');
  const mobileEnd = stylesheet.indexOf('@media (max-width: 540px)', mobileStart);
  const mobileRules = stylesheet.slice(mobileStart, mobileEnd);
  assert.ok(mobileStart >= 0 && mobileEnd > mobileStart, 'the mobile layout rules should be present');
  assert.match(mobileRules, /\.hero--storybook \.hero-actions\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(mobileRules, /\.hero--storybook \.hero-actions \.home-install-button,[\s\S]*?grid-column:\s*1 \/ -1;/);
});

test('Persian number formatting covers one through ten and multi-digit values', () => {
  assert.equal(toPersianNumber(10), '۱۰');
  assert.equal(toPersianNumber('lesson 12'), 'lesson ۱۲');
});
