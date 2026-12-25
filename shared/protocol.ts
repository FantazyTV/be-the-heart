// What the class screen, the phones and the server say to each other. Every message is one line of JSON.
// Phones only send the times of their presses. The server decides everything else.

import { isKey, isLang, type Lang } from './names.ts';
import type { HeartState, Point } from './heart.ts';

export type Mode = 'relay' | 'together';
export type Phase = 'lobby' | 'count' | 'play' | 'paused' | 'end';

export const TURNS = [10, 15, 20, 30] as const;              // seconds each person is the heart
export const LENGTHS = [0, 60, 120, 180] as const;           // seconds in a round. 0: everyone gets one turn
export interface Settings { mode: Mode; turn: number; length: number }
export const DEFAULTS: Settings = { mode: 'relay', turn: 15, length: 0 };

export const MAX_PLAYERS = 40;
const MAX_MESSAGE = 512;                                     // characters

export type ClientMessage =
  | { t: 'host'; key: string }                               // "I am the class screen"
  | { t: 'join'; name: string; key?: string; lang: Lang }    // key: I had a seat before
  | { t: 'press'; at: number }                               // milliseconds on the phone's own clock
  | { t: 'leave' }
  | { t: 'set'; settings: Settings }                         // the rest is for the class screen only
  | { t: 'start' } | { t: 'pause' } | { t: 'resume' } | { t: 'pass' } | { t: 'end' } | { t: 'again' }
  | { t: 'kick'; id: number };

export interface Seat { id: number; name: string; on: boolean }
export interface Handover { from: number; to: number; gap: number; at: number }     // seconds; at: into the round

export interface Results {
  mode: Mode;
  seconds: number;
  start: HeartState;                                         // to draw "if nobody had pressed"
  trace: Point[];
  presses: number;
  rate: number;
  good: number;                                              // part of the time with good flow, 0 to 1
  longest: { gap: number; at: number };
  handovers: Handover[];
  agree: number;                                             // together: average part of the class on the beat
  people: Record<number, { presses: number; rate: number }>;
}

export type ServerMessage =
  | { t: 'room'; code: string; phase: Phase; settings: Settings; seats: Seat[]; order: number[] }
  | { t: 'you'; id: number; key: string; name: string }
  | Now
  | { t: 'handover'; handover: Handover }
  | { t: 'results'; results: Results }
  | { t: 'no'; why: Refusal };

// Sent many times a second while the class plays. Short names, because it is sent often.
export interface Now {
  t: 'now';
  s: number;                    // seconds into the round (stands still during a pause)
  b: number;                    // brain, 4 to 100
  f: number;                    // flow, 0 to 1
  r: number;                    // presses a minute, 0 while there is no rhythm
  g: number;                    // seconds since the last press
  a: number;                    // together: part of the class on the same beat, 0 to 1
  c: number;                    // countdown before the round, seconds left, 0 when it is over
  h: number;                    // who is the heart (0: nobody, or everybody)
  n: number;                    // who is next (0: nobody)
  u: number;                    // seconds left in this turn
  l: number;                    // seconds left in the round
  w: number;                    // the last turn is over and the next person has not pressed yet: 1
  k: number[];                  // how strong each beat since the last message was
  p: number[];                  // who pressed since the last message
}

export type Refusal = 'full' | 'gone' | 'kicked' | 'key' | 'taken' | 'fast';

const choice = <T>(list: readonly T[], value: unknown): value is T => list.includes(value as T);

export function readSettings(value: unknown): Settings | null {
  if (typeof value !== 'object' || value === null) return null;
  const { mode, turn, length } = value as Record<string, unknown>;
  const ok = (mode === 'relay' || mode === 'together') && choice<unknown>(TURNS, turn) && choice<unknown>(LENGTHS, length);
  return ok ? { mode, turn: turn as number, length: length as number } : null;
}

const PLAIN = ['leave', 'start', 'pause', 'resume', 'pass', 'end', 'again'] as const;

// Reads one message from a browser. Anything that is not exactly right becomes null.
export function readMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return null;
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof m !== 'object' || m === null) return null;
  if (choice(PLAIN, m.t)) return { t: m.t };
  switch (m.t) {
    case 'press':
      return typeof m.at === 'number' && Number.isFinite(m.at) && m.at >= 0 ? { t: 'press', at: m.at } : null;
    case 'host':
      return isKey(m.key) ? { t: 'host', key: m.key } : null;
    case 'join':
      if (typeof m.name !== 'string' || !(m.key === undefined || isKey(m.key))) return null;
      return { t: 'join', name: m.name, key: m.key, lang: isLang(m.lang) ? m.lang : 'en' };
    case 'set': {
      const settings = readSettings(m.settings);
      return settings && { t: 'set', settings };
    }
    case 'kick':
      return Number.isInteger(m.id) ? { t: 'kick', id: m.id as number } : null;
    default:
      return null;
  }
}
