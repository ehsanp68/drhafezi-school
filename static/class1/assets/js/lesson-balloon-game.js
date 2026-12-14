/* =========================================================
   بازی بادکنک نشانه‌ها — بازی اول در صفحه‌ی هر درس
   هر نشانه‌ی تازه دکمه‌ی شروع جداگانه دارد؛ حواس‌پرت‌کن‌ها
   از نشانه‌های همین درس و درس‌های پیشین انتخاب می‌شوند.
   ========================================================= */

const LESSON_BALLOON_CHANGE_MS = 1300;
const LESSON_BALLOON_PREVIOUS_SIGN_LIMIT = 4;
const LESSON_BALLOON_ROUND_COUNT = 4;

// Unicode presentation forms let one balloon show a letter exactly as it appears
// at the beginning, middle, or end of a word, without adding extra letters.
const LESSON_BALLOON_POSITIONAL_FORMS = {
  "آ": ["\uFE81", "\uFE82"],
  "ا": ["\uFE8D", "\uFE8E"],
  "ب": ["\uFE8F", "\uFE90", "\uFE91", "\uFE92"],
  "ت": ["\uFE95", "\uFE96", "\uFE97", "\uFE98"],
  "ث": ["\uFE99", "\uFE9A", "\uFE9B", "\uFE9C"],
  "ج": ["\uFE9D", "\uFE9E", "\uFE9F", "\uFEA0"],
  "ح": ["\uFEA1", "\uFEA2", "\uFEA3", "\uFEA4"],
  "خ": ["\uFEA5", "\uFEA6", "\uFEA7", "\uFEA8"],
  "د": ["\uFEA9", "\uFEAA"],
  "ذ": ["\uFEAB", "\uFEAC"],
  "ر": ["\uFEAD", "\uFEAE"],
  "ز": ["\uFEAF", "\uFEB0"],
  "س": ["\uFEB1", "\uFEB2", "\uFEB3", "\uFEB4"],
  "ش": ["\uFEB5", "\uFEB6", "\uFEB7", "\uFEB8"],
  "ص": ["\uFEB9", "\uFEBA", "\uFEBB", "\uFEBC"],
  "ض": ["\uFEBD", "\uFEBE", "\uFEBF", "\uFEC0"],
  "ط": ["\uFEC1", "\uFEC2", "\uFEC3", "\uFEC4"],
  "ظ": ["\uFEC5", "\uFEC6", "\uFEC7", "\uFEC8"],
  "ع": ["\uFEC9", "\uFECA", "\uFECB", "\uFECC"],
  "غ": ["\uFECD", "\uFECE", "\uFECF", "\uFED0"],
  "ف": ["\uFED1", "\uFED2", "\uFED3", "\uFED4"],
  "ق": ["\uFED5", "\uFED6", "\uFED7", "\uFED8"],
  "ل": ["\uFEDD", "\uFEDE", "\uFEDF", "\uFEE0"],
  "م": ["\uFEE1", "\uFEE2", "\uFEE3", "\uFEE4"],
  "ن": ["\uFEE5", "\uFEE6", "\uFEE7", "\uFEE8"],
  "ه": ["\uFEE9", "\uFEEA", "\uFEEB", "\uFEEC"],
  "و": ["\uFEED", "\uFEEE"],
  "پ": ["\uFB56", "\uFB57", "\uFB58", "\uFB59"],
  "چ": ["\uFB7A", "\uFB7B", "\uFB7C", "\uFB7D"],
  "ژ": ["\uFB8A", "\uFB8B"],
  "ک": ["\uFB8E", "\uFB8F", "\uFB90", "\uFB91"],
  "گ": ["\uFB92", "\uFB93", "\uFB94", "\uFB95"],
  "ی": ["\uFBFC", "\uFBFD", "\uFBFE", "\uFBFF"]
};

function lessonBalloonSignForms(sign, lesson) {
  const display = lessonBalloonDisplaySign(sign, lesson);
  const lessonSign = (lesson.letters || []).find((letter) => letter.g === sign);
  if (sign === "ّ" || sign === "اَ" || lessonSign?.joinable === false) return [display];

  const combiningMarkPattern = /[\u064B-\u065F\u0670\u06D6-\u06ED]/;
  const baseLetters = Array.from(display).filter((character) => !combiningMarkPattern.test(character));
  if (baseLetters.length !== 1) return [display];

  const letter = baseLetters[0];
  const forms = LESSON_BALLOON_POSITIONAL_FORMS[letter];
  if (!forms) return [display];

  return forms.map((form) => display.replace(letter, form));
}

function buildLessonBalloonCycle(signs, targetSign, random = Math.random) {
  const uniqueSigns = [...new Set((signs || []).map((sign) => String(sign).trim()).filter(Boolean))];
  if (!uniqueSigns.length) return [];

  const target = uniqueSigns.includes(targetSign) ? targetSign : uniqueSigns[0];
  const decoys = uniqueSigns.filter((sign) => sign !== target);
  if (!decoys.length) return [target];

  const randomIndex = (maximum) => {
    const sample = Number(random());
    const boundedSample = Number.isFinite(sample) ? Math.max(0, Math.min(0.999999999, sample)) : 0;
    return Math.floor(boundedSample * maximum);
  };

  for (let index = decoys.length - 1; index > 0; index -= 1) {
    const swapIndex = randomIndex(index + 1);
    [decoys[index], decoys[swapIndex]] = [decoys[swapIndex], decoys[index]];
  }

  // نشانه‌ی هدف از همان لحظه‌ی شروع نشان داده نمی‌شود؛ دانش‌آموز فرصت نگاه‌کردن دارد.
  const targetPosition = 1 + randomIndex(decoys.length);
  decoys.splice(targetPosition, 0, target);
  return decoys;
}

function getLessonBalloonSigns(lesson, lessonCatalog = typeof LESSONS !== "undefined" ? LESSONS : [lesson]) {
  const previousSigns = lessonCatalog
    .filter((item) => Number(item.n) < Number(lesson.n))
    .flatMap((item) => (item.letters || []).map(({ g }) => String(g).trim()))
    .filter(Boolean);
  const currentSigns = (lesson.letters || []).map(({ g }) => String(g).trim()).filter(Boolean);

  return [...new Set([
    ...previousSigns.slice(-LESSON_BALLOON_PREVIOUS_SIGN_LIMIT),
    ...currentSigns
  ])];
}

function lessonBalloonDisplaySign(sign, lesson) {
  if (sign !== "ّ") return String(sign);

  const example = (lesson.letters || []).find((letter) => letter.g === sign)?.ex || "بّ";
  const characters = Array.from(String(example));
  const markIndex = characters.indexOf(sign);
  return markIndex > 0 ? `${characters[markIndex - 1]}${sign}` : `ب${sign}`;
}

function lessonBalloonSignDescription(sign, lesson) {
  if (sign === "ّ") {
    const display = lessonBalloonDisplaySign(sign, lesson);
    return `تشدید روی ${Array.from(display)[0]}`;
  }
  return `نشانه‌ی «${lessonBalloonDisplaySign(sign, lesson)}»`;
}

function escapeLessonBalloonHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));
}

function initLessonBalloonGame(lesson) {
  const section = document.querySelector("#lessonBalloonBlock");
  if (!section || !lesson?.letters?.length) return;

  const launchers = document.querySelector("#lessonBalloonLaunchers");
  const game = document.querySelector("#lessonBalloonGame");
  if (!launchers || !game) return;

  const targetSigns = [...new Set(lesson.letters.map(({ g }) => String(g).trim()).filter(Boolean))];
  const signs = getLessonBalloonSigns(lesson);
  if (!targetSigns.length || !signs.length) return;

  section.hidden = false;
  launchers.innerHTML = targetSigns.map((sign) => {
    const display = lessonBalloonDisplaySign(sign, lesson);
    const accessibleName = sign === "ّ"
      ? `بازی بادکنک تشدید روی ${display}`
      : `بازی بادکنک نشانه‌ی ${display}`;
    const buttonText = sign === "ّ" ? "بازی بادکنک تشدید روی" : "بازی بادکنک نشانه‌ی";
    return `
      <button class="lesson-balloon-launch" type="button" data-balloon-launch-sign="${escapeLessonBalloonHtml(sign)}" aria-label="${escapeLessonBalloonHtml(accessibleName)}" aria-expanded="false" aria-controls="lessonBalloonGame">
        <span class="lesson-balloon-launch__icon" aria-hidden="true">🎈</span>
        <span class="lesson-balloon-launch__text">${buttonText} <b>${escapeLessonBalloonHtml(display)}</b></span>
        <span class="lesson-balloon-launch__hint" aria-hidden="true">شروع کن</span>
      </button>`;
  }).join("");

  const prompt = game.querySelector("[data-balloon-prompt]");
  const targetLabel = game.querySelector("[data-balloon-target-label]");
  const targetCaption = game.querySelector("[data-balloon-target-caption]");
  const balloonButton = game.querySelector("[data-balloon-button]");
  const balloonSign = game.querySelector("[data-balloon-sign]");
  const feedback = game.querySelector("[data-balloon-feedback]");
  const status = game.querySelector("[data-balloon-status]");
  const stage = game.querySelector("[data-balloon-stage]");
  const restartButton = game.querySelector('[data-balloon-action="restart"]');
  if (!prompt || !targetLabel || !targetCaption || !balloonButton || !balloonSign || !feedback || !status || !stage || !restartButton) return;

  let targetSign = targetSigns[0];
  let targetForms = lessonBalloonSignForms(targetSign, lesson);
  let roundIndex = 0;
  let roundTargetForm = targetForms[0];
  let currentSign = "";
  let currentDisplaySign = "";
  let signCycle = [];
  let intervalId = null;
  let isRunning = false;
  let hasWon = false;
  let activeLauncher = null;

  const stopTimer = () => {
    if (intervalId !== null) clearInterval(intervalId);
    intervalId = null;
  };

  const setStatus = (message) => {
    status.textContent = message;
  };

  const setFeedback = (isCorrect, sound = isCorrect ? "correct" : "incorrect") => {
    if (typeof window !== "undefined" && typeof window.playLessonGameFeedbackSound === "function") {
      window.playLessonGameFeedbackSound(sound);
    }
    feedback.textContent = isCorrect ? "✓" : "✕";
    feedback.hidden = false;
    feedback.classList.toggle("is-correct", isCorrect);
    feedback.classList.toggle("is-incorrect", !isCorrect);
  };

  const clearFeedback = () => {
    feedback.textContent = "";
    feedback.hidden = true;
    feedback.classList.toggle("is-correct", false);
    feedback.classList.toggle("is-incorrect", false);
  };

  const goalText = () => targetSign === "ّ"
    ? `نشانه‌ی تشدید (${lessonBalloonDisplaySign(targetSign, lesson)})`
    : `نشانه‌ی «${lessonBalloonDisplaySign(targetSign, lesson)}»`;

  const updateLauncherButtons = () => {
    launchers.querySelectorAll("[data-balloon-launch-sign]").forEach((button) => {
      const isSelected = button.dataset.balloonLaunchSign === targetSign && !game.hidden;
      button.setAttribute("aria-expanded", String(isSelected));
      button.classList.toggle("is-active", isSelected);
    });
  };

  const updateGame = () => {
    prompt.textContent = hasWon
      ? `آفرین! هر چهار دور را کامل کردی و ${goalText()} را پیدا کردی.`
      : `دور ${roundIndex + 1} از ${LESSON_BALLOON_ROUND_COUNT}: ${goalText()} را پیدا کن و وقتی داخل بادکنک آمد، روی آن بزن.`;
    targetCaption.textContent = targetSign === "ّ" ? "نشانه‌ی هدف: تشدید روی" : "نشانه‌ی هدف:";
    targetLabel.textContent = lessonBalloonDisplaySign(targetSign, lesson);
    balloonSign.textContent = currentDisplaySign || "؟";
    balloonSign.classList.toggle("is-long", Array.from(balloonSign.textContent).length > 2);
    balloonButton.disabled = !isRunning;
    balloonButton.setAttribute(
      "aria-label",
      currentSign ? `بادکنک؛ ${lessonBalloonSignDescription(currentSign, lesson)} داخل آن است` : "بادکنک آماده‌ی بازی است"
    );
    restartButton.hidden = !hasWon;
    stage.classList.toggle("is-won", hasWon);
    updateLauncherButtons();
  };

  const showNextSign = () => {
    if (!isRunning) return;
    clearFeedback();
    if (!signCycle.length) signCycle = buildLessonBalloonCycle(signs, targetSign);

    let nextSign = signCycle.shift();
    if (nextSign === currentSign && signCycle.length) {
      signCycle.push(nextSign);
      nextSign = signCycle.shift();
    }

    currentSign = nextSign;
    currentDisplaySign = currentSign === targetSign
      ? roundTargetForm
      : lessonBalloonDisplaySign(currentSign, lesson);
    balloonSign.textContent = currentDisplaySign;
    balloonSign.classList.toggle("is-long", Array.from(currentDisplaySign).length > 2);
    balloonButton.setAttribute("aria-label", `بادکنک؛ ${lessonBalloonSignDescription(currentSign, lesson)} داخل آن است`);
  };

  const startNextRound = () => {
    stopTimer();
    isRunning = true;
    hasWon = false;
    currentSign = "";
    currentDisplaySign = "";
    roundTargetForm = targetForms[roundIndex % targetForms.length];
    signCycle = buildLessonBalloonCycle(signs, targetSign);
    setStatus(roundIndex === 0
      ? `دور 1 از ${LESSON_BALLOON_ROUND_COUNT} شروع شد؛ منتظر ${goalText()} بمان!`
      : `درست بود! دور ${roundIndex} از ${LESSON_BALLOON_ROUND_COUNT} کامل شد؛ دور ${roundIndex + 1} شروع شد. منتظر ${goalText()} بمان!`);
    updateGame();
    showNextSign();
    intervalId = setInterval(showNextSign, LESSON_BALLOON_CHANGE_MS);
    balloonButton.focus();
  };

  const startRound = () => {
    stopTimer();
    roundIndex = 0;
    hasWon = false;
    clearFeedback();
    startNextRound();
  };

  const closeGame = () => {
    stopTimer();
    isRunning = false;
    clearFeedback();
    game.hidden = true;
    if (activeLauncher) {
      activeLauncher.setAttribute("aria-expanded", "false");
      activeLauncher.classList.toggle("is-active", false);
      activeLauncher.focus();
    }
    activeLauncher = null;
  };

  const launchForSign = (button) => {
    const selectedSign = button.dataset.balloonLaunchSign;
    if (!targetSigns.includes(selectedSign)) return;

    if (activeLauncher && activeLauncher !== button) {
      activeLauncher.setAttribute("aria-expanded", "false");
      activeLauncher.classList.toggle("is-active", false);
    }
    activeLauncher = button;
    targetSign = selectedSign;
    targetForms = lessonBalloonSignForms(targetSign, lesson);
    roundIndex = 0;
    roundTargetForm = targetForms[0];
    currentSign = "";
    currentDisplaySign = "";
    signCycle = [];
    isRunning = false;
    hasWon = false;
    game.hidden = false;
    updateGame();
    if (typeof game.scrollIntoView === "function") {
      game.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    startRound();
  };

  launchers.addEventListener("click", (event) => {
    const launchButton = event.target.closest("[data-balloon-launch-sign]");
    if (launchButton) launchForSign(launchButton);
  });

  game.addEventListener("click", (event) => {
    const actionButton = event.target.closest("[data-balloon-action]");
    if (actionButton) {
      if (actionButton.dataset.balloonAction === "close") closeGame();
      if (actionButton.dataset.balloonAction === "restart") startRound();
      return;
    }

    const clickedBalloon = event.target.closest("[data-balloon-button]");
    if (!clickedBalloon || !isRunning) return;

    if (currentSign === targetSign) {
      roundIndex += 1;
      if (roundIndex < LESSON_BALLOON_ROUND_COUNT) {
        startNextRound();
        setFeedback(true);
        return;
      }

      stopTimer();
      isRunning = false;
      hasWon = true;
      setStatus(`آفرین! هر چهار دور را کامل کردی؛ بادکنک را گرفتی! 🎉`);
      updateGame();
      setFeedback(true, "celebration");
      restartButton.focus();
      return;
    }

    setFeedback(false);
    setStatus(`این بار ${lessonBalloonSignDescription(currentSign, lesson)} بود؛ منتظر ${goalText()} بمان. فرصت بعدی می‌آید!`);
  });
}
