// Films a class: the big screen and the phones, frame by frame, always the same.
//
//   node tools/film-class.mjs --plan                                        what happens when
//   node tools/film-class.mjs --out /folder                                 the big screen
//   node tools/film-class.mjs --out /folder --screens class,noah --from 14 --to 24
//
// It plays the real rules (shared/room.ts, the same file the server runs) against a clock made of
// frames, and hands every message to the real pages in ?manual. So nothing depends on how fast this
// computer or its network is. What it leaves out is the network itself: that is what npm run e2e tests.
//
//   --out folder    numbered files go to folder/class, folder/amina ... The number is the frame, so
//                   all screens match. Needed, unless you use --plan.
//   --screens a,b   class, amina, noah, lea, dev, maya, or all. Default: class
//   --type png      or jpeg, much smaller
//   --fps 30        frames a second
//   --from --to     seconds of film to save. Default: all. Everything before is still played.
//   --turn 10       seconds each person is the heart: 10, 15, 20 or 30
//   --late 2.5      seconds without a press at the late handover
//   --lang en       or fr
//   --at name       the address shown on the big screen. Default: be-the-heart.example
//   --plan          print what happens when, and save nothing
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { Room } from '../shared/room.ts';
import { startServer } from './server.mjs';

const { values: args } = parseArgs({
  options: {
    out: { type: 'string' }, screens: { type: 'string', default: 'class' }, type: { type: 'string', default: 'png' }, fps: { type: 'string', default: '30' },
    from: { type: 'string', default: '0' }, to: { type: 'string', default: '9999' }, turn: { type: 'string', default: '10' },
    late: { type: 'string', default: '2.5' }, lang: { type: 'string', default: 'en' }, at: { type: 'string', default: 'be-the-heart.example' },
    plan: { type: 'boolean', default: false },
  },
});
const [fps, from, to, turn, late] = [args.fps, args.from, args.to, args.turn, args.late].map(Number);
if (!args.out && !args.plan) throw new Error('Say where the frames should go: --out /some/folder');
if (![10, 15, 20, 30].includes(turn)) throw new Error('--turn must be 10, 15, 20 or 30');

const PEOPLE = ['Amina', 'Noah', 'Léa', 'Dev', 'Maya'];
const CODE = 'HKBRT';                                        // codes have no vowels, so they never spell a word
const LATE = 1;                                              // Noah takes over too late
const BEAT = 60 / 110;
const LOBBY = 4;                                             // seconds: people come in one by one
const END = 7;                                               // seconds of the results
const file = (name) => name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
if (!['png', 'jpeg'].includes(args.type)) throw new Error('--type must be png or jpeg');
const wanted = new Set(args.screens === 'all' ? ['class', ...PEOPLE.map(file)] : args.screens.split(','));
for (const name of wanted) if (name !== 'class' && !PEOPLE.some((p) => file(p) === name)) throw new Error(`nobody called ${name}`);

// --- the story: what each screen hears and does in each frame ---------------------------------------------

function* story() {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const room = new Room(CODE, random);
  const people = [];
  room.configure({ mode: 'relay', turn, length: 0 });
  let nextPress = 0;
  let lastPress = 0;
  let who = 0;
  let ended = null;
  for (let i = 0; ; i++) {
    const seconds = i / fps;
    const at = seconds * 1000;
    const hears = [];                                        // [screen, message]
    const pushes = [];
    const everyone = (message) => { for (const screen of ['class', ...people.map((p) => p.screen)]) hears.push([screen, message]); };
    if (people.length < PEOPLE.length && seconds >= 0.5 + people.length * 0.45) {
      const name = PEOPLE[people.length];
      const { id, key } = room.join(name, args.lang, at, String(people.length).repeat(32));
      people.push({ id, name, screen: file(name) });
      hears.push([file(name), { t: 'you', id, key, name }]);
    }
    if (room.phase === 'lobby' && seconds >= LOBBY) room.begin(at);
    room.tick(at);

    // The person who is the heart presses on the beat. Everybody takes over in time, except one.
    const now = room.now();
    if (room.phase === 'play' && now.h !== who) {
      const place = people.findIndex((p) => p.id === now.h);
      nextPress = who === 0 ? seconds + 0.25 : Math.max(seconds, lastPress + (place === LATE ? late : BEAT * 1.15));
      who = now.h;
    }
    if (room.phase === 'play' && seconds + 1e-6 >= nextPress) {
      room.press(who, nextPress * 1000, at);                 // the finger does not wait for the next frame
      pushes.push([people.find((p) => p.id === who).screen, seconds - nextPress]);
      lastPress = nextPress;
      nextPress += BEAT;
    }
    for (const message of room.news()) everyone(message);
    if (room.phase === 'count' || room.phase === 'play') {
      const after = room.now();
      everyone({ ...after, k: [...now.k, ...after.k], p: [...new Set([...now.p, ...after.p])] });
    }
    if (room.phase === 'end') ended ??= seconds;
    yield { i, seconds, hears, pushes, phase: room.phase };
    if (ended !== null && seconds >= ended + END) return;
  }
}

// --- what happens when, useful for editing ------------------------------------------------------------------

let length = 0;
let phase = '';
const plan = [];
for (const { seconds, hears, phase: next } of story()) {
  length = seconds;
  if (next !== phase) plan.push([seconds, { lobby: 'lobby', count: 'countdown', play: 'first turn', end: 'results' }[next]]);
  phase = next;
  for (const [screen, m] of hears) {
    if (screen === 'class' && m.t === 'handover') plan.push([seconds, `${PEOPLE[m.handover.from - 1]} to ${PEOPLE[m.handover.to - 1]}, gap ${m.handover.gap} s`]);
  }
}
for (const [seconds, what] of plan) console.log(`${seconds.toFixed(2).padStart(6)} s  frame ${String(Math.round(seconds * fps)).padStart(5)}  ${what}`);
console.log(`${length.toFixed(2).padStart(6)} s  the end, ${Math.round(length * fps) + 1} frames at ${fps} a second`);
if (args.plan) process.exit();
const count = Math.max(0, Math.round((Math.min(to, length) - from) * fps) + 1);
const size = [...wanted].reduce((sum, name) => sum + count * (args.type === 'jpeg' ? 0.35 : name === 'class' ? 1.5 : 2.3), 0);
console.log(`\nSaving ${count} frames of ${[...wanted].join(', ')}: about ${size > 1000 ? `${(size / 1000).toFixed(1)} GB` : `${Math.ceil(size)} MB`}.`);

// --- filming ----------------------------------------------------------------------------------------------------

const server = await startServer();
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable',
  args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--mute-audio', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
});
const problems = [];
try {
  // Each screen is filmed on its own from start to end, so the story runs once for every screen.
  await Promise.all([...wanted].map(async (screen) => {
    const big = screen === 'class';
    const folder = `${args.out}/${screen}`;
    await mkdir(folder, { recursive: true });
    const page = await (await browser.createBrowserContext()).newPage();
    page.on('pageerror', (e) => problems.push(`${screen}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`${screen}: ${m.text()}`); });
    await page.setViewport(big ? { width: 1920, height: 1080, deviceScaleFactor: 1 }
      : { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    await page.goto(`${server.url}${big ? '/class' : `/j/${CODE}`}?manual&lang=${args.lang}&at=${encodeURIComponent(args.at)}`);
    await page.waitForFunction(() => window.bth);
    await page.evaluate((n) => { for (let i = 0; i < n; i++) window.bth.frame(1 / 30); }, 45);   // the first fade is over
    let saved = 0;
    for (const { i, seconds, hears, pushes } of story()) {
      if (seconds > to) break;
      const save = seconds >= from;
      await page.evaluate((messages, push, dt, draw) => {
        for (const message of messages) window.bth.feed(message);
        if (push !== null) window.bth.push(push);
        window.bth.frame(dt);
        if (draw) window.bth.render();
      }, hears.filter(([to]) => to === screen).map(([, m]) => m), pushes.find(([to]) => to === screen)?.[1] ?? null, 1 / fps, save);
      if (!save) continue;
      const name = `${folder}/${String(i).padStart(5, '0')}`;
      await page.screenshot(args.type === 'png' ? { path: `${name}.png`, optimizeForSpeed: true } : { path: `${name}.jpg`, type: 'jpeg', quality: 95 });
      if (++saved % 150 === 0) console.log(`${screen}  ${seconds.toFixed(0)} s`);
    }
    console.log(`${folder}  ${saved} frames`);
    await page.close();
  }));
} finally {
  await browser.close();
  await server.stop();
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
