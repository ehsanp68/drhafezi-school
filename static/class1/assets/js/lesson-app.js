/* =========================================================
   منطق صفحه‌های درس  |  assets/js/lesson-app.js
   ---------------------------------------------------------
   • lessons.html → دو کاشی بخش‌های نشانه‌ها
   • section.html?part=p1 → فهرست درس‌های یک بخش
   • lesson.html?n=۵ → محتوای یک درس
   نیاز دارد به: data.js، lessons.js و app.js (توابع و state)
   ========================================================= */

const TOTAL_LESSONS = 22;
const LOCKED_LESSON_FIRST = 8;
const LOCKED_LESSON_LAST = 15;
const LOCKED_LESSON_MESSAGE = "هنوز این نشانه رو بهتون آموزش ندادیم، به زودی به این نشانه می رسیم";
const LOCKED_PART_TWO_MESSAGE = "به زودی این نشانه ها رو یاد می گیری";

function isLockedLessonNumber(n) {
  const number = Number(n);
  return number >= LOCKED_LESSON_FIRST && number <= LOCKED_LESSON_LAST;
}

function showLockedCoursePage(message, title, returnUrl, buttonText) {
  const main = $("#main");
  if (main) {
    main.hidden = true;
    main.setAttribute("aria-hidden", "true");
  }
  document.title = `${title} | روان‌خوانی کلاس اول`;
  showLockedPracticeNotice(true, { message, title, returnUrl, buttonText });
}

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

const LESSON_SEVEN_FINAL_HEH_WORD_PATTERNS = [
  "ماه", "شاه", "شانِه", "مَدرِسه",
  "آزادِه", "تازِه", "روزِه", "نامِه"
]
  .map((word) => splitLessonClusters(word));

function lessonSevenFinalHehMatchesAt(clusters, index) {
  if (clusters[index] !== "ه") return false;
  const isBoundary = (cluster) => !cluster || !LESSON_ARABIC_BASE_PATTERN.test(Array.from(cluster)[0]);

  return LESSON_SEVEN_FINAL_HEH_WORD_PATTERNS.some((pattern) => {
    const start = index - pattern.length + 1;
    return start >= 0 &&
      lessonSignMatchesAt(clusters, start, pattern) &&
      isBoundary(clusters[start - 1]) &&
      isBoundary(clusters[index + 1]);
  });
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
    const isLessonSevenTargetHeh = lesson.n === 7 && lessonSevenFinalHehMatchesAt(clusters, index);
    if (match || isLessonSevenTargetHeh) {
      const matchedLength = match ? match.length : 1;
      const matchedText = clusters.slice(index, index + matchedLength).join("");
      html.push(`<span class="lesson-sign-highlight">${escapeHtml(matchedText)}</span>`);
      index += matchedLength;
    } else {
      html.push(escapeHtml(clusters[index]));
      index += 1;
    }
  }

  return html.join("");
}

const WORD_BUILDER_MARK_PATTERN = /^\p{M}$/u;
const WORD_BUILDER_JOINER_PATTERN = /[\u200c\u200d]/g;
const WORD_BUILDER_MULTI_CHAR_SOUNDS = ["خوا"];

function splitWordIntoSounds(word) {
  const clusters = [];
  for (const character of Array.from(String(word))) {
    if (WORD_BUILDER_MARK_PATTERN.test(character) && clusters.length > 0) {
      clusters[clusters.length - 1] += character;
      continue;
    }
    if ((character === "\u200c" || character === "\u200d") && clusters.length > 0) {
      clusters[clusters.length - 1] += character;
      continue;
    }
    clusters.push(character);
  }

  const sounds = [];
  for (let index = 0; index < clusters.length;) {
    const matchingSign = WORD_BUILDER_MULTI_CHAR_SOUNDS.find((sign) => {
      const signLength = Array.from(sign).length;
      const candidate = clusters
        .slice(index, index + signLength)
        .join("")
        .replace(WORD_BUILDER_JOINER_PATTERN, "");
      return candidate === sign;
    });
    const soundLength = matchingSign ? Array.from(matchingSign).length : 1;
    const value = clusters.slice(index, index + soundLength).join("");
    sounds.push({ value, label: value.replace(WORD_BUILDER_JOINER_PATTERN, "") });
    index += soundLength;
  }

  return sounds;
}

function initWordBuilder(lesson) {
  const launchButton = document.querySelector("#startWordBuilder");
  const gamePanel = document.querySelector("#wordBuilderGame");
  if (!launchButton || !gamePanel || !lesson?.words?.length) return;

  let wordIndex = 0;
  let selectedSoundIndexes = [];
  let feedback = "";
  let feedbackType = "";
  let finished = false;
  let errorResetTimer = null;

  const clearErrorResetTimer = () => {
    if (errorResetTimer !== null) clearTimeout(errorResetTimer);
    errorResetTimer = null;
  };

  const focusPanelControl = (selector) => {
    const control = gamePanel.querySelector(selector);
    if (control && typeof control.focus === "function") control.focus({ preventScroll: true });
  };

  const render = (focusSelector = "") => {
    if (finished) {
      gamePanel.innerHTML = `
        <div class="word-builder-finish" dir="rtl">
          <span class="word-builder-finish__icon" aria-hidden="true">🏆</span>
          <p class="word-builder-kicker">پایان بازی</p>
          <h3 id="wordBuilderTitle">آفرین! همه‌ی کلمه‌ها را ساختی</h3>
          <p class="word-builder-finish__note">${escapeHtml(faNum(lesson.words.length))} کلمه را با موفقیت کامل کردی. عالی بود! ✨</p>
          <div class="word-builder-controls">
            <button class="btn btn--primary" type="button" data-builder-action="restart">🔄 دوباره بازی</button>
            <button class="btn btn--sm" type="button" data-builder-action="close">بستن بازی</button>
          </div>
        </div>`;
      if (focusSelector) focusPanelControl(focusSelector);
      return;
    }

    const word = lesson.words[wordIndex];
    const sounds = splitWordIntoSounds(word);
    const soundLabels = typeof lessonWordTileLabels === "function"
      ? lessonWordTileLabels(sounds)
      : sounds.map((sound) => sound.label);
    const assembled = selectedSoundIndexes.map((index) => sounds[index].value).join("");
    const complete = selectedSoundIndexes.length === sounds.length && assembled === word;
    const remaining = Math.max(0, sounds.length - selectedSoundIndexes.length);
    const progressValue = wordIndex + 1;
    const progressPercent = Math.round((progressValue / lesson.words.length) * 100);
    const builtWord = assembled
      ? `<span class="word-builder-built-word" lang="fa" dir="rtl">${escapeHtml(assembled)}</span>`
      : "";
    const emptySlots = Array.from({ length: remaining }, () => '<span class="word-builder-slot" aria-hidden="true">·</span>').join("");
    const feedbackMessage = feedback || (complete
      ? "آفرین! کلمه را درست ساختی 🎉"
      : `روی صداها به ترتیب بزن تا کلمه ساخته شود${selectedSoundIndexes.length ? `؛ ${escapeHtml(faNum(remaining))} صدای دیگر مانده` : ""}.`);
    gamePanel.innerHTML = `
      <div class="word-builder-head" dir="rtl">
        <div>
          <p class="word-builder-kicker">🧩 بازی کلمه‌سازی</p>
          <h3 id="wordBuilderTitle">صداها را کنار هم بگذار</h3>
        </div>
        <button class="word-builder-close" type="button" data-builder-action="close" aria-label="بستن بازی">×</button>
      </div>
      <div class="word-builder-progress-row" dir="rtl">
        <span>کلمه‌ی ${escapeHtml(faNum(progressValue))} از ${escapeHtml(faNum(lesson.words.length))}</span>
        <div class="word-builder-progress" role="progressbar" aria-label="پیشرفت بازی کلمه‌سازی" aria-valuemin="0" aria-valuemax="${lesson.words.length}" aria-valuenow="${progressValue}">
          <span style="width:${progressPercent}%"></span>
        </div>
      </div>
      <p class="word-builder-prompt">${complete ? "کلمه ساخته شد! برای ادامه، کلمه‌ی بعدی را بزن." : "هر صدا را به ترتیب انتخاب کن تا کلمه ساخته شود."}</p>
      <div class="word-builder-result" dir="rtl" aria-label="کلمه‌ی در حال ساخت" aria-live="polite">
        ${builtWord}${emptySlots}
      </div>
      <div class="word-builder-sounds" dir="rtl" aria-label="صداهای کلمه">
        ${sounds.map((sound, index) => {
          const isSelected = selectedSoundIndexes.includes(index);
          const isDisabled = isSelected || complete || feedbackType === "error";
          const displayLabel = soundLabels[index];
          return `<button class="word-builder-sound ${isSelected ? "is-used" : ""}" type="button" data-sound-index="${index}" aria-label="صدای ${escapeHtml(displayLabel)}" aria-pressed="${isSelected}" ${isDisabled ? "disabled" : ""}>${escapeHtml(displayLabel)}</button>`;
        }).join("")}
      </div>
      <p class="word-builder-feedback ${feedbackType ? `is-${feedbackType}` : ""}" role="status" aria-live="polite">${feedbackMessage}</p>
      <div class="word-builder-controls" dir="rtl">
        <button class="btn btn--sm btn--ghost" type="button" data-builder-action="reset" ${selectedSoundIndexes.length ? "" : "disabled"}>↶ دوباره بچین</button>
        <button class="btn btn--sm btn--primary" type="button" data-builder-action="next" ${complete ? "" : "disabled"}>${wordIndex === lesson.words.length - 1 ? "پایان بازی 🎉" : "کلمه‌ی بعدی ←"}</button>
      </div>`;
    if (focusSelector) focusPanelControl(focusSelector);
  };

  const closeGame = () => {
    clearErrorResetTimer();
    gamePanel.hidden = true;
    launchButton.setAttribute("aria-expanded", "false");
    launchButton.focus();
  };

  launchButton.addEventListener("click", () => {
    if (!gamePanel.hidden) {
      closeGame();
      return;
    }
    gamePanel.hidden = false;
    launchButton.setAttribute("aria-expanded", "true");
    render('[data-sound-index="0"]');
    if (typeof gamePanel.scrollIntoView === "function") {
      gamePanel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });

  gamePanel.addEventListener("click", (event) => {
    const soundButton = event.target.closest("[data-sound-index]");
    if (soundButton && !soundButton.disabled) {
      const soundIndex = Number(soundButton.dataset.soundIndex);
      const word = lesson.words[wordIndex];
      const sounds = splitWordIntoSounds(word);
      if (!Number.isInteger(soundIndex) || !sounds[soundIndex] || selectedSoundIndexes.includes(soundIndex)) return;

      clearErrorResetTimer();
      selectedSoundIndexes.push(soundIndex);
      const assembled = selectedSoundIndexes.map((index) => sounds[index].value).join("");
      if (!word.startsWith(assembled)) {
        if (typeof window !== "undefined" && typeof window.playLessonGameFeedbackSound === "function") {
          window.playLessonGameFeedbackSound("incorrect");
        }
        feedback = "ترتیب صداها درست نیست؛ دوباره تلاش کن!";
        feedbackType = "error";
        render('[data-builder-action="reset"]');
        errorResetTimer = setTimeout(() => {
          selectedSoundIndexes = [];
          feedback = "";
          feedbackType = "";
          errorResetTimer = null;
          render('[data-sound-index="0"]');
        }, 900);
        return;
      }

      const complete = selectedSoundIndexes.length === sounds.length && assembled === word;
      const completeGame = complete && wordIndex === lesson.words.length - 1;
      if (typeof window !== "undefined" && typeof window.playLessonGameFeedbackSound === "function") {
        window.playLessonGameFeedbackSound(completeGame ? "celebration" : "correct");
      }
      feedbackType = complete ? "success" : "";
      feedback = complete
        ? "آفرین! کلمه را درست ساختی 🎉"
        : `آفرین! ${escapeHtml(faNum(sounds.length - selectedSoundIndexes.length))} صدای دیگر مانده.`;
      const nextUnusedIndex = sounds.findIndex((_, index) => !selectedSoundIndexes.includes(index));
      render(complete ? '[data-builder-action="next"]' : `[data-sound-index="${nextUnusedIndex}"]`);
      return;
    }

    const actionButton = event.target.closest("[data-builder-action]");
    if (!actionButton || actionButton.disabled) return;
    const action = actionButton.dataset.builderAction;

    if (action === "close") {
      closeGame();
      return;
    }
    if (action === "reset") {
      clearErrorResetTimer();
      selectedSoundIndexes = [];
      feedback = "";
      feedbackType = "";
      render('[data-sound-index="0"]');
      return;
    }
    if (action === "restart") {
      clearErrorResetTimer();
      wordIndex = 0;
      selectedSoundIndexes = [];
      feedback = "";
      feedbackType = "";
      finished = false;
      render('[data-sound-index="0"]');
      return;
    }
    if (action === "next") {
      const word = lesson.words[wordIndex];
      const sounds = splitWordIntoSounds(word);
      const assembled = selectedSoundIndexes.map((index) => sounds[index].value).join("");
      if (selectedSoundIndexes.length !== sounds.length || assembled !== word) return;
      clearErrorResetTimer();
      if (wordIndex === lesson.words.length - 1) {
        finished = true;
        render('[data-builder-action="restart"]');
        return;
      }
      wordIndex += 1;
      selectedSoundIndexes = [];
      feedback = "";
      feedbackType = "";
      render('[data-sound-index="0"]');
    }
  });
}

const LESSON_WORD_PLAYBACK_RATE = 0.8;
const LESSON_SENTENCE_READ_RATE = 0.72;
const MIN_WORD_AUDIO_CLIP_SECONDS = 0.18;
let lessonWordPlayer = null;
let lessonWordPlayRequest = 0;
let lessonWordStopTimer = null;
let lessonWordLoadTimer = null;
let lessonWordStopHandler = null;
let lessonWordSeekHandler = null;

function stopLessonWordAudio() {
  lessonWordPlayRequest += 1;
  if (lessonWordStopTimer) clearTimeout(lessonWordStopTimer);
  if (lessonWordLoadTimer) clearTimeout(lessonWordLoadTimer);
  lessonWordStopTimer = null;
  lessonWordLoadTimer = null;
  if (lessonWordPlayer) {
    lessonWordPlayer.onloadedmetadata = null;
    lessonWordPlayer.onerror = null;
    if (lessonWordSeekHandler) lessonWordPlayer.removeEventListener("seeked", lessonWordSeekHandler);
    if (lessonWordStopHandler) lessonWordPlayer.removeEventListener("timeupdate", lessonWordStopHandler);
    lessonWordPlayer.pause();
    lessonWordPlayer.muted = false;
  }
  lessonWordStopHandler = null;
  lessonWordSeekHandler = null;
}

function preloadLessonWordTrack(lessonNumber) {
  if (typeof Audio === "undefined" || typeof LESSON_WORD_AUDIO === "undefined") return;
  const lessonAudio = LESSON_WORD_AUDIO[lessonNumber];
  if (!lessonAudio?.src || !Array.isArray(lessonAudio.segments) || Object.keys(lessonAudio.wordOverrides || {}).length) return;

  const sourceUrl = new URL(lessonAudio.src, document.baseURI).href;
  const player = lessonWordPlayer || (lessonWordPlayer = new Audio());
  if (player.src === sourceUrl) return;

  stopLessonWordAudio();
  player.preload = "auto";
  player.src = sourceUrl;
  try {
    player.load();
  } catch (error) {
    /* پخش در کلیک اول دوباره بارگذاری را آغاز می‌کند. */
  }
}

function playLessonAudioRange(src, start, end, fallbackText, rate = 0.72) {
  if (!src || typeof Audio === "undefined") {
    stopLessonWordAudio();
    return speak(fallbackText, rate);
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || end - start < MIN_WORD_AUDIO_CLIP_SECONDS) {
    stopLessonWordAudio();
    return speak(fallbackText, rate);
  }

  stopLessonWordAudio();
  const request = ++lessonWordPlayRequest;
  const player = lessonWordPlayer || (lessonWordPlayer = new Audio());
  const sourceUrl = new URL(src, document.baseURI).href;
  const sourceChanged = player.src !== sourceUrl;
  let rangeEnd = end;
  let rangeReady = false;

  if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel();
  player.preload = "auto";
  player.playbackRate = LESSON_WORD_PLAYBACK_RATE;
  player.muted = true;

  const fallback = () => {
    if (request !== lessonWordPlayRequest) return;
    stopLessonWordAudio();
    speak(fallbackText, rate);
  };

  const finishIfReady = () => {
    if (request !== lessonWordPlayRequest || !rangeReady || player.currentTime < rangeEnd) return;
    player.pause();
    player.onerror = null;
    player.muted = false;
    if (lessonWordStopTimer) clearTimeout(lessonWordStopTimer);
    lessonWordStopTimer = null;
    if (lessonWordStopHandler) player.removeEventListener("timeupdate", lessonWordStopHandler);
    lessonWordStopHandler = null;
  };

  const monitorPlayback = () => {
    if (request !== lessonWordPlayRequest || !rangeReady || player.paused) return;
    finishIfReady();
    if (request === lessonWordPlayRequest && !player.paused && !lessonWordStopTimer) {
      lessonWordStopTimer = setTimeout(() => {
        lessonWordStopTimer = null;
        monitorPlayback();
      }, 60);
    }
  };

  const markRangeReady = () => {
    if (request !== lessonWordPlayRequest) return;
    if (lessonWordSeekHandler) player.removeEventListener("seeked", lessonWordSeekHandler);
    lessonWordSeekHandler = null;
    if (lessonWordLoadTimer) clearTimeout(lessonWordLoadTimer);
    lessonWordLoadTimer = null;
    rangeReady = true;
    player.muted = false;
    lessonWordStopHandler = finishIfReady;
    player.addEventListener("timeupdate", lessonWordStopHandler);
    monitorPlayback();
  };

  const seekToWord = () => {
    if (request !== lessonWordPlayRequest) return;
    player.onloadedmetadata = null;

    const duration = player.duration;
    rangeEnd = Math.min(end, duration);
    if (!Number.isFinite(duration) || rangeEnd - start < MIN_WORD_AUDIO_CLIP_SECONDS) {
      fallback();
      return;
    }

    const startTime = Math.max(0, Math.min(start, duration - 0.02));
    if (!player.seeking && Math.abs(player.currentTime - startTime) <= 0.02) {
      markRangeReady();
      return;
    }

    lessonWordSeekHandler = () => {
      if (request !== lessonWordPlayRequest || player.seeking || Math.abs(player.currentTime - startTime) > 0.08) return;
      markRangeReady();
    };
    player.addEventListener("seeked", lessonWordSeekHandler);
    try {
      player.currentTime = startTime;
    } catch (error) {
      fallback();
      return;
    }

    if (!player.seeking && Math.abs(player.currentTime - startTime) <= 0.02) markRangeReady();
  };

  player.onerror = fallback;
  player.onloadedmetadata = seekToWord;
  if (sourceChanged) player.src = sourceUrl;

  if (player.readyState >= 1 && Number.isFinite(player.duration)) {
    seekToWord();
  } else {
    /* Setting currentTime before metadata queues the seek on browsers that support it. */
    try {
      player.currentTime = Math.max(0, start);
    } catch (error) {
      /* The metadata callback below applies the seek when duration becomes known. */
    }
    lessonWordLoadTimer = setTimeout(fallback, 8000);
  }

  /* Request playback inside the click gesture; waiting for metadata first is blocked by mobile browsers. */
  try {
    const playback = player.play();
    if (playback && typeof playback.then === "function") {
      playback.then(monitorPlayback).catch(fallback);
    } else {
      monitorPlayback();
    }
  } catch (error) {
    fallback();
  }
}

function playLessonAudioFile(src, fallbackText, rate = 0.72, playbackRate = 1) {
  if (!src || typeof Audio === "undefined") return speak(fallbackText, rate);

  stopLessonWordAudio();
  const request = ++lessonWordPlayRequest;
  const player = new Audio();
  lessonWordPlayer = player;
  player.preload = "auto";
  player.playbackRate = playbackRate;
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
  if (lessonAudio?.silent || lessonAudio?.silentWords?.includes(wordIndex)) {
    stopLessonWordAudio();
    return;
  }
  const wordOverride = lessonAudio?.wordOverrides?.[wordIndex];
  if (wordOverride?.src) return playLessonAudioFile(wordOverride.src, fallbackText, 0.72, LESSON_WORD_PLAYBACK_RATE);
  const segment = lessonAudio?.segments?.[wordIndex];
  if (!lessonAudio || !segment) return speak(fallbackText, 0.72);
  return playLessonAudioRange(lessonAudio.src, segment[0], segment[1], fallbackText, 0.72);
}

function playLessonPracticeAudio(lessonNumber, kind, itemIndex, fallbackText, rate = 0.72, playbackRate = 1) {
  const lessonAudio = typeof LESSON_PRACTICE_AUDIO === "undefined" ? null : LESSON_PRACTICE_AUDIO[lessonNumber];
  const clip = lessonAudio?.[kind]?.[itemIndex];
  if (!clip?.src) return speak(fallbackText, rate);
  return playLessonAudioFile(clip.src, clip.text || fallbackText, rate, playbackRate);
}

function playLessonSentence(lessonNumber, sentenceIndex, fallbackText) {
  return playLessonPracticeAudio(
    lessonNumber,
    "sentences",
    sentenceIndex,
    fallbackText,
    LESSON_SENTENCE_READ_RATE,
    LESSON_SENTENCE_READ_RATE
  );
}

/* ---------- صفحه‌ی انتخاب بخش‌ها ---------- */
function initLessonsPage() {
  LESSON_PARTS.forEach((part) => {
    const button = $(`#sectionLink-${part.id}`);
    if (button) button.setAttribute("aria-label", part.title);
  });

  const lockedPartLink = $("#sectionLink-p2");
  if (lockedPartLink) {
    lockedPartLink.setAttribute("aria-disabled", "true");
    lockedPartLink.setAttribute("aria-haspopup", "dialog");
    lockedPartLink.setAttribute("aria-label", "نشانه‌ها بخش دوم، به زودی در دسترس است");
    lockedPartLink.addEventListener("click", (event) => {
      event.preventDefault();
      showLockedPracticeNotice(false, {
        message: LOCKED_PART_TWO_MESSAGE,
        title: "بخش دوم نشانه‌ها فعلاً قفل است"
      });
    });
  }
}

/* ---------- فهرست درس‌ها و نشانه‌های هر درس ---------- */
function initSectionPage() {
  const list = $("#sectionLessons");
  if (!list || typeof LESSONS === "undefined") return;

  const partId = new URLSearchParams(location.search).get("part") || "p1";
  if (partId === "p2") {
    showLockedCoursePage(
      LOCKED_PART_TWO_MESSAGE,
      "بخش دوم نشانه‌ها فعلاً قفل است",
      "lessons.html",
      "بازگشت به انتخاب بخش‌ها"
    );
    return;
  }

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
    const locked = isLockedLessonNumber(lesson.n);
    const lessonUrl = locked ? `#locked-lesson-${lesson.n}` : `lesson.html?n=${lesson.n}&amp;part=${part.id}`;
    const lockedAttributes = locked
      ? `data-locked-lesson="${lesson.n}" aria-haspopup="dialog" aria-disabled="true" aria-label="درس ${faNum(lesson.n)} قفل است"`
      : "";
    const actionMarkup = locked
      ? `<span class="syllabus-lesson-card__no-entry-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" focusable="false">
              <circle cx="12" cy="12" r="8.5"/>
              <path d="M5.5 12h13"/>
            </svg>
          </span> این درس قفل است`
      : `ورود به درس <span aria-hidden="true">←</span>`;
    const signTiles = lesson.letters.map((letter) => `
      <span class="syllabus-sign-chip">${escapeHtml(letter.g)}</span>`).join("");

    return `
      <article class="syllabus-lesson-card${locked ? " syllabus-lesson-card--locked" : ""}">
        <div class="syllabus-lesson-card__heading">
          <h2 class="syllabus-lesson-card__number">درس <b>${faNum(lesson.n)}</b></h2>
          <a class="syllabus-lesson-card__open${locked ? " syllabus-lesson-card__open--locked" : ""}" href="${lessonUrl}" ${lockedAttributes}>
            ${actionMarkup}
          </a>
        </div>
        <div class="syllabus-sign-list" role="group" aria-label="نشانه‌های درس ${faNum(lesson.n)}">
          ${signTiles}
        </div>
      </article>`;
  }).join("");

  list.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[data-locked-lesson]");
    if (!link) return;
    event.preventDefault();
    const lessonNumber = Number(link.dataset.lockedLesson);
    showLockedPracticeNotice(false, {
      message: LOCKED_LESSON_MESSAGE,
      title: `درس ${faNum(lessonNumber)} فعلاً قفل است`
    });
  });
}

/* ---------- صفحه‌ی یک درس ---------- */
function initLessonPage() {
  const params = new URLSearchParams(location.search);
  const lesson = lessonByN(params.get("n") || 1) || LESSONS[0];
  if (lesson.part === "p2") {
    showLockedCoursePage(
      LOCKED_PART_TWO_MESSAGE,
      "بخش دوم نشانه‌ها فعلاً قفل است",
      "lessons.html",
      "بازگشت به انتخاب بخش‌ها"
    );
    return;
  }
  if (isLockedLessonNumber(lesson.n)) {
    showLockedCoursePage(
      LOCKED_LESSON_MESSAGE,
      `درس ${faNum(lesson.n)} فعلاً قفل است`,
      "section.html?part=p1",
      "بازگشت به فهرست درس‌ها"
    );
    return;
  }

  const selectedSign = params.get("sign");
  const n = lesson.n;
  const part = LESSON_PARTS.find((item) => item.id === lesson.part) || LESSON_PARTS[0];
  if (typeof LESSON_WORD_AUDIO !== "undefined" && LESSON_WORD_AUDIO[n]?.silent) {
    const wordAudioHint = $(".lesson-word-audio-hint");
    if (wordAudioHint) wordAudioHint.hidden = true;
  }
  preloadLessonWordTrack(n);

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
    lettersWrap.innerHTML = lesson.letters.map((x) => {
      const signDisplay = x.image
        ? `<img class="letter-tile-image" src="${escapeHtml(x.image)}" alt="${escapeHtml(x.imageAlt || `نشانه ${x.g}`)}" width="600" height="450" loading="lazy" decoding="async">`
        : `<b>${highlightLessonSigns(x.g, lesson)}</b>`;
      return `
        <div class="letter-tile ${x.g === selectedSign ? "is-selected" : ""}">
          ${signDisplay}
        </div>`;
    }).join("");
  }

  /* کلمه‌ها */
  const wordsWrap = $("#lessonWords");
  if (wordsWrap) {
    wordsWrap.innerHTML = lesson.words.map((w, i) => `
      <button class="word-chip" type="button" data-word-index="${i}" data-say="${escapeHtml(w)}">${highlightLessonSigns(w, lesson)}</button>`).join("");

    wordsWrap.addEventListener("click", (e) => {
      const chip = e.target.closest(".word-chip");
      if (!chip) return;
      wordsWrap.querySelectorAll(".word-chip.is-selected").forEach((selectedChip) => {
        selectedChip.classList.remove("is-selected");
      });
      chip.classList.add("is-selected");
      const wordIndex = Number(chip.dataset.wordIndex);
      playLessonWord(n, wordIndex, chip.dataset.say);
      chip.animate(
        [{ transform: "scale(1)" }, { transform: "scale(1.07)" }, { transform: "scale(1)" }],
        { duration: 300, easing: "ease-out" }
      );
    });
  }

  initWordBuilder(lesson);
  if (typeof initLessonBalloonGame === "function") initLessonBalloonGame(lesson);
  if (typeof initLessonTextHuntGame === "function") initLessonTextHuntGame(lesson);
  if (typeof initLessonSignWritingGame === "function") initLessonSignWritingGame(lesson);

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
        playLessonSentence(n, i, lesson.sentences[i]);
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
