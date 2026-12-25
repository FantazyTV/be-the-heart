// The desk of a class room without a server (web/desk.ts), with pretend connections and a pretend clock.
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { Room } from '../shared/room.ts';
import { Desk } from '../web/desk.ts';

function school(t, { room = new Room('KMTRW') } = {}) {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  t.after(() => mock.timers.reset());
  const all = { saved: '', running: false };
  const desk = new Desk(room, {
    clock(tick) {
      const timer = setInterval(tick, 50);
      all.running = true;
      return () => { clearInterval(timer); all.running = false; };
    },
    save: (state) => { all.saved = state; },
  });
  // Someone who connects. `got` is what they were told.
  const connect = (own = false) => {
    const line = { got: [], closed: false, send: (text) => line.got.push(text === 'pong' ? { t: 'pong' } : JSON.parse(text)), close: () => { line.closed = true; } };
    line.say = (message) => desk.hear(line, typeof message === 'string' ? message : JSON.stringify(message));
    line.last = (kind) => line.got.findLast((m) => m.t === kind);
    desk.open(line, own);
    return line;
  };
  const teacher = connect(true);
  teacher.say({ t: 'host', key: 'a'.repeat(32) });
  const join = (name, key) => {
    const phone = connect();
    phone.say({ t: 'join', name, lang: 'en', key });
    return phone;
  };
  const pass = (seconds) => { for (let i = 0; i < seconds * 20; i++) mock.timers.tick(50); };
  return { all, desk, room, teacher, connect, join, pass };
}

test('a phone joins, drops out and gets its seat back with its key', (t) => {
  const { room, teacher, join, desk, pass } = school(t);
  const ana = join('Ana');
  const seat = ana.last('you');
  pass(0.1);
  assert.deepEqual(teacher.last('room').seats, [{ id: seat.id, name: 'Ana', on: true }]);
  desk.gone(ana);
  pass(0.1);
  assert.equal(teacher.last('room').seats[0].on, false);
  const back = join('', seat.key);
  assert.deepEqual(back.last('you'), seat);
  assert.equal(room.players.length, 1);
});

test('the same seat on a second connection: the newest one has it', (t) => {
  const { desk, room, join, pass } = school(t);
  const first = join('Ana');
  const second = join('', first.last('you').key);
  assert.equal(first.last('no').why, 'taken');
  assert.ok(first.closed);
  desk.gone(first);                                          // the old connection closes later
  pass(0.1);
  assert.ok(room.players[0].on);
  assert.equal(second.closed, false);
});

test('only the class screen in this page can be the teacher', (t) => {
  const { desk, room, connect, join } = school(t);
  const stranger = connect();
  stranger.say({ t: 'host', key: 'a'.repeat(32) });
  assert.equal(stranger.last('no').why, 'key');
  assert.ok(stranger.closed);
  const ana = join('Ana');
  ana.say({ t: 'start' });
  ana.say({ t: 'kick', id: ana.last('you').id });
  assert.equal(room.phase, 'lobby');
  assert.equal(room.players.length, 1);
  assert.equal(ana.closed, false);
  desk.hear(stranger, '{"t":"start"}');                      // nobody listens after hanging up
});

test('leaving, being removed, and closing the room', (t) => {
  const { all, desk, room, teacher, join } = school(t);
  const [ana, bo, cy] = ['Ana', 'Bo', 'Cy'].map((name) => join(name));
  ana.say({ t: 'leave' });
  assert.ok(ana.closed);
  teacher.say({ t: 'kick', id: bo.last('you').id });
  assert.equal(bo.last('no').why, 'kicked');
  assert.deepEqual(room.players.map((p) => p.name), ['Cy']);
  assert.match(all.saved, /Cy/);
  desk.close();
  assert.equal(cy.last('no').why, 'gone');
  assert.ok(cy.closed);
});

test('41 phones: the last one is told that the room is full', (t) => {
  const { teacher, join, pass } = school(t);
  const before = teacher.got.length;
  const phones = Array.from({ length: 40 }, (_, i) => join(`P${i}`));
  const late = join('Late');
  assert.equal(late.last('no').why, 'full');
  assert.ok(phones.every((phone) => !phone.closed));
  pass(0.1);
  assert.ok(teacher.got.length - before <= 2, 'one list for everyone who came together');
});

test('a phone that sends too much is cut off, a fast presser is not', (t) => {
  const { join, pass } = school(t);
  const fast = join('Fast');
  for (let i = 0; i < 100; i++) { fast.say({ t: 'press', at: i * 100 }); pass(0.1); }
  assert.equal(fast.closed, false);
  const flood = join('Flood');
  for (let i = 0; i < 60; i++) flood.say({ t: 'press', at: i });
  assert.equal(flood.last('no').why, 'fast');
  assert.ok(flood.closed);
});

test('nonsense does nothing', (t) => {
  const { connect, desk, join, room } = school(t);
  const someone = connect();
  for (const raw of ['', '{', 'null', '[]', '{"t":"join"}', 'x'.repeat(5000), 7, null, undefined, { t: 'join', name: 'Obj' }]) desk.hear(someone, raw);
  assert.equal(room.players.length, 0);
  const ana = join('Ana');
  ana.say('ping');
  assert.equal(ana.got.at(-1).t, 'pong');
});

test('a round: the clock runs only while the class plays, and silent phones are dropped', (t) => {
  const { all, room, teacher, join, pass } = school(t);
  teacher.say({ t: 'set', settings: { mode: 'relay', turn: 10, length: 0 } });
  const [ana, bo] = ['Ana', 'Bo'].map((name) => join(name));
  pass(0.1);
  assert.equal(all.running, false);
  teacher.say({ t: 'start' });
  pass(3.2);
  assert.equal(all.running, true);
  assert.equal(room.phase, 'play');
  const press = (phone) => { for (let i = 0; i < 17; i++) { phone.say({ t: 'press', at: Date.now() }); pass(0.55); } };
  press(ana);
  assert.ok(teacher.last('now').f > 0.8);
  assert.equal(teacher.last('now').r, 109);
  assert.equal(ana.last('now').s, teacher.last('now').s, 'every screen gets the same');
  pass(0.5);
  press(bo);
  pass(1);
  assert.equal(room.phase, 'end');
  assert.equal(all.running, false);
  assert.equal(bo.last('results').results.handovers.length, 1);
  assert.equal(join('Late').last('results').results.presses, bo.last('results').results.presses);

  teacher.say({ t: 'start' });
  for (let i = 0; i < 4; i++) { bo.say('ping'); pass(4); }   // Ana's phone says nothing any more
  assert.ok(ana.closed);
  assert.equal(room.players.find((p) => p.name === 'Ana').on, false);
  assert.equal(room.players.find((p) => p.name === 'Bo').on, true);
});

test('the teacher reloads the page in the middle of a round', (t) => {
  const first = school(t);
  const ana = first.join('Ana');
  first.teacher.say({ t: 'start' });
  first.pass(9);
  assert.equal(first.room.phase, 'play');
  first.desk.save();
  mock.timers.reset();

  const second = school(t, { room: Room.load(first.all.saved) });
  assert.equal(second.teacher.last('room').phase, 'paused');
  assert.equal(second.teacher.last('room').seats[0].on, false);
  assert.equal(second.join('', ana.last('you').key).last('you').name, 'Ana');
  second.teacher.say({ t: 'resume' });
  second.pass(3.5);
  assert.equal(second.room.phase, 'play');
});
