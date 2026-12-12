(() => {
  "use strict";

  const CHOICE_KEY = "drhafezi.class1.installPromptChoice.v1";
  const DECLINE_COUNT_KEY = "drhafezi.class1.installPromptDeclines.v1";
  const SESSION_KEY = "drhafezi.class1.installPromptShown.v2";
  const MAX_AUTOMATIC_PROMPTS = 2;
  const INITIAL_INSTALL_LABEL = "اکنون روی گوشی من نصب شود";
  const DISMISS_LABEL = "نمی‌خواهم برنامه نصب شود و اینجا سایت را می‌بینم";
  const ua = navigator.userAgent || "";
  const isAppleMobile = /iPad|iPhone|iPod/i.test(ua)
    || (/Macintosh/i.test(ua) && Number(navigator.maxTouchPoints) > 1);
  const isAndroid = /Android/i.test(ua);
  const isSmallTouchDevice = typeof window.matchMedia === "function"
    && window.matchMedia("(max-width: 900px) and (pointer: coarse)").matches;
  const isMobile = /Android|iPhone|iPod|iPad|Mobile|IEMobile|Opera Mini/i.test(ua) || isSmallTouchDevice;
  const isInstalled = (typeof window.matchMedia === "function"
      && window.matchMedia("(display-mode: standalone)").matches)
    || navigator.standalone === true;

  if (!isMobile || isInstalled) return;

  let deferredInstallPrompt = null;
  let dialog = null;
  let installButton = null;
  let dismissButton = null;
  let helpText = null;
  let homeInstallButton = null;

  function readStorage(storage, key) {
    try {
      return storage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function writeStorage(storage, key, value) {
    try {
      storage.setItem(key, value);
    } catch (error) {
      // Private browsing modes may disable storage; the prompt still works for this visit.
    }
  }

  function countFromStorage(storage, key) {
    const stored = readStorage(storage, key);
    const count = stored === null ? 0 : Number.parseInt(stored, 10);
    return Number.isFinite(count) ? Math.max(0, count) : 0;
  }

  function getDeclineCount() {
    const storedCount = readStorage(window.localStorage, DECLINE_COUNT_KEY);
    if (storedCount !== null) return Math.min(MAX_AUTOMATIC_PROMPTS, countFromStorage(window.localStorage, DECLINE_COUNT_KEY));

    // Give users who declined before this update one more automatic chance.
    const previousChoice = readStorage(window.localStorage, CHOICE_KEY);
    if (previousChoice === "declined-twice") return MAX_AUTOMATIC_PROMPTS;
    if (previousChoice === "declined" || previousChoice === "declined-once") return 1;
    return 0;
  }

  function saveChoice(value) {
    writeStorage(window.localStorage, CHOICE_KEY, value);
  }

  function recordDecline() {
    const nextCount = Math.min(MAX_AUTOMATIC_PROMPTS, getDeclineCount() + 1);
    writeStorage(window.localStorage, DECLINE_COUNT_KEY, String(nextCount));
    saveChoice(nextCount >= MAX_AUTOMATIC_PROMPTS ? "declined-twice" : "declined-once");
  }

  function getSessionPromptCount() {
    return Math.min(MAX_AUTOMATIC_PROMPTS, countFromStorage(window.sessionStorage, SESSION_KEY));
  }

  function canShowAutomaticPrompt() {
    return getDeclineCount() < MAX_AUTOMATIC_PROMPTS
      && getSessionPromptCount() < MAX_AUTOMATIC_PROMPTS;
  }

  function closeDialog() {
    if (!dialog) return;
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
  }

  function openDialog() {
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function ensureDialog() {
    if (!dialog) createDialog();
  }

  function dismissPrompt() {
    recordDecline();
    closeDialog();
  }

  function showInstallHelp(openIfClosed = false) {
    ensureDialog();
    helpText.hidden = false;
    if (isAppleMobile) {
      helpText.textContent = "در گوشی‌های iPhone، صفحه را در Safari باز کنید، دکمهٔ «اشتراک‌گذاری» را بزنید و «افزودن به صفحهٔ اصلی» را انتخاب کنید.";
    } else if (isAndroid) {
      helpText.textContent = "اگر پنجرهٔ نصب باز نشد، از منوی مرورگر گزینهٔ «نصب برنامه» یا «افزودن به صفحهٔ اصلی» را انتخاب کنید.";
    } else {
      helpText.textContent = "برای نصب، از منوی مرورگر گزینهٔ «نصب برنامه» یا «افزودن به صفحهٔ اصلی» را انتخاب کنید.";
    }
    installButton.dataset.helpShown = "true";
    installButton.textContent = "متوجه شدم";
    if (openIfClosed) openDialog();
    installButton.focus();
  }

  function createDialog() {
    dialog = document.createElement("dialog");
    dialog.id = "class1InstallDialog";
    dialog.className = "class1-install-dialog";
    dialog.setAttribute("aria-labelledby", "class1InstallTitle");
    dialog.setAttribute("aria-describedby", "class1InstallDescription");
    dialog.innerHTML = `
      <div class="class1-install-card" lang="fa" dir="rtl">
        <div class="class1-install-brand">
          <span class="class1-install-icon-frame"><img src="assets/media/class1-app-icon-192.png" width="62" height="62" alt="" decoding="async"></span>
          <span>برنامهٔ «کلاس اولی»</span>
        </div>
        <h2 class="class1-install-title" id="class1InstallTitle">دسترسی راحت‌تر، هر روز</h2>
        <p class="class1-install-description" id="class1InstallDescription">سلام دانش‌آموز و اولیای گرامی، اگر تمایل دارید با انتخاب گزینهٔ موردنظر، این سایت به شکل یک برنامه روی گوشی شما نصب شود تا راحت‌تر به آن دسترسی داشته باشید و آن را در فهرست برنامه‌های گوشی با نام «کلاس اولی» پیدا کنید.</p>
        <p class="class1-install-help" id="class1InstallHelp" role="status" aria-live="polite" hidden></p>
        <div class="class1-install-actions">
          <button class="class1-install-button class1-install-button--primary" id="class1InstallNow" type="button" autofocus>${INITIAL_INSTALL_LABEL}</button>
          <button class="class1-install-button class1-install-button--secondary" id="class1InstallDecline" type="button">${DISMISS_LABEL}</button>
        </div>
      </div>`;

    document.body.appendChild(dialog);
    installButton = dialog.querySelector("#class1InstallNow");
    dismissButton = dialog.querySelector("#class1InstallDecline");
    helpText = dialog.querySelector("#class1InstallHelp");

    installButton.addEventListener("click", handleInstallClick);
    dismissButton.addEventListener("click", dismissPrompt);
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      dismissPrompt();
    });
  }

  async function requestNativeInstall(showHelpIfUnavailable = false) {
    if (!deferredInstallPrompt) {
      if (showHelpIfUnavailable) showInstallHelp(true);
      return false;
    }

    const installEvent = deferredInstallPrompt;
    deferredInstallPrompt = null;
    if (installButton) {
      installButton.disabled = true;
      installButton.setAttribute("aria-busy", "true");
    }

    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice?.outcome === "accepted") {
        saveChoice("installed");
        if (homeInstallButton) homeInstallButton.hidden = true;
      } else if (choice?.outcome === "dismissed") {
        recordDecline();
      }
      closeDialog();
      return true;
    } catch (error) {
      if (showHelpIfUnavailable || dialog?.open) showInstallHelp(showHelpIfUnavailable);
      return false;
    } finally {
      if (installButton) {
        installButton.disabled = false;
        installButton.removeAttribute("aria-busy");
      }
    }
  }

  async function handleInstallClick() {
    if (installButton.dataset.helpShown === "true") {
      closeDialog();
      return;
    }
    if (!deferredInstallPrompt) {
      showInstallHelp();
      return;
    }
    await requestNativeInstall();
  }

  async function handleHomeInstallClick(event) {
    event?.preventDefault?.();
    if (deferredInstallPrompt) {
      closeDialog();
      await requestNativeInstall(true);
      return;
    }
    showInstallHelp(true);
  }

  function showDialog() {
    if (!dialog || dialog.open || document.visibilityState === "hidden") return;
    if (readStorage(window.localStorage, CHOICE_KEY) === "installed" || !canShowAutomaticPrompt()) return;
    const nextCount = Math.min(MAX_AUTOMATIC_PROMPTS, getSessionPromptCount() + 1);
    writeStorage(window.sessionStorage, SESSION_KEY, String(nextCount));
    openDialog();
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (installButton?.dataset.helpShown === "true") {
      helpText.hidden = true;
      installButton.dataset.helpShown = "false";
      installButton.textContent = INITIAL_INSTALL_LABEL;
    }
  });

  window.addEventListener("appinstalled", () => {
    saveChoice("installed");
    if (homeInstallButton) homeInstallButton.hidden = true;
    closeDialog();
  });

  function initInstallPrompt() {
    if (readStorage(window.localStorage, CHOICE_KEY) === "installed") return;

    homeInstallButton = document.querySelector("[data-install-app]");
    if (homeInstallButton) {
      homeInstallButton.hidden = false;
      homeInstallButton.addEventListener("click", handleHomeInstallClick);
    }

    if (!canShowAutomaticPrompt()) return;
    ensureDialog();
    window.setTimeout(showDialog, 850);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initInstallPrompt, { once: true });
  } else {
    initInstallPrompt();
  }
})();
