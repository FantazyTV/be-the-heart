import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { TEXT, pickLanguage } from '../src/text.js';

const links = (text) => [...JSON.stringify(text, (k, v) => (typeof v === 'function' ? v(1, 2) : v)).matchAll(/href=\\"([^"\\]+)/g)].map((m) => m[1]);

test('English and French have the same texts, none empty', () => {
  assert.deepEqual(Object.keys(TEXT.fr).sort(), Object.keys(TEXT.en).sort());
  for (const [lang, all] of Object.entries(TEXT)) {
    for (const [key, value] of Object.entries(all)) {
      assert.equal(typeof value, typeof TEXT.en[key], `${lang}.${key}`);
      const shown = typeof value === 'function' ? value(96, 5) : value;
      assert.ok(shown.length > 0, `${lang}.${key} is empty`);
    }
  }
  assert.equal(TEXT.fr.answers.length, TEXT.en.answers.length);
  assert.match(TEXT.fr.fell(96, 5), /96.*5/);
});

test('French text is not left in English, and follows Canadian spacing', () => {
  for (const [key, value] of Object.entries(TEXT.fr)) {
    if (typeof value === 'string') assert.notEqual(value, TEXT.en[key], `fr.${key}`);
    if (typeof value === 'string') assert.doesNotMatch(value.replace(/<[^>]+>/g, ''), /[ \u00a0][!?]/, `fr.${key}`);
  }
});

test('both languages call 911', () => {
  assert.match(TEXT.en.callSmall, /911/);
  assert.match(TEXT.fr.callSmall, /911/);
});

test('every text used in the page exists', async () => {
  const page = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const code = (await Promise.all(['main', 'study'].map((f) => readFile(new URL(`../src/${f}.js`, import.meta.url), 'utf8')))).join('\n');
  const used = [...page.matchAll(/data-(?:t|html)="(\w+)"/g), ...code.matchAll(/\bt\.(\w+)/g)].map((m) => m[1]);
  assert.ok(used.length > 40);
  for (const key of used) assert.ok(key in TEXT.en, `missing text: ${key}`);
  for (const key of Object.keys(TEXT.en)) assert.ok(used.includes(key), `unused text: ${key}`);
});

test('the language comes from the address, then the browser, then English', () => {
  assert.equal(pickLanguage('fr', ['en-CA']), 'fr');
  assert.equal(pickLanguage(null, ['fr-CA', 'en']), 'fr');
  assert.equal(pickLanguage(null, ['de', 'en-GB']), 'en');
  assert.equal(pickLanguage('xx', ['ar']), 'en');
});

test('links use https', () => {
  for (const lang of ['en', 'fr']) {
    assert.ok(links(TEXT[lang]).length >= 5);
    for (const href of links(TEXT[lang])) assert.match(href, /^https:\/\//);
  }
});
