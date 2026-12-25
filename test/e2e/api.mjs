// The server without a browser: what it refuses, what it keeps, and what it forgets.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../../tools/server.mjs';

const wait = (seconds) => new Promise((r) => setTimeout(r, seconds * 1000));
const settings = { mode: 'relay', turn: 10, length: 0 };

function client(server) {
  const post = (path, body, headers = {}) => fetch(server.url + path, {
    method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { Origin: server.url, 'Content-Type': 'application/json', ...headers },
  });
  // One WebSocket that remembers what it heard.
  const socket = (code, hello, origin = server.url) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`${server.url.replace('http', 'ws')}/api/rooms/${code}/live`, { headers: { Origin: origin } });
    const heard = [];
    const s = {
      ws, heard, closed: null,
      say: (message) => ws.send(typeof message === 'string' ? message : JSON.stringify(message)),
      last: (t) => heard.findLast((m) => m.t === t),
      async until(t, test = () => true) {
        for (let i = 0; i < 300; i++) {
          const found = heard.find((m) => m.t === t && test(m));
          if (found) return found;
          await wait(0.02);
        }
        throw new Error(`never heard ${t}. Heard: ${JSON.stringify(heard.slice(-4))} ${JSON.stringify(s.closed)}`);
      },
      async end() { for (let i = 0; i < 200 && !s.closed; i++) await wait(0.02); return s.closed; },
    };
    ws.onopen = () => { if (hello) s.say(hello); resolve(s); };
    ws.onmessage = ({ data }) => heard.push(data === 'pong' ? { t: 'pong' } : JSON.parse(data));
    ws.onclose = ({ code: why, reason }) => { s.closed = { code: why, reason }; reject(new Error('refused')); };
    ws.onerror = () => {};
  });
  const open = async () => (await post('/api/rooms', settings)).json();
  return { post, socket, open, get: (path) => fetch(server.url + path) };
}

const tests = {
  async 'only our own pages may write'(c) {
    assert.equal((await c.post('/api/rooms', settings, { Origin: 'https://example.org' })).status, 403);
    assert.equal((await c.post('/api/answers', {}, { Origin: 'https://example.org' })).status, 403);
    const { code } = await c.open();
    await assert.rejects(c.socket(code, null, 'https://example.org'));
    assert.equal((await c.get('/api/rooms')).status, 405);
    assert.equal((await c.get(`/api/rooms/${code}/live`)).status, 426);
    assert.equal((await c.get('/api/other')).status, 404);
    const page = await c.get('/class');
    assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
  },

  async 'a room: wrong codes, wrong keys, rubbish'(c) {
    assert.equal((await c.get('/api/rooms/ZZZZZ')).status, 404);
    assert.equal((await c.get('/api/rooms/%3Cscript%3E')).status, 404);
    await assert.rejects(c.socket('ZZZZZ', { t: 'join', name: 'x', lang: 'en' }));
    const { code, key } = await c.open();
    assert.deepEqual(await (await c.get(`/api/rooms/${code.toLowerCase()}`)).json(), { phase: 'lobby', people: 0 });
    const thief = await c.socket(code, { t: 'host', key: '0'.repeat(32) });
    assert.deepEqual(await thief.end(), { code: 4005, reason: 'key' });

    const teacher = await c.socket(code, { t: 'host', key });
    const phone = await c.socket(code, { t: 'join', name: '<img src=x onerror=1>', lang: 'en' });
    const you = await phone.until('you');
    assert.equal(you.name, 'img srcx onerr');
    for (const rubbish of ['', '{', 'null', '{"t":"kick","id":1}', '{"t":"start"}', '{"t":"end"}', 'x'.repeat(5000)]) phone.say(rubbish);
    phone.ws.send(new Uint8Array([1, 2, 3]));
    phone.say('ping');
    await phone.until('pong');
    await wait(0.2);
    assert.equal(phone.last('room').phase, 'lobby', 'a phone cannot start or stop the class');
    assert.equal(phone.closed, null);
    assert.ok(!JSON.stringify(teacher.heard).includes(you.key), 'nobody else hears the key of a seat');
    assert.ok(!JSON.stringify(phone.heard).includes(key));

    const second = await c.socket(code, { t: 'host', key });
    assert.equal((await teacher.end()).reason, 'taken');
    second.say({ t: 'kick', id: you.id });
    assert.deepEqual(await phone.end(), { code: 4001, reason: 'kicked' });
    await second.until('room', (m) => m.seats.length === 0);
  },

  async 'a room holds 40 phones, and one more is told so'(c) {
    const { code, key } = await c.open();
    const teacher = await c.socket(code, { t: 'host', key });
    const phones = await Promise.all(Array.from({ length: 40 }, () => c.socket(code, { t: 'join', name: '', lang: 'en' })));
    await Promise.all(phones.map((p) => p.until('you')));
    const extra = await c.socket(code, { t: 'join', name: 'late', lang: 'en' });
    assert.equal((await extra.end()).reason, 'full');
    const { seats } = await teacher.until('room', (m) => m.seats.length === 40);
    const lists = teacher.heard.filter((m) => m.t === 'room').length;
    assert.ok(lists < 30, `${lists} lists of names for 40 people who join at once`);
    assert.equal(new Set(seats.map((s) => s.name)).size, 40, 'forty different names');

    // All forty press at once, for a few seconds.
    teacher.say({ t: 'set', settings: { mode: 'together', turn: 10, length: 60 } });
    teacher.say({ t: 'start' });
    await teacher.until('room', (m) => m.phase === 'play');
    const start = performance.now();
    for (let i = 0; i < 12; i++) {
      for (const p of phones) p.say({ t: 'press', at: performance.now() });
      await wait(Math.max(0, (i + 1) * 0.545 - (performance.now() - start) / 1000));
    }
    const now = teacher.last('now');
    assert.ok(now.a > 0.9, `agree ${now.a}`);
    assert.ok(now.f > 0.5, `flow ${now.f}`);
    const count = teacher.heard.filter((m) => m.t === 'now').length;
    assert.ok(count > 90, `${count} updates in ${((performance.now() - start) / 1000 + 3).toFixed(0)} s`);
    for (const p of phones) p.ws.close();
    await teacher.until('room', (m) => m.seats.length === 40 && m.seats.every((s) => !s.on));
  },

  async 'a phone that floods is cut off'(c) {
    const { code } = await c.open();
    const phone = await c.socket(code, { t: 'join', name: 'fast', lang: 'en' });
    await phone.until('you');
    for (let i = 0; i < 200; i++) phone.say({ t: 'press', at: i });
    assert.deepEqual(await phone.end(), { code: 4008, reason: 'fast' });
  },

  async 'answers: only complete ones, and limited'(c) {
    const good = { lang: 'en', before: { rate: null, stop: 3, sure: 2 }, after: { rate: 110, stop: 2, sure: 7 } };
    assert.equal((await c.post('/api/answers', '{')).status, 400);
    assert.equal((await c.post('/api/answers', { ...good, after: { rate: 110, stop: 9, sure: 7 } })).status, 400);
    assert.equal((await c.post('/api/answers', { ...good, more: 'x'.repeat(3000) })).status, 400);
    assert.equal((await c.post('/api/answers', { ...good, name: 'Ann' })).status, 201);
    const csv = await (await c.get('/api/evidence.csv')).text();
    assert.ok(!csv.includes('Ann'));
    assert.equal(csv.trim().split('\r\n').length, 2);
    // The limits count per minute of the clock, and a new minute may start while we send: so more than twice the limit.
    let refused = 0;
    for (let i = 0; i < 100; i++) if ((await c.post('/api/answers', good)).status === 429) refused++;
    assert.ok(refused >= 10, `${refused} of 100 refused`);
    let rooms = 0;
    for (let i = 0; i < 24; i++) if ((await c.post('/api/rooms', settings)).status === 429) rooms++;
    assert.ok(rooms >= 4, `${rooms} rooms refused`);
  },
};

let failed = 0;
async function check(name, test) {
  const from = performance.now();
  try {
    await test();
    console.log(`ok    ${name} (${((performance.now() - from) / 1000).toFixed(1)} s)`);
  } catch (error) {
    failed++;
    console.log(`FAIL  ${name}\n      ${String(error.stack).slice(0, 1500).replace(/\n/g, '\n      ')}`);
  }
}

const server = await startServer();
for (const [name, test] of Object.entries(tests)) await check(name, () => test(client(server)));
await server.stop();

await check('a server restart: the room, the seats and the round are still there', async () => {
  const store = await mkdtemp(join(tmpdir(), 'be-the-heart-'));
  const first = await startServer({ store });
  let c = client(first);
  const { code, key } = await c.open();
  const teacher = await c.socket(code, { t: 'host', key });
  const phone = await c.socket(code, { t: 'join', name: 'Ana', lang: 'en' });
  const you = await phone.until('you');
  teacher.say({ t: 'start' });
  await teacher.until('now', (m) => m.s > 1);
  await first.stop();
  const second = await startServer({ store });
  c = client(second);
  assert.deepEqual(await (await c.get(`/api/rooms/${code}`)).json(), { phase: 'paused', people: 1 });
  const back = await c.socket(code, { t: 'join', name: '', key: you.key, lang: 'en' });
  assert.deepEqual(await back.until('you'), you);
  await second.stop();
  await rm(store, { recursive: true });
});

await check('a room nobody uses closes by itself and is forgotten', async () => {
  const short = await startServer({ vars: { ROOM_IDLE_MINUTES: 0.05 } });
  const c = client(short);
  const { code } = await c.open();
  const phone = await c.socket(code, { t: 'join', name: 'Ana', lang: 'en' });
  await phone.until('you');
  assert.deepEqual(await phone.end(), { code: 4004, reason: 'gone' });
  assert.equal((await c.get(`/api/rooms/${code}`)).status, 404);
  await short.stop();
});

process.exit(failed ? 1 : 0);
