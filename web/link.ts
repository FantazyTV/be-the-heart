// The connection to a class room. It comes back by itself when the network drops.
// In ?manual there is no network: a script hands over the messages one by one.

import type { ClientMessage, Refusal, ServerMessage } from '../shared/protocol.ts';
import { MANUAL } from './lib.ts';

const PING = 4000;                                           // ms: tells the server we are still here
const SILENT = 10_000;                                       // ms without an answer: the connection is dead
const FINAL: Refusal[] = ['full', 'gone', 'kicked', 'key', 'taken'];

interface Handlers {
  hello(): ClientMessage;                                    // who we are, sent first on every connection
  message(message: ServerMessage): void;
  status(connected: boolean): void;
}

export class Link {
  sent: ClientMessage[] = [];                                // only filled in ?manual
  private socket: WebSocket | null = null;
  private tries = 0;
  private closed = false;
  private heard = 0;
  private timer = 0;
  private readonly url: string;
  private readonly on: Handlers;

  constructor(code: string, on: Handlers) {
    this.url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms/${code}/live`;
    this.on = on;
    if (MANUAL) return;
    this.connect();
    setInterval(() => this.check(), PING);
    addEventListener('online', () => this.hurry());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.hurry(); });
  }

  send(message: ClientMessage) {
    if (MANUAL) this.sent.push(message);
    else if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  close() {
    this.closed = true;
    clearTimeout(this.timer);
    this.socket?.close(1000);
  }

  private connect() {
    if (this.closed) return;
    const socket = new WebSocket(this.url);
    this.socket = socket;
    this.heard = performance.now();
    socket.onopen = () => {
      if (socket !== this.socket) return;
      this.tries = 0;
      socket.send(JSON.stringify(this.on.hello()));
      this.on.status(true);
    };
    socket.onmessage = ({ data }) => {
      if (socket !== this.socket) return;
      this.heard = performance.now();
      if (data === 'pong') return;
      const message = JSON.parse(data) as ServerMessage;
      if (message.t === 'no' && FINAL.includes(message.why)) this.closed = true;
      this.on.message(message);
    };
    socket.onclose = () => this.retry(socket);
  }

  private retry(socket: WebSocket) {
    if (socket !== this.socket || this.closed) return;
    this.socket = null;
    this.on.status(false);
    const wait = Math.min(8000, 300 * 2 ** this.tries++) * (0.7 + 0.6 * Math.random());     // not all 40 phones at once
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.connect(), wait);
  }

  // The phone was unlocked, or the network is back: do not wait for the timer.
  private hurry() {
    if (this.closed) return;
    if (!this.socket) {
      clearTimeout(this.timer);
      this.tries = 0;
      this.connect();
    } else this.check();
  }

  private check() {
    const socket = this.socket;
    if (!socket) return;
    if (socket.readyState === WebSocket.OPEN) {
      if (performance.now() - this.heard > SILENT) {
        socket.close();
        this.retry(socket);
      } else socket.send('ping');
    }
  }
}
