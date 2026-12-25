// The server. It hands out the website, opens class rooms, and keeps anonymous study answers.
//
//   POST /api/rooms              open a room               -> { code, key }
//   GET  /api/rooms/CODE         does this room exist?     -> { phase, people } or 404
//   GET  /api/rooms/CODE/live    the WebSocket of a room
//   POST /api/answers            one anonymous study answer
//   GET  /api/evidence           the summary   (.csv: every answer)
//   GET  /j  /j/CODE             the phone page

import { readCode, newCode } from '../shared/names.ts';
import { readSettings, DEFAULTS } from '../shared/protocol.ts';
import { readAnswer } from '../shared/study.ts';
import { HEADERS } from './headers.ts';
import type { RoomObject } from './room.ts';
import type { StudyObject } from './study.ts';

export { RoomObject } from './room.ts';
export { StudyObject } from './study.ts';

export interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace<RoomObject>;
  STUDY: DurableObjectNamespace<StudyObject>;
  NEW_ROOMS: RateLimit;
  JOINS: RateLimit;
  ANSWERS: RateLimit;
  ROOM_IDLE_MINUTES: string;                                 // a room nobody uses closes after this long
}

const MAX_BODY = 1000;                                       // characters

const reply = (value: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(value, { status, headers: { ...HEADERS, 'Cache-Control': 'no-store', ...headers } });
const refuse = (why: string, status: number) => reply({ error: why }, status);

// Only used to count requests. It is never stored or logged.
const caller = (request: Request) => request.headers.get('CF-Connecting-IP') ?? 'local';

// Pages on other websites may not use our API.
function fromOurPage(request: Request) {
  const origin = request.headers.get('Origin');
  return origin !== null && URL.canParse(origin) && new URL(origin).host === new URL(request.url).host;
}

async function readBody(request: Request): Promise<unknown> {
  if (Number(request.headers.get('Content-Length') ?? MAX_BODY + 1) > MAX_BODY) return undefined;
  try {
    const text = await request.text();
    return text.length > MAX_BODY ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function openRoom(request: Request, env: Env) {
  if (!(await env.NEW_ROOMS.limit({ key: caller(request) })).success) return refuse('fast', 429);
  const settings = readSettings(await readBody(request)) ?? DEFAULTS;
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    const key = await env.ROOMS.getByName(code).open(code, settings);
    if (key) return reply({ code, key }, 201);
  }
  return refuse('busy', 503);
}

async function room(request: Request, env: Env, typed: string, live: boolean) {
  const code = readCode(typed);
  if (!code) return refuse('gone', 404);
  if (!(await env.JOINS.limit({ key: caller(request) })).success) return refuse('fast', 429);
  const object = env.ROOMS.getByName(code);
  if (!live) {
    const found = await object.look();
    return found ? reply(found) : refuse('gone', 404);
  }
  if (request.headers.get('Upgrade') !== 'websocket') return refuse('websocket', 426);
  if (!fromOurPage(request)) return refuse('origin', 403);
  return object.fetch(request);
}

async function study(request: Request, env: Env) {
  if (!fromOurPage(request)) return refuse('origin', 403);
  if (!(await env.ANSWERS.limit({ key: caller(request) })).success) return refuse('fast', 429);
  const answer = readAnswer(await readBody(request));
  if (!answer) return refuse('answer', 400);
  return (await env.STUDY.getByName('all').add(answer)) ? reply({ saved: true }, 201) : refuse('full', 503);
}

async function phonePage(request: Request, env: Env) {
  const page = await env.ASSETS.fetch(new URL('/phone', request.url));
  const headers = new Headers(page.headers);
  for (const [name, value] of Object.entries(HEADERS)) headers.set(name, value);
  headers.set('Cache-Control', 'no-cache');
  headers.delete('ETag');
  return new Response(page.body, { status: page.status, headers });
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const [, top, second, third, fourth, ...more] = pathname.split('/');
    if (top === 'j') return request.method === 'GET' || request.method === 'HEAD' ? phonePage(request, env) : refuse('method', 405);
    if (top !== 'api') return env.ASSETS.fetch(request);
    if (more.length) return refuse('nothing here', 404);

    const get = request.method === 'GET';
    const post = request.method === 'POST';
    if (second === 'rooms' && !third) {
      if (!post) return refuse('method', 405);
      return fromOurPage(request) ? openRoom(request, env) : refuse('origin', 403);
    }
    if (second === 'rooms' && get && (!fourth || fourth === 'live')) return room(request, env, third, fourth === 'live');
    if (second === 'answers' && !third) return post ? study(request, env) : refuse('method', 405);
    if (second === 'evidence' && !third && get) {
      return reply(await env.STUDY.getByName('all').summary(), 200, { 'Cache-Control': 'public, max-age=5' });
    }
    if (second === 'evidence.csv' && !third && get) {
      return new Response(await env.STUDY.getByName('all').csv(), {
        headers: { ...HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="be-the-heart-answers.csv"', 'Cache-Control': 'no-store' },
      });
    }
    return refuse('nothing here', 404);
  },
} satisfies ExportedHandler<Env>;
