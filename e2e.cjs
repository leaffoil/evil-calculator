// Browser checks (optional, needs Playwright):
//   python3 -m http.server 8080 &   then   node tests/e2e.cjs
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
    const context = await browser.newContext({ viewport, hasTouch: viewport.width < 500 });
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

  // ---------------- desktop ----------------
  const desktop = await openPage();
  const { page } = desktop;

  await check('page loads without script errors', async () => {
    assert.deepEqual(desktop.errors, []);
  });

  await check('renders all 19 buttons', async () => {
    assert.equal(await page.locator('.key').count(), 19);
  });

  await check('buttons: 2 + 3 × 4 = 14 (precedence)', async () => {
    await press(page, '2+3*4=');
    assert.equal(await value(page), '14');
    assert.equal(await expr(page), '2 + 3 \u00d7 4 =');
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
    await page.keyboard.type('x2/4.');
    await page.keyboard.type('5=');
    assert.equal(await value(page), '5.33333333333333'); // 12 * 2 / 4.5, rounded to 15 digits
  });

  await check('keyboard: Enter after clicking a button means equals, not a re-click', async () => {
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

  await check('layout: grid positions, 0 is double width', async () => {
    const box = (id) => page.$eval(`[data-id="${id}"]`, (e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    const [zero, one, dot, eq, clear, add] = await Promise.all(
      ['digit-0', 'digit-1', 'decimal', 'equals', 'clear', 'add'].map(box)
    );
    assert.ok(zero.w > one.w * 1.9, 'zero should be ~2 columns wide');
    assert.ok(Math.abs(zero.y - dot.y) < 1 && Math.abs(dot.y - eq.y) < 1, 'bottom row aligned');
    assert.ok(clear.y < one.y && one.y < zero.y, 'rows ordered');
    assert.ok(add.x > one.x, 'columns ordered');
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

  await page.keyboard.press('Escape');
  await press(page, '2+3*4=');
  await page.screenshot({ path: `${SHOTS}/desktop.png` });
  await desktop.context.close();

  // ---------------- mobile ----------------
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

    await check(`mobile ${tag}: tapping works`, async () => {
      for (const id of ['digit-9', 'multiply', 'digit-9', 'equals']) await m.page.tap(`[data-id="${id}"]`);
      assert.equal(await value(m.page), '81');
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
})();
