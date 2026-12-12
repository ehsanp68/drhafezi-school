(() => {
  "use strict";

  const CHOICE_KEY = "drhafezi.class1.installPromptChoice.v1";
  const SESSION_KEY = "drhafezi.class1.installPromptSeen.v1";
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

  function saveChoice(value) {
    writeStorage(window.localStorage, CHOICE_KEY, value);
  }

  function closeDialog() {
    if (!dialog) return;
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else dialog.removeAttribute("open");
  }

  function dismissPrompt() {
    saveChoice("declined");
    closeDialog();
  }

  function showInstallHelp() {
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

  async function handleInstallClick() {
    if (installButton.dataset.helpShown === "true") {
      closeDialog();
      return;
    }

    if (!deferredInstallPrompt) {
      showInstallHelp();
      return;
    }

    const installEvent = deferredInstallPrompt;
    deferredInstallPrompt = null;
    installButton.disabled = true;
    installButton.setAttribute("aria-busy", "true");

    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice?.outcome === "accepted") {
        saveChoice("installed");
      } else if (choice?.outcome === "dismissed") {
        saveChoice("declined");
      }
      closeDialog();
    } catch (error) {
      showInstallHelp();
    } finally {
      installButton.disabled = false;
      installButton.removeAttribute("aria-busy");
    }
  }

  function showDialog() {
    if (!dialog || dialog.open || document.visibilityState === "hidden") return;
    writeStorage(window.sessionStorage, SESSION_KEY, "1");
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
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
    closeDialog();
  });

  function initInstallPrompt() {
    if (readStorage(window.localStorage, CHOICE_KEY) || readStorage(window.sessionStorage, SESSION_KEY)) return;
    createDialog();
    window.setTimeout(showDialog, 850);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initInstallPrompt, { once: true });
  } else {
    initInstallPrompt();
  }
})();
