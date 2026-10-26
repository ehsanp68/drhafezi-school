// تست واقعی CSS پنل روبینو — بدون مرورگر و بدون کتابخانه
//
// چرا این تست لازم است؟ قاعدهٔ `[hidden]` در stylesheet پیش‌فرض مرورگر
// (`display: none`) نسبت به قاعده‌های نویسنده اولویت کمتری دارد. اگر جایی
// `.app { display: grid }` یا `.modal { display: grid }` بنویسیم، صفت hidden
// خنثی می‌شود؛ نتیجه: در بار اول هم پنجرهٔ «نظرات» و هم کل پنل روی صفحهٔ ورود
// دیده می‌شوند. این تست یک «موتور کوچک آبشار CSS» را روی فایل واقعی
// `static/rubino/panel.css` و مارک‌آپ واقعی `layouts/rubino/list.html`
// اجرا می‌کند و مقدار نهایی display هر عنصر را حساب می‌کند.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const PANEL_CSS = read('static/rubino/panel.css');
const PANEL_HTML = read('layouts/rubino/list.html');

// ─────────────────────────────────────────────────────────────────────────────
// ۱) خواندن CSS: قاعده‌ها، media queryها و declarationها
// ─────────────────────────────────────────────────────────────────────────────
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

// جدا کردن با یک جداکننده، بدون شکستن پرانتزها/براکت‌ها/رشته‌ها
function splitTopLevel(text, separator) {
  const parts = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote && text[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (ch === separator && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((s) => s.trim()).filter(Boolean);
}

function splitFirstColon(text) {
  let depth = 0;
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote && text[i - 1] !== '\\') quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ':' && depth === 0) return [text.slice(0, i), text.slice(i + 1)];
  }
  return [text, ''];
}

// بدنهٔ یک بلوک را از روی آکولاد باز برمی‌گرداند
function readBlock(src, openBrace) {
  let depth = 0;
  for (let i = openBrace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return { body: src.slice(openBrace + 1, i), end: i };
    }
  }
  return { body: src.slice(openBrace + 1), end: src.length };
}

function parseDeclarations(body) {
  const declarations = [];
  for (const chunk of splitTopLevel(body, ';')) {
    const [rawProp, rawValue] = splitFirstColon(chunk);
    const property = rawProp.trim().toLowerCase();
    if (!property) continue;
    let value = rawValue.trim();
    const important = /!\s*important\s*$/i.test(value);
    if (important) value = value.replace(/!\s*important\s*$/i, '').trim();
    declarations.push({ property, value, important });
  }
  return declarations;
}

function parseStylesheet(css) {
  const rules = [];
  collectRules(stripComments(css), [], rules);
  return rules;
}

function collectRules(src, media, rules) {
  let i = 0;
  while (i < src.length) {
    const brace = src.indexOf('{', i);
    if (brace === -1) break;
    const semicolon = src.indexOf(';', i);
    if (semicolon !== -1 && semicolon < brace) {
      // at-rule بدون بلوک مثل @import
      i = semicolon + 1;
      continue;
    }
    const prelude = src.slice(i, brace).trim();
    const { body, end } = readBlock(src, brace);
    i = end + 1;
    if (!prelude) continue;

    if (/^@media\b/i.test(prelude)) {
      collectRules(body, media.concat(prelude.replace(/^@media\b/i, '').trim()), rules);
    } else if (/^@supports\b/i.test(prelude)) {
      collectRules(body, media, rules);
    } else if (prelude.startsWith('@')) {
      // @keyframes / @font-face / @page … روی display اثر ندارند
      continue;
    } else {
      rules.push({
        order: rules.length,
        media,
        selectors: splitTopLevel(prelude, ',').map(parseComplexSelector),
        declarations: parseDeclarations(body),
      });
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// ۲) خواندن انتخابگرها و محاسبهٔ specificity
// ─────────────────────────────────────────────────────────────────────────────
function parseComplexSelector(selector) {
  const parts = [];
  let i = 0;
  let combinator = null;

  while (i < selector.length) {
    let sawSpace = false;
    while (i < selector.length && /\s/.test(selector[i])) {
      sawSpace = true;
      i++;
    }
    if (i >= selector.length) break;
    if (sawSpace && parts.length && !combinator) combinator = ' ';
    if ('>+~'.includes(selector[i])) {
      combinator = selector[i];
      i++;
      continue;
    }

    const start = i;
    let depth = 0;
    while (i < selector.length) {
      const ch = selector[i];
      if (ch === '(' || ch === '[') depth++;
      else if (ch === ')' || ch === ']') depth--;
      else if (depth === 0 && (/\s/.test(ch) || '>+~'.includes(ch))) break;
      i++;
    }
    parts.push({
      combinator: parts.length ? combinator || ' ' : null,
      compound: parseCompound(selector.slice(start, i)),
    });
    combinator = null;
  }
  return parts;
}

function parseCompound(text) {
  const simple = [];
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    let m;
    if (rest[0] === '*') {
      i++;
      continue;
    }
    if ((m = /^([a-zA-Z][\w-]*)/.exec(rest))) {
      simple.push({ type: 'tag', name: m[1].toLowerCase() });
      i += m[0].length;
      continue;
    }
    if ((m = /^#([\w-]+)/.exec(rest))) {
      simple.push({ type: 'id', name: m[1] });
      i += m[0].length;
      continue;
    }
    if ((m = /^\.([\w-]+)/.exec(rest))) {
      simple.push({ type: 'class', name: m[1] });
      i += m[0].length;
      continue;
    }
    if (rest[0] === '[') {
      const close = rest.indexOf(']');
      if (close === -1) break;
      const inside = rest.slice(1, close).trim();
      const am = /^([^\s~|^$*=]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s]+)))?$/.exec(inside);
      if (am) {
        simple.push({
          type: 'attr',
          name: am[1].toLowerCase(),
          op: am[2] || null,
          value: am[3] !== undefined ? am[3] : am[4] !== undefined ? am[4] : am[5] !== undefined ? am[5] : '',
        });
      }
      i += close + 1;
      continue;
    }
    if (rest[0] === ':') {
      const pm = /^:([\w-]+)/.exec(rest);
      if (!pm) {
        i++;
        continue;
      }
      let name = pm[1].toLowerCase();
      let arg = null;
      i += pm[0].length;
      if (text[i] === '(') {
        let depth = 0;
        const start = i;
        for (; i < text.length; i++) {
          if (text[i] === '(') depth++;
          else if (text[i] === ')') {
            depth--;
            if (depth === 0) {
              i++;
              break;
            }
          }
        }
        arg = text.slice(start + 1, i - 1);
      }
      // :before/:after در این فایل نیستند؛ اگر بودند مثل pseudo-element حساب می‌شدند
      simple.push({ type: 'pseudo', name, arg });
      continue;
    }
    i++;
  }
  return { simple };
}

function specificity(compound) {
  let ids = 0;
  let classes = 0;
  let tags = 0;
  for (const simple of compound.simple) {
    if (simple.type === 'id') ids++;
    else if (simple.type === 'class' || simple.type === 'attr') classes++;
    else if (simple.type === 'tag') tags++;
    else if (simple.type === 'pseudo') {
      if (simple.name === 'not' && simple.arg) {
        const inner = specificity(parseCompound(simple.arg.trim()));
        ids += inner[0];
        classes += inner[1];
        tags += inner[2];
      } else if (simple.name === 'before' || simple.name === 'after') {
        tags++;
      } else {
        classes++;
      }
    }
  }
  return [ids, classes, tags];
}

function compareSpecificity(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// ۳) ساخت DOM ساده از HTML واقعی صفحه (تگ، id، class و attributeها)
// ─────────────────────────────────────────────────────────────────────────────
const VOID_ELEMENTS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta',
  'param', 'source', 'track', 'wbr', 'path', 'circle', 'rect', 'line', 'polyline',
  'polygon', 'ellipse', 'stop', 'use',
]);

function decodeEntities(value) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseAttributes(text) {
  const attrs = {};
  const re = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(text))) {
    const name = m[1].toLowerCase();
    const value = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '';
    attrs[name] = decodeEntities(value);
  }
  return attrs;
}

function parseHtml(html) {
  const document = makeElement('#document', {}, null);
  const stack = [document];
  const tagRe = /<!--[\s\S]*?-->|<![^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  let m;
  while ((m = tagRe.exec(html))) {
    if (m[0].startsWith('<!')) continue;
    if (m[1]) {
      const name = m[1].toLowerCase();
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === name) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const tag = m[2].toLowerCase();
    const attrs = parseAttributes(m[3] || '');
    const selfClosing = m[4] === '/';
    const el = makeElement(tag, attrs, stack[stack.length - 1]);
    stack[stack.length - 1].children.push(el);
    if (!selfClosing && !VOID_ELEMENTS.has(tag)) stack.push(el);
  }
  return document;
}

function makeElement(tag, attrs, parent) {
  const classes = attrs.class ? attrs.class.split(/\s+/).filter(Boolean) : [];
  const el = {
    tag,
    attrs,
    parent,
    children: [],
    id: attrs.id || '',
    classes,
  };
  if (parent) {
    el.index = parent.children.length;
    parent.children.push(el);
  }
  return el;
}

function* walk(node) {
  for (const child of node.children) {
    yield child;
    yield* walk(child);
  }
}

function findById(document, id) {
  for (const el of walk(document)) if (el.id === id) return el;
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// ۴) تطبیق selector با عنصر
// ─────────────────────────────────────────────────────────────────────────────
function attributeMatches(el, simple) {
  if (!(simple.name in el.attrs)) return false;
  if (!simple.op) return true;
  const actual = el.attrs[simple.name];
  const expected = simple.value;
  switch (simple.op) {
    case '=':
      return actual === expected;
    case '~=':
      return actual.split(/\s+/).includes(expected);
    case '|=':
      return actual === expected || actual.startsWith(expected + '-');
    case '^=':
      return actual.startsWith(expected);
    case '$=':
      return actual.endsWith(expected);
    case '*=':
      return actual.includes(expected);
    default:
      return false;
  }
}

function nthChildMatches(el, arg) {
  if (!el.parent) return false;
  const position = el.index + 1;
  const expr = String(arg).replace(/\s+/g, '').toLowerCase();
  if (expr === 'odd') return position % 2 === 1;
  if (expr === 'even') return position % 2 === 0;
  let m = /^([+-]?\d+)$/.exec(expr);
  if (m) return position === Number(m[1]);
  m = /^([+-]?\d*)n([+-]\d+)?$/.exec(expr);
  if (m) {
    const a = m[1] === '' || m[1] === '+' ? 1 : m[1] === '-' ? -1 : Number(m[1]);
    const b = m[2] ? Number(m[2]) : 0;
    const n = (position - b) / a;
    return Number.isInteger(n) && n >= 0;
  }
  return false;
}

function pseudoMatches(el, simple) {
  switch (simple.name) {
    case 'root':
      return el.tag === 'html';
    case 'first-child':
      return Boolean(el.parent) && el.parent.children[0] === el;
    case 'last-child':
      return Boolean(el.parent) && el.parent.children[el.parent.children.length - 1] === el;
    case 'only-child':
      return Boolean(el.parent) && el.parent.children.length === 1;
    case 'nth-child':
      return nthChildMatches(el, simple.arg);
    case 'not':
      return !matchesCompound(el, parseCompound(simple.arg || ''));
    default:
      // حالت‌هایی مثل :hover، :focus، :disabled در بار اول فعال نیستند
      return false;
  }
}

function matchesCompound(el, compound) {
  return compound.simple.every((simple) => {
    if (simple.type === 'tag') return el.tag === simple.name;
    if (simple.type === 'id') return el.id === simple.name;
    if (simple.type === 'class') return el.classes.includes(simple.name);
    if (simple.type === 'attr') return attributeMatches(el, simple);
    if (simple.type === 'pseudo') return pseudoMatches(el, simple);
    return false;
  });
}

function matchesSelector(el, parts) {
  let index = parts.length - 1;
  if (index < 0 || !matchesCompound(el, parts[index].compound)) return false;
  index--;
  while (index >= 0) {
    const combinator = parts[index + 1].combinator;
    const compound = parts[index].compound;
    if (combinator === '>') {
      if (!el.parent || !matchesCompound(el.parent, compound)) return false;
      el = el.parent;
    } else if (combinator === '+') {
      if (!el.parent || el.index === 0) return false;
      const previous = el.parent.children[el.index - 1];
      if (!matchesCompound(previous, compound)) return false;
      el = previous;
    } else if (combinator === '~') {
      if (!el.parent) return false;
      let found = false;
      for (let i = el.index - 1; i >= 0; i--) {
        if (matchesCompound(el.parent.children[i], compound)) {
          found = true;
          el = el.parent.children[i];
          break;
        }
      }
      if (!found) return false;
    } else {
      let ancestor = el.parent;
      while (ancestor && !matchesCompound(ancestor, compound)) ancestor = ancestor.parent;
      if (!ancestor) return false;
      el = ancestor;
    }
    index--;
  }
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// ۵) مقدار نهایی display با آبشار واقعی CSS
//    (origin → importance → specificity → ترتیب قاعده‌ها)
// ─────────────────────────────────────────────────────────────────────────────
const DEFAULT_DISPLAY = {
  html: 'block', body: 'block', div: 'block', section: 'block', main: 'block',
  header: 'block', footer: 'block', nav: 'block', aside: 'block', article: 'block',
  form: 'block', fieldset: 'block', figure: 'block', p: 'block', h1: 'block',
  h2: 'block', h3: 'block', h4: 'block', h5: 'block', h6: 'block', ul: 'block',
  ol: 'block', li: 'list-item', dl: 'block', dt: 'block', dd: 'block',
  details: 'block', summary: 'list-item', span: 'inline', a: 'inline',
  strong: 'inline', b: 'inline', em: 'inline', i: 'inline', small: 'inline',
  label: 'inline', code: 'inline', button: 'inline-block', input: 'inline-block',
  select: 'inline-block', textarea: 'inline-block', img: 'inline', svg: 'inline',
};

// مقدار اولیهٔ display از stylesheet خود مرورگر (UA) می‌آید
function userAgentDisplay(el) {
  if ('hidden' in el.attrs) return { value: 'none', important: false, origin: 0, specificity: [0, 1, 0], order: -1 };
  return { value: DEFAULT_DISPLAY[el.tag] || 'inline', important: false, origin: 0, specificity: [0, 0, 0], order: -1 };
}

function originWeight(origin, important) {
  // normal UA = 0، normal author = 1، important author = 2، important UA = 3
  if (important) return origin === 0 ? 3 : 2;
  return origin;
}

function mediaMatches(condition, viewportWidth) {
  return condition.split(',').some((part) => {
    let ok = true;
    const maxWidth = /max-width:\s*(\d+)px/.exec(part);
    const minWidth = /min-width:\s*(\d+)px/.exec(part);
    if (maxWidth) ok = ok && viewportWidth <= Number(maxWidth[1]);
    if (minWidth) ok = ok && viewportWidth >= Number(minWidth[1]);
    return ok;
  });
}

function displayOf(el, rules, viewportWidth) {
  let best = userAgentDisplay(el);

  const wins = (candidate) => {
    const a = originWeight(candidate.origin, candidate.important);
    const b = originWeight(best.origin, best.important);
    if (a !== b) return a > b;
    const spec = compareSpecificity(candidate.specificity, best.specificity);
    if (spec !== 0) return spec > 0;
    return candidate.order >= best.order;
  };

  for (const rule of rules) {
    if (rule.media.length && !rule.media.every((m) => mediaMatches(m, viewportWidth))) continue;
    for (const selector of rule.selectors) {
      if (!matchesSelector(el, selector)) continue;
      for (const declaration of rule.declarations) {
        if (declaration.property !== 'display') continue;
        const candidate = {
          value: declaration.value,
          important: declaration.important,
          origin: 1,
          specificity: specificity(selector[selector.length - 1].compound),
          order: rule.order,
        };
        if (wins(candidate)) best = candidate;
      }
    }
  }
  return best.value;
}

// ─────────────────────────────────────────────────────────────────────────────
// ۶) آماده‌سازی صفحهٔ واقعی پنل
// ─────────────────────────────────────────────────────────────────────────────
const stylesheet = parseStylesheet(PANEL_CSS);
const document = parseHtml(PANEL_HTML);
const app = findById(document, 'app');
const modal = findById(document, 'modal');
const loginScreen = findById(document, 'loginScreen');
const loginError = findById(document, 'loginError');
const hiddenElements = [...walk(document)].filter((el) => 'hidden' in el.attrs);

const DESKTOP = 1280;
const MOBILE = 390;

test('صفحهٔ پنل، CSS واقعی خودش را load می‌کند و عناصر کلیدی را دارد', () => {
  assert.match(PANEL_HTML, /<link rel="stylesheet" href="\/rubino\/panel\.css">/);
  for (const el of [app, modal, loginScreen, loginError]) assert.ok(el, 'عنصر کلیدی در مارک‌آپ پیدا نشد');
  assert.ok(hiddenElements.length >= 10, 'همهٔ بخش‌های بسته باید صفت hidden داشته باشند');
});

test('در بار اول، پنجرهٔ مودال و پنل بسته‌اند و فقط صفحهٔ ورود دیده می‌شود', () => {
  // باگ قبلی: .modal { display: grid } و .app { display: grid } صفت hidden را
  // خنثی می‌کردند و مودال «نظرات» روی کارت ورود می‌افتاد.
  for (const width of [DESKTOP, MOBILE]) {
    assert.equal(displayOf(modal, stylesheet, width), 'none', `مودال در عرض ${width}px باید بسته باشد`);
    assert.equal(displayOf(app, stylesheet, width), 'none', `پنل در عرض ${width}px باید بسته باشد`);
    assert.equal(displayOf(loginError, stylesheet, width), 'none', 'پیام خطای ورود نباید از ابتدا دیده شود');
    assert.equal(displayOf(loginScreen, stylesheet, width), 'flex', 'صفحهٔ ورود باید تنها بخش دیده‌شده باشد');
  }
});

test('صفت hidden روی همهٔ عناصر (بنرها، ویوها، دکمه‌ها، ورودی فایل) بر display غالب است', () => {
  assert.ok(hiddenElements.some((el) => el.id === 'setupBanner'), 'بنر راه‌اندازی باید در فهرست باشد');
  assert.ok(hiddenElements.some((el) => el.id === 'setupCard'), 'کارت راه‌اندازی باید در فهرست باشد');
  assert.ok(hiddenElements.some((el) => el.classes.includes('view')), 'ویوهای بسته باید در فهرست باشند');

  for (const el of hiddenElements) {
    const label = `${el.tag}${el.id ? '#' + el.id : ''}${el.classes.length ? '.' + el.classes.join('.') : ''}`;
    for (const width of [DESKTOP, MOBILE]) {
      assert.equal(displayOf(el, stylesheet, width), 'none', `${label} با صفت hidden در عرض ${width}px دیده می‌شود`);
    }
  }
});

test('باز و بسته کردن پنل/مودال با همان روش panel.js (صفت hidden) درست کار می‌کند', () => {
  // یک DOM تازه تا تغییر حالت‌ها به تست‌های دیگر سرایت نکند
  const page = parseHtml(PANEL_HTML);
  const appEl = findById(page, 'app');
  const modalEl = findById(page, 'modal');
  const loginEl = findById(page, 'loginScreen');

  // showApp(): loginScreen.hidden = true; app.hidden = false
  delete appEl.attrs.hidden;
  loginEl.attrs.hidden = '';
  assert.equal(displayOf(appEl, stylesheet, DESKTOP), 'grid', 'بعد از ورود، پنل باید دیده شود');
  assert.equal(displayOf(loginEl, stylesheet, DESKTOP), 'none', 'بعد از ورود، صفحهٔ ورود باید پنهان شود');

  // باز کردن مودال: modal.hidden = false و بستن دوباره
  delete modalEl.attrs.hidden;
  assert.equal(displayOf(modalEl, stylesheet, DESKTOP), 'grid', 'مودال باز باید دیده شود');
  modalEl.attrs.hidden = '';
  assert.equal(displayOf(modalEl, stylesheet, DESKTOP), 'none', 'مودال بسته باید پنهان شود');

  // showLogin() هنگام خروج
  delete loginEl.attrs.hidden;
  appEl.attrs.hidden = '';
  assert.equal(displayOf(appEl, stylesheet, DESKTOP), 'none', 'بعد از خروج، پنل باید پنهان شود');
  assert.equal(displayOf(loginEl, stylesheet, DESKTOP), 'flex', 'بعد از خروج، صفحهٔ ورود باید برگردد');
});

test('موتور آبشار خودش درست است: بدون قاعدهٔ [hidden] باگ بازمی‌گردد', () => {
  // این بخش تضمین می‌کند تست «واقعاً» specificity/!important را می‌سنجد و
  // صرفاً همیشه سبز نیست. یک صفحهٔ کوچک با همان الگوی پنل:
  const page = parseHtml('<div id="app" class="app" hidden></div><div id="modal" class="modal" hidden></div>');
  const broken = parseStylesheet('.app { display: grid; } .modal { display: grid; } .app, .modal { color: #fff; }');
  const fixed = parseStylesheet('.app { display: grid; } .modal { display: grid; } [hidden] { display: none !important; }');

  const brokenApp = findById(page, 'app');
  const brokenModal = findById(page, 'modal');
  assert.equal(displayOf(brokenApp, broken, DESKTOP), 'grid', 'بدون قاعدهٔ [hidden]، پنل دیده می‌شود (همان باگ قبلی)');
  assert.equal(displayOf(brokenModal, broken, DESKTOP), 'grid', 'بدون قاعدهٔ [hidden]، مودال دیده می‌شود (همان باگ قبلی)');
  assert.equal(displayOf(brokenApp, fixed, DESKTOP), 'none');
  assert.equal(displayOf(brokenModal, fixed, DESKTOP), 'none');

  // specificity: با دو کلاس هم hidden باید برنده بماند
  const strong = parseStylesheet('.app.app { display: flex; } [hidden] { display: none !important; }');
  assert.equal(displayOf(brokenApp, strong, DESKTOP), 'none', 'important باید بر specificity بالاتر هم غالب شود');
});
