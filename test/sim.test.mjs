import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Heart, withoutHelp } from '../src/sim.js';

const DT = 1 / 60;

// Presses at a steady rate (0 = nobody presses) for some seconds.
function run(heart, seconds, rate, until) {
  const end = heart.t + seconds;
  let next = heart.t;
  let presses = 0;
  while (heart.t < end) {
    if (rate && heart.t >= next) {
      heart.press();
      presses++;
      next += 60 / rate;
    }
    heart.step(DT);
    if (until?.(heart)) break;
  }
  return presses;
}
const steady = (rate) => {
  const heart = new Heart();
  run(heart, 40, rate);
  return heart;
};

test('100 to 120 presses a minute keep the blood flowing', () => {
  for (const rate of [100, 110, 120]) assert.ok(steady(rate).flow > 0.88, `${rate}: ${steady(rate).flow}`);
});

test('too slow and too fast are both worse', () => {
  const best = steady(110).flow;
  assert.ok(steady(60).flow < 0.65);
  assert.ok(steady(140).flow < best);
  assert.ok(steady(160).flow < steady(140).flow);
  assert.ok(steady(200).flow < 0.5);
});

test('a five-second stop takes nearly all the flow away', () => {
  const heart = steady(110);
  const before = heart.flow;
  run(heart, 5, 0);
  assert.ok(before > 0.9, `before ${before}`);
  assert.ok(heart.flow < 0.08, `after ${heart.flow}`);
});

test('it takes about ten presses to rebuild the flow', () => {
  const heart = steady(110);
  run(heart, 5, 0);
  const presses = run(heart, 30, 110, (h) => h.flow >= 0.8);
  assert.ok(presses >= 8 && presses <= 13, `${presses} presses`);
});

test('the brain fills with good CPR and empties without it', () => {
  assert.equal(Math.round(steady(110).brain), 100);
  const alone = new Heart(62);
  run(alone, 20, 0);
  assert.equal(alone.brain, 4);
});

test('one key bounce is one press, and one press is not a rate', () => {
  const heart = new Heart();
  assert.equal(heart.press(), 1);
  heart.step(0.05);
  assert.equal(heart.press(), 0);
  assert.equal(heart.presses.length, 1);
  assert.equal(heart.rate(), 0);
});

test('the rate is measured correctly and forgotten after a pause', () => {
  const heart = new Heart();
  run(heart, 10, 110);
  assert.ok(Math.abs(heart.rate() - 110) < 3, `${heart.rate()}`);
  run(heart, 2, 0);
  assert.equal(heart.rate(), 0);
});

test('the summary counts pauses and rhythm', () => {
  const heart = new Heart();
  run(heart, 20, 110);
  run(heart, 4, 0);
  run(heart, 20, 110);
  const result = heart.summary(0);
  assert.ok(Math.abs(result.rate - 110) < 3, `rate ${result.rate}`);
  assert.ok(Math.abs(result.perMinute - 100) < 3, `with the pause ${result.perMinute}`);     // 73 presses in 44 seconds
  assert.ok(result.longest > 3.9 && result.longest < 4.7, `longest ${result.longest}`);
  assert.ok(result.inRhythm > 0.95);
  assert.ok(result.good > 0.4 && result.good < 0.95, `good ${result.good}`);
});

test('a minute with no presses gives an empty result, not an error', () => {
  const heart = new Heart();
  run(heart, 60, 0);
  const result = heart.summary(0);
  assert.equal(result.presses, 0);
  assert.equal(result.rate, 0);
  assert.equal(result.perMinute, 0);
  assert.equal(result.good, 0);
  assert.ok(Math.abs(result.longest - 60) < 0.1);
});

test('"if nobody had pressed" starts from the same state and drains away', () => {
  const heart = steady(110);
  const start = heart.state();
  const trace = withoutHelp(start, 60);
  assert.deepEqual(trace[0], [start.t, start.brain, start.flow]);
  assert.ok(Math.abs(trace.at(-1)[0] - (start.t + 60)) < 0.5);
  // pressure left over from the last press can hold the flow up for a moment, then it only falls
  const falling = trace.filter(([t]) => t > start.t + 1.5);
  for (let i = 1; i < falling.length; i++) assert.ok(falling[i][2] <= falling[i - 1][2]);
  assert.ok(trace.at(-1)[2] < 0.001);
  assert.equal(heart.t, start.t, 'the player\u2019s own heart is untouched');
});
