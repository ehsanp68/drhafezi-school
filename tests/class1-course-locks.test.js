const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const class1 = path.join(root, 'static/class1');
const lessonAppSource = fs.readFileSync(path.join(class1, 'assets/js/lesson-app.js'), 'utf8');
const appSource = fs.readFileSync(path.join(class1, 'assets/js/app.js'), 'utf8');
const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/style.css'), 'utf8');
const lessonDataSource = fs.readFileSync(path.join(class1, 'assets/js/lessons.js'), 'utf8');
const { LESSONS, LESSON_PARTS } = new Function(`${lessonDataSource}\nreturn { LESSONS, LESSON_PARTS };`)();
const lessonLockMessage = 'هنوز این نشانه رو بهتون آموزش ندادیم، به زودی به این نشانه می رسیم';
const sectionLockMessage = 'به زودی این نشانه ها رو یاد می گیری';
const isLockedLessonNumber = number => Number(number) >= 8 && Number(number) <= 15;

function extractFunction(source, name) {
  const match = source.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n\\}`));
  assert.ok(match, `function ${name} should exist`);
  return match[0];
}

test('lesson 7 is permanently unlocked while lessons 8 through 15 remain locked', () => {
  const firstMatch = lessonAppSource.match(/const LOCKED_LESSON_FIRST = (\d+);/);
  const lastMatch = lessonAppSource.match(/const LOCKED_LESSON_LAST = (\d+);/);
  assert.ok(firstMatch, 'the first locked lesson should be configured');
  assert.ok(lastMatch, 'the last locked lesson should be configured');

  const isLocked = new Function(
    'LOCKED_LESSON_FIRST',
    'LOCKED_LESSON_LAST',
    `${extractFunction(lessonAppSource, 'isLockedLessonNumber')}\nreturn isLockedLessonNumber;`
  )(Number(firstMatch[1]), Number(lastMatch[1]));

  assert.equal(isLocked(6), false);
  assert.equal(isLocked(7), false);
  assert.equal(isLocked(8), true);
  assert.equal(isLocked(15), true);
  assert.equal(isLocked(16), false);
});

test('direct navigation to lesson 7 passes the lock guard', () => {
  const lesson = LESSONS.find(item => item.n === 7);
  const initLessonPage = extractFunction(lessonAppSource, 'initLessonPage');
  const document = { title: '' };
  let lockedPageShown = false;

  new Function(
    '$', 'LESSONS', 'LESSON_PARTS', 'location', 'document', 'lessonByN', 'isLockedLessonNumber',
    'showLockedCoursePage', 'preloadLessonWordTrack', 'faNum', 'isLessonDone', 'initWordBuilder',
    `${initLessonPage}\ninitLessonPage();`
  )(
    () => null,
    LESSONS,
    LESSON_PARTS,
    { search: '?n=7' },
    document,
    number => LESSONS.find(item => item.n === Number(number)),
    isLockedLessonNumber,
    () => { lockedPageShown = true; },
    () => {},
    value => String(value),
    () => false,
    () => {}
  );

  assert.equal(lockedPageShown, false);
  assert.equal(document.title, `درس 7 — ${lesson.title} | روان‌خوانی کلاس اول`);
});

function makeElement() {
  const attributes = {};
  const handlers = {};
  return {
    attributes,
    handlers,
    dataset: {},
    hidden: false,
    textContent: '',
    innerHTML: '',
    setAttribute(name, value) { attributes[name] = String(value); },
    getAttribute(name) { return attributes[name] ?? null; },
    addEventListener(name, handler) { handlers[name] = handler; }
  };
}

function runSectionPage(partId) {
  const list = makeElement();
  const empty = makeElement();
  const title = makeElement();
  const main = makeElement();
  const document = { title: '' };
  const notices = [];
  const showLockedPracticeNotice = (lockedPage, options) => notices.push({ lockedPage, options });
  const showLockedCoursePage = extractFunction(lessonAppSource, 'showLockedCoursePage');
  const coursePage = new Function('$', 'document', 'showLockedPracticeNotice', `${showLockedCoursePage}\nreturn showLockedCoursePage;`)(
    selector => ({ '#main': main }[selector] || null),
    document,
    showLockedPracticeNotice
  );
  const elements = { '#sectionLessons': list, '#sectionEmpty': empty, '#sectionTitle': title, '#main': main };
  const initSectionPage = extractFunction(lessonAppSource, 'initSectionPage');
  new Function(
    '$', 'LESSONS', 'LESSON_PARTS', 'location', 'document', 'faNum', 'escapeHtml',
    'isLockedLessonNumber', 'showLockedPracticeNotice', 'showLockedCoursePage', 'LOCKED_LESSON_MESSAGE', 'LOCKED_PART_TWO_MESSAGE',
    `${initSectionPage}\ninitSectionPage();`
  )(
    selector => elements[selector] || null,
    LESSONS,
    LESSON_PARTS,
    { search: `?part=${partId}` },
    document,
    value => String(value),
    value => String(value).replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]),
    isLockedLessonNumber,
    showLockedPracticeNotice,
    coursePage,
    lessonLockMessage,
    sectionLockMessage
  );
  return { list, empty, main, document, notices };
}

test('lesson 7 is directly open while lessons 8 through 15 use red no-entry buttons', () => {
  const { list, notices } = runSectionPage('p1');
  const lockedLinks = [...list.innerHTML.matchAll(/<a class="syllabus-lesson-card__open syllabus-lesson-card__open--locked" href="#locked-lesson-(\d+)"([^>]*)>/g)];
  assert.deepEqual(lockedLinks.map(([, number]) => Number(number)), [8, 9, 10, 11, 12, 13, 14, 15]);
  assert.equal((list.innerHTML.match(/syllabus-lesson-card--locked"/g) || []).length, 8);
  assert.equal((list.innerHTML.match(/class="syllabus-lesson-card__no-entry-icon"/g) || []).length, 8);
  assert.equal((list.innerHTML.match(/<circle cx="12" cy="12" r="8\.5"\/>/g) || []).length, 8);
  assert.equal((list.innerHTML.match(/<path d="M5\.5 12h13"\/>/g) || []).length, 8);
  assert.equal((list.innerHTML.match(/> این درس قفل است/g) || []).length, 8);
  const lesson7Card = [...list.innerHTML.matchAll(/<article class="syllabus-lesson-card[^>]*>[\s\S]*?<\/article>/g)]
    .map(([card]) => card)
    .find(card => card.includes('href="lesson.html?n=7&amp;part=p1"'));
  assert.ok(lesson7Card, 'lesson 7 should have a direct entry card');
  assert.deepEqual(
    [...lesson7Card.matchAll(/<span class="syllabus-sign-chip">([^<]+)<\/span>/g)].map(([, sign]) => sign),
    ['اِ', 'ش'],
    'the section list should not repeat ه because it is included in the اِ illustration'
  );
  assert.doesNotMatch(list.innerHTML, /data-locked-lesson="7"|locked-lesson-7/);
  assert.doesNotMatch(list.innerHTML, /lesson\.html\?n=(?:8|9|10|11|12|13|14|15)(?:&|&amp;)/);

  for (const [, number, attributes] of lockedLinks) {
    assert.match(attributes, new RegExp(`data-locked-lesson="${number}"`));
    assert.match(attributes, /aria-haspopup="dialog"/);
    assert.match(attributes, /aria-disabled="true"/);
  }

  const link = { dataset: { lockedLesson: '8' } };
  let prevented = false;
  list.handlers.click({
    target: { closest(selector) { return selector === 'a[data-locked-lesson]' ? link : null; } },
    preventDefault() { prevented = true; }
  });
  assert.equal(prevented, true);
  assert.deepEqual(notices, [{
    lockedPage: false,
    options: { message: lessonLockMessage, title: 'درس 8 فعلاً قفل است' }
  }]);
});

test('the second-sign-section card is visibly locked and clicking it shows the requested message', () => {
  const html = fs.readFileSync(path.join(class1, 'lessons.html'), 'utf8');
  const card = html.match(/<a class="lesson-choice lesson-choice--two lesson-choice--locked"[^>]*>[\s\S]*?<\/a>/)?.[0];
  assert.ok(card, 'the second section card should remain visible');
  assert.match(card, /href="#locked-part-p2"/);
  assert.match(card, /data-locked-section="p2"/);
  assert.match(card, /aria-disabled="true"/);
  assert.match(card, /aria-haspopup="dialog"/);
  assert.match(card, /class="lesson-choice__lock-badge"/);
  assert.match(card, /class="lesson-choice__arrow lesson-choice__arrow--locked"/);

  const initLessonsPage = extractFunction(lessonAppSource, 'initLessonsPage');
  const firstLink = makeElement();
  const secondLink = makeElement();
  const links = { '#sectionLink-p1': firstLink, '#sectionLink-p2': secondLink };
  const notices = [];
  new Function('$', 'LESSON_PARTS', 'showLockedPracticeNotice', 'LOCKED_PART_TWO_MESSAGE', `${initLessonsPage}\ninitLessonsPage();`)(
    selector => links[selector] || null,
    LESSON_PARTS,
    (lockedPage, options) => notices.push({ lockedPage, options }),
    sectionLockMessage
  );
  assert.equal(secondLink.getAttribute('aria-disabled'), 'true');
  assert.equal(secondLink.getAttribute('aria-haspopup'), 'dialog');
  assert.equal(secondLink.getAttribute('aria-label'), 'نشانه‌ها بخش دوم، به زودی در دسترس است');

  let prevented = false;
  secondLink.handlers.click({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.deepEqual(notices, [{
    lockedPage: false,
    options: { message: sectionLockMessage, title: 'بخش دوم نشانه‌ها فعلاً قفل است' }
  }]);
});

test('direct access to locked lessons and the second section hides lesson content and offers a safe return', () => {
  const coursePageSource = extractFunction(lessonAppSource, 'showLockedCoursePage');
  const initLessonPage = extractFunction(lessonAppSource, 'initLessonPage');

  for (const [lessonNumber, expectedMessage, expectedTitle, expectedReturn] of [
    [8, lessonLockMessage, 'درس 8 فعلاً قفل است', 'section.html?part=p1'],
    [9, lessonLockMessage, 'درس 9 فعلاً قفل است', 'section.html?part=p1'],
    [16, sectionLockMessage, 'بخش دوم نشانه‌ها فعلاً قفل است', 'lessons.html']
  ]) {
    const main = makeElement();
    const document = { title: '' };
    const notices = [];
    const showLockedPracticeNotice = (lockedPage, options) => notices.push({ lockedPage, options });
    const coursePage = new Function('$', 'document', 'showLockedPracticeNotice', `${coursePageSource}\nreturn showLockedCoursePage;`)(
      selector => selector === '#main' ? main : null,
      document,
      showLockedPracticeNotice
    );
    new Function(
      '$', 'LESSONS', 'LESSON_PARTS', 'location', 'document', 'lessonByN',
      'isLockedLessonNumber', 'faNum', 'showLockedPracticeNotice', 'showLockedCoursePage', 'LOCKED_LESSON_MESSAGE', 'LOCKED_PART_TWO_MESSAGE',
      `${initLessonPage}\ninitLessonPage();`
    )(
      selector => selector === '#main' ? main : null,
      LESSONS,
      LESSON_PARTS,
      { search: `?n=${lessonNumber}` },
      document,
      number => LESSONS.find(lesson => lesson.n === Number(number)),
      isLockedLessonNumber,
      value => String(value),
      showLockedPracticeNotice,
      coursePage,
      lessonLockMessage,
      sectionLockMessage
    );
    assert.equal(main.hidden, true, `lesson ${lessonNumber} should be hidden on direct navigation`);
    assert.equal(main.getAttribute('aria-hidden'), 'true');
    assert.equal(document.title, `${expectedTitle} | روان‌خوانی کلاس اول`);
    assert.deepEqual(notices, [{
      lockedPage: true,
      options: {
        message: expectedMessage,
        title: expectedTitle,
        returnUrl: expectedReturn,
        buttonText: lessonNumber >= 16 ? 'بازگشت به انتخاب بخش‌ها' : 'بازگشت به فهرست درس‌ها'
      }
    }]);
  }

  const { main, notices } = runSectionPage('p2');
  assert.equal(main.hidden, true, 'direct access to part two should hide the page');
  assert.equal(main.getAttribute('aria-hidden'), 'true');
  assert.deepEqual(notices, [{
    lockedPage: true,
    options: {
      message: sectionLockMessage,
      title: 'بخش دوم نشانه‌ها فعلاً قفل است',
      returnUrl: 'lessons.html',
      buttonText: 'بازگشت به انتخاب بخش‌ها'
    }
  }]);
});

test('locked notices preserve the new copy and use the existing accessible dialog safely', () => {
  assert.ok(lessonAppSource.includes(lessonLockMessage));
  assert.ok(lessonAppSource.includes(sectionLockMessage));
  assert.match(appSource, /function showLockedPracticeNotice\(lockedPage = false, options = \{\}\)/);
  assert.match(appSource, /lockedPracticeNotice\.querySelector\("\.locked-practice-card__message"\)\.textContent = message/);
  assert.match(appSource, /window\.location\.replace\(lockedPracticeNotice\.dataset\.returnUrl \|\| "index\.html"\)/);
  assert.match(appSource, /role="alertdialog" aria-modal="true"/);
  assert.match(stylesheet, /\.lesson-choice__lock-badge\s*\{/);
  assert.match(stylesheet, /\.lesson-choice__arrow--locked svg\s*\{/);
  assert.match(stylesheet, /\.syllabus-lesson-card--locked\s*\{[^}]*border-color:\s*#fecaca;[^}]*background:\s*linear-gradient\(145deg,\s*#fff 58%,\s*#fff1f2\);/s);
  assert.match(stylesheet, /\.syllabus-lesson-card__open--locked\s*\{[^}]*border-color:\s*#b91c1c;[^}]*background:\s*linear-gradient\(135deg,\s*#ef4444,\s*#dc2626 62%,\s*#b91c1c\);/s);
  assert.match(stylesheet, /\.syllabus-lesson-card__open--locked:hover\s*\{[^}]*background:\s*linear-gradient\(135deg,\s*#dc2626,\s*#b91c1c\);/s);
  assert.match(stylesheet, /\.syllabus-lesson-card__no-entry-icon circle\s*\{[^}]*fill:\s*#dc2626;/s);
  assert.match(stylesheet, /\.syllabus-lesson-card__no-entry-icon path\s*\{[^}]*stroke:\s*#fff;/s);
  assert.doesNotMatch(stylesheet, /\.syllabus-lesson-card__open--locked[^}]*#(?:8b681b|98752a|755418|62450e)/);
});
