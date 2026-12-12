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

  function addExitButton() {
    const headerInner = document.querySelector(".header-inner");
    if (!headerInner || headerInner.querySelector("[data-pwa-exit]")) return;

    const exitLink = document.createElement("a");
    exitLink.className = "pwa-exit-button";
    exitLink.href = "/";
    exitLink.target = "_blank";
    exitLink.rel = "noopener";
    exitLink.setAttribute("data-pwa-exit", "");
    exitLink.setAttribute("aria-label", "خروج از برنامه و بازگشت به سایت مدرسه");
    exitLink.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false"><path d="M13 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5M10 8l4 4-4 4m4-4H4"/></svg><span>خروج از برنامه</span>';

    const navToggle = headerInner.querySelector(".nav-toggle");
    if (navToggle && typeof headerInner.insertBefore === "function") headerInner.insertBefore(exitLink, navToggle);
    else headerInner.appendChild(exitLink);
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
