/* =========================================================
   منطق صفحه‌های درس  |  assets/js/lesson-app.js
   ---------------------------------------------------------
   • lessons.html → دو کاشی بخش‌های نشانه‌ها
   • section.html?part=p1 → فهرست درس‌های یک بخش
   • lesson.html?n=۵ → محتوای یک درس
   نیاز دارد به: data.js، lessons.js و app.js (توابع و state)
   ========================================================= */

const TOTAL_LESSONS = 22;

function lessonByN(n) {
  return (typeof LESSONS !== "undefined" ? LESSONS : []).find((l) => l.n === Number(n));
}

function lessonsDoneMap() {
  return appState.lessonsDone || {};
}

function isLessonDone(n) {
  return !!lessonsDoneMap()[n];
}

function sentenceKey(n, i) {
  return `${n}:${i}`;
}

function isSentenceDone(n, i) {
  return !!(appState.lessonSentences || {})[sentenceKey(n, i)];
}

/* ---------- صفحه‌ی انتخاب بخش‌ها ---------- */
function initLessonsPage() {
  if (typeof LESSONS === "undefined") return;

  const done = LESSONS.filter((lesson) => isLessonDone(lesson.n)).length;
  const count = $("#starsCount");
  const bar = $("#starsBar");
  const progress = bar?.closest(".progress-track");

  if (count) count.textContent = `${faNum(done)} از ${faNum(TOTAL_LESSONS)} درس`;
  if (bar) bar.style.width = `${(done / TOTAL_LESSONS) * 100}%`;
  if (progress) progress.setAttribute("aria-valuenow", String(done));

  LESSON_PARTS.forEach((part) => {
    const lessons = LESSONS.filter((lesson) => lesson.part === part.id);
    const partDone = lessons.filter((lesson) => isLessonDone(lesson.n)).length;
    const progressLabel = $(`#${part.id}Progress`);
    const tile = $(`#sectionLink-${part.id}`);

    if (progressLabel) {
      progressLabel.textContent = `${faNum(partDone)} از ${faNum(lessons.length)} درس خوانده شده`;
    }
    if (tile) {
      tile.setAttribute("aria-label", `${part.title}، ${part.hint}، ${faNum(partDone)} درس خوانده شده از ${faNum(lessons.length)}؛ باز کردن فهرست درس‌ها`);
    }
  });
}

/* ---------- فهرست درس‌های یک بخش ---------- */
function initSectionPage() {
  const list = $("#sectionLessons");
  if (!list || typeof LESSONS === "undefined") return;

  const partId = new URLSearchParams(location.search).get("part") || "p1";
  const part = LESSON_PARTS.find((item) => item.id === partId);
  const empty = $("#sectionEmpty");

  if (!part) {
    list.hidden = true;
    if (empty) empty.hidden = false;
    return;
  }

  const lessons = LESSONS.filter((lesson) => lesson.part === part.id);
  const done = lessons.filter((lesson) => isLessonDone(lesson.n)).length;
  const title = $("#sectionTitle");
  const number = $("#sectionNumber");
  const range = $("#sectionRange");
  const description = $("#sectionDescription");
  const breadcrumb = $("#sectionBreadcrumb");
  const progress = $("#sectionProgress");
  const progressBar = $("#sectionProgressBar");
  const progressTrack = progressBar?.closest(".progress-track");

  document.title = `${part.title} | روان‌خوانی کلاس اول`;
  if (title) title.textContent = part.title;
  if (number) number.textContent = faNum(part.number);
  if (range) range.textContent = `درس‌های ${part.range}`;
  if (description) description.textContent = `نشانه‌های تازه و درس‌های ${part.hint}؛ کلمه‌ها و جمله‌سازی هر درس را جداگانه تمرین کنید.`;
  if (breadcrumb) breadcrumb.textContent = part.title;
  if (progress) progress.textContent = `${faNum(done)} از ${faNum(lessons.length)} درس`;
  if (progressBar) progressBar.style.width = `${(done / lessons.length) * 100}%`;
  if (progressTrack) {
    progressTrack.setAttribute("aria-valuemax", String(lessons.length));
    progressTrack.setAttribute("aria-valuenow", String(done));
  }

  list.innerHTML = lessons.map((lesson) => {
    const completed = isLessonDone(lesson.n);
    const words = lesson.words.slice(0, 4).map((word) => `<span class="section-word-chip">${escapeHtml(word)}</span>`).join("");
    const sampleSentence = lesson.sentences[0] || "";

    return `
      <a class="section-lesson-card ${completed ? "is-done" : ""}" href="lesson.html?n=${lesson.n}&amp;part=${part.id}">
        <div class="section-lesson-card__top">
          <span class="section-lesson-card__number">درس ${faNum(lesson.n)}</span>
          <span class="section-lesson-card__star" aria-label="${completed ? "این درس خوانده شده" : "این درس هنوز خوانده نشده"}">${completed ? "⭐" : "☆"}</span>
        </div>
        <h3>${escapeHtml(lesson.title)}</h3>
        <div class="section-lesson-card__signs">
          <span class="section-lesson-card__label">نشانه‌های این درس</span>
          <span class="letter-chips">${lesson.letters.map((letter) => `<span class="letter-chip">${escapeHtml(letter.g)}</span>`).join("")}</span>
        </div>
        <div class="section-lesson-card__examples">
          <div>
            <span class="section-lesson-card__label">کلمه‌های درس</span>
            <div class="section-word-preview">${words}</div>
          </div>
          <div>
            <span class="section-lesson-card__label">نمونه‌ی جمله‌سازی</span>
            <p class="section-lesson-card__sentence">${escapeHtml(sampleSentence)}</p>
          </div>
        </div>
        <div class="section-lesson-card__bottom">
          <span>${faNum(lesson.words.length)} کلمه · ${faNum(lesson.sentences.length)} جمله</span>
          <span class="section-lesson-card__action">رفتن به درس <span aria-hidden="true">←</span></span>
        </div>
      </a>`;
  }).join("");
}

/* ---------- صفحه‌ی یک درس ---------- */
function initLessonPage() {
  const lesson = lessonByN(new URLSearchParams(location.search).get("n") || 1) || LESSONS[0];
  const n = lesson.n;
  const part = LESSON_PARTS.find((item) => item.id === lesson.part) || LESSON_PARTS[0];

  document.title = `درس ${faNum(n)} — ${lesson.title} | روان‌خوانی کلاس اول`;

  const crumb = $("#crumbLesson");
  if (crumb) crumb.textContent = `درس ${faNum(n)}`;
  const sectionLink = $("#lessonSectionLink");
  if (sectionLink) {
    sectionLink.href = `section.html?part=${part.id}`;
    sectionLink.textContent = part.title;
  }

  const numEl = $("#lessonNum");
  if (numEl) numEl.textContent = faNum(n);

  const titleEl = $("#lessonTitle");
  if (titleEl) titleEl.textContent = `درس ${faNum(n)} — ${lesson.title}`;

  const metaEl = $("#lessonMeta");
  if (metaEl) {
    const lettersText = lesson.letters.map((x) => `«${x.g}»`).join("، ");
    metaEl.textContent = `نشانه‌های تازه: ${lettersText} · ${faNum(lesson.words.length)} کلمه · ${faNum(lesson.sentences.length)} تمرین جمله‌سازی`;
  }

  /* دکمه‌ی «خواندم» */
  const doneBtn = $("#markDone");
  const paintDone = () => {
    const isDone = isLessonDone(n);
    if (!doneBtn) return;
    doneBtn.setAttribute("aria-pressed", String(isDone));
    doneBtn.textContent = isDone ? "⭐ خوانده شد" : "☆ این درس را خواندم";
    doneBtn.classList.toggle("btn--sun", !isDone);
  };
  paintDone();

  if (doneBtn) {
    doneBtn.addEventListener("click", () => {
      const map = { ...lessonsDoneMap() };
      if (map[n]) delete map[n];
      else map[n] = true;
      updateState({ lessonsDone: map });
      paintDone();
      if (map[n]) {
        toast(n < TOTAL_LESSONS ? "آفرین! درس بعدی در انتظار شماست 🌟" : "آفرین! همه‌ی درس‌ها را تمام کردی 🎉");
      }
    });
  }

  /* نشانه‌ها */
  const lettersWrap = $("#lessonLetters");
  if (lettersWrap) {
    lettersWrap.innerHTML = lesson.letters.map((x) => `
      <button class="letter-tile" type="button" data-say="${escapeHtml(x.g + "، " + x.ex)}">
        <b>${escapeHtml(x.g)}</b>
        <small>مثل «${escapeHtml(x.ex)}»</small>
      </button>`).join("");

    lettersWrap.addEventListener("click", (e) => {
      const tile = e.target.closest(".letter-tile");
      if (tile) speak(tile.dataset.say, 0.72);
    });
  }

  /* کلمه‌ها */
  const wordsWrap = $("#lessonWords");
  if (wordsWrap) {
    wordsWrap.innerHTML = lesson.words.map((w) => `
      <button class="word-chip" type="button" data-say="${escapeHtml(w)}">${escapeHtml(w)}</button>`).join("");

    wordsWrap.addEventListener("click", (e) => {
      const chip = e.target.closest(".word-chip");
      if (!chip) return;
      speak(chip.dataset.say, 0.72);
      chip.animate(
        [{ transform: "scale(1)" }, { transform: "scale(1.07)" }, { transform: "scale(1)" }],
        { duration: 300, easing: "ease-out" }
      );
    });
  }

  const speakAll = $("#speakAllWords");
  if (speakAll) {
    speakAll.addEventListener("click", () => speak(lesson.words.join("، "), 0.75));
  }

  /* جمله‌سازی */
  const sentencesWrap = $("#lessonSentences");
  const sentencesProgress = $("#sentencesProgress");

  function renderSentences() {
    if (!sentencesWrap) return;
    sentencesWrap.innerHTML = lesson.sentences.map((s, i) => {
      const done = isSentenceDone(n, i);
      return `
        <div class="lesson-sentence ${done ? "is-done" : ""}" data-i="${i}">
          <button class="icon-btn" type="button" data-act="speak" aria-label="بلند بخوان">🔊</button>
          <span class="txt">${escapeHtml(s)}</span>
          <button class="icon-btn ${done ? "is-on" : ""}" type="button" data-act="done"
                  aria-pressed="${done}" aria-label="خواندم">✓</button>
        </div>`;
    }).join("");

    if (sentencesProgress) {
      const doneCount = lesson.sentences.filter((_, i) => isSentenceDone(n, i)).length;
      sentencesProgress.textContent = `${faNum(doneCount)} از ${faNum(lesson.sentences.length)} خوانده شد`;
    }
  }

  if (sentencesWrap) {
    sentencesWrap.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-act]");
      const row = e.target.closest(".lesson-sentence");
      if (!btn || !row) return;
      const i = Number(row.dataset.i);

      if (btn.dataset.act === "speak") {
        speak(lesson.sentences[i], 0.78);
        return;
      }

      const map = { ...(appState.lessonSentences || {}) };
      const key = sentenceKey(n, i);
      if (map[key]) delete map[key];
      else map[key] = true;
      updateState({ lessonSentences: map });
      renderSentences();
    });
    renderSentences();
  }

  /* متن کوتاه */
  const textBlock = $("#lessonTextBlock");
  const textEl = $("#lessonText");
  if (textBlock && textEl) {
    if (lesson.text) {
      textBlock.hidden = false;
      textEl.textContent = lesson.text;
      const speakText = $("#speakText");
      if (speakText) speakText.addEventListener("click", () => speak(lesson.text, 0.78));
    } else {
      textBlock.hidden = true;
    }
  }

  /* درس قبل / بعد */
  const prev = $("#prevLesson");
  const next = $("#nextLesson");
  if (prev) {
    const previousLesson = lessonByN(n - 1);
    if (previousLesson) prev.href = `lesson.html?n=${previousLesson.n}&part=${previousLesson.part}`;
    else { prev.href = "lessons.html"; prev.textContent = "→ انتخاب بخش‌ها"; }
  }
  if (next) {
    const nextLesson = lessonByN(n + 1);
    if (nextLesson) next.href = `lesson.html?n=${nextLesson.n}&part=${nextLesson.part}`;
    else { next.href = "lessons.html"; next.textContent = "پایان درس‌ها ✓"; }
  }
}

/* ---------- راه‌اندازی ---------- */
function bootLessonPages() {
  const page = document.body.dataset.page;
  if (page === "lessons") initLessonsPage();
  if (page === "section") initSectionPage();
  if (page === "lesson") initLessonPage();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootLessonPages);
} else {
  bootLessonPages();
}
