// The rules of a class, with a clock we control. No network.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_PLAYERS } from '../shared/protocol.ts';
import { Room } from '../shared/room.ts';

const BEAT = 60000 / 110;

// Runs a room in 50 ms steps, as the server does. presses: [{ id, at }] in ms, sorted or not.
function world(names, settings) {
  const room = new Room('BCDFG', (max) => 0 % max);
  const players = names.map((name) => room.join(name, 'en', 0));
  room.configure(settings);
  const heard = [];
  const w = {
    room, players, heard, now: 0, presses: [],
    run(ms, each) {
      const end = w.now + ms;
      while (w.now < end) {
        const to = Math.min(end, w.now + 50);
        const arrives = (p) => p.at + (p.delay ?? 0);
        const due = w.presses.filter((p) => arrives(p) > w.now && arrives(p) <= to).sort((a, b) => arrives(a) - arrives(b));
        for (const p of due) room.press(p.id, p.at + (p.clock ?? 0), arrives(p));
        room.tick(to);
        w.now = to;
        heard.push(...room.news());
        const now = room.now();
        each?.(now);
        w.last = now;
      }
      return w.last;
    },
    // a steady person from `from` to `to`
    steady(id, from, to, gap = BEAT) {
      for (let at = from; at < to; at += gap) w.presses.push({ id, at });
    },
  };
  return w;
}
const relay = (turn = 10, length = 0) => ({ mode: 'relay', turn, length });
const together = { mode: 'together', turn: 15, length: 60 };

test('relay: three people, one turn each, every handover measured', () => {
  const w = world(['Ana', 'Ben', 'Chloé'], relay());
  const [a, b, c] = w.players.map((p) => p.id);
  w.room.begin(0);
  assert.equal(w.room.phase, 'count');
  w.steady(a, 3300, 13000);                                  // play starts at 3000, the turn ends at 13000
  const lastA = Math.max(...w.presses.map((p) => p.at));
  w.steady(b, lastA + 700, 23000);
  const lastB = Math.max(...w.presses.map((p) => p.at));
  w.steady(c, lastB + 2500, 33000);
  w.run(12900);
  assert.equal(w.last.h, a);
  assert.equal(w.last.n, b);
  assert.ok(w.last.u <= 0.2);
  assert.ok(Math.abs(w.last.r - 110) <= 2, `rate ${w.last.r}`);
  w.run(400);
  assert.equal(w.last.h, b);
  let dimmest = 1;
  w.run(12500, (now) => (dimmest = Math.min(dimmest, now.f)));
  assert.ok(dimmest < 0.45, `flow fell to ${dimmest}`);
  w.run(9000);
  assert.equal(w.room.phase, 'end');
  const { results } = w.room;
  assert.deepEqual(results.handovers.map((h) => [h.from, h.to]), [[a, b], [b, c]]);
  assert.ok(Math.abs(results.handovers[0].gap - 0.7) < 0.03, String(results.handovers[0].gap));
  assert.ok(Math.abs(results.handovers[1].gap - 2.5) < 0.03, String(results.handovers[1].gap));
  assert.ok(Math.abs(results.longest.gap - 2.5) < 0.06, String(results.longest.gap));
  assert.ok(Math.abs(results.rate - 110) <= 1);
  assert.ok(Math.abs(results.seconds - 30) < 0.2);
  assert.equal(w.heard.filter((m) => m.t === 'handover').length, 2);
  assert.equal(w.heard.filter((m) => m.t === 'results').length, 1);
});

test('relay: only the heart moves blood', () => {
  const w = world(['Ana', 'Ben'], relay());
  w.room.begin(0);
  w.steady(w.players[1].id, 3300, 9000);
  w.run(9000);
  assert.equal(w.room.heart.presses.length, 0);
  assert.equal(w.players[1].presses, 0);
});

test('relay: taking over half a second early counts, a second early does not', () => {
  const w = world(['Ana', 'Ben'], relay());
  const [a, b] = w.players.map((p) => p.id);
  w.room.begin(0);
  w.steady(a, 3300, 12700);
  w.presses.push({ id: b, at: 12000 });
  w.run(12500);
  assert.equal(w.last.h, a);
  w.presses.push({ id: b, at: 12900 });
  w.run(450);
  assert.equal(w.last.h, b);
  assert.ok(w.heard.find((m) => m.t === 'handover').handover.gap < 0.6);
});

test('relay: the heart disconnects, the next person takes over at once, and the seat is kept', () => {
  const w = world(['Ana', 'Ben', 'Chloé'], relay(20));
  const [a, b] = w.players;
  w.room.begin(0);
  w.steady(a.id, 3300, 8000);
  w.run(8000);
  w.room.drop(a.id, w.now);
  w.run(100);
  assert.equal(w.last.h, b.id);
  assert.equal(w.room.rejoin('0'.repeat(32)), null);
  const back = w.room.rejoin(a.key);
  assert.equal(back.id, a.id);
  assert.equal(back.name, 'Ana');
  assert.equal(w.room.players.length, 3);
  w.run(200);
  assert.equal(w.last.h, b.id, 'coming back does not steal the turn');
});

test('relay: someone who never presses does not hide the gap', () => {
  const w = world(['Ana', 'Ben', 'Chloé'], relay());
  const [a, b, c] = w.players.map((p) => p.id);
  w.room.begin(0);
  w.steady(a, 3300, 13000);
  w.steady(c, 23100, 33000);
  w.run(24000);
  assert.deepEqual(w.room.players.map((p) => p.presses > 0), [true, false, true]);
  const { handover } = w.heard.find((m) => m.t === 'handover');
  assert.equal(handover.from, a);
  assert.equal(handover.to, c);
  assert.ok(handover.gap > 9.5);
  assert.ok(b);
});

test('relay: a late joiner goes last and gets a turn', () => {
  const w = world(['Ana', 'Ben'], relay());
  w.room.begin(0);
  w.run(8000);
  const late = w.room.join('Dev', 'en', w.now);
  assert.ok(Math.abs(w.room.remaining() - 25) < 0.3, String(w.room.remaining()));
  w.run(20000);
  assert.equal(w.last.h, late.id);
  w.run(6000);
  assert.equal(w.room.phase, 'end');
});

test('relay with a fixed length goes round again', () => {
  const w = world(['Ana', 'Ben'], relay(10, 60));
  const [a, b] = w.players.map((p) => p.id);
  w.room.begin(0);
  const hearts = [];
  w.run(63000, (now) => { if (now.h !== hearts.at(-1)) hearts.push(now.h); });
  assert.deepEqual(hearts, [a, b, a, b, a, b]);
  assert.equal(w.room.phase, 'end');
});

test('the teacher can pass it on, pause, resume and stop', () => {
  const w = world(['Ana', 'Ben', 'Chloé'], relay(30));
  const [a, b] = w.players.map((p) => p.id);
  w.room.begin(0);
  w.steady(a, 3300, 6000);
  w.run(6000);
  w.room.pass(w.now);
  w.run(50);
  assert.equal(w.last.h, b);
  w.room.pause();
  const before = w.room.heart.t;
  w.run(5000);
  assert.equal(w.room.heart.t, before);
  w.room.resume(w.now);
  w.run(2900);
  assert.equal(w.room.phase, 'count');
  w.run(1100);
  assert.equal(w.room.phase, 'play');
  w.room.finish();
  assert.equal(w.room.phase, 'end');
  assert.deepEqual(w.room.results.handovers, [], 'a gap that includes a pause is not a handover');
  w.room.again();
  assert.equal(w.room.phase, 'lobby');
});

test('stopping in the first seconds goes back to the lobby', () => {
  const w = world(['Ana'], relay());
  w.room.begin(0);
  w.run(4000);
  w.room.finish();
  assert.equal(w.room.phase, 'lobby');
  assert.equal(w.room.results, null);
});

// Everyone at 110 a minute. offset(i): how far behind the beat person i is, in ms.
function classOf(n, offset) {
  const w = world(Array.from({ length: n }, (_, i) => `P${i}`), together);
  w.room.begin(0);
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  w.players.forEach((p, i) => {
    for (let at = 3300; at < 33000; at += BEAT) w.presses.push({ id: p.id, at: at + offset(i, random) });
  });
  w.run(32000);
  return { flow: w.last.f, agree: w.last.a, rate: w.last.r, w };
}

test('together: a class on the beat lights the brain', () => {
  const { flow, agree, rate } = classOf(20, (_, random) => (random() - 0.5) * 120);
  assert.ok(flow > 0.85, `flow ${flow}`);
  assert.ok(agree > 0.9, `agree ${agree}`);
  assert.ok(Math.abs(rate - 110) < 5, `rate ${rate}`);
});

test('together: right speed but everyone at a different moment moves little blood', () => {
  const { flow, agree } = classOf(20, (i) => (i / 20) * BEAT);
  assert.ok(flow < 0.4, `flow ${flow}`);
  assert.ok(agree < 0.55, `agree ${agree}`);
});

test('together: two halves on opposite beats give about half', () => {
  const { flow, agree } = classOf(20, (i) => (i % 2) * BEAT / 2);
  assert.ok(flow > 0.3 && flow < 0.65, `flow ${flow}`);
  assert.ok(Math.abs(agree - 0.5) < 0.1, `agree ${agree}`);
});

test('together: one pressing person is not a class', () => {
  const w = world(Array.from({ length: 10 }, (_, i) => `P${i}`), together);
  w.room.begin(0);
  w.steady(w.players[0].id, 3300, 20000);
  w.run(20000);
  assert.ok(w.last.a <= 0.25, String(w.last.a));
  assert.ok(w.last.f < 0.3, String(w.last.f));
});

test('a slow network and a wrong phone clock do not change the rhythm we measure', () => {
  const w = world(['Ana', 'Ben'], relay(20));
  const id = w.players[0].id;
  w.room.begin(0);
  let i = 0;
  for (let at = 3300; at < 20000; at += BEAT) w.presses.push({ id, at, clock: -1234567, delay: [0, 45, 10, 80, 30][i++ % 5] });
  const rates = [];
  w.run(18000, (now) => { if (now.s > 6) rates.push(now.r); });
  assert.ok(Math.min(...rates) >= 108 && Math.max(...rates) <= 112, `${Math.min(...rates)} to ${Math.max(...rates)}`);
});

test('a phone cannot press faster than a person', () => {
  const w = world(['Ana'], relay(30));
  w.room.begin(0);
  w.steady(w.players[0].id, 3010, 13000, 10);
  w.run(13000);
  assert.ok(w.players[0].presses <= 84, String(w.players[0].presses));
  assert.ok(w.last.f < 0.2);
});

test('a room holds 40 people; a seat nobody uses any more can be taken', () => {
  const w = world(Array.from({ length: MAX_PLAYERS }, (_, i) => `P${i}`), relay());
  assert.equal(w.room.join('Late', 'en', 1), null);
  w.room.drop(w.players[7].id, 5);
  const late = w.room.join('Late', 'en', 10);
  assert.equal(late.name, 'Late');
  assert.equal(w.room.players.length, MAX_PLAYERS);
  assert.equal(w.room.find(w.players[7].id), undefined);
});

test('nobody is told anyone else\'s key', () => {
  const w = world(['Ana', 'Ben'], relay());
  w.room.begin(0);
  w.run(14000);
  const said = JSON.stringify([w.heard, w.room.view(), w.room.now()]);
  for (const p of w.players) assert.ok(!said.includes(p.key));
});

test('after a server restart the room comes back, and a running round comes back paused', () => {
  const w = world(['Ana', 'Ben', 'Chloé'], relay());
  w.room.begin(0);
  w.steady(w.players[0].id, 3300, 9000);
  w.run(9000);
  const again = Room.load(w.room.save());
  assert.equal(again.phase, 'paused');
  assert.equal(again.heart.t, w.room.heart.t);
  assert.equal(again.heart.flow, w.room.heart.flow);
  assert.ok(again.players.every((p) => !p.on));
  assert.equal(again.rejoin(w.players[1].key).name, 'Ben');
  again.resume(20000);
  for (let now = 20500; now <= 23500; now += 500) again.tick(now);
  assert.equal(again.phase, 'play');
  assert.equal(again.now().h, w.players[1].id, 'Ana is not back yet, so Ben goes on');
});

test('messages stay small: 40 people, the busiest moment', () => {
  const { w } = classOf(40, () => 0);
  assert.ok(JSON.stringify(w.last).length < 420);
});

test('the longest pause and a late handover are the same number, whatever the network does', () => {
  for (let late = 2300; late < 2700; late += 13) {
    const w = world(['Ana', 'Ben'], relay());
    const [a, b] = w.players.map((p) => p.id);
    w.room.begin(0);
    let i = 0;
    const delay = () => [0, 45, 10, 80, 30][i++ % 5];
    let last = 0;
    for (let at = 3300; at < 12950; at += BEAT) w.presses.push({ id: a, at: (last = at), delay: delay() });
    // Ben's phone has pressed before, so the server knows how its clock compares.
    w.presses.push({ id: b, at: last - 400, delay: 0 });
    for (let at = last + late; at < 23500; at += BEAT) w.presses.push({ id: b, at, delay: delay() });
    w.run(24000);
    const { longest, handovers } = w.room.results;
    assert.ok(Math.abs(handovers[0].gap - late / 1000) < 0.02, `${handovers[0].gap} for ${late}`);
    assert.ok(Math.abs(longest.gap - handovers[0].gap) <= 0.011, `${longest.gap} and ${handovers[0].gap}`);
  }
});
