/* آمار بازدید زنده سایت — دبستان دکتر حافظی
 * این اسکریپت دو کار می‌کند:
 *   ۱) هر بازدید صفحه را یک بار به /api/visit گزارش می‌دهد (بدون هیچ داده شخصی)
 *   ۲) عددهای کارت آمار زندهٔ صفحهٔ نخست (و خلاصهٔ فوتر صفحات دیگر) را به‌روز می‌کند: هر ۶۰ ثانیه، هنگام برگشت به تب و با کلیک روی دکمه.
 * اگر API در دسترس نباشد، چیزی در صفحه خراب نمی‌شود و فقط علامت «—» می‌ماند.
 */
(function () {
  'use strict';

  var ENDPOINT = '/api/visit';
  var REFRESH_MS = 60000;      // فاصله به‌روزرسانی خودکار عددها
  var HEARTBEAT_MS = 120000;   // اعلام حضور برای شمردن «آنلاین» (پنجره آنلاین ۵ دقیقه است)
  var VISITOR_KEY = 'drhafeziVisitorId';
  var MIN_GAP_MS = 3000;       // جلوگیری از درخواست‌های پشت‌سرهم

  var FIELDS = ['Online', 'Today', 'Week', 'Month', 'Total'];
  var lastFetch = 0;
  var inFlight = false;
  var visitorId = '';

  /* ───────── ابزارهای کوچک ───────── */

  function safeStorage(kind) {
    try { return window[kind]; } catch (e) { return null; }
  }

  function randomId() {
    try {
      if (window.crypto && window.crypto.getRandomValues) {
        var bytes = new Uint8Array(8);
        window.crypto.getRandomValues(bytes);
        return Array.prototype.map.call(bytes, function (b) {
          return ('0' + b.toString(16)).slice(-2);
        }).join('');
      }
    } catch (e) {}
    return 'v' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4);
  }

  function getVisitorId() {
    if (visitorId) return visitorId;
    var store = safeStorage('localStorage');
    try { visitorId = (store && store.getItem(VISITOR_KEY)) || ''; } catch (e) { visitorId = ''; }
    if (!visitorId) {
      visitorId = randomId();
      try { if (store) store.setItem(VISITOR_KEY, visitorId); } catch (e) {}
    }
    return visitorId;
  }

  var FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

  function faNumber(value) {
    var num = Number(value);
    if (!isFinite(num)) num = 0;
    var text = String(Math.max(0, Math.floor(num)));
    try {
      return new Intl.NumberFormat('fa-IR').format(num);
    } catch (e) {
      return text.replace(/\d/g, function (d) { return FA_DIGITS[Number(d)]; });
    }
  }

  function faClock(date) {
    try {
      return new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(date);
    } catch (e) {
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      return pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
    }
  }

  function setText(id, text) {
    var el = document.getElementById(id);
    if (!el) return;
    var changed = el.textContent !== text;
    el.textContent = text;
    // عددهای تازه یک لحظه برجسته می‌شوند تا «زنده» بودن دیده شود
    if (changed && el.classList) {
      el.classList.remove('is-fresh');
      void el.offsetWidth;
      el.classList.add('is-fresh');
    }
  }

  function setStatus(text, state) {
    var box = document.getElementById('siteVisitUpdated');
    if (box) box.textContent = text;
    var dot = document.getElementById('siteVisitDot');
    if (dot) {
      dot.classList.remove('is-offline', 'is-loading');
      if (state) dot.classList.add(state);
    }
  }

  function isVisible() {
    return !document.hidden;
  }

  function render(data) {
    setText('siteVisitOnline', faNumber(data.online));
    setText('siteVisitToday', faNumber(data.today));
    setText('siteVisitWeek', faNumber(data.week));
    setText('siteVisitMonth', faNumber(data.month));
    setText('siteVisitTotal', faNumber(data.total));
    setStatus('زنده · آخرین به‌روزرسانی ' + faClock(new Date()), '');
  }

  function renderUnavailable() {
    FIELDS.forEach(function (name) { setText('siteVisit' + name, '—'); });
    setStatus('آمار زنده در دسترس نیست', 'is-offline');
  }

  /* ───────── ارتباط با API ───────── */

  function request(method, body, force) {
    if (inFlight) return Promise.resolve(null);
    if (!force && Date.now() - lastFetch < MIN_GAP_MS) return Promise.resolve(null);
    inFlight = true;
    lastFetch = Date.now();
    var options = { method: method, cache: 'no-store', headers: { 'Accept': 'application/json' } };
    if (body) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    return fetch(ENDPOINT, options)
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json().then(function (data) {
          if (!data || data.ok === false || data.warning || data.error ||
              !FIELDS.every(function (field) { return typeof data[field.toLowerCase()] === 'number'; })) {
            throw new Error('Invalid visit statistics');
          }
          return data;
        });
      })
      .catch(function () { return null; })
      .then(function (data) { inFlight = false; return data; });
  }

  function reportVisit() {
    // هر بار نمایش صفحه یک بازدید است؛ جلوگیری از رفرش سریع سمت سرور انجام می‌شود.
    return request('POST', { visitorId: getVisitorId(), path: location.pathname });
  }

  function heartbeat() {
    if (!isVisible()) return;
    request('POST', { visitorId: getVisitorId(), path: location.pathname, ping: true }, true)
      .then(function (data) { if (data) render(data); });
  }

  function refresh(force) {
    return request('GET', null, force).then(function (data) {
      if (data) render(data);
      else if (force) renderUnavailable();
      return data;
    });
  }

  /* ───────── راه‌اندازی ───────── */

  function init() {
    if (!document.getElementById('siteVisits')) return;
    setStatus('در حال دریافت آمار…', 'is-loading');

    reportVisit().then(function (data) {
      if (data) render(data);
      else refresh(true);
    });

    setInterval(function () { refresh(false); }, REFRESH_MS);
    setInterval(heartbeat, HEARTBEAT_MS);

    document.addEventListener('visibilitychange', function () {
      if (isVisible()) refresh(true);
    });

    var button = document.getElementById('siteVisitRefresh');
    if (button) {
      button.addEventListener('click', function () { refresh(true); });
    }
    // برای استفاده در کنسول یا تست‌ها
    window.refreshSiteVisits = function () { return refresh(true); };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
