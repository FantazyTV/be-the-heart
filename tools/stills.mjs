// Makes the pictures that phones show, from the 3D body. Run it again after changing the body:
//   node tools/stills.mjs
import { build } from 'esbuild';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = fileURLToPath(new URL('..', import.meta.url));
const [W, H] = [900, 1948];

const { outputFiles } = await build({
  absWorkingDir: root, write: false, bundle: true, format: 'iife', loader: { '.glb': 'binary' }, outdir: 'out',
  stdin: {
    resolveDir: root,
    contents: `
      import bytes from './assets/body.glb';
      import { createBody } from './src/body.js';
      const picture = (pulses, look) => async () => {
        const body = await createBody(document.querySelector('canvas'), bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), { manual: true });
        body.cutTo('portrait');
        body.update(2, look);
        for (let i = 0; i < pulses; i++) { body.beat(1, false); body.update(0.11, look); }
        body.update(0.02, look);
        body.render();
        return document.querySelector('canvas').toDataURL('image/webp', 0.86);
      };
      const rest = { fade: 1, beat: 0, ring: 0, good: 0 };
      window.pictures = {
        dark: picture(0, { brain: 0.02, flow: 0, life: 0.12, ...rest }),
        lit: picture(0, { brain: 1, flow: 1, life: 1, ...rest }),
        hot: picture(8, { brain: 1, flow: 1, life: 1, ...rest }),
      };`,
  },
});

const work = await mkdir(`${root}/dist/stills`, { recursive: true }).then(() => `${root}/dist/stills`);
await writeFile(`${work}/page.html`, `<!DOCTYPE html><style>body{margin:0}canvas{width:${W}px;height:${H}px;display:block}</style><canvas></canvas><script>${outputFiles[0].text}</script>`);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome-stable',
  args: ['--use-angle=gl', '--ignore-gpu-blocklist'],
});
await mkdir(`${root}/web/stills`, { recursive: true });
for (const name of ['dark', 'lit', 'hot']) {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  await page.goto(`file://${work}/page.html`);
  const data = Buffer.from((await page.evaluate((n) => window.pictures[n](), name)).split(',')[1], 'base64');
  await writeFile(`${root}/web/stills/${name}.webp`, data);
  console.log(`web/stills/${name}.webp  ${Math.round(data.length / 1000)} kB`);
  await page.close();
}
await browser.close();
await rm(work, { recursive: true });
