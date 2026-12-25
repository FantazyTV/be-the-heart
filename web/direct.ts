// Class rooms without a server, for the site on GitHub Pages. The room runs in the teacher's browser
// (desk.ts), and every phone has a direct connection to it (WebRTC). It replaces server.ts.
//
// Two browsers cannot find each other alone. PeerJS runs a public service that introduces them: the
// class screen registers under the code of its room, and a phone asks for that code. After that the
// service has nothing more to do. A STUN server tells each browser its own address on the internet.

import { Peer, type DataConnection, type PeerOptions } from 'peerjs';
import { newCode, newKey } from '../shared/names.ts';
import type { Settings } from '../shared/protocol.ts';
import { Room } from '../shared/room.ts';
import { Desk, type Line } from './desk.ts';
import { memory, query } from './lib.ts';
import type { Listener, Wire } from './link.ts';
import type { Found } from './server.ts';
import tickerFile from './ticker.js#url';

const PREFIX = 'be-the-heart-';
const PATIENCE = 15_000;                                     // ms to get connected
const INTRODUCED = 10_000;                                   // ms: then a phone says goodbye to PeerJS
const LAST_WORDS = 1500;                                     // ms for the last message to arrive before we hang up
const GONE = JSON.stringify({ t: 'no', why: 'gone' });
const TAKEN = JSON.stringify({ t: 'no', why: 'taken' });

// Tests bring their own service, on this computer only: ?broker
const TEST = ['localhost', '127.0.0.1'].includes(location.hostname) && query.has('broker');
const OPTIONS: PeerOptions = TEST
  ? { host: location.hostname, port: Number(location.port), path: `${BASE}/broker`, secure: false, config: { iceServers: [] } }
  : { config: { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] } };

// Hangs up after the last message has arrived.
function hangUp(line: DataConnection | null) {
  if (line?.open) line.close({ flush: true });
  setTimeout(() => line?.close(), LAST_WORDS);
}

// --- the teacher's side: the room itself --------------------------------------------------------------

let desk: Desk | null = null;
let peer: Peer | null = null;
let screen: Listener | null = null;                          // the class screen in this same page

export async function openRoom(settings: Settings): Promise<{ code: string; key: string }> {
  for (let i = 0; i < 5; i++) {
    const room = new Room(newCode());
    const key = newKey();
    room.configure(settings);
    try {
      await run(room, key);
      return { code: room.code, key };
    } catch (error) {
      memory.set('room', null);
      if ((error as Error).message !== 'taken') break;       // taken: another class has this code. Try the next one
    }
  }
  throw new Error('fail');
}

export function closeRoom() {
  desk?.close();                                             // tells the phones
  desk = screen = null;
  memory.set('room', null);
  const old = peer;
  peer = null;
  old?.disconnect();                                         // nobody finds the room any more
  setTimeout(() => old?.destroy(), LAST_WORDS);
}

// The page was reloaded: the room is still in this tab's memory. The phones come back by themselves.
async function wakeUp(code: string) {
  if (desk?.room.code === code) return;
  const saved = JSON.parse(memory.get('room') ?? 'null');
  if (saved?.code !== code) throw new Error('gone');
  await run(Room.load(saved.state), saved.key);
}

async function run(room: Room, key: string) {
  const { code } = room;
  const next = new Desk(room, {
    clock(tick) {
      const ticker = new Worker(tickerFile);
      ticker.onmessage = tick;
      return () => ticker.terminate();
    },
    save: (state) => memory.set('room', JSON.stringify({ code, key, state })),
  });
  peer = await register(code, key, next);
  desk = next;
  tabs.postMessage(code);
}

// Registers the room with PeerJS and lets phones in. The key proves that the code is ours, so a reloaded
// page gets it back at once.
const register = (code: string, key: string, at: Desk) => new Promise<Peer>((done, fail) => {
  const me = new Peer(PREFIX + code, { ...OPTIONS, token: key });
  let known = false;
  let tries = 0;
  const stop = (why: string) => {
    clearTimeout(timer);
    me.destroy();
    fail(new Error(why));
  };
  const timer = setTimeout(() => stop('blocked'), PATIENCE);
  me.on('open', () => {
    clearTimeout(timer);
    known = true;
    tries = 0;
    done(me);
  });
  me.on('error', ({ type }) => { if (!known) stop(type === 'unavailable-id' ? 'taken' : 'blocked'); });
  // The internet dropped. Phones that are in the room stay in it. This is for the ones still to come.
  me.on('disconnected', () => {
    if (known) setTimeout(() => { if (me.disconnected && me === peer) me.reconnect(); }, Math.min(15_000, 500 * 2 ** tries++));
  });
  me.on('connection', (phone) => {
    const line: Line = { send: (text) => phone.send(text), close: () => hangUp(phone) };
    phone.on('open', () => at.open(line));
    phone.on('data', (data) => at.hear(line, data));
    phone.on('close', () => at.gone(line));
  });
});

// The same room in a second tab, for example after "Duplicate tab": the newest one has it.
const tabs = new BroadcastChannel('be-the-heart');
tabs.onmessage = ({ data }) => {
  if (desk?.room.code !== data) return;
  peer?.destroy();                                           // the phones go to the new one
  peer = desk = null;
  screen?.message(TAKEN);
};

// --- a phone's side: one call to the class screen -------------------------------------------------------

let known = false;                                           // we have been in this room
let missing = 0;                                             // since when nobody answers to its code, ms

class Call implements Wire {
  readonly code: string;
  readonly found: Promise<Found>;
  open = false;
  over = false;
  on: Listener | null = null;
  private line: DataConnection | null = null;
  private end: (why: Found) => void = () => {};

  constructor(code: string) {
    this.code = code;
    this.found = new Promise((answer) => {
      const me = new Peer(newKey(), OPTIONS);
      this.end = (why) => {
        if (this.over) return;
        this.over = true;
        this.open = false;
        clearTimeout(timer);
        answer(why);
        me.destroy();
        if (why === 'gone' && this.givenUp()) this.on?.message(GONE);
        else this.on?.close();
      };
      const timer = setTimeout(() => this.end('blocked'), PATIENCE);
      me.on('error', ({ type }) => { if (!this.open) this.end(type === 'peer-unavailable' ? 'gone' : 'blocked'); });
      me.on('open', () => {
        const line = me.connect(PREFIX + code, { reliable: true });
        this.line = line;
        line.on('open', () => {
          clearTimeout(timer);
          this.open = known = true;
          missing = 0;
          answer('open');
          setTimeout(() => me.disconnect(), INTRODUCED);
          this.on?.open();
        });
        line.on('data', (data) => this.on?.message(String(data)));
        line.on('error', () => { if (!this.open) this.end('blocked'); });
        line.on('close', () => this.end('blocked'));
      });
    });
  }

  send(text: string) { if (this.open) this.line?.send(text); }

  close() {
    if (this.open) hangUp(this.line);
    else this.end('blocked');
  }

  cut() { this.line?.close(); }

  // The teacher may only be reloading the page, so do not give up at the first try.
  private givenUp() {
    missing ||= performance.now();
    return performance.now() - missing > (known ? 180_000 : 10_000);
  }
}

let call: Call | null = null;

// Calls the class screen already, before we know the name. dial() goes on with the same call.
export function findRoom(code: string): Promise<Found> {
  call?.close();
  call = new Call(code);
  return call.found;
}

export function dial(code: string, host: boolean, on: Listener): Wire {
  if (host) return ownScreen(code, on);
  if (call?.code !== code || call.over || call.on) call = new Call(code);
  call.on = on;
  if (call.open) queueMicrotask(on.open);
  return call;
}

// The class screen talks to the room in its own page the way it would talk to a server.
function ownScreen(code: string, on: Listener): Wire {
  const line: Line = { send: on.message, close: () => {} };
  wakeUp(code).then(() => {
    screen = on;
    desk!.open(line, true);
    on.open();
  }, (error: Error) => (error.message === 'gone' ? on.message(GONE) : on.close()));
  return { send: (text) => desk?.hear(line, text), close: () => desk?.gone(line) };
}

// Leaving or reloading: tell the other side at once. It would notice by itself, but only much later.
addEventListener('pagehide', () => {
  desk?.save();
  peer?.destroy();
  call?.cut();
});
addEventListener('pageshow', ({ persisted }) => { if (persisted) location.reload(); });
