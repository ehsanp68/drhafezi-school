/* =========================================================
   کد مشترک صفحه‌ها  |  assets/js/app.js
   ---------------------------------------------------------
   ساختار:
   ۱) ابزارهای کوچک (اعداد فارسی، ذخیره‌سازی، پیام)
   ۲) خواندن صوتی (Text to Speech)
   ۳) هدر و ناوبری
   ۴) منطق هر صفحه (letters / words / sentences / passages / progress)
   ========================================================= */

/* ---------- ۱) ابزارهای کوچک ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

/** اعداد انگلیسی را به فارسی تبدیل می‌کند */
function faNum(value) {
  return String(value).replace(/\d/g, (d) => FA_DIGITS[+d]);
}

/** زمان به شکل ۰۱:۲۳ */
function faClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return `${faNum(String(m).padStart(2, "0"))}:${faNum(String(rest).padStart(2, "0"))}`;
}

/** تاریخ شمسی کوتاه */
function faDate(iso) {
  const d = new Date(iso);
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      year: "numeric",
      month: "long",
      day: "numeric"
    }).format(d);
  } catch (e) {
    return d.toLocaleDateString();
  }
}

/** تعداد کلمه‌های یک متن */
function wordCount(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

/* ذخیره‌سازی محلی — همه‌ی پیشرفت روی خود دستگاه کودک می‌ماند */
const STORE_KEY = "drhafezi.class1.v1";

function defaultState() {
  return {
    records: [],          // نتیجه‌ی تمرین متن‌ها
    sentencesDone: {},    // جمله‌های خوانده‌شده
    lessonsDone: {},      // درس‌های خوانده‌شده‌ی کتاب
    lessonSentences: {},  // جمله‌های خوانده‌شده در صفحه‌ی هر درس
    wordSet: "easy",
    fontScale: "md"
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? { ...defaultState(), ...JSON.parse(raw) } : defaultState();
  } catch (e) {
    return defaultState();
  }
}

function saveState(state) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch (e) {
    /* اگر حافظه‌ی مرورگر پر بود، بی‌صدا رد می‌شویم */
  }
}

let appState = loadState();

function updateState(patch) {
  appState = { ...appState, ...patch };
  saveState(appState);
}

/* پیام کوتاه پایین صفحه */
let toastTimer = null;
function toast(message) {
  let el = $("#toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "toast";
    el.className = "toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

/* تأییدهای مهم هم در پنجره‌ی خود سایت نمایش داده می‌شوند تا فونت و دسترس‌پذیری هماهنگ بماند. */
function showClass1Confirm(message) {
  return new Promise((resolve) => {
    const previousFocus = document.activeElement;
    const overlay = document.createElement("div");
    overlay.className = "app-confirm-overlay";
    overlay.innerHTML = `
      <section class="app-confirm-card" role="alertdialog" aria-modal="true" aria-labelledby="appConfirmTitle" aria-describedby="appConfirmMessage" tabindex="-1">
        <span class="app-confirm-card__icon" aria-hidden="true">⚠️</span>
        <h2 id="appConfirmTitle">تأیید پاک‌کردن کارنامه</h2>
        <p id="appConfirmMessage"></p>
        <div class="app-confirm-card__actions">
          <button class="app-confirm-card__cancel" type="button" data-app-confirm-cancel>نه، انصراف</button>
          <button class="app-confirm-card__accept" type="button" data-app-confirm-accept>بله، پاک شود</button>
        </div>
      </section>`;
    overlay.querySelector("#appConfirmMessage").textContent = message;

    const cancelButton = overlay.querySelector("[data-app-confirm-cancel]");
    const acceptButton = overlay.querySelector("[data-app-confirm-accept]");
    let settled = false;
    const finish = (confirmed) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", handleKeydown);
      overlay.remove();
      document.body.classList.remove("has-app-confirm");
      if (previousFocus && typeof previousFocus.focus === "function") previousFocus.focus();
      resolve(confirmed);
    };
    const handleKeydown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finish(false);
      } else if (event.key === "Tab") {
        if (event.shiftKey && document.activeElement === cancelButton) {
          event.preventDefault();
          acceptButton.focus();
        } else if (!event.shiftKey && document.activeElement === acceptButton) {
          event.preventDefault();
          cancelButton.focus();
        }
      }
    };

    cancelButton.addEventListener("click", () => finish(false));
    acceptButton.addEventListener("click", () => finish(true));
    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) finish(false);
    });
    document.addEventListener("keydown", handleKeydown);
    document.body.classList.add("has-app-confirm");
    document.body.appendChild(overlay);
    cancelButton.focus();
  });
}

/* گزینه‌های جمله‌ها، روان‌خوانی و آموزش اعداد موقتاً قفل می‌مانند. */
const LOCKED_PRACTICE_MESSAGE = "هنوز درسمون به اینجا نرسیده وقتی درسمون به اینجا رسید،قفل این گزینه هم باز میشه";
const LOCKED_NUMBER_LEARNING_MESSAGE = "عزیزم، هنوز این قسمت کامل نشده";
let lockedPracticeNotice = null;
let lockedPracticeReturnFocus = null;

function lockedPracticeFromHref(href) {
  if (!href) return "";
  try {
    const target = new URL(href, window.location.href);
    if (target.origin !== window.location.origin) return "";
    const page = target.pathname.replace(/\/+$/, "").split("/").pop().toLowerCase();
    if (page === "sentences" || page === "sentences.html") return "sentences";
    if (page === "passages" || page === "passages.html") return "passages";
    if (page === "numbers" || page === "numbers.html" || page === "number-lesson" || page === "number-lesson.html") return "numbers";
  } catch (error) {
    return "";
  }
  return "";
}

function markLockedPracticeLink(link, page) {
  if (!link || !page) return;
  link.dataset.lockedPractice = page;
  link.setAttribute("aria-disabled", "true");
  link.setAttribute("aria-haspopup", "dialog");
  link.classList.add("is-locked-practice-link");
  if (lockedPracticeFromHref(link.getAttribute("href"))) {
    link.setAttribute("href", `#locked-${page}`);
  }
  link.removeAttribute("target");
}

function hideLockedPracticeNotice() {
  if (!lockedPracticeNotice || lockedPracticeNotice.dataset.lockedPage === "true") return;
  lockedPracticeNotice.hidden = true;
  lockedPracticeNotice.classList.remove("is-visible");
  document.body.classList.remove("has-locked-practice-dialog");
  if (lockedPracticeReturnFocus?.isConnected) lockedPracticeReturnFocus.focus();
  lockedPracticeReturnFocus = null;
}

function showLockedPracticeNotice(lockedPage = false, options = {}) {
  if (typeof lockedPage === "object" && lockedPage !== null) {
    options = lockedPage;
    lockedPage = Boolean(options.lockedPage);
  }
  const message = options.message || LOCKED_PRACTICE_MESSAGE;
  const title = options.title || "این گزینه فعلاً قفل است";
  const returnUrl = options.returnUrl || "index.html";
  const buttonText = options.buttonText || (lockedPage ? "بازگشت به صفحه‌ی اصلی" : "متوجه شدم");

  if (!lockedPracticeNotice) {
    lockedPracticeNotice = document.createElement("div");
    lockedPracticeNotice.id = "lockedPracticeNotice";
    lockedPracticeNotice.className = "locked-practice-overlay";
    lockedPracticeNotice.hidden = true;
    lockedPracticeNotice.innerHTML = `
      <section class="locked-practice-card" role="alertdialog" aria-modal="true" aria-labelledby="lockedPracticeTitle" aria-describedby="lockedPracticeMessage" tabindex="-1">
        <span class="locked-practice-card__spark locked-practice-card__spark--one" aria-hidden="true">✦</span>
        <span class="locked-practice-card__spark locked-practice-card__spark--two" aria-hidden="true">✧</span>
        <div class="locked-practice-card__badge" aria-hidden="true">
          <svg viewBox="0 0 96 96" focusable="false">
            <path class="locked-practice-card__book" d="M16 27c13-5 24-3 32 5 8-8 19-10 32-5v42c-13-5-24-3-32 5-8-8-19-10-32-5Z"/>
            <path class="locked-practice-card__book-fold" d="M48 32v42M23 37c8-2 15-1 20 3M73 37c-8-2-15-1-20 3"/>
            <path class="locked-practice-card__lock" d="M34 32v-6a14 14 0 0 1 28 0v6"/>
            <rect class="locked-practice-card__lock-body" x="29" y="31" width="38" height="30" rx="9"/>
            <circle class="locked-practice-card__keyhole" cx="48" cy="43" r="3.2"/>
            <path class="locked-practice-card__keyhole" d="M48 46v6"/>
          </svg>
        </div>
        <h2 class="locked-practice-card__title" id="lockedPracticeTitle"></h2>
        <p class="locked-practice-card__message" id="lockedPracticeMessage"></p>
        <button class="locked-practice-card__button" type="button" data-locked-practice-dismiss></button>
      </section>`;
    document.body.appendChild(lockedPracticeNotice);

    lockedPracticeNotice.querySelector("[data-locked-practice-dismiss]").addEventListener("click", () => {
      if (lockedPracticeNotice.dataset.lockedPage === "true") {
        window.location.replace(lockedPracticeNotice.dataset.returnUrl || "index.html");
        return;
      }
      hideLockedPracticeNotice();
    });
    lockedPracticeNotice.addEventListener("click", (event) => {
      if (event.target === lockedPracticeNotice && lockedPracticeNotice.dataset.lockedPage !== "true") {
        hideLockedPracticeNotice();
      }
    });
    document.addEventListener("keydown", (event) => {
      if (lockedPracticeNotice.hidden) return;
      if (event.key === "Escape" && lockedPracticeNotice.dataset.lockedPage !== "true") {
        hideLockedPracticeNotice();
      } else if (event.key === "Tab") {
        event.preventDefault();
        lockedPracticeNotice.querySelector("[data-locked-practice-dismiss]").focus();
      }
    });
  }

  lockedPracticeNotice.dataset.lockedPage = String(lockedPage);
  lockedPracticeNotice.dataset.returnUrl = returnUrl;
  lockedPracticeNotice.querySelector(".locked-practice-card__title").textContent = title;
  lockedPracticeNotice.querySelector(".locked-practice-card__message").textContent = message;
  const button = lockedPracticeNotice.querySelector("[data-locked-practice-dismiss]");
  button.textContent = buttonText;
  lockedPracticeReturnFocus = lockedPage ? null : document.activeElement;
  lockedPracticeNotice.hidden = false;
  lockedPracticeNotice.classList.add("is-visible");
  document.body.classList.add("has-locked-practice-dialog");
  button.focus();
}

function initLockedPracticeNavigation() {
  document.querySelectorAll("a[href]").forEach((link) => {
    const page = link.dataset.lockedPractice || lockedPracticeFromHref(link.getAttribute("href"));
    if (page) markLockedPracticeLink(link, page);
  });

  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]");
    if (!link) return;
    const page = link.dataset.lockedPractice || lockedPracticeFromHref(link.getAttribute("href"));
    if (!page) return;
    event.preventDefault();
    markLockedPracticeLink(link, page);
    if (page === "numbers") {
      showLockedPracticeNotice(false, {
        message: LOCKED_NUMBER_LEARNING_MESSAGE,
        title: "آموزش اعداد فعلاً قفل است"
      });
      return;
    }
    showLockedPracticeNotice();
  });
}

/* ---------- ۲) خواندن صوتی ---------- */
let ttsVoices = [];
let ttsWarned = false;

function refreshVoices() {
  if (!("speechSynthesis" in window)) return;
  ttsVoices = window.speechSynthesis.getVoices() || [];
}
if ("speechSynthesis" in window) {
  refreshVoices();
  window.speechSynthesis.onvoiceschanged = refreshVoices;
}

function speak(text, rate = 0.85) {
  if (typeof stopLessonWordAudio === "function") stopLessonWordAudio();
  if (!("speechSynthesis" in window)) {
    toast("مرورگر شما از خواندن صوتی پشتیبانی نمی‌کند.");
    return false;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "fa-IR";
  utter.rate = rate;
  utter.pitch = 1;
  const faVoice = ttsVoices.find((v) => /^fa/i.test(v.lang));
  if (faVoice) {
    utter.voice = faVoice;
  } else if (!ttsWarned) {
    ttsWarned = true;
    toast("صدای فارسی روی این دستگاه نصب نیست؛ متن‌ها را می‌توانید با صدای خودتان بخوانید.");
  }
  window.speechSynthesis.speak(utter);
  return true;
}

/* ---------- ۳) هدر و ناوبری ---------- */
function initHeader() {
  const toggle = $("#navToggle");
  const nav = $("#siteNav");
  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", String(open));
    });
    nav.addEventListener("click", (e) => {
      if (e.target.closest("a")) {
        nav.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  /* مشخص کردن گزینه‌ی فعال بر اساس صفحه، نه مسیر URL */
  const currentLinkByPage = {
    home: "index.html",
    lessons: "lessons.html",
    lesson: "lessons.html",
    section: "lessons.html",
    words: "words.html",
    sentences: "#locked-sentences",
    passages: "#locked-passages"
  };
  const currentLink = currentLinkByPage[document.body.dataset.page];
  $$("#siteNav a").forEach((a) => {
    if (a.getAttribute("href") === currentLink) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

/* ---------- ۴) صفحه‌ی نشانه‌ها ---------- */
function initLetters() {
  const grid = $("#lettersGrid");
  const panel = $("#letterPanel");
  if (!grid || !panel || typeof LETTERS === "undefined") return;

  grid.innerHTML = LETTERS.map(
    (l) => `<button class="letter-btn" type="button" data-id="${l.id}" aria-pressed="false" title="نشانه ${l.name}">${l.letter}</button>`
  ).join("");

  function show(letter, btn, shouldScroll = true) {
    $$(".letter-btn", grid).forEach((b) => b.setAttribute("aria-pressed", "false"));
    if (btn) btn.setAttribute("aria-pressed", "true");

    panel.hidden = false;
    panel.innerHTML = `
      <div class="letter-panel-head">
        <div class="letter-big" aria-hidden="true">${letter.letter}</div>
        <div>
          <h2 style="margin:0">نشانه‌ی «${letter.letter}»</h2>
          <p style="margin:0;color:var(--muted)">کلمه‌های نمونه را با هم بخوانید.</p>
        </div>
        <button class="btn btn--primary btn--sm" type="button" id="speakExampleWords">🔊 خواندن کلمه‌ها</button>
      </div>
      <div class="word-cards">
        ${letter.words.map((w) => `<button class="word-card" type="button" data-word="${escapeHtml(w.w)}"><span>${w.e}</span>${w.w}</button>`).join("")}
      </div>
    `;

    $("#speakExampleWords").addEventListener("click", () => {
      speak(letter.words.map((w) => w.w).join("، "));
    });
    $$(".word-card", panel).forEach((card) => {
      card.addEventListener("click", () => {
        speak(card.dataset.word, 0.75);
        card.animate(
          [{ transform: "scale(1)" }, { transform: "scale(1.06)" }, { transform: "scale(1)" }],
          { duration: 320, easing: "ease-out" }
        );
      });
    });

    if (shouldScroll && panel.scrollIntoView) {
      panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }

  grid.addEventListener("click", (e) => {
    const btn = e.target.closest(".letter-btn");
    if (!btn) return;
    const letter = LETTERS.find((l) => l.id === btn.dataset.id);
    if (letter) show(letter, btn);
  });

  /* نمایش اولین نشانه به‌صورت پیش‌فرض */
  const first = $(".letter-btn", grid);
  if (first) show(LETTERS[0], first, false);
}

/* ---------- ۵) صفحه‌ی کلمه‌ها ---------- */
function initWords() {
  showLockedPracticeNotice(false, {
    title: "یادآوری",
    message: "عزیزم ممکنه همه کلمه هایی که توی این صفحه میبینی رو هنوز نتونی بخونی ، اشکالی نداره، چون هنوز به درس اون کلمه نرسیدی",
    buttonText: "متوجه ام"
  });

  const chipsWrap = $("#setChips");
  const wordEl = $("#flashWord");
  if (!chipsWrap || !wordEl || typeof WORD_SETS === "undefined") return;

  let setIndex = Math.max(0, WORD_SETS.findIndex((s) => s.id === appState.wordSet));
  let index = 0;
  let order = [];

  const counter = $("#wordCounter");
  const bar = $("#wordProgress");
  const hint = $("#toneHint");

  function buildOrder() {
    order = WORD_SETS[setIndex].words.map((_, i) => i);
  }

  function renderChips() {
    chipsWrap.innerHTML = WORD_SETS.map(
      (s, i) => `<button class="chip" type="button" data-index="${i}" aria-pressed="${i === setIndex}">${s.title}</button>`
    ).join("");
    chipsWrap.setAttribute("role", "group");
    chipsWrap.setAttribute("aria-label", "انتخاب سطح کلمه‌ها");
  }

  function render() {
    const set = WORD_SETS[setIndex];
    const word = set.words[order[index]];
    wordEl.textContent = word;
    wordEl.style.animation = "none";
    void wordEl.offsetWidth; /* ری‌استارت انیمیشن */
    wordEl.style.animation = "";

    counter.textContent = `${faNum(index + 1)} از ${faNum(set.words.length)}`;
    hint.textContent = set.hint;
    bar.style.width = `${((index + 1) / set.words.length) * 100}%`;
  }

  function step(delta) {
    index = (index + delta + order.length) % order.length;
    render();
  }

  chipsWrap.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    setIndex = Number(chip.dataset.index);
    index = 0;
    buildOrder();
    updateState({ wordSet: WORD_SETS[setIndex].id });
    renderChips();
    render();
  });

  $("#prevWord").addEventListener("click", () => step(-1));
  $("#nextWord").addEventListener("click", () => step(1));
  $("#speakWord").addEventListener("click", () => {
    const set = WORD_SETS[setIndex];
    speak(set.words[order[index]], 0.75);
  });
  $("#shuffleWords").addEventListener("click", () => {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    index = 0;
    render();
    toast("کلمه‌ها به‌هم ریخته شد 🎲");
  });

  document.addEventListener("keydown", (e) => {
    if (["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
    if (e.key === "ArrowLeft") step(1);
    if (e.key === "ArrowRight") step(-1);
    if (e.code === "Space") {
      e.preventDefault();
      speak(WORD_SETS[setIndex].words[order[index]], 0.75);
    }
  });

  buildOrder();
  renderChips();
  render();
}

/* ---------- ۶) صفحه‌ی جمله‌ها ---------- */
function initSentences() {
  const list = $("#sentenceList");
  if (!list || typeof SENTENCE_SETS === "undefined") return;

  let active = "all";
  const filterWrap = $("#sentenceFilters");

  if (filterWrap) {
    filterWrap.innerHTML = [`<button class="chip" type="button" data-filter="all" aria-pressed="true">همه</button>`]
      .concat(SENTENCE_SETS.map((s) => `<button class="chip" type="button" data-filter="${s.id}" aria-pressed="false">${s.title}</button>`))
      .join("");
  }

  function isDone(setId, i) {
    return !!appState.sentencesDone[`${setId}:${i}`];
  }

  function render() {
    const sets = active === "all" ? SENTENCE_SETS : SENTENCE_SETS.filter((s) => s.id === active);
    list.innerHTML = sets.map((set) => `
      <div class="card" style="padding:20px">
        <div class="section-head" style="margin-bottom:12px">
          <div>
            <h2 style="margin:0;font-size:1.15rem">${set.title}</h2>
            <p style="font-size:.88rem">${set.hint}</p>
          </div>
          <span class="badge" data-set-count="${set.id}"></span>
        </div>
        <div class="sentence-list">
          ${set.items.map((text, i) => `
            <div class="sentence-item ${isDone(set.id, i) ? "is-done" : ""}" data-set="${set.id}" data-i="${i}">
              <button class="icon-btn" type="button" data-act="speak" aria-label="بلند بخوان">🔊</button>
              <div class="sentence-text">${escapeHtml(text)}</div>
              <button class="icon-btn ${isDone(set.id, i) ? "is-on" : ""}" type="button" data-act="done" aria-label="خواندم" aria-pressed="${isDone(set.id, i)}">✓</button>
            </div>`).join("")}
        </div>
      </div>
    `).join("");

    sets.forEach((set) => {
      const done = set.items.filter((_, i) => isDone(set.id, i)).length;
      const badge = list.querySelector(`[data-set-count="${set.id}"]`);
      if (badge) badge.textContent = `${faNum(done)} از ${faNum(set.items.length)} خوانده شد`;
    });
  }

  list.addEventListener("click", (e) => {
    const item = e.target.closest(".sentence-item");
    if (!item) return;
    const setId = item.dataset.set;
    const i = Number(item.dataset.i);
    const set = SENTENCE_SETS.find((s) => s.id === setId);
    if (!set) return;
    const act = e.target.closest("[data-act]")?.dataset.act;

    if (act === "speak") {
      speak(set.items[i], 0.8);
      return;
    }
    if (act === "done") {
      const key = `${setId}:${i}`;
      const next = { ...appState.sentencesDone };
      if (next[key]) delete next[key];
      else next[key] = true;
      updateState({ sentencesDone: next });
      render();
      if (next[key]) toast("آفرین! یک جمله‌ی دیگر خواندی 🌟");
    }
  });

  if (filterWrap) {
    filterWrap.addEventListener("click", (e) => {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      active = chip.dataset.filter;
      $$(".chip", filterWrap).forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
      render();
    });
  }

  render();
}

/* ---------- ۷) صفحه‌ی متن‌ها (روان‌خوانی با تایمر) ---------- */
function initPassages() {
  const picker = $("#passagePicker");
  const box = $("#passageBox");
  if (!picker || !box || typeof PASSAGES === "undefined") return;

  let current = PASSAGES[0].id;
  let seconds = 0;
  let timerId = null;
  let errors = 0;
  let saved = false;

  const els = {
    title: $("#passageTitle"),
    level: $("#passageLevel"),
    text: $("#passageText"),
    words: $("#passageWords"),
    clock: $("#timerDisplay"),
    start: $("#startStop"),
    errors: $("#errorCount"),
    plus: $("#errorPlus"),
    minus: $("#errorMinus"),
    speed: $("#statSpeed"),
    accuracy: $("#statAccuracy"),
    readTime: $("#statTime"),
    last: $("#lastResult")
  };

  function wordsOf(id) {
    return wordCount(PASSAGES.find((p) => p.id === id).text);
  }

  function renderPicker() {
    picker.innerHTML = PASSAGES.map((p) => `
      <button class="picker-item" type="button" data-id="${p.id}" aria-pressed="${p.id === current}">
        <b>${p.emoji} ${p.title}</b>
        <small>${p.level} • ${faNum(wordCount(p.text))} کلمه</small>
      </button>`).join("");
  }

  function paintStats() {
    const wc = wordsOf(current);
    els.readTime.textContent = faClock(seconds);
    els.errors.textContent = faNum(errors);
    if (seconds > 0) {
      const wpm = Math.round(wc / (seconds / 60));
      els.speed.innerHTML = `${faNum(wpm)} <small>کلمه در دقیقه</small>`;
      const acc = Math.max(0, Math.round(((wc - errors) / wc) * 100));
      els.accuracy.innerHTML = `${faNum(acc)}٪`;
    } else {
      els.speed.innerHTML = `—`;
      els.accuracy.innerHTML = `—`;
    }
  }

  function select(id) {
    stopTimer(true);
    current = id;
    errors = 0;
    seconds = 0;
    saved = false;
    const p = PASSAGES.find((x) => x.id === id);
    els.title.textContent = `${p.emoji} ${p.title}`;
    els.level.textContent = p.level;
    els.text.textContent = p.text;
    els.words.textContent = `${faNum(wordCount(p.text))} کلمه`;
    els.clock.textContent = faClock(0);
    els.start.textContent = "▶ شروع خواندن";
    renderPicker();
    paintStats();
  }

  function tick() {
    seconds += 1;
    els.clock.textContent = faClock(seconds);
    paintStats();
  }

  function startTimer() {
    seconds = 0;
    errors = 0;
    saved = false;
    els.clock.classList.add("running");
    els.start.textContent = "■ پایان خواندن";
    els.start.classList.remove("btn--primary");
    els.start.classList.add("btn--sun");
    timerId = setInterval(tick, 1000);
    paintStats();
  }

  function stopTimer(silent = false) {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    els.clock.classList.remove("running");
    els.start.textContent = "▶ شروع خواندن";
    els.start.classList.add("btn--primary");
    els.start.classList.remove("btn--sun");

    if (silent) return;

    if (seconds < 3) {
      toast("کمی بیشتر بخوانید تا نتیجه ثبت شود ⏱️");
      return;
    }

    const p = PASSAGES.find((x) => x.id === current);
    const wc = wordCount(p.text);
    const wpm = Math.round(wc / (seconds / 60));
    const accuracy = Math.max(0, Math.round(((wc - errors) / wc) * 100));
    const record = {
      id: `${p.id}-${Date.now()}`,
      passageId: p.id,
      title: p.title,
      emoji: p.emoji,
      date: new Date().toISOString(),
      seconds,
      words: wc,
      errors,
      wpm,
      accuracy
    };
    updateState({ records: [record, ...appState.records].slice(0, 100) });
    saved = true;

    if (els.last) {
      els.last.hidden = false;
      els.last.innerHTML = `آخرین نتیجه: <b>${faNum(wpm)}</b> کلمه در دقیقه با دقت <b>${faNum(accuracy)}٪</b> — <a href="progress.html">دیدن کارنامه</a>`;
    }
    toast(accuracy >= 95 ? "عالی خواندي! ستاره گرفتي ⭐" : "خوب بود! یک بار دیگر تمرین کن 💪");
  }

  els.start.addEventListener("click", () => {
    if (timerId) stopTimer();
    else startTimer();
  });

  const speakPassageBtn = $("#speakPassage");
  if (speakPassageBtn) {
    speakPassageBtn.addEventListener("click", () => {
      /* خواندن صوتی متن جاری — نه متن ذخیره‌شده در صفحه */
      speak(els.text.textContent, 0.8);
    });
  }

  els.plus.addEventListener("click", () => {
    errors += 1;
    paintStats();
  });
  els.minus.addEventListener("click", () => {
    errors = Math.max(0, errors - 1);
    paintStats();
  });

  picker.addEventListener("click", (e) => {
    const btn = e.target.closest(".picker-item");
    if (!btn) return;
    select(btn.dataset.id);
  });

  /* بزرگ و کوچک کردن متن */
  $$("[data-font]").forEach((btn) => {
    btn.addEventListener("click", () => {
      els.text.classList.remove("sm", "lg");
      if (btn.dataset.font === "lg") els.text.classList.add("lg");
      if (btn.dataset.font === "sm") els.text.classList.add("sm");
      $$("[data-font]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    });
  });

  renderPicker();
  select(current);
}

/* ---------- ۸) صفحه‌ی کارنامه ---------- */
function initProgress() {
  const wrap = $("#recordsWrap");
  if (!wrap) return;

  const kpiCount = $("#kpiCount");
  const kpiBest = $("#kpiBest");
  const kpiAcc = $("#kpiAcc");
  const kpiTime = $("#kpiTime");
  const kpiLessons = $("#kpiLessons");
  const reset = $("#resetProgress");
  const better = $("#progressMessage");

  function render() {
    const records = appState.records || [];
    kpiCount.textContent = faNum(records.length);
    if (kpiLessons) {
      const doneLessons = Object.keys(appState.lessonsDone || {}).length;
      kpiLessons.innerHTML = `${faNum(doneLessons)} <small style="font-size:.7rem;color:var(--muted)">از ۲۲ درس</small>`;
    }

    if (records.length) {
      const best = Math.max(...records.map((r) => r.wpm));
      const avgAcc = Math.round(records.reduce((s, r) => s + r.accuracy, 0) / records.length);
      const totalMin = Math.round(records.reduce((s, r) => s + r.seconds, 0) / 60);
      kpiBest.innerHTML = `${faNum(best)} <small style="font-size:.7rem;color:var(--muted)">کلمه/دقیقه</small>`;
      kpiAcc.textContent = `${faNum(avgAcc)}٪`;
      kpiTime.textContent = `${faNum(totalMin)} دقیقه`;
      better.textContent = best >= 60
        ? "روان‌خوانی شما در سطح خوبی است؛ حالا روی دقت تمرکز کنید ✨"
        : best >= 30
          ? "در حال پیشرفت هستید؛ هر روز یک متن کوتاه بخوانید تا سریع‌تر شوید 🚀"
          : "شروع خوبی بود! هدف بعدی: خواندن یک متن با آرامش و بدون اشتباه 🌱";
    } else {
      kpiBest.textContent = "—";
      kpiAcc.textContent = "—";
      kpiTime.textContent = "—";
      better.textContent = "هنوز نتیجه‌ای ثبت نشده است. یک متن کوتاه بخوان و بازگرد.";
    }

    if (!records.length) {
      wrap.innerHTML = `
        <div class="empty-state">
          <span class="emoji">📒</span>
          <p>کارنامه‌ی شما هنوز خالی است.</p>
          <a class="btn btn--primary is-locked-practice-link" href="#locked-passages" data-locked-practice="passages" aria-haspopup="dialog" aria-disabled="true">شروع اولین تمرین</a>
        </div>`;
      return;
    }

    wrap.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>متن</th>
              <th>تاریخ</th>
              <th>زمان</th>
              <th>سرعت</th>
              <th>دقت</th>
            </tr>
          </thead>
          <tbody>
            ${records.map((r) => `
              <tr>
                <td>${r.emoji || "📖"} ${escapeHtml(r.title)}</td>
                <td>${faDate(r.date)}</td>
                <td>${faClock(r.seconds)}</td>
                <td><b>${faNum(r.wpm)}</b> کلمه/دقیقه</td>
                <td>${faNum(r.accuracy)}٪</td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>`;
  }

  if (reset) {
    reset.addEventListener("click", async () => {
      if (!appState.records.length) {
        toast("کارنامه از قبل خالی است.");
        return;
      }
      if (await showClass1Confirm("همه‌ی نتیجه‌های کارنامه پاک شود؟ این کار برگشت‌پذیر نیست.")) {
        updateState({ records: [] });
        render();
        toast("کارنامه پاک شد.");
      }
    });
  }

  render();
}

/* ---------- ۹) راه‌اندازی ---------- */
function boot() {
  initLockedPracticeNavigation();
  initHeader();

  const page = document.body.dataset.page;
  const numberLearningLocked = page === "numbers" || page === "number-lesson";
  if (page === "sentences" || page === "passages" || numberLearningLocked) {
    const main = $("main");
    if (main) {
      main.hidden = true;
      main.setAttribute("aria-hidden", "true");
    }
    if (numberLearningLocked) {
      showLockedPracticeNotice(true, {
        message: LOCKED_NUMBER_LEARNING_MESSAGE,
        title: "آموزش اعداد فعلاً قفل است",
        returnUrl: "index.html",
        buttonText: "بازگشت به صفحه‌ی اصلی"
      });
    } else {
      showLockedPracticeNotice(true);
    }
    return;
  }

  if (page === "letters") initLetters();
  if (page === "words") initWords();
  if (page === "sentences") initSentences();
  if (page === "passages") initPassages();
  if (page === "progress") initProgress();

  /* پر کردن عددهای صفحه‌ی اصلی (اگر وجود داشته باشند) */
  const cntLetters = $("#countLetters");
  const cntWords = $("#countWords");
  const cntPassages = $("#countPassages");
  if (cntLetters && typeof LETTERS !== "undefined") cntLetters.textContent = faNum(LETTERS.length);
  if (cntWords && typeof LESSONS !== "undefined") {
    cntWords.textContent = faNum(LESSONS.reduce((s, x) => s + x.words.length, 0));
  }
  if (cntPassages && typeof PASSAGES !== "undefined") cntPassages.textContent = faNum(PASSAGES.length);

  const cntLessons = $("#countLessons");
  const cntNegareh = $("#countNegareh");
  if (cntLessons && typeof LESSONS !== "undefined") cntLessons.textContent = faNum(LESSONS.length);
  if (cntNegareh && typeof NEGAREH !== "undefined") cntNegareh.textContent = faNum(NEGAREH.length);

  /* نکته‌های صفحه‌ی اصلی */
  const tipsGrid = $("#tipsGrid");
  if (tipsGrid && typeof TIPS !== "undefined") {
    tipsGrid.innerHTML = TIPS.map((t) => `
      <article class="tile" style="cursor:default">
        <span class="tile-icon" aria-hidden="true">${t.icon}</span>
        <h3>${t.title}</h3>
        <p>${t.text}</p>
      </article>`).join("");
  }

  /* آخرین تمرین در صفحه‌ی اصلی */
  const homeLast = $("#homeLast");
  if (homeLast && appState.records.length) {
    const r = appState.records[0];
    homeLast.hidden = false;
    homeLast.className = "placeholder-note";
    homeLast.innerHTML = `
      آخرین تمرین شما: <b>${r.emoji || "📖"} ${escapeHtml(r.title)}</b> با سرعت
      <b>${faNum(r.wpm)}</b> کلمه در دقیقه و دقت <b>${faNum(r.accuracy)}٪</b>
      — <a href="progress.html">دیدن کارنامه</a>`;
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
