// The front page. The body in the hero runs the real model: it presses by itself for a while, stops
// for five seconds, and starts again. The first press of a visitor takes over.

import { BEAT, glow, Heart } from '../shared/heart.ts';
import { readCode } from '../shared/names.ts';
import { onBeat } from '../shared/rhythm.ts';
import classShot from './shots/class.webp';
import learnShot from './shots/learn.webp';
import phoneShot from './shots/phone.webp';
import darkFile from './stills/dark.webp';
import litFile from './stills/lit.webp';
import { $, CALM, TOUCH, lang, language, make, offlineReady, percent, query, roomPath, seconds, setText, t } from './lib.ts';
import type { Body } from './stage.ts';

// The questions for testing with people are asked in the lesson, so ?study on this page goes there.
if (query.has('study')) location.replace(`${BASE}/learn${location.search}`);

const PRESSING = 11;                                         // seconds the page presses by itself
const RESTING = 5;                                           // then the stop

const heart = new Heart(70);
heart.flow = 0.7;
heart.pulse = 1.1;
let yours = false;                                           // a visitor has pressed
let life = 1;
let auto = 0;                                                // time in the page's own cycle
let nextPress = 0.3;
let body: Body | null = null;
let ringTime = 0;

function press() {
  const strength = heart.press();
  if (!strength) return;
  ringTime = 0;
  body?.beat(strength, true);
}

function frame(dt: number) {
  if (!yours) {
    auto = (auto + dt) % (PRESSING + RESTING);
    nextPress -= dt;
    if (auto < PRESSING && nextPress <= 0) {
      press();
      nextPress = BEAT * (1 + Math.sin(heart.t * 12.9) * 0.03);
    }
  }
  heart.step(dt);
  if (heart.trace.length > 400) heart.trace.length = 0;      // this page can stay open all day
  if (heart.presses.length > 40) heart.presses = heart.presses.slice(-12);
  ringTime = (ringTime + dt) % BEAT;
  const alive = heart.flow > 0.25 ? 0.35 + 0.65 * heart.flow : 0.1;
  life += (alive - life) * Math.min(1, dt * 4);
  body?.update(CALM ? dt * 0.3 : dt, {
    brain: glow(heart.brain, heart.flow), flow: heart.flow, life, fade: 1,
    beat: ringTime / BEAT, ring: yours ? 1 : 0, good: onBeat(heart.rate()) ? 1 : 0,
  });
}

function say() {
  const flow = percent(heart.flow);
  const since = heart.since();
  const rate = Math.round(heart.rate());
  setText($('hint'), yours && since < 3 ? t.liveYou : TOUCH ? t.heroHintTouch : t.heroHintKey);
  setText($('live'), since > 1.2 && since < 60 ? t.liveStopped(seconds(since, 0), flow) : rate ? t.livePressing(rate, flow) : t.liveStart);
  $('liveBar').style.transform = `scaleX(${heart.flow.toFixed(3)})`;
}

async function showBody() {
  const { loadBody, animate } = await import('./stage.ts');
  body = await loadBody($<HTMLCanvasElement>('stage'));
  const canvas = $<HTMLCanvasElement>('stage');              // a new one when there is no WebGL
  body.cutTo('stand');
  let inView = true;
  const watch = new IntersectionObserver(([entry]) => (inView = entry.isIntersecting));
  watch.observe($('hero'));
  animate(body, (dt) => {
    // On a slow computer time must not slow down, or every rate would look too fast: take several steps.
    if (inView) for (let left = dt; left > 0; left -= 0.05) frame(Math.min(left, 0.05));
  }, () => inView);
  setInterval(() => { if (inView) say(); }, 200);
  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') return;               // a finger may be scrolling: wait for the click
    yours = true;
    press();
  });
  canvas.addEventListener('click', (event) => {
    if ((event as PointerEvent).pointerType !== 'touch') return;
    yours = true;
    press();
  });
  addEventListener('keydown', (event) => {
    if (event.code !== 'Space' || !inView || (event.target as Element).closest('a, button, input')) return;
    event.preventDefault();
    if (event.repeat) return;
    yours = true;
    press();
  });
}

// --- what does a short stop cost? -------------------------------------------------------------------

const NS = 'http://www.w3.org/2000/svg';
const shape = (tag: string, attributes: Record<string, string | number>, text = '') => {
  const node = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  node.textContent = text;
  return node;
};

function pauseModel(stop: number) {
  const h = new Heart(80);
  const run = (length: number, pressing: boolean) => {
    const end = h.t + length;
    let next = h.presses.length ? Math.max(h.t, h.presses.at(-1)! + BEAT) : h.t;
    while (h.t < end) {
      if (pressing && h.t >= next) {
        h.press();
        next += BEAT;
      }
      h.step(1 / 120);
    }
  };
  run(14, true);
  const from = h.flow;
  const t0 = h.t;
  h.trace = h.trace.filter(([time]) => time > t0 - 4);
  run(stop, false);
  const to = stop ? h.flow : from;
  const t1 = h.t;
  const before = h.presses.length;
  let back = 0;
  run(BEAT / 2, true);
  while (h.t < t0 + 20) {
    run(BEAT, true);
    if (!back && h.flow >= 0.8) back = h.presses.length - before;
  }
  return { from, to, back, t0, t1, trace: h.trace.filter(([time]) => time <= t0 + 20) };
}

function drawPause() {
  const stop = Number($<HTMLInputElement>('stop').value);
  const { from, to, back, t0, t1, trace } = pauseModel(stop);
  const svg = $('pauseChart');
  const w = svg.clientWidth;
  const h = svg.clientHeight;
  if (!w) return;
  const left = lang === 'fr' ? 58 : 50;
  const x = (time: number) => left + ((time - (t0 - 4)) / 24) * (w - left);
  const y = (flow: number) => h - 30 - flow * (h - 50);
  const line = trace.map(([time, , flow], i) => `${i ? 'L' : 'M'}${x(time).toFixed(1)} ${y(flow).toFixed(1)}`).join('');
  const nodes = [];
  for (const level of [0, 0.5, 1]) {
    nodes.push(shape('line', { x1: left, x2: w, y1: y(level), y2: y(level), stroke: '#14110c', 'stroke-opacity': level ? 0.16 : 0.9, 'stroke-width': level ? 1 : 1.5 }));
    nodes.push(shape('text', { x: 0, y: y(level) + 5, 'font-size': 15, fill: '#514b40' }, percent(level)));
  }
  if (stop) {
    nodes.push(shape('rect', { x: x(t0), y: y(1), width: Math.max(1, x(t1) - x(t0)), height: y(0) - y(1), fill: '#c2410c', 'fill-opacity': 0.13 }));
    nodes.push(shape('text', { x: (x(t0) + x(t1)) / 2, y: h - 8, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 600, fill: '#a5360a' }, t.pauseStop));
  }
  nodes.push(shape('path', { d: line, fill: 'none', stroke: '#14110c', 'stroke-width': 4, 'stroke-linejoin': 'round' }));
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.replaceChildren(...nodes);
  setText($('stopFor'), seconds(stop, stop % 1 ? 1 : 0));
  setText($('pauseSay'), stop ? `${t.pauseSay(seconds(stop, stop % 1 ? 1 : 0), percent(from), percent(to))} ${t.pauseBack(back)}` : '');
}

// --- a picture of what the phone feels on a pillow ----------------------------------------------------

function drawFeel() {
  const presses = [52, 116, 178, 243, 306, 368, 560, 622];   // a pause between the sixth and the seventh
  let line = '';
  for (let x = 0; x <= 640; x += 2) {
    let y = 236 + Math.sin(x * 1.7) * 1.5 + Math.sin(x * 0.6) * 1.2;
    for (const p of presses) y -= 128 * Math.exp(-(((x - p) / 7) ** 2)) - 62 * Math.exp(-(((x - p - 19) / 11) ** 2));
    line += `${x ? 'L' : 'M'}${x} ${y.toFixed(1)}`;
  }
  $('feel').replaceChildren(
    shape('rect', { x: 392, y: 0, width: 146, height: 360, fill: '#ff6a4d', 'fill-opacity': 0.13 }),
    shape('path', { d: line, fill: 'none', stroke: '#8d95a3', 'stroke-width': 3, 'stroke-linejoin': 'round' }),
    ...presses.map((p) => shape('circle', { cx: p, cy: 88, r: 8, fill: '#ffb052' })),
    shape('text', { x: 465, y: 94, 'text-anchor': 'middle', 'font-size': 24, 'font-weight': 600, fill: '#ff8a70' }, seconds(1.8)),
    shape('text', { x: 24, y: 326, 'font-size': 24, 'font-weight': 600, fill: '#ece5d8' }, `104 ${t.rateUnit}`),
  );
}

// --- start --------------------------------------------------------------------------------------------

$<HTMLImageElement>('shotClass').src = classShot;
$<HTMLImageElement>('shotLearn').src = learnShot;
$<HTMLImageElement>('shotPhone').src = phoneShot;
$('ten').replaceChildren(...Array.from({ length: 10 }, (_, i) => {
  const one = make('i', { className: i === 6 ? 'lit' : '' });
  one.style.backgroundImage = `url(${i === 6 ? litFile : darkFile})`;
  return one;
}));

$('stop').addEventListener('input', drawPause);
new ResizeObserver(drawPause).observe($('pauseChart'));
$('join').addEventListener('submit', (event) => {
  event.preventDefault();
  const code = readCode($<HTMLInputElement>('code').value);
  if (code) location.href = roomPath(code);
  else $('codeNote').textContent = t.codeBad;
});

language(() => {
  drawPause();
  drawFeel();
  say();
});
showBody();
offlineReady();
