const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function loadMiddleware() {
  const source = fs.readFileSync(path.join(__dirname, '../functions/_middleware.js'), 'utf8');
  return import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
}

test('retired Rubino routes return 410 without reaching assets or fallback', async () => {
  const { onRequest } = await loadMiddleware();
  for (const pathname of ['/rubino', '/rubino/', '/rubino/index.html', '/rubino/login?next=/', '/RUBINO/', '/%72ubino/']) {
    let nextCalled = false;
    const response = await onRequest({
      request: new Request('https://drhafezi-school.ir' + pathname),
      next() { nextCalled = true; return new Response('login'); }
    });
    assert.equal(response.status, 410, pathname);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(nextCalled, false);
    assert.doesNotMatch(await response.text(), /login|password/i);
  }
});

test('other routes continue unchanged', async () => {
  const { onRequest } = await loadMiddleware();
  for (const pathname of ['/', '/panel/', '/api/auth', '/rubino-other/']) {
    const response = await onRequest({
      request: new Request('https://drhafezi-school.ir' + pathname),
      next() { return new Response('unchanged'); }
    });
    assert.equal(await response.text(), 'unchanged', pathname);
  }
});
