// The lesson on the website. The lesson itself is src/main.js, the same code as in the single file.
// Added here: a way back to the front page, offline use, and the choice to share study answers.

import '../src/main.js';
import { TEXT, type Lang } from './text.ts';
import { make, offlineReady } from './lib.ts';
import type { Answer } from '../shared/study.ts';

const home = make('a', { id: 'home', href: `${BASE}/` });
document.body.append(home);

const words = () => TEXT[(document.documentElement.lang as Lang) || 'en'];
const relabel = () => {
  home.textContent = `\u2190 ${words().home}`;
  home.href = `${BASE}/?lang=${document.documentElement.lang}`;
};
relabel();
new MutationObserver(relabel).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

// The lesson says "nothing is saved or sent". Here people get a choice at the end, so say that instead.
// Without a server there is nowhere to send them, and the lesson is right.
if (SERVER) document.addEventListener('study', () => {
  const note = document.querySelector('#survey h2 + .hint');
  if (note) note.textContent = words().shareNote;
});

let shared = false;
if (SERVER) document.addEventListener('study-done', (event) => {
  const answer = (event as CustomEvent<Answer>).detail;
  const t = words();
  const status = make('p', { role: 'status' });
  const results = make('a', { href: `/evidence?lang=${document.documentElement.lang}`, textContent: t.shareSee });
  const go = make('button', { className: 'key', type: 'button', textContent: t.shareGo });
  const box = make('div', { id: 'share' }, make('h3', { textContent: t.shareTitle }), make('p', { className: 'hint', textContent: t.shareText }), go, status, results);
  const thanks = () => {
    shared = true;
    go.hidden = true;
    status.textContent = t.shareDone;
  };
  if (shared) thanks();
  go.onclick = async () => {
    go.disabled = true;
    try {
      const reply = await fetch('/api/answers', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(answer) });
      if (!reply.ok) throw new Error(String(reply.status));
      thanks();
    } catch {
      go.disabled = false;
      status.textContent = t.shareFail;
    }
  };
  document.querySelector('#survey .in')?.append(box);
});

offlineReady();
