// ?study: three questions before the lesson and the same three after it, for testing with real people.
// The answers stay on this page. At the end they become one line of text to copy.

const STOP_CODES = ['not much', 'drops by half', 'almost stops', 'does not know'];

function element(tag, props = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// Row of buttons where one can be chosen.
function choice(labels, className, onChange) {
  const buttons = labels.map((label, i) => element('button', {
    type: 'button',
    textContent: label,
    ariaPressed: 'false',
    onclick: () => {
      buttons.forEach((b, j) => (b.ariaPressed = String(i === j)));
      onChange(i);
    },
  }));
  return element('div', { className }, buttons);
}

export function askSurvey(root, t, { after = false } = {}, done) {
  const answer = { rate: null, stop: null, sure: null };
  const next = element('button', {
    className: 'key', type: 'button', textContent: after ? t.studyDone : t.studyGo, disabled: true,
    onclick: () => done({ ...answer, rate: Number(rate.value) || null }),
  });
  const check = () => (next.disabled = answer.stop === null || answer.sure === null);
  const rate = element('input', { id: 'studyRate', type: 'number', min: 1, max: 400, inputMode: 'numeric', autocomplete: 'off' });
  const row = choice(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'], 'opts ten', (i) => { answer.sure = i + 1; check(); });

  root.replaceChildren(element('div', { className: 'in' }, [
    element('h2', { textContent: after ? t.studyAfter : t.studyBefore }),
    element('p', { className: 'hint', textContent: t.studyNote }),
    element('div', {}, [
      element('label', { htmlFor: 'studyRate', textContent: t.studyRate }),
      rate,
      element('p', { className: 'hint', textContent: t.studySkip }),
    ]),
    element('fieldset', {}, [
      element('legend', { textContent: t.studyStop }),
      choice([...t.answers, t.studyUnsure], 'opts', (i) => { answer.stop = i; check(); }),
    ]),
    element('fieldset', {}, [
      element('legend', { textContent: t.studySure }),
      row,
      element('div', { className: 'ends' }, [
        element('span', { textContent: t.studySureLow }), element('span', { textContent: t.studySureHigh }),
      ]),
    ]),
    next,
  ]));
  root.scrollTop = 0;
}

// One line, always in English, so results in both languages can be compared.
// langs: the language of the first questions and of the last ones.
export function studyLine(langs, before, after, played) {
  const part = (a) => `${a.rate ? `${a.rate}/min` : 'rate unknown'}, stop: ${STOP_CODES[a.stop]}, sure ${a.sure}/10`;
  return [
    `Be the Heart test (${[...new Set(langs)].join(' then ')})`,
    `before: ${part(before)}`,
    `after: ${part(after)}`,
    `played: ${Math.round(played.perMinute)} presses a minute (${Math.round(played.rate)}/min between pauses), ${Math.round(played.inRhythm * 100)}% in rhythm, `
      + `longest pause ${played.longest.toFixed(1)} s, good blood flow ${Math.round(played.good * 100)}% of the time, guess: ${STOP_CODES[played.guess] ?? 'none'}`,
  ].join(' | ');
}

export function showLine(root, t, line) {
  const output = element('output', { textContent: line });
  const copy = element('button', {
    className: 'key', type: 'button', textContent: t.studyCopy,
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(line);
        copy.textContent = t.studyCopied;
      } catch {
        getSelection().selectAllChildren(output);            // no permission: select it, ready for Ctrl+C
      }
    },
  });
  root.replaceChildren(element('div', { className: 'in' }, [
    element('h2', { textContent: t.studyThanks }),
    element('p', { className: 'hint', textContent: t.studyCopyNote }),
    output, copy,
  ]));
}
