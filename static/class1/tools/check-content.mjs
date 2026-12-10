/* =========================================================
   بررسی محتوای درس‌ها  |  class1/tools/check-content.mjs
   ---------------------------------------------------------
   مطمئن می‌شود کلمه‌ها، جمله‌ها و متن‌های هر درس فقط از
   نشانه‌هایی ساخته شده‌اند که تا همان درس آموزش داده می‌شوند.

   اجرا (از پوشه‌ی class1):
       node tools/check-content.mjs
   ========================================================= */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = fs.readFileSync(path.join(ROOT, "assets/js/lessons.js"), "utf8");
const { LESSONS, NEGAREH } = new Function(`${src}\nreturn { LESSONS, NEGAREH };`)();

/* نشانه‌های تازه‌ی هر درس، به ترتیب کتاب */
const ORDER = {
  1: ["آ", "ا", "ب"], 2: ["د"], 3: ["م", "س"], 4: ["و", "ت"],
  5: ["ر", "ن"], 6: ["ی", "ز"], 7: ["ه", "ش"], 8: [],
  9: ["ک"], 10: ["پ", "گ"], 11: ["ف", "خ"], 12: ["ق", "ل"],
  13: ["ج"], 14: ["چ"], 15: ["ژ"], 16: [],
  17: ["ص", "ذ"], 18: ["ع", "ث"], 19: ["ح"],
  20: ["ض", "ط"], 21: ["غ"], 22: ["ظ"]
};

/* فاصله، نقطه‌گذاری، نیم‌فاصله، اعراب و تشدید نادیده گرفته می‌شوند */
const IGNORE = /[\s.,،؛:!؟?«»ـ‌‏‎"'\u064B-\u0652\u0670\u0653-\u0655]/g;

const taught = new Set();
let checked = 0;
let problems = 0;

for (let n = 1; n <= 22; n++) {
  (ORDER[n] || []).forEach((l) => taught.add(l));

  const lesson = LESSONS.find((l) => l.n === n);
  if (!lesson) {
    console.error(`✗ درس ${n} تعریف نشده است`);
    problems++;
    continue;
  }

  const items = [
    ...lesson.words.map((w) => ["کلمه", w]),
    ...(lesson.sentences || []).map((s) => ["جمله", s]),
    ...(lesson.text ? [["متن", lesson.text]] : [])
  ];

  const bad = [];
  for (const [kind, str] of items) {
    checked++;
    const offending = [...new Set([...str.replace(IGNORE, "")].filter((ch) => !taught.has(ch)))];
    if (offending.length) bad.push(`${kind}: «${str}» ← ${offending.join(" ")}`);
  }

  if (bad.length) {
    problems += bad.length;
    console.log(`\nدرس ${n} (${lesson.title}) — نشانه‌های مجاز: ${[...taught].join(" ")}`);
    bad.forEach((b) => console.log("   ✗ " + b));
  }
}

const words = LESSONS.reduce((s, l) => s + l.words.length, 0);
const sentences = LESSONS.reduce((s, l) => s + (l.sentences || []).length, 0);
const texts = LESSONS.filter((l) => l.text).length;

console.log(`\n${LESSONS.length} درس · ${NEGAREH.length} نگاره · ${words} کلمه · ${sentences} جمله · ${texts} متن کوتاه`);
console.log(`${checked} مورد بررسی شد — ${problems === 0 ? "✅ ایرادی نیست" : `✗ ${problems} ایراد`}`);
process.exit(problems === 0 ? 0 : 1);
