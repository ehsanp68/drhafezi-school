const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'static/panel/index.html'), 'utf8');
const inlineScripts = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]);
const contactController = inlineScripts[inlineScripts.length - 1];
const apiSource = fs.readFileSync(path.join(root, 'functions/api/contact.js'), 'utf8');

test('admin panel exposes an editor for school contact details and working hours', () => {
  assert.match(html, /showSection\('contactInfo'\)/);
  assert.match(html, /id="contactInfoSection"/);
  assert.match(html, /id="contactAddress"/);
  assert.match(html, /id="contactPhone"/);
  assert.match(html, /id="contactEmail"/);
  assert.match(html, /id="contactHours"/);
  assert.match(contactController, /fetch\('\/api\/contact'/);
  assert.match(contactController, /window\.saveContactInfo/);
});

test('contact editor loads values, opens from the menu, and saves changes with panel authorization', async () => {
  const elements = Object.create(null);
  function element(id) {
    const classes = new Set();
    return {
      id,
      value: '',
      textContent: '',
      className: '',
      disabled: false,
      style: { display: '' },
      classList: {
        add(name) { classes.add(name); },
        remove(name) { classes.delete(name); },
        contains(name) { return classes.has(name); }
      }
    };
  }

  const contactSection = elements.contactInfoSection = element('contactInfoSection');
  const fields = elements.contactInfoFields = element('contactInfoFields');
  const loading = elements.contactInfoLoading = element('contactInfoLoading');
  const alert = elements.contactInfoAlert = element('contactInfoAlert');
  const saveButton = elements.saveContactInfoBtn = element('saveContactInfoBtn');
  const menu = element('menu');
  const header = element('header');
  const menuItem = element('contact-menu-item');
  ['contactAddress', 'contactPhone', 'contactEmail', 'contactHours'].forEach(id => { elements[id] = element(id); });

  const document = {
    getElementById(id) { return elements[id] || null; },
    querySelector(selector) {
      if (selector === '.menu') return menu;
      if (selector === '.header') return header;
      if (selector === '.menu .menu-item[onclick*="contactInfo"]') return menuItem;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === '.content-area') return [contactSection, element('other-section')];
      if (selector === '.menu .menu-item') return [menuItem];
      return [];
    }
  };

  const requests = [];
  const window = {};
  const context = {
    window,
    document,
    localStorage: { getItem: key => key === 'panelAuth' ? 'panel-secret' : null },
    fetch: async (url, options = {}) => {
      requests.push({ url, options });
      if (options.method === 'PUT') {
        return { ok: true, json: async () => ({ success: true, commit: 'commit-123' }) };
      }
      return {
        ok: true,
        json: async () => ({
          address: 'تهران، خیابان نمونه',
          phone: '02112345678',
          email: 'school@example.ir',
          hours: 'شنبه تا چهارشنبه: ۸ تا ۱۴\nپنج‌شنبه: ۸ تا ۱۲'
        })
      };
    }
  };
  Object.assign(window, context);
  vm.runInNewContext(contactController, context);

  window.showSection('contactInfo');
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(contactSection.style.display, 'block');
  assert.equal(menu.style.display, 'flex');
  assert.equal(header.style.display, 'flex');
  assert.equal(menuItem.classList.contains('active'), true);
  assert.equal(elements.contactAddress.value, 'تهران، خیابان نمونه');
  assert.equal(elements.contactPhone.value, '02112345678');
  assert.equal(elements.contactEmail.value, 'school@example.ir');
  assert.equal(elements.contactHours.value, 'شنبه تا چهارشنبه: ۸ تا ۱۴\nپنج‌شنبه: ۸ تا ۱۲');
  assert.equal(fields.style.display, 'block');
  assert.equal(saveButton.disabled, false);
  assert.equal(requests[0].url, '/api/contact');
  assert.equal(requests[0].options.headers.Authorization, 'Bearer panel-secret');

  elements.contactAddress.value = 'تهران، خیابان جدید';
  elements.contactPhone.value = '02187654321';
  elements.contactEmail.value = 'office@example.ir';
  elements.contactHours.value = 'شنبه تا چهارشنبه: ۷:۳۰ تا ۱۴\n\nپنج‌شنبه: تعطیل';
  await window.saveContactInfo();

  const saveRequest = requests.find(request => request.options.method === 'PUT');
  assert.ok(saveRequest, 'expected the editor to send a PUT request');
  assert.equal(saveRequest.url, '/api/contact');
  assert.equal(saveRequest.options.headers.Authorization, 'Bearer panel-secret');
  assert.deepEqual(JSON.parse(saveRequest.options.body), {
    address: 'تهران، خیابان جدید',
    phone: '02187654321',
    email: 'office@example.ir',
    hours: 'شنبه تا چهارشنبه: ۷:۳۰ تا ۱۴\nپنج‌شنبه: تعطیل'
  });
  assert.match(alert.textContent, /ذخیره شد/);
  assert.equal(alert.style.display, 'block');
  assert.equal(saveButton.disabled, false);
});

test('contact API protects writes, validates input, and commits valid data to the current branch', async () => {
  const executableSource = apiSource
    .replace(/\bexport async function\b/g, 'async function')
    .replace(/\bexport function\b/g, 'function') + '\nthis.testHandlers = { onRequestGet, onRequestPut };';
  let gitHubCalls = [];
  let file = {
    address: 'تهران، خیابان قدیم',
    phone: '02112345678',
    email: 'old@example.ir',
    hours: 'شنبه تا چهارشنبه: ۸ تا ۱۴'
  };
  const fileSha = 'file-sha-456';

  const context = {
    Response,
    URL,
    Date,
    atob,
    btoa,
    escape,
    unescape,
    encodeURIComponent,
    decodeURIComponent,
    fetch: async (url, options = {}) => {
      gitHubCalls.push({ url, options });
      if (options.method === 'PUT') {
        const body = JSON.parse(options.body);
        file = JSON.parse(decodeURIComponent(escape(atob(body.content))));
        return new Response(JSON.stringify({ commit: { sha: 'commit-123' } }), { status: 200 });
      }
      const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(file))));
      return new Response(JSON.stringify({ sha: fileSha, content: encoded }), { status: 200 });
    }
  };
  vm.runInNewContext(executableSource, context);
  const { onRequestGet, onRequestPut } = context.testHandlers;
  const env = { GH_TOKEN: 'github-test-token', PANEL_PASSWORD: 'panel-secret', CF_PAGES_BRANCH: 'arena/contact-settings' };

  const unauthorized = await onRequestPut({
    request: { headers: { get: () => null }, json: async () => ({}) },
    env
  });
  assert.equal(unauthorized.status, 401);
  assert.equal(gitHubCalls.length, 0, 'unauthorized writes must not call GitHub');

  const invalid = await onRequestPut({
    request: { headers: { get: () => 'Bearer panel-secret' }, json: async () => ({ address: '', phone: '', email: '', hours: '' }) },
    env
  });
  assert.equal(invalid.status, 400);
  assert.equal(gitHubCalls.length, 0, 'invalid data must not call GitHub');

  const update = {
    address: 'تهران، خیابان تازه',
    phone: '۰۲۱۸۷۶۵۴۳۲۱',
    email: 'office@example.ir',
    hours: 'شنبه تا چهارشنبه: ۷:۳۰ تا ۱۴\n\nپنج‌شنبه: تعطیل'
  };
  const saved = await onRequestPut({
    request: { headers: { get: () => 'Bearer panel-secret' }, json: async () => update },
    env
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(await saved.json(), { success: true, commit: 'commit-123' });
  assert.equal(gitHubCalls.length, 2, 'valid update should read the current file and then commit it');
  const [readCall, writeCall] = gitHubCalls;
  assert.match(readCall.url, /ref=arena%2Fcontact-settings/);
  assert.equal(writeCall.options.method, 'PUT');
  assert.equal(writeCall.options.headers.Authorization, 'Bearer github-test-token');
  const writeBody = JSON.parse(writeCall.options.body);
  assert.equal(writeBody.branch, 'arena/contact-settings');
  assert.equal(writeBody.sha, fileSha);
  assert.deepEqual(file, {
    address: 'تهران، خیابان تازه',
    phone: '02187654321',
    email: 'office@example.ir',
    hours: 'شنبه تا چهارشنبه: ۷:۳۰ تا ۱۴\nپنج‌شنبه: تعطیل'
  });

  const read = await onRequestGet({ request: { url: 'https://school.example/api/contact' }, env });
  assert.equal(read.status, 200);
  assert.deepEqual(await read.json(), file);
});

test('contact pages and footer render the same editable data source', () => {
  const partial = fs.readFileSync(path.join(root, 'layouts/partials/contact-page.html'), 'utf8');
  const footer = fs.readFileSync(path.join(root, 'layouts/partials/footer.html'), 'utf8');
  const listLayout = fs.readFileSync(path.join(root, 'layouts/contact/list.html'), 'utf8');
  const singleLayout = fs.readFileSync(path.join(root, 'layouts/contact/single.html'), 'utf8');
  const contactData = JSON.parse(fs.readFileSync(path.join(root, 'data/contact.json'), 'utf8'));

  assert.match(listLayout, /partial "contact-page\.html"/);
  assert.match(singleLayout, /partial "contact-page\.html"/);
  for (const template of [partial, footer]) {
    assert.match(template, /\.Site\.Data\.contact/);
    assert.match(template, /\$contact\.address/);
    assert.match(template, /\$contact\.phone/);
    assert.match(template, /\$contact\.email/);
    assert.match(template, /\$contact\.hours/);
  }
  assert.equal(contactData.address.length > 0, true);
  assert.equal(contactData.phone, '02166873363');
  assert.match(contactData.hours, /\n/);
});
