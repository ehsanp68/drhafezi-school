/* =========================================================
   بازی بادکنک نشانه‌ها — بازی اول در صفحه‌ی هر درس
   نشانه‌های هدف از درس جاری و حواس‌پرت‌کن‌ها از نشانه‌های
   همین درس و درس‌های پیشین انتخاب می‌شوند.
   ========================================================= */

const LESSON_BALLOON_CHANGE_MS = 1100;
const LESSON_BALLOON_PREVIOUS_SIGN_LIMIT = 4;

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
  if (sign !== "ّ") return sign;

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

  const launcher = document.querySelector("#startLessonBalloonGame");
  const game = document.querySelector("#lessonBalloonGame");
  const targets = document.querySelector("#lessonBalloonTargets");
  if (!launcher || !game || !targets) return;

  const targetSigns = [...new Set(lesson.letters.map(({ g }) => String(g).trim()).filter(Boolean))];
  const signs = getLessonBalloonSigns(lesson);
  if (!targetSigns.length || !signs.length) return;

  section.hidden = false;
  targets.innerHTML = targetSigns.map((sign) => {
    const display = lessonBalloonDisplaySign(sign, lesson);
    const accessibleName = lessonBalloonSignDescription(sign, lesson);
    const isLong = Array.from(display).length > 2;
    return `
      <button class="lesson-balloon-game__target ${isLong ? "is-long" : ""}" type="button" data-target-sign="${escapeLessonBalloonHtml(sign)}" aria-label="${escapeLessonBalloonHtml(accessibleName)}" aria-pressed="false">
        ${escapeLessonBalloonHtml(display)}
      </button>`;
  }).join("");

  const prompt = game.querySelector("[data-balloon-prompt]");
  const targetLabel = game.querySelector("[data-balloon-target-label]");
  const targetCaption = game.querySelector("[data-balloon-target-caption]");
  const balloonButton = game.querySelector("[data-balloon-button]");
  const balloonSign = game.querySelector("[data-balloon-sign]");
  const status = game.querySelector("[data-balloon-status]");
  const stage = game.querySelector("[data-balloon-stage]");
  const startButton = game.querySelector('[data-balloon-action="start"]');
  const restartButton = game.querySelector('[data-balloon-action="restart"]');
  if (!prompt || !targetLabel || !targetCaption || !balloonButton || !balloonSign || !status || !stage || !startButton || !restartButton) return;

  let targetSign = targetSigns[0];
  let currentSign = "";
  let signCycle = [];
  let intervalId = null;
  let isRunning = false;
  let hasWon = false;

  const stopTimer = () => {
    if (intervalId !== null) clearInterval(intervalId);
    intervalId = null;
  };

  const setStatus = (message) => {
    status.textContent = message;
  };

  const goalText = () => targetSign === "ّ"
    ? `نشانه‌ی تشدید (${lessonBalloonDisplaySign(targetSign, lesson)})`
    : `نشانه‌ی «${lessonBalloonDisplaySign(targetSign, lesson)}»`;

  const updateTargetButtons = () => {
    targets.querySelectorAll("[data-target-sign]").forEach((button) => {
      const isSelected = button.dataset.targetSign === targetSign;
      button.classList.toggle("is-selected", isSelected);
      button.setAttribute("aria-pressed", String(isSelected));
    });
  };

  const updateGame = () => {
    prompt.textContent = hasWon
      ? `آفرین! ${goalText()} را پیدا کردی.`
      : `${goalText()} را پیدا کن و وقتی داخل بادکنک آمد، روی آن بزن.`;
    targetCaption.textContent = targetSign === "ّ" ? "نشانه‌ی هدف: تشدید روی" : "نشانه‌ی هدف:";
    targetLabel.textContent = lessonBalloonDisplaySign(targetSign, lesson);
    const displayCurrentSign = currentSign ? lessonBalloonDisplaySign(currentSign, lesson) : "؟";
    balloonSign.textContent = displayCurrentSign;
    balloonSign.classList.toggle("is-long", Array.from(displayCurrentSign).length > 2);
    balloonButton.disabled = !isRunning;
    balloonButton.setAttribute(
      "aria-label",
      currentSign ? `بادکنک؛ ${lessonBalloonSignDescription(currentSign, lesson)} داخل آن است` : "بادکنک آماده‌ی بازی است"
    );
    startButton.hidden = isRunning || hasWon;
    restartButton.hidden = !hasWon;
    stage.classList.toggle("is-won", hasWon);
    updateTargetButtons();
  };

  const showNextSign = () => {
    if (!isRunning) return;
    if (!signCycle.length) signCycle = buildLessonBalloonCycle(signs, targetSign);

    let nextSign = signCycle.shift();
    if (nextSign === currentSign && signCycle.length) {
      signCycle.push(nextSign);
      nextSign = signCycle.shift();
    }

    currentSign = nextSign;
    balloonSign.textContent = lessonBalloonDisplaySign(currentSign, lesson);
    balloonSign.classList.toggle("is-long", Array.from(balloonSign.textContent).length > 2);
    balloonButton.setAttribute("aria-label", `بادکنک؛ ${lessonBalloonSignDescription(currentSign, lesson)} داخل آن است`);
  };

  const startRound = () => {
    stopTimer();
    isRunning = true;
    hasWon = false;
    currentSign = "";
    signCycle = buildLessonBalloonCycle(signs, targetSign);
    setStatus(`بازی شروع شد؛ منتظر ${goalText()} بمان!`);
    updateGame();
    showNextSign();
    intervalId = setInterval(showNextSign, LESSON_BALLOON_CHANGE_MS);
    balloonButton.focus();
  };

  const closeGame = () => {
    stopTimer();
    isRunning = false;
    game.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    launcher.focus();
  };

  launcher.addEventListener("click", () => {
    if (!game.hidden) {
      closeGame();
      return;
    }

    targetSign = targetSigns[0];
    currentSign = "";
    signCycle = [];
    isRunning = false;
    hasWon = false;
    game.hidden = false;
    launcher.setAttribute("aria-expanded", "true");
    setStatus(`${goalText()} را انتخاب کردیم؛ اگر خواستی نشانه‌ی دیگری را بزن و بعد شروع کن.`);
    updateGame();
    startButton.focus();
    if (typeof game.scrollIntoView === "function") {
      game.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });

  game.addEventListener("click", (event) => {
    const actionButton = event.target.closest("[data-balloon-action]");
    if (actionButton) {
      if (actionButton.dataset.balloonAction === "close") closeGame();
      if (actionButton.dataset.balloonAction === "start" || actionButton.dataset.balloonAction === "restart") startRound();
      return;
    }

    const targetButton = event.target.closest("[data-target-sign]");
    if (targetButton) {
      const nextTarget = targetButton.dataset.targetSign;
      if (!targetSigns.includes(nextTarget) || nextTarget === targetSign) return;
      targetSign = nextTarget;
      currentSign = "";
      signCycle = [];
      hasWon = false;
      if (isRunning) {
        startRound();
      } else {
        setStatus(`${goalText()} را انتخاب کردی؛ برای دیدن بادکنک‌ها شروع کن.`);
        updateGame();
      }
      return;
    }

    const clickedBalloon = event.target.closest("[data-balloon-button]");
    if (!clickedBalloon || !isRunning) return;

    if (currentSign === targetSign) {
      stopTimer();
      isRunning = false;
      hasWon = true;
      setStatus(`آفرین! درست روی ${goalText()} زدی؛ بادکنک را گرفتی! 🎉`);
      updateGame();
      restartButton.focus();
      return;
    }

    setStatus(`این بار ${lessonBalloonSignDescription(currentSign, lesson)} بود؛ منتظر ${goalText()} بمان. فرصت بعدی می‌آید!`);
  });
}
