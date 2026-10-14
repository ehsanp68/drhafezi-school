const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '../layouts/dashboard/list.html'), 'utf8');
const style = html.match(/<style>([\s\S]*?)<\/style>/)?.[1] || '';

// بلوک‌های @media صفحه با شرط و بدنه‌شان
function mediaBlocks(css) {
  const blocks = [];
  let i = 0;
  while (true) {
    const at = css.indexOf('@media', i);
    if (at === -1) break;
    const brace = css.indexOf('{', at);
    const condition = css.slice(at + '@media'.length, brace).replace(/\s+/g, ' ').trim();
    let depth = 0;
    let end = brace;
    for (; end < css.length; end++) {
      if (css[end] === '{') depth++;
      else if (css[end] === '}') { depth--; if (depth === 0) break; }
    }
    blocks.push({ condition, body: css.slice(brace + 1, end) });
    i = brace + 1;
  }
  return blocks;
}

test('dashboard login box sits at the bottom on mobile, aligned with the panel (bottom: 6vh)', () => {
  const layout = mediaBlocks(style).find(b => b.condition.includes('max-width: 640px') && b.body.includes('.login-box'));
  assert.ok(layout, 'mobile login placement styles should be present');
  assert.match(layout.condition, /max-height:\s*500px/);

  const loginRule = layout.body.match(/\.login-box\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(loginRule, /position:\s*fixed/);
  assert.match(loginRule, /bottom:\s*6vh/);
  assert.match(loginRule, /left:\s*50%/);
  assert.match(loginRule, /transform:\s*translateX\(-50%\)/);
  assert.match(loginRule, /width:\s*min\(500px, calc\(100vw - 32px\)\)/);
  assert.match(loginRule, /margin:\s*0/);

  // دسکتاپ دست‌نخورده: کارتِ در جریانِ بالای صفحه خارج از هر @media می‌ماند
  const desktopRule = style.slice(0, style.indexOf('@media')).match(/\.login-box\s*\{([^}]*)\}/)?.[1] || '';
  assert.match(desktopRule, /margin:\s*50px auto/);
  assert.doesNotMatch(desktopRule, /position:\s*fixed/);
});
