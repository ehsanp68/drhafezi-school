(() => {
  "use strict";

  const INSTALL_STATE_KEY = "drhafezi.class1.installPromptChoice.v1";
  const ua = navigator.userAgent || "";
  const isAppleMobile = /iPad|iPhone|iPod/i.test(ua)
    || (/Macintosh/i.test(ua) && Number(navigator.maxTouchPoints) > 1);
  const isAndroid = /Android/i.test(ua);
  const isMobileDevice = isAppleMobile || isAndroid || /Mobile|IEMobile|Opera Mini/i.test(ua);
  const isMacDesktop = !isAppleMobile && /Macintosh|Mac OS X/i.test(ua);
  const isInstalled = (typeof window.matchMedia === "function"
      && ["standalone", "minimal-ui", "fullscreen"].some(mode => window.matchMedia(`(display-mode: ${mode})`).matches))
    || navigator.standalone === true;

  let deferredInstallPrompt = null;
  let installButton = null;
  let installHelp = null;
  let appExitButton = null;
  let exitGuide = null;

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

  function getExitGuideCopy() {
    if (isAppleMobile) {
      return {
        device: "mobile",
        title: "برای برگشت به صفحهٔ اصلی iPhone",
        lead: "انگشت را از لبهٔ پایین صفحه به بالا بکشید و رها کنید.",
        backgroundTitle: "فقط از جلوی صفحه کنار برود",
        backgroundText: "برنامه پنهان می‌شود و در پس‌زمینه می‌ماند. در مدل‌های دکمه‌دار، یک بار دکمهٔ Home را بزنید.",
        closeTitle: "بستن کامل برنامه",
        closeText: "از پایین صفحه به بالا بکشید و کمی نگه دارید؛ وقتی کارت‌ها آمدند، کارت «کلاس اولی» را به بالا بکشید. در مدل‌های دکمه‌دار، Home را دوبار بزنید."
      };
    }

    if (isAndroid) {
      return {
        device: "mobile",
        title: "برای برگشت به صفحهٔ اصلی گوشی",
        lead: "از لبهٔ پایین صفحه به بالا بکشید؛ یا دکمهٔ خانه را بزنید.",
        backgroundTitle: "فقط از جلوی صفحه کنار برود",
        backgroundText: "برنامه پنهان می‌شود و در پس‌زمینه می‌ماند.",
        closeTitle: "بستن کامل برنامه",
        closeText: "از پایین صفحه به بالا بکشید و کمی نگه دارید؛ سپس کارت «کلاس اولی» را به بالا بکشید. اگر گوشی دکمه دارد، «برنامه‌های اخیر» را باز و کارت را ببندید."
      };
    }

    if (isMobileDevice) {
      return {
        device: "mobile",
        title: "برای برگشت به صفحهٔ اصلی گوشی",
        lead: "از لبهٔ پایین صفحه به بالا بکشید و رها کنید.",
        backgroundTitle: "فقط از جلوی صفحه کنار برود",
        backgroundText: "برنامه پنهان می‌شود و در پس‌زمینه می‌ماند.",
        closeTitle: "بستن کامل برنامه",
        closeText: "صفحهٔ برنامه‌های اخیر را باز کنید و کارت «کلاس اولی» را به بالا بکشید."
      };
    }

    const shortcut = isMacDesktop ? "⌘+Q" : "Alt+F4";
    return {
      device: "desktop",
      title: "راهنمای خروج از پنجرهٔ کلاس اولی",
      lead: "این پنجره با کنترل‌های خود رایانه بسته یا پنهان می‌شود؛ سایت نمی‌تواند آن را به‌اجبار ببندد.",
      backgroundTitle: "فقط پنجره پنهان شود",
      backgroundText: "دکمهٔ کمینه‌سازی (—) پنجره را بزنید تا برنامه در پس‌زمینه بماند.",
      closeTitle: "بستن کامل پنجره",
      closeText: `دکمهٔ × پنجره را بزنید؛ یا از میانبر ${shortcut} استفاده کنید.`
    };
  }

  function getMobileGestureGraphic() {
    return '<svg class="pwa-exit-guide__mobile-graphic" viewBox="0 0 150 130" role="img" aria-label="فلش از پایین صفحه به سمت بالا"><defs><linearGradient id="pwaExitArrowPaint" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#39b77d"/><stop offset="1" stop-color="#087e72"/></linearGradient></defs><rect x="20" y="8" width="110" height="112" rx="22" fill="#fff" stroke="#b9d9c9" stroke-width="2"/><rect x="27" y="15" width="96" height="98" rx="16" fill="#f8fcf9"/><path d="M75 101V43" stroke="url(#pwaExitArrowPaint)" stroke-width="8" stroke-linecap="round"/><path d="m58 59 17-18 17 18" fill="none" stroke="#087e72" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="75" cy="101" r="12" fill="#f2b6a1" stroke="#d78c74" stroke-width="2"/><path d="M59 107h32" stroke="#293a44" stroke-width="4" stroke-linecap="round" opacity=".32"/><circle cx="75" cy="101" r="22" fill="none" stroke="#31b77c" stroke-width="2" opacity=".28"/></svg>';
  }

  function getDesktopGraphic() {
    return '<svg class="pwa-exit-guide__desktop-graphic" viewBox="0 0 260 145" role="img" aria-label="تصویر پنجرهٔ برنامه با دکمه‌های کوچک‌سازی و بستن"><rect x="22" y="15" width="216" height="112" rx="14" fill="#fff" stroke="#a9cec0" stroke-width="3"/><path d="M23 43h214" stroke="#dcebe4" stroke-width="2"/><circle cx="42" cy="29" r="5" fill="#ef6767"/><circle cx="59" cy="29" r="5" fill="#f2bf4d"/><circle cx="76" cy="29" r="5" fill="#44bd83"/><path d="M204 26h12M210 20v12" stroke="#ba3434" stroke-width="2.5" stroke-linecap="round" transform="rotate(45 210 26)"/><path d="M112 87h36" stroke="#148967" stroke-width="6" stroke-linecap="round"/><path d="M130 68v38" stroke="#a4d8c2" stroke-width="3" stroke-dasharray="4 6"/><path d="M74 113h112" stroke="#a9cec0" stroke-width="5" stroke-linecap="round"/></svg>';
  }

  function getExitGuideMarkup(copy) {
    const isMobile = copy.device === "mobile";
    const graphic = isMobile ? getMobileGestureGraphic() : getDesktopGraphic();
    const labels = isMobile
      ? '<div class="pwa-exit-guide__gesture-labels"><span><b>۱</b> انگشت را پایین بگذار</span><span><b>۲</b> به سمت بالا بکش</span></div>'
      : '<div class="pwa-exit-guide__gesture-labels"><span><b>—</b> پنهان کردن پنجره</span><span><b>×</b> بستن پنجره</span></div>';
    const safeArea = isMobile
      ? '<div class="pwa-exit-guide__safe-area" aria-hidden="true"><span>حرکت را از پایین صفحه شروع کنید</span><span class="pwa-exit-guide__safe-arrow"><svg viewBox="0 0 24 24"><path d="M12 20V4m-7 7 7-7 7 7"/></svg></span><span class="pwa-exit-guide__home-indicator"></span></div>'
      : '';

    return `<div class="pwa-exit-guide__stage">
      <section class="pwa-exit-guide__card" aria-labelledby="pwaExitGuideTitle" aria-describedby="pwaExitGuideLead">
        <div class="pwa-exit-guide__top">
          <div class="pwa-exit-guide__brand"><span class="pwa-exit-guide__brand-icon" aria-hidden="true">📖</span><span>راهنمای خروج از کلاس اولی</span></div>
          <button class="pwa-exit-guide__icon-close" type="button" data-exit-guide-close aria-label="بستن راهنما">×</button>
        </div>
        <h2 class="pwa-exit-guide__title" id="pwaExitGuideTitle">${copy.title}</h2>
        <p class="pwa-exit-guide__lead" id="pwaExitGuideLead">${copy.lead}</p>
        <div class="pwa-exit-guide__gesture" aria-label="تصویر راهنمای حرکت">
          ${graphic}${labels}
        </div>
        <div class="pwa-exit-guide__step pwa-exit-guide__step--background">
          <span class="pwa-exit-guide__number">۱</span>
          <div><strong>${copy.backgroundTitle}</strong><p>${copy.backgroundText}</p></div>
        </div>
        <div class="pwa-exit-guide__step pwa-exit-guide__step--close">
          <span class="pwa-exit-guide__number">۲</span>
          <div><strong>${copy.closeTitle}</strong><p>${copy.closeText}</p></div>
        </div>
        <button class="pwa-exit-guide__done" type="button" data-exit-guide-close>متوجه شدم</button>
      </section>
      ${safeArea}
    </div>`;
  }

  function closeExitGuide() {
    if (!exitGuide) return;
    if (typeof exitGuide.close === "function" && exitGuide.open) exitGuide.close();
    else exitGuide.removeAttribute("open");
    appExitButton?.focus?.();
  }

  function createExitGuide() {
    const copy = getExitGuideCopy();
    const guide = document.createElement("dialog");
    guide.className = "pwa-exit-guide";
    guide.id = "pwaExitGuide";
    guide.dataset.device = copy.device;
    guide.setAttribute("data-pwa-exit-guide", "");
    guide.setAttribute("aria-modal", "true");
    guide.setAttribute("aria-labelledby", "pwaExitGuideTitle");
    guide.setAttribute("aria-describedby", "pwaExitGuideLead");
    guide.innerHTML = getExitGuideMarkup(copy);

    guide.querySelectorAll("[data-exit-guide-close]").forEach(button => {
      button.addEventListener("click", closeExitGuide);
    });
    guide.addEventListener("cancel", event => {
      event.preventDefault();
      closeExitGuide();
    });
    guide.addEventListener("click", event => {
      if (event.target === guide) closeExitGuide();
    });

    document.body.appendChild(guide);
    return guide;
  }

  function openExitGuide(event) {
    event?.preventDefault?.();
    if (!exitGuide) exitGuide = createExitGuide();
    if (exitGuide.open) return;

    if (typeof exitGuide.showModal === "function") {
      try {
        exitGuide.showModal();
      } catch (error) {
        exitGuide.setAttribute("open", "");
      }
    } else {
      exitGuide.setAttribute("open", "");
    }

    exitGuide.querySelector("[data-exit-guide-close]")?.focus?.();
  }

  function addExitButton() {
    const headerInner = document.querySelector(".header-inner");
    if (!headerInner || headerInner.querySelector("[data-pwa-exit]")) return;

    appExitButton = document.createElement("button");
    appExitButton.type = "button";
    appExitButton.className = "pwa-exit-button";
    appExitButton.setAttribute("data-pwa-exit", "");
    appExitButton.setAttribute("aria-label", "راهنمای خروج از برنامه کلاس اولی");
    appExitButton.setAttribute("aria-haspopup", "dialog");
    appExitButton.setAttribute("aria-controls", "pwaExitGuide");
    appExitButton.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false"><path d="M13 4h5a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5M10 8l4 4-4 4m4-4H4"/></svg><span>خروج از برنامه</span>';
    appExitButton.addEventListener("click", openExitGuide);

    const navToggle = headerInner.querySelector(".nav-toggle");
    if (navToggle && typeof headerInner.insertBefore === "function") headerInner.insertBefore(appExitButton, navToggle);
    else headerInner.appendChild(appExitButton);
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
