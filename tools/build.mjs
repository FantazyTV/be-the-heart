// Bundles everything into one file, dist/index.html, that works offline: code, styles, font and 3D model.
import { build } from 'esbuild';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

const { outputFiles } = await build({
  absWorkingDir: root,
  entryPoints: ['src/main.js', 'src/style.css'],
  outdir: 'out',                                             // names only: nothing is written there
  write: false,
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['chrome111', 'firefox113', 'safari16.4'],
  loader: { '.glb': 'binary', '.woff2': 'dataurl' },
  legalComments: 'none',
});
const output = (suffix) => outputFiles.find((file) => file.path.endsWith(suffix)).text.trim();

const LICENCES = `<!--
Be the Heart. Anatomy: open-anatomy-3d, from BodyParts3D, (c) The Database Center for Life Science, CC BY 4.0, modified.
Three.js, (c) three.js authors, MIT. meshoptimizer decoder, (c) Arseny Kapoulkine, MIT.
Instrument Sans, (c) The Instrument Sans Project Authors, SIL Open Font License 1.1.
-->
`;

const page = (await readFile(`${root}/index.html`, 'utf8'))
  .replace('<!DOCTYPE html>\n', () => `<!DOCTYPE html>\n${LICENCES}`)
  .replace('<!-- build:style -->', () => `<style>${output('.css')}</style>`)
  .replace('<!-- build:script -->', () => `<script>${output('.js')}</script>`);

await mkdir(`${root}/dist`, { recursive: true });
await writeFile(`${root}/dist/index.html.new`, page);
await rename(`${root}/dist/index.html.new`, `${root}/dist/index.html`);      // never leaves a half-written file
console.log(`dist/index.html  ${(page.length / 1e6).toFixed(2)} MB`);
