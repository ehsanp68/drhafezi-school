/*
 * Word-drip practice for every first-grade lesson.
 * Read a word in the textbook face, hide it, rebuild it from mixed drops,
 * then compare the answer and copy it on paper before moving on.
 */
const LESSON_WORD_DRIP_EXCLUDED_WORDS = new Set([
  "\u0633\u06cc\u0645\u0627\u0646",
  "\u0633\u06cc\u0631",
  "\u06cc\u0627\u0631",
  "\u062f\u0646\u06cc\u0627",
  "\u0632\u06cc\u0627\u0631\u062a",
  "\u0632\u06cc\u0627\u062f",
  "\u0632\u06cc\u0631",
  "\u0631\u06cc\u0632",
  "\u0645\u062a\u06cc\u0646"
]);
const LESSON_WORD_DRIP_ROUND_SIZE = 5;
const LESSON_WORD_DRIP_MARK_PATTERN = /^\p{M}$/u;
const LESSON_WORD_DRIP_JOINER_PATTERN = /[\u200c\u200d]/g;
const LESSON_WORD_DRIP_MULTI_CHARACTER_SOUNDS = ["خوا"];

function normalizeLessonWordDripWord(word) {
  return String(word)
    .normalize("NFC")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(LESSON_WORD_DRIP_JOINER_PATTERN, "");
}

function splitLessonWordDripIntoSounds(word) {
  const clusters = [];
  for (const character of Array.from(String(word))) {
    if (LESSON_WORD_DRIP_MARK_PATTERN.test(character) && clusters.length > 0) {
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
    const matchingSound = LESSON_WORD_DRIP_MULTI_CHARACTER_SOUNDS.find((sound) => {
      const length = Array.from(sound).length;
      const candidate = clusters.slice(index, index + length).join("").replace(LESSON_WORD_DRIP_JOINER_PATTERN, "");
      return candidate === sound;
    });
    const length = matchingSound ? Array.from(matchingSound).length : 1;
    const value = clusters.slice(index, index + length).join("");
    sounds.push({ value, label: value.replace(LESSON_WORD_DRIP_JOINER_PATTERN, "") });
    index += length;
  }

  return sounds;
}

function shuffleLessonWordDripItems(items) {
  const shuffled = items.slice();
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  if (shuffled.length > 1 && shuffled.every((item, index) => item === items[index])) {
    shuffled.unshift(shuffled.pop());
  }
  return shuffled;
}

function escapeLessonWordDripHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  }[character]));
}

function lessonWordDripNumber(value) {
  return String(value).replace(/[0-9]/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

function initLessonWordDripGame(lesson) {
  const launcher = document.querySelector("#startLessonWordDrip");
  const game = document.querySelector("#lessonWordDripGame");
  const block = document.querySelector("#lessonWordDripBlock");
  if (!launcher || !game || !lesson || !Array.isArray(lesson.words)) return;

  const availableWords = lesson.words
    .map((word, sourceIndex) => ({ text: String(word), sourceIndex }))
    .filter(({ text }) => !LESSON_WORD_DRIP_EXCLUDED_WORDS.has(normalizeLessonWordDripWord(text)));
  if (!availableWords.length) {
    if (block) block.hidden = true;
    return;
  }
  if (block) block.hidden = false;

  let remainingWords = [];
  let roundWords = [];
  let roundNumber = 0;
  let wordIndex = 0;
  let phase = "read";
  let selectedSoundIndexes = [];
  let shuffledSoundIndexes = [];
  let statusMessage = "اول واژه را بخوان؛ اگر خواستی صدای نمونه را بشنو.";
  let statusType = "";
  let runStarted = false;

  const currentWord = () => roundWords[wordIndex] || null;
  const currentSounds = () => currentWord() ? splitLessonWordDripIntoSounds(currentWord().text) : [];
  const assembledWord = () => selectedSoundIndexes
    .map((index) => currentSounds()[index]?.value || "")
    .join("");
  const progressCount = () => phase === "check" ? wordIndex + 1 : wordIndex;
  const closeGame = () => {
    game.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    if (typeof launcher.focus === "function") launcher.focus();
  };

  const startNextRound = () => {
    roundWords = remainingWords.splice(0, LESSON_WORD_DRIP_ROUND_SIZE);
    roundNumber += 1;
    wordIndex = 0;
    selectedSoundIndexes = [];
    shuffledSoundIndexes = [];
    phase = "read";
    statusMessage = "اول واژه را بخوان؛ اگر خواستی صدای نمونه را بشنو.";
    statusType = "";
    render('[data-drip-word]');
  };

  const startNewRun = () => {
    remainingWords = shuffleLessonWordDripItems(availableWords);
    roundNumber = 0;
    runStarted = true;
    startNextRound();
  };

  const progressMarkup = () => {
    const total = roundWords.length;
    const value = Math.min(progressCount(), total);
    const percent = total ? Math.round((value / total) * 100) : 0;
    return `
      <div class="lesson-word-drip__progress-row" dir="rtl">
        <span>دور ${escapeLessonWordDripHtml(lessonWordDripNumber(roundNumber))} · واژه ${escapeLessonWordDripHtml(lessonWordDripNumber(Math.min(wordIndex + 1, total)))} از ${escapeLessonWordDripHtml(lessonWordDripNumber(total))}</span>
        <div class="lesson-word-drip__progress" role="progressbar" aria-label="پیشرفت بازی قطره‌چین واژه‌ها" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${value}">
          <span style="width:${percent}%"></span>
        </div>
      </div>`;
  };

  const closeButtonMarkup = `<button class="lesson-word-drip__close" type="button" data-drip-action="close" aria-label="بستن بازی قطره‌چین واژه‌ها" title="بستن بازی"><span aria-hidden="true">×</span></button>`;
  const gameTopBarMarkup = (showProgress = false) => `
    <div class="lesson-word-drip__topbar" dir="rtl">
      ${showProgress ? progressMarkup() : ""}
      ${closeButtonMarkup}
    </div>`;

  const renderFinished = () => `
    ${gameTopBarMarkup()}
    <div class="lesson-word-drip__finish" dir="rtl">
      <span class="lesson-word-drip__finish-icon" aria-hidden="true">🌱</span>
      <p class="lesson-word-drip__kicker">پایان بازی</p>
      <h3 id="lessonWordDripTitle">آفرین! واژه‌های این درس را کامل کردی</h3>
      <p class="lesson-word-drip__instruction">می‌توانی دوباره بازی کنی یا به درس برگردی.</p>
      <div class="lesson-word-drip__controls">
        <button class="btn btn--primary" type="button" data-drip-action="restart">🔄 بازی دوباره</button>
        <button class="btn btn--sm" type="button" data-drip-action="close">بستن بازی</button>
      </div>
    </div>`;

  const renderRoundComplete = () => `
    ${gameTopBarMarkup()}
    <div class="lesson-word-drip__finish" dir="rtl">
      <span class="lesson-word-drip__finish-icon" aria-hidden="true">💧</span>
      <p class="lesson-word-drip__kicker">پایان دور ${escapeLessonWordDripHtml(lessonWordDripNumber(roundNumber))}</p>
      <h3 id="lessonWordDripTitle">آفرین! این دور تمام شد</h3>
      <p class="lesson-word-drip__instruction">واژه‌های دور بعدی آماده‌اند.</p>
      <div class="lesson-word-drip__controls">
        <button class="btn btn--primary" type="button" data-drip-action="next-round">شروع دور بعدی</button>
        <button class="btn btn--sm" type="button" data-drip-action="close">بستن بازی</button>
      </div>
    </div>`;

  const renderRound = () => {
    const word = currentWord();
    if (!word) return renderFinished();

    const sounds = currentSounds();
    const soundLabels = typeof lessonWordTileLabels === "function"
      ? lessonWordTileLabels(sounds)
      : sounds.map((sound) => sound.label);
    const completedSoundSet = new Set(selectedSoundIndexes);
    const visibleAttempt = assembledWord();
    const instruction = phase === "read"
      ? "اول واژه را بخوان؛ اگر خواستی صدای نمونه را بشنو."
      : phase === "build"
        ? "واژه را از یاد بساز؛ قطره‌حرف‌ها را به ترتیب بچین."
        : "واژه را با نمونه بسنج و یک‌بار روی کاغذ بنویس.";
    const cardPrompt = phase === "read"
      ? "این واژه را بخوان:"
      : phase === "build"
        ? "کارت پنهان است؛ واژه را از قطره‌ها بساز."
        : "واژه‌ی ساخته‌شده؛ بخوان و با نمونه بسنج:";
    const revealWord = phase !== "build";
    const controls = phase === "read"
      ? `<button class="btn btn--primary" type="button" data-drip-action="hide">پنهان کن؛ حالا بنویس</button>`
      : phase === "build"
        ? `<button class="btn btn--sm btn--ghost" type="button" data-drip-action="reset" ${selectedSoundIndexes.length ? "" : "disabled"}>از نو بچین</button>`
        : `<button class="btn btn--primary" type="button" data-drip-action="continue">نوشتم؛ واژه‌ی بعدی</button>`;
    const tileMarkup = phase === "build"
      ? `<div class="lesson-word-drip__drops" role="group" aria-label="قطره‌حرف‌ها برای ساخت واژه">
          ${shuffledSoundIndexes.map((soundIndex) => {
            const sound = sounds[soundIndex];
            const isSelected = completedSoundSet.has(soundIndex);
            const displayLabel = soundLabels[soundIndex];
            return `<button class="lesson-word-drip__drop ${isSelected ? "is-used" : ""}" type="button" data-drip-tile-index="${soundIndex}" aria-label="قطره‌ی ${escapeLessonWordDripHtml(displayLabel)}" aria-pressed="${isSelected}" ${isSelected ? "disabled" : ""}><span>${escapeLessonWordDripHtml(displayLabel)}</span></button>`;
          }).join("")}
        </div>`
      : "";
    const listenButton = revealWord
      ? `<button class="lesson-word-drip__listen" type="button" data-drip-action="listen" aria-label="شنیدن نمونه‌ی صوتی واژه">🔊 شنیدن نمونه</button>`
      : "";
    const answer = visibleAttempt
      ? `<span class="lesson-word-drip__assembled" lang="fa" dir="rtl">${escapeLessonWordDripHtml(visibleAttempt)}</span>`
      : `<span class="lesson-word-drip__answer-hint">${phase === "read" ? "بعد از پنهان‌کردن، قطره‌ها را اینجا بچین" : "از قطره‌ها شروع کن"}</span>`;
    const feedback = phase === "read"
      ? statusMessage
      : phase === "build"
        ? statusMessage
        : statusMessage || "آفرین! حالا واژه را روی کاغذ بنویس.";

    return `
      <h3 id="lessonWordDripTitle" class="visually-hidden">قطره‌چین واژه‌ها</h3>
      ${gameTopBarMarkup(true)}
      <p class="lesson-word-drip__instruction" data-drip-instruction>${escapeLessonWordDripHtml(instruction)}</p>
      <div class="lesson-word-drip__word-card" dir="rtl">
        <p class="lesson-word-drip__prompt">${escapeLessonWordDripHtml(cardPrompt)}</p>
        <strong class="lesson-word-drip__word" data-drip-word data-word-index="${word.sourceIndex}" lang="fa" dir="rtl" tabindex="0" ${revealWord ? "" : "hidden aria-hidden=\"true\""}>${escapeLessonWordDripHtml(word.text)}</strong>
        ${listenButton}
      </div>
      <div class="lesson-word-drip__answer" data-drip-answer aria-live="polite" aria-label="واژه‌ی ساخته‌شده" dir="rtl">${answer}</div>
      ${tileMarkup}
      <p class="lesson-word-drip__status ${statusType ? `is-${statusType}` : ""}" data-drip-status role="status" aria-live="polite">${escapeLessonWordDripHtml(feedback)}</p>
      <div class="lesson-word-drip__controls" dir="rtl">${controls}</div>`;
  };

  function render(focusSelector = "") {
    if (phase === "finished") {
      game.innerHTML = renderFinished();
    } else if (phase === "round-complete") {
      game.innerHTML = renderRoundComplete();
    } else {
      game.innerHTML = renderRound();
    }

    if (focusSelector && typeof game.querySelector === "function") {
      const focusTarget = game.querySelector(focusSelector);
      if (focusTarget && typeof focusTarget.focus === "function") focusTarget.focus({ preventScroll: true });
    }
  }

  const playFeedback = (result) => {
    if (typeof window !== "undefined" && typeof window.playLessonGameFeedbackSound === "function") {
      window.playLessonGameFeedbackSound(result);
    }
  };

  const speakCurrentWord = () => {
    const word = currentWord();
    if (!word) return;
    if (typeof window !== "undefined" && typeof window.playLessonWord === "function") {
      window.playLessonWord(lesson.n, word.sourceIndex, word.text);
    } else if (typeof window !== "undefined" && typeof window.speak === "function") {
      window.speak(word.text, 0.72);
    }
  };

  const handleTile = (button) => {
    if (phase !== "build" || !button || button.disabled) return;
    const soundIndex = Number(button.dataset.dripTileIndex);
    const sounds = currentSounds();
    if (!Number.isInteger(soundIndex) || !sounds[soundIndex] || selectedSoundIndexes.includes(soundIndex)) return;

    const nextSelection = [...selectedSoundIndexes, soundIndex];
    const attempt = nextSelection.map((index) => sounds[index].value).join("");
    if (!currentWord().text.startsWith(attempt)) {
      selectedSoundIndexes = [];
      statusMessage = "این چینش درست نشد؛ دوباره تلاش کن.";
      statusType = "error";
      playFeedback("incorrect");
      render('[data-drip-tile-index]:not(:disabled)');
      return;
    }

    selectedSoundIndexes = nextSelection;
    statusType = "success";
    if (attempt === currentWord().text && selectedSoundIndexes.length === sounds.length) {
      phase = "check";
      statusMessage = "آفرین! با نمونه مقایسه کن و واژه را روی کاغذ بنویس.";
      playFeedback("correct");
    } else {
      statusMessage = "آفرین! یک قطره‌ی دیگر بچین.";
      playFeedback("correct");
    }
    render(phase === "check" ? '[data-drip-action="continue"]' : '[data-drip-tile-index]:not(:disabled)');
  };

  const advanceAfterWord = () => {
    selectedSoundIndexes = [];
    shuffledSoundIndexes = [];
    statusType = "";
    if (wordIndex < roundWords.length - 1) {
      wordIndex += 1;
      phase = "read";
      statusMessage = "اول واژه را بخوان؛ اگر خواستی صدای نمونه را بشنو.";
      render('[data-drip-word]');
      return;
    }

    if (remainingWords.length) {
      phase = "round-complete";
      statusMessage = "این دور کامل شد.";
      render('[data-drip-action="next-round"]');
      return;
    }

    phase = "finished";
    statusMessage = "";
    playFeedback("celebration");
    render('[data-drip-action="restart"]');
  };

  launcher.addEventListener("click", () => {
    if (!game.hidden) {
      closeGame();
      return;
    }
    game.hidden = false;
    launcher.setAttribute("aria-expanded", "true");
    if (!runStarted) startNewRun();
    else render();
    if (typeof game.scrollIntoView === "function") game.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });

  game.addEventListener("click", (event) => {
    const target = event.target && typeof event.target.closest === "function" ? event.target : null;
    if (!target) return;

    const tile = target.closest("[data-drip-tile-index]");
    if (tile) {
      handleTile(tile);
      return;
    }

    const actionButton = target.closest("[data-drip-action]");
    if (!actionButton || actionButton.disabled) return;
    const action = actionButton.dataset.dripAction;

    if (action === "close") {
      closeGame();
      return;
    }
    if (action === "listen") {
      speakCurrentWord();
      return;
    }
    if (action === "hide" && phase === "read") {
      phase = "build";
      selectedSoundIndexes = [];
      shuffledSoundIndexes = shuffleLessonWordDripItems(currentSounds().map((_, index) => index));
      statusMessage = "واژه پنهان شد؛ قطره‌ها را به ترتیب بچین.";
      statusType = "";
      render('[data-drip-tile-index]:not(:disabled)');
      return;
    }
    if (action === "reset" && phase === "build") {
      selectedSoundIndexes = [];
      statusMessage = "از قطره‌ی اول شروع کن.";
      statusType = "";
      render('[data-drip-tile-index]:not(:disabled)');
      return;
    }
    if (action === "continue" && phase === "check") {
      advanceAfterWord();
      return;
    }
    if (action === "next-round" && phase === "round-complete") {
      startNextRound();
      return;
    }
    if (action === "restart" && phase === "finished") {
      startNewRun();
    }
  });
}

function bootLessonWordDripGame() {
  if (typeof document === "undefined" || document.body?.dataset?.page !== "lesson") return;
  if (typeof LESSONS === "undefined" || !Array.isArray(LESSONS)) return;
  const query = typeof window !== "undefined" ? window.location?.search || "" : "";
  const parameters = new URLSearchParams(query);
  const lessonNumber = Number(parameters.get("n") || 1);
  const lesson = LESSONS.find((item) => item.n === lessonNumber) || LESSONS[0];
  if (!lesson) return;
  if (typeof isLockedLessonNumber === "function" && isLockedLessonNumber(lesson.n)) return;
  initLessonWordDripGame(lesson);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootLessonWordDripGame, { once: true });
  } else {
    bootLessonWordDripGame();
  }
}
