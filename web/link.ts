// The connection to a class room. It comes back by itself when the network drops.
// In ?manual there is no network: a script hands over the messages one by one.

import type { ClientMessage, Refusal, ServerMessage } from '../shared/protocol.ts';
import { MANUAL } from './lib.ts';
import { dial } from './server.ts';                          // on GitHub Pages: direct.ts

const PING = 4000;                                           // ms: tells the server we are still here
const SILENT = 10_000;                                       // ms without an answer: the connection is dead
const FINAL: Refusal[] = ['full', 'gone', 'kicked', 'key', 'taken'];

interface Handlers {
  hello(): ClientMessage;                                    // who we are, sent first on every connection
  message(message: ServerMessage): void;
  status(connected: boolean): void;
}

// One connection, whatever it is made of. See server.ts and direct.ts.
export interface Wire { send(text: string): void; close(): void }
export interface Listener { open(): void; message(text: string): void; close(): void }

export class Link {
  sent: ClientMessage[] = [];                                // only filled in ?manual
  private wire: Wire | null = null;
  private open = false;
  private tries = 0;
  private closed = false;
  private heard = 0;
  private timer = 0;
  private readonly code: string;
  private readonly on: Handlers;

  constructor(code: string, on: Handlers) {
    this.code = code;
    this.on = on;
    if (MANUAL) return;
    this.connect();
    setInterval(() => this.check(), PING);
    addEventListener('online', () => this.hurry());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.hurry(); });
  }

  send(message: ClientMessage) {
    if (MANUAL) this.sent.push(message);
    else if (this.open) this.wire?.send(JSON.stringify(message));
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    this.wire?.close();
  }

  private connect() {
    if (this.closed) return;
    const hello = this.on.hello();
    this.heard = performance.now();
    const wire = dial(this.code, hello.t === 'host', {
      open: () => {
        if (wire !== this.wire) return;
        this.open = true;
        this.tries = 0;
        this.heard = performance.now();
        wire.send(JSON.stringify(hello));
        this.on.status(true);
      },
      message: (text) => {
        if (wire !== this.wire) return;
        this.heard = performance.now();
        if (text === 'pong') return;
        const message = JSON.parse(text) as ServerMessage;
        if (message.t === 'no' && FINAL.includes(message.why)) this.closed = true;
        this.on.message(message);
      },
      close: () => this.retry(wire),
    });
    this.wire = wire;
  }

  private retry(wire: Wire) {
    if (wire !== this.wire || this.closed) return;
    this.wire = null;
    this.open = false;
    this.on.status(false);
    const wait = Math.min(8000, 300 * 2 ** this.tries++) * (0.7 + 0.6 * Math.random());     // not all 40 phones at once
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.connect(), wait);
  }

  // The phone was unlocked, or the network is back: do not wait for the timer.
  private hurry() {
    if (this.closed) return;
    if (!this.wire) {
      clearTimeout(this.timer);
      this.tries = 0;
      this.connect();
    } else this.check();
  }

  private check() {
    const wire = this.wire;
    if (!wire || !this.open) return;
    if (performance.now() - this.heard > SILENT) {
      wire.close();
      this.retry(wire);
    } else wire.send('ping');
  }
}
