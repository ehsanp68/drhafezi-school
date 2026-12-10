/* =========================================================
   منطق صفحه‌های درس  |  assets/js/lesson-app.js
   ---------------------------------------------------------
   • lessons.html → فهرست ۱۰ نگاره + ۲۲ درس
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

/* ---------- فهرست درس‌ها ---------- */
function initLessonsPage() {
  const negarehGrid = $("#negarehGrid");
  const partsWrap = $("#lessonParts");
  if (!negarehGrid || !partsWrap || typeof LESSONS === "undefined") return;

  /* نگاره‌ها */
  negarehGrid.innerHTML = NEGAREH.map((g) => `
    <div class="negareh-item">
      <b>${faNum(g.n)}</b>
      <span>${escapeHtml(g.title)}${g.poem ? `<small>با هم بخوانیم: ${escapeHtml(g.poem)}</small>` : ""}</span>
    </div>`).join("");

  /* بخش‌ها */
  partsWrap.innerHTML = LESSON_PARTS.map((part) => {
    const items = LESSONS.filter((l) => l.part === part.id);
    return `
      <section aria-labelledby="part-${part.id}">
        <div class="part-head">
          <h2 id="part-${part.id}">${escapeHtml(part.title)}</h2>
          <p>${escapeHtml(part.hint)}</p>
        </div>
        <div class="lessons-grid">
          ${items.map((l) => `
            <a class="lesson-card ${isLessonDone(l.n) ? "is-done" : ""}" href="lesson.html?n=${l.n}">
              <span class="star" aria-hidden="true">${isLessonDone(l.n) ? "⭐" : "☆"}</span>
              <span class="num">${faNum(l.n)}</span>
              <h3>${escapeHtml(l.title)}</h3>
              <span class="letter-chips">
                ${l.letters.map((x) => `<span class="letter-chip">${escapeHtml(x.g)}</span>`).join("")}
              </span>
              <span class="counts">${faNum(l.words.length)} کلمه${l.text ? " · متن کوتاه" : ""}</span>
            </a>`).join("")}
        </div>
      </section>`;
  }).join("");

  /* نوار پیشرفت */
  const done = LESSONS.filter((l) => isLessonDone(l.n)).length;
  const count = $("#starsCount");
  const bar = $("#starsBar");
  if (count) count.textContent = `${faNum(done)} از ${faNum(TOTAL_LESSONS)} درس`;
  if (bar) bar.style.width = `${(done / TOTAL_LESSONS) * 100}%`;
}

/* ---------- صفحه‌ی یک درس ---------- */
function initLessonPage() {
  const lesson = lessonByN(new URLSearchParams(location.search).get("n") || 1) || LESSONS[0];
  const n = lesson.n;

  document.title = `درس ${faNum(n)} — ${lesson.title} | روان‌خوانی کلاس اول`;

  const crumb = $("#crumbLesson");
  if (crumb) crumb.textContent = `درس ${faNum(n)}`;

  const numEl = $("#lessonNum");
  if (numEl) numEl.textContent = faNum(n);

  const titleEl = $("#lessonTitle");
  if (titleEl) titleEl.textContent = `درس ${faNum(n)} — ${lesson.title}`;

  const metaEl = $("#lessonMeta");
  if (metaEl) {
    const lettersText = lesson.letters.map((x) => `«${x.g}»`).join("، ");
    metaEl.textContent = `نشانه‌های تازه: ${lettersText} · ${faNum(lesson.words.length)} کلمه · ${faNum(lesson.sentences.length)} جمله`;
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

  /* جمله‌ها */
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
    if (n > 1) prev.href = `lesson.html?n=${n - 1}`;
    else { prev.href = "lessons.html"; prev.textContent = "→ همه‌ی درس‌ها"; }
  }
  if (next) {
    if (n < TOTAL_LESSONS) next.href = `lesson.html?n=${n + 1}`;
    else { next.href = "lessons.html"; next.textContent = "پایان درس‌ها ✓"; }
  }
}

/* ---------- راه‌اندازی ---------- */
function bootLessonPages() {
  const page = document.body.dataset.page;
  if (page === "lessons") initLessonsPage();
  if (page === "lesson") initLessonPage();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootLessonPages);
} else {
  bootLessonPages();
}
