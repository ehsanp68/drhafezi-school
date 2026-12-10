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

const LESSON_ARABIC_BASE_PATTERN = /^[\u0621-\u063A\u0641-\u064A\u0671-\u06D3]$/u;
const LESSON_ARABIC_MARK_PATTERN = /^[\u064B-\u065F\u0670]$/u;

function splitLessonClusters(text) {
  const clusters = [];
  for (const character of Array.from(String(text))) {
    if (LESSON_ARABIC_MARK_PATTERN.test(character) && clusters.length > 0) {
      const previousCluster = clusters[clusters.length - 1];
      const previousBase = Array.from(previousCluster)[0];
      if (LESSON_ARABIC_BASE_PATTERN.test(previousBase)) {
        clusters[clusters.length - 1] += character;
        continue;
      }
    }
    clusters.push(character);
  }
  return clusters;
}

function lessonSignMatchesAt(clusters, start, pattern) {
  if (pattern.length === 1 && LESSON_ARABIC_MARK_PATTERN.test(pattern[0])) {
    return !!clusters[start]?.includes(pattern[0]);
  }
  if (start + pattern.length > clusters.length) return false;

  for (let offset = 0; offset < pattern.length; offset += 1) {
    const expected = pattern[offset];
    const actual = clusters[start + offset];
    const expectedBase = Array.from(expected)[0];
    if (!LESSON_ARABIC_BASE_PATTERN.test(expectedBase)) {
      if (actual !== expected) return false;
      continue;
    }

    const actualBase = Array.from(actual)[0];
    if (actualBase !== expectedBase) return false;
    if (Array.from(expected).length > 1 && !actual.startsWith(expected)) return false;
  }
  return true;
}

function highlightLessonSigns(text, lesson) {
  const clusters = splitLessonClusters(text);
  const signPatterns = (lesson.letters || [])
    .map((letter) => splitLessonClusters(letter.g))
    .filter((pattern) => pattern.length > 0)
    .sort((first, second) => second.length - first.length);
  const html = [];

  for (let index = 0; index < clusters.length;) {
    const match = signPatterns.find((pattern) => lessonSignMatchesAt(clusters, index, pattern));
    if (match) {
      const matchedText = clusters.slice(index, index + match.length).join("");
      html.push(`<span class="lesson-sign-highlight">${escapeHtml(matchedText)}</span>`);
      index += match.length;
    } else {
      html.push(escapeHtml(clusters[index]));
      index += 1;
    }
  }

  return html.join("");
}

let lessonWordPlayer = null;
let lessonWordPlayRequest = 0;
let lessonWordStopTimer = null;
let lessonWordStopHandler = null;
let lessonWordSeekHandler = null;

function stopLessonWordAudio() {
  lessonWordPlayRequest += 1;
  if (lessonWordStopTimer) clearTimeout(lessonWordStopTimer);
  lessonWordStopTimer = null;
  if (lessonWordPlayer) {
    lessonWordPlayer.onloadedmetadata = null;
    lessonWordPlayer.onerror = null;
    if (lessonWordSeekHandler) lessonWordPlayer.removeEventListener("seeked", lessonWordSeekHandler);
    if (lessonWordStopHandler) lessonWordPlayer.removeEventListener("timeupdate", lessonWordStopHandler);
    lessonWordPlayer.pause();
  }
  lessonWordStopHandler = null;
  lessonWordSeekHandler = null;
}

function playLessonAudioRange(src, start, end, fallbackText, rate = 0.72) {
  if (!src || typeof Audio === "undefined") return speak(fallbackText, rate);

  stopLessonWordAudio();
  const request = ++lessonWordPlayRequest;
  const player = lessonWordPlayer || (lessonWordPlayer = new Audio());
  const sourceUrl = new URL(src, document.baseURI).href;

  if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel();
  player.preload = "auto";

  const fallback = () => {
    if (request !== lessonWordPlayRequest) return;
    stopLessonWordAudio();
    speak(fallbackText, rate);
  };

  const startPlayback = () => {
    if (request !== lessonWordPlayRequest) return;
    player.onloadedmetadata = null;

    const duration = player.duration;
    const rangeEnd = Math.min(end, duration);
    if (!Number.isFinite(duration) || rangeEnd <= start) {
      fallback();
      return;
    }

    const startTime = Math.max(0, Math.min(start, duration - 0.02));
    const beginSegmentPlayback = () => {
      if (request !== lessonWordPlayRequest) return;
      if (lessonWordSeekHandler) player.removeEventListener("seeked", lessonWordSeekHandler);
      lessonWordSeekHandler = null;

      const finishIfReady = () => {
        if (request !== lessonWordPlayRequest || player.currentTime < rangeEnd) return;
        player.pause();
        player.onerror = null;
        if (lessonWordStopTimer) clearTimeout(lessonWordStopTimer);
        lessonWordStopTimer = null;
        if (lessonWordStopHandler) player.removeEventListener("timeupdate", lessonWordStopHandler);
        lessonWordStopHandler = null;
      };
      lessonWordStopHandler = finishIfReady;
      player.addEventListener("timeupdate", finishIfReady);

      const monitorPlayback = () => {
        if (request !== lessonWordPlayRequest) return;
        finishIfReady();
        if (request === lessonWordPlayRequest && !player.paused) {
          lessonWordStopTimer = setTimeout(monitorPlayback, 60);
        }
      };

      const playback = player.play();
      if (playback && typeof playback.then === "function") playback.then(monitorPlayback).catch(fallback);
      else monitorPlayback();
    };

    if (Math.abs(player.currentTime - startTime) <= 0.02) {
      beginSegmentPlayback();
      return;
    }

    lessonWordSeekHandler = beginSegmentPlayback;
    player.addEventListener("seeked", lessonWordSeekHandler, { once: true });
    try {
      player.currentTime = startTime;
    } catch (error) {
      fallback();
      return;
    }

  };

  const sourceChanged = player.src !== sourceUrl;
  if (sourceChanged) player.src = sourceUrl;
  if (!sourceChanged && player.readyState >= 1) {
    startPlayback();
  } else {
    player.onloadedmetadata = startPlayback;
    player.onerror = fallback;
    if (sourceChanged) player.load();
  }
}

function playLessonAudioFile(src, fallbackText, rate = 0.72) {
  if (!src || typeof Audio === "undefined") return speak(fallbackText, rate);

  stopLessonWordAudio();
  const request = ++lessonWordPlayRequest;
  const player = new Audio();
  lessonWordPlayer = player;
  player.preload = "auto";
  const sourceUrl = new URL(src, document.baseURI).href;

  if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel();

  const fallback = () => {
    if (request !== lessonWordPlayRequest) return;
    stopLessonWordAudio();
    speak(fallbackText, rate);
  };
  player.onerror = fallback;
  player.src = sourceUrl;

  try {
    const playback = player.play();
    if (playback && typeof playback.then === "function") playback.catch(fallback);
  } catch (error) {
    fallback();
  }
}

function playLessonWord(lessonNumber, wordIndex, fallbackText) {
  const lessonAudio = typeof LESSON_WORD_AUDIO === "undefined" ? null : LESSON_WORD_AUDIO[lessonNumber];
  const wordOverride = lessonAudio?.wordOverrides?.[wordIndex];
  if (wordOverride?.src) return playLessonAudioFile(wordOverride.src, fallbackText, 0.72);
  const segment = lessonAudio?.segments?.[wordIndex];
  if (!lessonAudio || !segment) return speak(fallbackText, 0.72);
  return playLessonAudioRange(lessonAudio.src, segment[0], segment[1], fallbackText, 0.72);
}

function playAllLessonWords(lessonNumber, words) {
  const lessonAudio = typeof LESSON_WORD_AUDIO === "undefined" ? null : LESSON_WORD_AUDIO[lessonNumber];
  const first = lessonAudio?.segments?.[0];
  const last = lessonAudio?.segments?.[lessonAudio.segments.length - 1];
  if (!lessonAudio || !first || !last) return speak(words.join("، "), 0.75);
  return playLessonAudioRange(lessonAudio.src, first[0], last[1], words.join("، "), 0.75);
}

/* ---------- صفحه‌ی انتخاب بخش‌ها ---------- */
function initLessonsPage() {
  LESSON_PARTS.forEach((part) => {
    const button = $(`#sectionLink-${part.id}`);
    if (button) button.setAttribute("aria-label", part.title);
  });
}

/* ---------- فهرست درس‌ها و دکمه‌های نشانه‌ها ---------- */
function initSectionPage() {
  const list = $("#sectionLessons");
  if (!list || typeof LESSONS === "undefined") return;

  const partId = new URLSearchParams(location.search).get("part") || "p1";
  const part = LESSON_PARTS.find((item) => item.id === partId);
  const empty = $("#sectionEmpty");
  const title = $("#sectionTitle");

  if (!part) {
    list.hidden = true;
    if (empty) empty.hidden = false;
    return;
  }

  const lessons = LESSONS
    .filter((lesson) => lesson.part === part.id)
    .sort((first, second) => first.n - second.n);

  document.title = `${part.title} | روان‌خوانی کلاس اول`;
  if (title) title.textContent = part.title;

  list.innerHTML = lessons.map((lesson) => {
    const lessonUrl = `lesson.html?n=${lesson.n}&amp;part=${part.id}`;
    const signButtons = lesson.letters.map((letter) => {
      const sign = encodeURIComponent(letter.g);
      const signLabel = `نشانه ${letter.g}، درس ${faNum(lesson.n)}؛ ${lesson.title}`;
      return `
        <a class="syllabus-sign-button" href="${lessonUrl}&amp;sign=${sign}#lettersBlock" aria-label="${escapeHtml(signLabel)}">
          <span>${escapeHtml(letter.g)}</span>
        </a>`;
    }).join("");

    return `
      <article class="syllabus-lesson-card">
        <div class="syllabus-lesson-card__heading">
          <div class="syllabus-lesson-card__title-wrap">
            <span class="syllabus-lesson-card__number">درس ${faNum(lesson.n)}</span>
            <h2>${escapeHtml(lesson.title)}</h2>
          </div>
          <a class="syllabus-lesson-card__open" href="${lessonUrl}">
            کلمه‌ها و جمله‌سازی <span aria-hidden="true">←</span>
          </a>
        </div>
        <div class="syllabus-sign-list" aria-label="نشانه‌های درس ${faNum(lesson.n)}">
          ${signButtons}
        </div>
      </article>`;
  }).join("");
}

/* ---------- صفحه‌ی یک درس ---------- */
function initLessonPage() {
  const params = new URLSearchParams(location.search);
  const lesson = lessonByN(params.get("n") || 1) || LESSONS[0];
  const selectedSign = params.get("sign");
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
  if (titleEl) titleEl.innerHTML = highlightLessonSigns(`درس ${faNum(n)} — ${lesson.title}`, lesson);

  const metaEl = $("#lessonMeta");
  if (metaEl) {
    const lettersText = lesson.letters.map((x) => `«${highlightLessonSigns(x.g, lesson)}»`).join("، ");
    metaEl.innerHTML = `نشانه‌های تازه: ${lettersText} · ${escapeHtml(faNum(lesson.words.length))} کلمه · ${escapeHtml(faNum(lesson.sentences.length))} تمرین جمله‌سازی`;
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
      <button class="letter-tile ${x.g === selectedSign ? "is-selected" : ""}" type="button" data-say="${escapeHtml(x.g + "، " + x.ex)}" aria-pressed="${x.g === selectedSign}">
        <b>${highlightLessonSigns(x.g, lesson)}</b>
        <small>مثل «${highlightLessonSigns(x.ex, lesson)}»</small>
      </button>`).join("");

    lettersWrap.addEventListener("click", (e) => {
      const tile = e.target.closest(".letter-tile");
      if (tile) speak(tile.dataset.say, 0.72);
    });
  }

  /* کلمه‌ها */
  const wordsWrap = $("#lessonWords");
  if (wordsWrap) {
    wordsWrap.innerHTML = lesson.words.map((w, i) => `
      <button class="word-chip" type="button" data-word-index="${i}" data-say="${escapeHtml(w)}">${highlightLessonSigns(w, lesson)}</button>`).join("");

    wordsWrap.addEventListener("click", (e) => {
      const chip = e.target.closest(".word-chip");
      if (!chip) return;
      const wordIndex = Number(chip.dataset.wordIndex);
      playLessonWord(n, wordIndex, chip.dataset.say);
      chip.animate(
        [{ transform: "scale(1)" }, { transform: "scale(1.07)" }, { transform: "scale(1)" }],
        { duration: 300, easing: "ease-out" }
      );
    });
  }

  const speakAll = $("#speakAllWords");
  if (speakAll) {
    speakAll.addEventListener("click", () => playAllLessonWords(n, lesson.words));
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
          <span class="txt">${highlightLessonSigns(s, lesson)}</span>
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
      textEl.innerHTML = highlightLessonSigns(lesson.text, lesson);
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
