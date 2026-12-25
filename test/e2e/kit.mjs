// What every browser test needs: a server of its own, Chrome, and pages that write down each problem.
import { mkdir } from 'node:fs/promises';
import { loadavg, tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { layoutProblems } from '../layout.mjs';
import { startServer } from '../../tools/server.mjs';

export const OUT = process.env.OUT || `${tmpdir()}/be-the-heart-e2e`;
export const SIZES = {
  wall: { width: 1920, height: 1080, deviceScaleFactor: 1 },
  laptop: { width: 1366, height: 768, deviceScaleFactor: 1 },
  phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const CHROME = process.env.CHROME || '/usr/bin/google-chrome-stable';
const FLAGS = [`--use-angle=${process.env.ANGLE || 'gl'}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
  // several pages at once must all keep running, also the ones that are not in front
  '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling',
  // phones find the big screen by its address. Its hidden form needs mDNS, which test machines often do not have
  '--disable-features=WebRtcHideLocalIpsWithMdns'];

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
    await page.setViewport(size);
    await page.setExtraHTTPHeaders({ 'Accept-Language': lang });
    await page.evaluateOnNewDocument((l) => Object.defineProperty(navigator, 'languages', { get: () => [l] }), lang);
    await page.evaluateOnNewDocument(() => {                 // so a test can cut the connection
      window.sockets = [];
      for (const name of ['WebSocket', 'RTCPeerConnection']) {
        window[name] = class extends window[name] { constructor(...a) { super(...a); window.sockets.push(this); } };
      }
      window.frozen = [];                                    // times this page could not run at all: a busy computer
      let last = performance.now();
      setInterval(() => {
        const now = performance.now();
        if (now - last > 700) window.frozen.push(`${((now - last) / 1000).toFixed(1)} s at ${(now / 1000).toFixed(0)} s`);
        last = now;
      }, 50);
    });
    if (!webgl) await page.evaluateOnNewDocument(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...a) { return /webgl/.test(kind) ? null : real.call(this, kind, ...a); };
    });
    page.on('pageerror', (e) => problems.push(`${who}: ${e.message}`));
    page.on('console', (m) => {
      if (!['error', 'warn'].includes(m.type()) || expect.some((e) => e.test(m.text()))) return;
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

  // For a failed test: was it the app, or was the computer too busy?
  const report = () => Promise.all(pages.filter((page) => !page.isClosed()).map(async (page) => {
    const [frozen, sockets, seconds] = await page.evaluate(() => [window.frozen, window.sockets.length, Math.round(performance.now() / 1000)]).catch(() => [[], 0, 0]);
    return `${page.who}: open for ${seconds} s, ${sockets} connections, frozen ${frozen.join(', ') || 'never'}`;
  }));

  return {
    ...server, browser, problems, visit, look, report,
    async close() { await Promise.all([browser.close(), server.stop()]); },
  };
}

export const text = (page, selector) => page.$eval(selector, (n) => n.textContent.trim());
export const until = (page, test, ...args) => page.waitForFunction(test, { timeout: 20_000, polling: 50 }, ...args);

// Joins a room as a person would: open the link, type a name, tap Join.
export async function join(l, code, name, { path = `/j/${code}`, ...options } = {}) {
  const page = await l.visit(name || 'animal', path, { size: SIZES.phone, ...options });
  await page.waitForSelector('body[data-state=join]');
  if (name) await page.type('#name', name);
  await page.click('#joinGo');
  await page.waitForSelector('body[data-state=lobby], body[data-state=wait], body[data-state=heart], body[data-state=all]');
  return page;
}

// Presses the way a person does, straight in the page, so the timing does not depend on this script.
// The page keeps pressing whenever it may; `late` waits that long after becoming the heart.
export const tapper = (page, { rate = 110, late = 0.35 } = {}) => page.evaluate((bpm, delay) => {
  let next = 0;
  let since = 0;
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
      next += beat;
    }
    document.getElementById('now').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
  }, 5);
}, rate, late);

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
