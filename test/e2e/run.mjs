// Runs the browser tests, a few at a time. Each has its own server and its own Chrome with up to six
// pages, about 3 GB of memory, so how many run together depends on how much memory is free.
//   npm run e2e              all      npm run e2e relay     only files or names with "relay" in them
//   OUT=/folder CHROME=/path JOBS=1 npm run e2e
import { spawn } from 'node:child_process';
import { freemem } from 'node:os';
import { fileURLToPath } from 'node:url';
import { OUT } from './kit.mjs';

const JOBS = [['relay'], ['together'], ['api'], ['pages', 'front page'], ['pages', 'pillow'], ['pages', 'results'],
  ['direct', 'no server'], ['direct', 'second tab'], ['direct', 'nothing that']];
const only = process.argv[2];
const queue = JOBS.filter((job) => !only || job.some((word) => word.includes(only)));
let failed = 0;
const from = performance.now();
const together = Number(process.env.JOBS) || (freemem() > 12e9 ? 2 : 1);
await Promise.all(Array.from({ length: together }, async () => {
  for (let job = queue.shift(); job; job = queue.shift()) {
    const [file, ...args] = job;
    const child = spawn(process.execPath, [fileURLToPath(new URL(`${file}.mjs`, import.meta.url)), ...args], { stdio: 'inherit' });
    const code = await new Promise((done) => child.on('exit', done));
    if (code) failed++;
  }
}));
console.log(`${failed ? `${failed} failed` : 'all passed'} in ${((performance.now() - from) / 1000).toFixed(0)} s, ${together} at a time. Pictures: ${OUT}`);
process.exit(failed ? 1 : 0);
