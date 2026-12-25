// Class rooms on our own server (worker/): how a page opens one, finds one and talks to it.
// The site for GitHub Pages has no server. It is built with direct.ts in place of this file.

import type { Settings } from '../shared/protocol.ts';
import type { Listener, Wire } from './link.ts';

export type Found = 'open' | 'gone' | 'fast' | 'blocked';    // blocked: we got no answer at all

// Opens a room. Fails with 'fast' when someone opened too many.
export async function openRoom(settings: Settings): Promise<{ code: string; key: string }> {
  const reply = await fetch('/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(settings) });
  if (!reply.ok) throw new Error(reply.status === 429 ? 'fast' : 'fail');
  return reply.json();
}

export function closeRoom() { /* the server closes a room that nobody uses */ }

export async function findRoom(code: string): Promise<Found> {
  const reply = await fetch(`/api/rooms/${code}`).catch(() => null);
  if (reply?.ok) return 'open';
  return reply?.status === 404 ? 'gone' : reply?.status === 429 ? 'fast' : 'blocked';
}

export function dial(code: string, _host: boolean, on: Listener): Wire {
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms/${code}/live`);
  socket.onopen = on.open;
  socket.onmessage = ({ data }) => on.message(data);
  socket.onclose = on.close;
  return {
    send(text) { if (socket.readyState === WebSocket.OPEN) socket.send(text); },
    close: () => socket.close(1000),
  };
}
