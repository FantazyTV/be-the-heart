// The public results of the questions before and after the lesson. It shows what the server has, even
// when that is nothing. There are no example numbers anywhere.

import type { Evidence } from '../shared/study.ts';
import { day, decimal, language, make, percent, $, t } from './lib.ts';

const FEW = 20;                                              // below this, we say that it is very few people
let data: Evidence | null = null;
let failed = false;

const takePart = (words: string) => make('a', { className: 'key amber', href: `/learn?study&lang=${document.documentElement.lang}`, textContent: words });

function bar(label: string, count: number, all: number, after: boolean) {
  const fill = make('i');
  fill.style.width = `${(count / all) * 100}%`;
  return make('div', { className: `line${after ? ' after' : ''}` },
    make('span', { textContent: label }), make('div', { className: 'bar' }, fill),
    make('b', { textContent: percent(count / all) }), make('small', { textContent: t.evidenceOf(count, all) }));
}

function sureLine(label: string, side: Evidence['before'], after: boolean) {
  const most = Math.max(...data!.before.sureCounts, ...data!.after.sureCounts, 1);
  const columns = side.sureCounts.map((count, i) => {
    const column = make('i', { title: `${i + 1}: ${count}` });
    column.style.height = `${(count / most) * 100}%`;
    return make('div', {}, column, make('small', { textContent: String(i + 1) }));
  });
  return make('div', { className: `sure${after ? ' after' : ''}` },
    make('span', { textContent: label }), make('b', { textContent: decimal(side.sure) }), make('div', { className: 'columns' }, ...columns));
}

function show() {
  const box = $('answers');
  if (failed) {
    box.replaceChildren(make('p', { className: 'big', textContent: t.evidenceFail }), make('button', { className: 'key', textContent: t.evidenceRetry, onclick: load }));
    return;
  }
  if (!data) return;
  const { people, since, before, after, moreSure, lessSure } = data;
  if (!people) {
    box.replaceChildren(make('div', { className: 'none' },
      make('b', { textContent: '0' }), make('div', {}, make('h2', { textContent: t.evidenceNone }), make('p', { textContent: t.evidenceNoneText }), takePart(t.evidenceGo))));
    return;
  }
  const question = (title: string, ...lines: Node[]) => make('section', { className: 'question' }, make('h3', { textContent: title }), make('div', {}, ...lines));
  box.replaceChildren(
    make('p', { className: 'people', textContent: t.evidencePeople(people, day(since!)) }),
    ...(people < FEW ? [make('p', { className: 'few', textContent: t.evidenceFew })] : []),
    question(t.evidenceRate, bar(t.evidenceBefore, before.rateRight, people, false), bar(t.evidenceAfter, after.rateRight, people, true)),
    question(t.evidenceStop, bar(t.evidenceBefore, before.stopRight, people, false), bar(t.evidenceAfter, after.stopRight, people, true)),
    question(t.evidenceSure, sureLine(t.evidenceBefore, before, false), sureLine(t.evidenceAfter, after, true),
      make('p', { className: 'shift', textContent: t.evidenceShift(moreSure, lessSure, people) })),
    make('div', { className: 'row' }, takePart(t.evidenceMore), make('a', { className: 'key quiet', href: '/api/evidence.csv', textContent: t.evidenceCsv })),
  );
}

async function load() {
  try {
    const reply = await fetch('/api/evidence');
    if (!reply.ok) throw new Error();
    data = await reply.json();
    failed = false;
  } catch {
    failed = !data;                                          // keep showing the last good numbers
  }
  show();
}

language(show);
load();
setInterval(() => { if (!document.hidden) load(); }, 20_000);
