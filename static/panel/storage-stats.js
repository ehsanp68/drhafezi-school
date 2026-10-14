/* بخش «فضای ذخیره‌سازی گیت‌هاب» در صفحه نخست پنل
 * حجم کنونی مخزن (عکس‌ها، خبرها و همه فایل‌های سایت) را از /api/storage می‌گیرد و
 * نسبت به سقف پیشنهادی ۱ گیگابایتی گیت‌هاب نشان می‌دهد تا پیش از پر شدن فضا هشدار بدهد.
 * فقط وقتی صفحه نخست دیده می‌شود به‌روز می‌شود: هنگام نمایش، هر ۶۰ ثانیه و با دکمه.
 */
(function () {
  'use strict';

  var REFRESH_MS = 60000;
  var MIN_GAP_MS = 4000;
  var FA = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  var WARN_PERCENT = 80;   // آستانه هشدار «رو به پر شدن»
  var DANGER_PERCENT = 95; // آستانه هشدار قرمز «تقریباً پر»

  var lastStarted = 0;
  var pending = null;

  function faNum(value) {
    return String(value).replace(/\d/g, function (d) { return FA[+d]; });
  }

  function faBytes(bytes) {
    bytes = Number(bytes) || 0;
    var units = ['بایت', 'کیلوبایت', 'مگابایت', 'گیگابایت'];
    var value = bytes;
    var unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
    var text;
    if (unit === 0) text = String(Math.round(value));
    else if (value >= 10) text = String(Math.round(value));
    else text = value.toFixed(1).replace(/\.0$/, '');
    return faNum(text) + ' ' + units[unit];
  }

  function faPercent(percent) {
    return faNum(Math.round(Number(percent) || 0)) + '٪';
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

  function formatTime(iso) {
    var date = iso ? new Date(iso) : new Date();
    if (isNaN(date.getTime())) date = new Date();
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
  }

  function showError(message) {
    var box = document.getElementById('homeStorageError');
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
    var btn = document.getElementById('storageRefresh');
    if (btn) {
      btn.disabled = busy;
      btn.textContent = busy ? '⏳ در حال دریافت…' : '↻ به‌روزرسانی';
    }
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function setWarning(percent) {
    var warning = document.getElementById('storageWarning');
    if (!warning) return;
    if (percent >= DANGER_PERCENT) {
      warning.textContent = '⚠️ فضای مخزن تقریباً پر شده است (' + faPercent(percent) +
        '). لطفاً از فهرست «بزرگ‌ترین فایل‌های مخزن» عکس‌های حجیم قدیمی را پیدا کنید و حذف کنید.';
      warning.className = 'home-storage-warning is-danger';
      warning.hidden = false;
    } else if (percent >= WARN_PERCENT) {
      warning.textContent = '🟠 فضای مخزن رو به پر شدن است (' + faPercent(percent) +
        '). برای اینکه جا تمام نشود، عکس‌ها را قبل از آپلود فشرده یا کوچک کنید.';
      warning.className = 'home-storage-warning is-warn';
      warning.hidden = false;
    } else {
      warning.className = 'home-storage-warning';
      warning.textContent = '';
      warning.hidden = true;
    }
  }

  function renderLargest(files) {
    var list = document.getElementById('storageLargest');
    if (!list) return;
    list.replaceChildren();
    if (!files || !files.length) {
      var empty = document.createElement('li');
      empty.className = 'home-storage-largest-empty';
      empty.textContent = 'هنوز فایلی برای نمایش نیست.';
      list.appendChild(empty);
      return;
    }
    files.forEach(function (file) {
      var item = document.createElement('li');
      var name = document.createElement('span');
      name.className = 'home-storage-file-path';
      name.textContent = file.path;
      var size = document.createElement('span');
      size.className = 'home-storage-file-size';
      size.textContent = faBytes(file.sizeBytes);
      item.appendChild(name);
      item.appendChild(size);
      list.appendChild(item);
    });
  }

  function renderNote(data) {
    var note = document.getElementById('storageNote');
    if (!note) return;
    if (data.local) {
      note.textContent = 'پیش‌نمایش محلی فقط حجم پوشه فعلی سایت را می‌شمارد؛ حجم تاریخچه گیت فقط در سایت منتشرشده به‌طور خودکار لحاظ می‌شود.';
      return;
    }
    if (data.budget && data.budget.source === 'custom') {
      note.textContent = 'سقف نمایش داده‌شده با متغیر GITHUB_BUDGET_MB روی کلودفلر تنظیم شده است. ' +
        'گیت‌هاب فایل بزرگ‌تر از ۱۰۰ مگابایت را نمی‌پذیرد.';
      return;
    }
    note.textContent = 'گیت‌هاب سهمیه قطعی ندارد، اما مخزن‌های بزرگ‌تر از ۱ گیگابایت را توصیه نمی‌کند و فایل ' +
      'بزرگ‌تر از ۱۰۰ مگابایت را نمی‌پذیرد. بنابراین «کل فضا» همان ۱ گیگابایتِ پیشنهادی گیت‌هاب است.';
  }

  function render(data) {
    var total = (data.budget && data.budget.totalBytes) || 0;
    var used = data.repoSizeBytes || 0;
    var free = Math.max(0, total - used);
    var percent = typeof data.usedPercent === 'number' && total > 0
      ? data.usedPercent
      : (total > 0 ? (used / total) * 100 : 0);

    setText('storageStatTotal', faBytes(total));
    setText('storageStatUsed', faBytes(used));
    setText('storageStatFree', faBytes(free));
    setText('storageStatUploads', faBytes(data.uploadsBytes || 0));
    setText('storagePartContent', faBytes(data.contentBytes || 0));
    setText('storagePartOther', faBytes(data.otherBytes || 0));
    setText('storagePercent', faPercent(percent) + ' پر شده');
    setText('storageFreeLabel', faBytes(free) + ' خالی مانده');

    var fill = document.getElementById('storageBarFill');
    if (fill) fill.style.width = Math.round(clamp(percent, 0, 100) * 10) / 10 + '%';

    var bar = document.getElementById('storageBar');
    if (bar) {
      var visiblePercent = Math.round(clamp(percent, 0, 100));
      bar.setAttribute('aria-valuenow', String(visiblePercent));
      bar.setAttribute('aria-valuetext', faPercent(percent) + ' پر شده');
      bar.classList.toggle('is-warn', percent >= WARN_PERCENT && percent < DANGER_PERCENT);
      bar.classList.toggle('is-danger', percent >= DANGER_PERCENT);
    }

    setWarning(percent);
    renderLargest(data.largestFiles);
    renderNote(data);
    setText('storageUpdated', 'آخرین به‌روزرسانی: ' + faNum(formatTime(data.updatedAt)));
  }

  window.refreshStorageInfo = function (force) {
    var home = document.getElementById('homeWelcome');
    if (!isVisible(home)) return Promise.resolve();
    if (!force && Date.now() - lastStarted < MIN_GAP_MS) return Promise.resolve();
    // اگر درخواستی در جریان است، همان را منتظر شویم تا همیشه نتیجه‌ای تازه تحویل بگیریم
    if (pending) return pending;

    lastStarted = Date.now();
    setBusy(true);

    pending = fetch('/api/storage', {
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
          throw new Error(result.data.error || 'دریافت فضای ذخیره‌سازی ناموفق بود');
        }
        showError('');
        render(result.data);
      })
      .catch(function (error) {
        showError('❌ فضای ذخیره‌سازی در دسترس نیست: ' + error.message);
        setText('storageUpdated', 'خطا در دریافت اطلاعات');
      })
      .then(function () {
        pending = null;
        setBusy(false);
      });
    return pending;
  };

  function init() {
    var refreshBtn = document.getElementById('storageRefresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', function () { window.refreshStorageInfo(true); });
    }

    // هنگام نمایش داشبورد یا صفحه نخست (بعد از ورود یا بازگشت از بخش‌ها) آمار را بگیر
    if (typeof MutationObserver !== 'undefined') {
      var observer = new MutationObserver(function () { window.refreshStorageInfo(false); });
      ['dashboard', 'homeWelcome'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) observer.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
      });
    }

    setInterval(function () { window.refreshStorageInfo(false); }, REFRESH_MS);
    window.refreshStorageInfo(false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
