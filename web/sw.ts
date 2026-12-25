// The offline worker. It keeps the lesson, pillow mode and the front page, so they open without internet.
// The class needs a connection, so it is never kept.

declare const FILES: string[];                               // filled in by tools/site.mjs
declare const VERSION: string;

const worker = self as unknown as {
  addEventListener(type: string, listener: (event: any) => void): void;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
};
const CACHE = `be-the-heart-${VERSION}`;

worker.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(FILES.map((url) => new Request(url, { cache: 'no-cache' }))))
    .then(() => worker.skipWaiting()));
});

worker.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
    .then(() => worker.clients.claim()));
});

async function answer(request: Request, page: boolean) {
  const url = new URL(request.url);
  const kept = await caches.match(page ? url.pathname : request, { ignoreSearch: page });
  if (url.pathname.startsWith(`${BASE}/a/`) && kept) return kept;   // these names change when the content changes
  try {
    // A page: the newest one, but do not wait long on a bad connection.
    return await fetch(request, page && kept ? { signal: AbortSignal.timeout(3000) } : {});
  } catch (error) {
    if (kept) return kept;
    throw error;
  }
}

worker.addEventListener('fetch', (event) => {
  const { request } = event as { request: Request };
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (/^\/(api|j|class|evidence)(\/|$|\.)/.test(url.pathname.slice(BASE.length))) return;
  event.respondWith(answer(request, request.mode === 'navigate'));
});
