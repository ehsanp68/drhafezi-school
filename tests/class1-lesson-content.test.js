const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'static/class1/assets/js/lessons.js'), 'utf8');
const { LESSONS } = new Function(`${source}\nreturn { LESSONS };`)();
const nonFathaMarkPattern = /[\u064B-\u064D\u064F-\u0650\u0652-\u065F\u0670]/;
const fathaPattern = /\u064E/;
const shaddaPattern = /\u0651/;
const expectedFathaEntriesByLesson = new Map([
  [1, []],
  [2, ['اَدَب', 'اَبر و اَسب']],
  [3, ['سَبَد', 'آدَم', 'اَسباب', 'اَسَد', 'باد آمَد.', 'آدَم آمَد.', 'اَسَد با داس آمَد.', 'اَسَد بادام داد.', 'سَبَد']],
  [4, ['دَست', 'اَست', 'بَست', 'او با تو اَست.', 'او با ما اَست.']],
  [5, ['مَرد', 'مادَر', 'مَردم', 'نَرم', 'سَرد', 'اَنار', 'دَرمان', 'باران آمَد.', 'مادَر نان داد.', 'نان دَر تَنور اَست.', 'ماست سَرد اَست.', 'بابا با مادَر اَست.', 'باران، نَم‌نَم، می‌بارید.']],
  [6, ['زَبان', 'زَرد', 'زَمان', 'اَبری', 'بَستَنی', 'می‌بارَد', 'می‌دانَد', 'بَرمی‌دارَد', 'اَمین', 'اَمیر', 'تَمرین', 'سَرباز', 'تَمیز', 'مازَندَران', 'سَبز', 'سوزَن', 'اَبزار', 'تَرازو', 'زَنبور', 'سیب را دیدَم.', 'باران زیبا اَست.', 'ایران زیبا اَست.', 'زیبا سیب دارَد.', 'مَن سیب دارَم.', 'دَر سَبَد سیب بود.', 'آسمان، اَبری، اَست.', 'سیما، سیب با اَنار دَر سینی می‌بینَد.', 'ایرانی بیدار اَست.', 'نَسرین، بیمار اَست.', 'ساناز با سوزَن دامَن می‌دوزَد.', 'اَمیر میز می‌سازَد.', 'آن سیب زیبا اَست.']],
  [7, ['شَهر', 'شَب', 'شَربَت', 'مَدرِسه', 'رانَندِه', 'دَبِستان', 'مَراسِم', 'شَب اَست.', 'مادَرم شام داد.', 'اِمروز دیر بِه دَبِستان رِسیدَم.', 'سِتارِه دَر آسِمان می‌تابَد.', 'اِسمِ بَرادَرِ آزادِه، اَمین اَست.', 'او اَز مَدرِسه زود آمَد.', 'مَن نامِه‌ای بِه سِتارِه دادَم.', 'ایرانِ ما با سَربازِ ایرانی، آباد اَست.', 'بِه روزِ مادَر، سِه روز ماندِه اَست.', 'شَب']]
]);
const expectedKasraEntriesByLesson = new Map([
  [7, [
    'شانِه', 'شِنا', 'اِشارِه', 'مَدرِسه', 'شیشِه',
    'اِمام', 'آزادِه', 'تازِه', 'روزِه', 'نامِه',
    'مِداد', 'سِمنان', 'سودابِه', 'دِراز', 'رانَندِه', 'آرِزو',
    'اِسم', 'ماسِه', 'دَبِستان', 'آسودِه', 'دانِه', 'مَراسِم',
    'اِمروز دیر بِه دَبِستان رِسیدَم.',
    'سِتارِه دَر آسِمان می‌تابَد.',
    'اِسمِ بَرادَرِ آزادِه، اَمین اَست.',
    'او اَز مَدرِسه زود آمَد.',
    'مَن نامِه‌ای بِه سِتارِه دادَم.',
    'ایرانِ ما با سَربازِ ایرانی، آباد اَست.',
    'بِه روزِ مادَر، سِه روز ماندِه اَست.',
    'اِشارِه'
  ]]
]);

function lessonTextEntries(lesson) {
  return [
    ...lesson.words,
    ...lesson.sentences,
    ...lesson.letters.map(letter => letter.ex),
    ...(lesson.text ? [lesson.text] : [])
  ];
}

test('lesson 1 leaves the short-a alif example for lesson 2', () => {
  const lesson = LESSONS.find(item => item.n === 1);

  assert.deepEqual(lesson.letters.map(({ g }) => g), ['آ', 'ب']);
  assert.ok(!lesson.letters.some(letter => letter.ex === 'اَبر و اَسب'));
});

test('lesson 2 uses the supplied alif image for the short-a example', () => {
  const lesson = LESSONS.find(item => item.n === 2);
  const alif = lesson.letters.find(letter => letter.g === 'اَ');
  const imagePath = path.join(root, 'static/class1', alif.image);
  const lessonAppSource = fs.readFileSync(path.join(root, 'static/class1/assets/js/lesson-app.js'), 'utf8');
  const stylesheet = fs.readFileSync(path.join(root, 'static/class1/assets/css/style.css'), 'utf8');

  assert.deepEqual(lesson.letters.map(letter => letter.g), ['د', 'اَ']);
  assert.equal(alif.g, 'اَ');
  assert.equal(alif.joinable, false, 'short-a alif should have no connected form');
  assert.doesNotMatch(JSON.stringify(lesson), /ـاَ/, 'lesson 2 should contain no connected short-a alif form');
  assert.equal(alif.ex, 'اَبر و اَسب');
  assert.equal(alif.image, 'assets/media/lesson-02-alef-short-a.jpg');
  assert.equal(alif.imageAlt, 'حرف ا با صدای کوتاه اَ');
  assert.ok(fs.existsSync(imagePath), 'the short-a alif image should be available in lesson 2');
  assert.ok(fs.statSync(imagePath).size > 1000, 'the illustration should contain the uploaded visual');
  assert.match(lessonAppSource, /const signDisplay = x\.image/);
  assert.match(lessonAppSource, /class="letter-tile-image"/);
  assert.match(stylesheet, /\.letter-tile-image\s*\{/);
});

test('the lesson signs heading uses a custom decorative vector icon', () => {
  const lessonHtml = fs.readFileSync(path.join(root, 'static/class1/lesson.html'), 'utf8');
  const heading = lessonHtml.match(/<h2 id="lettersTitle">[\s\S]*?<\/h2>/)?.[0];
  const stylesheet = fs.readFileSync(path.join(root, 'static/class1/assets/css/style.css'), 'utf8');

  assert.ok(heading);
  assert.match(heading, /class="lesson-heading-icon lesson-heading-icon--signs" aria-hidden="true"/);
  assert.match(heading, /<svg viewBox="0 0 32 32"/);
  assert.match(heading, /نشانه‌های این درس/);
  assert.doesNotMatch(heading, /🔤/);
  assert.match(stylesheet, /\.lesson-heading-icon\s*\{[^}]*width:\s*34px;[^}]*height:\s*34px;/s);
  assert.match(stylesheet, /\.lesson-sign-icon__front\s*\{[^}]*fill:\s*#e0f5ed;/s);
});

test('lesson sign tiles omit small example captions and display the sign forms slightly larger', () => {
  const lessonAppSource = fs.readFileSync(path.join(root, 'static/class1/assets/js/lesson-app.js'), 'utf8');
  const stylesheet = fs.readFileSync(path.join(root, 'static/class1/assets/css/style.css'), 'utf8');
  const lessonHtml = fs.readFileSync(path.join(root, 'static/class1/lesson.html'), 'utf8');

  assert.doesNotMatch(lessonAppSource, /<small>مثل/);
  assert.doesNotMatch(stylesheet, /\.letter-tile small/);
  assert.match(stylesheet, /\.letter-tile b\s*\{[^}]*font-size:\s*2\.7rem;/s);
  assert.match(stylesheet, /\.letter-tile-image\s*\{[^}]*width:\s*min\(100%,\s*240px\);/s);
  assert.match(lessonHtml, /lesson-app\.js\?v=lesson-07-target-heh-highlight-2/);
});

test('lesson 3 uses the supplied images for both م and س forms without text labels', () => {
  const lesson = LESSONS.find(item => item.n === 3);
  const [meem, seen] = lesson.letters;

  assert.deepEqual(lesson.letters.map(({ g, ex }) => [g, ex]), [['م', 'بادام'], ['س', 'سَبَد']]);
  assert.equal(meem.image, 'assets/media/lesson-03-meem-forms.jpeg');
  assert.equal(meem.imageAlt, 'شکل‌های نشانه م');
  assert.equal(seen.image, 'assets/media/lesson-03-seen-forms.jpg?v=lesson-03-seen-forms-2');
  assert.equal(seen.imageAlt, 'شکل‌های نشانه س');
  assert.doesNotMatch(`${meem.imageAlt} ${seen.imageAlt}`, /آخر|غیر آخر/);

  for (const letter of [meem, seen]) {
    const imagePath = path.join(root, 'static/class1', letter.image.split('?')[0]);
    assert.ok(fs.existsSync(imagePath), `${letter.g} form illustration should be available`);
    assert.ok(fs.statSync(imagePath).size > 1000, `${letter.g} form illustration should contain the uploaded image`);
  }
});

test('lesson 4 uses the supplied images for و and ت while preserving their examples', () => {
  const lesson = LESSONS.find(item => item.n === 4);
  const [vav, te] = lesson.letters;

  assert.deepEqual(lesson.letters.map(({ g, ex }) => [g, ex]), [['و', 'توت'], ['ت', 'تاب']]);
  assert.equal(vav.image, 'assets/media/lesson-04-vav-forms.jpg');
  assert.equal(vav.imageAlt, 'شکل‌های نشانه و');
  assert.equal(te.image, 'assets/media/lesson-04-te-forms.jpg');
  assert.equal(te.imageAlt, 'شکل‌های نشانه ت');

  for (const letter of [vav, te]) {
    const imagePath = path.join(root, 'static/class1', letter.image);
    assert.ok(fs.existsSync(imagePath), `${letter.g} form illustration should be available`);
    assert.ok(fs.statSync(imagePath).size > 1000, `${letter.g} form illustration should contain the uploaded image`);
  }
});

test('lesson 5 uses the supplied image for ن and keeps its example', () => {
  const lesson = LESSONS.find(item => item.n === 5);
  const noon = lesson.letters.find(letter => letter.g === 'ن');
  const imagePath = path.join(root, 'static/class1', noon.image);

  assert.equal(noon.ex, 'نان');
  assert.equal(noon.image, 'assets/media/lesson-05-noon-forms.jpg');
  assert.equal(noon.imageAlt, 'شکل‌های نشانه ن');
  assert.ok(fs.existsSync(imagePath), 'the ن form illustration should be available');
  assert.ok(fs.statSync(imagePath).size > 1000, 'the illustration should contain the supplied image');
});

test('lesson 6 uses the supplied image for ی and keeps its example', () => {
  const lesson = LESSONS.find(item => item.n === 6);
  const yeh = lesson.letters.find(letter => letter.g === 'ی');
  const imagePath = path.join(root, 'static/class1', yeh.image);

  assert.equal(yeh.ex, 'سیب');
  assert.equal(yeh.image, 'assets/media/lesson-06-yeh-forms.jpg');
  assert.equal(yeh.imageAlt, 'شکل‌های نشانه ی');
  assert.ok(fs.existsSync(imagePath), 'the ی form illustration should be available');
  assert.ok(fs.statSync(imagePath).size > 1000, 'the illustration should contain the supplied image');
});

test('lesson 7 removes selected words, keeps the requested vocabulary, and marks short-e sounds with kasra', () => {
  const lesson = LESSONS.find(item => item.n === 7);
  const removedWords = [
    'مهرَبان', 'هَسته', 'نوش', 'اِنسان', 'اِدارِه', 'آمادِه', 'ریزِه', 'روزنامِه',
    'ناهار', 'هَشت', 'هَوا', 'مِهر', 'هوش'
  ];

  assert.deepEqual(lesson.words, [
    'ماه', 'شَهر', 'شام', 'شَب', 'شیرین', 'شاه', 'شانِه', 'شِنا', 'شیر', 'شَربَت',
    'شاد', 'اِشارِه', 'مَدرِسه', 'شیشِه', 'شادی', 'اِمام', 'آزادِه', 'تازِه', 'روزِه', 'نامِه',
    'مِداد', 'سِمنان', 'سودابِه', 'دِراز', 'رانَندِه', 'آرِزو', 'اِسم', 'ماسِه',
    'دَبِستان', 'آسودِه', 'دانِه', 'مَراسِم'
  ]);
  assert.equal(lesson.words.length, 32);
  for (const word of removedWords) assert.ok(!lesson.words.includes(word), `${word} should be removed from lesson 7`);
  assert.deepEqual(lesson.words.filter(word => word.includes('ِ')), [
    'شانِه', 'شِنا', 'اِشارِه', 'مَدرِسه', 'شیشِه',
    'اِمام', 'آزادِه', 'تازِه', 'روزِه', 'نامِه',
    'مِداد', 'سِمنان', 'سودابِه', 'دِراز', 'رانَندِه', 'آرِزو',
    'اِسم', 'ماسِه', 'دَبِستان', 'آسودِه', 'دانِه', 'مَراسِم'
  ]);
});

test('lesson 7 adds the seven requested sentences and keeps prior removals out', () => {
  const lesson = LESSONS.find(item => item.n === 7);

  assert.deepEqual(lesson.sentences, [
    'شَب اَست.',
    'مادَرم شام داد.',
    'اِمروز دیر بِه دَبِستان رِسیدَم.',
    'سِتارِه دَر آسِمان می‌تابَد.',
    'اِسمِ بَرادَرِ آزادِه، اَمین اَست.',
    'او اَز مَدرِسه زود آمَد.',
    'مَن نامِه‌ای بِه سِتارِه دادَم.',
    'ایرانِ ما با سَربازِ ایرانی، آباد اَست.',
    'بِه روزِ مادَر، سِه روز ماندِه اَست.'
  ]);
  for (const removedSentence of [
    'ما دَر شَهر هَستیم.',
    'ماهی دَر آب اَست.',
    'هَوا سَرد اَست.',
    'مادَر شام داد.'
  ]) {
    assert.ok(!lesson.sentences.includes(removedSentence), `${removedSentence} should be removed from lesson 7`);
  }
});

test('lesson 7 adds the illustrated اِ sign with a readable example', () => {
  const lesson = LESSONS.find(item => item.n === 7);
  const shortE = lesson.letters.find(letter => letter.g === 'اِ');
  const imagePath = path.join(root, 'static/class1', shortE.image);

  assert.equal(lesson.title, 'اِ ـ ش', 'lesson 7 title should list only the independently taught signs');
  assert.deepEqual(lesson.letters.map(({ g }) => g), ['اِ', 'ش']);
  assert.equal(shortE.joinable, false);
  assert.equal(shortE.ex, 'اِشارِه');
  assert.equal(shortE.image, 'assets/media/lesson-07-alef-kasra.jpg');
  assert.equal(shortE.imageAlt, 'نشانهٔ اِ، الف با صدای کوتاه اِ');
  assert.ok(fs.existsSync(imagePath), 'the supplied اِ illustration should be available');
  assert.ok(fs.statSync(imagePath).size > 1000, 'the supplied illustration should contain the uploaded image');
});

test('lesson sentence practice includes all nine prompts in lesson 7 and enough practice elsewhere', () => {
  assert.equal(LESSONS.length, 22);
  for (const lesson of LESSONS) {
    const minimum = lesson.n === 1 || lesson.n === 2 ? 2 : lesson.n === 3 ? 5 : lesson.n === 7 ? 9 : 6;
    assert.ok(
      lesson.sentences.length >= minimum,
      `lesson ${lesson.n} needs at least ${minimum} sentences; found ${lesson.sentences.length}`
    );
  }
});

test('lesson sentence text is bold at desktop and mobile sizes', () => {
  const stylesheet = fs.readFileSync(path.join(root, 'static/class1/assets/css/style.css'), 'utf8');
  const sentenceTextRules = [...stylesheet.matchAll(/\.lesson-sentence \.txt\s*\{[^}]*\}/gs)];

  assert.equal(sentenceTextRules.length, 1, 'lesson sentences should use one viewport-independent rule');
  assert.match(sentenceTextRules[0][0], /font-size:\s*1\.6rem;/);
  assert.match(sentenceTextRules[0][0], /font-weight:\s*800;/);
});

test('lesson 3 sentence practice removes the ماما prompts and adds the requested sentences', () => {
  assert.deepEqual(LESSONS.find(lesson => lesson.n === 3).sentences, [
    'باد آمَد.',
    'بابا بادام داد.',
    'آدَم آمَد.',
    'اَسَد با داس آمَد.',
    'اَسَد بادام داد.'
  ]);
});

test('lessons 1–7 use selective fatha while other lessons retain only their useful shadda', () => {
  const entries = LESSONS.flatMap(lessonTextEntries);
  let shaddaEntries = 0;

  for (const lesson of LESSONS) {
    const lessonEntries = lessonTextEntries(lesson);
    assert.deepEqual(
      lessonEntries.filter(value => fathaPattern.test(value)),
      expectedFathaEntriesByLesson.get(lesson.n) || [],
      `lesson ${lesson.n} should use fatha only on the selected short-a examples`
    );

    assert.deepEqual(
      lessonEntries.filter(value => value.includes('ِ')),
      expectedKasraEntriesByLesson.get(lesson.n) || [],
      `lesson ${lesson.n} should use kasra only on the selected short-e sounds`
    );

    for (const value of lessonEntries) {
      assert.doesNotMatch(value, /[أإ]/, `lesson ${lesson.n} should use plain alef: ${value}`);
      const valueWithoutIntendedLesson7Kasra = lesson.n === 7 ? value.replace(/ِ/g, '') : value;
      assert.doesNotMatch(
        valueWithoutIntendedLesson7Kasra,
        nonFathaMarkPattern,
        `lesson ${lesson.n} should not add unintended vowel marks: ${value}`
      );
      if (shaddaPattern.test(value)) shaddaEntries += 1;
    }
  }

  assert.ok(shaddaEntries > 0, 'necessary shadda marks should remain');
  assert.ok(
    shaddaEntries < entries.length / 3,
    `shadda should be selective; ${shaddaEntries} of ${entries.length} entries use it`
  );

  for (const [lessonNumber, word] of [[16, 'بچّه'], [16, 'دقّت'], [18, 'معلّم'], [17, 'ذرّه']]) {
    const lesson = LESSONS.find(item => item.n === lessonNumber);
    assert.ok(lesson.words.includes(word), `lesson ${lessonNumber} should retain ${word}`);
    assert.match(word, shaddaPattern, `${word} should keep its useful shadda`);
  }
});

test('lesson 6 retains its approved vocabulary and marks every short-a sound', () => {
  const lesson = LESSONS.find(item => item.n === 6);
  const expectedWords = ["زَبان", "زور", "سیب", "زَرد", "زود", "زَمان", "ایران", "آزاد", "راز", "سیمین", "ساری", "آستین", "دینی", "ایرانی", "سینی", "اَبری", "بَستَنی", "می‌بارَد", "می‌دانَد", "بَرمی‌دارَد", "اَمین", "اَمیر", "دوربین", "مینا", "بیمار", "ایستاد", "تَمرین", "ایمان", "میناب", "زیبا", "زانو", "بازار", "سَرباز", "تَمیز", "مازَندَران", "سَبز", "ساناز", "نازنین", "بازی", "سوزَن", "اَبزار", "زیرا", "تَرازو", "زَنبور"];

  assert.equal(lesson.title, 'ای، یـ، ـیـ، ـی ـ ز');
  for (const form of ['ای', 'یـ', 'ـیـ', 'ـی']) {
    assert.ok(lesson.title.includes(form), `lesson 6 title should include the ی form ${form}`);
  }
  assert.deepEqual(lesson.words, expectedWords);
  assert.deepEqual(lesson.words.filter(word => fathaPattern.test(word)), [
    'زَبان', 'زَرد', 'زَمان', 'اَبری', 'بَستَنی', 'می‌بارَد', 'می‌دانَد', 'بَرمی‌دارَد',
    'اَمین', 'اَمیر', 'تَمرین', 'سَرباز', 'تَمیز', 'مازَندَران', 'سَبز', 'سوزَن',
    'اَبزار', 'تَرازو', 'زَنبور'
  ], 'every short-a sound in lesson 6 vocabulary should be marked for readability');
  for (const word of ['روزی', 'سیر', 'یزد', 'روز', 'یاس', 'تینا', 'آواز', 'ارزان', 'یار', 'دنیا', 'زیارَت', 'زیاد', 'زیر', 'ریز', 'مَتین']) {
    assert.ok(!lesson.words.includes(word), `lesson 6 should not include ${word}`);
  }
  for (const word of ['سیمین', 'ساری', 'آستین', 'دینی']) {
    assert.ok(lesson.words.includes(word), `lesson 6 should include ${word}`);
  }
});

test('lesson 6 retains the requested fatha-marked sentences and omits the removed prompts', () => {
  const lesson = LESSONS.find(item => item.n === 6);
  assert.deepEqual(lesson.sentences.slice(-4), [
    'ساناز با سوزَن دامَن می‌دوزَد.',
    'اَمیر میز می‌سازَد.',
    'دیروز باران می‌بارید.',
    'آن سیب زیبا اَست.'
  ]);
  assert.ok(!lesson.sentences.includes('اَمیر دَر بازی سوت زَد.'));
  assert.ok(!lesson.sentences.includes('زَمین سَرسَبز اَست.'));
  assert.ok(lesson.sentences.every(sentence => sentence.endsWith('.')));
});

test('lesson 2 title includes both new signs while vowel notation remains in other titles', () => {
  assert.equal(LESSONS.find(lesson => lesson.n === 2).title, 'د و اَ');
  assert.match(LESSONS.find(lesson => lesson.n === 7).title, /اِ/);
  assert.match(LESSONS.find(lesson => lesson.n === 8).title, /اُ/);
});
