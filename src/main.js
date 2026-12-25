// The lesson: which phase we are in, what the player reads, and what the body shows.
//
//   load -> title -> stop -> call -> rhythm -> ask -> hold -> keep -> end
//
//   stop    the heart stops
//   call    call 911, then the first press
//   rhythm  find the beat
//   ask     guess what a five-second stop does
//   hold    stop for five seconds and see
//   keep    one minute, until help arrives
//
// Address options:
//   ?lang=fr   language          ?demo      plays itself
//   ?study     questions before and after, for testing with people
//   ?clean     only the body     ?seconds=N length of the last part
//   ?manual    frames are stepped by a script through window.bth (see README)

import bodyFile from '../assets/body.glb';
import { createBody } from './body.js';
import { createStyleClock } from './capture.js';
import { drawChart } from './chart.js';
import { GOOD_RATE, Heart, withoutHelp } from './sim.js';
import { Sound } from './sound.js';
import { askSurvey, showLine, studyLine } from './study.js';
import { TEXT, pickLanguage } from './text.js';

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const DEMO = query.has('demo');
const MANUAL = query.has('manual');
const STUDY = query.has('study');
const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches;
const KEEP_SECONDS = Number(query.get('seconds')) || 60;

const HOLD_SECONDS = 5;
const BEAT = 60 / 110;                                       // the ring on the chest: 110 a minute
const RESTING_BEAT = 60 / 66;                                // the healthy heart on the title screen
const PLAYING = ['rhythm', 'hold', 'keep'];                  // phases where a press moves blood

let lang = pickLanguage(query.get('lang'), navigator.languages ?? [navigator.language]);
let t = TEXT[lang];

const heart = new Heart();
const sound = new Sound();
const events = [];                                           // only filled in ?manual
let body;

let phase = 'load';
let clock = 0;                                               // seconds since the page was ready
let phaseStart = 0;
let paused = true;                                           // the blood-flow model stands still
let fade = 0;                                                // 0 black, 1 full picture
let fadeTo = 1;
let life = 1;                                                // colour of the heart
let restBeat = 0;                                            // time to the next resting beat
let ringTime = 0;                                            // time since the last press or ring beat
let onBeat = 0;                                              // 1 while the player is in rhythm
let keepStart = 0;
let keepState;
let guess = null;
let guessedAt = 0;
let hold;                                                    // the five-second stop: { from, to, slipped, shownAt }
let sirenOn = false;
let said = '';
let nextDemoPress = 0;
let results;                                                 // of the last minute
let survey = { stage: STUDY ? 'before' : null };

const log = (type, value) => { if (MANUAL) events.push({ t: clock, type, value }); };
const inPhase = () => clock - phaseStart;

function go(next) {
  phase = next;
  phaseStart = clock;
  document.body.dataset.phase = next;
  log('phase', next);
}

// Big line and small line at the top. `key` decides when it counts as a new message.
function say(main, small = '', key = main) {
  if (said === key) return;
  said = key;
  const box = $('say');
  box.classList.toggle('count', /^\d$/.test(small));         // a single digit is the countdown
  box.classList.remove('in');
  void box.offsetWidth;                                      // restart the CSS animation
  $('sayMain').textContent = main;
  $('saySmall').textContent = small;
  box.classList.add('in');
}

const percent = (x) => (lang === 'fr' ? `${Math.round(x * 100)}\u00a0%` : `${Math.round(x * 100)}%`);
const seconds = (x) => `${x.toFixed(1).replace('.', lang === 'fr' ? ',' : '.')}\u00a0s`;
const minutes = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;

// --- what the player does ----------------------------------------------------------------------

function push() {
  if (phase === 'title') return begin();
  if (phase === 'call' && inPhase() > 1.2) takeOver();
  if (!PLAYING.includes(phase)) return;
  const strength = heart.press();
  if (!strength) return;
  log('press', strength);
  body.beat(strength, true);
  sound.thump(strength);
  ringTime = 0;
  const rate = heart.rate();
  onBeat = rate >= GOOD_RATE.min && rate <= GOOD_RATE.max ? 1 : 0;
  if (phase === 'hold') hold.slipped = true;
}

function begin() {
  if (!MANUAL) sound.start();
  heart.reset(62);
  heart.flow = 0;
  paused = true;
  guess = null;
  hold = null;
  sirenOn = false;
  said = '';
  go('stop');
  sound.flatline();
  body.jolt(1);
  body.moveTo('close', 1.8);
  say(t.stopped);
}

function takeOver() {
  paused = false;
  said = '';
  ringTime = 0;
  go('rhythm');
  body.moveTo('over', 1.2);
}

function answer(i) {
  if (phase !== 'ask' || guess !== null) return;
  guess = i;
  guessedAt = clock;
  log('answer', i);
  showAnswer(i);
}

// The answer you picked stays lit for a moment, then the five seconds begin.
function showAnswer(picked) {
  document.querySelectorAll('#ask .opts button').forEach((button, i) => {
    button.setAttribute('aria-pressed', i === picked);
    button.classList.toggle('faded', picked !== null && i !== picked);
  });
}

function stopPressing() {
  paused = false;
  hold = { from: heart.flow, to: null, slipped: false };
  go('hold');
  body.moveTo('over', 0.8);
}

function restart() {
  if (phase === 'title' || phase === 'load' || phase === 'survey') return;
  heart.reset();
  paused = true;
  said = '';
  $('say').classList.remove('in');
  toTitle();
}

function toTitle() {
  fade = 0;
  fadeTo = 1;
  body.setLying(false);
  body.cutTo('stand');
  go('title');
}

// --- the lesson, moment by moment ----------------------------------------------------------------

function play(dt) {
  const time = inPhase();

  if (phase === 'title' || (phase === 'survey' && survey.stage === 'before')) {
    restBeat -= dt;
    if (restBeat <= 0) {
      restBeat = RESTING_BEAT;
      body.beat(0.95, false);
    }
    life = 1;

  } else if (phase === 'stop') {
    life = Math.max(0, 1 - time / 1.2);
    if (time > 2.6) fadeTo = 0;
    if (time > 3.3) {                                        // in the dark, lay the body down
      body.setLying(true);
      body.cutTo('over');
      fadeTo = 1;
      heart.brain = 40;
      go('call');
    }

  } else if (phase === 'call') {
    if (time < 3.6) say(t.callMain, t.callSmall);
    else say(TOUCH ? t.nowTap : t.nowPress, t.youAre);
    heart.brain = Math.max(14, heart.brain - dt * 3.4);

  } else if (phase === 'rhythm') {
    const rate = heart.rate();
    if (heart.since() > 1.6) say(TOUCH ? t.keepTapping : t.keepPressing, t.followRing);
    else if (heart.presses.length < 4) say(t.firstMain, t.firstSmall);
    else if (rate && rate < GOOD_RATE.min) say(t.faster, t.fasterSmall);
    else if (rate > 126) say(t.slower, t.slowerSmall);
    else say(t.rhythm, t.rhythmSmall);
    const steady = heart.flow > 0.8 && heart.brain > 72 && time > 9;
    if (steady || time > 34) {                               // nobody gets stuck here
      paused = true;
      said = '';
      showAnswer(null);
      go('ask');
      body.moveTo('close-lie', 1);
    }

  } else if (phase === 'ask') {
    if (guess !== null && clock - guessedAt > 0.6) stopPressing();

  } else if (phase === 'hold') {
    const left = HOLD_SECONDS - time;
    if (left > 0) {
      say(t.handsOff, String(Math.ceil(left)), `hold${Math.ceil(left)}`);
    } else if (hold.to === null) {
      hold.to = heart.flow;
      hold.shownAt = clock;
      sayHoldResult();
      heart.presses.length = 0;
    } else if (clock - hold.shownAt > 3.4) {
      keepStart = heart.t;
      keepState = heart.state();
      sirenOn = false;
      said = '';
      ringTime = 0;
      go('keep');
    }

  } else if (phase === 'keep') {
    const done = heart.t - keepStart;
    const left = KEEP_SECONDS - done;
    const rate = heart.rate();
    $('time').textContent = minutes(Math.max(0, Math.ceil(left)));
    if (left <= 0) return finish();
    const gasping = done > KEEP_SECONDS * 0.42 && done < KEEP_SECONDS * 0.42 + 5.5;
    if (heart.since() > 1.3) say(t.dontStop, t.dontStopSmall);
    else if (gasping) say(t.gasp, t.gaspSmall);
    else if (done < 7 && heart.flow < 0.7) say(t.bringBack, t.bringBackSmall);
    else if (rate && rate < GOOD_RATE.min) say(t.faster);
    else if (rate > 126) say(t.slowerKeep);
    else if (left < 11) {
      if (!sirenOn) {
        sirenOn = true;
        sound.siren();
      }
      say(t.almost, t.almostSmall);
    } else say(t.good);
  }
}

function sayHoldResult() {
  if (hold.slipped && hold.to > 0.2) return say(t.keptMoving, t.keptMovingSmall);         // it did not stop: do not say it did
  const small = hold.slipped ? t.slipped : t.fell(Math.round(hold.from * 100), Math.round(hold.to * 100));
  say(guess === 2 ? t.guessedRight : t.almostStops, small);
}

function finish() {
  paused = true;
  results = heart.summary(keepStart);
  results.nobody = withoutHelp(keepState, KEEP_SECONDS);
  go('end');
  showResults();
}

// Blood can keep moving at the wrong speed. That is not the same as doing it well, so say so.
function ending({ good, inRhythm, rate }) {
  if (good < 0.7) return [t.endBad, t.endBadSmall];
  if (inRhythm < 0.5 && rate > GOOD_RATE.max) return [t.endFast, t.endFastSmall];
  if (inRhythm < 0.5 && rate < GOOD_RATE.min) return [t.endSlow, t.endSlowSmall];
  return [t.endGood, t.endGoodSmall];
}

function showResults() {
  [$('endTitle').textContent, $('endText').textContent] = ending(results);
  $('statRate').textContent = Math.round(results.perMinute);
  $('statRhythm').textContent = percent(results.inRhythm);
  $('statPause').textContent = seconds(results.longest);
  $('statGood').textContent = percent(results.good);
  drawChart($('chart'), results.trace, results.nobody, { you: t.chartYou, nobody: t.chartNobody });
  $('chart').setAttribute('aria-label', `${t.chart} ${percent(results.good)} ${t.statGood.replace('<br>', ' ')}.`);
}

// ?demo: a steady player at 110 a minute, with a little human wobble.
function autopilot() {
  if ((phase === 'title' && inPhase() > 5) || (phase === 'call' && inPhase() > 5.4)) push();
  else if (phase === 'ask' && inPhase() > 3.2) answer(2);
  else if (phase === 'rhythm' || phase === 'keep') {
    if (nextDemoPress < clock - 1.5) nextDemoPress = heart.since() < BEAT ? clock + BEAT : clock + 0.25;
    if (clock >= nextDemoPress) {
      push();
      nextDemoPress += BEAT * (1 + Math.sin(clock * 12.9) * 0.045);
    }
  }
}

// --- one frame ------------------------------------------------------------------------------------

function frame(dt) {
  clock += dt;
  if (DEMO) autopilot();
  play(dt);

  if (!paused) {
    heart.step(dt);
    const alive = heart.flow > 0.25 ? 0.35 + 0.65 * heart.flow : 0.1;
    life += (alive - life) * Math.min(1, dt * 4);
  }
  if (heart.since() > 1.2) onBeat = 0;
  fade += (fadeTo - fade) * Math.min(1, dt * (fadeTo ? 2.6 : 9));

  const pressing = phase === 'rhythm' || phase === 'keep';
  if (pressing) {
    ringTime += dt;
    if (ringTime > BEAT) {
      ringTime -= BEAT;
      if (heart.since() > 0.3) sound.tick();
    }
  }

  const healthy = phase === 'title' || phase === 'load' || (phase === 'survey' && survey.stage === 'before');
  const fed = heart.brain / 100;
  let glow = fed * (0.42 + 0.58 * Math.pow(heart.flow, 0.7));
  if (healthy) glow = 0.84;
  else if (phase === 'stop') glow = Math.max(0.2, 0.84 - inPhase() * 0.25);
  else if (phase === 'call') glow = fed * 0.6;

  body.update(dt, {
    brain: glow,
    flow: healthy ? 0.9 : phase === 'stop' ? life * 0.9 : heart.flow,
    life,
    fade,
    beat: pressing ? Math.min(1, ringTime / BEAT) : 0,
    ring: pressing || (phase === 'call' && inPhase() > 3.6) ? 1 : 0,
    good: onBeat,
  });
  sound.mood(glow, phase === 'end' || phase === 'survey' ? 0.6 : fade);
  readouts();
}

function readouts() {
  const rate = heart.rate();
  $('rate').textContent = PLAYING.includes(phase) && rate ? Math.round(rate) : '\u2013';
  const spot = Math.max(0, Math.min(1, (rate - 60) / 100));   // the scale runs from 60 to 160
  $('needle').style.transform = `translateX(${(spot * 100).toFixed(1)}%)`;
  $('needle').style.opacity = rate ? 1 : 0;
  $('rateBox').classList.toggle('good', !!onBeat && rate > 0 && phase !== 'ask');
  $('flow').textContent = percent(heart.flow);
  $('flowBar').style.transform = `scaleX(${heart.flow.toFixed(3)})`;
}

// --- words and language ---------------------------------------------------------------------------

function setLanguage(next) {
  lang = next;
  t = TEXT[lang];
  document.documentElement.lang = lang;
  document.title = lang === 'en' ? t.title : `${t.title} \u00b7 ${TEXT.en.title}`;
  document.querySelector('meta[name=description]').content = t.description;
  $('stage').setAttribute('aria-label', t.stage);
  $('languages').setAttribute('aria-label', t.language);
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = t[node.dataset.t];
  for (const node of document.querySelectorAll('[data-html]')) node.innerHTML = t[node.dataset.html];
  for (const button of document.querySelectorAll('[data-lang]')) button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  document.querySelectorAll('#ask .opts span').forEach((span, i) => (span.textContent = t.answers[i]));
  $('intro').textContent = TOUCH ? t.introTouch : t.intro;
  $('start').textContent = TOUCH ? t.startTouch : t.start;
  $('mute').textContent = sound.on ? t.soundOn : t.soundOff;
  if (phase === 'end') showResults();
  if (phase === 'survey') showSurvey();
}

function toggleSound() {
  const on = sound.toggle();
  $('mute').textContent = on ? t.soundOn : t.soundOff;
  $('mute').setAttribute('aria-pressed', String(!on));
}

// --- ?study ---------------------------------------------------------------------------------------

// The website listens to these events, to ask if the answers may be counted. In the single file nobody does.
const tell = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));

function showSurvey() {
  const root = $('survey');
  if (survey.stage === 'before') {
    askSurvey(root, t, {}, (reply) => { survey = { stage: 'play', before: reply, lang }; toTitle(); });
  } else if (survey.stage === 'after') {
    askSurvey(root, t, { after: true }, (reply) => {
      survey = { ...survey, stage: 'done', reply, line: studyLine([survey.lang, lang], survey.before, reply, survey.played) };
      showSurvey();
    });
  } else {
    showLine(root, t, survey.line);
    tell('study-done', { lang, before: survey.before, after: survey.reply });
    return;
  }
  tell('study');
}

function toSurvey() {
  survey = { ...survey, stage: 'after', played: { ...results, guess } };
  go('survey');
  showSurvey();
}

// --- start ----------------------------------------------------------------------------------------

function listen() {
  addEventListener('keydown', (event) => {
    const on = (selector) => event.target.closest?.(selector);
    if (phase === 'survey' || on('input')) return;
    if (event.code === 'Space') {
      // let Space work normally on links, on the corner buttons, and on buttons of a screen
      // that has been up long enough for the player to have stopped pressing
      if (on('a') || on('#corner') || ((phase === 'ask' || phase === 'end') && on('button') && inPhase() > 2)) return;
      event.preventDefault();
      if (!event.repeat) push();
      return;
    }
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const digit = /^(?:Digit|Numpad)([123])$/.exec(event.code);
    const key = event.key.toLowerCase();
    if (digit) answer(Number(digit[1]) - 1);
    else if (key === 'm') toggleSound();
    else if (key === 'h') document.body.classList.toggle('clean');
    else if (key === 'r') restart();
  });

  // Buttons give up focus after a click, so the next SPACE is a press and not another click.
  const click = (button, action) => {
    button.onclick = (event) => {
      event.currentTarget.blur();
      action();
    };
  };
  $('stage').addEventListener('pointerdown', (event) => { event.preventDefault(); push(); });
  click($('start'), push);
  click($('again'), restart);
  click($('toSurvey'), toSurvey);
  click($('mute'), toggleSound);
  document.querySelectorAll('#ask .opts button').forEach((button, i) => click(button, () => answer(i)));
  document.querySelectorAll('[data-lang]').forEach((button) => click(button, () => setLanguage(button.dataset.lang)));
}

function runOnScreen() {
  let last = performance.now();
  let slow = 0;
  let frames = 0;
  const tick = (now) => {
    const real = (now - last) / 1000;
    last = now;
    if (!document.hidden) {
      if (++frames > 30) {                                   // 45 slow frames: draw fewer pixels
        slow = real > 0.03 ? slow + 1 : Math.max(0, slow - 1);
        if (slow > 45) {
          slow = 0;
          body.lowerQuality();                               // this empties the canvas, so it comes before the drawing
        }
      }
      // On a slow computer time must not slow down, or every rate would look too fast: take several steps.
      for (let left = Math.min(real, 1); left > 0; left -= 0.05) frame(Math.min(left, 0.05));
      body.render();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function runByHand() {
  const styles = createStyleClock();
  styles.hold();
  window.bth = {
    frame(dt) {
      styles.advance(dt);
      frame(dt);
      styles.hold();
    },
    render: () => body.render(),
    push,
    answer,
    restart,
    get phase() { return phase; },
    get clock() { return clock; },
    events,
    sim: () => heart,
    info: () => body.info(),
  };
}

async function start() {
  document.body.classList.toggle('clean', query.has('clean'));
  $('toSurvey').hidden = !STUDY;
  $('again').hidden = STUDY;
  setLanguage(lang);
  try {
    const glb = bodyFile.buffer.slice(bodyFile.byteOffset, bodyFile.byteOffset + bodyFile.byteLength);
    body = await createBody($('stage'), glb, { manual: MANUAL });
    await document.fonts.load('600 40px "Instrument Sans"');
  } catch (error) {
    console.error(error);
    document.body.dataset.phase = 'fail';
    return;
  }
  body.cutTo('stand');
  if (STUDY) {
    go('survey');
    showSurvey();
  } else {
    go('title');
  }
  listen();
  if (MANUAL) runByHand();
  else runOnScreen();
}

start();
