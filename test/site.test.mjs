// The website: every word in both languages, and the built pages hold what the security rules need.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { TEXT } from '../web/text.ts';

const root = new URL('..', import.meta.url).pathname;
const read = (path) => readFileSync(`${root}${path}`, 'utf8');
const list = (folder, end) => readdirSync(`${root}${folder}`).filter((name) => end.test(name)).map((name) => `${folder}/${name}`);
const words = [...list('web', /\.(ts|html)$/), ...list('web/parts', /\.html$/), ...list('shared', /\.ts$/), ...list('worker', /\.ts$/)];
// The two builds: for our server, and for GitHub Pages, where every address starts with the project's name.
const SITES = [
  { folder: 'dist/site', base: '', count: 7 },
  { folder: 'dist/pages', base: '/be-the-heart', count: 6 },
];
const pagesOf = (folder) => list(folder, /\.html$/).filter((path) => !path.endsWith('/be-the-heart.html'));
const scripts = (folder) => list(`${folder}/a`, /\.js$/).map(read).join('\n');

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
  for (const { folder, base, count } of SITES) {
    assert.equal(pagesOf(folder).length, count);
    for (const path of pagesOf(folder)) {
      const html = read(path);
      assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)|<style|\sstyle=|\son[a-z]+="/, path);
      assert.doesNotMatch(html, /<!-- (part|style|script|build):|<!-- \/?(server|direct) -->/, path);
      for (const [, url] of html.matchAll(/(?:src|<link[^>]*href)="([^"]+)"/g)) {
        if (url.startsWith('data:image/')) continue;
        assert.ok(url.startsWith(`${base}/`) && url[base.length + 1] !== '/', `${path} loads ${url}`);
        assert.ok(existsSync(root + folder + url.slice(base.length)), `${path} needs ${url}`);
      }
      for (const [, url] of html.matchAll(/<a[^>]*href="(\/[^"]*)"/g)) {
        assert.ok(url.startsWith(`${base}/`), `${path} links to ${url}`);
        assert.ok(existsSync(`${root}${folder}${url.slice(base.length).replace(/\/$/, '/index')}.html`), `${path} links to ${url}`);
      }
      assert.equal([...html.matchAll(/<html lang="en"/g)].length, 1, path);
    }
  }
});

test('the security headers are there', () => {
  const headers = read('dist/site/_headers');
  for (const rule of [/default-src 'none'/, /frame-ancestors 'none'/, /X-Content-Type-Options: nosniff/, /Referrer-Policy/, /Permissions-Policy/]) {
    assert.match(headers, rule);
  }
  assert.doesNotMatch(headers.split('\n').find((line) => line.includes('script-src')), /'unsafe-inline'|'unsafe-eval'/);
});

test('GitHub Pages: the rules are in the page, and a class may only talk to PeerJS', () => {
  for (const path of pagesOf('dist/pages')) {
    const [, before, rules] = read(path).match(/^([\s\S]*?)<meta http-equiv="Content-Security-Policy" content="([^"]+)">/) ?? [];
    assert.doesNotMatch(before, /<(link|script)/, `${path}: the rules come first`);
    assert.match(rules, /default-src 'none';.*connect-src 'self' wss:\/\/0\.peerjs\.com;/);
    assert.doesNotMatch(rules, /unsafe-inline|'unsafe-eval'|frame-ancestors/);           // a page cannot set frame-ancestors
  }
});

test('GitHub Pages: nothing that needs a server, and the other build has no PeerJS', () => {
  assert.doesNotMatch(scripts('dist/pages'), /\/api\//);
  assert.doesNotMatch(pagesOf('dist/pages').map(read).join(), /evidence|class server|every answer/i);
  assert.doesNotMatch(scripts('dist/site'), /0\.peerjs\.com|RTCPeerConnection/);
  assert.doesNotMatch(pagesOf('dist/site').map(read).join(), /PeerJS/);
  const manifest = JSON.parse(read('dist/pages/manifest.webmanifest'));
  for (const url of [manifest.start_url, manifest.scope, ...manifest.icons.map((icon) => icon.src)]) assert.match(url, /^\/be-the-heart\//);
});

test('the lesson as one file is the one we tested', () => {
  for (const { folder } of SITES) assert.equal(read(`${folder}/be-the-heart.html`), read('dist/index.html'));
});

test('everything kept for offline use exists', () => {
  for (const { folder, base } of SITES) {
    const files = JSON.parse(read(`${folder}/sw.js`).match(/\["\/[^\]]*\]/)[0]);
    assert.ok(files.length > 10);
    assert.equal(files[0], `${base}/`);
    for (const file of files.slice(3)) assert.ok(existsSync(root + folder + file.slice(base.length)), file);
    assert.ok(!files.some((file) => /class|phone-|api/.test(file) && !/\.webp$/.test(file)), 'only pages that work alone');
  }
});
