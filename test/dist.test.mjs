// Checks the built file. Run `npm test`, which builds first.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';

const page = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');

test('one file, small enough to send', () => {
  assert.ok(page.length < 3e6, `${page.length} bytes`);
  assert.doesNotMatch(page, /<!-- build:/);
});

test('nothing is loaded from outside', () => {
  const loads = [...page.matchAll(/<(?:script|link|img|iframe|source|video|audio)\b[^>]*?(?:src|href)=["']([^"']+)/g)].map((m) => m[1]);
  for (const url of loads) assert.match(url, /^data:/, url);
  assert.doesNotMatch(page, /url\((?!["']?data:)[^)]*\/\//);
  assert.doesNotMatch(page, /@import|(?:fetch|importScripts|import)\(\s*["'`]https?:/);
  assert.doesNotMatch(page, /sendBeacon|google-analytics|localStorage|document\.cookie/);
});

test('the only outside addresses are links for people to click', () => {
  const allowed = new Set(['www.heartandstroke.ca', 'www.coeuretavc.ca', 'github.com', 'creativecommons.org', 'www.w3.org']);
  for (const [, host] of page.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]+)/gi)) assert.ok(allowed.has(host), host);
});

test('the story is set in Canada, everywhere', async () => {
  const files = ['index.html', ...(await readdir(new URL('../src/', import.meta.url))).map((f) => `src/${f}`)];
  const sources = await Promise.all(files.map((f) => readFile(new URL(`../${f}`, import.meta.url), 'utf8')));
  for (const text of [page, ...sources]) assert.doesNotMatch(text, /tunis|panafrican|\bdial 190\b/i);
  assert.match(page, /60,000/);
  assert.match(page, /every nine minutes/);
});

test('credits travel with the file', () => {
  for (const credit of ['BodyParts3D', 'CC BY 4.0', 'Three.js', 'SIL Open Font License']) assert.ok(page.includes(credit), credit);
});
