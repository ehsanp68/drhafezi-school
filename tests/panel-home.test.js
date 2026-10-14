const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const script = fs.readFileSync(path.join(__dirname, '../static/panel/dashboard-home.js'), 'utf8');

test('panel home shows the calendar first, then storage space, content status and visit statistics', () => {
  const html = fs.readFileSync(path.join(__dirname, '../static/panel/index.html'), 'utf8');
  const start = html.indexOf('<section id="homeWelcome"');
  const end = html.indexOf('<div id="newsSection"', start);
  assert.ok(start >= 0 && end > start, 'the panel home must precede the news editor');
  const home = html.slice(start, end);
  const sections = [...home.matchAll(/<section class="([^"]+)"/g)].map(match => match[1]);

  assert.deepEqual(sections, ['home-calendar', 'home-clock', 'home-live home-storage', 'home-live', 'home-live home-visits']);
  const storageStart = home.indexOf('home-live home-storage');
  const calendarEnd = home.indexOf('</section>', home.indexOf('home-clock'));
  assert.ok(storageStart > calendarEnd, 'the storage section must sit right below the calendar widgets');
  for (const id of ['panelCalendarTitle', 'panelCalendarDays', 'panelClock', 'panelToday', 'homeStorageTitle', 'homeLiveTitle', 'homeVisitsTitle']) {
    assert.equal([...html.matchAll(new RegExp('id="' + id + '"', 'g'))].length, 1, id + ' must remain unique');
  }
  for (const id of ['storageBar', 'storageBarFill', 'storagePercent', 'storageFreeLabel', 'storageStatTotal', 'storageStatUsed', 'storageStatFree', 'storageStatUploads', 'storagePartContent', 'storagePartOther', 'storageWarning', 'homeStorageError', 'storageLargest', 'storageNote', 'storageUpdated', 'storageRefresh']) {
    assert.equal([...html.matchAll(new RegExp('id="' + id + '"', 'g'))].length, 1, id + ' must remain unique');
  }
  assert.match(html, /<script src="\/panel\/storage-stats\.js" defer><\/script>/);
});

function loadAt(iso) {
  let now = new Date(iso);
  let tick;
  class TestDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now.getTime(); }
  }
  const elements = {};
  const element = () => ({
    children: [],
    attributes: {},
    appendChild(child) { this.children.push(child); },
    replaceChildren(child) { this.children = child.children; },
    setAttribute(key, value) { this.attributes[key] = value; },
    addEventListener(event, callback) { this[event] = callback; }
  });
  const document = {
    getElementById(id) { return elements[id] ||= element(); },
    createElement: element,
    createDocumentFragment: element
  };
  vm.runInNewContext(script, { Date: TestDate, Intl, document, setInterval(callback) { tick = callback; } });
  return {
    elements,
    setTime(iso) { now = new Date(iso); tick(); },
    days() { return elements.panelCalendarDays.children.flatMap(row => row.children); },
    click(id) { elements[id].click(); }
  };
}

test('calendar starts on Saturday, marks Tehran today and shows a live Persian clock', () => {
  const page = loadAt('2026-10-12T12:00:00Z');
  assert.equal(page.elements.panelCalendarTitle.textContent, 'مهر ۱۴۰۵');
  assert.match(page.elements.panelToday.textContent, /دوشنبه ۲۰ مهر ۱۴۰۵/);
  assert.match(page.elements.panelClock.textContent, /۱۵:۳۰:۰۰/);
  const today = page.days().find(cell => cell.attributes['aria-current'] === 'date');
  assert.equal(today.children[0].textContent, '۲۰');
  assert.equal(page.days().length % 7, 0);
});

test('navigation handles 29- and 30-day Esfand and returning to today', () => {
  const page = loadAt('2025-03-20T12:00:00Z'); // 30 Esfand in leap year 1403
  assert.equal(page.elements.panelCalendarTitle.textContent, 'اسفند ۱۴۰۳');
  assert.equal(page.days().filter(cell => cell.children.length).length, 30);
  page.click('panelCalendarNext');
  assert.equal(page.elements.panelCalendarTitle.textContent, 'فروردین ۱۴۰۴');
  assert.equal(page.days().filter(cell => cell.children.length).length, 31);
  page.click('panelCalendarPrev');
  page.click('panelCalendarPrev');
  assert.equal(page.elements.panelCalendarTitle.textContent, 'بهمن ۱۴۰۳');
  page.click('panelCalendarToday');
  assert.equal(page.elements.panelCalendarTitle.textContent, 'اسفند ۱۴۰۳');
  const nonLeap = loadAt('2024-03-19T12:00:00Z');
  assert.equal(nonLeap.days().filter(cell => cell.children.length).length, 29);
});

test('calendar and clock follow midnight in Tehran, not the device timezone', () => {
  const page = loadAt('2026-10-12T20:29:00Z'); // 23:59 in Tehran
  assert.equal(page.elements.panelToday.dateTime, '2026-10-12');
  page.setTime('2026-10-12T20:31:00Z'); // 00:01 on the next day in Tehran
  assert.equal(page.elements.panelToday.dateTime, '2026-10-13');
  assert.match(page.elements.panelClock.textContent, /۰۰:۰۱:۰۰/);
  assert.equal(page.days().find(cell => cell.attributes['aria-current'] === 'date').children[0].textContent, '۲۱');
});
