const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../static/panel/index.html'), 'utf8');

// All inline (non-src) scripts of the panel page. If any of them fails to parse,
// the browser drops the whole block, so login() and friends never get defined.
const inlineScripts = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);

test('panel page has inline scripts', () => {
  assert.ok(inlineScripts.length > 0);
});

test('every inline script in the panel page parses', () => {
  inlineScripts.forEach((code, i) => {
    assert.doesNotThrow(() => new vm.Script(code, { filename: `panel-inline-${i}.js` }), `inline script #${i} has a syntax error`);
  });
});

test('login button handler and password submit are wired to login()', () => {
  assert.match(html, /<button id="loginBtn" onclick="login\(\)">/);
  assert.match(html, /id="password"[^>]*onkeydown="if\(event\.key==='Enter'\)login\(\)"/);
  assert.match(inlineScripts.join('\n'), /async function login\(\)/);
});
