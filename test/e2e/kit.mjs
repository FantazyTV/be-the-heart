// What every browser test needs: a server of its own, Chrome, and pages that write down each problem.
//
// The tests must also pass on a slow computer without a graphics card (ANGLE=swiftshader), such as
// GitHub's. So they wait for things to happen instead of counting seconds, watch for short moments from
// inside the page (moment), and check exact times only if the computer did not stand still (ifSteady).
import { mkdir } from 'node:fs/promises';
import { loadavg, tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { rateOf } from '../../shared/rhythm.ts';
import { choices, findProblems, layoutProblems } from '../layout.mjs';
import { startServer } from '../../tools/server.mjs';

export const OUT = process.env.OUT || `${tmpdir()}/be-the-heart-e2e`;
export const SLOW = process.env.ANGLE === 'swiftshader';      // everything is drawn by the processor
export const SIZES = {
  wall: { width: 1920, height: 1080, deviceScaleFactor: 1 },
  laptop: { width: 1366, height: 768, deviceScaleFactor: 1 },
  small: { width: 1366, height: 650, deviceScaleFactor: 1 },   // the same laptop, with the browser's own bars
  phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
export const TURN = SLOW ? 20 : 10;                          // seconds of a turn: time to reload a page meanwhile
const PATIENCE = SLOW ? 90_000 : 30_000;                     // ms until we say that something will never happen
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const FLAGS = [`--use-angle=${process.env.ANGLE || 'gl'}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
  // several pages at once must all keep running, also the ones that are not in front
  '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling',
  // phones find the big screen by its address. Its hidden form needs mDNS, which test machines often do not have
  '--disable-features=WebRtcHideLocalIpsWithMdns',
  // without a graphics card this draws a phone 60 times a second instead of twice
  ...(SLOW ? ['--disable-gpu-compositing'] : [])];

export const wait = (seconds) => new Promise((r) => setTimeout(r, seconds * 1000));

export async function lab(start = startServer) {
  await mkdir(OUT, { recursive: true });
  const [server, browser] = await Promise.all([start(), puppeteer.launch({ executablePath: CHROME, args: FLAGS })]);
  const problems = [];
  const pages = [];

  // Every visitor is a separate person: own storage, own language.
  async function visit(who, path, { size = SIZES.wall, lang = 'en-CA', expect = [], webgl = true } = {}) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    page.setDefaultTimeout(PATIENCE);
    await page.setViewport(size);
    await page.setExtraHTTPHeaders({ 'Accept-Language': lang });
    await page.evaluateOnNewDocument((l) => Object.defineProperty(navigator, 'languages', { get: () => [l] }), lang);
    // All pages share a few cores: draw the bodies with fewer pixels and less often. The layout stays exactly the same.
    if (SLOW) await page.evaluateOnNewDocument(() => {
      Object.defineProperty(window, 'devicePixelRatio', { get: () => 0.2 });
      const next = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (draw) => setTimeout(() => next(draw), 50);
    });
    await page.evaluateOnNewDocument(() => {
      // Times when this page could not run, or when the server said nothing although the class was playing.
      window.stalls = [];
      const note = (from, now) => { if (now - from > 150) window.stalls.push({ end: Date.now(), seconds: (now - from) / 1000 }); };
      let last = performance.now();
      setInterval(() => { note(last, performance.now()); last = performance.now(); }, 20);
      const listen = (socket) => {
        let heard = 0;
        socket.addEventListener('message', ({ data }) => {
          const playing = String(data).startsWith('{"t":"now"');
          if (playing && heard) note(heard, performance.now());
          heard = playing ? performance.now() : 0;
        });
      };
      window.sockets = [];                                   // so a test can cut the connection, see offline()
      for (const name of ['WebSocket', 'RTCPeerConnection']) {
        window[name] = class extends window[name] {
          constructor(...a) {
            super(...(window.offline && name === 'WebSocket' ? [`${location.origin.replace('http', 'ws')}/no-network`] : a));
            window.sockets.push(this);
            if (name === 'WebSocket') listen(this);
          }
        };
      }
    });
    if (!webgl) await page.evaluateOnNewDocument(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/.test(kind) ? null : real.call(this, kind, ...a); };
    });
    page.on('pageerror', (e) => problems.push(`${who}: ${e.message}`));
    page.on('console', (m) => {
      if (!['error', 'warn'].includes(m.type()) || expect.some((e) => e.test(m.text()))) return;
      if (SLOW && m.text().includes('GPU stall due to ReadPixels')) return;                // how software shows 3D
      problems.push(`${who} ${m.type()}: ${m.text()}`);
    });
    page.on('request', (r) => { if (!r.url().startsWith(server.url) && !/^(data|blob):/.test(r.url())) problems.push(`${who} asked ${r.url()}`); });
    await page.goto(server.url + path, { waitUntil: 'load' });
    page.who = who;
    pages.push(page);
    return page;
  }

  // Saves a picture and checks that every word can be read.
  async function look(page, name, options) {
    if (process.env.PICTURES !== '0')                        // PICTURES=0: too slow without a graphics card
      await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: options?.full ?? false });
    for (const problem of await layoutProblems(page, options)) problems.push(`${name} ${problem}`);
  }

  // Something that does not last. Resolves with what `read` finds at the moment `test` becomes true. Both run
  // inside the page after every change to it, together with the check of the words, so a slow computer
  // misses nothing. Ask for a moment before it can happen, and await it later. `test`: code or a selector.
  function moment(page, name, test, read = () => true, options) {
    const code = `${typeof test === 'string' ? `document.querySelector('${test}')` : `(${test})()`} && { value: (${read})(), found: (${findProblems})(${choices(options).map((x) => JSON.stringify(x))}) }`;
    const seen = page.waitForFunction(code, { timeout: 2 * PATIENCE, polling: 'mutation' }).then(async (handle) => {
      const { value, found } = await handle.jsonValue();
      problems.push(...found.map((problem) => `${name} ${problem}`));
      if (process.env.PICTURES !== '0') await page.screenshot({ path: `${OUT}/${name}.png` });
      return value;
    }, (error) => { throw new Error(`${page.who} never came to "${name}": ${error.message}`); });
    seen.catch(() => {});                                    // whoever awaits it hears about it
    return seen;
  }

  const open = () => pages.filter((page) => !page.isClosed());
  // For exact times. Looks how long these pages, or the server behind them, stood still since `from`
  // (Date.now()). Up to 0.4 s nothing changes. Up to 1 s, `check` gets the seconds that this may add: once on
  // the way to a phone and once on the way back. After more than that a time says nothing: skipped, and said so.
  async function ifSteady(who, from, what, check) {
    const all = await Promise.all(who.map(async (page) => (await page.evaluate(() => window.stalls)).map((stall) => ({ ...stall, who: page.who }))));
    const [worst] = all.flat().filter(({ end, seconds }) => end >= from && seconds > 0.4).sort((a, b) => b.seconds - a.seconds);
    if (!worst || worst.seconds <= 1) check(worst ? 2 * worst.seconds : 0);
    else console.log(`      skipped: ${what}. ${worst.who} stood still for ${worst.seconds.toFixed(1)} s, ${((worst.end - from) / 1000).toFixed(0)} s after the start`);
  }

  // For a failed test: was it the app, or was the computer too busy?
  const report = () => Promise.all(open().map(async (page) => {
    const [stalls, sockets, seconds] = await page.evaluate(() => [window.stalls.map((s) => ({ ...s, ago: (Date.now() - s.end) / 1000 })),
      window.sockets.length, performance.now() / 1000]).catch(() => [[], 0, 0]);
    const worst = stalls.sort((a, b) => b.seconds - a.seconds).slice(0, 3).map((s) => `${s.seconds.toFixed(1)} s, ${s.ago.toFixed(0)} s ago`);
    return `${page.who}: open for ${seconds.toFixed(0)} s, ${sockets} connections, stood still ${stalls.length} times ${worst.length ? `(${worst.join('; ')})` : ''}`;
  }));

  return {
    ...server, browser, problems, visit, look, moment, ifSteady, report,
    async close() { await Promise.all([browser.close(), server.stop()]); },
  };
}

export const text = (page, selector) => page.$eval(selector, (n) => n.textContent.trim());
export const until = (page, test, ...args) => page.waitForFunction(test, { polling: 50 }, ...args);

// Joins a room as a person would: open the link, type a name, tap Join.
export async function join(l, code, name, { path = `/j/${code}`, ...options } = {}) {
  const page = await l.visit(name || 'animal', path, { size: SIZES.phone, ...options });
  await page.waitForSelector('body[data-state=join]');
  if (name) await page.type('#name', name);
  await page.click('#joinGo');
  await page.waitForSelector('body[data-state=lobby], body[data-state=wait], body[data-state=heart], body[data-state=all]');
  return page;
}

// A phone without a network, until `seen` (a moment on another screen) has come. Then it must find its way back
// alone. Chrome complains about every try: visit it with expect: LOST.
export const LOST = [/WebSocket connection to .*no-network/];
export async function offline(page, seen) {
  await page.evaluate(() => { window.offline = true; for (const socket of window.sockets) socket.close(); });
  await seen;
  await page.evaluate(() => { window.offline = false; });
}

// Presses the way a person does, straight in the page, so the timing does not depend on this script.
// The page keeps pressing whenever it may; `late` waits that long after becoming the heart.
// It remembers when it pressed, to compare with what the big screen says.
export const tapper = (page, { rate = 110, late = 0.35 } = {}) => page.evaluate((bpm, delay) => {
  let next = 0;
  let since = 0;
  window.pressed = [];
  window.stalls = [];                                        // how slowly the page opened does not matter
  clearInterval(window.tapping);
  window.tapping = setInterval(() => {
    const state = document.body.dataset.state;
    const now = performance.now();
    if (state !== 'heart' && state !== 'all') { since = 0; return; }
    const beat = 60000 / bpm;
    if (state === 'all') {                                   // everyone follows the same clock, as a class follows the ring
      if (Math.floor(Date.now() / beat) === since) return;
      since = Math.floor(Date.now() / beat);
    } else {
      if (!since) { since = now; next = now + delay * 1000; }
      if (now < next) return;
      next = Math.max(next, now - beat / 2) + beat;          // after a stall, go on. Nobody presses faster to catch up
    }
    window.pressed.push(Date.now());
    document.getElementById('now').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
  }, 5);
}, rate, late);

// What the page shows during some seconds, about ten times a second: one list of numbers for each selector.
export const readings = (page, selectors, seconds) => page.evaluate(async (all, length) => {
  const lists = all.map(() => []);
  for (const end = performance.now() + length * 1000; performance.now() < end;) {
    all.forEach((selector, i) => lists[i].push(parseFloat(document.querySelector(selector).textContent)));
    await new Promise((r) => setTimeout(r, 100));
  }
  return lists;
}, selectors, seconds);

// How fast someone really pressed, up to a moment (Date.now()).
export async function realRate(page, at) {
  const times = (await page.evaluate(() => window.pressed)).filter((time) => time <= at).map((time) => time / 1000);
  return rateOf(times, at / 1000);
}

export async function run(name, test, start) {
  const from = performance.now();
  const l = await lab(start);
  let failed = null;
  try {
    await test(l);
    if (l.problems.length) failed = new Error(l.problems.join('\n'));
  } catch (error) {
    failed = error;
    if (l.problems.length) failed.message += `\nalso:\n${l.problems.join('\n')}`;
  }
  if (failed) failed.message += `\n${(await l.report()).join('\n')}\nload ${loadavg().map((n) => n.toFixed(0)).join(' ')}`;
  await l.close();
  const took = `${((performance.now() - from) / 1000).toFixed(1)} s`;
  console.log(failed ? `FAIL  ${name} (${took})\n      ${`${failed.message}\n${String(failed.stack).split('\n').filter((line) => line.includes('/test/e2e/')).join('\n')}`.slice(0, 2500).replace(/\n/g, '\n      ')}` : `ok    ${name} (${took})`);
  process.exitCode = failed ? 1 : 0;
}
