/* Picture-to-word matching with picture cards and choices drawn from the current lesson only. */
const LESSON_PICTURE_WORD_CARDS = {
  1: [
    { word: "آب", picture: "💧", alt: "قطره‌ی آب" },
    { word: "بابا", picture: "👨", alt: "پدر" },
    { word: "باب", picture: "🚪", alt: "درِ خانه" },
    { word: "با", picture: "🤝", alt: "دو نفر در کنار هم" }
  ],
  2: [
    { word: "باد", picture: "💨", alt: "وزیدن باد" },
    { word: "داد", picture: "🤲", alt: "دادن یک هدیه" },
    { word: "آباد", picture: "🏘️", alt: "خانه‌های یک آبادی" },
    { word: "دادا", picture: "👴", alt: "پدربزرگ" }
  ],
  3: [
    { word: "بادام", picture: "🥜", alt: "بادام" },
    { word: "سَبَد", picture: "🧺", alt: "سبد" },
    { word: "اَسَد", picture: "🦁", alt: "شیر" },
    { word: "داس", picture: "🌾", alt: "داس در مزرعه" },
    { word: "آدامس", picture: "🍬", alt: "آدامس" }
  ],
  4: [
    { word: "تاب", picture: "🎠", alt: "تاب‌بازی" },
    { word: "توت", picture: "🍓", alt: "توت" },
    { word: "ماست", picture: "🥛", alt: "کاسه‌ی ماست" },
    { word: "دَست", picture: "✋", alt: "دست" },
    { word: "دود", picture: "🌫️", alt: "دود" }
  ],
  5: [
    { word: "نان", picture: "🍞", alt: "نان" },
    { word: "باران", picture: "🌧️", alt: "باران" },
    { word: "نور", picture: "☀️", alt: "نور خورشید" },
    { word: "سَرد", picture: "🧊", alt: "یخ و سرما" },
    { word: "مادَر", picture: "👩", alt: "مادر" }
  ],
  6: [
    { word: "زَبان", picture: "👅", alt: "زبان" },
    { word: "سیب", picture: "🍎", alt: "سیب" },
    { word: "زَرد", picture: "🟨", alt: "رنگ زرد" },
    { word: "آواز", picture: "🎵", alt: "آواز و موسیقی" },
    { word: "دوربین", picture: "📷", alt: "دوربین" },
    { word: "بَستَنی", picture: "🍦", alt: "بستنی" }
  ],
  7: [
    { word: "ماه", picture: "🌙", alt: "ماه در آسمان" },
    { word: "شَهر", picture: "🏙️", alt: "شهر" },
    { word: "شام", picture: "🍽️", alt: "شام" },
    { word: "هَشت", picture: "8️⃣", alt: "عدد هشت" },
    { word: "شیر", picture: "🥛", alt: "یک لیوان شیر" },
    { word: "شیشه", picture: "🪟", alt: "پنجره‌ی شیشه‌ای" }
  ],
  8: [
    { word: "سیب", picture: "🍎", alt: "سیب" },
    { word: "ماهی", picture: "🐟", alt: "ماهی" },
    { word: "دیوار", picture: "🧱", alt: "دیوار آجری" },
    { word: "ستاره", picture: "⭐", alt: "ستاره" },
    { word: "آسمان", picture: "🌌", alt: "آسمان شب" }
  ],
  9: [
    { word: "کوه", picture: "⛰️", alt: "کوه" },
    { word: "کتاب", picture: "📘", alt: "کتاب" },
    { word: "کبوتر", picture: "🕊️", alt: "کبوتر" },
    { word: "کیک", picture: "🎂", alt: "کیک" },
    { word: "کودک", picture: "🧒", alt: "کودک" },
    { word: "کاسه", picture: "🥣", alt: "کاسه" }
  ],
  10: [
    { word: "توپ", picture: "⚽", alt: "توپ" },
    { word: "گاو", picture: "🐄", alt: "گاو" },
    { word: "پارو", picture: "🛶", alt: "قایق و پارو" },
    { word: "پروانه", picture: "🦋", alt: "پروانه" },
    { word: "گندم", picture: "🌾", alt: "خوشه‌ی گندم" },
    { word: "گربه", picture: "🐈", alt: "گربه" },
    { word: "گردو", picture: "🌰", alt: "گردو" }
  ],
  11: [
    { word: "خروس", picture: "🐓", alt: "خروس" },
    { word: "خانه", picture: "🏠", alt: "خانه" },
    { word: "فرش", picture: "🧶", alt: "فرش بافته‌شده" },
    { word: "خواب", picture: "😴", alt: "خوابیدن" },
    { word: "خرس", picture: "🐻", alt: "خرس" },
    { word: "خودکار", picture: "🖊️", alt: "خودکار" },
    { word: "نخود", picture: "🫛", alt: "غلاف نخود" }
  ],
  12: [
    { word: "قلم", picture: "🖊️", alt: "قلم" },
    { word: "لاله", picture: "🌷", alt: "لاله" },
    { word: "قلب", picture: "❤️", alt: "قلب" },
    { word: "قایق", picture: "🚤", alt: "قایق" },
    { word: "لیمو", picture: "🍋", alt: "لیمو" },
    { word: "قاشق", picture: "🥄", alt: "قاشق" },
    { word: "قفل", picture: "🔒", alt: "قفل" },
    { word: "قناری", picture: "🐤", alt: "قناری" }
  ],
  13: [
    { word: "جوجه", picture: "🐣", alt: "جوجه" },
    { word: "جارو", picture: "🧹", alt: "جارو" },
    { word: "جیب", picture: "👖", alt: "جیب شلوار" },
    { word: "برنج", picture: "🍚", alt: "برنج" },
    { word: "جنگل", picture: "🌳", alt: "جنگل" },
    { word: "جوراب", picture: "🧦", alt: "جوراب" },
    { word: "جاده", picture: "🛣️", alt: "جاده" }
  ],
  14: [
    { word: "چای", picture: "🍵", alt: "فنجان چای" },
    { word: "چاقو", picture: "🔪", alt: "چاقو" },
    { word: "چکمه", picture: "🥾", alt: "چکمه" },
    { word: "چادر", picture: "⛺", alt: "چادر" },
    { word: "چتر", picture: "☂️", alt: "چتر" },
    { word: "چشم", picture: "👁️", alt: "چشم" },
    { word: "چوب", picture: "🪵", alt: "چوب" },
    { word: "چمن", picture: "🌱", alt: "چمن" }
  ],
  15: [
    { word: "ژاله", picture: "💧", alt: "شبنم روی برگ" },
    { word: "ژاکت", picture: "🧥", alt: "ژاکت" },
    { word: "اژدها", picture: "🐉", alt: "اژدها" },
    { word: "خواب", picture: "😴", alt: "خوابیدن" },
    { word: "خواهر", picture: "👧", alt: "خواهر" },
    { word: "خوابگاه", picture: "🏫", alt: "خوابگاه" }
  ],
  16: [
    { word: "شکلات", picture: "🍫", alt: "شکلات" },
    { word: "کفش", picture: "👞", alt: "کفش" },
    { word: "بشقاب", picture: "🍽️", alt: "بشقاب" },
    { word: "انگور", picture: "🍇", alt: "انگور" },
    { word: "انگشت", picture: "☝️", alt: "انگشت" },
    { word: "آشپز", picture: "🧑‍🍳", alt: "آشپز" },
    { word: "پزشک", picture: "🩺", alt: "پزشک" },
    { word: "نقّاشی", picture: "🎨", alt: "نقاشی و رنگ‌ها" }
  ],
  17: [
    { word: "صابون", picture: "🧼", alt: "صابون" },
    { word: "صدا", picture: "🔊", alt: "بلندگو و صدا" },
    { word: "ذرت", picture: "🌽", alt: "ذرت" },
    { word: "صندلی", picture: "🪑", alt: "صندلی" },
    { word: "صندوق", picture: "📦", alt: "صندوق" },
    { word: "صخره", picture: "🪨", alt: "صخره" },
    { word: "صدف", picture: "🐚", alt: "صدف" },
    { word: "ذرّه‌بین", picture: "🔍", alt: "ذره‌بین" }
  ],
  18: [
    { word: "عینک", picture: "👓", alt: "عینک" },
    { word: "عسل", picture: "🍯", alt: "عسل" },
    { word: "ثانیه", picture: "⏱️", alt: "زمان‌سنج ثانیه" },
    { word: "عمو", picture: "👨‍🦳", alt: "عمو" },
    { word: "معلّم", picture: "🧑‍🏫", alt: "معلم" },
    { word: "عید", picture: "🎉", alt: "جشن عید" },
    { word: "علف", picture: "🌿", alt: "علف" },
    { word: "عین", picture: "👁️", alt: "چشم" }
  ],
  19: [
    { word: "حلزون", picture: "🐌", alt: "حلزون" },
    { word: "حلقه", picture: "💍", alt: "حلقه" },
    { word: "حباب", picture: "🫧", alt: "حباب" },
    { word: "حشره", picture: "🐞", alt: "حشره" },
    { word: "صحرا", picture: "🏜️", alt: "صحرا" },
    { word: "حلوا", picture: "🍬", alt: "شیرینی حلوا" },
    { word: "حوله", picture: "🧖", alt: "حوله و حمام" },
    { word: "حیوانات", picture: "🐾", alt: "رد پای حیوانات" }
  ],
  20: [
    { word: "طوطی", picture: "🦜", alt: "طوطی" },
    { word: "طبل", picture: "🥁", alt: "طبل" },
    { word: "طلا", picture: "💰", alt: "سکه‌های طلا" },
    { word: "طناب", picture: "🪢", alt: "طناب گره‌خورده" },
    { word: "طوفان", picture: "🌪️", alt: "طوفان" },
    { word: "حوض", picture: "🏊", alt: "حوض آب" },
    { word: "طبیب", picture: "🩺", alt: "پزشک" }
  ],
  21: [
    { word: "غاز", picture: "🪿", alt: "غاز" },
    { word: "باغ", picture: "🌳", alt: "باغ درختان" },
    { word: "غذا", picture: "🍲", alt: "غذا" },
    { word: "چراغ", picture: "🪔", alt: "چراغ" },
    { word: "قورباغه", picture: "🐸", alt: "قورباغه" },
    { word: "غار", picture: "🕳️", alt: "غار" },
    { word: "مرغ", picture: "🐔", alt: "مرغ" },
    { word: "غروب", picture: "🌇", alt: "غروب خورشید" }
  ],
  22: [
    { word: "ظرف", picture: "🥣", alt: "ظرف" },
    { word: "ظهر", picture: "☀️", alt: "خورشید در ظهر" },
    { word: "نظم", picture: "🗂️", alt: "وسایل مرتب و منظم" },
    { word: "نظافت", picture: "🧹", alt: "تمیزکاری و نظافت" },
    { word: "لحظه", picture: "⏱️", alt: "یک لحظه روی ساعت" },
    { word: "منظر", picture: "🏞️", alt: "منظره‌ی طبیعت" },
    { word: "حافظ", picture: "📚", alt: "کتاب‌های حافظ" }
  ]
};

const LESSON_PICTURE_WORD_EXCLUDED_WORDS = new Set([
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
const LESSON_PICTURE_WORD_MARK_PATTERN = /[\u064B-\u065F\u0670]/g;
const LESSON_PICTURE_WORD_JOINER_PATTERN = /[\u200c\u200d]/g;

function normalizeLessonPictureWord(word) {
  return String(word)
    .normalize("NFC")
    .replace(LESSON_PICTURE_WORD_MARK_PATTERN, "")
    .replace(LESSON_PICTURE_WORD_JOINER_PATTERN, "");
}

function shuffleLessonPictureWordItems(items) {
  const shuffled = items.slice();
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  if (shuffled.length > 1 && shuffled.every((item, index) => item === items[index])) {
    shuffled.push(shuffled.shift());
  }
  return shuffled;
}

function escapeLessonPictureWordHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  }[character]));
}

function lessonPictureWordNumber(value) {
  return String(value).replace(/[0-9]/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

function initLessonPictureWordGame(lesson) {
  const launcher = document.querySelector("#startLessonPictureWord");
  const game = document.querySelector("#lessonPictureWordGame");
  const block = document.querySelector("#lessonPictureWordBlock");
  if (!launcher || !game || !lesson || !Array.isArray(lesson.words)) return;

  const lessonWords = [...new Set(lesson.words.map((word) => String(word)))].filter((word) => {
    return !LESSON_PICTURE_WORD_EXCLUDED_WORDS.has(normalizeLessonPictureWord(word));
  });
  const pictureCards = (LESSON_PICTURE_WORD_CARDS[lesson.n] || [])
    .map((card, pictureIndex) => ({ ...card, pictureIndex }))
    .filter((card) => lessonWords.includes(card.word));
  if (!pictureCards.length || lessonWords.length < 2) {
    if (block) block.hidden = true;
    return;
  }
  if (block) block.hidden = false;

  let cardDeck = [];
  let cardIndex = 0;
  let choices = [];
  let selectedChoiceIndex = -1;
  let answered = false;
  let runStarted = false;
  let feedbackMessage = "";
  let feedbackType = "";

  const playFeedback = (result) => {
    if (typeof window !== "undefined" && typeof window.playLessonGameFeedbackSound === "function") {
      window.playLessonGameFeedbackSound(result);
    }
  };

  const closeGame = () => {
    game.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    if (typeof launcher.focus === "function") launcher.focus();
  };

  const setUpCard = () => {
    const card = cardDeck[cardIndex];
    if (!card) return;
    const distractors = shuffleLessonPictureWordItems(lessonWords.filter((word) => word !== card.word)).slice(0, 3);
    choices = shuffleLessonPictureWordItems([card.word, ...distractors]);
    selectedChoiceIndex = -1;
    answered = false;
    feedbackType = "";
    feedbackMessage = "به تصویر نگاه کن و واژه‌ی مناسب را انتخاب کن.";
  };

  const topBarMarkup = (showProgress = true) => `
    <div class="lesson-picture-word__topbar" dir="rtl">
      ${showProgress ? `<span class="lesson-picture-word__progress">تصویر ${escapeLessonPictureWordHtml(lessonPictureWordNumber(cardIndex + 1))} از ${escapeLessonPictureWordHtml(lessonPictureWordNumber(cardDeck.length))}</span>` : ""}
      <button class="lesson-picture-word__close" type="button" data-picture-action="close" aria-label="بستن بازی تصویر و واژه" title="بستن بازی"><span aria-hidden="true">×</span></button>
    </div>`;

  const renderFinished = () => `
    ${topBarMarkup(false)}
    <div class="lesson-picture-word__finish" dir="rtl">
      <span class="lesson-picture-word__finish-icon" aria-hidden="true">🏆</span>
      <p class="lesson-picture-word__kicker">پایان بازی</p>
      <h3 id="lessonPictureWordTitle">آفرین! همه‌ی تصویرها را با واژه‌ی درست جور کردی</h3>
      <p class="lesson-picture-word__finish-note">${escapeLessonPictureWordHtml(lessonPictureWordNumber(cardDeck.length))} تصویر را با موفقیت پیدا کردی.</p>
      <div class="lesson-picture-word__controls">
        <button class="btn btn--primary" type="button" data-picture-action="restart">🔄 دوباره بازی کن</button>
        <button class="btn btn--sm" type="button" data-picture-action="close">بستن بازی</button>
      </div>
    </div>`;

  const renderRound = () => {
    const card = cardDeck[cardIndex];
    if (!card) return renderFinished();
    return `
      <h3 id="lessonPictureWordTitle" class="visually-hidden">بازی تصویر و واژه</h3>
      ${topBarMarkup()}
      <p class="lesson-picture-word__instruction">واژه‌ی مناسب هر تصویر را از میان واژه‌های همین درس پیدا کن.</p>
      <div class="lesson-picture-word__picture-card" dir="rtl">
        <span class="lesson-picture-word__illustration" role="img" aria-label="${escapeLessonPictureWordHtml(card.alt)}" data-picture-card-index="${card.pictureIndex}"><span aria-hidden="true">${escapeLessonPictureWordHtml(card.picture)}</span></span>
      </div>
      <div class="lesson-picture-word__choices" role="group" aria-label="واژه‌های درس برای انتخاب">
        ${choices.map((word, choiceIndex) => {
          const isSelected = selectedChoiceIndex === choiceIndex;
          const isCorrect = isSelected && answered;
          const isIncorrect = isSelected && !answered && feedbackType === "error";
          const stateClass = isCorrect ? " is-correct" : isIncorrect ? " is-incorrect" : "";
          return `<button class="lesson-picture-word__choice${stateClass}" type="button" data-picture-word-index="${choiceIndex}" aria-pressed="${isSelected}" ${answered ? "disabled" : ""} lang="fa" dir="rtl">${escapeLessonPictureWordHtml(word)}</button>`;
        }).join("")}
      </div>
      <p class="lesson-picture-word__status ${feedbackType ? `is-${feedbackType}` : ""}" data-picture-status role="status" aria-live="polite">${escapeLessonPictureWordHtml(feedbackMessage)}</p>
      <div class="lesson-picture-word__controls" dir="rtl">
        <button class="btn btn--primary" type="button" data-picture-action="next" ${answered ? "" : "disabled"}>${cardIndex === cardDeck.length - 1 ? "پایان بازی 🎉" : "تصویر بعدی ←"}</button>
      </div>`;
  };

  const render = () => {
    game.innerHTML = cardIndex >= cardDeck.length ? renderFinished() : renderRound();
  };

  const startNewRun = () => {
    cardDeck = shuffleLessonPictureWordItems(pictureCards);
    cardIndex = 0;
    runStarted = true;
    setUpCard();
    render();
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

    const choiceButton = target.closest("[data-picture-word-index]");
    if (choiceButton && !answered) {
      const choiceIndex = Number(choiceButton.dataset.pictureWordIndex);
      if (!Number.isInteger(choiceIndex) || !choices[choiceIndex]) return;
      selectedChoiceIndex = choiceIndex;
      if (choices[choiceIndex] === cardDeck[cardIndex].word) {
        answered = true;
        feedbackType = "success";
        feedbackMessage = "آفرین! واژه‌ی درست را پیدا کردی.";
        playFeedback("correct");
      } else {
        feedbackType = "error";
        feedbackMessage = "این واژه با تصویر جور نیست؛ دوباره تلاش کن.";
        playFeedback("incorrect");
      }
      render();
      return;
    }

    const actionButton = target.closest("[data-picture-action]");
    if (!actionButton || actionButton.disabled) return;
    const action = actionButton.dataset.pictureAction;

    if (action === "close") {
      closeGame();
      return;
    }
    if (action === "restart") {
      startNewRun();
      return;
    }
    if (action === "next" && answered) {
      cardIndex += 1;
      if (cardIndex >= cardDeck.length) {
        playFeedback("celebration");
        render();
      } else {
        setUpCard();
        render();
      }
    }
  });
}

function bootLessonPictureWordGame() {
  if (typeof document === "undefined" || document.body?.dataset?.page !== "lesson") return;
  if (typeof LESSONS === "undefined" || !Array.isArray(LESSONS)) return;
  const query = typeof window !== "undefined" ? window.location?.search || "" : "";
  const parameters = new URLSearchParams(query);
  const lessonNumber = Number(parameters.get("n") || 1);
  const lesson = LESSONS.find((item) => item.n === lessonNumber) || LESSONS[0];
  if (!lesson) return;
  if (typeof isLockedLessonNumber === "function" && isLockedLessonNumber(lesson.n)) return;
  initLessonPictureWordGame(lesson);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootLessonPictureWordGame, { once: true });
  } else {
    bootLessonPictureWordGame();
  }
}
