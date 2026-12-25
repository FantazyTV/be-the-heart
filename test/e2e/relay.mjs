// A teacher and four phones play a whole relay, with everything that goes wrong in a real class: a
// late handover, a phone that loses its connection, a page that is reloaded, someone who comes late.
import assert from 'node:assert/strict';
import { join, LOST, offline, realRate, run, SIZES, tapper, text, TURN, until, wait } from './kit.mjs';

await run('relay: a teacher and four phones, a whole round', async (l) => {
  const teacher = await l.visit('teacher', '/class');
  await until(teacher, () => document.body.dataset.phase === 'setup');
  await teacher.click('#open');
  await teacher.waitForSelector('body[data-phase=lobby]');
  const code = await text(teacher, '#code');
  assert.match(code, /^[BCDFGHJKMPQRSTVWXZ]{5}$/);
  assert.equal(await text(teacher, '#people'), 'Waiting for the first phone');
  assert.ok(await teacher.$eval('#start', (b) => b.disabled));
  await l.look(teacher, 'relay-1-empty');

  const amina = await join(l, code, 'Amina');
  const noah = await join(l, code, 'Noah');
  const animal = await join(l, code, '', { lang: 'fr-CA' });
  const zoe = await join(l, code, 'Zoé', { lang: 'fr-CA', expect: LOST });
  const twin = await join(l, code, 'amina');                 // the same name twice, then removed by the teacher
  await until(teacher, () => document.querySelectorAll('#seats button').length === 5);
  const names = await teacher.$$eval('#seats button', (all) => all.map((b) => b.textContent));
  assert.deepEqual([names[0], names[1], names[3], names[4]], ['Amina', 'Noah', 'Zoé', 'amina 2']);
  assert.ok(names[2].length > 2, 'an animal');
  assert.equal(await text(animal, '#main'), `C\u2019est bon, ${names[2]}`);
  await l.look(teacher, 'relay-2-lobby');
  await l.look(amina, 'relay-phone-1-lobby');
  await l.look(animal, 'relay-phone-1-lobby-fr');
  await teacher.evaluate(() => [...document.querySelectorAll('#seats button')].at(-1).click());
  await twin.waitForSelector('body[data-state=no]');
  assert.equal(await text(twin, '#main'), 'Your teacher removed you from this room.');
  await l.look(twin, 'relay-phone-removed');
  await twin.browserContext().close();

  await tapper(amina, { late: 0.3 });
  await tapper(noah, { late: 2.2 });                         // slow to take over: the brain dims
  await tapper(animal, { late: 0.25, rate: 104 });
  await tapper(zoe, { late: 0.3, rate: 116 });
  await teacher.evaluate((turn) => document.querySelector(`#lobbyForm [name=turn][value="${turn}"]`).click(), TURN);
  await until(teacher, (turn) => document.querySelector(`#lobbyForm [name=turn][value="${turn}"]`).checked, TURN);

  // Everything short that must happen in this round.
  const started = Date.now();
  const ready = [
    l.moment(teacher, 'relay-3-count', () => document.body.dataset.phase === 'count' && document.getElementById('count').textContent),
    l.moment(amina, 'relay-phone-2-first', () => document.body.dataset.state === 'ready' && document.getElementById('count').textContent),
    l.moment(zoe, 'relay-phone-2-ready-fr', 'body[data-state=ready]'),
  ];
  const ending = l.moment(teacher, 'relay-4-play', () => /takes over in/.test(document.getElementById('sub').textContent),
    () => ({ at: Date.now(), who: document.getElementById('who').textContent, rate: Number(document.getElementById('rate').textContent) }));
  const pressing = l.moment(amina, 'relay-phone-3-heart', () => document.body.dataset.state === 'heart' && document.getElementById('sub').textContent === 'Good. Do not stop.');
  const soon = l.moment(noah, 'relay-phone-4-soon', 'body[data-state=soon]');
  const gap = l.moment(teacher, 'relay-5-gap', () => document.querySelector('#play.gap') && /^Noah/.test(document.getElementById('who').textContent)
    && /without a press/.test(document.getElementById('sub').textContent) && parseInt(document.getElementById('flow').textContent, 10) < 90);
  const handover = l.moment(teacher, 'relay-6-handover', () => Number(document.getElementById('toast').style.opacity) > 0.9);
  const passed = l.moment(amina, 'relay-phone-5-passed', () => document.getElementById('main').textContent === 'You passed it on');
  await teacher.click('#start');
  await Promise.all(ready);

  // Zoé's phone loses its connection for a moment while waiting, and its page is reloaded.
  await amina.waitForSelector('body[data-state=heart]');
  await offline(zoe, l.moment(teacher, 'relay-4-off', () => document.querySelectorAll('#seats .off').length === 1));
  await until(teacher, () => document.querySelectorAll('#seats .off').length === 0);
  await zoe.reload();
  await zoe.waitForSelector('body[data-state=wait]');
  assert.equal(await text(zoe, '#me'), 'Zoé');
  await tapper(zoe, { late: 0.3, rate: 116 });

  const { at, who, rate } = await ending;
  assert.equal(who, 'Amina is the heart');
  const real = await realRate(amina, at);
  await l.ifSteady([amina], at - 7000, 'the rate on the big screen', (more) => assert.ok(Math.abs(rate - real) <= 4 + 10 * more, `${rate}, really ${real}`));
  await Promise.all([pressing, soon, gap, handover, passed]);  // in this order, or the round could not go on

  await teacher.reload();                                    // the teacher's page is reloaded in the middle of the round
  await teacher.waitForSelector('body[data-phase=play]');
  assert.equal(await text(teacher, '#code'), code);

  const late = await join(l, code, 'Dev');                   // comes in late, gets a turn at the end
  assert.equal(await late.$eval('body', (b) => b.dataset.state), 'wait');
  await tapper(late, { late: 0.4 });
  await l.look(late, 'relay-phone-6-late');

  await teacher.waitForSelector('body[data-phase=end]', { timeout: 6 * TURN * 1000 + 60_000 });
  await wait(0.5);
  const handovers = await teacher.$$eval('#handoverList li', (all) => all.map((li) => ({
    who: li.querySelector('span').textContent, gap: parseFloat(li.querySelector('b').textContent),
  })));
  assert.deepEqual(handovers.map((h) => h.who), [`Amina → Noah`, `Noah → ${names[2]}`, `${names[2]} → Zoé`, 'Zoé → Dev']);
  assert.ok(handovers[0].gap >= 2, `late handover ${handovers[0].gap}`);
  const stats = await teacher.$$eval('#stats b', (all) => all.map((b) => b.textContent));
  assert.ok(parseFloat(stats[1]) >= Math.max(...handovers.map((h) => h.gap)), 'no gap is longer than the longest');
  await l.ifSteady([amina, noah, animal, zoe, late], started, 'how long each handover may take', (more) => {
    assert.ok(handovers[0].gap <= 3.2 + more, `late handover ${handovers[0].gap}`);
    for (const { gap: pause, who: names } of handovers.slice(1)) assert.ok(pause < 1.3 + more, `${names} ${pause}`);
    if (!more) assert.equal(parseFloat(stats[1]), handovers[0].gap, 'the longest gap is the late handover');
  });
  assert.equal(parseFloat(stats[2]), Math.min(...handovers.map((h) => h.gap)));
  await l.look(teacher, 'relay-7-end');
  await zoe.waitForSelector('body[data-state=end]');
  await l.look(zoe, 'relay-phone-7-end-fr');
  assert.ok(Number(await zoe.$eval('#mine dd', (n) => n.textContent)) > 14);

  await teacher.setViewport(SIZES.laptop);
  await wait(0.3);
  await l.look(teacher, 'relay-7-end-laptop');
  await teacher.click('[data-lang=fr]');
  await l.look(teacher, 'relay-7-end-laptop-fr');
  await teacher.click('#again');
  await teacher.waitForSelector('body[data-phase=lobby]');
  await noah.waitForSelector('body[data-state=lobby]');
  await wait(0.5);
  await l.look(teacher, 'relay-8-lobby-laptop-fr');
});
