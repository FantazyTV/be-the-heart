// The desk of a class room that runs in the teacher's own browser: who is connected, and what they may
// say. It follows the same rules as worker/room.ts. The rules of the game are in shared/room.ts.
// No network in here: direct.ts brings the connections, and the tests bring pretend ones.

import { readMessage, type ClientMessage, type Refusal, type ServerMessage } from '../shared/protocol.ts';
import type { Room } from '../shared/room.ts';

const TICK = 50;                                             // ms
const SAVE_EVERY = 5000;                                     // ms, while the class plays
const SILENT = 14_000;                                       // ms: a phone that says nothing this long is gone
const STRANGER = 120_000;                                    // ms to say who you are: a phone connects first, then asks for a name
const MOST_GUESTS = 100;

// One connection. close() must let the last message arrive first.
export interface Line { send(text: string): void; close(): void }

interface Guest {
  role: 'new' | 'host' | 'seat';
  id: number;                                                // the seat
  own: boolean;                                              // the class screen itself. Nobody else can be the teacher
  since: number;
  heard: number;
  left: number;                                              // how many messages it may still send right now
}

interface Outside {
  clock(tick: () => void): () => void;                       // calls tick every 50 ms, gives back a way to stop it
  save(state: string): void;
}

export class Desk {
  readonly room: Room;
  private readonly outside: Outside;
  private readonly guests = new Map<Line, Guest>();
  private stop: (() => void) | null = null;                  // stops the clock. null: it is not running
  private later: ReturnType<typeof setTimeout> | null = null;
  private saved = 0;
  private ticks = 0;

  constructor(room: Room, outside: Outside) {
    this.room = room;
    this.outside = outside;
    room.news();                                             // whoever comes in gets the whole view
    this.save();
  }

  // --- connections -----------------------------------------------------------------------------------

  open(line: Line, own = false) {
    const now = Date.now();
    for (const [other, guest] of this.guests) if (guest.role === 'new' && now - guest.since > STRANGER) this.hangUp(other);
    if (this.guests.size >= MOST_GUESTS) return line.close();
    this.guests.set(line, { role: 'new', id: 0, own, since: now, heard: now, left: 30 });
  }

  hear(line: Line, raw: unknown) {
    const guest = this.guests.get(line);
    if (!guest) return;
    const now = Date.now();
    // At most 12 messages a second for long, and 30 at once. A person presses twice a second.
    guest.left = Math.min(30, guest.left + ((now - guest.heard) / 1000) * 12) - 1;
    guest.heard = now;
    if (guest.left < 0) return this.refuse(line, 'fast');
    if (raw === 'ping') return line.send('pong');
    const message = readMessage(raw);
    if (!message) return;                                    // not something our pages send
    if (guest.role === 'new') this.welcome(line, guest, message, now);
    else if (guest.role === 'seat') this.fromPhone(line, guest, message, now);
    else this.fromTeacher(message, now);
    this.soon();
  }

  // The connection broke. The seat is kept, unless the same phone is already back on a new connection.
  gone(line: Line) {
    const guest = this.guests.get(line);
    this.guests.delete(line);
    if (guest?.role !== 'seat' || this.lines('seat', guest.id).length) return;
    this.room.drop(guest.id, Date.now());
    this.soon();
  }

  // The teacher closes the room.
  close() {
    for (const [line, guest] of this.guests) if (!guest.own) this.refuse(line, 'gone');
    this.guests.clear();
    this.stop?.();
    this.stop = null;
    if (this.later !== null) clearTimeout(this.later);
  }

  save() {
    this.saved = Date.now();
    this.outside.save(this.room.save());
  }

  private welcome(line: Line, guest: Guest, message: ClientMessage, now: number) {
    if (message.t === 'host') {
      if (!guest.own) return this.refuse(line, 'key');
      guest.role = 'host';
      this.send(line, this.room.view());
    } else if (message.t === 'join') {
      const player = (message.key && this.room.rejoin(message.key)) || this.room.join(message.name, message.lang, now);
      if (!player) return this.refuse(line, 'full');
      for (const other of this.lines('seat', player.id)) this.refuse(other, 'taken');       // the same seat in another tab
      guest.role = 'seat';
      guest.id = player.id;
      this.send(line, { t: 'you', id: player.id, key: player.key, name: player.name });
      this.save();
    } else return;
    if (this.room.results) this.send(line, { t: 'results', results: this.room.results });
  }

  private fromPhone(line: Line, guest: Guest, message: ClientMessage, now: number) {
    if (message.t === 'press') this.room.press(guest.id, message.at, now);
    else if (message.t === 'leave') {
      this.room.remove(guest.id, now);
      this.hangUp(line);
      this.save();
    }
  }

  private fromTeacher(message: ClientMessage, now: number) {
    const { room } = this;
    switch (message.t) {
      case 'set': room.configure(message.settings); break;
      case 'start': room.begin(now); break;
      case 'pause': room.pause(); break;
      case 'resume': room.resume(now); break;
      case 'pass': room.pass(now); break;
      case 'end': room.finish(); break;
      case 'again': room.again(); break;
      case 'kick':
        for (const line of this.lines('seat', message.id)) this.refuse(line, 'kicked');
        room.remove(message.id, now);
        break;
      default: return;
    }
    this.save();
  }

  // --- the clock ----------------------------------------------------------------------------------------

  private tick() {
    const now = Date.now();
    this.room.tick(now);
    if (++this.ticks % 20 === 0) this.findSilent(now);
    this.flush();
    if (!this.stop) return;                                  // the round has just ended or paused
    this.tell(this.room.now());
    if (now - this.saved > SAVE_EVERY) this.save();
  }

  // A phone says "ping" every few seconds. One that stopped has lost its connection without telling us.
  private findSilent(now: number) {
    for (const [line, guest] of this.guests) {
      if (guest.role !== 'seat' || now - guest.heard < SILENT) continue;
      this.gone(line);
      line.close();
    }
  }

  // Sends the news in a moment, so forty people who join at once cause a few messages and not 40 x 40.
  // While the class plays, the next tick does it.
  private soon() {
    if (this.stop || this.later !== null) return;
    this.later = setTimeout(() => {
      this.later = null;
      this.flush();
    }, TICK);
  }

  // Sends the news to everyone, and starts or stops the clock to match.
  private flush() {
    const news = this.room.news();
    for (const message of news) this.tell(message);
    if (news.some((message) => message.t === 'results')) this.save();
    const playing = this.room.phase === 'count' || this.room.phase === 'play';
    if (playing && !this.stop) this.stop = this.outside.clock(() => this.tick());
    if (!playing && this.stop) {
      this.stop();
      this.stop = null;
    }
  }

  // --- small helpers ------------------------------------------------------------------------------------

  private lines(role: Guest['role'], id: number) {
    return [...this.guests].filter(([, guest]) => guest.role === role && guest.id === id).map(([line]) => line);
  }

  private send(line: Line, message: ServerMessage) {
    line.send(JSON.stringify(message));
  }

  private tell(message: ServerMessage) {
    const text = JSON.stringify(message);
    for (const [line, guest] of this.guests) if (guest.role !== 'new') line.send(text);
  }

  private refuse(line: Line, why: Refusal) {
    this.send(line, { t: 'no', why });
    this.hangUp(line);
  }

  private hangUp(line: Line) {
    this.guests.delete(line);
    line.close();
  }
}
