// Plays the built file in the installed Chrome, start to finish, and checks what a unit test cannot:
// no errors, no network, nothing cut off or overlapping, and the same pictures every time.
//
//   npm run smoke                      screenshots go to a temporary folder (printed at the end)
//   CHROME=/path OUT=/folder npm run smoke
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { layoutProblems } from './layout.mjs';

const PAGE = new URL('../dist/index.html', import.meta.url).href;
const OUT = process.env.OUT || `${tmpdir()}/be-the-heart-smoke`;
const SIZES = {
  desktop: { width: 1440, height: 810, deviceScaleFactor: 1 },
  phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
await mkdir(OUT, { recursive: true });

const launch = () => puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable',
  args: [`--use-angle=${process.env.ANGLE || 'gl'}`, '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
});

async function open(browser, options, size = SIZES.desktop) {
  const page = await browser.newPage();
  page.setDefaultTimeout(90_000);                            // a computer without a graphics card needs time
  const problems = [];
  page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
  page.on('console', (m) => { if (['error', 'warn'].includes(m.type())) problems.push(`${m.type()}: ${m.text()}`); });
  page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) problems.push(`request: ${r.url()}`); });
  await page.setViewport(size);
  await page.goto(`${PAGE}?${options}`);
  return { page, problems };
}

const ready = (page) => page.waitForFunction('window.bth');

// Steps frames until `until` (code run in the page) is true. Draws only at the end.
const advance = (page, until, limit = 200) => page.evaluate((code, max) => {
  const test = new Function(`return (${code})`);
  const stop = window.bth.clock + max;
  while (!test()) {
    if (window.bth.clock > stop) throw new Error(`never happened: ${code} (phase ${window.bth.phase})`);
    window.bth.frame(1 / 30);
  }
  window.bth.render();
}, until, limit);
const wait = (page, seconds) => advance(page, `(window.goal ??= bth.clock + ${seconds}) <= bth.clock && !(window.goal = undefined)`);

const MOMENTS = [
  ['01-title', "bth.phase === 'title' && bth.clock > 2"],
  ['02-stop', "bth.phase === 'stop' && bth.clock > 6.6"],
  ['03-call', "bth.phase === 'call' && document.getElementById('sayMain').textContent && (window.a ??= bth.clock) < bth.clock - 1.6"],
  ['04-now-press', "bth.phase === 'call' && window.a < bth.clock - 4.6"],
  ['05-first-press', "bth.phase === 'rhythm' && bth.sim().presses.length === 3"],
  ['06-rhythm', "bth.phase === 'rhythm' && bth.sim().flow > 0.75"],
  ['07-ask', "bth.phase === 'ask' && (window.b ??= bth.clock) < bth.clock - 2"],
  ['08-hands-off', "bth.phase === 'hold' && document.getElementById('saySmall').textContent === '3' && (window.c ??= bth.clock) < bth.clock - .5"],
  ['09-almost-stops', "bth.phase === 'hold' && document.getElementById('saySmall').textContent.length > 9 && (window.d ??= bth.clock) < bth.clock - 1"],
  ['10-bring-back', "bth.phase === 'keep' && (window.e ??= bth.clock) < bth.clock - 2"],
  ['11-gasp', "bth.phase === 'keep' && window.e < bth.clock - 28"],
  ['12-almost', "bth.phase === 'keep' && window.e < bth.clock - 53"],
  ['13-end', "bth.phase === 'end' && (window.f ??= bth.clock) < bth.clock - 2"],
];

async function wholeLesson(browser, name, size, lang) {
  const { page, problems } = await open(browser, `manual&demo&lang=${lang}`, size);
  await ready(page);
  for (const [moment, until] of MOMENTS) {
    await advance(page, until);
    await page.screenshot({ path: `${OUT}/${name}-${lang}-${moment}.png` });
    problems.push(...(await layoutProblems(page)).map((p) => `${moment} ${p}`));
  }
  const seen = await page.evaluate(() => ({
    phases: bth.events.filter((e) => e.type === 'phase').map((e) => e.value),
    answers: bth.events.filter((e) => e.type === 'answer').length,
    presses: bth.events.filter((e) => e.type === 'press').length,
    title: document.getElementById('endTitle').textContent,
    lang: document.documentElement.lang,
  }));
  assert.deepEqual(seen.phases, ['title', 'stop', 'call', 'rhythm', 'ask', 'hold', 'keep', 'end']);
  assert.equal(seen.answers, 1);
  assert.ok(seen.presses > 110, `${seen.presses} presses`);
  assert.match(seen.title, lang === 'fr' ? /secours/ : /kept the blood moving/);
  assert.equal(seen.lang, lang);
  assert.deepEqual(problems, []);
  await page.close();
}

const digest = async (page) => createHash('sha256').update(await page.screenshot()).digest('hex');

const checks = {
  'whole lesson, desktop, English': (browser) => wholeLesson(browser, 'desktop', SIZES.desktop, 'en'),
  'whole lesson, desktop, French': (browser) => wholeLesson(browser, 'desktop', SIZES.desktop, 'fr'),
  'whole lesson, phone, English': (browser) => wholeLesson(browser, 'phone', SIZES.phone, 'en'),
  'whole lesson, phone, French': (browser) => wholeLesson(browser, 'phone', SIZES.phone, 'fr'),

  'the same frames twice give the same pictures, text and transitions included': async (browser) => {
    const run = async (pauseMs) => {
      const { page, problems } = await open(browser, 'manual&demo&lang=en', { width: 960, height: 540, deviceScaleFactor: 1 });
      await ready(page);
      const pictures = [];
      for (const at of [0.3, 5.15, 5.6, 8.6, 14.2, 21, 21.2]) {
        await advance(page, `bth.clock >= ${at}`);
        await new Promise((r) => setTimeout(r, pauseMs));      // real time passing must not matter
        pictures.push(await digest(page));
      }
      const events = await page.evaluate(() => JSON.stringify(bth.events));
      assert.deepEqual(problems, []);
      await page.close();
      return { pictures, events };
    };
    const [a, b] = [await run(0), await run(260)];
    assert.equal(a.events, b.events);
    assert.deepEqual(a.pictures, b.pictures);
    assert.equal(new Set(a.pictures).size, a.pictures.length, 'every moment looks different');
  },

  '1920x1080 at pixel ratio 1 and 2, clean': async (browser) => {
    for (const ratio of [1, 2]) {
      const { page, problems } = await open(browser, 'manual&demo&clean', { width: 1920, height: 1080, deviceScaleFactor: ratio });
      await ready(page);
      await advance(page, "bth.phase === 'rhythm' && bth.sim().flow > 0.6");
      const state = await page.evaluate(() => ({
        w: document.getElementById('stage').width, h: document.getElementById('stage').height,
        words: [...document.querySelectorAll('.layer, #say, #hud, #corner, #credit')].filter((n) => n.checkVisibility({ visibilityProperty: true, opacityProperty: true })).length,
      }));
      assert.deepEqual(state, { w: 1920 * ratio, h: 1080 * ratio, words: 0 });
      await page.screenshot({ path: `${OUT}/clean-${ratio}x.png` });
      assert.deepEqual(problems, []);
      await page.close();
    }
  },

  'giving up is handled kindly, and "Try again" works': async (browser) => {
    const { page, problems } = await open(browser, 'manual&lang=en&seconds=20');
    await ready(page);
    await advance(page, 'bth.clock > 1');
    await page.evaluate(() => bth.push());
    await advance(page, "bth.phase === 'call' && (window.a ??= bth.clock) < bth.clock - 2");
    await page.evaluate(() => bth.push());
    await advance(page, "bth.phase === 'ask'");               // one press only: moves on by itself
    await page.evaluate(() => { bth.answer(0); bth.answer(2); });         // the first answer counts
    assert.deepEqual(await page.$$eval('#ask .opts button', (all) => all.map((b) => b.getAttribute('aria-pressed'))), ['true', 'false', 'false'], 'the picked answer lights up');
    await advance(page, "bth.phase === 'end' && (window.f ??= bth.clock) < bth.clock - 2");
    assert.match(await page.$eval('#endTitle', (n) => n.textContent), /kept stopping/);
    assert.equal(await page.$eval('#statRate', (n) => n.textContent), '0');
    await page.screenshot({ path: `${OUT}/gave-up.png` });
    problems.push(...(await layoutProblems(page)));
    await page.click('#again');
    assert.equal(await page.evaluate(() => bth.phase), 'title');
    assert.deepEqual(problems, []);
    await page.close();
  },

  'pressing much too fast is not praised, and pressing during the stop is not called a stop': async (browser) => {
    for (const lang of ['en', 'fr']) {
      const { page, problems } = await open(browser, `manual&lang=${lang}&seconds=30`);
      await ready(page);
      // Presses at `rate` a minute until `until` is true.
      const pressing = (rate, until) => page.evaluate((gap, code) => {
        const test = new Function(`return (${code})`);
        for (let next = bth.clock, stop = bth.clock + 90; !test(); bth.frame(1 / 60)) {
          if (bth.clock > stop) throw new Error(`never happened: ${code} (phase ${bth.phase})`);
          if (bth.clock >= next) { bth.push(); next += gap; }
        }
        bth.render();
      }, 60 / rate, until);
      await advance(page, 'bth.clock > 1');
      await page.evaluate(() => bth.push());
      await advance(page, "bth.phase === 'call' && (window.a ??= bth.clock) < bth.clock - 2");
      await pressing(110, "bth.phase === 'ask'");
      await page.evaluate(() => bth.answer(2));
      await pressing(110, "bth.phase === 'hold' && (window.h ??= bth.clock) < bth.clock - 6");
      assert.match(await page.$eval('#sayMain', (n) => n.textContent), lang === 'fr' ? /le sang a circulé/ : /blood kept moving/);
      await page.screenshot({ path: `${OUT}/kept-moving-${lang}.png` });
      problems.push(...(await layoutProblems(page)).map((p) => `kept moving ${p}`));
      await pressing(146, "bth.phase === 'end'");
      await wait(page, 2);
      assert.match(await page.$eval('#endTitle', (n) => n.textContent), lang === 'fr' ? /trop vite/ : /too fast/);
      assert.ok(Math.abs(Number(await page.$eval('#statRate', (n) => n.textContent)) - 146) < 5);
      await page.screenshot({ path: `${OUT}/too-fast-${lang}.png` });
      problems.push(...(await layoutProblems(page)).map((p) => `too fast ${p}`));
      assert.deepEqual(problems, []);
      await page.close();
    }
  },

  'real time: SPACE starts it, the language switch works': async (browser) => {
    const { page, problems } = await open(browser, 'lang=en');
    await page.waitForSelector('body[data-phase=title]');
    await page.bringToFront();
    await page.click('[data-lang=fr]');
    assert.equal(await page.$eval('h1', (n) => n.textContent), 'Soyez le cœur');
    await page.keyboard.press('Space');
    await page.waitForSelector('body[data-phase=call]');
    // Somebody who presses on and on takes over. How soon depends on how fast this computer draws.
    const taken = page.waitForSelector('body[data-phase=rhythm]').then(() => true, () => false);
    let there = false;
    taken.then(() => { there = true; });
    while (!there) {
      await page.keyboard.press('Space');
      await new Promise((r) => setTimeout(r, 540));
    }
    assert.ok(await taken, 'pressing SPACE takes over');
    assert.equal(await page.evaluate(() => typeof window.bth), 'undefined');
    assert.deepEqual(problems, []);
    await page.close();
  },
};

checks['real time: a tap starts it on a phone'] = async (browser) => {
  const { page, problems } = await open(browser, 'lang=en', SIZES.phone);
  await page.waitForSelector('body[data-phase=title]');
  assert.equal(await page.$eval('#start', (n) => n.textContent), 'Tap to begin');
  await page.touchscreen.tap(195, 260);                      // anywhere on the body, not only the button
  await page.waitForSelector('body[data-phase=stop]');
  assert.deepEqual(problems, []);
  await page.close();
};

for (const [lang, size] of [['en', 'desktop'], ['fr', 'phone']]) {
  checks[`?study, ${size}, ${lang}: questions, lesson, questions, one line`] = async (browser) => {
    const { page, problems } = await open(browser, `manual&demo&study&seconds=8&lang=${lang}`, SIZES[size]);
    await ready(page);
    const look = async (name) => {
      await page.screenshot({ path: `${OUT}/study-${size}-${name}.png`, fullPage: false });
      problems.push(...(await layoutProblems(page)).map((p) => `${name} ${p}`));
    };
    const reply = async (rate, stop, sure) => {
      assert.equal(await page.$eval('#survey .key', (n) => n.disabled), true);
      if (rate) await page.type('#studyRate', String(rate));
      await page.evaluate((a, b) => {
        document.querySelectorAll('#survey .opts:not(.ten) button')[a].click();
        document.querySelectorAll('#survey .ten button')[b - 1].click();
      }, stop, sure);
      await wait(page, 0.6);
    };
    await wait(page, 1);
    await reply(null, 3, 4);
    await look('1-before');
    await page.$eval('#survey .key', (n) => n.click());
    await advance(page, "bth.phase === 'end' && (window.f ??= bth.clock) < bth.clock - 2");
    await look('2-results');
    await page.$eval('#toSurvey', (n) => n.click());
    await wait(page, 1);
    await reply(110, 2, 8);
    await look('3-after');
    await page.$eval('#survey .key', (n) => n.click());
    await wait(page, 0.6);
    await look('4-line');
    const line = await page.$eval('#survey output', (n) => n.textContent);
    assert.match(line, new RegExp(`^Be the Heart test \\(${lang}\\) \\| before: rate unknown, stop: does not know, sure 4/10 \\| after: 110/min, stop: almost stops, sure 8/10 \\| played: \\d+ presses a minute \\(1\\d\\d/min between pauses\\), \\d+% in rhythm, longest pause \\d\\.\\d s, good blood flow \\d+% of the time, guess: almost stops$`));
    assert.deepEqual(problems, []);
    await page.close();
  };
}

// Three at a time, each in its own browser, because Chrome pauses tabs that are not in front.
const only = process.argv[2];
const queue = Object.entries(checks).filter(([name]) => !only || name.includes(only));
let failed = 0;
await Promise.all([0, 1, 2].map(async () => {
  const browser = await launch();
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [name, check] = next;
    const from = performance.now();
    try {
      await check(browser);
      console.log(`ok    ${name} (${((performance.now() - from) / 1000).toFixed(1)} s)`);
    } catch (error) {
      failed++;
      console.log(`FAIL  ${name}\n      ${String(error.message).slice(0, 1800).replace(/\n/g, '\n      ')}`);
    }
  }
  await browser.close();
}));
await writeFile(`${OUT}/README.txt`, 'Screenshots from npm run smoke.\n');
console.log(`${failed ? `${failed} failed` : 'all passed'}. Screenshots: ${OUT}`);
process.exit(failed ? 1 : 0);
