// The site for GitHub Pages (dist/pages): the same class rooms, but the room runs in the teacher's
// browser and the phones connect straight to it. ?broker makes the pages use our stand-in for PeerJS.
import assert from 'node:assert/strict';
import { startGithub } from './github.mjs';
import { join, LOST, offline, realRate, run, SIZES, tapper, text, TURN, until, wait } from './kit.mjs';

const PAGE = { scrolls: 'main, footer' };
const at = (code) => ({ path: `/j?broker${code ? `#${code}` : ''}` });
const people = (page, on, off = 0) => until(page, (a, b) => document.querySelectorAll('#seats button').length === a + b
  && document.querySelectorAll('#seats .off').length === b, on, off);

// Nobody talked to another computer. Requests are checked in kit.mjs, but it cannot see WebSockets.
async function onlyHere(l, ...pages) {
  for (const page of pages) {
    const hosts = await page.evaluate(() => window.sockets.filter((s) => s.url).map((s) => new URL(s.url).host));
    assert.ok(hosts.every((host) => host === new URL(l.url).host), `${page.who}: ${hosts}`);
  }
}

const suites = {
  'relay: a teacher and phones, and no server': async (l) => {
    const teacher = await l.visit('teacher', '/class?broker');
    await until(teacher, () => document.body.dataset.phase === 'setup');
    assert.match(await text(teacher, '#setup .note'), /^This screen runs the class\. A public service, PeerJS,/);
    await wait(1);
    await l.look(teacher, 'direct-1-setup');
    for (const size of ['small', 'laptop', 'wall']) {
      await teacher.setViewport(SIZES[size]);
      await wait(0.2);
      if (size !== 'wall') await l.look(teacher, `direct-1-setup-${size}`);
    }
    await teacher.click('#open');
    await teacher.waitForSelector('body[data-phase=lobby]');
    const code = await text(teacher, '#code');
    assert.equal(await text(teacher, '#address'), `${new URL(l.url).host}/be-the-heart/j`);

    const amina = await join(l, code, 'Amina', at(code));
    const zoe = await join(l, code, 'Zoé', { ...at(code), lang: 'fr-CA' });
    const twin = await join(l, code, 'amina', at(code));
    // Noah types the code, wrong at first.
    const noah = await l.visit('Noah', at().path, { size: SIZES.phone, expect: LOST });
    await noah.waitForSelector('body[data-state=code]');
    await noah.type('#code', code === 'BBBBB' ? 'CCCCC' : 'bbbbb');
    const looking = until(noah, () => document.getElementById('codeNote').textContent === 'Looking for the room');
    await noah.click('#codeForm button');
    await looking;
    await until(noah, () => document.getElementById('codeNote').textContent === 'There is no open room with this code.');
    await l.look(noah, 'direct-phone-1-wrong-code');
    await noah.$eval('#code', (input) => { input.value = ''; });
    await noah.type('#code', code.toLowerCase());
    await noah.click('#codeForm button');
    await noah.waitForSelector('body[data-state=join]');
    assert.equal(await noah.evaluate(() => location.hash), `#${code}`);
    await noah.type('#name', 'Noah');
    await noah.click('#joinGo');
    await noah.waitForSelector('body[data-state=lobby]');
    await people(teacher, 4);
    assert.deepEqual(await teacher.$$eval('#seats button', (all) => all.map((b) => b.textContent)), ['Amina', 'Zoé', 'amina 2', 'Noah']);
    await wait(0.4);
    await l.look(teacher, 'direct-2-lobby');

    await teacher.evaluate(() => [...document.querySelectorAll('#seats button')].find((b) => b.textContent === 'amina 2').click());
    await twin.waitForSelector('body[data-state=no]');
    assert.equal(await text(twin, '#main'), 'Your teacher removed you from this room.');
    await twin.browserContext().close();
    const wrong = await l.visit('wrong link', at(code === 'BBBBB' ? 'CCCCC' : 'BBBBB').path, { size: SIZES.phone, lang: 'fr-CA' });
    await wrong.waitForSelector('body[data-state=no]');
    assert.equal(await text(wrong, '#main'), 'Aucune salle ouverte n\u2019a ce code.');
    await wrong.browserContext().close();

    await tapper(amina, { late: 0.3 });
    await tapper(zoe, { late: 2.2 });                        // slow to take over: the brain dims
    await tapper(noah, { late: 0.3, rate: 116 });
    await teacher.evaluate((turn) => document.querySelector(`#lobbyForm [name=turn][value="${turn}"]`).click(), TURN);
    await until(teacher, (turn) => document.querySelector(`#lobbyForm [name=turn][value="${turn}"]`).checked, TURN);
    const started = Date.now();
    const ending = l.moment(teacher, 'direct-3-play', () => /takes over in/.test(document.getElementById('sub').textContent),
      () => ({ at: Date.now(), rate: Number(document.getElementById('rate').textContent) }));
    const gap = l.moment(teacher, 'direct-3-gap', () => /^Zoé/.test(document.getElementById('who').textContent) && /without a press/.test(document.getElementById('sub').textContent));
    const handover = l.moment(teacher, 'direct-3-handover', () => Number(document.getElementById('toast').style.opacity) > 0.9,
      () => parseFloat(document.getElementById('toastGap').textContent));
    const passed = l.moment(amina, 'direct-phone-1-passed', () => document.getElementById('main').textContent === 'You passed it on');
    await teacher.click('#start');
    await amina.waitForSelector('body[data-state=heart]');

    // Noah's phone loses its connection while waiting, and then its page is reloaded.
    await offline(noah, l.moment(teacher, 'direct-3-off', () => document.querySelectorAll('#seats .off').length === 1));
    await people(teacher, 3);
    await noah.reload();
    await noah.waitForSelector('body[data-state=wait]');
    assert.equal(await text(noah, '#me'), 'Noah');
    await tapper(noah, { late: 0.3, rate: 116 });

    const { at: then, rate } = await ending;
    const real = await realRate(amina, then);
    await l.ifSteady([teacher, amina], then - 7000, 'the rate on the big screen', (more) => assert.ok(Math.abs(rate - real) <= 4 + 10 * more, `${rate}, really ${real}`));
    await Promise.all([gap, passed]);
    const late = await handover;
    await l.ifSteady([teacher, amina, zoe], started, 'how long the late handover may take', (more) => assert.ok(late <= 3.2 + more, `late handover ${late}`));

    // The room is in the teacher's page. It must survive a reload, and the phones must come back alone.
    await teacher.reload();
    await teacher.waitForSelector('body[data-phase=paused]');
    assert.equal(await text(teacher, '#code'), code);
    await people(teacher, 3);
    await zoe.waitForSelector('body[data-state=paused]');
    const resumed = Date.now();
    await teacher.click('#pause');
    await teacher.waitForSelector('body[data-phase=play]');
    await teacher.waitForSelector('body[data-phase=end]', { timeout: 4 * TURN * 1000 + 60_000 });
    await wait(0.5);
    const handovers = await teacher.$$eval('#handoverList li', (all) => all.map((li) => ({
      who: li.querySelector('span').textContent, gap: parseFloat(li.querySelector('b').textContent),
    })));
    assert.deepEqual(handovers.map((h) => h.who), ['Amina → Zoé', 'Zoé → Noah']);
    assert.ok(handovers[0].gap >= 2, `late handover ${handovers[0].gap}`);
    await l.ifSteady([teacher, amina, zoe, noah], resumed, 'how long the last handover may take', (more) => assert.ok(handovers[1].gap < 1.3 + more, `${handovers[1].gap}`));
    await l.look(teacher, 'direct-4-end');
    for (const phone of [amina, zoe, noah]) {
      await phone.waitForSelector('body[data-state=end]');
      assert.ok(Number(await phone.$eval('#mine dd', (n) => n.textContent)) > 6, phone.who);
    }
    await l.look(zoe, 'direct-phone-2-end-fr');

    // Someone leaves, someone closes the page, and the teacher closes the room.
    await teacher.click('#again');
    await amina.waitForSelector('body[data-state=lobby]');
    await amina.click('#leave');
    await people(teacher, 2);
    await noah.goto('about:blank');
    await people(teacher, 1, 1);
    await onlyHere(l, teacher, amina, zoe);
    assert.equal(l.people.size, 1, 'after a while the service only knows the class screen');
    assert.ok(!/Amina|Zoé|Noah|"press"/.test(l.seen.join()), 'the service sees no names and no presses');
    await teacher.evaluate(() => document.getElementById('close').click());
    await zoe.waitForSelector('body[data-state=no]');
    assert.equal(await text(zoe, '#main'), 'Aucune salle ouverte n\u2019a ce code.');
    await teacher.waitForSelector('body[data-phase=setup]');
  },

  'together, in French, and the same room in a second tab': async (l) => {
    const teacher = await l.visit('teacher', '/class?broker', { lang: 'fr-CA' });
    await until(teacher, () => document.body.dataset.phase === 'setup');
    assert.match(await text(teacher, '#setup .note'), /^C\u2019est cet écran qui fait tourner la classe\./);
    await teacher.evaluate(() => document.querySelector('[name=mode][value=together]').click());
    await wait(0.5);
    await l.look(teacher, 'direct-5-setup-fr');
    await teacher.click('#open');
    await teacher.waitForSelector('body[data-phase=lobby]');
    const code = await text(teacher, '#code');
    const phones = [];
    for (const name of ['Léa', 'Omar', 'Kim']) phones.push(await join(l, code, name, { ...at(code), lang: 'fr-CA' }));
    await Promise.all(phones.map((p) => tapper(p)));
    await teacher.click('#start');
    await teacher.waitForSelector('body[data-phase=play]');
    await l.moment(teacher, 'direct-6-together-fr', () => parseInt(document.getElementById('flow').textContent, 10) > 80 && parseInt(document.getElementById('agreeValue').textContent, 10) >= 80);
    await teacher.click('#stop');
    await teacher.waitForSelector('body[data-phase=end]');
    await phones[0].waitForSelector('body[data-state=end]');

    // "Duplicate tab" copies the tab's memory. The new tab has the room, the old one says so.
    const memory = await teacher.evaluate(() => JSON.stringify(sessionStorage));
    const copy = await teacher.browserContext().newPage();
    await copy.setViewport(SIZES.laptop);
    await copy.evaluateOnNewDocument((all) => { if (!sessionStorage.length) Object.assign(sessionStorage, JSON.parse(all)); }, memory);
    await copy.goto(`${l.url}/class?broker&lang=fr`);
    await copy.waitForSelector('body[data-phase=end]');
    await until(teacher, () => document.getElementById('notice').textContent === 'Cette salle est ouverte sur un autre écran.');
    await people(copy, 3);
  },

  'the other pages: nothing that needs a server': async (l) => {
    const front = await l.visit('front', '/');
    assert.deepEqual(await front.$$eval('nav a', (all) => all.map((a) => a.textContent)), ['Lesson', 'Class', 'Pillow']);
    const seen = await front.evaluate(() => document.body.innerText);
    assert.doesNotMatch(seen, /every answer|class server|see the results/i);
    assert.match(seen, /straight to the big screen/);
    await wait(0.5);
    await l.look(front, 'direct-7-front', { ...PAGE, full: true });
    // Every link of ours leads somewhere.
    for (const link of new Set(await front.$$eval('a', (all, base) => all.map((a) => a.href).filter((url) => url.startsWith(base)), l.url))) {
      assert.equal((await fetch(link)).status, 200, link);
    }
    await front.type('#code', 'kmtrw');
    await Promise.all([front.waitForNavigation(), front.keyboard.press('Enter')]);
    assert.equal(await front.evaluate(() => location.pathname + location.hash), '/be-the-heart/j#KMTRW');
    await front.browserContext().close();

    const lost = await l.visit('lost', '/some/where', { expect: [/404/] });
    assert.equal(await text(lost, 'h1'), 'Nothing here');
    await lost.browserContext().close();

    // The class screen with the long address it really has, also when the teacher only has a phone.
    const seats = ['Amina', 'Noah', 'Zoé'].map((name, i) => ({ id: i + 1, name, on: true }));
    const room = { t: 'room', code: 'KMWRW', settings: { mode: 'relay', turn: 15, length: 0 }, seats, order: [1, 2, 3] };
    const now = { t: 'now', s: 5, b: 70, f: 0.8, r: 110, g: 0.2, a: 0, c: 0, h: 1, n: 2, u: 9, l: 50, w: 0, k: [], p: [] };
    for (const [size, lang] of [['laptop', 'fr-CA'], ['phone', 'en-CA'], ['phone', 'fr-CA']]) {
      const screen = await l.visit(`class on a ${size}`, '/class?manual&at=fantazytv.github.io', { size: SIZES[size], lang });
      await until(screen, () => window.bth);
      for (const messages of [[{ ...room, phase: 'lobby' }], [{ ...room, phase: 'play' }, now]]) {
        await screen.evaluate((all) => { all.forEach(bth.feed); bth.frame(0.1); bth.render(); }, messages);
        await l.look(screen, `direct-9-${size}-${lang}-${messages[0].phase}`, { scrolls: '.panel' });
      }
      assert.equal(await text(screen, '#address'), 'fantazytv.github.io/be-the-heart/j');
      await screen.browserContext().close();
    }

    // "Connection lost" never covers what a phone is saying, not even in the countdown.
    for (const lang of ['en-CA', 'fr-CA']) {
      const phone = await l.visit('small phone', '/j?manual#KMWRW', { size: { ...SIZES.phone, width: 320, height: 568 }, lang });
      await until(phone, () => window.bth);
      for (const [name, phase, moment] of [['ready', 'count', { h: 1, n: 2, c: 3 }], ['first', 'count', { h: 2, n: 1, c: 3 }], ['soon', 'play', { h: 2, n: 1, u: 2 }], ['heart', 'play', { h: 1, n: 2 }], ['wait', 'play', { h: 2, n: 3 }]]) {
        await phone.evaluate((all) => {
          all.forEach(bth.feed);
          document.getElementById('notice').textContent = document.documentElement.lang === 'fr' ? 'Connexion perdue. Gardez cette page ouverte, votre place est réservée.' : 'Connection lost. Keep this page open, your place is saved.';
          bth.frame(0.1);
          bth.render();
        }, [{ t: 'you', id: 1, name: 'Amina', key: 'x' }, { ...room, phase }, { ...now, ...moment }]);
        await l.look(phone, `direct-9-lost-${lang}-${name}`);
      }
      await phone.browserContext().close();
    }

    // The questions around the lesson: one line to copy, and no offer to send anything.
    const lesson = await l.visit('lesson', '/learn?study&manual&demo&seconds=8', { size: SIZES.laptop });
    await until(lesson, () => window.bth?.phase === 'survey');
    assert.equal(await text(lesson, '#survey h2 + .hint'), 'Three quick questions. Nothing is saved or sent.');
    const reply = () => lesson.evaluate(() => {
      document.querySelectorAll('#survey .opts:not(.ten) button')[2].click();
      document.querySelectorAll('#survey .ten button')[7].click();
      document.querySelector('#survey .key').click();
    });
    await reply();
    await lesson.evaluate(() => { while (bth.phase !== 'end') bth.frame(1 / 30); for (let i = 0; i < 40; i++) bth.frame(1 / 30); });
    await lesson.$eval('#toSurvey', (b) => b.click());
    await reply();
    await lesson.evaluate(() => { for (let i = 0; i < 40; i++) bth.frame(1 / 30); });
    await until(lesson, () => /almost stops/.test(document.getElementById('survey').innerText));
    assert.equal(await lesson.$('#share'), null);
    await l.look(lesson, 'direct-8-study');
    // The front page with ?study leads to the questions, in the same language. The French results fit below the way home.
    await lesson.goto(new URL('?study&manual&demo&seconds=8&lang=fr', lesson.url().replace(/learn.*$/, '')).href);
    await until(lesson, () => window.bth?.phase === 'survey');
    assert.equal(await text(lesson, '#survey h2'), 'Avant de jouer');
    await l.look(lesson, 'direct-8-study-fr');
    await reply();
    await lesson.evaluate(() => { while (bth.phase !== 'end') bth.frame(1 / 30); for (let i = 0; i < 40; i++) bth.frame(1 / 30); bth.render(); });
    const [way, title] = await lesson.evaluate(() => ['home', 'endTitle'].map((id) => document.getElementById(id).getBoundingClientRect()).map(({ top, bottom }) => ({ top, bottom })));
    assert.ok(title.top >= way.bottom + 8, `the title starts ${title.top - way.bottom} px below the way home`);
    await l.look(lesson, 'direct-8-results-fr');
    await lesson.browserContext().close();

    const offline = await l.visit('offline', '/learn', { expect: [/ERR_|Failed to load/] });
    await offline.waitForSelector('body[data-phase=title]');
    await until(offline, async () => (await navigator.serviceWorker.getRegistration())?.active?.state === 'activated');
    assert.equal(await offline.evaluate(async () => (await navigator.serviceWorker.getRegistration()).scope), `${l.url}/`);
    await l.stop();                                          // no internet from here on
    await offline.reload();
    await offline.waitForSelector('body[data-phase=title]');
    for (const [path, title] of [['/', 'Soyez le cœur'], ['/pillow', 'Poussez un coussin. Votre téléphone le sent.']]) {
      await offline.goto(`${l.url}${path}?lang=fr`);
      assert.equal(await text(offline, 'h1'), title);
    }
  },
};

const only = process.argv[2];
for (const [name, test] of Object.entries(suites)) if (!only || name.includes(only)) await run(name, test, startGithub);
