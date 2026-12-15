/* بازی‌های آموزشی عددهای یک تا ده. */
const NUMBER_LESSONS = Object.freeze([
  { value: 1, digit: "۱", word: "یک", icon: "🍎" },
  { value: 2, digit: "۲", word: "دو", icon: "🐠" },
  { value: 3, digit: "۳", word: "سه", icon: "🌼" },
  { value: 4, digit: "۴", word: "چهار", icon: "🍓" },
  { value: 5, digit: "۵", word: "پنج", icon: "🐞" },
  { value: 6, digit: "۶", word: "شش", icon: "⚽" },
  { value: 7, digit: "۷", word: "هفت", icon: "🦋" },
  { value: 8, digit: "۸", word: "هشت", icon: "🍐" },
  { value: 9, digit: "۹", word: "نه", icon: "🎈" },
  { value: 10, digit: "۱۰", word: "ده", icon: "⭐" }
]);

const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

function toPersianNumber(value) {
  return String(value).replace(/[0-9]/g, digit => PERSIAN_DIGITS[Number(digit)]);
}

function shuffleNumberChoices(values, random = Math.random) {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function makeNumberChoices(target, random = Math.random) {
  const choices = new Set();
  const candidates = [target, target - 1, target + 1, target - 2, target + 2, ...Array.from({ length: 10 }, (_, index) => index + 1)];
  for (const value of candidates) {
    if (value >= 1 && value <= 10) choices.add(value);
    if (choices.size === 3) break;
  }
  return shuffleNumberChoices([...choices], random);
}

function makeStarFieldNumbers(target, random = Math.random) {
  const distractors = Array.from({ length: 12 }, () => {
    const otherNumbers = Array.from({ length: 10 }, (_, index) => index + 1).filter(value => value !== target);
    return otherNumbers[Math.floor(random() * otherNumbers.length)];
  });
  return shuffleNumberChoices([target, target, target, ...distractors], random);
}

function getNumberSequence(target) {
  if (target === 1) return [null, 2, 3];
  if (target === 10) return [8, 9, null];
  return [target - 1, null, target + 1];
}

function initNumberLesson() {
  const app = document.getElementById("numberLessonContent");
  const error = document.getElementById("numberLessonError");
  const params = new URLSearchParams(window.location.search);
  const value = Number(params.get("n"));
  const lesson = NUMBER_LESSONS.find(item => item.value === value);

  if (!lesson) {
    if (error) error.hidden = false;
    return;
  }
  if (!app) return;

  app.hidden = false;
  document.title = `آموزش عدد ${lesson.word} | کلاس اول`;
  document.getElementById("numberLessonBreadcrumb").textContent = `درس ${lesson.digit}`;
  document.getElementById("numberLessonDigit").textContent = lesson.digit;
  document.getElementById("numberLessonIcon").textContent = lesson.icon;
  document.getElementById("numberLessonKicker").textContent = `ماجراجویی عدد ${lesson.digit}`;
  document.getElementById("numberLessonTitle").textContent = `درس عدد ${lesson.word}`;
  document.getElementById("numberLessonDescription").textContent = `در این درس، عدد ${lesson.digit} را می‌شماریم، می‌نویسیم و در بازی‌ها پیدا می‌کنیم.`;
  document.getElementById("numberLessonProgress").textContent = `درس ${lesson.digit} از ۱۰`;

  const previousLink = document.getElementById("previousNumberLesson");
  const nextLink = document.getElementById("nextNumberLesson");
  if (previousLink) {
    previousLink.href = value > 1 ? `number-lesson.html?n=${value - 1}` : "numbers.html";
    previousLink.textContent = value > 1 ? `← درس ${toPersianNumber(value - 1)} قبل` : "← فهرست درس‌ها";
  }
  if (nextLink) {
    nextLink.href = value < 10 ? `number-lesson.html?n=${value + 1}` : "numbers.html";
    nextLink.textContent = value < 10 ? `درس ${toPersianNumber(value + 1)} بعد ←` : "پایان بازی‌ها ✓";
  }

  initCountingGame(lesson);
  initWritingGame(lesson);
  initStarGame(lesson);
  initSequenceGame(lesson);
}

function initCountingGame(lesson) {
  const objects = document.getElementById("numberCountObjects");
  const progress = document.getElementById("numberCountProgress");
  const choices = document.getElementById("numberCountChoices");
  const feedback = document.getElementById("numberCountFeedback");
  if (!objects || !progress || !choices || !feedback) return;

  objects.innerHTML = Array.from({ length: lesson.value }, (_, index) => `
    <button class="number-count-object" type="button" data-count-object aria-pressed="false" aria-label="شکل شماره ${toPersianNumber(index + 1)} از ${lesson.digit}">
      <span aria-hidden="true">${lesson.icon}</span>
    </button>`).join("");

  let counted = 0;
  const answerButtons = makeNumberChoices(lesson.value).map(answer => `
    <button class="number-answer" type="button" data-count-answer="${answer}" disabled aria-label="${toPersianNumber(answer)}">
      ${toPersianNumber(answer)}
    </button>`).join("");
  choices.innerHTML = answerButtons;
  progress.textContent = `شکل‌های شمرده‌شده: ${toPersianNumber(counted)} از ${lesson.digit}`;
  feedback.textContent = "روی هر شکل یک بار بزن و با صدای بلند بشمار.";

  objects.querySelectorAll("[data-count-object]").forEach(button => {
    button.addEventListener("click", () => {
      const wasCounted = button.getAttribute("aria-pressed") === "true";
      button.setAttribute("aria-pressed", String(!wasCounted));
      button.classList.toggle("is-counted", !wasCounted);
      counted += wasCounted ? -1 : 1;
      progress.textContent = `شکل‌های شمرده‌شده: ${toPersianNumber(counted)} از ${lesson.digit}`;
      choices.querySelectorAll("[data-count-answer]").forEach(answer => { answer.disabled = counted !== lesson.value; });
      feedback.classList.remove("is-correct");
      feedback.textContent = counted === lesson.value
        ? "همه‌ی شکل‌ها را شمردی! حالا جواب درست را انتخاب کن."
        : "عالیه، یکی‌یکی ادامه بده تا همه‌ی شکل‌ها شمرده شوند.";
    });
  });

  choices.querySelectorAll("[data-count-answer]").forEach(button => {
    button.addEventListener("click", () => {
      if (counted !== lesson.value) return;
      const isCorrect = Number(button.dataset.countAnswer) === lesson.value;
      if (isCorrect) {
        feedback.textContent = `آفرین! ${lesson.digit} تا ${lesson.icon} شمردی.`;
        feedback.classList.add("is-correct");
        choices.querySelectorAll("button").forEach(answer => { answer.disabled = true; });
      } else {
        feedback.textContent = "یک بار دیگر شکل‌ها را بشمار و جواب را انتخاب کن.";
        feedback.classList.remove("is-correct");
        button.classList.add("is-wrong");
        window.setTimeout(() => button.classList.remove("is-wrong"), 500);
      }
    });
  });
}

function initWritingGame(lesson) {
  const canvas = document.getElementById("numberTraceCanvas");
  const guide = document.getElementById("numberTraceGuide");
  const status = document.getElementById("numberTraceStatus");
  const clearButton = document.getElementById("clearNumberTrace");
  const doneButton = document.getElementById("finishNumberTrace");
  if (!canvas || !guide || !status || !clearButton || !doneButton || typeof canvas.getContext !== "function") return;

  const context = canvas.getContext("2d");
  if (!context) return;

  guide.textContent = lesson.digit;
  canvas.setAttribute("aria-label", `عدد ${lesson.digit} را روی راهنمای کمرنگ با انگشت یا ماوس بنویس`);
  let drawing = false;
  let hasInk = false;
  let pixelRatio = 1;

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * pixelRatio);
    canvas.height = Math.round(rect.height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#087e72";
    context.lineWidth = Math.max(8, Math.min(14, rect.width / 34));
  }

  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  canvas.addEventListener("pointerdown", event => {
    event.preventDefault();
    const point = pointFromEvent(event);
    drawing = true;
    hasInk = true;
    context.beginPath();
    context.moveTo(point.x, point.y);
    context.lineTo(point.x + 0.1, point.y + 0.1);
    context.stroke();
    if (typeof canvas.setPointerCapture === "function") canvas.setPointerCapture(event.pointerId);
    status.textContent = "خوبه! مسیر عدد را دنبال کن.";
    status.classList.remove("is-correct");
  });

  canvas.addEventListener("pointermove", event => {
    if (!drawing) return;
    event.preventDefault();
    const point = pointFromEvent(event);
    context.lineTo(point.x, point.y);
    context.stroke();
  });

  const stopDrawing = () => { drawing = false; };
  canvas.addEventListener("pointerup", stopDrawing);
  canvas.addEventListener("pointercancel", stopDrawing);
  canvas.addEventListener("lostpointercapture", stopDrawing);

  clearButton.addEventListener("click", () => {
    context.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    hasInk = false;
    status.textContent = "پاک شد؛ دوباره روی عدد بکش.";
    status.classList.remove("is-correct");
  });

  doneButton.addEventListener("click", () => {
    if (!hasInk) {
      status.textContent = "اول با انگشت یا ماوس عدد را بنویس.";
      status.classList.remove("is-correct");
      return;
    }
    status.textContent = `آفرین! حالا نوشته‌ات را با شکل کمرنگ عدد ${lesson.digit} مقایسه کن.`;
    status.classList.add("is-correct");
  });

  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);
}

function initStarGame(lesson) {
  const field = document.getElementById("numberStarField");
  const status = document.getElementById("numberStarStatus");
  const refresh = document.getElementById("refreshNumberStars");
  if (!field || !status || !refresh) return;

  let found = 0;
  function renderStars() {
    found = 0;
    field.setAttribute("aria-label", `آسمان پرستاره؛ سه عدد ${lesson.digit} را پیدا کن`);
    field.innerHTML = makeStarFieldNumbers(lesson.value).map((value, index) => `
      <button class="number-star" type="button" data-star-value="${value}" aria-label="ستاره ${toPersianNumber(index + 1)}، عدد ${toPersianNumber(value)}">
        <span class="number-star__spark" aria-hidden="true">✦</span>
        <b aria-hidden="true">${toPersianNumber(value)}</b>
      </button>`).join("");
    status.textContent = `سه ستاره با عدد ${lesson.digit} را پیدا کن.`;

    field.querySelectorAll("[data-star-value]").forEach(button => {
      button.addEventListener("click", () => {
        if (button.disabled) return;
        if (Number(button.dataset.starValue) === lesson.value) {
          button.disabled = true;
          button.classList.add("is-found");
          found += 1;
          status.textContent = found === 3
            ? `آفرین! هر سه عدد ${lesson.digit} را در آسمان پیدا کردی.`
            : `پیدایش کردی! ${toPersianNumber(3 - found)} ستاره‌ی دیگر با عدد ${lesson.digit} مانده.`;
        } else {
          button.classList.add("is-wrong");
          status.textContent = `این ستاره عدد ${toPersianNumber(button.dataset.starValue)} دارد؛ دنبال ${lesson.digit} بگرد.`;
          window.setTimeout(() => button.classList.remove("is-wrong"), 500);
        }
      });
    });
  }

  refresh.addEventListener("click", renderStars);
  renderStars();
}

function initSequenceGame(lesson) {
  const sequence = document.getElementById("numberSequence");
  const choices = document.getElementById("numberSequenceChoices");
  const status = document.getElementById("numberSequenceStatus");
  if (!sequence || !choices || !status) return;

  sequence.innerHTML = getNumberSequence(lesson.value).map(value => value === null
    ? '<span class="number-sequence-slot number-sequence-slot--missing" aria-label="جای خالی">؟</span>'
    : `<span class="number-sequence-slot">${toPersianNumber(value)}</span>`).join("");
  choices.innerHTML = makeNumberChoices(lesson.value).map(answer => `
    <button class="number-answer" type="button" data-sequence-answer="${answer}" aria-label="${toPersianNumber(answer)}">${toPersianNumber(answer)}</button>`).join("");
  status.textContent = "عدد گمشده را پیدا کن.";

  choices.querySelectorAll("[data-sequence-answer]").forEach(button => {
    button.addEventListener("click", () => {
      const isCorrect = Number(button.dataset.sequenceAnswer) === lesson.value;
      if (isCorrect) {
        sequence.querySelector(".number-sequence-slot--missing").textContent = lesson.digit;
        status.textContent = `درست است! عدد ${lesson.digit} در جای خودش نشست.`;
        status.classList.add("is-correct");
        choices.querySelectorAll("button").forEach(answer => { answer.disabled = true; });
      } else {
        status.textContent = "یک بار از اول تا آخر بشمار و دوباره تلاش کن.";
        status.classList.remove("is-correct");
        button.classList.add("is-wrong");
        window.setTimeout(() => button.classList.remove("is-wrong"), 500);
      }
    });
  });
}

function bootNumberLearning() {
  if (document.body.dataset.page !== "number-lesson") return;
  if (document.getElementById("main")?.hidden) return;
  initNumberLesson();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootNumberLearning, { once: true });
  else bootNumberLearning();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { NUMBER_LESSONS, toPersianNumber, makeNumberChoices, makeStarFieldNumbers, getNumberSequence };
}
