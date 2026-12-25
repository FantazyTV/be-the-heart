// Starts the real server on this computer (wrangler dev, no internet, no account) for tests and tools.
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

// Stop what we started, also when we are stopped ourselves with Ctrl+C.
const running = new Map();                                   // child -> its storage, or null when we must keep it
const kill = (child) => { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* it has already ended */ } };
process.on('exit', () => {
  for (const [child, store] of running) {
    kill(child);
    if (store) rmSync(store, { recursive: true, force: true });
  }
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));

export const freePort = () => new Promise((resolve) => {
  const server = createServer().listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => resolve(port));
  });
});

// Each server gets its own empty storage, so tests never see each other's rooms or answers.
// store: keep using this folder, as after a restart. vars: { NAME: value } to change a setting.
export async function startServer({ port, quiet = true, store, vars = {} } = {}) {
  port ??= await freePort();
  const keep = Boolean(store);
  store ??= await mkdtemp(join(tmpdir(), 'be-the-heart-'));
  const child = spawn(process.execPath, [
    'node_modules/wrangler/bin/wrangler.js', 'dev', '--port', String(port), '--ip', '127.0.0.1', '--inspector-port', String(await freePort()),
    '--persist-to', store, '--log-level', 'warn', '--show-interactive-dev-session=false',
    ...Object.entries(vars).flatMap(([name, value]) => ['--var', `${name}:${value}`]),
  ], { cwd: root, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true', CI: '1' } });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => { log += data; if (!quiet) process.stderr.write(data); });
  const url = `http://127.0.0.1:${port}`;
  running.set(child, keep ? null : store);
  const stop = async () => {
    running.delete(child);
    kill(child);
    await new Promise((done) => (child.exitCode !== null || child.signalCode ? done() : child.once('exit', done)));
    if (!keep) await rm(store, { recursive: true, force: true });
  };
  for (let i = 0; ; i++) {
    if (child.exitCode !== null) throw new Error(`wrangler stopped:\n${log}`);
    const up = await fetch(`${url}/api/evidence`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
    if (up) break;
    if (i > 150) { await stop(); throw new Error(`wrangler did not start:\n${log}`); }
    await new Promise((r) => setTimeout(r, 200));
  }
  return { url, stop, log: () => log };
}
