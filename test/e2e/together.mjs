// A class presses together, in French: first on the beat, then a pause, then everyone at a different speed.
import assert from 'node:assert/strict';
import { join, readings, run, SIZES, tapper, text, until, wait } from './kit.mjs';

await run('together: a class of four, in French', async (l) => {
  const teacher = await l.visit('teacher', '/class', { lang: 'fr-CA' });
  await until(teacher, () => document.body.dataset.phase === 'setup');
  assert.equal(await text(teacher, 'h1'), 'Un cœur, une classe');
  await teacher.evaluate(() => document.querySelector('[name=mode][value=together]').click());
  await wait(1);
  await l.look(teacher, 'together-1-setup');
  await teacher.click('#open');
  await teacher.waitForSelector('body[data-phase=lobby]');
  const code = await text(teacher, '#code');
  const phones = [];
  for (const name of ['Léa', 'Omar', '', 'Kim']) phones.push(await join(l, code, name, { lang: 'fr-CA' }));
  await wait(0.5);
  await l.look(teacher, 'together-2-lobby');
  await Promise.all(phones.map((p) => tapper(p)));
  await teacher.click('#start');
  await teacher.waitForSelector('body[data-phase=play]');
  const { agree, who } = await l.moment(teacher, 'together-3-one-beat',
    () => parseInt(document.getElementById('flow').textContent, 10) > 80 && parseInt(document.getElementById('agreeValue').textContent, 10) >= 80,
    () => ({ agree: parseInt(document.getElementById('agreeValue').textContent, 10), who: document.getElementById('who').textContent }));
  assert.equal(who, 'Le cœur, c\u2019est vous tous');
  await l.look(phones[0], 'together-phone-1');

  await teacher.click('#pause');
  await phones[0].waitForSelector('body[data-state=paused]');
  await l.look(teacher, 'together-4-paused');
  await l.look(phones[0], 'together-phone-2-paused');
  const clock = await text(teacher, '#time');
  await wait(1.2);
  assert.equal(await text(teacher, '#time'), clock, 'the clock stands still');
  await teacher.click('#pause');
  await teacher.waitForSelector('body[data-phase=play]');

  // Now everyone finds a speed of their own. The blood nearly stops, although everybody is pressing.
  await until(teacher, () => parseInt(document.getElementById('flow').textContent, 10) > 80);
  for (const [i, rate] of [86, 109, 131, 152].entries()) {
    await phones[i].evaluate((bpm) => {
      clearInterval(window.tapping);
      window.tapping = setInterval(() => document.getElementById('now').dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' })), 60000 / bpm);
    }, rate);
  }
  await wait(5);
  const average = (list) => list.reduce((sum, x) => sum + x, 0) / list.length;
  const [apart, flow] = (await readings(teacher, ['#agreeValue', '#flow'], 6)).map(average);
  assert.ok(apart < agree - 15, `agree ${apart}`);
  assert.ok(flow < 70, `flow ${flow}`);
  await l.look(teacher, 'together-5-apart');

  await teacher.click('#stop');                              // the teacher has seen enough
  await teacher.waitForSelector('body[data-phase=end]');
  await wait(0.5);
  assert.match(await text(teacher, '#endTitle'), /^[1-9]\d\ss, un seul cœur$/);
  await l.look(teacher, 'together-6-end');
  await phones[3].waitForSelector('body[data-state=end]');
  await l.look(phones[3], 'together-phone-3-end');
  await teacher.setViewport(SIZES.phone);                    // a teacher without a big screen. This loads the page again
  await teacher.waitForSelector('body[data-phase=end]');
  await wait(0.5);
  await l.look(teacher, 'together-7-end-small', { full: true });

  await teacher.click('#close');
  await teacher.waitForSelector('body[data-phase=setup]');
});
