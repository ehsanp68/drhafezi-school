/* کارت‌های آمار زنده صفحه نخست پنل
 * تعداد اخبار، تصاویر گالری و عددهای «درباره ما» را از /api/stats می‌گیرد.
 * فقط وقتی صفحه نخست دیده می‌شود به‌روز می‌شود: هنگام نمایش، هر ۶۰ ثانیه و با دکمه.
 */
(function () {
  'use strict';

  var REFRESH_MS = 60000;
  var MIN_GAP_MS = 4000;
  var FA = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

  var lastStarted = 0;
  var inFlight = false;

  function faNum(n) {
    return String(n).replace(/\d/g, function (d) { return FA[+d]; });
  }

  function currentToken() {
    if (typeof authToken !== 'undefined' && authToken) return authToken;
    return (typeof localStorage !== 'undefined' && localStorage.getItem('panelAuth')) || '';
  }

  function isVisible(el) {
    return !!el && (el.offsetParent !== null || (el.getClientRects && el.getClientRects().length > 0));
  }

  function setText(id, text) {
    var el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function showError(message) {
    var box = document.getElementById('homeLiveError');
    if (!box) return;
    if (!message) {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    box.textContent = message;
    box.hidden = false;
  }

  function setBusy(busy) {
    var btn = document.getElementById('homeLiveRefresh');
    if (btn) {
      btn.disabled = busy;
      btn.textContent = busy ? '⏳ در حال دریافت…' : '↻ به‌روزرسانی';
    }
    var cards = document.querySelectorAll('.home-live-card');
    for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('is-loading', busy);
  }

  function formatTime(iso) {
    var date = iso ? new Date(iso) : new Date();
    if (isNaN(date.getTime())) date = new Date();
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
  }

  function render(data) {
    setText('liveStatNews', faNum(data.news || 0));
    setText('liveStatGallery', faNum(data.gallery || 0));
    setText('liveStatStudents', faNum(data.students || 0));
    setText('liveStatTeachers', faNum(data.teachers || 0));
    setText('liveStatClasses', faNum(data.classes || 0));
    setText('homeLiveUpdated', 'آخرین به‌روزرسانی: ' + faNum(formatTime(data.updatedAt)));
  }

  window.refreshLiveStats = function (force) {
    var home = document.getElementById('homeWelcome');
    if (!isVisible(home)) return;
    if (inFlight) return;
    if (!force && Date.now() - lastStarted < MIN_GAP_MS) return;

    inFlight = true;
    lastStarted = Date.now();
    setBusy(true);

    fetch('/api/stats', {
      cache: 'no-store',
      headers: { 'Authorization': 'Bearer ' + currentToken() }
    })
      .then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          return { ok: response.ok, status: response.status, data: data };
        });
      })
      .then(function (result) {
        if (result.status === 401) {
          showError('❌ نشست پنل معتبر نیست. یک بار خارج شوید و دوباره وارد شوید.');
          return;
        }
        if (!result.ok || result.data.error) {
          throw new Error(result.data.error || 'دریافت آمار ناموفق بود');
        }
        showError('');
        render(result.data);
      })
      .catch(function (error) {
        showError('❌ آمار زنده در دسترس نیست: ' + error.message);
        setText('homeLiveUpdated', 'خطا در دریافت آمار');
      })
      .then(function () {
        inFlight = false;
        setBusy(false);
      });
  };

  function init() {
    var refreshBtn = document.getElementById('homeLiveRefresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', function () { window.refreshLiveStats(true); });
    }

    // هنگام نمایش داشبورد یا صفحه نخست (بعد از ورود یا بازگشت از بخش‌ها) آمار را بگیر
    if (typeof MutationObserver !== 'undefined') {
      var observer = new MutationObserver(function () { window.refreshLiveStats(false); });
      ['dashboard', 'homeWelcome'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) observer.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
      });
    }

    setInterval(function () { window.refreshLiveStats(false); }, REFRESH_MS);
    window.refreshLiveStats(false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
