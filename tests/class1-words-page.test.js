const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const wordsHtml = fs.readFileSync(path.join(root, 'static/class1/words.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'static/class1/assets/js/app.js'), 'utf8');
const introMessage = 'دانش اموز عزیز ممکنه همه کلمه هایی که توی این صفحه میبینی رو هنوز نتونی بخونی چون هنوز به درس اون کلمه نرسیدی';

function extractInitWords() {
  const match = appSource.match(/function initWords\(\) \{[\s\S]*?\n\}\n\n\/\* ---------- ۶\) صفحه‌ی جمله‌ها/);
  assert.ok(match, 'initWords should exist');
  return match[0].replace(/\n\n\/\* ---------- ۶\) صفحه‌ی جمله‌ها[\s\S]*$/, '');
}

test('the words page opens the requested reminder and provides its acknowledgement button', () => {
  const initWords = extractInitWords();
  const notices = [];
  const context = vm.createContext({
    showLockedPracticeNotice(...args) { notices.push(args); },
    $(selector) { return null; },
    WORD_SETS: []
  });
  vm.runInContext(`${initWords}\ninitWords();`, context, { filename: 'app.js' });

  assert.deepEqual(JSON.parse(JSON.stringify(notices)), [[false, {
    title: 'یادآوری',
    message: introMessage,
    buttonText: 'متوجه ام'
  }]]);
  assert.match(wordsHtml, /app\.js\?v=class1-words-intro-1-lalezar-confirm/);
});

test('the words-page reminder acknowledgement button uses Lalezar', () => {
  const stylesheet = fs.readFileSync(path.join(root, 'static/class1/assets/css/style.css'), 'utf8');
  const selector = 'body[data-page="words"] .locked-practice-card__button {';
  const start = stylesheet.indexOf(selector);
  const end = stylesheet.indexOf('}', start);
  const buttonRule = stylesheet.slice(start, end);

  assert.ok(start >= 0 && end > start, 'the acknowledgement button should have a words-page font override');
  assert.ok(buttonRule.includes('font-family: var(--font-site-ui);'));
  assert.match(wordsHtml, /<body data-page="words">/);
});

test('the automatic-read control and behavior are removed while manual reading stays available', () => {
  assert.doesNotMatch(wordsHtml, /toggleAutoSpeak|خواندن خودکار/);
  assert.match(wordsHtml, /id="speakWord"[^>]*>🔊 بلند بخوان<\/button>/);
  assert.doesNotMatch(appSource, /autoSpeak|toggleAutoSpeak/);
  assert.doesNotMatch(extractInitWords(), /speak\(word,\s*0\.75\)/);
});
