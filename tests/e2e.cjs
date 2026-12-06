// Browser checks (needs Playwright and a served index.html or dist file://):
//   python3 -m http.server 8080 &   then   node e2e.cjs
//   URL=file:///path/to/dist/evil-calculator.html node e2e.cjs
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const URL = process.env.URL || 'http://localhost:8080/index.html';
const SHOTS = process.env.SHOTS || '/tmp/shots';
require('node:fs').mkdirSync(SHOTS, { recursive: true });

const results = [];
let calmPupilX = 0;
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

  // Open a page with a spying Web Audio stub installed before any app code runs.
  async function openSoundPage(viewport = { width: 1280, height: 800 }) {
    const context = await browser.newContext({ viewport });
    await context.addInitScript(() => {
      const spy = {
        contexts: 0, oscillators: 0, buffers: 0, freqs: [], gains: [], resumes: 0,
      };
      window.__audioSpy = spy;
      class FakeParam {
        constructor() { this.value = 0; }
        setValueAtTime(v) { this.value = v; }
        linearRampToValueAtTime(v) { this.value = v; }
        exponentialRampToValueAtTime(v) { this.value = v; }
      }
      class FakeCtx {
        constructor() {
          spy.contexts++;
          this.currentTime = 0;
          this.sampleRate = 44100;
          this.state = 'suspended';
          this.destination = { id: 'dest' };
          FakeCtx.instances.push(this);
        }
        createGain() {
          const n = { gain: new FakeParam(), connect: () => {} };
          spy.gains.push(n);
          return n;
        }
        createOscillator() {
          spy.oscillators++;
          const freq = new FakeParam();
          let value = 0;
          Object.defineProperty(freq, 'value', {
            get() { return value; },
            set(v) { value = v; spy.freqs.push(v); },
          });
          const origSet = freq.setValueAtTime.bind(freq);
          freq.setValueAtTime = (v, t) => { origSet(v, t); spy.freqs.push(v); };
          const origRamp = freq.linearRampToValueAtTime.bind(freq);
          freq.linearRampToValueAtTime = (v, t) => { origRamp(v, t); spy.freqs.push(v); };
          return {
            type: 'sine', frequency: freq, detune: new FakeParam(),
            connect: () => {}, start: () => {}, stop: () => {},
          };
        }
        createBuffer(ch, len, rate) {
          spy.buffers++;
          const data = new Float32Array(len);
          return { getChannelData: () => data };
        }
        createBufferSource() {
          return { buffer: null, connect: () => {}, start: () => {}, stop: () => {} };
        }
        createBiquadFilter() {
          const freq = new FakeParam();
          let value = 0;
          Object.defineProperty(freq, 'value', {
            get() { return value; },
            set(v) { value = v; spy.freqs.push(v); },
          });
          return { type: '', frequency: freq, Q: new FakeParam(), connect: () => {} };
        }
        resume() { this.state = 'running'; spy.resumes++; }
      }
      FakeCtx.instances = [];
      window.AudioContext = FakeCtx;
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
    return { page, errors, context, spy: () => page.evaluate(() => ({ ...window.__audioSpy, freqs: [...window.__audioSpy.freqs] })) };
  }

  const click = (page, id) => page.click(`[data-id="${id}"]`);
  const tap = (page, id) => page.tap(`[data-id="${id}"]`);
  const press = async (page, keys, tapFn = click) => {
    const ids = { '+': 'add', '-': 'subtract', '*': 'multiply', '/': 'divide', '=': 'equals', '.': 'decimal', '%': 'percent', '<': 'delete', C: 'clear' };
    for (const k of keys) await tapFn(page, ids[k] ?? `digit-${k}`);
  };
  const value = (page) => page.textContent('.display__value');
  const expr = (page) => page.textContent('.display__expression');
  const mode = (page) => page.getAttribute('.calculator', 'data-mode');

  const pupilOffset = (page) => page.$eval('.calculator__eye-pupil', (p) => {
    const m = new DOMMatrixReadOnly(getComputedStyle(p).transform);
    return { x: m.m41, y: m.m42 };
  });
  const pupilRadius = (page) => page.evaluate(() => {
    const eye = document.querySelector('.calculator__eye').getBoundingClientRect();
    const pupil = document.querySelector('.calculator__eye-pupil').getBoundingClientRect();
    return Math.min((eye.width - pupil.width) / 2, (eye.height - pupil.height) / 2) - 0.5;
  });

  // Six 6s quickly, via clicks or keyboard, optionally with a tap helper.
  const secret = async (page, tapFn = click) => {
    for (let i = 0; i < 6; i++) await tapFn(page, 'digit-6');
  };

  // In Evil Mode a 6 may dodge; dodged presses neither count nor reset the
  // streak, so keep pressing 6 until the hidden sequence flips the mode.
  const secretUntilModeChange = async (p, tapFn = click) => {
    const start = await mode(p);
    for (let i = 0; i < 60; i++) {
      await tapFn(p, 'digit-6');
      if (await mode(p) !== start) return;
    }
    throw new Error('hidden sequence never completed');
  };

  // Read grid positions from inline styles as {row, col, span}.
  const readLayout = (p) => p.evaluate(() => {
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

  const assertValidLayout = (layout) => {
    const cells = new Set();
    for (const [id, c] of Object.entries(layout)) {
      assert.ok(c.row >= 1 && c.row <= 5, `${id}: row out of bounds`);
      assert.ok(c.col >= 1 && c.col <= 4, `${id}: col out of bounds`);
      const key = `${c.row}:${c.col}`;
      assert.ok(!cells.has(key), `overlap at ${key}`);
      cells.add(key);
    }
    assert.equal(cells.size, 19, 'exactly 19 occupied cells');
    const empties = [];
    for (let r = 1; r <= 5; r++) for (let c = 1; c <= 4; c++) if (!cells.has(`${r}:${c}`)) empties.push(`${r}:${c}`);
    assert.equal(empties.length, 1, 'exactly one empty cell');
  };

  const layoutInsideCard = (p) => p.evaluate(() => {
    const card = document.querySelector('.calculator').getBoundingClientRect();
    const disp = document.querySelector('.display').getBoundingClientRect();
    return [...document.querySelectorAll('.key')].every((k) => {
      const r = k.getBoundingClientRect();
      return r.left >= card.left - 1 && r.right <= card.right + 1 &&
             r.top >= card.top - 1 && r.bottom <= card.bottom + 1 &&
             r.top >= disp.bottom - 1;
    });
  });

  // ---------------- desktop ----------------
  const desktop = await openPage();
  const { page } = desktop;

  await check('page loads without script errors', () => assert.deepEqual(desktop.errors, []));
  await check('renders all 19 buttons', async () => assert.equal(await page.locator('.key').count(), 19));

  // Hidden UI checks — must look exactly like Stage 1.
  await check('starts in Normal Mode with no Evil UI visible', async () => {
    assert.equal(await mode(page), null);
    assert.equal(await page.locator('.calculator__mode-toggle').count(), 0, 'no visible mode toggle');
    assert.equal(await page.locator('.calculator__evil-controls').isVisible(), false);
    assert.equal(await page.locator('.calculator__chaos-counter').isVisible(), false);
    assert.equal(await page.locator('.calculator__reset-layout').isVisible(), false);
  });

  // Stage 1 behaviour (keep existing checks passing).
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
    assert.ok(await layoutInsideCard(page));
  });

  // Screenshot Normal desktop.
  await page.keyboard.press('Escape');
  await press(page, '2+3*4=');
  await page.screenshot({ path: `${SHOTS}/normal-desktop.png` });

  // ---------------- hidden trigger ----------------
  await check('six 6s enter Evil Mode, clear display, reveal indicator and counter', async () => {
    await press(page, 'C123'); // leave something on the display
    await secret(page);
    assert.equal(await mode(page), 'evil');
    assert.equal(await value(page), '0', 'display was cleared');
    assert.equal(await page.locator('.calculator__evil-controls').isVisible(), true);
    assert.equal(await page.locator('.calculator__evil-indicator').isVisible(), true);
    assert.equal(await page.locator('.calculator__chaos-counter').isVisible(), true);
    assert.equal(await page.locator('.calculator__reset-layout').isVisible(), true);
  });

  await check('aggression: bar, label and eye appear calm on entry', async () => {
    const a = await page.evaluate(() => {
      const strip = document.querySelector('.calculator__aggression');
      return {
        visible: getComputedStyle(strip).display !== 'none',
        state: strip.dataset.state,
        label: strip.querySelector('.calculator__aggression-label').textContent,
        percent: Number(document.querySelector('.aggression-meter').getAttribute('aria-valuenow')),
        eyeWidth: document.querySelector('.calculator__eye').getBoundingClientRect().width,
      };
    });
    assert.equal(a.visible, true);
    assert.equal(a.state, 'calm');
    assert.equal(a.label, 'CALM');
    assert.equal(a.percent, 0);
    assert.ok(a.eyeWidth > 0, 'eye is visible at zero aggression');
  });

  await check('pupil: follows the cursor with eased movement', async () => {
    const box = await page.$eval('.calculator__eye', (e) => e.getBoundingClientRect().toJSON());
    await page.mouse.move(box.x - 250, box.y + box.height / 2);
    await page.waitForTimeout(650);
    const left = await pupilOffset(page);
    await page.mouse.move(box.x + box.width + 250, box.y + box.height / 2);
    await page.waitForTimeout(650);
    const right = await pupilOffset(page);
    assert.ok(left.x < -0.4, `pupil should look left, got ${left.x}`);
    assert.ok(right.x > 0.4, `pupil should look right, got ${right.x}`);
    calmPupilX = right.x;
  });

  await check('pupil: drifts idly when the cursor stops', async () => {
    const box = await page.$eval('.calculator__eye', (e) => e.getBoundingClientRect().toJSON());
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(1000); // settle near centre, before the first idle drift
    const start = await pupilOffset(page);
    let maxDelta = 0;
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(250);
      const p = await pupilOffset(page);
      maxDelta = Math.max(maxDelta, Math.hypot(p.x - start.x, p.y - start.y));
    }
    assert.ok(maxDelta > 0.2, `idle drift should move the pupil (max ${maxDelta.toFixed(2)}px)`);
  });

  await check('aggression: all five states render as dodges pile up', async () => {
    const seen = new Set();
    for (let i = 0; i < 120; i++) {
      await page.dispatchEvent('[data-id="digit-7"]', 'pointerdown', { bubbles: true });
      seen.add(await page.$eval('.calculator__aggression', (e) => e.dataset.state));
    }
    assert.deepEqual([...seen].sort(), ['alert', 'calm', 'furious', 'hostile', 'suspicious']);
    const final = await page.evaluate(() => ({
      percent: Number(document.querySelector('.aggression-meter').getAttribute('aria-valuenow')),
      label: document.querySelector('.calculator__aggression-label').textContent,
      state: document.querySelector('.calculator__aggression').dataset.state,
      eyeWidth: document.querySelector('.calculator__eye').getBoundingClientRect().width,
    }));
    assert.equal(final.percent, 100);
    assert.equal(final.state, 'furious');
    assert.equal(final.label, 'FURIOUS');
    assert.ok(final.eyeWidth > 0, 'eye stays visible at full aggression');
  });

  await check('pupil: aggression increases tracking reach', async () => {
    const box = await page.$eval('.calculator__eye', (e) => e.getBoundingClientRect().toJSON());
    await page.mouse.move(box.x + box.width + 250, box.y + box.height / 2);
    await page.waitForTimeout(650);
    const furious = await pupilOffset(page);
    assert.ok(furious.x > calmPupilX + 0.5,
      `furious reach ${furious.x.toFixed(2)} should exceed calm ${calmPupilX.toFixed(2)}`);
  });

  await check('pupil: stays inside the eye at every corner', async () => {
    const limit = await pupilRadius(page);
    const box = await page.$eval('.calculator__eye', (e) => e.getBoundingClientRect().toJSON());
    const corners = [
      [box.x - 400, box.y - 400],
      [box.x + box.width + 400, box.y - 400],
      [box.x - 400, box.y + box.height + 400],
      [box.x + box.width + 400, box.y + box.height + 400],
    ];
    for (const [x, y] of corners) {
      await page.mouse.move(x, y);
      await page.waitForTimeout(500);
      const p = await pupilOffset(page);
      assert.ok(Math.hypot(p.x, p.y) <= limit + 0.6,
        `offset ${JSON.stringify(p)} exceeded ${limit.toFixed(2)}`);
    }
  });

  await check('aggression: fades when idle and recovers on interaction', async () => {
    const before = Number(await page.getAttribute('.aggression-meter', 'aria-valuenow'));
    await page.waitForTimeout(3400);
    const idle = Number(await page.getAttribute('.aggression-meter', 'aria-valuenow'));
    assert.ok(idle < before, `idle aggression should fade (${before} -> ${idle})`);
    await page.keyboard.press('Escape');
    const after = Number(await page.getAttribute('.aggression-meter', 'aria-valuenow'));
    assert.ok(after < idle, `a registered press should calm further (${idle} -> ${after})`);
  });

  await check('aggression: strip sits between header and display without overlap', async () => {
    const box = await page.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      return {
        strip: r('.calculator__aggression'),
        bar: r('.calculator__bar'),
        display: r('.display'),
        pad: r('.keypad'),
        card: r('.calculator'),
      };
    });
    assert.ok(box.strip.top >= box.bar.bottom - 0.5);
    assert.ok(box.strip.bottom <= box.display.top + 0.5);
    assert.ok(box.strip.left >= box.card.left && box.strip.right <= box.card.right);
    assert.ok(box.strip.bottom <= box.pad.top);
  });

  await check('Evil Mode: digit-0 is single-width with exactly one empty cell', async () => {
    const layout = await readLayout(page);
    assert.equal(Object.keys(layout).length, 19);
    assert.equal(layout['digit-0'].span, 1);
    assertValidLayout(layout);
  });

  await check('Evil Mode: clicking keys moves them', async () => {
    const before = await readLayout(page);
    for (const id of ['digit-7', 'clear', 'digit-1', 'add', 'equals']) await click(page, id);
    const after = await readLayout(page);
    const changed = Object.keys(before).some((id) =>
      before[id].row !== after[id].row || before[id].col !== after[id].col);
    assert.ok(changed, 'at least one key moved');
    assertValidLayout(after);
  });

  await page.screenshot({ path: `${SHOTS}/evil-desktop.png` });

  await check('Evil Mode: layout stays valid after 100 click attempts', async () => {
    for (let i = 0; i < 100; i++) {
      const ids = await page.$$eval('.key', (els) => els.map((e) => e.dataset.id));
      await click(page, ids[i % ids.length]);
      assertValidLayout(await readLayout(page));
      assert.ok(await layoutInsideCard(page), 'all keys inside card and clear of display');
    }
    assert.ok(Number(await page.textContent('.calculator__chaos-counter')) > 0, 'chaos counter bumped');
  });

  await check('Evil Mode: a dodged press never changes the display', async () => {
    await page.keyboard.press('Escape'); // clear via keyboard (registered, but not six-6s)
    const before = await value(page);
    for (let i = 0; i < 40; i++) {
      const displayBefore = await value(page);
      await page.dispatchEvent('[data-id="digit-7"]', 'pointerdown', { bubbles: true });
      const dodged = await page.$eval('[data-id="digit-7"]', (b) => b.dataset.evilDodged === '1');
      if (dodged) {
        assert.equal(await value(page), displayBefore, 'dodge did not change display');
      }
      await page.dispatchEvent('[data-id="digit-7"]', 'pointerup', { bubbles: true });
    }
    assert.equal(await value(page), before);
  });

  await check('keyboard 2+3*4 Enter = 14 in Evil Mode (never dodges)', async () => {
    await page.keyboard.press('Escape');
    await page.keyboard.type('2+3*4');
    await page.keyboard.press('Enter');
    assert.equal(await value(page), '14');
  });

  await check('chasing buttons until they register still computes correctly', async () => {
    await page.keyboard.press('Escape');
    // Click by on-screen position: find the cell of each wanted button and
    // click its centre, simulating a user chasing the moving key.
    const clickByCell = async (id) => {
      const selector = `[data-id="${id}"]`;
      for (let attempt = 0; attempt < 20; attempt++) {
        const box = await page.$eval(selector, (e) => {
          const r = e.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
        // Inspect the dodge flag right after pointerdown, before any click clears it.
        await page.mouse.move(box.x, box.y);
        await page.dispatchEvent(selector, 'pointerdown', { bubbles: true });
        const dodged = await page.$eval(selector, (b) => b.dataset.evilDodged === '1');
        await page.dispatchEvent(selector, 'pointerup', { bubbles: true });
        if (dodged) continue;
        await page.dispatchEvent(selector, 'click', { bubbles: true });
        return;
      }
      throw new Error(`${id} never registered`);
    };
    await clickByCell('digit-2');
    await clickByCell('add');
    await clickByCell('digit-3');
    await clickByCell('multiply');
    await clickByCell('digit-4');
    await clickByCell('equals');
    assert.equal(await value(page), '14', '2 + 3 × 4 still equals 14');
  });

  await check('Reset Layout restores default and hides Evil UI', async () => {
    await page.click('.calculator__reset-layout');
    assert.equal(await mode(page), null);
    assert.equal(await page.locator('.calculator__evil-controls').isVisible(), false);
    const layout = await readLayout(page);
    assert.deepEqual(layout['digit-0'], { row: 5, col: 1, span: 2 });
    assert.deepEqual(layout['clear'], { row: 1, col: 1, span: 1 });
  });

  await check('six 6s again returns to Normal with default layout and cleared chaos', async () => {
    // Ensure we start in Normal Mode.
    if (await mode(page) === 'evil') await secretUntilModeChange(page);
    assert.equal(await mode(page), null);
    await secret(page);
    assert.equal(await mode(page), 'evil');
    // bump chaos
    for (let i = 0; i < 10; i++) await click(page, 'digit-7');
    assert.ok(Number(await page.textContent('.calculator__chaos-counter')) > 0);
    await secretUntilModeChange(page);
    assert.equal(await mode(page), null);
    assert.equal(await page.locator('.calculator__evil-controls').isVisible(), false);
    const layout = await readLayout(page);
    assert.deepEqual(layout['digit-0'], { row: 5, col: 1, span: 2 });
    assertValidLayout(layout);
  });

  await check('a gap breaks the hidden sequence (no accidental mode switch)', async () => {
    await page.keyboard.press('Escape');
    for (let i = 0; i < 3; i++) await click(page, 'digit-6');
    await page.waitForTimeout(2100); // longer than the 2 s window
    for (let i = 0; i < 3; i++) await click(page, 'digit-6');
    assert.equal(await mode(page), null, 'still Normal');
  });

  await desktop.context.close();

  // ---------------- mobile (touch) ----------------
  for (const size of [{ width: 375, height: 667 }, { width: 320, height: 568 }]) {
    const m = await openPage(size);
    const tag = `${size.width}x${size.height}`;
    const mp = m.page;

    await check(`mobile ${tag}: no horizontal scroll, everything on screen`, async () => {
      const info = await mp.evaluate(() => ({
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
      const small = await mp.evaluate(() =>
        [...document.querySelectorAll('.key')].filter((k) => {
          const r = k.getBoundingClientRect();
          return r.width < 44 || r.height < 44;
        }).length);
      assert.equal(small, 0);
    });
    await check(`mobile ${tag}: no Evil UI at start, tapping works`, async () => {
      assert.equal(await mode(mp), null);
      assert.equal(await mp.locator('.calculator__evil-controls').isVisible(), false);
      for (const id of ['digit-9', 'multiply', 'digit-9', 'equals']) await tap(mp, id);
      assert.equal(await value(mp), '81');
    });

    await mp.keyboard.press('Escape');
    await mp.screenshot({ path: `${SHOTS}/normal-${tag}.png` });

    await check(`mobile ${tag}: hidden six-6s sequence works with touch`, async () => {
      await secret(mp, tap);
      assert.equal(await mode(mp), 'evil');
      assert.equal(await value(mp), '0');
      assert.equal(await mp.locator('.calculator__evil-indicator').isVisible(), true);
      assert.equal(await mp.locator('.calculator__chaos-counter').isVisible(), true);
      assertValidLayout(await readLayout(mp));
      assert.ok(await layoutInsideCard(mp));
    });

    await check(`mobile ${tag}: aggression strip fits and clears the controls`, async () => {
      const info = await mp.evaluate(() => {
        const strip = document.querySelector('.calculator__aggression');
        const r = strip.getBoundingClientRect();
        return {
          visible: getComputedStyle(strip).display !== 'none',
          left: r.left,
          right: r.right,
          bottom: r.bottom,
          displayTop: document.querySelector('.display').getBoundingClientRect().top,
          padTop: document.querySelector('.keypad').getBoundingClientRect().top,
          width: window.innerWidth,
        };
      });
      assert.equal(info.visible, true);
      assert.ok(info.left >= 0 && info.right <= info.width, 'strip stays on screen');
      assert.ok(info.bottom <= info.displayTop + 0.5, 'strip clears the display');
      assert.ok(info.bottom <= info.padTop, 'strip clears the keypad');
    });

    await check(`mobile ${tag}: Evil Mode stays valid after 100 taps`, async () => {
      for (let i = 0; i < 100; i++) {
        const ids = await mp.$$eval('.key', (els) => els.map((e) => e.dataset.id));
        await tap(mp, ids[i % ids.length]);
        assertValidLayout(await readLayout(mp));
        assert.ok(await layoutInsideCard(mp));
      }
    });

    await mp.keyboard.press('Escape');
    await press(mp, '2+3*4=');
    await mp.screenshot({ path: `${SHOTS}/evil-${tag}.png` });

    await check(`mobile ${tag}: keyboard works in Evil Mode`, async () => {
      await mp.keyboard.press('Escape');
      await mp.keyboard.type('2+3*4');
      await mp.keyboard.press('Enter');
      assert.equal(await value(mp), '14');
    });

    await check(`mobile ${tag}: sequence returns to Normal, no horizontal scroll`, async () => {
      await secretUntilModeChange(mp, tap);
      assert.equal(await mode(mp), null);
      const layout = await readLayout(mp);
      assert.deepEqual(layout['digit-0'], { row: 5, col: 1, span: 2 });
      assert.equal(await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
      assert.deepEqual(await mp.evaluate(() => ({
        fits: document.querySelector('.display__value').scrollWidth <= document.querySelector('.display__value').clientWidth,
      })), { fits: true });
    });

    await m.context.close();
  }

  // ---------------- sound effects ----------------
  const audio = await openSoundPage();
  const ap = audio.page;

  await check('sound: no AudioContext created before first interaction', async () => {
    const s = await audio.spy();
    assert.equal(s.contexts, 0);
    assert.equal(s.oscillators, 0);
  });

  await check('sound: a registered press in Normal Mode plays a soft tick', async () => {
    await click(ap, 'digit-5');
    const s = await audio.spy();
    assert.equal(s.contexts, 1, 'context created lazily on first press');
    assert.ok(s.oscillators >= 1, 'an oscillator was created');
    assert.ok(s.resumes >= 1, 'a suspended context was resumed');
    assert.ok(s.freqs.some((f) => f > 0), 'a frequency was set');
  });

  await check('sound: entering Evil Mode plays a sting and shows the mute button', async () => {
    await secret(ap);
    assert.equal(await mode(ap), 'evil');
    assert.equal(await ap.locator('.calculator__mute').isVisible(), true);
    assert.equal(await ap.locator('.calculator__mute').getAttribute('aria-pressed'), 'false');
    const s = await audio.spy();
    assert.ok(s.oscillators + s.buffers > 2, 'the transition added voices');
  });

  await check('sound: mute button exists only in Evil Mode and silences output', async () => {
    await ap.click('.calculator__mute');
    assert.equal(await ap.locator('.calculator__mute').getAttribute('aria-pressed'), 'true');
    const before = await audio.spy();
    for (const id of ['digit-7', 'clear', 'equals', 'digit-3']) await click(ap, id);
    const after = await audio.spy();
    assert.equal(after.oscillators, before.oscillators, 'no new oscillators while muted');
    assert.equal(after.buffers, before.buffers, 'no new noise buffers while muted');
  });

  await check('sound: mute setting survives a reload', async () => {
    await ap.reload({ waitUntil: 'domcontentloaded' });
    await ap.waitForSelector('.keypad .key');
    await secret(ap); // re-enter Evil (display cleared)
    assert.equal(await mode(ap), 'evil');
    assert.equal(await ap.locator('.calculator__mute').getAttribute('aria-pressed'), 'true', 'still muted');
    // unmute for the remaining checks
    await ap.click('.calculator__mute');
    assert.equal(await ap.locator('.calculator__mute').getAttribute('aria-pressed'), 'false');
  });

  await check('sound: a dodge plays a sound and never changes the display', async () => {
    await ap.keyboard.press('Escape');
    const displayBefore = await value(ap);
    let sawDodge = false;
    for (let i = 0; i < 40; i++) {
      const before = await audio.spy();
      await ap.dispatchEvent('[data-id="digit-7"]', 'pointerdown', { bubbles: true });
      const dodged = await ap.$eval('[data-id="digit-7"]', (b) => b.dataset.evilDodged === '1');
      if (dodged) {
        sawDodge = true;
        assert.equal(await value(ap), displayBefore, 'dodged press did not change display');
        const after = await audio.spy();
        assert.ok(after.oscillators + after.buffers > before.oscillators + before.buffers, 'dodge made sound');
      }
      await ap.dispatchEvent('[data-id="digit-7"]', 'pointerup', { bubbles: true });
    }
    assert.ok(sawDodge, 'at least one dodge occurred');
  });

  await check('sound: 20 rapid presses do not all use one frequency', async () => {
    const before = await audio.spy();
    for (let i = 0; i < 20; i++) await ap.keyboard.press('7');
    const after = await audio.spy();
    const fresh = after.freqs.slice(before.freqs.length);
    // Some presses are fake/pity and replace the ordinary tick, so there may
    // be fewer than 20 entries — what matters is that pitches actually vary.
    assert.ok(fresh.length >= 10, 'presses produced several frequencies');
    assert.ok(new Set(fresh.map((f) => Math.round(f))).size > 3, 'pitches varied across presses');
  });

  await check('sound: no console errors with sound enabled', () => assert.deepEqual(audio.errors, []));

  await check('sound: calculations stay correct through rapid presses in both modes', async () => {
    await ap.keyboard.press('Escape');
    await ap.keyboard.type('2+3*4');
    await ap.keyboard.press('Enter');
    assert.equal(await value(ap), '14', 'Evil Mode');
    await secretUntilModeChange(ap);
    assert.equal(await mode(ap), null);
    await ap.keyboard.press('Escape');
    await ap.keyboard.type('2+3*4');
    await ap.keyboard.press('Enter');
    assert.equal(await value(ap), '14', 'Normal Mode');
  });

  await audio.context.close();

  // ---------------- reduced motion ----------------
  const reduced = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
  });
  const rp = await reduced.newPage();
  const reducedErrors = [];
  rp.on('pageerror', (e) => reducedErrors.push(e.message));
  await rp.goto(URL, { waitUntil: 'domcontentloaded' });
  await rp.waitForSelector('.keypad .key');

  await check('pupil: reduced motion keeps the pupil still', async () => {
    await secret(rp);
    assert.equal(await mode(rp), 'evil');
    const box = await rp.$eval('.calculator__eye', (e) => e.getBoundingClientRect().toJSON());
    await rp.mouse.move(box.x - 300, box.y + box.height / 2);
    await rp.waitForTimeout(800);
    const tracked = await pupilOffset(rp);
    await rp.waitForTimeout(3200);
    const idle = await pupilOffset(rp);
    assert.deepEqual(tracked, { x: 0, y: 0 });
    assert.deepEqual(idle, { x: 0, y: 0 });
    assert.deepEqual(reducedErrors, []);
  });

  await reduced.close();

  await browser.close();

  for (const r of results) console.log(r.join('  '));
  const failed = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
