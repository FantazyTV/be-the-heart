// The website: every word in both languages, and the built pages hold what the security rules need.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { TEXT } from '../web/text.ts';

const root = new URL('..', import.meta.url).pathname;
const read = (path) => readFileSync(`${root}${path}`, 'utf8');
const list = (folder, end) => readdirSync(`${root}${folder}`).filter((name) => end.test(name)).map((name) => `${folder}/${name}`);
const words = [...list('web', /\.(ts|html)$/), ...list('web/parts', /\.html$/), ...list('shared', /\.ts$/), ...list('worker', /\.ts$/)];
const pages = list('dist/site', /\.html$/).filter((path) => !path.endsWith('/be-the-heart.html'));

test('English and French have the same texts, and none is empty', () => {
  assert.deepEqual(Object.keys(TEXT.fr).sort(), Object.keys(TEXT.en).sort());
  for (const lang of ['en', 'fr']) {
    for (const [key, value] of Object.entries(TEXT[lang])) {
      assert.equal(typeof value, typeof TEXT.en[key], key);
      assert.notEqual(value, '', `${lang} ${key}`);
    }
  }
});

test('every text is used', () => {
  const code = words.filter((path) => path !== 'web/text.ts').map(read).join('\n');
  const unused = Object.keys(TEXT.en).filter((key) => !new RegExp(`(\\bt|words(\\(\\))?|TEXT\\.en)\\.${key}\\b|data-[a-z]+="${key}"`).test(code));
  assert.deepEqual(unused, []);
});

test('set in Canada', () => {
  for (const path of words) assert.ok(!/tunis|(dial|call|le) 190\b/i.test(read(path)), path);
  assert.match(JSON.stringify(TEXT.en), /911/);
  assert.match(JSON.stringify(TEXT.fr), /911/);
});

test('no page has scripts or styles inside it, or loads anything from elsewhere', () => {
  assert.equal(pages.length, 7);
  for (const path of pages) {
    const html = read(path);
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)|<style|\sstyle=|\son[a-z]+="/, path);
    assert.doesNotMatch(html, /<!-- (part|style|script|build):/, path);
    for (const [, url] of html.matchAll(/(?:src|<link[^>]*href)="([^"]+)"/g)) {
      if (url.startsWith('data:image/')) continue;
      assert.match(url, /^\/[^/]/, `${path} loads ${url}`);
      assert.ok(existsSync(`${root}dist/site${url}`), `${path} needs ${url}`);
    }
    assert.equal([...html.matchAll(/<html lang="en"/g)].length, 1, path);
  }
});

test('the security headers are there', () => {
  const headers = read('dist/site/_headers');
  for (const rule of [/default-src 'none'/, /frame-ancestors 'none'/, /X-Content-Type-Options: nosniff/, /Referrer-Policy/, /Permissions-Policy/]) {
    assert.match(headers, rule);
  }
  assert.doesNotMatch(headers.split('\n').find((line) => line.includes('script-src')), /'unsafe-inline'|'unsafe-eval'/);
});

test('the lesson as one file is the one we tested', () => {
  assert.equal(read('dist/site/be-the-heart.html'), read('dist/index.html'));
});

test('everything kept for offline use exists', () => {
  const files = JSON.parse(read('dist/site/sw.js').match(/\["\/",.*?\]/)[0]);
  assert.ok(files.length > 10);
  for (const file of files.slice(3)) assert.ok(existsSync(`${root}dist/site${file}`), file);
  assert.ok(!files.some((file) => /class|phone-|api/.test(file) && !/\.webp$/.test(file)), 'only pages that work alone');
});
