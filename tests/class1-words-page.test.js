const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const wordsHtml = fs.readFileSync(path.join(root, 'static/class1/words.html'), 'utf8');
const appSource = fs.readFileSync(path.join(root, 'static/class1/assets/js/app.js'), 'utf8');
const introMessage = 'عزیزم ممکنه همه کلمه هایی که توی این صفحه میبینی رو هنوز نتونی بخونی ، اشکالی نداره، چون هنوز به درس اون کلمه نرسیدی';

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
  assert.match(wordsHtml, /app\.js\?v=class1-words-intro-2-lalezar-confirm/);
});

test('the reminder acknowledgement button uses Lalezar across class-one messages', () => {
  const stylesheet = fs.readFileSync(path.join(root, 'static/class1/assets/css/style.css'), 'utf8');
  const selector = '.locked-practice-card__button {';
  const start = stylesheet.indexOf(selector);
  const end = stylesheet.indexOf('}', start);
  const buttonRule = stylesheet.slice(start, end);
  const messageRuleStart = stylesheet.indexOf('/* All class-one system notices, dialog copy, and live status messages use Lalezar. */');
  const messageRuleEnd = stylesheet.indexOf('}', messageRuleStart);
  const messageRule = stylesheet.slice(messageRuleStart, messageRuleEnd);

  assert.ok(start >= 0 && end > start, 'the acknowledgement button should have a shared style rule');
  assert.ok(buttonRule.includes('font: 800 0.96rem var(--font-site-ui);'));
  assert.ok(messageRule.includes('[role="alertdialog"] *'), 'all message-dialog text and controls should use Lalezar');
  assert.ok(!stylesheet.includes('body[data-page="words"] .locked-practice-card__button'));
  assert.match(wordsHtml, /<body data-page="words">/);
});

test('the words page uses Lalezar for its interface and larger Mj_Faraz flashcard words', () => {
  const stylesheet = fs.readFileSync(path.join(root, 'static/class1/assets/css/style.css'), 'utf8');
  const wordsFontRule = stylesheet.match(/body\[data-page="words"\]\s*\{([^}]*)\}/);
  const flashWordRule = stylesheet.match(/\.flash-word\s*\{([^}]*)\}/);
  const flashWordLiveRegionRule = stylesheet.match(/body\[data-page="words"\]\s+\.flash-word\[aria-live="polite"\]\s*\{([^}]*)\}/);

  assert.ok(wordsFontRule, 'the words page should have its own typography defaults');
  assert.match(wordsFontRule[1], /--font:\s*var\(--font-site-ui\);/);
  assert.match(wordsFontRule[1], /--font-round:\s*var\(--font-site-ui\);/);
  assert.match(stylesheet, /body\s*\{[^}]*font-family:\s*var\(--font\);/s);
  assert.ok(flashWordRule, 'the displayed practice word should have a dedicated typography rule');
  assert.match(flashWordRule[1], /font-family:\s*var\(--font-textbook\);/);
  assert.match(flashWordRule[1], /font-size:\s*clamp\(4rem,\s*15vw,\s*7rem\);/);
  assert.match(flashWordRule[1], /font-weight:\s*700;/);
  assert.ok(flashWordLiveRegionRule, 'the live-region rule must not override the flashcard textbook font');
  assert.match(flashWordLiveRegionRule[1], /font-family:\s*var\(--font-textbook\)\s*!important;/);
  assert.ok(stylesheet.indexOf('body[data-page="words"] .flash-word[aria-live="polite"]') > stylesheet.indexOf('[aria-live="polite"]'), 'the scoped textbook-font override should follow the global live-message rule');
  assert.ok(wordsHtml.includes('-flash-word-live-region-override-1'), 'the words stylesheet URL should bust the previous cache');
  assert.ok(wordsHtml.includes('href="words.html" aria-current="page">کلمه‌ها'), 'the menu should show the words page as current');
});

test('the automatic-read control and behavior are removed while manual reading stays available', () => {
  assert.doesNotMatch(wordsHtml, /toggleAutoSpeak|خواندن خودکار/);
  assert.match(wordsHtml, /id="speakWord"[^>]*>🔊 بلند بخوان<\/button>/);
  assert.doesNotMatch(appSource, /autoSpeak|toggleAutoSpeak/);
  assert.doesNotMatch(extractInitWords(), /speak\(word,\s*0\.75\)/);
});
