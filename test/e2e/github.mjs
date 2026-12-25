// A stand-in for GitHub Pages and for PeerJS's public service, so the site without a server can be tested
// without the internet. Files are served by GitHub's rules: /learn is learn.html, anything unknown is
// 404.html, and no headers of ours. The service only introduces browsers to each other, as PeerServer does.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const BASE = '/be-the-heart';
const site = fileURLToPath(new URL('../../dist/pages', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.glb': 'application/octet-stream',
};
const EXPIRES = 2000;                                        // ms a message waits for someone who is not there. PeerJS: 5 s

async function file(path) {
  for (const name of path.endsWith('/') ? [`${path}index.html`] : [path, `${path}.html`]) {
    const body = await readFile(site + normalize(name)).catch(() => null);
    if (body) return { body, type: TYPES[extname(name)] ?? 'application/octet-stream' };
  }
  return null;
}

export async function startGithub() {
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://x');
    if (pathname === BASE) return response.writeHead(301, { Location: `${BASE}/` }).end();
    const found = pathname.startsWith(`${BASE}/`) && await file(pathname.slice(BASE.length));
    const { body, type } = found || await file('/404.html');
    response.writeHead(found ? 200 : 404, { 'Content-Type': type, 'Cache-Control': 'max-age=600' }).end(body);
  });

  const people = new Map();                                  // id -> { token, socket }
  const waiting = new Map();                                 // id -> messages for someone who is not there (yet)
  const seen = [];                                           // everything the service got to see
  const tell = (socket, message) => socket?.send(JSON.stringify(message));
  const service = new WebSocketServer({ server, path: `${BASE}/broker/peerjs` });
  service.on('connection', (socket, request) => {
    const { id, token } = Object.fromEntries(new URL(request.url, 'http://x').searchParams);
    if (people.has(id) && people.get(id).token !== token) {
      tell(socket, { type: 'ID-TAKEN', payload: { msg: 'ID is taken' } });
      return socket.close();
    }
    people.set(id, { token, socket });
    seen.push(id);
    socket.on('close', () => { if (people.get(id)?.socket === socket) people.delete(id); });
    socket.on('message', (raw) => {
      const message = { ...JSON.parse(raw), src: id };
      if (message.type === 'HEARTBEAT') return;
      seen.push(JSON.stringify(message));
      const other = people.get(message.dst);
      if (other) return tell(other.socket, message);
      waiting.set(message.dst, [...waiting.get(message.dst) ?? [], message]);
      setTimeout(() => {
        const left = waiting.get(message.dst) ?? [];
        if (!left.includes(message)) return;
        waiting.set(message.dst, left.filter((m) => m !== message));
        if (message.type === 'OFFER') tell(socket, { type: 'EXPIRE', src: message.dst, dst: id });
      }, EXPIRES);
    });
    tell(socket, { type: 'OPEN' });
    for (const message of waiting.get(id) ?? []) tell(socket, message);
    waiting.delete(id);
  });

  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return {
    url: `http://127.0.0.1:${server.address().port}${BASE}`,
    people, seen,
    stop: () => new Promise((done) => {
      for (const socket of service.clients) socket.terminate();
      server.close(done);
      server.closeAllConnections();
    }),
  };
}
