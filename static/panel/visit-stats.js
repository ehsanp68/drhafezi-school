/* بخش «آمار بازدید سایت» صفحه نخست پنل
 * عددها را از /api/visit (بدون رمز) و جزئیات نمودار و صفحه‌ها را با رمز پنل می‌گیرد.
 * هنگام نمایش صفحه نخست، هر ۶۰ ثانیه و با دکمه به‌روزرسانی می‌شود.
 */
(function () {
  'use strict';

  var ENDPOINT = '/api/visit';
  var REFRESH_MS = 60000;
  var MIN_GAP_MS = 4000;
  var FA = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

  var FRIENDLY_PATHS = {
    '/': 'صفحه اصلی',
    '/news/': 'اخبار و رویدادها',
    '/about/': 'درباره ما',
    '/gallery/': 'گالری تصاویر',
    '/contact/': 'تماس با ما',
    '/panel/': 'پنل مدیریت',
    '/dashboard/': 'پنل قدیمی'
  };

  var STORAGE_LABELS = {
    kv: 'ذخیره‌سازی دائمی (KV کلاودفلر) — آمار با انتشار نسخه جدید پاک نمی‌شود؛ ممکن است عددها چند لحظه دیرتر تازه شوند.',
    r2: 'ذخیره‌سازی دائمی (R2 کلاودفلر) — دقیق‌ترین حالت شمارش؛ عددها بی‌درنگ به‌روز می‌شوند.',
    store: 'ذخیره‌سازی دائمی (انبار داده متصل به پروژه) — عددها بی‌درنگ به‌روز می‌شوند.',
    cache: 'ذخیره‌سازی موقت (کش کلاودفلر) — عددها ممکن است بین بازدیدکننده‌های مناطق مختلف کمی فرق کند و با انتشار نسخه جدید از صفر شروع شود. برای ماندگاری، فضای KV با نام STATS_KV یا سطل R2 وصل کنید.',
    memory: 'ذخیره‌سازی آزمایشی — فقط برای اجرای محلی؛ در سایت اصلی فضای KV با نام STATS_KV یا سطل R2 وصل کنید.'
  };
  var PERMANENT_KINDS = ['kv', 'r2', 'store'];

  var lastStarted = 0;
  var inFlight = false;
  var detailsLoaded = false;
  var detailsInFlight = false;

  function faNum(value) {
    var num = Number(value);
    if (!isFinite(num)) num = 0;
    try { return new Intl.NumberFormat('fa-IR').format(num); } catch (e) {}
    return String(Math.max(0, Math.floor(num))).replace(/\d/g, function (d) { return FA[Number(d)]; });
  }

  function currentToken() {
    if (typeof authToken !== 'undefined' && authToken) return authToken;
    try { return localStorage.getItem('panelAuth') || ''; } catch (e) { return ''; }
  }

  function isVisible(el) {
    return !!el && (el.offsetParent !== null || (el.getClientRects && el.getClientRects().length > 0) || el.style.display === 'block');
  }

  function setText(id, text, flash) {
    var el = document.getElementById(id);
    if (!el) return;
    var changed = el.textContent !== text;
    el.textContent = text;
    if (flash && changed && el.classList) {
      el.classList.remove('is-loading');
      el.classList.add('is-fresh');
      setTimeout(function () { el.classList.remove('is-fresh'); }, 1200);
    }
  }

  function showError(message) {
    var box = document.getElementById('homeVisitsError');
    if (!box) return;
    if (!message) { box.hidden = true; box.textContent = ''; return; }
    box.textContent = message;
    box.hidden = false;
  }

  function setBusy(busy) {
    var btn = document.getElementById('visitsRefresh');
    if (btn) {
      btn.disabled = busy;
      btn.textContent = busy ? '⏳ در حال دریافت…' : '↻ به‌روزرسانی';
    }
    var cards = document.querySelectorAll('#homeVisits .home-live-card');
    for (var i = 0; i < cards.length; i++) cards[i].classList.toggle('is-loading', busy);
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function faClock(date) {
    try {
      // مثل ساعت بالای پنل، همیشه به وقت تهران
      return new Intl.DateTimeFormat('fa-IR', {
        timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', second: '2-digit'
      }).format(date);
    } catch (e) {
      return pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
    }
  }

  function faDay(isoKey) {
    try {
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { month: 'long', day: 'numeric' }).format(new Date(isoKey + 'T12:00:00Z'));
    } catch (e) {
      return isoKey;
    }
  }

  function render(data) {
    setText('visitStatOnline', faNum(data.online), true);
    setText('visitStatToday', faNum(data.today), true);
    setText('visitStatUniqueToday', faNum(data.uniqueToday), true);
    setText('visitStatWeek', faNum(data.week), true);
    setText('visitStatMonth', faNum(data.month), true);
    setText('visitStatTotal', faNum(data.total), true);

    var updated = data.updatedAt ? new Date(data.updatedAt) : new Date();
    if (isNaN(updated.getTime())) updated = new Date();
    setText('visitsUpdated', 'زنده · آخرین به‌روزرسانی ' + faClock(updated));
    renderStorage(data.storage);
  }

  function renderStorage(storage) {
    var box = document.getElementById('homeVisitsStorage');
    if (!box) return;
    var label = STORAGE_LABELS[storage] || ('وضعیت ذخیره‌سازی: ' + (storage || 'نامشخص'));
    box.textContent = 'ℹ️ ' + label;
    box.classList.toggle('is-warning', PERMANENT_KINDS.indexOf(storage) === -1);
  }

  function renderChart(daily) {
    var box = document.getElementById('visitDailyChart');
    if (!box) return;
    box.textContent = '';
    var items = Array.isArray(daily) ? daily : [];
    if (!items.length) {
      box.textContent = 'داده‌ای برای نمایش نیست.';
      return;
    }
    var max = items.reduce(function (best, item) { return Math.max(best, Number(item.views) || 0); }, 0) || 1;
    var wrap = document.createDocumentFragment();
    items.forEach(function (item) {
      var views = Number(item.views) || 0;
      var col = document.createElement('div');
      col.className = 'visit-bar';
      col.title = faDay(item.date) + ' · ' + faNum(views) + ' بازدید · ' + faNum(item.visitors) + ' بازدیدکننده';
      var fill = document.createElement('span');
      fill.className = 'visit-bar-fill';
      fill.style.height = Math.max(4, Math.round((views / max) * 96)) + 'px';
      var label = document.createElement('em');
      label.textContent = faNum(views);
      col.appendChild(label);
      col.appendChild(fill);
      wrap.appendChild(col);
    });
    box.appendChild(wrap);
  }

  function renderPages(pages) {
    var list = document.getElementById('visitTopPages');
    if (!list) return;
    list.textContent = '';
    var items = Array.isArray(pages) ? pages.filter(function (p) { return Number(p.views) > 0; }).slice(0, 8) : [];
    if (!items.length) {
      var empty = document.createElement('li');
      empty.className = 'is-empty';
      empty.textContent = 'هنوز بازدیدی ثبت نشده است.';
      list.appendChild(empty);
      return;
    }
    items.forEach(function (page) {
      var row = document.createElement('li');
      var name = document.createElement('span');
      name.className = 'visit-page-name';
      name.textContent = FRIENDLY_PATHS[page.path] || page.path;
      if (FRIENDLY_PATHS[page.path]) {
        var path = document.createElement('small');
        path.textContent = page.path;
        name.appendChild(path);
      }
      var views = document.createElement('span');
      views.className = 'visit-page-views';
      views.textContent = faNum(page.views) + ' بازدید';
      row.appendChild(name);
      row.appendChild(views);
      list.appendChild(row);
    });
  }

  function loadDetails(force) {
    if (detailsInFlight) return;
    if (detailsLoaded && !force) return;
    detailsInFlight = true;
    fetch(ENDPOINT + '?details=1', {
      cache: 'no-store',
      headers: { 'Authorization': 'Bearer ' + currentToken() }
    })
      .then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          return { ok: response.ok, status: response.status, data: data };
        });
      })
      .then(function (result) {
        if (!result.ok || result.data.ok === false || result.data.warning || result.data.error) {
          showError(result.status === 401
            ? '❌ برای دیدن نمودار و صفحه‌های پربازدید، یک بار خارج شوید و دوباره وارد شوید.'
            : '❌ دریافت جزئیات آمار بازدید ناموفق بود.');
          return;
        }
        detailsLoaded = true;
        renderChart(result.data.daily);
        renderPages(result.data.pages);
        render(result.data);
      })
      .catch(function () { showError('❌ دریافت جزئیات آمار بازدید ناموفق بود.'); })
      .then(function () { detailsInFlight = false; });
  }

  window.refreshVisitStats = function (force) {
    var home = document.getElementById('homeWelcome');
    if (!isVisible(home)) return;
    if (inFlight) return;
    if (!force && Date.now() - lastStarted < MIN_GAP_MS) return;

    inFlight = true;
    lastStarted = Date.now();
    setBusy(true);

    fetch(ENDPOINT, { cache: 'no-store', headers: { 'Accept': 'application/json' } })
      .then(function (response) {
        return response.json().catch(function () { return {}; }).then(function (data) {
          return { ok: response.ok, status: response.status, data: data };
        });
      })
      .then(function (result) {
        if (!result.ok || result.data.ok === false || result.data.warning || result.data.error) throw new Error(result.data.error || result.data.warning || 'دریافت آمار بازدید ناموفق بود');
        showError('');
        render(result.data);
        var more = document.getElementById('homeVisitsMore');
        if (more && more.open) loadDetails(false);
      })
      .catch(function (error) {
        showError('❌ آمار بازدید در دسترس نیست: ' + error.message);
        setText('visitsUpdated', 'خطا در دریافت آمار');
      })
      .then(function () {
        inFlight = false;
        setBusy(false);
      });
  };

  function init() {
    var refreshBtn = document.getElementById('visitsRefresh');
    if (refreshBtn) refreshBtn.addEventListener('click', function () { window.refreshVisitStats(true); });

    var more = document.getElementById('homeVisitsMore');
    if (more) more.addEventListener('toggle', function () { if (more.open) loadDetails(false); });

    if (typeof MutationObserver !== 'undefined') {
      var observer = new MutationObserver(function () { window.refreshVisitStats(false); });
      ['dashboard', 'homeWelcome'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) observer.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
      });
    }

    setInterval(function () { window.refreshVisitStats(false); }, REFRESH_MS);
    window.refreshVisitStats(false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
