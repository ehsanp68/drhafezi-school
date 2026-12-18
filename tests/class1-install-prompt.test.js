const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const class1 = path.join(root, 'static/class1');
const installSource = fs.readFileSync(path.join(class1, 'assets/js/install-prompt.js'), 'utf8');
const installedKey = 'drhafezi.class1.installPromptChoice.v1';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem(key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem(key, value) { data[key] = String(value); }
  };
}

function createElement(tag) {
  const listeners = {};
  const closeButtons = tag === 'dialog' ? [createElement('button'), createElement('button')] : [];
  return {
    tagName: tag,
    type: '',
    id: '',
    className: '',
    attributes: {},
    dataset: {},
    children: [],
    hidden: false,
    disabled: false,
    open: false,
    textContent: '',
    innerHTML: '',
    focusCalls: 0,
    addEventListener(type, callback) { (listeners[type] ||= []).push(callback); },
    async dispatch(type, event = {}) {
      return Promise.all((listeners[type] || []).map(callback => callback(event)));
    },
    appendChild(element) { this.children.push(element); return element; },
    querySelector(selector) { return selector === '[data-exit-guide-close]' ? closeButtons[0] || null : null; },
    querySelectorAll(selector) { return selector === '[data-exit-guide-close]' ? closeButtons : []; },
    showModal() { this.open = true; this.attributes.open = ''; },
    close() { this.open = false; delete this.attributes.open; },
    setAttribute(name, value) {
      this.attributes[name] = String(value);
      if (name === 'open') this.open = true;
    },
    getAttribute(name) { return this.attributes[name] ?? null; },
    removeAttribute(name) {
      delete this.attributes[name];
      if (name === 'open') this.open = false;
    },
    focus() { this.focusCalls += 1; },
    get listeners() { return listeners; }
  };
}

function createHeader() {
  const brand = createElement('a');
  brand.className = 'brand';
  const navToggle = createElement('button');
  navToggle.className = 'nav-toggle';
  const nav = createElement('nav');
  nav.className = 'nav';
  const header = {
    children: [brand, navToggle, nav],
    querySelector(selector) {
      if (selector === '[data-pwa-exit]') return this.children.find(child => child.attributes['data-pwa-exit'] !== undefined) || null;
      return this.children.find(child => `.${child.className}` === selector) || null;
    },
    insertBefore(element, reference) {
      const index = this.children.indexOf(reference);
      if (index < 0) this.children.push(element);
      else this.children.splice(index, 0, element);
      return element;
    },
    appendChild(element) { this.children.push(element); return element; }
  };
  return header;
}

function loadInstallScript(options = {}) {
  const localStorage = options.localStorage || memoryStorage();
  const windowListeners = {};
  const createdTags = [];
  const header = createHeader();
  const homeInstallButton = options.homepage ? createElement('button') : null;
  const installHelp = options.homepage ? createElement('p') : null;
  if (homeInstallButton) homeInstallButton.setAttribute('aria-expanded', 'false');
  if (installHelp) installHelp.hidden = true;
  const body = createElement('body');
  const document = {
    readyState: 'complete',
    body,
    createElement(tag) { createdTags.push(tag); return createElement(tag); },
    querySelector(selector) {
      if (selector === '.header-inner') return header;
      if (selector === '[data-install-app]') return homeInstallButton;
      if (selector === '#installAppHelp') return installHelp;
      if (selector === '[data-pwa-exit-guide]') return body.children.find(child => child.attributes['data-pwa-exit-guide'] !== undefined) || null;
      return null;
    },
    addEventListener() {}
  };
  const window = {
    localStorage,
    closed: false,
    closeCalls: 0,
    close() {
      this.closeCalls += 1;
      if (options.closeAllowed) this.closed = true;
    },
    setTimeout(callback) { callback(); return 1; },
    addEventListener(type, callback) { (windowListeners[type] ||= []).push(callback); },
    matchMedia(query) { return { matches: query.includes(`display-mode: ${options.displayMode || 'standalone'}`) && Boolean(options.standalone) }; }
  };
  const navigator = {
    userAgent: options.userAgent || '',
    maxTouchPoints: options.maxTouchPoints || 0,
    standalone: Boolean(options.appleStandalone)
  };

  vm.runInNewContext(installSource, { window, document, navigator }, { filename: 'install-prompt.js' });

  return {
    window,
    document,
    localStorage,
    windowListeners,
    createdTags,
    header,
    homeInstallButton,
    installHelp,
    exitButton: header.querySelector('[data-pwa-exit]'),
    get exitGuide() { return document.querySelector('[data-pwa-exit-guide]'); },
    async fire(type, event = {}) {
      return Promise.all((windowListeners[type] || []).map(callback => callback(event)));
    }
  };
}

test('the class-one manifest keeps the standalone app name and valid install icons', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(class1, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.name, 'کلاس اولی');
  assert.equal(manifest.short_name, 'کلاس اولی');
  assert.equal(manifest.lang, 'fa');
  assert.equal(manifest.dir, 'rtl');
  assert.equal(manifest.display, 'standalone');
  assert.equal(new URL(manifest.start_url, 'https://school.example/class1/manifest.webmanifest').pathname, '/class1/');
  assert.equal(new URL(manifest.scope, 'https://school.example/class1/manifest.webmanifest').pathname, '/class1/');

  for (const icon of manifest.icons) {
    const [width, height] = icon.sizes.split('x').map(Number);
    const bytes = fs.readFileSync(path.join(class1, icon.src));
    assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(bytes.readUInt32BE(16), width);
    assert.equal(bytes.readUInt32BE(20), height);
    assert.equal(icon.type, 'image/png');
  }
  assert.equal(manifest.icons[0].sizes, '192x192');
  assert.equal(manifest.icons[1].sizes, '512x512');

  const appleIcon = fs.readFileSync(path.join(class1, 'assets/media/class1-app-icon-180.png'));
  assert.equal(appleIcon.readUInt32BE(16), 180);
  assert.equal(appleIcon.readUInt32BE(20), 180);
});

test('every class-one page loads the app metadata and standalone controls', () => {
  const pages = fs.readdirSync(class1).filter(name => name.endsWith('.html'));
  assert.equal(pages.length, 11, 'the removed report-card page should not be counted as a live page');

  for (const page of pages) {
    const html = fs.readFileSync(path.join(class1, page), 'utf8');
    assert.match(html, /<div class="container header-inner">/, `${page} should provide the shared header for the exit link`);
    assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/, `${page} should load the manifest`);
    assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="assets\/media\/class1-app-icon-180\.png">/, `${page} should provide the iPhone icon`);
    assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes">/, `${page} should support iOS standalone mode`);
    assert.match(html, /<meta name="apple-mobile-web-app-title" content="کلاس اولی">/);
    assert.match(html, /assets\/css\/install-prompt\.css\?v=class1-pwa-install-6-lalezar/);
    assert.match(html, /<script src="assets\/js\/install-prompt\.js\?v=class1-pwa-install-5" defer><\/script>/);
  }
});

test('install and exit-guide messages use the Lalezar interface font on every class-one page', () => {
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/install-prompt.css'), 'utf8');
  for (const selector of ['.home-install-button', '.pwa-exit-button', '.pwa-exit-guide', '.pwa-exit-guide__title', '.pwa-exit-guide__done']) {
    const start = stylesheet.indexOf(`${selector} {`);
    const end = stylesheet.indexOf('}', start);
    assert.ok(start >= 0 && end > start, `${selector} should have a style rule`);
    assert.match(stylesheet.slice(start, end), /font-family:\s*var\(--font-site-ui,/);
  }
});

test('the homepage offers a visible green install button and only reveals help after a click', async () => {
  const html = fs.readFileSync(path.join(class1, 'index.html'), 'utf8');
  const heroActions = html.match(/<div class="hero-actions">[\s\S]*?<\/div>/)?.[0];
  const stylesheet = fs.readFileSync(path.join(class1, 'assets/css/install-prompt.css'), 'utf8');
  const harness = loadInstallScript({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile', homepage: true });

  assert.ok(heroActions);
  assert.match(heroActions, /<button class="home-install-button" id="installAppHomeButton" type="button" data-install-app aria-controls="installAppHelp" aria-expanded="false">/);
  assert.match(heroActions, /<span>نصب برنامه سایت<\/span>/);
  assert.match(heroActions, /id="installAppHelp" role="status" aria-live="polite" hidden/);
  assert.match(stylesheet, /\.home-install-button\s*\{[^}]*background:\s*linear-gradient\(135deg,\s*#16a34a/s);
  assert.match(stylesheet, /\.pwa-exit-button\s*\{[^}]*background:\s*linear-gradient\(140deg,\s*#ef4444/s);
  assert.equal(harness.homeInstallButton.hidden, false);
  assert.equal(harness.homeInstallButton.getAttribute('aria-expanded'), 'false');
  assert.equal(harness.installHelp.hidden, true);
  assert.deepEqual(harness.createdTags, [], 'no dialog or popup should be created when the page opens');
  assert.doesNotMatch(installSource, /سلام دانش‌آموز و اولیای گرامی|class1InstallDialog/);
});

test('the install button invokes the browser-native prompt when available', async () => {
  const harness = loadInstallScript({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile', homepage: true });
  let prevented = false;
  let promptCalls = 0;
  await harness.fire('beforeinstallprompt', {
    preventDefault() { prevented = true; },
    prompt() { promptCalls += 1; return Promise.resolve(); },
    userChoice: Promise.resolve({ outcome: 'accepted' })
  });
  assert.equal(promptCalls, 0, 'the browser install prompt must not open automatically');
  assert.equal(harness.installHelp.hidden, true);
  await harness.homeInstallButton.dispatch('click', { preventDefault() {} });

  assert.equal(prevented, true);
  assert.equal(promptCalls, 1);
  assert.equal(harness.homeInstallButton.hidden, true);
  assert.equal(harness.localStorage.getItem(installedKey), 'installed');
  assert.equal(harness.installHelp.hidden, true);
});

test('unsupported phones receive install steps inline only after choosing the install button', async () => {
  const harness = loadInstallScript({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', homepage: true });
  assert.equal(harness.installHelp.hidden, true);
  assert.deepEqual(harness.createdTags, []);

  await harness.homeInstallButton.dispatch('click', { preventDefault() {} });
  assert.equal(harness.installHelp.hidden, false);
  assert.equal(harness.homeInstallButton.getAttribute('aria-expanded'), 'true');
  assert.match(harness.installHelp.textContent, /Safari/);
  assert.match(harness.installHelp.textContent, /اشتراک‌گذاری/);
  assert.match(harness.installHelp.textContent, /افزودن به صفحهٔ اصلی/);
  assert.deepEqual(harness.createdTags, [], 'install help must remain inline, not a popup');
});

test('Android browsers without the install event show their menu instructions on request', async () => {
  const harness = loadInstallScript({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile', homepage: true });
  await harness.homeInstallButton.dispatch('click', { preventDefault() {} });
  assert.equal(harness.installHelp.hidden, false);
  assert.match(harness.installHelp.textContent, /منوی مرورگر/);
  assert.match(harness.installHelp.textContent, /افزودن به صفحهٔ اصلی/);
});

test('standalone mode adds a red exit-guide button in the top header on every class-one page', () => {
  const pages = fs.readdirSync(class1).filter(name => name.endsWith('.html'));
  for (const page of pages) {
    const harness = loadInstallScript({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile',
      standalone: true,
      homepage: page === 'index.html'
    });
    const exitButton = harness.exitButton;
    assert.ok(exitButton, `${page} should have an exit control in standalone mode`);
    assert.equal(exitButton.tagName, 'button');
    assert.equal(exitButton.type, 'button');
    assert.equal(exitButton.className, 'pwa-exit-button');
    assert.equal(exitButton.href, undefined, 'exit must not navigate to the school homepage');
    assert.equal(exitButton.target, undefined);
    assert.equal(exitButton.getAttribute('aria-haspopup'), 'dialog');
    assert.equal(exitButton.getAttribute('aria-controls'), 'pwaExitGuide');
    assert.match(exitButton.innerHTML, /خروج از برنامه/);
    assert.match(exitButton.innerHTML, /<svg/);
    assert.equal(harness.window.closeCalls, 0, 'no OS action should run before the user clicks');
    assert.equal(harness.exitGuide, null);
    if (page === 'index.html') assert.equal(harness.homeInstallButton.hidden, true, 'installed apps should not show the install button');
  }
});

test('tapping the exit button opens an Android visual guide without navigating or closing', async () => {
  const android = loadInstallScript({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile',
    standalone: true
  });
  let prevented = false;
  await android.exitButton.dispatch('click', { preventDefault() { prevented = true; } });

  assert.equal(prevented, true);
  assert.equal(android.window.closeCalls, 0);
  assert.equal(android.window.location, undefined);
  assert.ok(android.exitGuide);
  assert.equal(android.exitGuide.open, true);
  assert.equal(android.exitGuide.dataset.device, 'mobile');
  assert.equal(android.exitGuide.getAttribute('role'), null, 'native dialog semantics should be used');
  assert.equal(android.exitGuide.getAttribute('aria-modal'), 'true');
  assert.match(android.exitGuide.innerHTML, /برای برگشت به صفحهٔ اصلی گوشی/);
  assert.match(android.exitGuide.innerHTML, /از پایین صفحه به بالا بکشید/);
  assert.match(android.exitGuide.innerHTML, /برنامه پنهان می‌شود و در پس‌زمینه می‌ماند/);
  assert.match(android.exitGuide.innerHTML, /برنامه‌های اخیر/);
  assert.match(android.exitGuide.innerHTML, /<svg/);
});

test('the visual guide gives iPhone and desktop-specific exit steps', async () => {
  const iphone = loadInstallScript({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    appleStandalone: true
  });
  await iphone.exitButton.dispatch('click', { preventDefault() {} });
  assert.match(iphone.exitGuide.innerHTML, /صفحهٔ اصلی iPhone/);
  assert.match(iphone.exitGuide.innerHTML, /حرکت را از پایین صفحه شروع کنید/);
  assert.match(iphone.exitGuide.innerHTML, /Home را دوبار بزنید/);

  const desktop = loadInstallScript({
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64)',
    standalone: true
  });
  await desktop.exitButton.dispatch('click', { preventDefault() {} });
  assert.equal(desktop.exitGuide.dataset.device, 'desktop');
  assert.match(desktop.exitGuide.innerHTML, /کمینه‌سازی/);
  assert.match(desktop.exitGuide.innerHTML, /Alt\+F4/);
  assert.match(desktop.exitGuide.innerHTML, /<\/svg>/);

  const mac = loadInstallScript({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4)', standalone: true });
  await mac.exitButton.dispatch('click', { preventDefault() {} });
  assert.match(mac.exitGuide.innerHTML, /⌘\+Q/);
});

test('the guide can be dismissed and returns focus to the exit button', async () => {
  const harness = loadInstallScript({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile',
    standalone: true
  });
  await harness.exitButton.dispatch('click', { preventDefault() {} });
  const guide = harness.exitGuide;
  assert.equal(guide.open, true);
  assert.equal(guide.querySelector('[data-exit-guide-close]').focusCalls, 1);

  await guide.querySelector('[data-exit-guide-close]').dispatch('click');
  assert.equal(guide.open, false);
  assert.equal(harness.exitButton.focusCalls, 1);
  assert.equal(harness.window.closeCalls, 0);
});

test('iOS standalone and minimal-ui installations also receive the exit-guide button', () => {
  const iphone = loadInstallScript({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    appleStandalone: true
  });
  assert.ok(iphone.exitButton);

  const minimalUi = loadInstallScript({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile',
    standalone: true,
    displayMode: 'minimal-ui'
  });
  assert.ok(minimalUi.exitButton);
});

test('normal browser visits have no exit button; installed state hides install action', () => {
  const browser = loadInstallScript({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile', homepage: true });
  assert.equal(browser.exitButton, null);
  assert.equal(browser.homeInstallButton.hidden, false);

  const alreadyInstalled = loadInstallScript({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile',
    homepage: true,
    localStorage: memoryStorage({ [installedKey]: 'installed' })
  });
  assert.equal(alreadyInstalled.exitButton, null);
  assert.equal(alreadyInstalled.homeInstallButton.hidden, true);
});
