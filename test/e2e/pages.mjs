// The other pages: front page, pillow mode, results, the lesson on the website, offline use.
import assert from 'node:assert/strict';
import { readings, run, SIZES, text, until, wait } from './kit.mjs';

const PAGE = { scrolls: 'main, footer' };
const shown = async (page) => {                              // scroll once, so pictures that load late are there
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
    scrollTo(0, 0);
  });
  await wait(0.3);
};

const suites = {
  'front page, French and English, large and small': async (l) => {
    const wide = await l.visit('front', '/');
    await until(wide, () => /Blood flow/.test(document.getElementById('live').textContent));
    await wait(1);
    await l.look(wide, 'front-1', PAGE);
    await wide.bringToFront();
    const mine = l.moment(wide, 'front-1-pressing', () => document.getElementById('hint').textContent === 'You are the heart now.', undefined, PAGE);
    await wide.keyboard.press('Space');
    await mine;
    // Ten more presses, 110 a minute, by the page's own clock. What it says is compared with what happened.
    const { live, times, slowest, skipped } = await wide.evaluate(async () => {
      let [slowest, skipped] = [0, 0];                       // seconds: the longest picture, and time the page left out
      let last = performance.now();
      let drawing = true;
      requestAnimationFrame(function draw() {
        const took = (performance.now() - last) / 1000;
        slowest = Math.max(slowest, took);
        skipped += Math.max(0, took - 0.25);
        last = performance.now();
        if (drawing) requestAnimationFrame(draw);
      });
      const times = [];
      for (let next = last; times.length < 10; next = Math.max(next + 60000 / 110, performance.now())) {
        await new Promise((r) => setTimeout(r, next - performance.now()));
        times.push(performance.now() / 1000);
        for (const type of ['keydown', 'keyup']) document.body.dispatchEvent(new KeyboardEvent(type, { code: 'Space', bubbles: true, cancelable: true }));
      }
      await new Promise((r) => setTimeout(r, 300));          // the words follow five times a second
      drawing = false;
      return { live: document.getElementById('live').textContent, times, slowest, skipped };
    });
    assert.match(live, /^\d+ presses a minute\. Blood flow: \d+%\.$/);
    // Its clock moves on with each picture, by a quarter of a second at most. So slow pictures shift each
    // press a little, and very slow ones make the speed look higher.
    const time = times.at(-1) - times.at(-7);                // the page looks at the last seven presses
    const real = 6 * 60 / time;
    const spare = 5 + real * (slowest / time);
    const said = parseInt(live, 10);
    if (slowest < 0.6) assert.ok(said >= real - spare && said <= real * (time / (time - skipped)) + spare, `we pressed ${real.toFixed(0)} times a minute, give or take ${spare.toFixed(0)}: ${live}`);
    else console.log(`      skipped: the speed on the front page. One picture took ${slowest.toFixed(1)} s`);
    const before = await text(wide, '#pauseSay');
    assert.match(before, /^Stop for 5\ss, and the flow falls from 9\d% to \d%\. It takes (9|10|11) presses/);
    await wide.focus('#stop');
    for (let i = 0; i < 6; i++) await wide.keyboard.press('ArrowLeft');
    assert.match(await text(wide, '#pauseSay'), /^Stop for 2\ss/);
    await wide.type('#code', 'nope');
    await wide.keyboard.press('Enter');
    assert.match(await text(wide, '#codeNote'), /five letters/);
    await shown(wide);
    await l.look(wide, 'front-2-whole', { ...PAGE, full: true });
    await wide.browserContext().close();

    const small = await l.visit('front small', '/', { size: SIZES.phone, lang: 'fr-CA' });
    await until(small, () => /Débit/.test(document.getElementById('live').textContent));
    await l.look(small, 'front-3-fr-phone', PAGE);
    await shown(small);
    await l.look(small, 'front-4-fr-phone-whole', { ...PAGE, full: true });
    assert.ok(await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    await small.click('[data-lang=en]');
    assert.equal(await text(small, 'h1'), 'Be the Heart');
    assert.ok(await small.$('a[href="/class?lang=en"]'), 'links keep the chosen language');
    await small.browserContext().close();

    // A computer without 3D graphics gets the 2D body, and a class can still play on it.
    for (const [path, name] of [['/', 'front-6-flat'], ['/class', 'class-flat']]) {
      const flat = await l.visit(name, path, { webgl: false, expect: [/WebGL/] });
      await until(flat, () => {
        const c = document.getElementById('stage');
        const g = c?.getContext('2d');
        return g && c.width > 300 && g.getImageData(c.width * 0.72, c.height * 0.53, 1, 1).data[0] > 40;
      });
      await wait(0.6);
      await l.look(flat, name, PAGE);
      await flat.browserContext().close();
    }

    const lost = await l.visit('lost', '/nothing', { expect: [/404/] });
    assert.equal(await text(lost, 'h1'), 'Nothing here');
    await l.look(lost, 'front-5-lost', PAGE);
  },

  'pillow mode: with a sensor, and without one': async (l) => {
    const phone = await l.visit('pillow', '/pillow?seconds=8', { size: SIZES.phone });
    await wait(0.6);
    await l.look(phone, 'pillow-1-intro', PAGE);
    // A made-up sensor: gravity, noise, and a push 110 times a minute, for eight seconds and more. As on a
    // real phone, what it felt while the page was busy arrives later, with the time when it was felt.
    await phone.evaluate(() => {
      const from = performance.now();
      let at = from;
      const feel = () => {
        const t = (at - from) / 1000;
        const d = (t % (60 / 110)) - 0.15;
        const move = 6 * Math.exp(-((d / 0.045) ** 2)) - 3 * Math.exp(-(((d - 0.13) / 0.07) ** 2));
        const event = new DeviceMotionEvent('devicemotion', {
          accelerationIncludingGravity: { x: 0.3 + Math.random() * 0.2, y: 0.5, z: 9.8 + move + Math.random() * 0.2 }, interval: 16,
        });
        Object.defineProperty(event, 'timeStamp', { value: at });
        dispatchEvent(event);
      };
      setInterval(() => { for (; at <= performance.now(); at += 16) feel(); }, 16);
    });
    await phone.click('#go');
    await l.moment(phone, 'pillow-2-play', () => document.body.dataset.state === 'play' && Number(document.getElementById('rate').textContent) > 0);
    const from = Date.now();
    const [rates] = await readings(phone, ['#rate'], 4);
    await phone.waitForSelector('body[data-state=end]');
    await wait(0.4);
    const [measured, , pause] = await phone.$$eval('#stats b', (all) => all.map((b) => parseFloat(b.textContent)));
    assert.ok(Math.abs(measured - 110) <= 8.5, `measured ${measured}`);      // presses counted in 8 seconds: one more or less is 7.5 a minute
    await l.ifSteady([phone], from, 'every single press on the pillow', (more) => {
      assert.ok(rates.every((rate) => Math.abs(rate - 110) <= 5), `rates ${rates}`);
      assert.ok(pause < 1 + more, `longest pause ${pause}`);
    });
    await l.look(phone, 'pillow-3-end', PAGE);
    await phone.browserContext().close();

    const desk = await l.visit('pillow desk', '/pillow?seconds=4', { lang: 'fr-CA' });
    await wait(0.5);
    await desk.click('#go');
    await until(desk, () => !document.getElementById('why').hidden);
    assert.match(await text(desk, '#why'), /capteur de mouvement/);
    assert.ok(await desk.$('#qr svg'), 'a code to open it on a phone');
    await l.look(desk, 'pillow-4-no-sensor-fr', PAGE);
    const playing = l.moment(desk, 'pillow-5-play-fr', 'body[data-state=play]');
    await desk.click('#tap');
    await desk.bringToFront();
    for (let i = 0; i < 5; i++) { await desk.keyboard.press('Space'); await wait(0.45); }
    await playing;
    await desk.waitForSelector('body[data-state=end]');
    await l.look(desk, 'pillow-6-end-fr', PAGE);
  },

  'results: empty and honest, then one real answer; offline lesson': async (l) => {
    const page = await l.visit('results', '/evidence');
    await until(page, () => document.querySelector('.none h2'));
    assert.equal(await text(page, '.none h2'), 'No answers yet');
    await l.look(page, 'results-1-none', PAGE);

    // The lesson with the questions, stepped fast.
    const lesson = await l.visit('lesson', '/learn?study&manual&demo&seconds=8', { size: SIZES.laptop });
    await until(lesson, () => window.bth?.phase === 'survey');
    assert.match(await text(lesson, '#survey h2 + .hint'), /unless you say so/);
    const reply = (rate, stop, sure) => lesson.evaluate((r, a, b) => {
      if (r) Object.assign(document.getElementById('studyRate'), { value: r });
      document.querySelectorAll('#survey .opts:not(.ten) button')[a].click();
      document.querySelectorAll('#survey .ten button')[b - 1].click();
      document.querySelector('#survey .key').click();
    }, rate, stop, sure);
    await reply('', 3, 4);
    await lesson.evaluate(() => { while (bth.phase !== 'end') bth.frame(1 / 30); for (let i = 0; i < 40; i++) bth.frame(1 / 30); bth.render(); });
    await lesson.$eval('#toSurvey', (b) => b.click());
    await reply('110', 2, 8);
    await lesson.evaluate(() => { for (let i = 0; i < 40; i++) bth.frame(1 / 30); });
    await until(lesson, () => document.querySelector('#share .key'));
    assert.match(await text(lesson, '#share .hint'), /language and today/);
    await l.look(lesson, 'results-2-share');
    assert.equal((await (await fetch(`${l.url}/api/evidence`)).json()).people, 0, 'nothing is sent before the click');
    await lesson.click('#share .key');
    await until(lesson, () => document.querySelector('#share [role=status]').textContent === 'Added. Thank you.');
    await lesson.browserContext().close();

    await wait(5.2);                                         // the summary may be kept for five seconds
    await page.reload();
    await until(page, () => document.querySelector('.people'));
    assert.match(await text(page, '.people'), /^1 person, since /);
    assert.deepEqual(await page.$$eval('.line b', (all) => all.map((b) => b.textContent)), ['0%', '100%', '0%', '100%']);
    await l.look(page, 'results-3-one', { ...PAGE, full: true });
    await page.setViewport(SIZES.phone);                     // this loads the page again
    await until(page, () => document.querySelector('.people'));
    await page.click('[data-lang=fr]');
    await until(page, () => document.documentElement.lang.startsWith('fr') && document.querySelector('.people'));
    await l.look(page, 'results-4-one-fr-phone', { ...PAGE, full: true });
    const csv = await (await fetch(`${l.url}/api/evidence.csv`)).text();
    assert.match(csv, /\r\n\d{4}-\d\d-\d\d,en,,does not know,4,110,almost stops,8\r\n$/);
    await page.browserContext().close();

    const offline = await l.visit('offline', '/learn', { expect: [/ERR_|Failed to load/] });
    await offline.waitForSelector('body[data-phase=title]');
    await l.look(offline, 'offline-1-online');
    await until(offline, async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated');
    await l.stop();                                          // no server at all from here on
    await offline.reload();
    await offline.waitForSelector('body[data-phase=title]');
    await offline.bringToFront();
    await offline.keyboard.press('Space');
    await offline.waitForSelector('body[data-phase=call]');
    await offline.goto(`${l.url}/pillow?lang=fr`);
    assert.equal(await text(offline, 'h1'), 'Poussez un coussin. Votre téléphone le sent.');
  },
};

const only = process.argv[2];
for (const [name, test] of Object.entries(suites)) if (!only || name.includes(only)) await run(name, test);
