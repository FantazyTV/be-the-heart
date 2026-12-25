// The class screen: opens a room, shows who is there, and shows one heart kept going by everyone.
// It draws what the server says. The only thing it decides is what to ask the server for.
//
//   ?manual   nothing moves by itself and there is no network: a script feeds the messages with
//             bth.feed() and steps the frames (tools/film-class.mjs). &at=address is what it shows.

import { drawChart } from '../src/chart.js';
import { createStyleClock } from '../src/capture.js';
import { Sound } from '../src/sound.js';
import { BEAT, glow, withoutHelp } from '../shared/heart.ts';
import {
  DEFAULTS, LENGTHS, TURNS, type ClientMessage, type Handover, type Now, type Results, type ServerMessage, type Settings,
} from '../shared/protocol.ts';
import { onBeat } from '../shared/rhythm.ts';
import { $, MANUAL, clock, keepAwake, language, make, memory, percent, qr, query, roomPath, seconds, setText, t } from './lib.ts';
import { Link } from './link.ts';
import { closeRoom, openRoom } from './server.ts';           // on GitHub Pages: direct.ts
import type { Body } from './stage.ts';

type RoomView = Extract<ServerMessage, { t: 'room' }>;

const GOOD_GAP = 1.1;                                        // seconds: hardly a pause
const BAD_GAP = 2;                                           // seconds: the brain dims
const TOAST = 3.6;                                           // seconds a handover stays on screen
const SILENCE = 1.3;                                         // seconds without a press before we say so

const sound = new Sound();
let link: Link | null = null;
let host = { code: '', key: '' };
let settings: Settings = { ...DEFAULTS };
let room: RoomView | null = null;
let now: Now | null = null;
let results: Results | null = null;
let body: Body | null = null;
let phase = 'setup';
let time = 0;                                                // seconds since the page was ready
let round = 0;                                               // seconds into the round, between two messages
let restBeat = 0;
let life = 1;
let fade = 0;
let toast: { handover: Handover; until: number } | null = null;
let lit = new Map<number, number>();                         // together: whose dot is lit, until when

const name = (id: number) => room?.seats.find((seat) => seat.id === id)?.name ?? '\u2026';
const say = (message: ClientMessage) => link?.send(message);

// --- messages from the server ------------------------------------------------------------------------

function hear(message: ServerMessage) {
  switch (message.t) {
    case 'room':
      room = message;
      settings = message.settings;
      go(message.phase);
      showSeats();
      showSettings();
      break;
    case 'now':
      now = message;
      if (Math.abs(round - message.s) > 0.12) round = message.s;
      for (const strength of message.k) {
        body?.beat(strength, true);
        sound.thump(strength);
      }
      for (const id of message.p) lit.set(id, time + 0.16);
      break;
    case 'handover':
      toast = { handover: message.handover, until: time + TOAST };
      break;
    case 'results':
      results = message.results;
      showResults();
      break;
    case 'no':
      leave(message.why === 'taken' ? t.classTaken : t.classGone);
      break;
  }
}

function go(next: string) {
  if (next === phase) return;
  const before = phase;
  phase = next;
  document.body.dataset.phase = next;
  if (next === 'count' && before !== 'paused') {
    body?.setLying(true);
    body?.cutTo('over');
    fade = 0;
    round = 0;
    life = 0.1;
    results = null;
    toast = null;
  }
  if (next === 'setup' || next === 'lobby') {
    body?.setLying(false);
    if (!['setup', 'lobby'].includes(before)) {
      body?.cutTo('lobby');
      fade = 0;
    }
  }
  if (next === 'play') keepAwake();
  setText($('pause'), next === 'paused' ? t.resume : t.pause);
}

// --- opening and closing ------------------------------------------------------------------------------

function connect() {
  link?.close();
  memory.set('class', JSON.stringify(host));
  link = new Link(host.code, {
    hello: () => ({ t: 'host', key: host.key }),
    message: hear,
    status: (connected) => setText($('notice'), connected ? '' : t.classLost),
  });
}

async function open() {
  const button = $<HTMLButtonElement>('open');
  button.disabled = true;
  setText(button, t.opening);
  sound.start();
  try {
    host = await openRoom(settings);
    setText($('notice'), '');
    connect();
    showInvite();
  } catch (error) {
    setText($('notice'), error instanceof Error && error.message === 'fast' ? t.openFast : t.openFail);
  }
  button.disabled = false;
  setText(button, t.openRoom);
}

function leave(notice = '') {
  link?.close();
  link = null;
  closeRoom();
  memory.set('class', null);
  room = now = results = null;
  setText($('notice'), notice);
  showSettings();
  go('setup');
}

// --- lobby --------------------------------------------------------------------------------------------

const address = () => (MANUAL && query.get('at')) || location.host;

function showInvite() {
  const phonePage = address() + roomPath(null);
  setText($('address'), phonePage);
  $('address').style.setProperty('--fit', String(Math.max(0.6, Math.min(1, 28 / phonePage.length))));      // a long address stays as wide as the code below it, so the QR code does not slide over the body
  setText($('code'), host.code);
  $('smallCode').replaceChildren(make('b', { textContent: host.code }), make('span', { textContent: phonePage }));
  const phone = MANUAL && address().includes('/') ? `/j#${host.code}` : roomPath(host.code);      // filmed with the address of a site in a folder: no server there
  qr(`${MANUAL ? 'https:' : location.protocol}//${address()}${phone}`, $('qr'));
  $('localhost').hidden = MANUAL || !SERVER || !/^(localhost|127\.|\[::1\])/.test(location.hostname);
}

function showSeats() {
  if (!room) return;
  const { seats } = room;
  setText($('people'), seats.length ? t.people(seats.filter((s) => s.on).length) : t.nobodyYet);
  $('removeHint').hidden = !seats.length;
  $<HTMLButtonElement>('start').disabled = !seats.some((s) => s.on);
  $('seats').replaceChildren(...seats.map((seat) => make('button', {
    type: 'button', textContent: seat.name, className: seat.on ? '' : 'off', ariaLabel: t.remove(seat.name),
    onclick: () => say({ t: 'kick', id: seat.id }),
  })));
  $('dots').replaceChildren(...seats.filter((s) => s.on).map((seat) => {
    const dot = make('i');
    dot.dataset.id = String(seat.id);
    return dot;
  }));
  document.body.classList.toggle('relay', settings.mode === 'relay');
  document.body.classList.toggle('together', settings.mode === 'together');
}

function showSettings() {
  const form = $('settings');
  const home = room ? $('lobbyForm') : $('setupForm');
  if (form.parentElement !== home) home.append(form);
  const pick = (id: string, field: 'turn' | 'length', options: readonly number[], label: (n: number) => string) => {
    $(id).querySelector('.options')!.replaceChildren(...options.map((n) => make('label', {},
      make('input', { type: 'radio', name: field, value: String(n), checked: settings[field] === n }), label(n))));
  };
  const relay = settings.mode === 'relay';
  pick('turns', 'turn', TURNS, t.secondsShort);
  pick('lengths', 'length', relay ? LENGTHS : LENGTHS.slice(1), (n) => (n ? t.minutesShort(n / 60) : t.lengthOnce));
  $('turns').hidden = !relay;
  for (const input of form.querySelectorAll<HTMLInputElement>('[name=mode]')) input.checked = input.value === settings.mode;
}

function readForm() {
  const data = new FormData($<HTMLFormElement>('settings'));
  const mode = data.get('mode') === 'together' ? 'together' : 'relay';
  let length = Number(data.get('length') ?? settings.length);
  if (mode !== settings.mode) length = mode === 'relay' ? 0 : 60;
  settings = { mode, turn: Number(data.get('turn') ?? settings.turn), length };
  if (room) say({ t: 'set', settings });
  else showSettings();
}

// --- while the class plays ------------------------------------------------------------------------------

function showPlay() {
  if (!now || !room) return;
  const relay = room.settings.mode === 'relay';
  const counting = phase === 'count';
  const silent = phase === 'play' && now.g > SILENCE;
  const left = Math.ceil(now.u);
  setText($('count'), counting ? String(Math.max(1, Math.ceil(now.c))) : '');
  $('play').classList.toggle('gap', silent);
  if (phase === 'paused') {
    setText($('who'), t.paused);
    setText($('sub'), '');
  } else if (counting) {
    setText($('who'), t.ready);
    setText($('sub'), relay ? t.firstUp(name(now.h)) : t.allHeart);
  } else {
    setText($('who'), relay ? t.isHeart(name(now.h)) : t.allHeart);
    setText($('sub'), silent ? t.gapNow(seconds(now.g)) : relay && now.n && left <= 5 ? t.nextIn(name(now.n), Math.max(1, left)) : '');
  }
  $('turnBar').style.transform = `scaleX(${relay ? Math.max(0, now.u / room.settings.turn).toFixed(3) : 0})`;

  const at = room.order.indexOf(now.h);
  const queue = relay ? [now.h, ...room.order.slice(at + 1), ...(room.settings.length ? room.order.slice(0, at) : [])] : [];
  const crew = queue.filter((id, i) => i === 0 || room!.seats.find((s) => s.id === id)?.on).slice(0, 6).map(name);
  if (!now.n) crew.length = Math.min(crew.length, 1);
  const list = $('crew');
  if (list.dataset.now !== crew.join('|')) {
    list.dataset.now = crew.join('|');
    list.replaceChildren(...crew.map((textContent) => make('li', { textContent })));
  }

  if (!relay) {
    setText($('agreeValue'), percent(now.a));
    $('agree').classList.toggle('good', now.a >= 0.7);
    for (const dot of $('dots').children as HTMLCollectionOf<HTMLElement>) {
      const until = lit.get(Number(dot.dataset.id)) ?? 0;
      dot.style.background = until > time ? '#ffb052' : '';
    }
  }

  setText($('rate'), now.r ? String(now.r) : '\u2013');
  $('rateBox').classList.toggle('good', onBeat(now.r));
  $('needle').style.transform = `translateX(${(Math.max(0, Math.min(1, (now.r - 60) / 100)) * 100).toFixed(1)}%)`;
  $('needle').style.opacity = now.r ? '1' : '0';
  setText($('flow'), percent(now.f));
  $('flowBar').style.transform = `scaleX(${now.f.toFixed(3)})`;
  setText($('time'), clock(Math.ceil(now.l - 0.001)));

  const showing = toast && toast.until > time && phase === 'play' && !silent;
  $('toast').style.opacity = showing ? String(Math.min(1, (toast!.until - time) / 0.4)) : '0';
  if (showing) {
    const { gap } = toast!.handover;
    setText($('toastGap'), seconds(gap));
    setText($('toastSay'), gap <= GOOD_GAP ? t.handoverGood : gap >= BAD_GAP ? t.handoverBad : '');
    $('toast').classList.toggle('bad', gap >= BAD_GAP);
  }
}

// --- results ----------------------------------------------------------------------------------------------

function showResults() {
  if (!results || !room) return;
  const { handovers, longest, seconds: length } = results;
  const relay = results.mode === 'relay';
  const best = handovers.length ? Math.min(...handovers.map((h) => h.gap)) : 0;
  const stat = (value: string, label: string) => make('div', {}, make('b', { textContent: value }), make('span', { textContent: label }));
  setText($('endTitle'), t.resultsTitle(length < 90 ? t.secondsShort(Math.round(length)) : clock(length)));
  $('stats').replaceChildren(
    stat(percent(results.good), t.statGood),
    stat(seconds(longest.gap), t.statLongest),
    ...(relay && best ? [stat(seconds(best), t.statBest)] : []),
    ...(relay ? [] : [stat(percent(results.agree), t.statAgree)]),
    stat(String(results.rate || '\u2013'), t.statRate),
    stat(String(results.presses), t.statPresses),
  );
  $('handovers').hidden = !handovers.length;
  const widest = Math.max(3, ...handovers.map((h) => h.gap));
  $('handoverList').replaceChildren(...handovers.map((h) => {
    const bar = make('i');
    bar.style.width = `${Math.max(4, (h.gap / widest) * 100)}%`;
    return make('li', { className: h.gap >= BAD_GAP ? 'bad' : '' },
      make('span', { textContent: `${name(h.from)} \u2192 ${name(h.to)}` }), make('div', {}, bar), make('b', { textContent: seconds(h.gap) }));
  }));
  $('marks').replaceChildren(...handovers.map((h) => {
    const mark = make('i');
    mark.style.left = `${(h.at / length) * 100}%`;
    return mark;
  }));
  drawResults();
}

function drawResults() {
  if (!results || phase !== 'end') return;
  drawChart($('chart'), results.trace, withoutHelp(results.start, results.seconds), { you: t.classLabel, nobody: t.nobody });
  $('chart').setAttribute('aria-label', `${t.classChart} ${percent(results.good)} ${t.statGood}.`);
}

// --- one frame ----------------------------------------------------------------------------------------------

function frame(dt: number) {
  time += dt;
  fade += (1 - fade) * Math.min(1, dt * 2.6);
  const playing = phase === 'play';
  const resting = phase === 'setup' || phase === 'lobby';
  if (playing) {
    const before = Math.floor(round / BEAT);
    round += dt;
    if (Math.floor(round / BEAT) !== before) sound.tick();
  }
  if (resting) {
    restBeat -= dt;
    if (restBeat <= 0) {
      restBeat = 60 / 66;
      body?.beat(0.95, false);
    }
  }
  const flow = resting ? 0.9 : now?.f ?? 0;
  const alive = resting ? 1 : flow > 0.25 ? 0.35 + 0.65 * flow : 0.1;
  life += (alive - life) * Math.min(1, dt * 4);
  const light = resting ? 0.84 : glow(now?.b ?? 30, flow);
  const look = {
    brain: light, flow, life, fade, beat: playing ? (round / BEAT) % 1 : 0,
    ring: playing ? 1 : 0, good: now && onBeat(now.r) ? 1 : 0,
  };
  // Small steps, so the light also travels at the right speed on a slow computer.
  for (let left = dt; left > 1e-6; left -= 0.05) body?.update(Math.min(left, 0.05), look);
  sound.mood(light, phase === 'end' ? 0.4 : fade);
  if (phase === 'count' || playing || phase === 'paused') showPlay();
}

// --- start ----------------------------------------------------------------------------------------------------

function listen() {
  $('open').onclick = open;
  $('start').onclick = () => { sound.start(); say({ t: 'start' }); };
  $('pause').onclick = () => say({ t: phase === 'paused' ? 'resume' : 'pause' });
  $('pass').onclick = () => say({ t: 'pass' });
  $('stop').onclick = () => say({ t: 'end' });
  $('again').onclick = () => say({ t: 'again' });
  $('close').onclick = () => leave();
  $('mute').onclick = () => {
    sound.toggle();
    showSound();
  };
  $('settings').addEventListener('change', readForm);
  new ResizeObserver(drawResults).observe($('chart'));
}

function showSound() {
  setText($('mute'), sound.on ? t.soundOn : t.soundOff);
  $('mute').setAttribute('aria-pressed', String(!sound.on));
}

async function start() {
  listen();
  language(() => {
    showSound();
    showSettings();
    showSeats();
    showResults();
    setText($('pause'), phase === 'paused' ? t.resume : t.pause);
  });
  const saved = MANUAL ? null : memory.get('class');
  if (saved) {                                               // the page was reloaded: the class is still there
    host = JSON.parse(saved);
    connect();
    showInvite();
  }
  // The words and buttons work already. The body follows when it has been downloaded.
  const { loadBody, animate } = await import('./stage.ts');
  body = await loadBody($<HTMLCanvasElement>('stage'));
  if (['setup', 'lobby', 'end'].includes(phase)) body.cutTo('lobby');
  else {
    body.setLying(true);
    body.cutTo('over');
  }
  await document.fonts.load('600 40px "Instrument Sans"');
  if (!MANUAL) return animate(body, frame);

  const styles = createStyleClock();
  link = new Link('', { hello: () => ({ t: 'leave' }), message: hear, status: () => {} });
  Object.assign(window, {
    bth: {
      feed(message: ServerMessage) {
        if (message.t === 'room' && host.code !== message.code) {
          host = { code: message.code, key: '' };
          showInvite();
        }
        hear(message);
      },
      frame(dt: number) { styles.advance(dt); frame(dt); styles.hold(); },
      render: () => body?.render(),
      sent: link.sent,
      get phase() { return phase; },
      get clock() { return time; },
      info: () => body?.info(),
    },
  });
}

start();
