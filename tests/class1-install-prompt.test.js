const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const class1 = path.join(root, 'static/class1');
const installSource = fs.readFileSync(path.join(class1, 'assets/js/install-prompt.js'), 'utf8');
const choiceKey = 'drhafezi.class1.installPromptChoice.v1';
const sessionKey = 'drhafezi.class1.installPromptSeen.v1';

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
  const queried = {};
  return {
    tagName: tag,
    id: '',
    className: '',
    classList: { add() {}, remove() {} },
    dataset: {},
    attributes: {},
    children: [],
    hidden: false,
    open: false,
    disabled: false,
    innerHTML: '',
    textContent: '',
    addEventListener(type, callback) { (listeners[type] ||= []).push(callback); },
    async dispatch(type, event = {}) {
      return Promise.all((listeners[type] || []).map(callback => callback(event)));
    },
    querySelector(selector) { return (queried[selector] ||= createElement('button')); },
    setAttribute(name, value) {
      this.attributes[name] = String(value);
      if (name === 'open') this.open = true;
    },
    removeAttribute(name) {
      delete this.attributes[name];
      if (name === 'open') this.open = false;
    },
    showModal() { this.open = true; },
    close() { this.open = false; },
    focus() {},
    get listeners() { return listeners; }
  };
}

function loadPrompt(options = {}) {
  const localStorage = options.localStorage || memoryStorage();
  const sessionStorage = options.sessionStorage || memoryStorage();
  const windowListeners = {};
  const timers = [];
  const documentListeners = {};
  const body = {
    children: [],
    appendChild(element) { this.children.push(element); return element; }
  };
  const document = {
    readyState: 'complete',
    visibilityState: 'visible',
    body,
    createElement,
    addEventListener(type, callback) { (documentListeners[type] ||= []).push(callback); }
  };
  const window = {
    localStorage,
    sessionStorage,
    addEventListener(type, callback) { (windowListeners[type] ||= []).push(callback); },
    matchMedia(query) {
      return {
        matches: query.includes('display-mode: standalone')
          ? Boolean(options.standalone)
          : query.includes('pointer: coarse') && Boolean(options.smallTouchDevice)
      };
    },
    setTimeout(callback, delay) { timers.push({ callback, delay }); return timers.length; }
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
    sessionStorage,
    timers,
    windowListeners,
    get dialog() { return body.children[0]; },
    show() { timers[0]?.callback(); },
    async fire(type, event = {}) {
      return Promise.all((windowListeners[type] || []).map(callback => callback(event)));
    }
  };
}

test('the class-one manifest names the app and supplies valid install icons', () => {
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
  assert.equal(manifest.icons[1].purpose, 'any');

  const appleIcon = fs.readFileSync(path.join(class1, 'assets/media/class1-app-icon-180.png'));
  assert.equal(appleIcon.readUInt32BE(16), 180);
  assert.equal(appleIcon.readUInt32BE(20), 180);
});

test('every class-one page links the PWA manifest, phone icon, prompt styles and early install handler', () => {
  const pages = fs.readdirSync(class1).filter(name => name.endsWith('.html'));
  assert.equal(pages.length, 10);

  for (const page of pages) {
    const html = fs.readFileSync(path.join(class1, page), 'utf8');
    assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/, `${page} should load the manifest`);
    assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="assets\/media\/class1-app-icon-180\.png">/, `${page} should provide the iPhone icon`);
    assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes">/, `${page} should support iOS standalone mode`);
    assert.match(html, /<meta name="apple-mobile-web-app-title" content="کلاس اولی">/);
    assert.match(html, /assets\/css\/install-prompt\.css\?v=class1-pwa-install-1/);
    assert.match(html, /<script src="assets\/js\/install-prompt\.js\?v=class1-pwa-install-1" defer><\/script>/);
  }
});

test('the mobile prompt shows the requested Persian message and both choices', () => {
  const harness = loadPrompt({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile' });
  assert.equal(harness.timers[0].delay, 850);
  harness.show();

  assert.equal(harness.dialog.open, true);
  assert.match(harness.dialog.innerHTML, /سلام دانش‌آموز و اولیای گرامی/);
  assert.match(harness.dialog.innerHTML, /این سایت به شکل یک برنامه روی گوشی شما نصب شود/);
  assert.match(harness.dialog.innerHTML, /«کلاس اولی»/);
  assert.match(harness.dialog.innerHTML, /اکنون روی گوشی من نصب شود/);
  assert.match(harness.dialog.innerHTML, /نمی‌خواهم برنامه نصب شود و اینجا سایت را می‌بینم/);
  assert.equal((harness.dialog.innerHTML.match(/<button\b/g) || []).length, 2);
  assert.equal(harness.sessionStorage.getItem(sessionKey), '1');
});

test('Android install choice calls the native install prompt and records acceptance', async () => {
  const harness = loadPrompt({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile' });
  harness.show();
  let preventDefaultCalled = false;
  let promptCalls = 0;
  const installEvent = {
    preventDefault() { preventDefaultCalled = true; },
    prompt() { promptCalls += 1; return Promise.resolve(); },
    userChoice: Promise.resolve({ outcome: 'accepted' })
  };
  await harness.fire('beforeinstallprompt', installEvent);
  await harness.dialog.querySelector('#class1InstallNow').dispatch('click');

  assert.equal(preventDefaultCalled, true);
  assert.equal(promptCalls, 1);
  assert.equal(harness.dialog.open, false);
  assert.equal(harness.localStorage.getItem(choiceKey), 'installed');
});

test('iPhone install fallback explains the iOS Add to Home Screen steps', async () => {
  const harness = loadPrompt({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' });
  harness.show();
  const installButton = harness.dialog.querySelector('#class1InstallNow');
  const helpText = harness.dialog.querySelector('#class1InstallHelp');

  await installButton.dispatch('click');
  assert.equal(helpText.hidden, false);
  assert.match(helpText.textContent, /Safari/);
  assert.match(helpText.textContent, /اشتراک‌گذاری/);
  assert.match(helpText.textContent, /افزودن به صفحهٔ اصلی/);
  assert.equal(installButton.textContent, 'متوجه شدم');
  assert.equal(harness.dialog.open, true);

  await installButton.dispatch('click');
  assert.equal(harness.dialog.open, false);
  assert.equal(harness.localStorage.getItem(choiceKey), null);
});

test('declining the prompt remembers the choice and installed or desktop visitors never see it', async () => {
  const declinedStorage = memoryStorage();
  const declined = loadPrompt({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile',
    localStorage: declinedStorage
  });
  declined.show();
  await declined.dialog.querySelector('#class1InstallDecline').dispatch('click');
  assert.equal(declined.localStorage.getItem(choiceKey), 'declined');
  assert.equal(declined.dialog.open, false);

  const declinedAgain = loadPrompt({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile',
    localStorage: declinedStorage
  });
  assert.equal(declinedAgain.dialog, undefined);
  assert.equal(declinedAgain.timers.length, 0);

  const desktop = loadPrompt({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' });
  assert.equal(desktop.dialog, undefined);
  assert.equal(desktop.timers.length, 0);

  const installed = loadPrompt({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) Mobile',
    standalone: true
  });
  assert.equal(installed.dialog, undefined);
  assert.equal(installed.timers.length, 0);
});
