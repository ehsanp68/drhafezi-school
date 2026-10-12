const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const pickerScript = fs.readFileSync(path.join(__dirname, '../static/panel/shamsi-date.js'), 'utf8');
const newsApiSource = fs.readFileSync(path.join(__dirname, '../functions/api/news.js'), 'utf8');

function loadPicker() {
  const window = {};
  vm.runInNewContext(pickerScript, { window, Intl, Date, globalThis: window });
  return window.PanelShamsiDate;
}

function makeElement() {
  const listeners = Object.create(null);
  return {
    children: [],
    attributes: Object.create(null),
    hidden: false,
    value: '',
    textContent: '',
    className: '',
    addEventListener(name, callback) {
      (listeners[name] ||= []).push(callback);
    },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    getAttribute(name) { return this.attributes[name] || null; },
    appendChild(child) { this.children.push(child); return child; },
    replaceChildren(fragment) { this.children = fragment.children.slice(); },
    dispatch(name, extra = {}) {
      (listeners[name] || []).forEach(callback => callback({ currentTarget: this, target: this, ...extra }));
    },
    click() { this.dispatch('click'); },
    focus() { this.dispatch('focus'); }
  };
}

function loadPickerWithDom() {
  const elements = Object.create(null);
  const document = {
    getElementById(id) { return elements[id] ||= makeElement(); },
    createElement() { return makeElement(); },
    createDocumentFragment() { return makeElement(); }
  };
  elements.newsDateCalendar = makeElement();
  elements.newsDateCalendar.hidden = true;
  elements.newsDateError = makeElement();
  elements.newsDateError.hidden = true;
  const window = {};
  vm.runInNewContext(pickerScript, { window, document, Intl, Date, globalThis: window });
  return { api: window.PanelShamsiDate, elements };
}

test('Jalali dates convert to ISO, including Persian and Arabic numerals', () => {
  const picker = loadPicker();
  assert.equal(picker.toGregorian('۱۴۰۵/۰۷/۲۰'), '2026-10-12');
  assert.equal(picker.toGregorian('١٤٠٥-٠٧-٢٠'), '2026-10-12');
  assert.equal(picker.toGregorian('1403/12/30'), '2025-03-20');
  assert.equal(picker.toGregorian('1404/12/30'), '');
  assert.equal(picker.toGregorian('1405/13/01'), '');
});

test('legacy ISO and Jalali values display consistently in Persian digits', () => {
  const picker = loadPicker();
  assert.equal(picker.formatStoredDate('2026-10-12'), '۱۴۰۵/۰۷/۲۰');
  assert.equal(picker.formatStoredDate('1405-07-20'), '۱۴۰۵/۰۷/۲۰');
  assert.equal(picker.parseStoredDate('2026-10-12'), '2026-10-12');
  assert.equal(picker.parseStoredDate('۱۴۰۵/۰۷/۲۰'), '2026-10-12');
  assert.equal(picker.formatStoredDate(''), '');
});

test('manual Shamsi entry normalizes valid dates and blocks impossible dates', () => {
  const { api, elements } = loadPickerWithDom();
  const input = elements.newsDateShamsi;
  input.value = '١٤٠٥-٧-٢٠';
  input.dispatch('input');
  assert.equal(elements.newsDate.value, '2026-10-12');
  assert.equal(api.getGregorianValue(), '2026-10-12');
  assert.equal(input.value, '۱۴۰۵/۰۷/۲۰');

  input.value = '1404/12/30';
  input.dispatch('input');
  assert.equal(api.getGregorianValue(), '');
  assert.equal(elements.newsDate.value, '');
  assert.equal(elements.newsDateError.hidden, false);
});

test('calendar selection keeps a Persian display while preserving an ISO value for Hugo', () => {
  const { api, elements } = loadPickerWithDom();
  api.setFromStored('2026-10-12');
  assert.equal(elements.newsDateShamsi.value, '۱۴۰۵/۰۷/۲۰');
  assert.equal(elements.newsDate.value, '2026-10-12');

  elements.newsDateToggle.click();
  assert.equal(elements.newsDateCalendar.hidden, false);
  const dayButtons = elements.newsDateCalendarDays.children
    .flatMap(row => row.children)
    .flatMap(cell => cell.children);
  const nextDay = dayButtons.find(button => button.getAttribute('data-date') === '2026-10-13');
  assert.ok(nextDay, 'the selected month includes October 13');
  nextDay.click();

  assert.equal(elements.newsDateShamsi.value, '۱۴۰۵/۰۷/۲۱');
  assert.equal(elements.newsDate.value, '2026-10-13');
  assert.equal(elements.newsDateCalendar.hidden, true);
});

test('news API validates dates on create and update, then stores valid ISO dates', async () => {
  const executableSource = newsApiSource
    .replace(/\bexport async function\b/g, 'async function')
    .replace(/\bexport function\b/g, 'function') + '\nthis.testHandlers = { onRequestPost, onRequestPut };';
  const requests = [];
  const context = {
    Response,
    Date,
    URL,
    btoa,
    unescape,
    encodeURIComponent,
    fetch: async (url, options) => {
      requests.push({ url, options });
      return { status: 201, json: async () => ({ content: { name: 'sample.md' } }) };
    }
  };
  vm.runInNewContext(executableSource, context);
  const { onRequestPost, onRequestPut } = context.testHandlers;

  async function send(handler, date) {
    return handler({
      request: {
        url: 'https://example.test/api/news?file=sample.md',
        headers: { get: () => 'Bearer test-password' },
        json: async () => ({ date, title: 'خبر آزمایشی', content: 'متن خبر' })
      },
      env: { PANEL_PASSWORD: 'test-password', GH_TOKEN: 'test-token' }
    });
  }

  assert.equal((await send(onRequestPost, '۱۴۰۵/۰۷/۲۰')).status, 400);
  assert.equal((await send(onRequestPost, '2026-02-30')).status, 400);
  assert.equal((await send(onRequestPost, null)).status, 400);
  assert.equal((await send(onRequestPut, '۱۴۰۵/۰۷/۲۰')).status, 400);
  assert.equal(requests.length, 0, 'invalid dates must not reach GitHub');

  const response = await send(onRequestPost, '2026-10-12');
  assert.equal(response.status, 201);
  assert.equal(requests.length, 1);
  const payload = JSON.parse(requests[0].options.body);
  const frontMatter = Buffer.from(payload.content, 'base64').toString('utf8');
  assert.match(frontMatter, /date: 2026-10-12/);
});
