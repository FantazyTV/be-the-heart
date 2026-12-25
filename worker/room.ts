// One class room: a Durable Object with the WebSockets of the class screen and up to 40 phones.
// The rules are in shared/room.ts. This file does the network, the clock, saving and cleaning up.
//
// While nobody plays there is no timer, so Cloudflare can put the room to sleep without closing the
// connections. The room is saved in the object's own SQLite database and read back when it wakes up.

import { DurableObject } from 'cloudflare:workers';
import { isKey, newKey } from '../shared/names.ts';
import { readMessage, type ClientMessage, type Refusal, type ServerMessage, type Settings } from '../shared/protocol.ts';
import { Room } from '../shared/room.ts';
import type { Env } from './index.ts';

const TICK = 50;                                             // ms between two steps of the model
const SAVE_EVERY = 5000;                                     // ms, while the class plays
const LONGEST = 12 * 60 * 60 * 1000;                         // ms: no room lives longer than this
const SILENT = 14_000;                                       // ms: a phone that says nothing this long is gone
const STRANGER = 15_000;                                     // ms to say who you are
const MOST_SOCKETS = 100;

// Kept with each WebSocket, also while the room sleeps.
interface Tag { role: 'new' | 'host' | 'seat'; id: number; since: number }

const WHY_CLOSED = { kicked: 4001, gone: 4004, full: 4003, key: 4005, taken: 4006, fast: 4008 } satisfies Record<Refusal, number>;

export class RoomObject extends DurableObject<Env> {
  private readonly idle: number;                             // ms: a room nobody uses closes after this long
  private room: Room | null = null;
  private hostKey = '';
  private opened = 0;
  private used = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private later: ReturnType<typeof setTimeout> | null = null;
  private saved = 0;
  private ticks = 0;
  private budgets = new WeakMap<WebSocket, { left: number; at: number }>();
  private heard = new WeakMap<WebSocket, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.idle = (Number(env.ROOM_IDLE_MINUTES) || 120) * 60_000;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));       // answered without waking up
    this.load();
  }

  // --- called by the Worker ------------------------------------------------------------------------

  // Returns the key of the class screen, or null when this code is in use.
  async open(code: string, settings: Settings): Promise<string | null> {
    if (this.room) return null;
    this.room = new Room(code);
    this.room.configure(settings);
    this.room.news();
    this.hostKey = newKey();
    this.opened = this.used = Date.now();
    this.save();
    await this.ctx.storage.setAlarm(this.opened + this.idle);
    return this.hostKey;
  }

  look() {
    return this.room && { phase: this.room.phase, people: this.room.players.length };
  }

  async fetch(): Promise<Response> {
    if (!this.room) return new Response(null, { status: 404 });
    const now = Date.now();
    const sockets = this.ctx.getWebSockets();
    for (const socket of sockets) {
      const tag = this.tag(socket);
      if (tag.role === 'new' && now - tag.since > STRANGER) socket.close(4000, 'nobody');
    }
    if (sockets.length >= MOST_SOCKETS) return new Response(null, { status: 503 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ role: 'new', id: 0, since: now } satisfies Tag);
    return new Response(null, { status: 101, webSocket: client });
  }

  // --- WebSockets ----------------------------------------------------------------------------------

  webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer) {
    const now = Date.now();
    const room = this.room;
    if (!room) return this.refuse(socket, 'gone');
    if (!this.allowed(socket, now)) return this.refuse(socket, 'fast');
    const message = readMessage(raw);
    if (!message) return;                                    // not something our pages send
    this.used = now;
    this.heard.set(socket, now);
    const tag = this.tag(socket);
    if (tag.role === 'new') this.welcome(socket, message, now);
    else if (tag.role === 'seat') this.fromPhone(socket, tag, message, now);
    else this.fromTeacher(message, now);
    this.soon();
  }

  webSocketClose(socket: WebSocket, code: number) {
    // Answer the closing handshake. Codes that only a browser may invent cannot be sent back.
    try {
      socket.close(code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code) ? code : 1000);
    } catch { /* it is already closed */ }
    this.lost(socket);
  }

  webSocketError(socket: WebSocket) {
    this.lost(socket);
  }

  private welcome(socket: WebSocket, message: ClientMessage, now: number) {
    const room = this.room!;
    if (message.t === 'host') {
      if (message.key !== this.hostKey) return this.refuse(socket, 'key');
      for (const other of this.sockets('host')) this.refuse(other, 'taken');               // one class screen at a time
      this.setTag(socket, { role: 'host', id: 0, since: now });
      this.send(socket, room.view());
      if (room.results) this.send(socket, { t: 'results', results: room.results });
    } else if (message.t === 'join') {
      const player = (message.key && room.rejoin(message.key)) || room.join(message.name, message.lang, now);
      if (!player) return this.refuse(socket, 'full');
      for (const other of this.sockets('seat', player.id)) this.refuse(other, 'taken');    // the same seat in another tab
      this.setTag(socket, { role: 'seat', id: player.id, since: now });
      this.send(socket, { t: 'you', id: player.id, key: player.key, name: player.name });
      if (room.results) this.send(socket, { t: 'results', results: room.results });
      this.save();
    }
  }

  private fromPhone(socket: WebSocket, tag: Tag, message: ClientMessage, now: number) {
    const room = this.room!;
    if (message.t === 'press') room.press(tag.id, message.at, now);
    else if (message.t === 'leave') {
      room.remove(tag.id, now);
      this.setTag(socket, { ...tag, role: 'new', id: 0 });
      socket.close(1000, 'left');
      this.save();
    }
  }

  private fromTeacher(message: ClientMessage, now: number) {
    const room = this.room!;
    switch (message.t) {
      case 'set': room.configure(message.settings); break;
      case 'start': room.begin(now); break;
      case 'pause': room.pause(); break;
      case 'resume': room.resume(now); break;
      case 'pass': room.pass(now); break;
      case 'end': room.finish(); break;
      case 'again': room.again(); break;
      case 'kick':
        for (const socket of this.sockets('seat', message.id)) this.refuse(socket, 'kicked');
        room.remove(message.id, now);
        break;
      default: return;
    }
    this.save();
  }

  private lost(socket: WebSocket) {
    const tag = this.tag(socket);
    if (tag.role !== 'seat' || !this.room) return;
    if (this.sockets('seat', tag.id).some((other) => other !== socket)) return;            // already back on a new connection
    this.room.drop(tag.id, Date.now());
    this.soon();
  }

  // --- the clock -----------------------------------------------------------------------------------

  private run() {
    const playing = this.room && (this.room.phase === 'count' || this.room.phase === 'play');
    if (playing && this.timer === null) this.timer = setInterval(() => this.tick(), TICK);
    if (!playing && this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private tick() {
    const room = this.room;
    if (!room) return this.run();
    const now = Date.now();
    room.tick(now);
    this.ticks++;
    if (this.ticks % 20 === 0) this.findSilent(now);
    this.flush();
    if (this.timer === null) return;                         // the round has just ended or paused
    const text = JSON.stringify(room.now());
    for (const socket of this.sockets()) this.sendText(socket, text);
    if (now - this.saved > SAVE_EVERY) this.save();
  }

  // Phones say "ping" every few seconds. One that stopped has lost its connection without telling us.
  private findSilent(now: number) {
    for (const socket of this.sockets('seat')) {
      const last = Math.max(this.tag(socket).since, this.heard.get(socket) ?? 0,
        this.ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0);
      if (now - last < SILENT) continue;
      this.lost(socket);
      socket.close(4000, 'silent');
    }
  }

  // Sends the news in a moment, so forty people who join at once cause a few messages and not 40 x 40.
  // While the class plays, the next tick does it.
  private soon() {
    if (this.timer !== null || this.later !== null) return;
    this.later = setTimeout(() => {
      this.later = null;
      this.flush();
    }, TICK);
  }

  // Sends the news to everyone, and starts or stops the clock to match.
  private flush() {
    if (!this.room) return;
    const news = this.room.news();
    if (news.length) {
      const sockets = this.sockets();
      for (const message of news) {
        const text = JSON.stringify(message);
        for (const socket of sockets) this.sendText(socket, text);
      }
      if (news.some((m) => m.t === 'results')) this.save();
    }
    this.run();
  }

  // --- small helpers -------------------------------------------------------------------------------

  private tag(socket: WebSocket) {
    return socket.deserializeAttachment() as Tag;
  }

  private setTag(socket: WebSocket, tag: Tag) {
    socket.serializeAttachment(tag);
  }

  // Everyone who has said who they are, or only one kind of them.
  private sockets(role?: Tag['role'], id?: number) {
    return this.ctx.getWebSockets().filter((socket) => {
      if (socket.readyState !== WebSocket.OPEN) return false;
      const tag = this.tag(socket);
      return role ? tag.role === role && (id === undefined || tag.id === id) : tag.role !== 'new';
    });
  }

  private send(socket: WebSocket, message: ServerMessage) {
    this.sendText(socket, JSON.stringify(message));
  }

  private sendText(socket: WebSocket, text: string) {
    try {
      socket.send(text);
    } catch { /* it closed a moment ago; webSocketClose will hear about it */ }
  }

  private refuse(socket: WebSocket, why: Refusal) {
    this.send(socket, { t: 'no', why });
    this.setTag(socket, { role: 'new', id: 0, since: 0 });
    socket.close(WHY_CLOSED[why], why);
  }

  // At most 12 messages a second for long, and 30 at once. A person presses twice a second.
  private allowed(socket: WebSocket, now: number) {
    const budget = this.budgets.get(socket) ?? { left: 30, at: now };
    budget.left = Math.min(30, budget.left + ((now - budget.at) / 1000) * 12) - 1;
    budget.at = now;
    this.budgets.set(socket, budget);
    return budget.left >= 0;
  }

  // --- saving and closing --------------------------------------------------------------------------

  private save() {
    if (!this.room) return;
    this.saved = Date.now();
    const sql = this.ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY, host_key TEXT, opened INTEGER, used INTEGER, state TEXT)');
    sql.exec('INSERT OR REPLACE INTO room VALUES (1, ?, ?, ?, ?)', this.hostKey, this.opened, this.used, this.room.save());
  }

  private load() {
    const sql = this.ctx.storage.sql;
    const exists = sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'room'").toArray().length;
    const row = exists && sql.exec<{ host_key: string; opened: number; used: number; state: string }>('SELECT * FROM room').toArray()[0];
    if (!row || !isKey(row.host_key)) return;
    this.room = Room.load(row.state);
    this.hostKey = row.host_key;
    this.opened = row.opened;
    this.used = row.used;
    for (const socket of this.sockets('seat')) {
      const player = this.room.find(this.tag(socket).id);
      if (player) player.on = true;                          // it stayed connected while the room slept
    }
    this.room.news();
  }

  // Closes the room when nobody used it for a while, and forgets everything about it.
  async alarm() {
    const now = Date.now();
    const end = Math.min(this.used + this.idle, this.opened + LONGEST);
    if (this.room && now < end) {
      this.save();
      await this.ctx.storage.setAlarm(end);
      return;
    }
    for (const socket of this.ctx.getWebSockets()) this.refuse(socket, 'gone');
    this.room = null;
    this.run();
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}
