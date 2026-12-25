// The pillow detector, on made-up signals where we know when every press happened.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PressDetector } from '../shared/detector.ts';

// Builds what a phone would report. presses: seconds. Each press is a quick push down and a slower push back.
function signal(presses, { hz = 60, noise = 0.15, size = 6, tilt = [0, 0, 1], drift = 0, bump = 0, sign = 1, jitter = 0, end } = {}) {
  let seed = 42;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const length = Math.hypot(...tilt);
  const down = tilt.map((v) => v / length);
  const samples = [];
  const last = end ?? presses.at(-1) + 1;
  for (let i = 0; i / hz < last; i++) {
    const t = i / hz + random() * jitter;
    let move = 0;
    for (const p of presses) {
      const d = t - p;
      if (d < -0.2 || d > 0.6) continue;
      move += size * Math.exp(-((d / 0.045) ** 2)) - size * 0.55 * Math.exp(-(((d - 0.13) / 0.07) ** 2));
      if (bump) move += size * bump * Math.exp(-(((d - 0.25) / 0.04) ** 2));
    }
    const lean = drift * Math.sin(t * 0.35);
    samples.push([t, ...down.map((v, axis) => sign * (v * (9.81 + move) + (axis === 0 ? lean : 0) + random() * noise))]);
  }
  return samples;
}

const steady = (rate, seconds, from = 1.2) => {
  const list = [];
  for (let t = from; t < from + seconds; t += 60 / rate) list.push(t);
  return list;
};

function check(presses, options, { missed = 0, extra = 0 } = {}) {
  const detector = new PressDetector();
  const found = signal(presses, options).map((s) => detector.add(...s)).filter((t) => t !== null);
  const matched = presses.filter((p) => found.some((f) => Math.abs(f - p) < 0.09));
  const wrong = found.filter((f) => !presses.some((p) => Math.abs(f - p) < 0.09));
  assert.ok(presses.length - matched.length <= missed, `missed ${presses.length - matched.length} of ${presses.length}`);
  assert.ok(wrong.length <= extra, `${wrong.length} false presses at ${wrong.slice(0, 5).map((t) => t.toFixed(2))}`);
  return found;
}
const rate = (found) => (60 * (found.length - 1)) / (found.at(-1) - found[0]);

for (const bpm of [80, 100, 110, 120, 140]) {
  test(`finds every press at ${bpm} a minute`, () => {
    const found = check(steady(bpm, 20), {});
    assert.ok(Math.abs(rate(found) - bpm) < 1, `${rate(found)}`);
  });
}

for (const hz of [30, 50, 60, 100, 200]) {
  test(`works on a phone that reads its sensor ${hz} times a second`, () => {
    check(steady(110, 20), { hz, jitter: 0.1 / hz });
  });
}

test('works however the phone is turned, and with the opposite sign of an iPhone', () => {
  for (const tilt of [[1, 0, 0], [0.4, -0.8, 0.3], [0, 0, -1], [0.7, 0.7, 0.1]]) check(steady(110, 15), { tilt });
  check(steady(110, 15), { sign: -1 });
});

test('soft and strong presses, a noisy sensor', () => {
  check(steady(105, 20), { size: 2.5, noise: 0.25 });
  check(steady(115, 20), { size: 18, noise: 1.2 });
});

test('the phone slides and tilts slowly', () => check(steady(110, 30), { drift: 2.5 }));

test('a pillow that bounces back gives two bumps, but it is one press', () => {
  for (const bpm of [100, 110, 120]) check(steady(bpm, 20), { bump: 0.7 });
});

test('a stop is a stop: nothing is found while the hands rest, and it starts again', () => {
  const presses = [...steady(110, 10), ...steady(110, 10, 17)];
  const found = check(presses, {});
  const longest = Math.max(...found.slice(1).map((t, i) => t - found[i]));
  assert.ok(longest > 5 && longest < 6.5, `longest gap ${longest}`);
});

test('a phone lying still, or a noisy room, is not a press', () => {
  assert.deepEqual(check([1000], { end: 30, noise: 0.35 }, { missed: 1 }), []);
});

test('lifting the phone at the start does not count as a rhythm', () => {
  const detector = new PressDetector();
  const found = [];
  for (let i = 0; i < 120; i++) {
    const turn = Math.min(1, i / 60) * 1.4;                  // turned over slowly, one second
    const t = detector.add(i / 60, 9.81 * Math.sin(turn), 0, 9.81 * Math.cos(turn));
    if (t !== null) found.push(t);
  }
  assert.ok(found.length <= 1, `${found.length}`);
});

test('broken readings are ignored', () => {
  const detector = new PressDetector();
  assert.equal(detector.add(0, NaN, 0, 0), null);
  assert.equal(detector.add(0, null, null, null), null);
  assert.equal(detector.add(1, 0, 0, 9.8), null);
});
