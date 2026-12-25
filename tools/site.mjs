// Builds the website: pages with their words filled in, hashed files, the offline worker and the
// security rules. Run tools/build.mjs first: the site also offers the lesson as one file.
//
//   node tools/site.mjs          dist/site, for our server (worker/)
//   node tools/site.mjs pages    dist/pages, for GitHub Pages: only files. Class rooms run in the teacher's
//                                browser, and there are no shared study answers. BASE=/name for another address
import { build } from 'esbuild';
import { cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEXT } from '../web/text.ts';
import { HEADERS } from '../worker/headers.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const direct = process.argv[2] === 'pages';                  // no server
const base = direct ? process.env.BASE ?? '/be-the-heart' : '';
const folder = direct ? 'pages' : 'site';
const out = `${root}/dist/${folder}.new`;                    // built here first, so the old site works until the end
const target = ['chrome111', 'firefox113', 'safari16.4'];
const PAGES = ['landing', 'class', 'phone', 'pillow', 'lost', ...(direct ? [] : ['evidence'])];
const SERVED_AS = { landing: 'index', lost: '404', ...(direct && { phone: 'j' }) };

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

// import bytes from 'body.glb' downloads the file, so three pages share one copy in the browser's cache.
// (In the single-file lesson the same import is the bytes themselves.)
const download = {
  name: 'download',
  setup(b) {
    b.onResolve({ filter: /\.glb$/ }, async ({ path, resolveDir, namespace }) =>
      namespace === 'download' ? undefined : { path: fileURLToPath(new URL(path, `file://${resolveDir}/`)), namespace: 'download' });
    b.onLoad({ filter: /.*/, namespace: 'download' }, ({ path }) => ({
      resolveDir: root,
      contents: `import url from ${JSON.stringify(`${path}#url`)};
        export default await fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r.arrayBuffer(); }).then((b) => new Uint8Array(b)).catch(() => null);`,
    }));
    b.onResolve({ filter: /#url$/ }, ({ path, resolveDir }) => ({ path: resolve(resolveDir, path.slice(0, -4)), namespace: 'raw' }));
    b.onLoad({ filter: /.*/, namespace: 'raw' }, async ({ path }) => ({ contents: await readFile(path), loader: 'file' }));
  },
};

const withoutServer = {
  name: 'without-server',
  setup(b) { b.onResolve({ filter: /\/server\.ts$/ }, () => ({ path: `${root}web/direct.ts` })); },
};
const define = { BASE: JSON.stringify(base), SERVER: String(!direct) };

const { metafile } = await build({
  absWorkingDir: root,
  entryPoints: [...PAGES.map((name) => `web/${name}.ts`), 'web/learn.ts', 'web/site.css', 'web/room.css', 'web/learn.css'],
  outdir: `${out}/a`,
  publicPath: `${base}/a`,
  entryNames: '[name]-[hash]', chunkNames: '[name]-[hash]', assetNames: '[name]-[hash]',
  bundle: true, minify: true, splitting: true, format: 'esm', metafile: true, target,
  loader: { '.woff2': 'file', '.webp': 'file' },
  plugins: direct ? [download, withoutServer] : [download],
  define,
  legalComments: 'none',
});

const built = {};                                            // 'web/landing.ts' -> '/a/landing-ABC.js'
for (const [path, { entryPoint }] of Object.entries(metafile.outputs)) {
  if (entryPoint) built[entryPoint] = `${base}/a/${basename(path)}`;
}
const font = `${base}/a/${(await readdir(`${out}/a`)).find((name) => name.startsWith('InstrumentSans'))}`;

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const parts = Object.fromEntries(await Promise.all((await readdir(`${root}/web/parts`)).map(async (file) =>
  [file.replace('.html', ''), (await readFile(`${root}/web/parts/${file}`, 'utf8')).trim()])));

// GitHub Pages sends no headers of ours, so there the rules are in the page. A class talks to PeerJS.
const rules = HEADERS['Content-Security-Policy'].replace("connect-src 'self'", "connect-src 'self' wss://0.peerjs.com").replace(/; frame-ancestors[^;]*/, '');
const [only, other] = direct ? ['direct', 'server'] : ['server', 'direct'];      // <!-- server --> only with a server <!-- /server -->

const addFiles = (html) => html
  .replace(new RegExp(`\\s*<!-- ${other} -->.*?<!-- /${other} -->`, 'gs'), '')
  .replace(new RegExp(`<!-- ${only} -->\\s*|\\s*<!-- /${only} -->`, 'g'), '')
  .replace(/(href|src)="\/(?!\/)/g, `$1="${base}/`)
  .replace('<meta charset="utf-8">', (tag) => (direct ? `${tag}\n<meta http-equiv="Content-Security-Policy" content="${rules}">` : tag))
  .replace(/<!-- style:(\w+) -->/g, (_, name) => `<link rel="preload" href="${font}" as="font" type="font/woff2" crossorigin>\n<link rel="stylesheet" href="${built[`web/${name}.css`]}">`)
  .replace(/<!-- script:(\w+) -->/g, (_, name) => `<script type="module" src="${built[`web/${name}.ts`]}"></script>`);

// The English words are already in the page, so it reads well before any script runs. The page itself
// changes them to French when needed.
function finish(html) {
  const words = TEXT.en;
  for (let i = 0; i < 2; i++) html = html.replace(/<!-- part:(\w+) -->/g, (_, name) => parts[name]);
  return addFiles(html)
    .replace(/(<title data-title="(\w+)">)/g, (_, tag, key) => tag + escape(words[key]))
    .replace(/data-content="(\w+)"/g, (_, key) => `content="${escape(words[key])}"`)
    .replace(/(<(\w+)[^>]*\sdata-t="(\w+)"[^>]*>)(?=<\/\2>)/g, (_, tag, __, key) => {
      if (typeof words[key] !== 'string') throw new Error(`no text called ${key}`);
      return tag + escape(words[key]);
    })
    .replace(/(<(\w+)[^>]*\sdata-html="(\w+)"[^>]*>)(?=<\/\2>)/g, (_, tag, __, key) => tag + words[key])
    .replace(/(<(\w+)[^>]*\sdata-list="(\w+)"[^>]*>)(?=<\/\2>)/g, (_, tag, __, key) => tag + words[key].map((item) => `<li>${escape(item)}</li>`).join(''));
}

for (const name of PAGES) {
  await writeFile(`${out}/${SERVED_AS[name] ?? name}.html`, finish(await readFile(`${root}/web/${name}.html`, 'utf8')));
}
// The lesson page is the lesson's own index.html, plus the parts only the website has.
const lesson = (await readFile(`${root}/index.html`, 'utf8'))
  .replace('<!-- build:style -->', '<!-- style:learn -->\n<link rel="manifest" href="/manifest.webmanifest">\n<link rel="apple-touch-icon" href="/icon-180.png">')
  .replace('<!-- build:script -->', '<!-- script:learn -->');
await writeFile(`${out}/learn.html`, addFiles(lesson));

await cp(`${root}/web/public`, out, { recursive: true });
await cp(`${root}/dist/index.html`, `${out}/be-the-heart.html`);
await writeFile(`${out}/manifest.webmanifest`, (await readFile(`${out}/manifest.webmanifest`, 'utf8')).replaceAll('": "/', `": "${base}/`));

// --- offline: the lesson, pillow mode and the front page --------------------------------------------
const needed = new Set();
const follow = (path) => {
  if (needed.has(path)) return;
  needed.add(path);
  for (const { path: next } of metafile.outputs[path]?.imports ?? []) follow(next);
  if (metafile.outputs[path]?.cssBundle) follow(metafile.outputs[path].cssBundle);
};
const outputs = Object.keys(metafile.outputs);
const find = (entry) => outputs.find((path) => metafile.outputs[path].entryPoint === entry);
for (const entry of ['web/landing.ts', 'web/pillow.ts', 'web/learn.ts', 'web/site.css', 'web/room.css', 'web/learn.css']) follow(find(entry));
// Pictures, the font and the 3D model are not listed as imports of the page that uses them.
for (const path of outputs) if (/\.(glb|webp|woff2)$/.test(path)) needed.add(path);
const files = ['/', '/learn', '/pillow', '/manifest.webmanifest', '/icon.svg', ...[...needed].map((path) => `/a/${basename(path)}`).sort()].map((path) => base + path);
const version = createHash('sha256').update(files.join() + (await Promise.all(['index', 'learn', 'pillow'].map((n) => readFile(`${out}/${n}.html`, 'utf8')))).join()).digest('hex').slice(0, 12);
await build({
  absWorkingDir: root, entryPoints: ['web/sw.ts'], outfile: `${out}/sw.js`, bundle: true, minify: true, format: 'iife', target,
  define: { ...define, FILES: JSON.stringify(files), VERSION: JSON.stringify(version) },
});

const block = (path, headers) => `${path}\n${Object.entries(headers).map(([name, value]) => `  ${name}: ${value}\n`).join('')}`;
if (direct) await writeFile(`${out}/.nojekyll`, '');          // GitHub should serve the files as they are
else await writeFile(`${out}/_headers`, [
  block('/*', HEADERS),
  block('/a/*', { 'Cache-Control': 'public, max-age=31536000, immutable' }),
  // The single file carries its own scripts and styles inside, so it is only offered as a download.
  `/be-the-heart\n  ! Content-Security-Policy\n  Content-Security-Policy: default-src 'none'; sandbox\n  Content-Disposition: attachment; filename="be-the-heart.html"\n`,
].join('\n'));

// Into place, file by file: a server that is running or starting must never see an empty folder.
// Pages come last, so they never point to a file that is not there yet.
const site = `${root}/dist/${folder}`;
const list = async (folder) => (await readdir(folder, { recursive: true, withFileTypes: true }).catch(() => []))
  .filter((entry) => entry.isFile()).map((entry) => relative(folder, `${entry.parentPath}/${entry.name}`));
const fresh = (await list(out)).sort((one, two) => one.endsWith('.html') - two.endsWith('.html'));
for (const file of fresh) {
  await mkdir(dirname(`${site}/${file}`), { recursive: true });
  await rename(`${out}/${file}`, `${site}/${file}`);
}
for (const file of await list(site)) if (!fresh.includes(file)) await rm(`${site}/${file}`, { force: true });
await rm(out, { recursive: true, force: true });

let total = 0;
for (const file of files.slice(3)) total += (await stat(site + file.slice(base.length))).size;
console.log(`dist/${folder}  ${PAGES.length + 1} pages, ${(total / 1e6).toFixed(1)} MB kept for offline use`);
