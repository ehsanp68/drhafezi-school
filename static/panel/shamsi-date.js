/* انتخاب تاریخ شمسی خبر؛ مقدار ذخیره‌شده همچنان تاریخ میلادی ISO است. */
(function (root) {
  'use strict';

  var DAY = 24 * 60 * 60 * 1000;
  var ZONE = 'Asia/Tehran';
  var persianPartsFormat = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    timeZone: ZONE,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    numberingSystem: 'latn'
  });
  var persianLongFormat = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    timeZone: ZONE,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    numberingSystem: 'latn'
  });
  var gregorianPartsFormat = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONE,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric'
  });
  var persianNumber = new Intl.NumberFormat('fa-IR', { useGrouping: false });
  var input;
  var hiddenInput;
  var calendar;
  var calendarTitle;
  var calendarDays;
  var toggleButton;
  var errorMessage;
  var picker;
  var viewStart;
  var selectedDate;

  function parts(formatter, date) {
    var result = {};
    formatter.formatToParts(date).forEach(function (part) {
      result[part.type] = part.value;
    });
    return result;
  }

  function makeUtcDate(year, month, day) {
    var date = new Date(0);
    date.setUTCHours(12, 0, 0, 0);
    date.setUTCFullYear(year, month - 1, day);
    return date;
  }

  function gregorianDateParts(date) {
    var value = parts(gregorianPartsFormat, date);
    return { year: Number(value.year), month: Number(value.month), day: Number(value.day) };
  }

  function jalaliDateParts(date) {
    var value = parts(persianPartsFormat, date);
    return { year: Number(value.year), month: Number(value.month), day: Number(value.day) };
  }

  function tehranToday() {
    var value = gregorianDateParts(new Date());
    // نیمروز UTC برای تهران همیشه در همان روز محلی قرار می‌گیرد.
    return makeUtcDate(value.year, value.month, value.day);
  }

  function pad(value, width) {
    return String(value).padStart(width, '0');
  }

  function toIsoDate(date) {
    return pad(date.getUTCFullYear(), 4) + '-' + pad(date.getUTCMonth() + 1, 2) + '-' + pad(date.getUTCDate(), 2);
  }

  function toPersianDigits(value) {
    return String(value).replace(/\d/g, function (digit) {
      return String.fromCharCode(0x06F0 + Number(digit));
    });
  }

  function formatJalaliDate(date) {
    var value = jalaliDateParts(date);
    return persianNumber.format(value.year) + '/' + toPersianDigits(pad(value.month, 2)) + '/' + toPersianDigits(pad(value.day, 2));
  }

  function parseIsoDate(value) {
    var match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return null;
    var date = makeUtcDate(year, month, day);
    if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return null;
    return date;
  }

  function normalizeDigits(value) {
    return String(value).replace(/[\u06F0-\u06F9\u0660-\u0669]/g, function (digit) {
      var code = digit.charCodeAt(0);
      return String(code >= 0x06F0 ? code - 0x06F0 : code - 0x0660);
    });
  }

  function jalaliToGregorian(year, month, day) {
    if (!Number.isInteger(year) || year < 1 || year > 3000 ||
        !Number.isInteger(month) || month < 1 || month > 12 ||
        !Number.isInteger(day) || day < 1 || day > 31) return null;

    // شروع سال شمسی در تقویم میلادی نزدیک ۲۰ مارس است. جست‌وجوی محدود اطراف
    // این تخمین، اختلاف یک‌روزهٔ نوروز و روزهای کبیسه را با خود Intl حل می‌کند.
    var dayOfYear = month <= 6
      ? (month - 1) * 31 + day - 1
      : 186 + (month - 7) * 30 + day - 1;
    var estimate = makeUtcDate(year + 621, 3, 20 + dayOfYear);
    for (var offset = -5; offset <= 5; offset++) {
      var candidate = new Date(estimate.getTime() + offset * DAY);
      var actual = jalaliDateParts(candidate);
      if (actual.year === year && actual.month === month && actual.day === day) return candidate;
    }
    return null;
  }

  function parseJalaliDate(value) {
    var normalized = normalizeDigits(value).trim().replace(/[.\-]/g, '/').replace(/\s+/g, '');
    var match = normalized.match(/^(\d{1,4})\/(\d{1,2})\/(\d{1,2})$/);
    if (!match) return null;
    return jalaliToGregorian(Number(match[1]), Number(match[2]), Number(match[3]));
  }

  function parseStoredDate(value) {
    var text = normalizeDigits(String(value || '')).trim();
    var isoMatch = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    // تاریخ‌های سال ۱۶۰۰ به بعد را ISO میلادی در نظر می‌گیریم؛ رشته‌هایی
    // مانند ۱۴۰۵-۰۷-۲۰ از نسخه‌های قدیمی پنل، تاریخ شمسی هستند.
    if (isoMatch && Number(isoMatch[1]) >= 1600) return parseIsoDate(text);
    return parseJalaliDate(text);
  }

  function formatStoredDate(value) {
    var text = String(value || '').trim();
    if (!text) return '';
    var date = parseStoredDate(text);
    return date ? formatJalaliDate(date) : text;
  }

  function startOfMonth(date) {
    var day = jalaliDateParts(date).day;
    return new Date(date.getTime() - (day - 1) * DAY);
  }

  function sameJalaliMonth(left, right) {
    var a = jalaliDateParts(left);
    var b = jalaliDateParts(right);
    return a.year === b.year && a.month === b.month;
  }

  function monthLength(start) {
    for (var count = 1; count <= 31; count++) {
      if (!sameJalaliMonth(start, new Date(start.getTime() + count * DAY))) return count;
    }
    return 31;
  }

  function setError(message) {
    if (!errorMessage || !input) return;
    errorMessage.textContent = message || '';
    errorMessage.hidden = !message;
    input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function setExpanded(expanded) {
    if (!input || !toggleButton) return;
    input.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    toggleButton.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  }

  function renderCalendar() {
    if (!viewStart || !calendarTitle || !calendarDays) return;
    var month = jalaliDateParts(viewStart);
    var count = monthLength(viewStart);
    var offset = (viewStart.getUTCDay() + 1) % 7; // هفته از شنبه شروع می‌شود.
    var titleParts = parts(persianLongFormat, viewStart);
    calendarTitle.textContent = titleParts.month + ' ' + persianNumber.format(month.year);

    var todayIso = toIsoDate(tehranToday());
    var selectedIso = selectedDate ? toIsoDate(selectedDate) : '';
    var total = Math.ceil((offset + count) / 7) * 7;
    var rows = document.createDocumentFragment();

    for (var index = 0; index < total; index += 7) {
      var row = document.createElement('tr');
      for (var column = 0; column < 7; column++) {
        var cellIndex = index + column;
        var dayNumber = cellIndex - offset + 1;
        var cell = document.createElement('td');
        if (dayNumber >= 1 && dayNumber <= count) {
          var date = new Date(viewStart.getTime() + (dayNumber - 1) * DAY);
          var dateIso = toIsoDate(date);
          var button = document.createElement('button');
          button.type = 'button';
          button.className = 'shamsi-date-day';
          button.textContent = persianNumber.format(dayNumber);
          button.setAttribute('data-date', dateIso);
          button.setAttribute('aria-label', formatJalaliDate(date));
          if (dateIso === todayIso) {
            button.className += ' is-today';
            button.setAttribute('aria-current', 'date');
          }
          if (dateIso === selectedIso) {
            button.className += ' is-selected';
            button.setAttribute('aria-pressed', 'true');
          } else {
            button.setAttribute('aria-pressed', 'false');
          }
          button.addEventListener('click', function (event) {
            var value = event.currentTarget.getAttribute('data-date');
            var chosen = parseIsoDate(value);
            if (chosen) commitDate(chosen, true);
          });
          cell.appendChild(button);
        }
        row.appendChild(cell);
      }
      rows.appendChild(row);
    }
    calendarDays.replaceChildren(rows);
  }

  function showCalendar() {
    if (!calendar || !input) return;
    var typedDate = parseJalaliDate(input.value);
    if (typedDate) selectedDate = typedDate;
    viewStart = startOfMonth(typedDate || selectedDate || tehranToday());
    calendar.hidden = false;
    setExpanded(true);
    renderCalendar();
  }

  function hideCalendar() {
    if (!calendar) return;
    calendar.hidden = true;
    setExpanded(false);
  }

  function commitDate(date, close) {
    selectedDate = new Date(date.getTime());
    viewStart = startOfMonth(selectedDate);
    hiddenInput.value = toIsoDate(selectedDate);
    input.value = formatJalaliDate(selectedDate);
    setError('');
    renderCalendar();
    if (close) hideCalendar();
  }

  function validateVisibleValue(showError) {
    if (!input || !hiddenInput) return null;
    var raw = input.value.trim();
    if (!raw) {
      hiddenInput.value = '';
      if (showError) setError('تاریخ شمسی را وارد کنید یا از تقویم انتخاب کنید.');
      return null;
    }
    var date = parseJalaliDate(raw);
    if (!date) {
      hiddenInput.value = '';
      if (showError) setError('تاریخ شمسی معتبر نیست؛ قالب نمونه ۱۴۰۵/۰۷/۲۰ است.');
      return null;
    }
    commitDate(date, false);
    return date;
  }

  function initialize() {
    input = document.getElementById('newsDateShamsi');
    hiddenInput = document.getElementById('newsDate');
    picker = document.getElementById('newsDatePicker');
    calendar = document.getElementById('newsDateCalendar');
    calendarTitle = document.getElementById('newsDateCalendarTitle');
    calendarDays = document.getElementById('newsDateCalendarDays');
    toggleButton = document.getElementById('newsDateToggle');
    errorMessage = document.getElementById('newsDateError');
    if (!input || !hiddenInput || !picker || !calendar || !calendarTitle || !calendarDays || !toggleButton) return;

    viewStart = startOfMonth(tehranToday());

    input.addEventListener('focus', showCalendar);
    input.addEventListener('input', function () {
      var date = parseJalaliDate(input.value);
      if (date) {
        selectedDate = date;
        viewStart = startOfMonth(date);
        hiddenInput.value = toIsoDate(date);
        setError('');
        if (!calendar.hidden) renderCalendar();
      } else {
        hiddenInput.value = '';
        selectedDate = null;
        if (!input.value.trim()) setError('');
      }
    });
    input.addEventListener('blur', function () {
      if (input.value.trim()) validateVisibleValue(true);
    });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') hideCalendar();
    });
    toggleButton.addEventListener('click', function () {
      if (calendar.hidden) showCalendar();
      else hideCalendar();
    });
    document.getElementById('newsDatePrevMonth').addEventListener('click', function () {
      viewStart = startOfMonth(new Date(viewStart.getTime() - DAY));
      renderCalendar();
    });
    document.getElementById('newsDateNextMonth').addEventListener('click', function () {
      viewStart = new Date(viewStart.getTime() + monthLength(viewStart) * DAY);
      renderCalendar();
    });
    document.getElementById('newsDateToday').addEventListener('click', function () {
      commitDate(tehranToday(), true);
    });
    picker.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') hideCalendar();
    });
  }

  function getGregorianValue() {
    var date = validateVisibleValue(true);
    return date ? toIsoDate(date) : '';
  }

  function setFromStored(value) {
    if (!input || !hiddenInput) return false;
    var text = String(value || '').trim();
    if (!text) {
      clear();
      return true;
    }
    var date = parseStoredDate(text);
    if (!date) {
      input.value = text;
      hiddenInput.value = '';
      setError('تاریخ ذخیره‌شده قابل تبدیل نیست؛ لطفاً آن را اصلاح کنید.');
      return false;
    }
    commitDate(date, true);
    return true;
  }

  function clear() {
    if (!input || !hiddenInput) return;
    input.value = '';
    hiddenInput.value = '';
    selectedDate = null;
    viewStart = startOfMonth(tehranToday());
    setError('');
    hideCalendar();
  }

  var api = {
    toGregorian: function (value) {
      var date = parseJalaliDate(value);
      return date ? toIsoDate(date) : '';
    },
    formatStoredDate: formatStoredDate,
    parseStoredDate: function (value) {
      var date = parseStoredDate(value);
      return date ? toIsoDate(date) : '';
    },
    getGregorianValue: getGregorianValue,
    setFromStored: setFromStored,
    clear: clear
  };

  root.PanelShamsiDate = api;
  if (typeof document !== 'undefined') initialize();
})(typeof window !== 'undefined' ? window : globalThis);
