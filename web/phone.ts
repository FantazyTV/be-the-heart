// A phone in a class: join, wait, be the heart, pass it on. It sends only the times of its presses.
// The seat is remembered in this tab, so a reload or a lost connection comes back to the same place.
//
//   ?manual   no network, frames stepped by a script: bth.feed(message), bth.push(ago), bth.frame(dt)

import { createStyleClock } from '../src/capture.js';
import { BEAT, glow } from '../shared/heart.ts';
import { readCode } from '../shared/names.ts';
import type { Now, Refusal, Results, ServerMessage } from '../shared/protocol.ts';
import { onBeat, rateOf } from '../shared/rhythm.ts';
import { $, CALM, MANUAL, TOUCH, codeInAddress, keepAwake, lang, language, make, memory, percent, roomPath, seconds, setText, t } from './lib.ts';
import { Link } from './link.ts';
import { startMotion, type Motion } from './motion.ts';
import { Organs } from './organs.ts';
import { findRoom } from './server.ts';                      // on GitHub Pages: direct.ts

type RoomView = Extract<ServerMessage, { t: 'room' }>;
type State = 'load' | 'code' | 'join' | 'lobby' | 'ready' | 'wait' | 'soon' | 'heart' | 'all' | 'paused' | 'end' | 'no';

const SOON = 5;                                              // seconds of warning before your turn
const SILENCE = 1.3;

const organs = new Organs($<HTMLCanvasElement>('organs'));
let link: Link | null = null;
let code = codeInAddress();
let me = { id: 0, key: '', name: '' };
let room: RoomView | null = null;
let now: Now | null = null;
let results: Results | null = null;
let refusal: Refusal | 'blocked' | null = null;             // blocked: we cannot reach the room
let state: State = 'load';
let time = 0;                                                // seconds since the page was ready
let round = 0;                                               // seconds into the round, between two messages
let mine: number[] = [];                                     // my presses, in seconds of clock()
let myGap: number | null = null;                             // the handover to me
let hadTurn = false;
let buzzed = '';                                             // the last countdown number we vibrated for
let restBeat = 0.6;
let pillow: (() => void) | null = null;                      // stops the motion sensor

const clock = () => (MANUAL ? time : performance.now() / 1000);
const nameOf = (id: number) => room?.seats.find((seat) => seat.id === id)?.name ?? '\u2026';
const buzz = (pattern: number | number[]) => { if (!MANUAL) navigator.vibrate?.(pattern); };

// --- messages ------------------------------------------------------------------------------------------

function hear(message: ServerMessage) {
  switch (message.t) {
    case 'you':
      me = message;
      memory.set(`seat-${code}`, message.key);
      memory.set('name', message.name);
      break;
    case 'room':
      if (message.phase === 'count' && room?.phase !== 'count' && room?.phase !== 'paused') {
        hadTurn = false;
        myGap = null;
        results = null;
        mine = [];
        round = 0;
      }
      if (message.phase === 'play') keepAwake();
      if (message.phase !== 'count' && message.phase !== 'play') now = null;
      room = message;
      break;
    case 'now':
      if (message.h !== me.id && now?.h === me.id) hadTurn = true;
      now = message;
      if (Math.abs(round - message.s) > 0.12) round = message.s;
      if (message.h !== me.id) for (const strength of message.k) if (room?.settings.mode === 'relay') organs.beat(strength);
      break;
    case 'handover':
      if (message.handover.to === me.id) myGap = message.handover.gap;
      break;
    case 'results':
      results = message.results;
      break;
    case 'no':
      refusal = message.why;
      if (message.why === 'gone' || message.why === 'kicked') memory.set(`seat-${code}`, null);
      break;
  }
  show();
}

function connect(name: string) {
  link?.close();
  refusal = null;
  link = new Link(code!, {
    hello: () => ({ t: 'join', name, lang, key: me.key || memory.get(`seat-${code}`) || undefined }),
    message: hear,
    status: (connected) => {
      setText($('notice'), connected ? '' : t.phoneLost);
      show();
    },
  });
}

// --- presses ---------------------------------------------------------------------------------------------

// at: when the finger came down, in ms of performance.now(). In ?manual, of our own time.
function press(at: number) {
  if (state !== 'heart' && state !== 'all' && state !== 'soon') return;
  link?.send({ t: 'press', at });
  if (at / 1000 - (mine.at(-1) ?? -1) < 0.12) return;
  if (state === 'soon') return;                              // a little early: the server decides if it counts
  mine = [...mine.slice(-10), at / 1000];
  organs.beat(1);
  buzz(18);
  show();
}

async function chooseInput() {
  const wanted = document.querySelector<HTMLInputElement>('[name=input]:checked')!.value;
  pillow?.();
  pillow = null;
  setText($('inputNote'), '');
  if (wanted !== 'pillow') return;
  const { motion, stop } = await startMotion(press);
  if (motion === 'ok') {
    pillow = stop;
    setText($('inputNote'), t.pillowSteps[1]);
    return;
  }
  const why: Record<Exclude<Motion, 'ok'>, string> = { none: t.pillowNoSensor, https: t.pillowNoHttps, denied: t.pillowDenied };
  setText($('inputNote'), why[motion]);
  document.querySelector<HTMLInputElement>('[value=tap]')!.checked = true;
}

// --- what is on screen --------------------------------------------------------------------------------------

function whichState(): State {
  if (refusal) return 'no';
  if (!code) return 'code';
  if (!room || !me.id) return link ? 'load' : 'join';
  const relay = room.settings.mode === 'relay';
  switch (room.phase) {
    case 'lobby': return 'lobby';
    case 'end': return 'end';
    case 'paused': return 'paused';
    case 'count': return 'ready';
    default:
      if (!now) return 'wait';
      if (!relay) return 'all';
      if (now.h === me.id) return 'heart';
      return now.n === me.id && now.u <= SOON ? 'soon' : 'wait';
  }
}

const howTo = () => (pillow ? t.phonePush : TOUCH || MANUAL ? t.phonePress : t.phonePressKey);

function placeInLine() {
  if (!room || !now) return '';
  const { order, settings } = room;
  if (hadTurn && !settings.length) return '';
  const at = order.indexOf(now.h);
  const line = [...order.slice(at + 1), ...(settings.length ? order.slice(0, at) : [])].filter((id) => room!.seats.find((s) => s.id === id)?.on);
  const place = line.indexOf(me.id);
  return place < 0 ? '' : t.phonePlace(place + 1);
}

function show() {
  state = whichState();
  document.body.dataset.state = state;
  setText($('me'), me.name || '');
  setText($('roomCode'), code ?? '');
  let [main, sub, count] = ['', '', ''];
  const rate = Math.round(rateOf(mine, clock()));
  const quiet = now !== null && now.g > SILENCE && now.s > SILENCE;
  const relay = room?.settings.mode === 'relay';
  switch (state) {
    case 'load': sub = t.phoneLooking; break;
    case 'lobby': [main, sub] = [t.phoneIn(me.name), t.phoneWait]; break;
    case 'ready':
      if (!relay || now?.h === me.id) {
        main = relay ? t.phoneFirst : t.phoneTogetherIn;
        count = String(Math.max(1, Math.ceil(now?.c ?? 3)));
      } else [main, sub] = [t.ready, now ? t.firstUp(nameOf(now.h)) : ''];
      break;
    case 'wait':
      main = hadTurn && !placeInLine() ? t.phoneDone : now ? t.phoneHeartIs(nameOf(now.h)) : '';
      sub = hadTurn && !placeInLine() ? (now ? t.phoneHeartIs(nameOf(now.h)) : '') : placeInLine();
      break;
    case 'soon': [main, count] = [t.phoneReady, String(Math.max(1, Math.ceil(now!.u)))]; break;
    case 'heart':
      main = t.phoneNow;
      if (quiet) [main, sub] = [t.phoneStop, howTo()];
      else if (mine.length < 4 || !rate) sub = howTo();
      else sub = rate < 96 ? t.phoneFaster : rate > 124 ? t.phoneSlower : t.phoneGood;
      if (myGap !== null && mine.length < 7 && !quiet) sub = t.phoneGap(seconds(myGap));
      break;
    case 'all':
      main = quiet ? t.phoneStop : t.allHeart;
      sub = quiet || !now?.a ? howTo() : t.phoneAgree(percent(now.a));
      break;
    case 'paused': main = t.phonePaused; break;
    case 'end': [main, sub] = [results ? t.resultsTitle(t.secondsShort(Math.round(results.seconds))) : t.phoneWait, results ? t.phoneAgain : '']; break;
    case 'no': [main, sub] = [t.phoneNo[refusal!], refusal === 'blocked' ? t.phoneBlocked : '']; break;
  }
  if (state === 'no') setText($('notice'), '');              // it says more than "connection lost"
  setText($('main'), main);
  setText($('sub'), sub);
  setText($('count'), count);
  setText($('rate'), rate ? String(rate) : '\u2013');
  $('bottom').classList.toggle('good', onBeat(rate));
  document.body.classList.toggle('urgent', state === 'heart' && quiet);
  if (state === 'heart' && room) $('turnBar').style.transform = `scaleX(${Math.max(0, now!.u / room.settings.turn).toFixed(3)})`;
  if (state === 'end' && results) {
    const own = results.people[me.id] ?? { presses: 0, rate: 0 };
    const one = (value: string, label: string) => make('div', {}, make('dt', { textContent: label }), make('dd', { textContent: value }));
    $('mine').replaceChildren(one(String(own.presses), t.phoneYour), one(own.rate ? String(own.rate) : '\u2013', t.phoneYourRate), one(seconds(results.longest.gap), t.phoneClassLongest));
  }
  if (count !== buzzed) {
    if (count) buzz(count === '1' ? 90 : 45);
    else if (buzzed && (state === 'heart' || state === 'all')) buzz(160);              // now!
    buzzed = count;
  }
}

function frame(dt: number) {
  time += dt;
  const moving = room?.phase === 'play';
  if (moving) round += dt;
  if (!moving && (state === 'lobby' || state === 'join' || state === 'code')) {
    restBeat -= dt;
    if (restBeat <= 0) {
      restBeat = 60 / 66;
      organs.beat(0.8);
    }
  }
  const light = now ? glow(now.b, now.f) : state === 'end' ? 0.5 : room && room.phase !== 'lobby' ? 0.2 : 0.84;
  organs.frame(CALM ? dt * 0.5 : dt, {
    glow: light, beat: (round / BEAT) % 1, good: onBeat(rateOf(mine, clock())),
    guide: state === 'heart' || state === 'all' ? 1 : 0,
  });
  if (state === 'heart' || state === 'all') show();
}

// --- start ------------------------------------------------------------------------------------------------------

async function checkCode(typed: string) {
  const found = readCode(typed);
  if (!found) return void setText($('codeNote'), t.codeBad);
  setText($('codeNote'), t.phoneLooking);
  const answer = await findRoom(found);
  setText($('codeNote'), answer === 'open' ? '' : answer === 'blocked' ? `${t.phoneNo.blocked} ${t.phoneBlocked}` : t.phoneNo[answer]);
  if (answer !== 'open') return;
  code = found;
  history.replaceState(null, '', roomPath(found, location.search));
  enter();
}

function enter() {
  if (code && memory.get(`seat-${code}`)) return connect('');       // we have a seat: straight back in
  $<HTMLInputElement>('name').value ||= memory.get('name') ?? '';
  show();
}

// Is there a room with the code in the address? People can already type their name in the meantime.
async function look() {
  enter();
  if (!code || memory.get(`seat-${code}`)) return;
  const answer = await findRoom(code);
  if (answer !== 'gone' && answer !== 'blocked') return;
  link?.close();
  refusal = answer;
  show();
}

function listen() {
  $('codeForm').onsubmit = (event) => {
    event.preventDefault();
    checkCode($<HTMLInputElement>('code').value);
  };
  $('nameForm').onsubmit = (event) => {
    event.preventDefault();
    connect($<HTMLInputElement>('name').value);
    ($('name') as HTMLInputElement).blur();
    show();
  };
  $('input').onchange = chooseInput;
  $('leave').onclick = () => {
    link?.send({ t: 'leave' });
    link?.close();
    link = null;
    memory.set(`seat-${code}`, null);
    room = null;
    me = { id: 0, key: '', name: '' };
    show();
  };
  $('retry').onclick = () => {
    const why = refusal;
    const back = why === 'taken' || why === 'full' || why === 'fast';
    refusal = null;
    link = null;
    room = null;
    if (why === 'blocked') return look();
    if (!back) {
      me = { id: 0, key: '', name: '' };
      code = null;
      history.replaceState(null, '', roomPath(null, location.search));
      return show();
    }
    connect($<HTMLInputElement>('name').value);
    show();
  };
  if (!SERVER) addEventListener('hashchange', () => location.reload());                 // the code of another room
  $('now').addEventListener('pointerdown', (event) => {
    if ((event.target as Element).closest('button, label, input')) return;
    event.preventDefault();
    press(event.timeStamp);
  });
  addEventListener('keydown', (event) => {
    if (event.code !== 'Space' || (event.target as Element).closest('input, button, a')) return;
    event.preventDefault();
    if (!event.repeat) press(event.timeStamp);
  });
}

async function start() {
  listen();
  language(show);
  organs.load().then(() => { if (!MANUAL) organs.render(); });
  if (!MANUAL) {
    look();
    let last = performance.now();
    const tick = (at: number) => {
      const dt = Math.min(0.25, (at - last) / 1000);
      last = at;
      if (!document.hidden) {
        frame(dt);
        organs.render();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return;
  }
  await Promise.all([organs.load(), document.fonts.load('600 40px "Instrument Sans"')]);
  const styles = createStyleClock();
  link = new Link('', { hello: () => ({ t: 'leave' }), message: hear, status: () => {} });
  show();
  Object.assign(window, {
    bth: {
      feed: hear,
      push: (ago = 0) => press((time - ago) * 1000),
      frame(dt: number) { styles.advance(dt); frame(dt); styles.hold(); },
      render: () => organs.render(),
      sent: link.sent,
      get phase() { return state; },
      get clock() { return time; },
    },
  });
}

start();
