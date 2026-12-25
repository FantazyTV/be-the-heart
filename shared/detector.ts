// Pillow mode: finds chest presses in a phone's motion sensor.
//
// The phone lies on a pillow and moves with it. We do not know how the phone is turned, so we first
// find which way is down (the slow part of the signal is gravity), then look only at movement along
// that line. Each press is one strong peak.
//
// It finds WHEN each press happens, so it gives a rate and pauses. It cannot give depth: a soft
// pillow and a hard one move very differently for the same push.

const GRAVITY_TIME = 0.8;       // seconds: how slowly "down" is allowed to change
const SMOOTH_TIME = 0.03;       // seconds: removes sensor noise
const QUIET = 0.9;              // m/s²: movements smaller than this are never a press
const PART_OF_USUAL = 0.45;     // a press is at least this much of the usual peak
const FORGET = 2.5;             // seconds: how fast the usual peak is forgotten
const SHORTEST = 0.28;          // seconds between two presses (214 a minute)
const PART_OF_GAP = 0.6;        // a second bump sooner than this part of the usual gap is a bounce
const LONGEST_WAIT = 0.4;       // ...but never ignore more than this
const SETTLE = 0.6;             // seconds at the start, while we find out which way is down

export class PressDetector {
  private last = 0;
  private started = -1;
  private gravity: [number, number, number] | null = null;
  private smooth = 0;
  private usual = 0;            // height of recent peaks
  private peak = { height: 0, t: 0 };
  private rising = false;       // inside a bump that is high enough
  private lastPress = -Infinity;
  private gaps: number[] = [];

  // One sensor reading, gravity included. t in seconds. Returns the time of a press, or null.
  add(t: number, x: number, y: number, z: number): number | null {
    if (![t, x, y, z].every(Number.isFinite)) return null;
    if (!this.gravity || t - this.last > 1 || t < this.last) {        // first reading, or the sensor was away
      this.gravity = [x, y, z];
      this.started = this.last = t;
      this.smooth = 0;
      this.rising = false;
      return null;
    }
    const dt = t - this.last;
    if (dt === 0) return null;
    this.last = t;

    const g = this.gravity;
    const follow = 1 - Math.exp(-dt / GRAVITY_TIME);
    g[0] += (x - g[0]) * follow;
    g[1] += (y - g[1]) * follow;
    g[2] += (z - g[2]) * follow;
    const size = Math.hypot(...g) || 1;
    // iPhones report the opposite sign to Android phones, but for gravity too, so this comes out the same.
    const along = ((x - g[0]) * g[0] + (y - g[1]) * g[1] + (z - g[2]) * g[2]) / size;
    this.smooth += (along - this.smooth) * (1 - Math.exp(-dt / SMOOTH_TIME));
    this.usual *= Math.exp(-dt / FORGET);
    if (t - this.started < SETTLE) return null;

    const needed = Math.max(QUIET, this.usual * PART_OF_USUAL);
    if (this.smooth > needed) {
      if (!this.rising) {
        this.rising = true;
        this.peak = { height: 0, t };
      }
      if (this.smooth > this.peak.height) this.peak = { height: this.smooth, t };
    }
    // The peak is over once the signal has clearly come down from it.
    if (!this.rising || this.smooth > this.peak.height * 0.6) return null;
    this.rising = false;
    const gap = this.peak.t - this.lastPress;
    if (gap < this.wait()) return null;
    this.usual = Math.max(this.usual, this.peak.height * (this.usual ? 0.8 : 1));
    this.lastPress = this.peak.t;
    if (gap < 1.6) this.gaps = [...this.gaps.slice(-4), gap];
    else this.gaps = [];
    return this.peak.t;
  }

  // How long after a press another peak still counts as the same press bouncing back.
  private wait() {
    if (this.gaps.length < 2) return SHORTEST;
    const usual = [...this.gaps].sort((a, b) => a - b)[this.gaps.length >> 1];
    return Math.min(LONGEST_WAIT, Math.max(SHORTEST, usual * PART_OF_GAP));
  }
}
