// Codes, names, messages, study answers.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANIMALS, cleanName, newCode, newKey, pickName, readCode } from '../shared/names.ts';
import { readMessage, readSettings } from '../shared/protocol.ts';
import { usualGap } from '../shared/rhythm.ts';
import { readAnswer, summarise, toCsv } from '../shared/study.ts';

test('codes are five clear letters and can be typed carelessly', () => {
  const codes = Array.from({ length: 500 }, () => newCode());
  for (const code of codes) assert.match(code, /^[BCDFGHJKMPQRSTVWXZ]{5}$/);
  assert.ok(new Set(codes).size > 495);
  assert.equal(readCode(' kmt-rw '), 'KMTRW');
  for (const bad of ['', 'KMTR', 'KMTRWW', 'KMTR0', 'AMTRW', 'KMTR<']) assert.equal(readCode(bad), null, bad);
});

test('names are short, plain and different', () => {
  assert.equal(cleanName('  Zoé   Lévesque-Tremblay '), 'Zoé Lévesque-T');
  assert.equal(cleanName('<b>Al</b>'), 'bAlb');
  assert.equal(cleanName('\u202Eevil\u200B\u0000'), 'evil');
  assert.equal(cleanName('🫀🫀'), '');
  assert.equal(pickName('Sam', ['sam']), 'Sam 2');
  assert.equal(pickName('Sam', ['Sam', 'SAM 2']), 'Sam 3');
  assert.ok(ANIMALS.fr.includes(pickName('', [], 'fr')));
  const taken = [];
  for (let i = 0; i < 40; i++) taken.push(pickName('', taken));
  assert.equal(new Set(taken).size, 40);
  assert.ok(taken.every((n) => n.length <= 14));
  assert.equal(ANIMALS.en.length, ANIMALS.fr.length);
});

test('only exact messages are accepted', () => {
  const key = newKey();
  const ok = [
    { t: 'press', at: 12.5 }, { t: 'host', key }, { t: 'join', name: 'A', key, lang: 'fr' }, { t: 'kick', id: 3 },
    { t: 'set', settings: { mode: 'relay', turn: 15, length: 0 } }, { t: 'start' }, { t: 'leave' },
  ];
  for (const message of ok) assert.deepEqual(readMessage(JSON.stringify(message)), message);
  assert.deepEqual(readMessage('{"t":"start","extra":1}'), { t: 'start' });
  const bad = [
    'null', '[]', '1', '{', '{}', '{"t":"press"}', '{"t":"press","at":"1"}', '{"t":"press","at":-1}', '{"t":"press","at":1e999}',
    '{"t":"host","key":"x"}', '{"t":"join"}', '{"t":"join","name":"A","key":"nope"}', '{"t":"kick","id":1.5}', '{"t":"__proto__"}',
    '{"t":"set","settings":{"mode":"relay","turn":1,"length":0}}', `{"t":"join","name":"${'x'.repeat(600)}"}`,
  ];
  for (const text of bad) assert.equal(readMessage(text), null, text.slice(0, 60));
  assert.equal(readMessage(new ArrayBuffer(8)), null);
  assert.equal(readSettings({ mode: 'solo', turn: 15, length: 0 }), null);
});

const row = (before, after, day = '2026-12-25', lang = 'en') => {
  const part = ([rate, stop, sure]) => ({ rate, stop, sure });
  return { day, lang, before: part(before), after: part(after) };
};

test('study answers: only valid ones, only the fields we know', () => {
  const good = { lang: 'fr', before: { rate: null, stop: 3, sure: 2 }, after: { rate: 110, stop: 2, sure: 8 } };
  assert.deepEqual(readAnswer({ ...good, name: 'x', before: { ...good.before, email: 'y' } }), good);
  for (const bad of [null, {}, { ...good, lang: 'de' }, { ...good, after: { rate: 1e6, stop: 2, sure: 8 } },
    { ...good, after: { rate: 110, stop: 4, sure: 8 } }, { ...good, after: { rate: 110, stop: 2, sure: 0 } }, { ...good, before: undefined }]) {
    assert.equal(readAnswer(bad), null, JSON.stringify(bad));
  }
});

test('study summary counts right answers and says nothing when empty', () => {
  const empty = summarise([]);
  assert.equal(empty.people, 0);
  assert.equal(empty.since, null);
  const rows = [row([null, 3, 3], [110, 2, 7], '2026-12-25'), row([60, 1, 5], [100, 2, 5], '2026-12-24'), row([120, 2, 8], [200, 0, 6])];
  const got = summarise(rows);
  assert.equal(got.people, 3);
  assert.equal(got.since, '2026-12-24');
  assert.deepEqual([got.before.rateRight, got.after.rateRight], [1, 2]);
  assert.deepEqual([got.before.stopRight, got.after.stopRight], [1, 2]);
  assert.equal(got.after.sure, 6);
  assert.deepEqual([got.moreSure, got.lessSure], [1, 1]);
  assert.equal(got.before.sureCounts[2], 1);
});

test('csv has one line for each person', () => {
  const lines = toCsv([row([null, 3, 3], [110, 2, 7])]).trim().split('\r\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[1], '2026-12-25,en,,does not know,3,110,almost stops,7');
});

test('the speed is right even when phones report late, or a press is missed', () => {
  const beat = 60 / 110;
  const late = [0, 9, 3, 15, 1, 12, 6, 14, 2, 8];            // ms, like a screen that draws 60 times a second
  const gaps = late.slice(1).map((ms, i) => beat + (ms - late[i]) / 1000);
  assert.ok(Math.abs(60 / usualGap(gaps) - 110) < 0.5, `${60 / usualGap(gaps)}`);
  assert.ok(Math.abs(60 / usualGap([...gaps, beat * 2, beat * 0.4]) - 110) < 0.5, 'one missed press and one double tap');
  assert.equal(usualGap([0.5]), 0.5);
});
