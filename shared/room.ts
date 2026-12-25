// The rules of a class. No network and no clock in here: whoever runs it passes in the time in
// milliseconds. The server, the tests and the video tool all run this same file.
//
//   lobby -> count (3 seconds) -> play -> end -> lobby
//                                 play <-> paused (coming back counts down again)
//
//   relay     one person is the heart at a time. After each turn the next one must take over
//             without stopping, and we measure the gap.
//   together  everyone presses. The more of the class lands on the same beat, the more blood moves.

import { Heart, type HeartState } from './heart.ts';
import { newKey, pickName, type Lang, type Random } from './names.ts';
import {
  DEFAULTS, MAX_PLAYERS, type Handover, type Now, type Phase, type Results, type Seat, type ServerMessage, type Settings,
} from './protocol.ts';
import { median, rateOf, usualGap } from './rhythm.ts';

const COUNT = 3;                // seconds of countdown
const STEP = 1 / 60;            // the model moves in steps of this many seconds
const EARLY = 0.5;              // the next person may take over this many seconds before the turn ends
const SAME_PRESS = 120;         // ms: two presses of one person closer than this are one press
const MOST_LATE = 400;          // ms: never trust a phone's clock further back than this
const SAME_BEAT = 0.2;          // together: seconds in which presses count as the same beat
const NEXT_BEAT = 0.33;         // together: a new beat cannot start sooner than this
const ACTIVE = 3;               // together: someone who pressed in the last 3 seconds is taking part
const START_BRAIN = 45;
const MOST_POINTS = 480;        // points in the results chart

interface Player {
  id: number;
  key: string;                  // proves that a phone owns this seat, only ever sent to that phone
  name: string;
  on: boolean;                  // connected
  left: number;                 // when it lost its connection, ms
  presses: number;
  times: number[];              // its last presses, in seconds of the round
  gaps: number[];               // time between its presses, pauses left out
  last: number;                 // its last press, ms
  offset: number | null;        // our clock minus the phone's clock, ms
}

export class Room {
  phase: Phase = 'lobby';
  settings: Settings = { ...DEFAULTS };
  players: Player[] = [];
  order: number[] = [];         // relay: who is the heart when
  heart = new Heart(START_BRAIN);
  results: Results | null = null;

  private lastId = 0;
  private count = 0;            // seconds left in the countdown
  private clock = 0;            // when tick() last ran, ms
  private left = 0;             // time not yet used by a model step, seconds
  private start: HeartState = this.heart.state();
  private who = 0;              // relay: the heart right now
  private turnEnd = 0;
  private done: number[] = [];  // relay: who had a turn
  private waiting: { from: number; since: number } | null = null;     // a handover that is not finished
  private lastPress = 0;        // the last press that moved blood, ms
  private moved: number[] = [];                                      // when blood was moved, seconds into the round
  private handovers: Handover[] = [];
  private beat = { from: -1, open: false, who: [] as number[], strength: 0, of: 1 };
  private agree = 0;
  private agreeSum = [0, 0];
  private taps = new Set<number>();
  private beats: number[] = [];
  private out: ServerMessage[] = [];                                  // news for everyone

  readonly code: string;
  private random?: Random;

  constructor(code: string, random?: Random) {
    this.code = code;
    this.random = random;
  }

  // --- people ------------------------------------------------------------------------------------

  // A new seat. null when the room is full.
  join(name: string, lang: Lang, now: number, key = newKey()): Player | null {
    if (this.players.length >= MAX_PLAYERS) {
      const gone = this.players.filter((p) => !p.on).sort((a, b) => a.left - b.left)[0];
      if (!gone) return null;
      this.remove(gone.id, now);
    }
    const player: Player = {
      id: ++this.lastId, key, on: true, left: 0, presses: 0, times: [], gaps: [], last: -Infinity, offset: null,
      name: pickName(name, this.players.map((p) => p.name), lang, this.random),
    };
    this.players.push(player);
    if (this.phase !== 'lobby' && this.phase !== 'end') this.order.push(player.id);     // late: goes last
    this.tell();
    return player;
  }

  // The same phone again: same seat, same turn. null when the seat is gone.
  rejoin(key: string): Player | null {
    const player = this.players.find((p) => p.key === key);
    if (!player) return null;
    player.on = true;
    player.offset = null;
    this.tell();
    return player;
  }

  // The connection broke. The seat is kept.
  drop(id: number, now: number) {
    const player = this.find(id);
    if (!player?.on) return;
    player.on = false;
    player.left = now;
    if (this.phase === 'play' && this.who === id) this.pass(now);      // do not leave the class without a heart
    this.tell();
  }

  remove(id: number, now: number) {
    if (!this.find(id)) return;
    this.drop(id, now);
    this.players = this.players.filter((p) => p.id !== id);
    this.order = this.order.filter((other) => other !== id);
    this.tell();
  }

  find(id: number) {
    return this.players.find((p) => p.id === id);
  }

  private online() {
    return this.players.filter((p) => p.on);
  }

  // --- the teacher -------------------------------------------------------------------------------

  configure(settings: Settings) {
    if (this.phase !== 'lobby' && this.phase !== 'end') return;
    this.settings = { ...settings };
    this.tell();
  }

  begin(now: number) {
    if ((this.phase !== 'lobby' && this.phase !== 'end') || !this.online().length) return;
    this.heart.reset(START_BRAIN);
    this.start = this.heart.state();
    this.results = null;
    this.handovers = [];
    this.moved = [];
    this.waiting = null;
    this.done = [];
    this.lastPress = 0;
    this.agree = 0;
    this.agreeSum = [0, 0];
    this.beat = { from: -1, open: false, who: [], strength: 0, of: 1 };
    for (const p of this.players) Object.assign(p, { presses: 0, times: [], gaps: [], last: -Infinity });
    this.order = this.settings.mode === 'relay' ? this.players.map((p) => p.id) : [];
    this.who = this.settings.mode === 'relay' ? this.following(0) : 0;
    this.turnEnd = this.settings.turn;
    this.countDown(now);
  }

  pause() {
    if (this.phase !== 'play' && this.phase !== 'count') return;
    this.phase = 'paused';
    this.waiting = null;                                     // a gap that includes a pause means nothing
    this.tell();
  }

  resume(now: number) {
    if (this.phase === 'paused') this.countDown(now);
  }

  // Ends the round now. Too short to say anything about: back to the lobby.
  finish() {
    if (this.phase === 'lobby' || this.phase === 'end') return;
    if (this.heart.t < 3) return this.again();
    this.results = this.sumUp();
    this.phase = 'end';
    this.tell();
    this.out.push({ t: 'results', results: this.results });
  }

  again() {
    this.phase = 'lobby';
    this.results = null;
    this.order = [];
    this.who = 0;
    this.tell();
  }

  private countDown(now: number) {
    this.phase = 'count';
    this.count = COUNT;
    this.clock = now;
    this.left = 0;
    this.tell();
  }

  // --- presses -----------------------------------------------------------------------------------

  // at: the phone's own clock. The quickest message we ever got from a phone tells us how the two
  // clocks compare, so a slow network does not turn a steady rhythm into a shaky one.
  press(id: number, at: number, now: number) {
    this.tick(now);                                          // first bring the model up to this moment
    const player = this.find(id);
    if (!player || this.phase !== 'play') return;
    const offset = now - at;
    player.offset = player.offset === null ? offset : Math.min(player.offset + 0.5, offset);
    const time = Math.max(now - MOST_LATE, Math.min(now, at + player.offset));
    if (time - player.last < SAME_PRESS) return;

    if (this.settings.mode === 'relay') {
      const next = this.next();
      if (id === next && id !== this.who && this.turnEnd - this.heart.t <= EARLY) this.pass(now);
      if (id !== this.who) return;
    }
    this.remember(player, time);
    const before = this.heart.presses.length;
    if (this.settings.mode === 'relay') this.pressAlone(player, time);
    else this.pressTogether(player);
    if (this.heart.presses.length > before) this.moved.push(round(this.playTime(time), 3));
    this.lastPress = time;
  }

  private remember(player: Player, time: number) {
    const gap = (time - player.last) / 1000;
    if (gap < 1.6) player.gaps.push(gap);
    player.last = time;
    player.presses++;
    player.times = [...player.times.slice(-7), this.playTime(time)];
    this.taps.add(player.id);
  }

  // A moment on the clock, ms, as seconds into the round.
  private playTime(time: number) {
    return this.heart.t + this.left - (this.clock - time) / 1000;
  }

  private pressAlone(player: Player, time: number) {
    if (this.waiting) {
      const gap = Math.max(0, (time - this.waiting.since) / 1000);
      const handover = { from: this.waiting.from, to: player.id, gap: round(gap, 2), at: round(this.heart.t, 2) };
      this.waiting = null;
      this.handovers.push(handover);
      this.out.push({ t: 'handover', handover });
    }
    const strength = this.heart.press();
    if (strength) this.beats.push(round(strength, 2));
  }

  // The first press opens a beat. Everyone who presses within a fifth of a second joins it.
  private pressTogether(player: Player) {
    const now = this.heart.t;
    const since = this.beat.from < 0 ? Infinity : now - this.beat.from;
    if (this.beat.open) {
      if (this.beat.who.includes(player.id)) return;
      this.beat.who.push(player.id);
      this.heart.join(this.beat.strength);
    } else if (since >= NEXT_BEAT) {
      const active = this.online().filter((p) => now - (p.times.at(-1) ?? -Infinity) < ACTIVE).length;
      const of = Math.max(active, Math.ceil(this.online().length / 2), 1);
      const strength = this.heart.press(1 / of);
      this.beat = { from: now, open: true, who: [player.id], strength, of };
      this.beats.push(round(Math.min(1, strength * of * Math.max(this.agree, 1 / of)), 2));
    }                                                        // in between: too late for this beat, it moves nothing
  }

  private closeBeat() {
    const part = Math.min(1, this.beat.who.length / this.beat.of);
    this.agree += (part - this.agree) * (this.agreeSum[1] ? 0.35 : 1);
    this.agreeSum = [this.agreeSum[0] + part, this.agreeSum[1] + 1];
    this.beat.open = false;
  }

  // --- time --------------------------------------------------------------------------------------

  // Moves everything on to `now`. Call it often.
  tick(now: number) {
    let dt = Math.max(0, Math.min(1, (now - this.clock) / 1000));     // never jump more than a second
    this.clock = now;
    if (this.phase === 'count') {
      this.count -= dt;
      if (this.count > 0) return;
      dt = -this.count;
      this.count = 0;
      this.phase = 'play';
      if (this.settings.mode === 'relay' && !this.find(this.who)?.on) this.who = this.following(this.who);
      this.tell();
    }
    if (this.phase !== 'play') return;
    this.left += dt;
    while (this.left >= STEP - 1e-9 && this.phase === 'play') {
      this.left -= STEP;
      this.heart.step(STEP);
      if (this.beat.open && this.heart.t - this.beat.from > SAME_BEAT) this.closeBeat();
      if (this.remaining() <= STEP / 2) this.finish();
      else if (this.settings.mode === 'relay' && this.heart.t >= this.turnEnd - STEP / 2) this.pass(now);
    }
    if (this.settings.mode === 'together' && this.heart.since() > ACTIVE) this.agree = 0;
  }

  // The turn is over: the next person is the heart now.
  pass(now: number) {
    if (this.phase !== 'play' || this.settings.mode !== 'relay') return;
    const from = this.who;
    if (!this.done.includes(from)) this.done.push(from);
    const next = this.next();
    if (this.settings.length === 0 && !next) return this.finish();
    this.turnEnd = this.heart.t + this.settings.turn;
    if (!next || next === from) return;                      // nobody to pass it to
    this.waiting ??= { from, since: this.lastPress || now };
    this.who = next;
    this.tell();
  }

  // Who takes over next. 0 when nobody can, or when everyone has had their turn.
  next() {
    const next = this.following(this.who);
    if (this.settings.length > 0) return next;
    if (!this.done.includes(next) && next !== this.who) return next;
    return this.order.find((id) => id !== this.who && !this.done.includes(id) && this.find(id)?.on) ?? 0;
  }

  private following(id: number) {
    const at = this.order.indexOf(id);
    for (let i = 1; i <= this.order.length; i++) {
      const next = this.order[(at + i + this.order.length) % this.order.length];
      if (this.find(next)?.on) return next;
    }
    return 0;
  }

  // Seconds left in the round.
  remaining() {
    const { mode, length, turn } = this.settings;
    if (length > 0) return length - this.heart.t;
    if (mode === 'together') return 60 - this.heart.t;
    const toCome = this.order.filter((id) => id !== this.who && !this.done.includes(id) && this.find(id)?.on).length;
    return Math.max(this.turnEnd - this.heart.t, STEP) + toCome * turn;
  }

  // --- what everyone sees ------------------------------------------------------------------------

  private tell() {
    this.out = this.out.filter((m) => m.t !== 'room');
    this.out.push(this.view());
  }

  view(): ServerMessage {
    const seats: Seat[] = this.players.map(({ id, name, on }) => ({ id, name, on }));
    return { t: 'room', code: this.code, phase: this.phase, settings: this.settings, seats, order: this.order };
  }

  // News since the last call.
  news(): ServerMessage[] {
    const news = this.out;
    this.out = [];
    return news;
  }

  now(): Now {
    const relay = this.settings.mode === 'relay';
    const { length } = this.settings;
    const over = length > 0 && this.turnEnd >= length;       // the round ends before the next turn
    const next = relay && !over ? this.next() : 0;
    const moving = this.phase === 'play';
    const message: Now = {
      t: 'now',
      s: round(this.heart.t, 2),
      b: round(this.heart.brain, 1),
      f: round(this.heart.flow, 3),
      r: moving ? Math.round(this.rate()) : 0,
      g: round(Math.min(99, moving ? this.silence() : 0), 1),
      a: round(this.agree, 2),
      c: this.phase === 'count' ? round(this.count, 2) : 0,
      h: relay ? this.who : 0,
      n: next === this.who ? 0 : next,
      u: relay ? round(Math.max(0, this.turnEnd - this.heart.t), 2) : 0,
      l: round(Math.max(0, this.remaining()), 2),
      w: this.waiting ? 1 : 0,
      k: this.beats,
      p: [...this.taps],
    };
    this.beats = [];
    this.taps.clear();
    return message;
  }

  private silence() {
    return this.lastPress ? (this.clock - this.lastPress) / 1000 : this.heart.t;
  }

  private rate() {
    if (this.settings.mode === 'relay') return rateOf(this.find(this.who)?.times ?? [], this.heart.t);
    const rates = this.online().map((p) => rateOf(p.times, this.heart.t)).filter(Boolean);
    return rates.length ? median(rates) : 0;
  }

  private sumUp(): Results {
    const whole = this.heart.summary(0);
    const every = Math.ceil(whole.trace.length / MOST_POINTS);
    const marks = [0, ...this.moved, this.heart.t];           // the same clock as the handovers
    let longest = { gap: 0, at: 0 };
    marks.slice(1).forEach((t, i) => {
      if (t - marks[i] > longest.gap) longest = { gap: round(t - marks[i], 2), at: round(marks[i], 2) };
    });
    const gaps = this.players.flatMap((p) => p.gaps);
    return {
      mode: this.settings.mode,
      seconds: round(this.heart.t, 1),
      start: this.start,
      trace: whole.trace.filter((_, i) => i % every === 0).map(([t, b, f]) => [round(t, 2), round(b, 1), round(f, 3)]),
      presses: this.players.reduce((sum, p) => sum + p.presses, 0),
      rate: gaps.length ? Math.round(60 / usualGap(gaps)) : 0,
      good: round(whole.good, 3),
      longest,
      handovers: this.handovers,
      agree: this.agreeSum[1] ? round(this.agreeSum[0] / this.agreeSum[1], 2) : 0,
      people: Object.fromEntries(this.players.map((p) => [p.id, { presses: p.presses, rate: p.gaps.length > 1 ? Math.round(60 / usualGap(p.gaps)) : 0 }])),
    };
  }

  // --- saving ------------------------------------------------------------------------------------

  // Everything needed to carry on after the server restarts. A round that was running comes back paused.
  save() {
    return JSON.stringify({
      code: this.code, settings: this.settings, order: this.order, results: this.results, lastId: this.lastId,
      phase: this.phase === 'play' || this.phase === 'count' ? 'paused' : this.phase,
      players: this.players.map(({ id, key, name, presses }) => ({ id, key, name, presses })),
      round: { heart: { ...this.heart }, start: this.start, who: this.who, turnEnd: this.turnEnd, done: this.done, handovers: this.handovers, moved: this.moved },
    });
  }

  static load(text: string): Room {
    const saved = JSON.parse(text);
    const room = new Room(saved.code);
    Object.assign(room, {
      settings: saved.settings, order: saved.order, results: saved.results, lastId: saved.lastId, phase: saved.phase,
      start: saved.round.start, who: saved.round.who, turnEnd: saved.round.turnEnd, done: saved.round.done, handovers: saved.round.handovers,
      moved: saved.round.moved ?? [],
    });
    Object.assign(room.heart, saved.round.heart);
    room.players = saved.players.map((p: Player) => ({ ...p, on: false, left: 0, times: [], gaps: [], last: -Infinity, offset: null }));
    return room;
  }
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));
