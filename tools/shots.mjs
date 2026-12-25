// Takes the three pictures on the front page from the real pages: the class screen, the lesson, a phone.
// Run it again after changing how they look, then build again:   node tools/shots.mjs && npm run build
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = fileURLToPath(new URL('..', import.meta.url));
const work = await mkdtemp(join(tmpdir(), 'be-the-heart-shots-'));
const AT = 16.4;                                             // seconds into tools/film-class.mjs: Amina is the heart, on the beat

const film = spawnSync(process.execPath, ['tools/film-class.mjs', '--out', work, '--screens', 'class,amina', '--from', String(AT), '--to', String(AT + 0.02)],
  { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
if (film.status) process.exit(1);
const frame = String(Math.ceil(AT * 30)).padStart(5, '0');

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable', args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--mute-audio'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
await page.goto(`file://${root}/dist/index.html?manual&demo&lang=en`);
await page.waitForFunction(() => window.bth);
await page.evaluate(() => {
  while (bth.phase !== 'keep') bth.frame(1 / 30);
  for (let i = 0; i < 900; i++) bth.frame(1 / 30);
  const { length } = bth.events;
  while (bth.events.length === length) bth.frame(1 / 30);    // just after a press, so the light is on its way
  for (let i = 0; i < 5; i++) bth.frame(1 / 30);
  bth.render();
});
const pictures = {
  learn: [await page.screenshot(), 1280, 720],
  class: [await readFile(`${work}/class/${frame}.png`), 1280, 720],
  phone: [await readFile(`${work}/amina/${frame}.png`), 390, 844],
};
await page.goto('about:blank');
for (const [name, [png, width, height]] of Object.entries(pictures)) {
  const webp = await page.evaluate(async (data, w, h) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(image, 0, 0, w, h);
    return canvas.toDataURL('image/webp', 0.84).split(',')[1];
  }, Buffer.from(png).toString('base64'), width, height);
  await writeFile(`${root}/web/shots/${name}.webp`, Buffer.from(webp, 'base64'));
  console.log(`web/shots/${name}.webp  ${Math.round(webp.length * 0.75 / 1000)} kB`);
}
await browser.close();
await rm(work, { recursive: true });
