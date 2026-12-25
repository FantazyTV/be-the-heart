// A small teaching model of blood flow during CPR. The browser, the server and the tests all run
// this one file.
//
// It is not a clinical simulator. It turns the rhythm of the presses into three numbers:
//   pulse  pressure stored in the arteries (each press adds some, it leaks away constantly)
//   flow   blood reaching the brain, 0 to 1
//   brain  how well supplied the brain is, 4 to 100 (drives how brightly it glows)
//
// What it reproduces, and what the tests check:
//   - 100 to 120 presses a minute gives the best flow
//   - pressing too fast is worse, because the heart has no time to refill
//   - a five-second stop takes nearly all the flow away, and it takes many presses to rebuild

const FULL_PULSE = 1.419;       // stored pressure that counts as full flow
const PULSE_LEAK = 0.9;         // seconds: how fast stored pressure leaks away
const FLOW_RISE = 2.6;          // seconds: flow builds slowly...
const FLOW_FALL = 1.1;          // ...and is lost quickly
const REFILL_TIME = 0.5;        // seconds the heart needs to refill completely
const BRAIN_NEEDS = 0.6;        // flow above this feeds the brain, below it starves
const BRAIN_SPEED = 22;         // how quickly the brain reacts, points a second
const MIN_GAP = 0.12;           // presses closer than this are one press (key bounce)
const TRACE_EVERY = 0.25;       // seconds between points saved for the chart

export const GOOD_RATE = { min: 96, max: 124 };   // 100 to 120, with a little tolerance
export const GOOD_FLOW = 0.7;
export const BEAT = 60 / 110;                     // seconds between beats of the guide

export type Point = [time: number, brain: number, flow: number];
export interface HeartState { t: number; pulse: number; flow: number; brain: number }

export class Heart {
  t = 0;
  pulse = 0;
  flow = 0;
  brain = 40;
  presses: number[] = [];       // times, in seconds
  trace: Point[] = [];
  nextTrace = 0;

  constructor(brain = 40) {
    this.reset(brain);
  }

  reset(brain = 40) {
    this.t = 0;
    this.pulse = 0;
    this.flow = 0;
    this.brain = brain;
    this.presses = [];
    this.trace = [];
    this.nextTrace = 0;
  }

  // How full the heart is after `gap` seconds of rest, 0 to 1.
  static refill(gap: number) {
    return Math.min(1, Math.pow(gap / REFILL_TIME, 3.2));
  }

  // One chest press. Returns how much blood it moved, 0 to 1 (0 means it was ignored).
  // share: part of a full press, when a whole class presses together.
  press(share = 1) {
    const last = this.presses.at(-1);
    const gap = last === undefined ? 1 : this.t - last;
    if (gap < MIN_GAP) return 0;
    const strength = Heart.refill(gap) * share;
    this.presses.push(this.t);
    this.pulse += strength;
    return strength;
  }

  // Someone else pressing on the same beat adds their part to it.
  join(strength: number) {
    this.pulse += strength;
  }

  step(dt: number) {
    this.t += dt;
    this.pulse *= Math.exp(-dt / PULSE_LEAK);
    const target = Math.min(1, this.pulse / FULL_PULSE);
    const lag = target > this.flow ? FLOW_RISE : FLOW_FALL;
    this.flow += (target - this.flow) * (1 - Math.exp(-dt / lag));
    this.brain = Math.max(4, Math.min(100, this.brain + (this.flow - BRAIN_NEEDS) * BRAIN_SPEED * dt));
    if (this.t >= this.nextTrace) {
      this.trace.push([this.t, this.brain, this.flow]);
      this.nextTrace = this.t + TRACE_EVERY;
    }
  }

  // Presses a minute over the last few presses. 0 while there is no steady rhythm.
  rate() {
    const n = this.presses.length;
    if (n < 3 || this.t - this.presses[n - 1] > 1.6) return 0;
    const gaps = Math.min(6, n - 1);
    return (60 * gaps) / (this.presses[n - 1] - this.presses[n - 1 - gaps]);
  }

  // Seconds since the last press.
  since() {
    return this.presses.length ? this.t - this.presses.at(-1)! : Infinity;
  }

  // The state needed to replay "what if" from this moment.
  state(): HeartState {
    return { t: this.t, pulse: this.pulse, flow: this.flow, brain: this.brain };
  }

  // Results for the time between `from` and `to`.
  summary(from: number, to = this.t) {
    const presses = this.presses.filter((t) => t >= from && t <= to);
    const gaps = presses.slice(1).map((t, i) => t - presses[i]);
    const marks = [from, ...presses, to];
    const longest = Math.max(...marks.slice(1).map((t, i) => t - marks[i]));
    const rhythm = gaps.filter((g) => g < 1.6);                    // pauses are counted separately
    const inTime = rhythm.filter((g) => 60 / g >= GOOD_RATE.min && 60 / g <= GOOD_RATE.max);
    const trace = this.trace.filter(([t]) => t >= from && t <= to);
    return {
      presses: presses.length,
      // rate: how fast they press while pressing. perMinute: presses given in a minute, pauses included.
      perMinute: to > from ? (60 * presses.length) / (to - from) : 0,
      rate: rhythm.length ? 60 / (rhythm.reduce((a, b) => a + b, 0) / rhythm.length) : 0,
      inRhythm: rhythm.length ? inTime.length / rhythm.length : 0,
      longest,
      good: trace.length ? trace.filter(([, , flow]) => flow >= GOOD_FLOW).length / trace.length : 0,
      trace,
    };
  }
}

// The same model, from the same starting state, with nobody pressing.
export function withoutHelp(start: HeartState, seconds: number, dt = 1 / 60): Point[] {
  const heart = new Heart();
  Object.assign(heart, { t: start.t, pulse: start.pulse, flow: start.flow, brain: start.brain, nextTrace: start.t });
  heart.trace = [[start.t, start.brain, start.flow]];
  while (heart.t < start.t + seconds) heart.step(dt);
  return heart.trace;
}

// How brightly the brain glows, 0 to 1.
export const glow = (brain: number, flow: number) => (brain / 100) * (0.42 + 0.58 * Math.pow(flow, 0.7));
