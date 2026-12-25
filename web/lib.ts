// Small things every page needs: language, texts, numbers, elements.

import { readCode } from '../shared/names.ts';
import { pickLanguage } from '../src/text.js';
import { TEXT, type Lang, type Text } from './text.ts';

export const query = new URLSearchParams(location.search);
export const MANUAL = query.has('manual');                   // a script steps the frames (tests, video)
export const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches;
export const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;

export let lang: Lang = pickLanguage(query.get('lang'), [...(navigator.languages ?? [navigator.language])]) as Lang;
export let t: Text = TEXT[lang];

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// make('button', { className: 'key', textContent: 'Go' }, child, child)
export function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

export function setText(node: Element, text: string) {
  if (node.textContent !== text) node.textContent = text;    // do not wake up a screen reader for nothing
}

// --- numbers, written the way each language writes them ---
export const percent = (x: number) => `${Math.round(x * 100)}${lang === 'fr' ? '\u00a0' : ''}%`;
export const decimal = (x: number, digits = 1) => x.toFixed(digits).replace('.', lang === 'fr' ? ',' : '.');
export const seconds = (x: number, digits = 1) => `${decimal(x, digits)}\u00a0s`;
export const clock = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
export const day = (iso: string) =>
  new Intl.DateTimeFormat(`${lang}-CA`, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

// data-t fills in text, data-html fills in our own text that has links in it, data-list fills in a list.
function fill() {
  const texts = t as unknown as Record<string, string & string[]>;
  document.documentElement.lang = lang;
  for (const node of document.querySelectorAll<HTMLElement>('[data-t]')) node.textContent = texts[node.dataset.t!];
  for (const node of document.querySelectorAll<HTMLElement>('[data-html]')) node.innerHTML = texts[node.dataset.html!];
  for (const node of document.querySelectorAll<HTMLElement>('[data-label]')) node.setAttribute('aria-label', texts[node.dataset.label!]);
  for (const node of document.querySelectorAll<HTMLElement>('[data-list]')) {
    node.replaceChildren(...(texts[node.dataset.list!] as string[]).map((text) => make('li', { textContent: text })));
  }
  const title = document.querySelector<HTMLElement>('title[data-title]');
  if (title) document.title = texts[title.dataset.title!];
  for (const button of document.querySelectorAll<HTMLElement>('[data-lang]')) button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  // Keep the language when moving to another page of ours, if it is not the browser's own.
  const usual = pickLanguage(null, [...(navigator.languages ?? [navigator.language])]);
  for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')) {
    const url = new URL(link.href);
    if (lang === usual) url.searchParams.delete('lang');
    else url.searchParams.set('lang', lang);
    link.href = url.pathname + url.search + url.hash;
  }
}

// The address of the phone page, with or without a room: /j/KMTRW. A site without a server cannot hand
// out the same page for every code, so there it is /j#KMTRW.
export const roomPath = (code: string | null, search = '') =>
  (SERVER ? `/j${code ? `/${code}` : ''}${search}` : `${BASE}/j${search}${code ? `#${code}` : ''}`);
export const codeInAddress = () => readCode(SERVER ? location.pathname.split('/')[2] ?? '' : location.hash.slice(1));

// Fills in the texts, wires up EN and FR, and calls `changed` now and after each change of language.
export function language(changed: () => void) {
  for (const button of document.querySelectorAll<HTMLElement>('[data-lang]')) {
    button.addEventListener('click', () => {
      lang = button.dataset.lang as Lang;
      t = TEXT[lang];
      const url = new URL(location.href);
      url.searchParams.set('lang', lang);
      history.replaceState(null, '', url);
      fill();
      changed();
    });
  }
  fill();
  changed();
}

// Remembers a short-lived thing in this tab only: the key of a room or a seat.
export const memory = {
  get(name: string) {
    try { return sessionStorage.getItem(name); } catch { return null; }
  },
  set(name: string, value: string | null) {
    try {
      if (value === null) sessionStorage.removeItem(name);
      else sessionStorage.setItem(name, value);
    } catch { /* private window: a reload will not find the seat again, nothing else breaks */ }
  },
};

export async function qr(text: string, node: HTMLElement) {
  const { encode } = await import('uqr');
  const { data, size } = encode(text, { ecc: 'M', border: 2 });
  let path = '';
  data.forEach((row, y) => row.forEach((dark, x) => { if (dark) path += `M${x} ${y}h1v1h-1z`; }));
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  const shape = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  shape.setAttribute('d', path);
  svg.append(shape);
  node.replaceChildren(svg);
}

export function offlineReady() {
  if ('serviceWorker' in navigator && !MANUAL) navigator.serviceWorker.register(`${BASE}/sw.js`).catch(() => { /* works online all the same */ });
}

// Keeps the screen on while the class plays. The lock is lost when the page is hidden, so ask again.
let awake = false;
export function keepAwake() {
  if (awake || MANUAL || !('wakeLock' in navigator)) return;
  awake = true;
  const ask = () => { if (!document.hidden) navigator.wakeLock.request('screen').catch(() => { /* low battery: fine */ }); };
  document.addEventListener('visibilitychange', ask);
  ask();
}
