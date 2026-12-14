/* =========================================================
   بازی دوم درس — پیدا کردن نشانه در متن
   هر نشانه دکمه‌ی شروع جداگانه دارد؛ نوشته از جمله‌ها یا
   واژه‌های همان درس ساخته می‌شود تا شکل‌های جایگاهی دیده شوند.
   ========================================================= */

function escapeLessonTextHuntHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));
}

function lessonTextHuntDisplaySign(sign, lesson) {
  if (sign !== "ّ") return String(sign);

  const example = (lesson.letters || []).find((letter) => letter.g === sign)?.ex || "بّ";
  const characters = Array.from(String(example));
  const markIndex = characters.indexOf(sign);
  return markIndex > 0 ? `${characters[markIndex - 1]}${sign}` : `ب${sign}`;
}

// Letter forms used in a word: dual-joining letters, and letters that only join to a preceding letter.
const LESSON_TEXT_HUNT_DUAL_JOINING_SIGNS = new Set([
  "ب", "پ", "ت", "ث", "ج", "چ", "ح", "خ", "س", "ش", "ص", "ض", "ط", "ظ",
  "ع", "غ", "ف", "ق", "ک", "گ", "ل", "م", "ن", "ه", "ی"
]);
const LESSON_TEXT_HUNT_RIGHT_JOINING_SIGNS = new Set(["ا", "آ", "د", "ذ", "ر", "ز", "ژ", "و"]);

function lessonTextHuntSearchSign(sign) {
  return String(sign);
}

function lessonTextHuntTargetForms(sign, lesson) {
  const display = lessonTextHuntDisplaySign(sign, lesson);
  const lessonSign = (lesson.letters || []).find((letter) => letter.g === sign);
  if (sign === "اَ" || lessonSign?.joinable === false) {
    return [{ position: "single", label: "", glyph: display }];
  }
  if (LESSON_TEXT_HUNT_DUAL_JOINING_SIGNS.has(sign)) {
    return [
      { position: "nonfinal", label: "غیرآخر", glyph: `${sign}ـ` },
      { position: "final", label: "آخر", glyph: `ـ${sign}` }
    ];
  }

  const baseSign = sign === "اُ" ? "ا" : sign;
  if (LESSON_TEXT_HUNT_RIGHT_JOINING_SIGNS.has(baseSign)) {
    return [
      { position: "nonfinal", label: "غیرآخر", glyph: display },
      { position: "final", label: "آخر", glyph: `ـ${display}` }
    ];
  }

  return [{ position: "single", label: "", glyph: display }];
}

function renderLessonTextHuntTargetForms(sign, lesson) {
  return lessonTextHuntTargetForms(sign, lesson).map(({ position, label, glyph }) => `
    <span class="lesson-text-hunt-board__target-form lesson-text-hunt-board__target-form--${position}">
      <strong dir="rtl">${escapeLessonTextHuntHtml(glyph)}</strong>
      ${label ? `<small>${escapeLessonTextHuntHtml(label)}</small>` : ""}
    </span>`).join("");
}

const LESSON_TEXT_HUNT_MARK_PATTERN = /^\p{M}$/u;

function lessonTextHuntRanges(text, sign) {
  const source = String(text);
  const ranges = [];
  if (!sign) return ranges;

  let fromIndex = 0;
  let matchIndex = source.indexOf(sign, fromIndex);
  while (matchIndex !== -1) {
    const start = sign === "ّ" ? Math.max(0, matchIndex - 1) : matchIndex;
    let end = matchIndex + sign.length;
    while (end < source.length) {
      const nextCharacter = String.fromCodePoint(source.codePointAt(end));
      if (!LESSON_TEXT_HUNT_MARK_PATTERN.test(nextCharacter)) break;
      end += nextCharacter.length;
    }
    ranges.push({ start, end });
    fromIndex = end;
    matchIndex = source.indexOf(sign, fromIndex);
  }

  return ranges;
}

function lessonTextHuntLines(lesson, targetSign) {
  const sentences = (lesson.sentences || []).map((sentence) => String(sentence).trim()).filter(Boolean);
  const shortText = String(lesson.text || "").trim();
  const sourceLines = [...sentences, ...(shortText ? [shortText] : [])];
  const searchSign = lessonTextHuntSearchSign(targetSign, lesson);
  const sourceMatches = sourceLines.reduce(
    (count, line) => count + lessonTextHuntRanges(line, searchSign).length,
    0
  );
  if (sourceMatches > 0) return sourceLines;

  if (targetSign === "اُ") {
    const example = (lesson.letters || []).find((letter) => letter.g === targetSign)?.ex || "اردک";
    const markedExample = String(example).replace(/^ا/, "اُ");
    if (lessonTextHuntRanges(markedExample, searchSign).length) {
      return [...sourceLines, `${markedExample} در آب است.`];
    }
  }

  const targetLetter = (lesson.letters || []).find((letter) => letter.g === targetSign);
  const example = String(targetLetter?.ex || "").trim();
  const examples = targetLetter?.joinable === false && example && lessonTextHuntRanges(example, searchSign).length
    ? [example]
    : [];
  const words = (lesson.words || [])
    .map((word) => String(word).trim())
    .filter((word) => word && lessonTextHuntRanges(word, searchSign).length);
  if (examples.length || words.length) {
    return [
      ...sourceLines,
      ...examples,
      ...(words.length ? [words.slice(0, 12).join("  ") + "."] : [])
    ];
  }

  return [...sourceLines, String(targetLetter?.ex || lessonTextHuntDisplaySign(targetSign, lesson))];
}

function renderLessonTextHuntLine(text, targetSign, accessibleName, firstIndex) {
  const source = String(text);
  const ranges = lessonTextHuntRanges(source, targetSign);
  const html = [];
  let cursor = 0;

  ranges.forEach(({ start, end }, rangeIndex) => {
    html.push(escapeLessonTextHuntHtml(source.slice(cursor, start)));
    html.push(`<span class="lesson-text-hunt__occurrence" role="button" tabindex="0" data-hunt-occurrence data-hunt-index="${firstIndex + rangeIndex}" aria-pressed="false" aria-label="${escapeLessonTextHuntHtml(accessibleName)}">${escapeLessonTextHuntHtml(source.slice(start, end))}</span>`);
    cursor = end;
  });
  html.push(escapeLessonTextHuntHtml(source.slice(cursor)));

  return { html: html.join(""), occurrenceCount: ranges.length };
}

function renderLessonTextHuntLines(lines, targetSign, lesson) {
  const display = lessonTextHuntDisplaySign(targetSign, lesson);
  const searchSign = lessonTextHuntSearchSign(targetSign, lesson);
  const accessibleName = targetSign === "ّ"
    ? `پیدا کردن تشدید روی ${Array.from(display)[0]}`
    : `پیدا کردن نشانه‌ی ${display}`;
  let nextIndex = 0;

  const html = lines.map((line) => {
    const rendered = renderLessonTextHuntLine(line, searchSign, accessibleName, nextIndex);
    nextIndex += rendered.occurrenceCount;
    return `<p class="lesson-text-hunt__line">${rendered.html}</p>`;
  }).join("");

  return { html, occurrenceCount: nextIndex };
}

function lessonTextHuntPersianNumber(value) {
  return String(value).replace(/[0-9]/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

function initLessonTextHuntGame(lesson) {
  const section = document.querySelector("#lessonTextHuntBlock");
  if (!section || !lesson?.letters?.length) return;

  const launchers = document.querySelector("#lessonTextHuntLaunchers");
  const game = document.querySelector("#lessonTextHuntGame");
  if (!launchers || !game) return;

  const targetSigns = [...new Set(lesson.letters.map(({ g }) => String(g).trim()).filter(Boolean))];
  if (!targetSigns.length) return;

  section.hidden = false;
  launchers.innerHTML = targetSigns.map((sign) => {
    const display = lessonTextHuntDisplaySign(sign, lesson);
    const isShadda = sign === "ّ";
    const buttonLabel = isShadda
      ? `شروع بازی پیدا کردن تشدید روی ${display}`
      : `شروع بازی پیدا کردن نشانه‌ی ${display} در متن`;
    const buttonText = isShadda ? "شکار تشدید روی" : "شکار نشانه‌ی";
    return `
      <button class="lesson-text-hunt-launch" type="button" data-hunt-launch-sign="${escapeLessonTextHuntHtml(sign)}" aria-label="${escapeLessonTextHuntHtml(buttonLabel)}" aria-expanded="false" aria-controls="lessonTextHuntGame">
        <span class="lesson-text-hunt-launch__icon" aria-hidden="true">🔎</span>
        <span class="lesson-text-hunt-launch__text">${buttonText} <b>${escapeLessonTextHuntHtml(display)}</b> در متن</span>
        <span class="lesson-text-hunt-launch__hint" aria-hidden="true">شروع کن</span>
      </button>`;
  }).join("");

  const prompt = game.querySelector("[data-hunt-prompt]");
  const targetLabel = game.querySelector("[data-hunt-target-label]");
  const targetCaption = game.querySelector("[data-hunt-target-caption]");
  const boardTarget = game.querySelector("[data-hunt-board-target]");
  const progressText = game.querySelector("[data-hunt-progress-text]");
  const progressBar = game.querySelector("[data-hunt-progressbar]");
  const progressFill = game.querySelector("[data-hunt-progress-fill]");
  const snail = game.querySelector("[data-hunt-snail]");
  const text = game.querySelector("[data-hunt-text]");
  const status = game.querySelector("[data-hunt-status]");
  const restartButton = game.querySelector('[data-hunt-action="restart"]');
  if (!prompt || !targetLabel || !targetCaption || !boardTarget || !progressText || !progressBar || !progressFill || !snail || !text || !status || !restartButton) return;

  let targetSign = targetSigns[0];
  let targetCount = 0;
  let foundCount = 0;
  let isComplete = false;
  let activeLauncher = null;

  const goalText = () => targetSign === "ّ"
    ? `تشدید روی «${Array.from(lessonTextHuntDisplaySign(targetSign, lesson))[0]}»`
    : `نشانه‌ی «${lessonTextHuntDisplaySign(targetSign, lesson)}»`;

  const setStatus = (message) => {
    status.textContent = message;
  };

  const updateLauncherButtons = () => {
    launchers.querySelectorAll("[data-hunt-launch-sign]").forEach((button) => {
      const isSelected = button.dataset.huntLaunchSign === targetSign && !game.hidden;
      button.setAttribute("aria-expanded", String(isSelected));
      button.classList.toggle("is-active", isSelected);
    });
  };

  const updateProgress = () => {
    const percentage = targetCount ? Math.round((foundCount / targetCount) * 100) : 0;
    progressText.textContent = `${lessonTextHuntPersianNumber(foundCount)} از ${lessonTextHuntPersianNumber(targetCount)} نشانه پیدا شد`;
    progressBar.setAttribute("aria-valuenow", String(foundCount));
    progressBar.setAttribute("aria-valuemax", String(targetCount));
    progressFill.style.width = `${percentage}%`;
    snail.style.insetInlineStart = `${percentage}%`;
  };

  const updateGame = () => {
    const display = lessonTextHuntDisplaySign(targetSign, lesson);
    prompt.textContent = isComplete
      ? `آفرین! همه‌ی نمونه‌های ${goalText()} را در متن پیدا کردی.`
      : `${goalText()} را در متن پیدا کن؛ روی همه‌ی نمونه‌هایش بزن.`;
    targetCaption.textContent = targetSign === "ّ" ? "نشانه‌ی هدف: تشدید روی" : "نشانه‌ی هدف:";
    targetLabel.textContent = display;
    boardTarget.innerHTML = renderLessonTextHuntTargetForms(targetSign, lesson);
    updateProgress();
    restartButton.hidden = !isComplete;
    updateLauncherButtons();
  };

  const startGame = () => {
    const lines = lessonTextHuntLines(lesson, targetSign);
    const rendered = renderLessonTextHuntLines(lines, targetSign, lesson);
    targetCount = rendered.occurrenceCount;
    foundCount = 0;
    isComplete = false;
    text.innerHTML = rendered.html;
    setStatus(`متن را بگرد و همه‌ی نمونه‌های ${goalText()} را پیدا کن.`);
    updateGame();
    const firstOccurrence = text.querySelector("[data-hunt-occurrence]");
    if (firstOccurrence && typeof firstOccurrence.focus === "function") firstOccurrence.focus({ preventScroll: true });
  };

  const closeGame = () => {
    game.hidden = true;
    if (activeLauncher) {
      activeLauncher.setAttribute("aria-expanded", "false");
      activeLauncher.classList.toggle("is-active", false);
      activeLauncher.focus();
    }
    activeLauncher = null;
  };

  const launchForSign = (button) => {
    const selectedSign = button.dataset.huntLaunchSign;
    if (!targetSigns.includes(selectedSign)) return;

    activeLauncher = button;
    targetSign = selectedSign;
    game.hidden = false;
    startGame();
    if (typeof game.scrollIntoView === "function") {
      game.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const selectOccurrence = (occurrence) => {
    if (isComplete || occurrence.getAttribute("aria-pressed") === "true") return;

    occurrence.setAttribute("aria-pressed", "true");
    occurrence.classList.toggle("is-found", true);
    foundCount += 1;

    if (foundCount >= targetCount) {
      foundCount = targetCount;
      isComplete = true;
      if (typeof window !== "undefined" && typeof window.playLessonGameFeedbackSound === "function") {
        window.playLessonGameFeedbackSound("celebration");
      }
      setStatus(`آفرین! همه‌ی نمونه‌های ${goalText()} را پیدا کردی! 🎉`);
      updateGame();
      restartButton.focus();
      return;
    }

    if (typeof window !== "undefined" && typeof window.playLessonGameFeedbackSound === "function") {
      window.playLessonGameFeedbackSound("correct");
    }
    setStatus(`آفرین! ${lessonTextHuntPersianNumber(foundCount)} از ${lessonTextHuntPersianNumber(targetCount)} را پیدا کردی؛ ادامه بده!`);
    updateGame();
  };

  launchers.addEventListener("click", (event) => {
    const launchButton = event.target.closest("[data-hunt-launch-sign]");
    if (launchButton) launchForSign(launchButton);
  });

  game.addEventListener("click", (event) => {
    const actionButton = event.target.closest("[data-hunt-action]");
    if (actionButton) {
      if (actionButton.dataset.huntAction === "close") closeGame();
      if (actionButton.dataset.huntAction === "restart") startGame();
      return;
    }

    const occurrence = event.target.closest("[data-hunt-occurrence]");
    if (occurrence) {
      selectOccurrence(occurrence);
      return;
    }

    if (!isComplete && event.target.closest("[data-hunt-text]")) {
      if (typeof window !== "undefined" && typeof window.playLessonGameFeedbackSound === "function") {
        window.playLessonGameFeedbackSound("incorrect");
      }
      setStatus(`این بخش نشانه‌ی هدف نیست؛ دوباره با دقت بگرد.`);
    }
  });

  game.addEventListener("keydown", (event) => {
    const occurrence = event.target.closest("[data-hunt-occurrence]");
    if (!occurrence || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    selectOccurrence(occurrence);
  });
}
