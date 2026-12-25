// Pillow mode: one minute of real pushes on a pillow, felt by the phone's motion sensor. On a device
// without a sensor it falls back to tapping. It measures speed and pauses, never depth.
//
//   ?seconds=N   length      ?manual   bth.push(), bth.frame(dt), bth.render()

import { createStyleClock } from '../src/capture.js';
import { drawChart } from '../src/chart.js';
import { Sound } from '../src/sound.js';
import { BEAT, glow, GOOD_RATE, Heart, withoutHelp, type HeartState } from '../shared/heart.ts';
import { onBeat, rateOf } from '../shared/rhythm.ts';
import { $, CALM, MANUAL, TOUCH, keepAwake, language, make, offlineReady, percent, qr, query, seconds, setText, t } from './lib.ts';
import { startMotion, type Motion } from './motion.ts';
import { Organs } from './organs.ts';

const LENGTH = Number(query.get('seconds')) || 60;
const FIRST = 3;                                             // pushes that show the sensor works, before the minute starts

const organs = new Organs($<HTMLCanvasElement>('organs'));
const sound = new Sound();
let heart = new Heart(30);
let begin: HeartState = heart.state();
let state: 'intro' | 'wait' | 'play' | 'end' = 'intro';
let sensor: (() => void) | null = null;
let why: Exclude<Motion, 'ok'> | null = null;
let felt = 0;
let time = 0;
let beat = 0;
let times: number[] = [];
let restBeat = 0.5;
let last = 0;                                                // the moment the model has reached, ms

function go(next: typeof state) {
  state = next;
  document.body.dataset.state = next;
  show();
}

// late: how long ago the push happened, in seconds. The sensor needs a moment to be sure.
function push(late = 0) {
  if (state === 'wait') {
    organs.beat(0.7);
    if (++felt < FIRST) return;
    heart = new Heart(30);
    begin = heart.state();
    times = [];
    return go('play');
  }
  if (state !== 'play') return;
  catchUp(performance.now());                                // first bring the model up to this moment
  const strength = state === 'play' ? heart.press() : 0;
  if (!strength) return;
  times.push(heart.t - Math.min(0.3, late));
  organs.beat(strength);
  sound.thump(strength * 0.6);
  show();
}

async function withPillow() {
  sound.start();
  const { motion, stop } = await startMotion((at) => push((performance.now() - at) / 1000));
  if (motion !== 'ok') {
    why = motion;
    return showWhy();
  }
  sensor = stop;
  begins();
}

function begins() {
  sound.start();
  keepAwake();
  felt = 0;
  go('wait');
}

function finish() {
  sensor?.();
  sensor = null;
  go('end');
  showResults();
}

function showWhy() {
  $('why').hidden = !why;
  $('go').hidden = Boolean(why);                             // no sensor: tapping is the way now
  $('tap').className = why ? 'key amber' : 'key quiet';
  if (!why) return;
  setText($('why'), { none: t.pillowNoSensor, https: t.pillowNoHttps, denied: t.pillowDenied }[why]);
  if (why === 'none' && !TOUCH && location.hostname !== 'localhost') {
    $('toPhone').hidden = false;
    qr(`${location.origin}${BASE}/pillow`, $('qr'));
  }
}

const howTo = () => (sensor ? t.phonePush : TOUCH || MANUAL ? t.phonePress : t.phonePressKey);

function show() {
  const quiet = heart.since() > 1.3 && heart.t > 1.3;
  const rate = Math.round(rateOf(times, heart.t));
  let [main, sub] = ['', ''];
  if (state === 'wait') [main, sub] = [sensor ? t.pillowWait : howTo(), ''];
  if (state === 'play') {
    if (quiet) main = t.phoneStop;
    else if (!rate) main = howTo();
    else main = rate < GOOD_RATE.min ? t.phoneFaster : rate > GOOD_RATE.max ? t.phoneSlower : t.phoneGood;
  }
  setText($('main'), main);
  setText($('sub'), sub);
  setText($('rate'), rate ? String(rate) : '\u2013');
  setText($('flow'), percent(heart.flow));
  $('bottom').classList.toggle('good', onBeat(rate));
  document.body.classList.toggle('urgent', state === 'play' && quiet);
  $('turnBar').style.transform = `scaleX(${state === 'play' ? Math.max(0, 1 - heart.t / LENGTH).toFixed(3) : 1})`;
}

function showResults() {
  if (state !== 'end') return;
  const all = Object.assign(new Heart(), heart, { presses: times }).summary(0);         // with the exact times
  const stat = (value: string, label: string) => make('div', {}, make('b', { textContent: value }), make('span', { textContent: label }));
  $('stats').replaceChildren(
    stat(all.presses ? String(Math.round(all.perMinute)) : '\u2013', t.statRate), stat(percent(all.inRhythm), t.pillowInBeat),
    stat(seconds(all.longest), t.statLongest), stat(percent(all.good), t.statGood),
  );
  drawChart($('chart'), all.trace, withoutHelp(begin, heart.t), { you: t.you, nobody: t.nobody });
  $('chart').setAttribute('aria-label', `${t.chartOne} ${percent(all.good)} ${t.statGood}.`);
}

function frame(dt: number) {
  time += dt;
  if (state === 'play') {
    const before = beat;
    beat = (beat + dt / BEAT) % 1;
    if (beat < before) sound.tick();
    heart.step(dt);
    if (heart.t >= LENGTH) finish();
    else show();
  } else {
    restBeat -= dt;
    if (restBeat <= 0 && state === 'intro') {
      restBeat = 60 / 66;
      organs.beat(0.8);
    }
  }
  const light = state === 'intro' ? 0.84 : glow(heart.brain, heart.flow);
  organs.frame(CALM ? dt * 0.5 : dt, { glow: light, beat, guide: state === 'play' || state === 'wait' ? 1 : 0, good: onBeat(rateOf(times, heart.t)) });
}

// Moves everything on to a moment of the performance.now() clock, in small steps. A slow phone draws
// fewer pictures, but its time must not run slower, or every speed would look too high.
function catchUp(at: number) {
  if (MANUAL || at <= last) return;
  const passed = Math.min(1, (at - last) / 1000);
  last = at;
  for (let left = passed; left > 0; left -= 0.05) frame(Math.min(left, 0.05));
}

function listen() {
  $('go').onclick = withPillow;
  $('tap').onclick = () => begins();
  $('again').onclick = () => { why = null; go('intro'); showWhy(); };
  $('mute').onclick = () => { sound.toggle(); showSound(); };
  $('now').addEventListener('pointerdown', (event) => {
    if (sensor) return;                                      // a finger on the screen is not a push on the pillow
    event.preventDefault();
    push();
  });
  addEventListener('keydown', (event) => {
    if (event.code !== 'Space' || (state !== 'wait' && state !== 'play')) return;
    event.preventDefault();
    if (!event.repeat && !sensor) push();
  });
  new ResizeObserver(showResults).observe($('chart'));
}

const showSound = () => {
  setText($('mute'), sound.on ? t.soundOn : t.soundOff);
  $('mute').setAttribute('aria-pressed', String(!sound.on));
};

async function start() {
  listen();
  language(() => { show(); showSound(); showWhy(); showResults(); });
  await organs.load();
  if (MANUAL) {
    const styles = createStyleClock();
    Object.assign(window, {
      bth: {
        push, begin: begins,
        frame(dt: number) { styles.advance(dt); frame(dt); styles.hold(); },
        render: () => organs.render(),
        get phase() { return state; },
        get clock() { return time; },
      },
    });
    return;
  }
  last = performance.now();
  const tick = (at: number) => {
    if (document.hidden) last = at;
    else {
      catchUp(at);
      organs.render();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

start();
offlineReady();
