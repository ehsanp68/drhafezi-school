/* ساعت زنده و تقویم جلالی پنل، بدون نیاز به کتابخانه یا سرویس خارجی */
(function () {
  'use strict';

  var ZONE = 'Asia/Tehran';
  var DAY = 24 * 60 * 60 * 1000;
  var persianDate = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    timeZone: ZONE, year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'
  });
  var persianParts = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    timeZone: ZONE, year: 'numeric', month: 'numeric', day: 'numeric', numberingSystem: 'latn'
  });
  var gregorianParts = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONE, year: 'numeric', month: 'numeric', day: 'numeric'
  });
  var clockFormat = new Intl.DateTimeFormat('fa-IR', {
    timeZone: ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  });
  var persianNumber = new Intl.NumberFormat('fa-IR', { useGrouping: false });
  var viewStart; // روز اول ماه در حال نمایش، به صورت تاریخ میلادی در نیمروز UTC
  var currentDay;

  function parts(formatter, date) {
    var result = {};
    formatter.formatToParts(date).forEach(function (part) { result[part.type] = part.value; });
    return result;
  }

  // نیمروز UTC برای این تاریخ در تهران نیز همان روز است؛ در نتیجه تغییر ساعت تابستانی
  // یا منطقه زمانی دستگاه کاربر، شمارش روزهای تقویم را جابه‌جا نمی‌کند.
  function dayInTehran(date) {
    var p = parts(gregorianParts, date);
    return new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), 12));
  }

  function jalali(date) {
    var p = parts(persianParts, date);
    return { year: Number(p.year), month: Number(p.month), day: Number(p.day) };
  }

  function startOfMonth(date) {
    var day = jalali(date).day;
    return new Date(date.getTime() - (day - 1) * DAY);
  }

  function monthLength(start) {
    var month = jalali(start);
    // ماه‌های جلالی ۲۹ تا ۳۱ روز دارند؛ با خود Intl کبیسه هم درست محاسبه می‌شود.
    for (var count = 29; count <= 31; count++) {
      var next = jalali(new Date(start.getTime() + count * DAY));
      if (next.month !== month.month || next.year !== month.year) return count;
    }
    return 31;
  }

  function renderCalendar() {
    var month = jalali(viewStart);
    var count = monthLength(viewStart);
    var offset = (viewStart.getUTCDay() + 1) % 7; // شنبه، اولین ستون
    var title = parts(persianDate, viewStart).month + ' ' + persianNumber.format(month.year);
    document.getElementById('panelCalendarTitle').textContent = title;

    var body = document.getElementById('panelCalendarDays');
    var rows = document.createDocumentFragment();
    var total = Math.ceil((offset + count) / 7) * 7;
    for (var i = 0; i < total; i += 7) {
      var row = document.createElement('tr');
      for (var col = 0; col < 7; col++) {
        var index = i + col;
        var cell = document.createElement('td');
        var number = index - offset + 1;
        if (number >= 1 && number <= count) {
          var displayedDate = new Date(viewStart.getTime() + (number - 1) * DAY);
          var text = document.createElement('span');
          text.textContent = persianNumber.format(number);
          cell.appendChild(text);
          if (displayedDate.getTime() === currentDay.getTime()) {
            cell.className = 'is-today';
            cell.setAttribute('aria-current', 'date');
            cell.setAttribute('aria-label', 'امروز، ' + persianNumber.format(number) + ' ' + parts(persianDate, displayedDate).month);
          }
        }
        row.appendChild(cell);
      }
      rows.appendChild(row);
    }
    body.replaceChildren(rows);
  }

  function refresh() {
    var now = new Date();
    var today = dayInTehran(now);
    var clock = document.getElementById('panelClock');
    clock.textContent = clockFormat.format(now);
    clock.dateTime = now.toISOString();

    if (!currentDay || today.getTime() !== currentDay.getTime()) {
      var previousMonth = currentDay && jalali(currentDay);
      var wasViewingCurrentMonth = previousMonth && viewStart &&
        jalali(viewStart).month === previousMonth.month && jalali(viewStart).year === previousMonth.year;
      currentDay = today;
      var newMonth = jalali(today);
      if (!viewStart || (wasViewingCurrentMonth &&
          (newMonth.month !== previousMonth.month || newMonth.year !== previousMonth.year))) {
        viewStart = startOfMonth(today);
      }
      renderCalendar();
    }
    var date = document.getElementById('panelToday');
    var dateParts = parts(persianDate, now);
    date.textContent = dateParts.weekday + ' ' + dateParts.day + ' ' + dateParts.month + ' ' + dateParts.year;
    date.dateTime = currentDay.toISOString().slice(0, 10);
  }

  document.getElementById('panelCalendarPrev').addEventListener('click', function () {
    viewStart = startOfMonth(new Date(viewStart.getTime() - DAY));
    renderCalendar();
  });
  document.getElementById('panelCalendarNext').addEventListener('click', function () {
    viewStart = new Date(viewStart.getTime() + monthLength(viewStart) * DAY);
    renderCalendar();
  });
  document.getElementById('panelCalendarToday').addEventListener('click', function () {
    currentDay = dayInTehran(new Date());
    viewStart = startOfMonth(currentDay);
    renderCalendar();
    refresh();
  });

  refresh();
  setInterval(refresh, 1000);
})();
