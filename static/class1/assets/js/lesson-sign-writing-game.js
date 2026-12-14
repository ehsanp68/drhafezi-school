/* =========================================================
   بازی نشانه‌نویسی — تمرین دست‌نویسی با لمس یا ماوس
   ========================================================= */

function escapeLessonSignWritingHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[character]));
}

function lessonSignWritingPersianNumber(value) {
  return String(value).replace(/[0-9]/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

function lessonSignWritingDisplaySign(sign, lesson) {
  if (typeof lessonBalloonDisplaySign === "function") return lessonBalloonDisplaySign(sign, lesson);
  if (sign !== "ّ") return String(sign);

  const example = (lesson.letters || []).find((letter) => letter.g === sign)?.ex || "بّ";
  const characters = Array.from(String(example));
  const markIndex = characters.indexOf(sign);
  return markIndex > 0 ? `${characters[markIndex - 1]}${sign}` : `ب${sign}`;
}

function lessonSignWritingForms(sign, lesson) {
  const display = lessonSignWritingDisplaySign(sign, lesson);
  const glyphs = typeof lessonBalloonSignForms === "function"
    ? lessonBalloonSignForms(sign, lesson)
    : [display];
  const labels = glyphs.length === 4
    ? ["تنها", "آخر", "اول", "میانی"]
    : glyphs.length === 2
      ? ["تنها", "آخر"]
      : [""];

  return glyphs.map((glyph, index) => ({
    glyph,
    label: labels[index] || "",
    index
  }));
}

function initLessonSignWritingGame(lesson) {
  const section = document.querySelector("#lessonSignWritingBlock");
  if (!section || !lesson?.letters?.length) return;

  const launchers = document.querySelector("#lessonSignWritingLaunchers");
  const game = document.querySelector("#lessonSignWritingGame");
  if (!launchers || !game) return;

  const targetSigns = [...new Set(lesson.letters.map(({ g }) => String(g).trim()).filter(Boolean))];
  if (!targetSigns.length) return;

  section.hidden = false;
  launchers.innerHTML = targetSigns.map((sign) => {
    const display = lessonSignWritingDisplaySign(sign, lesson);
    const buttonLabel = sign === "ّ"
      ? `شروع بازی نوشتن تشدید روی ${Array.from(display)[0]}`
      : `شروع بازی نوشتن نشانه‌ی ${display}`;
    return `
      <button class="lesson-sign-writing-launch" type="button" data-writing-launch-sign="${escapeLessonSignWritingHtml(sign)}" aria-label="${escapeLessonSignWritingHtml(buttonLabel)}" aria-expanded="false" aria-controls="lessonSignWritingGame">
        <span class="lesson-sign-writing-launch__icon" aria-hidden="true">✍️</span>
        <span class="lesson-sign-writing-launch__text">نوشتن <b>${escapeLessonSignWritingHtml(display)}</b></span>
        <span class="lesson-sign-writing-launch__hint" aria-hidden="true">شروع کن</span>
      </button>`;
  }).join("");

  const formsWrap = game.querySelector("[data-writing-forms]");
  const board = game.querySelector("[data-writing-board]");
  const canvas = game.querySelector("[data-writing-canvas]");
  const guide = game.querySelector("[data-writing-guide]");
  const prompt = game.querySelector("[data-writing-prompt]");
  const targetLabel = game.querySelector("[data-writing-target]");
  const formLabel = game.querySelector("[data-writing-form-label]");
  const progressText = game.querySelector("[data-writing-progress-text]");
  const progressBar = game.querySelector("[data-writing-progressbar]");
  const progressFill = game.querySelector("[data-writing-progress-fill]");
  const status = game.querySelector("[data-writing-status]");
  const clearButton = game.querySelector('[data-writing-action="clear"]');
  const nextButton = game.querySelector('[data-writing-action="next"]');
  const nextLabel = game.querySelector("[data-writing-next-label]");
  const closeButton = game.querySelector('[data-writing-action="close"]');
  if (!formsWrap || !board || !canvas || !guide || !prompt || !targetLabel || !formLabel || !progressText || !progressBar || !progressFill || !status || !clearButton || !nextButton || !nextLabel || !closeButton) return;

  const context = typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
  if (!context) {
    status.textContent = "این مرورگر نمی‌تواند تخته‌ی نوشتن را باز کند.";
    return;
  }

  let targetSign = targetSigns[0];
  let forms = lessonSignWritingForms(targetSign, lesson);
  let currentFormIndex = 0;
  let strokesByForm = forms.map(() => []);
  let strokeLengths = forms.map(() => 0);
  let completedForms = new Set();
  let activeLauncher = null;
  let activePointerId = null;
  let activeStroke = null;
  let activeStrokeLength = 0;
  let activeStrokeFormIndex = null;
  let isFinished = false;
  let pixelRatio = 1;

  const formButtons = () => formsWrap.querySelectorAll("[data-writing-form-index]");
  const currentForm = () => forms[currentFormIndex] || forms[0];
  const targetDescription = () => targetSign === "ّ"
    ? `تشدید روی ${Array.from(lessonSignWritingDisplaySign(targetSign, lesson))[0]}`
    : `نشانه‌ی «${lessonSignWritingDisplaySign(targetSign, lesson)}»`;
  const setStatus = (message) => { status.textContent = message; };

  const canvasRect = () => canvas.getBoundingClientRect();

  const redraw = () => {
    const rect = canvasRect();
    if (!rect.width || !rect.height) return;

    context.clearRect(0, 0, rect.width, rect.height);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#fff4cf";
    context.fillStyle = "#fff4cf";
    context.lineWidth = Math.max(6, Math.min(14, rect.width * 0.018));

    for (const stroke of strokesByForm[currentFormIndex] || []) {
      if (!stroke.length) continue;
      context.beginPath();
      if (stroke.length === 1) {
        context.arc(stroke[0].x * rect.width, stroke[0].y * rect.height, context.lineWidth / 2, 0, Math.PI * 2);
        context.fill();
        continue;
      }
      context.moveTo(stroke[0].x * rect.width, stroke[0].y * rect.height);
      for (let index = 1; index < stroke.length; index += 1) {
        context.lineTo(stroke[index].x * rect.width, stroke[index].y * rect.height);
      }
      context.stroke();
    }
  };

  const resizeCanvas = () => {
    const rect = canvasRect();
    if (!rect.width || !rect.height) return;

    pixelRatio = typeof window !== "undefined" && Number.isFinite(window.devicePixelRatio)
      ? Math.max(1, Math.min(3, window.devicePixelRatio))
      : 1;
    canvas.width = Math.round(rect.width * pixelRatio);
    canvas.height = Math.round(rect.height * pixelRatio);
    if (typeof context.setTransform === "function") context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    else if (typeof context.scale === "function") context.scale(pixelRatio, pixelRatio);
    redraw();
  };

  const renderForms = () => {
    formsWrap.innerHTML = forms.map((form, index) => {
      const isCurrent = index === currentFormIndex;
      const isComplete = completedForms.has(index);
      const formName = form.label ? `شکل ${form.label}` : "نشانه";
      return `
        <button class="lesson-sign-writing-form ${isCurrent ? "is-current" : ""} ${isComplete ? "is-complete" : ""}" type="button" data-writing-form-index="${index}" aria-pressed="${isCurrent}" aria-label="${escapeLessonSignWritingHtml(`${formName} ${lessonSignWritingDisplaySign(targetSign, lesson)}`)}" ${isFinished ? "disabled" : ""}>
          <strong dir="rtl">${escapeLessonSignWritingHtml(form.glyph)}</strong>
          ${form.label ? `<span>${escapeLessonSignWritingHtml(form.label)}</span>` : ""}
          <i aria-hidden="true">${isComplete ? "✓" : ""}</i>
        </button>`;
    }).join("");
  };

  const renderGame = () => {
    const form = currentForm();
    if (!form) return;

    const display = lessonSignWritingDisplaySign(targetSign, lesson);
    guide.textContent = form.glyph;
    targetLabel.textContent = display;
    formLabel.textContent = form.label || "شکل نشانه";
    canvas.setAttribute("aria-label", `روی تخته شکل ${form.label || "نشانه"} ${display} را با انگشت یا ماوس بنویس`);
    prompt.textContent = `شکل ${form.label || "نشانه"} را روی خط کم‌رنگ بکش؛ با انگشت یا با نگه‌داشتن دکمه‌ی ماوس.`;
    progressText.textContent = `${lessonSignWritingPersianNumber(completedForms.size)} از ${lessonSignWritingPersianNumber(forms.length)} شکل نوشته شد`;
    progressBar.setAttribute("aria-valuenow", String(completedForms.size));
    progressBar.setAttribute("aria-valuemax", String(forms.length));
    progressFill.style.width = `${forms.length ? Math.round((completedForms.size / forms.length) * 100) : 0}%`;
    clearButton.disabled = isFinished || !(strokesByForm[currentFormIndex] || []).length;
    nextButton.disabled = !isFinished && !completedForms.has(currentFormIndex);
    const isLastForm = currentFormIndex === forms.length - 1;
    nextLabel.textContent = isFinished ? "دوباره بنویس" : (isLastForm ? "پایان تمرین" : "شکل بعدی");
    nextButton.setAttribute("aria-label", isFinished
      ? "شروع دوباره‌ی تمرین نوشتن"
      : (isLastForm ? "پایان تمرین نوشتن نشانه" : "رفتن به شکل بعدی"));
    renderForms();
  };

  const discardActiveStroke = () => {
    if (activePointerId === null) return;
    const strokes = activeStrokeFormIndex === null ? null : strokesByForm[activeStrokeFormIndex];
    if (strokes && activeStroke) {
      const strokeIndex = strokes.indexOf(activeStroke);
      if (strokeIndex !== -1) strokes.splice(strokeIndex, 1);
    }
    activePointerId = null;
    activeStroke = null;
    activeStrokeLength = 0;
    activeStrokeFormIndex = null;
    redraw();
    renderGame();
  };

  const clearCurrentForm = () => {
    discardActiveStroke();
    strokesByForm[currentFormIndex] = [];
    strokeLengths[currentFormIndex] = 0;
    completedForms.delete(currentFormIndex);
    redraw();
    renderGame();
    setStatus("تخته پاک شد؛ دوباره روی شکل کم‌رنگ بکش.");
  };

  const resetAllForms = () => {
    discardActiveStroke();
    currentFormIndex = 0;
    strokesByForm = forms.map(() => []);
    strokeLengths = forms.map(() => 0);
    completedForms = new Set();
    isFinished = false;
    renderGame();
    resizeCanvas();
    setStatus("از شکل اول شروع کن؛ روی خط راهنما بکش.");
  };

  const switchForm = (index) => {
    if (isFinished || !Number.isInteger(index) || index < 0 || index >= forms.length) return;
    discardActiveStroke();
    currentFormIndex = index;
    renderGame();
    redraw();
    setStatus(completedForms.has(index)
      ? "این شکل را نوشتی؛ اگر خواستی می‌توانی دوباره تمرینش کنی."
      : "حالا همین شکل را روی تخته بنویس.");
  };

  const advanceForm = () => {
    if (isFinished) {
      resetAllForms();
      return;
    }
    if (!completedForms.has(currentFormIndex)) {
      setStatus("اول شکل را روی تخته بکش؛ بعد می‌توانی ادامه بدهی.");
      return;
    }

    const nextIndex = forms.findIndex((_, index) => !completedForms.has(index));
    if (nextIndex === -1) {
      isFinished = true;
      renderGame();
      setStatus(`آفرین! همه‌ی شکل‌های ${targetDescription()} را نوشتی! 🎉`);
      nextButton.focus();
      return;
    }

    currentFormIndex = nextIndex;
    renderGame();
    redraw();
    setStatus("آفرین! حالا شکل بعدی را بنویس.");
  };

  const toPoint = (event) => {
    const rect = canvasRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
    };
  };

  const drawSegment = (first, second) => {
    const rect = canvasRect();
    if (!rect.width || !rect.height) return;
    context.beginPath();
    context.moveTo(first.x * rect.width, first.y * rect.height);
    context.lineTo(second.x * rect.width, second.y * rect.height);
    context.stroke();
  };

  const beginStroke = (event) => {
    if (isFinished || activePointerId !== null || (event.button !== undefined && event.button !== 0) || event.isPrimary === false) return;
    const point = toPoint(event);
    if (!point) return;
    if (typeof event.preventDefault === "function") event.preventDefault();
    activePointerId = event.pointerId ?? 1;
    activeStrokeLength = 0;
    activeStrokeFormIndex = currentFormIndex;
    activeStroke = [point];
    strokesByForm[currentFormIndex].push(activeStroke);
    try {
      if (typeof canvas.setPointerCapture === "function" && event.pointerId !== undefined) {
        canvas.setPointerCapture(event.pointerId);
      }
    } catch (error) {
      // Pointer capture can fail when a browser cancels a touch gesture.
    }
    redraw();
    renderGame();
  };

  const moveStroke = (event) => {
    if (activePointerId === null || (event.pointerId !== undefined && activePointerId !== event.pointerId)) return;
    const point = toPoint(event);
    if (!point) return;
    if (typeof event.preventDefault === "function") event.preventDefault();
    const previous = activeStroke[activeStroke.length - 1];
    activeStrokeLength += Math.hypot((point.x - previous.x) * canvasRect().width, (point.y - previous.y) * canvasRect().height);
    activeStroke.push(point);
    drawSegment(previous, point);
  };

  const endStroke = (event, cancelled = false) => {
    if (activePointerId === null || (event.pointerId !== undefined && activePointerId !== event.pointerId)) return;
    if (typeof event.preventDefault === "function") event.preventDefault();

    if (cancelled) {
      discardActiveStroke();
      setStatus("لمس یا حرکت ماوس متوقف شد؛ هر وقت آماده‌ای دوباره بکش.");
      return;
    }

    const strokeFormIndex = activeStrokeFormIndex === null ? currentFormIndex : activeStrokeFormIndex;
    const point = toPoint(event);
    const previous = activeStroke?.[activeStroke.length - 1];
    if (point && previous) {
      const finalDistance = Math.hypot((point.x - previous.x) * canvasRect().width, (point.y - previous.y) * canvasRect().height);
      if (finalDistance > 0) {
        activeStrokeLength += finalDistance;
        activeStroke.push(point);
        drawSegment(previous, point);
      }
    }

    activePointerId = null;
    activeStroke = null;
    activeStrokeFormIndex = null;
    const finishedStrokeLength = activeStrokeLength;
    strokeLengths[strokeFormIndex] += finishedStrokeLength;
    activeStrokeLength = 0;
    const rect = canvasRect();
    const minimumLength = Math.max(18, Math.min(48, Math.min(rect.width, rect.height) * 0.1));
    if (strokeLengths[strokeFormIndex] >= minimumLength && !completedForms.has(strokeFormIndex)) {
      completedForms.add(strokeFormIndex);
      const allFormsCompleted = completedForms.size === forms.length;
      if (typeof window !== "undefined" && typeof window.playLessonGameFeedbackSound === "function") {
        window.playLessonGameFeedbackSound(allFormsCompleted ? "celebration" : "correct");
      }
      if (allFormsCompleted) {
        setStatus(`آفرین! همه‌ی شکل‌های ${targetDescription()} را نوشتی! 🎉`);
      } else {
        setStatus(`آفرین! شکل ${forms[strokeFormIndex]?.label || "نشانه"} را نوشتی؛ حالا می‌توانی ادامه بدهی.`);
      }
      renderGame();
      return;
    }

    renderGame();
    if (!completedForms.has(strokeFormIndex)) {
      if (finishedStrokeLength > 0 && typeof window !== "undefined" && typeof window.playLessonGameFeedbackSound === "function") {
        window.playLessonGameFeedbackSound("incorrect");
      }
      setStatus("یک مسیر بلندتر روی خط کم‌رنگ بکش تا شکل ثبت شود.");
    }
  };

  const updateLauncherButtons = () => {
    launchers.querySelectorAll("[data-writing-launch-sign]").forEach((button) => {
      const selected = button.dataset.writingLaunchSign === targetSign && !game.hidden;
      button.setAttribute("aria-expanded", String(selected));
      button.classList.toggle("is-active", selected);
    });
  };

  const closeGame = () => {
    discardActiveStroke();
    game.hidden = true;
    if (activeLauncher) {
      activeLauncher.setAttribute("aria-expanded", "false");
      activeLauncher.classList.toggle("is-active", false);
      activeLauncher.focus();
    }
    activeLauncher = null;
  };

  const launchForSign = (button) => {
    const selectedSign = button.dataset.writingLaunchSign;
    if (!targetSigns.includes(selectedSign)) return;

    discardActiveStroke();
    activeLauncher = button;
    targetSign = selectedSign;
    forms = lessonSignWritingForms(targetSign, lesson);
    currentFormIndex = 0;
    strokesByForm = forms.map(() => []);
    strokeLengths = forms.map(() => 0);
    completedForms = new Set();
    isFinished = false;
    game.hidden = false;
    updateLauncherButtons();
    renderGame();
    resizeCanvas();
    setStatus("با انگشت یا ماوس روی شکل کم‌رنگ بکش.");
    if (typeof game.scrollIntoView === "function") game.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  launchers.addEventListener("click", (event) => {
    const button = event.target.closest("[data-writing-launch-sign]");
    if (button) launchForSign(button);
  });

  formsWrap.addEventListener("click", (event) => {
    const button = event.target.closest("[data-writing-form-index]");
    if (button && !button.disabled) switchForm(Number(button.dataset.writingFormIndex));
  });

  game.addEventListener("click", (event) => {
    const button = event.target.closest("[data-writing-action]");
    if (!button || button.disabled) return;
    const action = button.dataset.writingAction;
    if (action === "close") closeGame();
    if (action === "clear") clearCurrentForm();
    if (action === "next") advanceForm();
  });

  canvas.addEventListener("pointerdown", beginStroke);
  canvas.addEventListener("pointermove", moveStroke);
  canvas.addEventListener("pointerup", endStroke);
  canvas.addEventListener("pointercancel", (event) => endStroke(event, true));

  if (typeof ResizeObserver === "function") {
    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(canvas);
  } else if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("resize", resizeCanvas);
  }

  renderGame();
  resizeCanvas();
}
