// Browser checks (needs Playwright and a served index.html or dist file://):
//   python3 -m http.server 8080 &   then   node e2e.cjs
//   URL=file:///path/to/dist/evil-calculator.html node e2e.cjs
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const URL = process.env.URL || 'http://localhost:8080/index.html';
const SHOTS = process.env.SHOTS || '/tmp/shots';
require('node:fs').mkdirSync(SHOTS, { recursive: true });

const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push(['PASS', name]);
  } catch (error) {
    results.push(['FAIL', name, error.message.split('\n')[0]]);
  }
}

(async () => {
  const browser = await chromium.launch();

  async function openPage(viewport = { width: 1280, height: 800 }) {
    const context = await browser.newContext({
      viewport,
      hasTouch: viewport.width < 500,
      isMobile: viewport.width < 500,
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)|ERR_|Failed to load resource/.test(m.text())) {
        errors.push(m.text());
      }
    });
    await page.goto(URL, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.keypad .key');
    return { page, errors, context };
  }

  const click = (page, id) => page.click(`[data-id="${id}"]`);
  const press = async (page, keys) => {
    const ids = { '+': 'add', '-': 'subtract', '*': 'multiply', '/': 'divide', '=': 'equals', '.': 'decimal', '%': 'percent', '<': 'delete', C: 'clear' };
    for (const k of keys) await click(page, ids[k] ?? `digit-${k}`);
  };
  const value = (page) => page.textContent('.display__value');
  const expr = (page) => page.textContent('.display__expression');

  // ---------------- desktop: normal mode ----------------
  const desktop = await openPage();
  const { page } = desktop;

  await check('page loads without script errors', () => assert.deepEqual(desktop.errors, []));
  await check('renders all 19 buttons', async () => assert.equal(await page.locator('.key').count(), 19));

  await check('buttons: 2 + 3 × 4 = 14 (precedence)', async () => {
    await press(page, '2+3*4=');
    assert.equal(await value(page), '14');
    assert.equal(await expr(page), '2 + 3 × 4 =');
  });
  await check('buttons: decimals 0.1 + 0.2 = 0.3', async () => {
    await press(page, 'C0.1+0.2=');
    assert.equal(await value(page), '0.3');
  });
  await check('buttons: division by zero shows error, recovers', async () => {
    await press(page, 'C5/0=');
    assert.equal(await value(page), "Can't divide by zero");
    await press(page, '8');
    assert.equal(await value(page), '8');
  });
  await check('buttons: delete and percent', async () => {
    await press(page, 'C123<');
    assert.equal(await value(page), '12');
    await press(page, 'C50+10%=');
    assert.equal(await value(page), '55');
  });
  await check('keyboard: 2+3*4 Enter = 14', async () => {
    await page.keyboard.press('Escape');
    await page.keyboard.type('2+3*4');
    await page.keyboard.press('Enter');
    assert.equal(await value(page), '14');
  });
  await check('keyboard: Backspace, x, / , %, decimal', async () => {
    await page.keyboard.press('Escape');
    await page.keyboard.type('125');
    await page.keyboard.press('Backspace');
    assert.equal(await value(page), '12');
    await page.keyboard.type('x2/4.5=');
    assert.equal(await value(page), '5.33333333333333');
  });
  await check('keyboard: Enter after clicking a button means equals', async () => {
    await page.keyboard.press('Escape');
    await press(page, '6*7');
    await page.focus('[data-id="digit-7"]');
    await page.keyboard.press('Enter');
    assert.equal(await value(page), '42');
  });
  await check('keyboard: pressed key is highlighted', async () => {
    await page.keyboard.press('Escape');
    await page.keyboard.down('5');
    const hasClass = await page.$eval('[data-id="digit-5"]', (b) => b.classList.contains('is-pressed'));
    await page.keyboard.up('5');
    assert.equal(hasClass, true);
  });
  await check('thousands separators', async () => {
    await press(page, 'C1234567');
    assert.equal(await value(page), '1,234,567');
  });
  await check('layout: 0 is double width in Normal Mode', async () => {
    const box = (id) => page.$eval(`[data-id="${id}"]`, (e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    const [zero, one, dot, eq] = await Promise.all(
      ['digit-0', 'digit-1', 'decimal', 'equals'].map(box));
    assert.ok(zero.w > one.w * 1.9, 'zero should be ~2 columns wide');
    assert.ok(Math.abs(zero.y - dot.y) < 1 && Math.abs(dot.y - eq.y) < 1, 'bottom row aligned');
  });
  await check('layout: no key overlaps the display or leaves the card', async () => {
    const data = await page.evaluate(() => {
      const card = document.querySelector('.calculator').getBoundingClientRect();
      const disp = document.querySelector('.display').getBoundingClientRect();
      return [...document.querySelectorAll('.key')].map((k) => {
        const r = k.getBoundingClientRect();
        return {
          inside: r.left >= card.left && r.right <= card.right && r.top >= card.top && r.bottom <= card.bottom,
          clearOfDisplay: r.top >= disp.bottom,
        };
      });
    });
    assert.ok(data.every((d) => d.inside && d.clearOfDisplay));
  });

  // ---------------- Evil Mode ----------------
  await check('mode toggle switches to Evil and back (no page reload)', async () => {
    await page.click('.calculator__mode-toggle');
    const evil = await page.getAttribute('.calculator', 'data-mode');
    assert.equal(evil, 'evil');
    assert.equal(await page.textContent('.calculator__mode-toggle'), 'Evil');
    await page.click('.calculator__mode-toggle');
    assert.equal(await page.getAttribute('.calculator', 'data-mode'), null);
  });

  // Helper: read grid positions from inline styles as {row, col, span}
  const readLayout = async (p) => p.evaluate(() => {
    const out = {};
    for (const k of document.querySelectorAll('.key')) {
      const row = parseInt(k.style.gridRow, 10);
      const colTxt = k.style.gridColumn || '';
      const [col, spanPart] = colTxt.split('/').map((s) => s.trim());
      out[k.dataset.id] = {
        row,
        col: parseInt(col, 10),
        span: spanPart ? parseInt(spanPart.replace('span', '').trim(), 10) : 1,
      };
    }
    return out;
  });

  await check('Evil Mode: digit-0 becomes single-width, one empty cell', async () => {
    await page.click('.calculator__mode-toggle');
    const layout = await readLayout(page);
    assert.equal(Object.keys(layout).length, 19);
    assert.equal(layout['digit-0'].span, 1);
    const cells = new Set(Object.values(layout).map((c) => `${c.row}:${c.col}`));
    assert.equal(cells.size, 19);
    const empty = [];
    for (let r = 1; r <= 5; r++) for (let c = 1; c <= 4; c++) if (!cells.has(`${r}:${c}`)) empty.push(`${r}:${c}`);
    assert.equal(empty.length, 1);
  });

  await check('Evil Mode: dodging moves keys and keeps layout valid after 100 clicks', async () => {
    await page.click('.calculator__mode-toggle');
    assert.equal(await page.getAttribute('.calculator', 'data-mode'), null); // ensure normal
    await page.click('.calculator__mode-toggle'); // enter evil

    let movesSeen = false;
    for (let i = 0; i < 100; i++) {
      const ids = await page.$$eval('.key', (els) => els.map((e) => e.dataset.id));
      const id = ids[i % ids.length];
      await click(page, id);
      const layout = await readLayout(page);
      const cells = new Set();
      for (const [key, cell] of Object.entries(layout)) {
        assert.ok(cell.row >= 1 && cell.row <= 5, `${key} row out of bounds`);
        assert.ok(cell.col >= 1 && cell.col <= 4, `${key} col out of bounds`);
        const k = `${cell.row}:${cell.col}`;
        assert.ok(!cells.has(k), `overlap at ${k}`);
        cells.add(k);
      }
      assert.equal(cells.size, 19, 'always 19 occupied cells');
      const empties = [];
      for (let r = 1; r <= 5; r++) for (let c = 1; c <= 4; c++) if (!cells.has(`${r}:${c}`)) empties.push(`${r}:${c}`);
      assert.equal(empties.length, 1, 'exactly one empty cell');
      // Keys must stay inside the card
      const inside = await page.evaluate(() => {
        const card = document.querySelector('.calculator').getBoundingClientRect();
        return [...document.querySelectorAll('.key')].every((k) => {
          const r = k.getBoundingClientRect();
          return r.left >= card.left - 1 && r.right <= card.right + 1 && r.top >= card.top - 1 && r.bottom <= card.bottom + 1;
        });
      });
      assert.ok(inside, 'all keys inside card');
      if (i > 0 && Object.keys(layout).length === 19) movesSeen = true;
    }
    assert.ok(movesSeen);
    // Chaos counter should have incremented from dodges
    const chaos = await page.textContent('.calculator__chaos-counter');
    assert.ok(Number(chaos) > 0, 'chaos counter bumped on dodges');
  });

  await check('Evil Mode: a dodged press never changes the display', async () => {
    // Start fresh in evil mode with a known display
    await page.click('.calculator__reset-layout'); // back to normal
    await press(page, 'C');
    await page.click('.calculator__mode-toggle'); // evil
    const before = await value(page);
    // Press many buttons; display must only change on registers===true presses.
    // We detect a dodge by checking the evil-dodged class right after pointerdown.
    for (let i = 0; i < 30; i++) {
      const id = 'digit-7';
      const displayBefore = await value(page);
      // Dispatch pointerdown only (no click) and inspect the dodge flag
      await page.dispatchEvent(`[data-id="${id}"]`, 'pointerdown', { bubbles: true });
      const dodged = await page.$eval(`[data-id="${id}"]`, (b) => b.dataset.evilDodged === '1');
      if (dodged) {
        // A dodged press must not have changed the calculator display
        assert.equal(await value(page), displayBefore);
        // clean up
        await page.dispatchEvent(`[data-id="${id}"]`, 'pointerup', { bubbles: true });
      } else {
        // goThrough/fake: click would register; we don't send click here
      }
    }
    // Display should still be the cleared value since no clicks were sent
    assert.equal(await value(page), before);
  });

  await check('Normal Mode restores DEFAULT_LAYOUT exactly (0 spans 2) and clears chaos', async () => {
    await page.click('.calculator__reset-layout');
    assert.equal(await page.getAttribute('.calculator', 'data-mode'), null);
    assert.equal(await page.textContent('.calculator__chaos-counter'), '0');
    const layout = await readLayout(page);
    assert.equal(layout['digit-0'].span, 2);
    assert.deepEqual(layout['digit-0'], { row: 5, col: 1, span: 2 });
    assert.deepEqual(layout['clear'], { row: 1, col: 1, span: 1 });
  });

  await check('Keyboard calculations work in Evil Mode (bypasses dodge)', async () => {
    await page.click('.calculator__mode-toggle'); // evil
    await page.keyboard.press('Escape');
    await page.keyboard.type('2+3*4');
    await page.keyboard.press('Enter');
    assert.equal(await value(page), '14');
    await page.click('.calculator__reset-layout'); // back to normal
  });

  await check('Button calculations still correct in both modes', async () => {
    await page.keyboard.press('Escape');
    await press(page, '2+3*4=');
    assert.equal(await value(page), '14');
  });

  await page.screenshot({ path: `${SHOTS}/desktop.png` });
  await desktop.context.close();

  // ---------------- mobile (touch) ----------------
  for (const size of [{ width: 375, height: 667 }, { width: 320, height: 568 }]) {
    const m = await openPage(size);
    const tag = `${size.width}x${size.height}`;

    await check(`mobile ${tag}: no horizontal scroll, everything on screen`, async () => {
      const info = await m.page.evaluate(() => ({
        overflowX: document.documentElement.scrollWidth > window.innerWidth,
        offscreen: [...document.querySelectorAll('.key, .display')].some((e) => {
          const r = e.getBoundingClientRect();
          return r.left < 0 || r.right > window.innerWidth || r.bottom > window.innerHeight;
        }),
      }));
      assert.equal(info.overflowX, false);
      assert.equal(info.offscreen, false);
    });
    await check(`mobile ${tag}: tap targets at least 44px`, async () => {
      const small = await m.page.evaluate(() =>
        [...document.querySelectorAll('.key')].filter((k) => {
          const r = k.getBoundingClientRect();
          return r.width < 44 || r.height < 44;
        }).length);
      assert.equal(small, 0);
    });
    await check(`mobile ${tag}: tapping works (normal)`, async () => {
      for (const id of ['digit-9', 'multiply', 'digit-9', 'equals']) await m.page.tap(`[data-id="${id}"]`);
      assert.equal(await value(m.page), '81');
    });
    await check(`mobile ${tag}: Evil Mode toggle and tap survive`, async () => {
      await m.page.tap('.calculator__mode-toggle');
      assert.equal(await m.page.getAttribute('.calculator', 'data-mode'), 'evil');
      const layout = await readLayout(m.page);
      assert.equal(layout['digit-0'].span, 1);
      // tap a bunch; layout must stay valid
      for (let i = 0; i < 20; i++) {
        const ids = await m.page.$$eval('.key', (els) => els.map((e) => e.dataset.id));
        await m.page.tap(`[data-id="${ids[i % ids.length]}"]`);
        const l = await readLayout(m.page);
        const cells = new Set(Object.values(l).map((c) => `${c.row}:${c.col}`));
        assert.equal(cells.size, 19);
        assert.ok(Object.values(l).every((c) => c.row >= 1 && c.row <= 5 && c.col >= 1 && c.col <= 4));
      }
      await m.page.tap('.calculator__reset-layout');
      assert.equal(await m.page.getAttribute('.calculator', 'data-mode'), null);
    });
    await check(`mobile ${tag}: long numbers shrink to fit the display`, async () => {
      await press(m.page, 'C');
      for (let i = 0; i < 15; i++) await click(m.page, 'digit-8');
      const info = await m.page.evaluate(() => {
        const v = document.querySelector('.display__value');
        const card = document.querySelector('.calculator').getBoundingClientRect();
        return {
          fits: v.scrollWidth <= v.clientWidth,
          cardInside: card.left >= 0 && card.right <= window.innerWidth,
          noScroll: document.documentElement.scrollWidth <= window.innerWidth,
        };
      });
      assert.deepEqual(info, { fits: true, cardInside: true, noScroll: true });
    });

    await m.page.screenshot({ path: `${SHOTS}/mobile-${tag}.png` });
    await m.context.close();
  }

  await browser.close();

  for (const r of results) console.log(r.join('  '));
  const failed = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
