(() => {
  "use strict";

  const INSTALL_STATE_KEY = "drhafezi.class1.installPromptChoice.v1";
  const ua = navigator.userAgent || "";
  const isAppleMobile = /iPad|iPhone|iPod/i.test(ua)
    || (/Macintosh/i.test(ua) && Number(navigator.maxTouchPoints) > 1);
  const isAndroid = /Android/i.test(ua);
  const isInstalled = (typeof window.matchMedia === "function"
      && ["standalone", "minimal-ui", "fullscreen"].some(mode => window.matchMedia(`(display-mode: ${mode})`).matches))
    || navigator.standalone === true;

  let deferredInstallPrompt = null;
  let installButton = null;
  let installHelp = null;

  function readStorage(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      // Private browsing modes may disable storage; installation still works for this visit.
    }
  }

  function getExitInstructions() {
    if (isAppleMobile) {
      return "اگر برنامه بسته نشد، مرورگر اجازهٔ بستن آن از داخل صفحه را نداده است. نمای تعویض برنامه‌ها را باز کنید و کارت «کلاس اولی» را به بالا بکشید.";
    }
    if (isAndroid) {
      return "اگر برنامه بسته نشد، مرورگر اجازهٔ بستن آن از داخل صفحه را نداده است. «برنامه‌های اخیر» را باز کنید و کارت «کلاس اولی» را به بالا بکشید.";
    }
    return "اگر پنجره بسته نشد، مرورگر اجازهٔ بستن آن از داخل صفحه را نداده است. دکمهٔ × پنجره را بزنید؛ در Windows/Linux از Alt+F4 و در macOS از ⌘+Q هم می‌توانید استفاده کنید.";
  }

  function showExitInstructions() {
    let help = document.querySelector("[data-pwa-exit-help]");
    if (!help) {
      help = document.createElement("p");
      help.className = "pwa-exit-help";
      help.setAttribute("data-pwa-exit-help", "");
      help.setAttribute("role", "status");
      help.setAttribute("aria-live", "polite");
      document.body.appendChild(help);
    }
    help.textContent = getExitInstructions();
    help.hidden = false;
  }

  function closeAppFromClick(event) {
    event?.preventDefault?.();

    if (typeof window.close === "function") {
      try {
        window.close();
      } catch (error) {
        // Browsers can refuse to close a PWA window that was not opened by a script.
      }
    }

    if (window.closed) return;
    if (typeof window.setTimeout === "function") {
      window.setTimeout(() => {
        if (!window.closed) showExitInstructions();
      }, 350);
    } else {
      showExitInstructions();
    }
  }

  function addExitButton() {
    const headerInner = document.querySelector(".header-inner");
    if (!headerInner || headerInner.querySelector("[data-pwa-exit]")) return;

    const exitButton = document.createElement("button");
    exitButton.type = "button";
    exitButton.className = "pwa-exit-button";
    exitButton.setAttribute("data-pwa-exit", "");
    exitButton.setAttribute("aria-label", "خروج از برنامه کلاس اولی");
    exitButton.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false"><path d="M13 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5M10 8l4 4-4 4m4-4H4"/></svg><span>خروج از برنامه</span>';
    exitButton.addEventListener("click", closeAppFromClick);

    const navToggle = headerInner.querySelector(".nav-toggle");
    if (navToggle && typeof headerInner.insertBefore === "function") headerInner.insertBefore(exitButton, navToggle);
    else headerInner.appendChild(exitButton);
  }

  function showInstallHelp() {
    if (!installHelp) return;
    installHelp.hidden = false;
    installButton?.setAttribute("aria-expanded", "true");
    if (isAppleMobile) {
      installHelp.textContent = "در iPhone، صفحه را در Safari باز کنید، دکمهٔ «اشتراک‌گذاری» را بزنید و «افزودن به صفحهٔ اصلی» را انتخاب کنید.";
    } else if (isAndroid) {
      installHelp.textContent = "از منوی مرورگر گزینهٔ «نصب برنامه» یا «افزودن به صفحهٔ اصلی» را انتخاب کنید.";
    } else {
      installHelp.textContent = "اگر پنجرهٔ نصب باز نشد، از منوی مرورگر گزینهٔ «نصب برنامه» یا «افزودن به صفحهٔ اصلی» را انتخاب کنید.";
    }
  }

  function markInstalled() {
    writeStorage(INSTALL_STATE_KEY, "installed");
    if (installButton) installButton.hidden = true;
  }

  async function installFromClick(event) {
    event?.preventDefault?.();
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
      if (choice?.outcome === "accepted") markInstalled();
    } catch (error) {
      showInstallHelp();
    } finally {
      installButton.disabled = false;
      installButton.removeAttribute("aria-busy");
    }
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (installHelp) installHelp.hidden = true;
    installButton?.setAttribute("aria-expanded", "false");
  });

  window.addEventListener("appinstalled", markInstalled);

  function init() {
    if (isInstalled) addExitButton();

    installButton = document.querySelector("[data-install-app]");
    installHelp = document.querySelector("#installAppHelp");
    if (!installButton) return;

    if (isInstalled || readStorage(INSTALL_STATE_KEY) === "installed") {
      installButton.hidden = true;
      return;
    }

    installButton.hidden = false;
    installButton.addEventListener("click", installFromClick);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
