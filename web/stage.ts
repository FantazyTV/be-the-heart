// The 3D body for the website: the same one as in the lesson, loaded after the words are on screen.
// Without WebGL the 2D body of the phones takes its place, so a class can still play.

import bodyFile from '../assets/body.glb';
import { createBody } from '../src/body.js';
import { MANUAL } from './lib.ts';
import { Organs } from './organs.ts';

export type Shot = 'stand' | 'close' | 'close-lie' | 'over' | 'lobby';
export interface Look { brain: number; flow: number; life: number; fade: number; beat: number; ring: number; good: number }
export interface Body {
  setLying(on: boolean): void;
  cutTo(shot: Shot): void;
  moveTo(shot: Shot, seconds?: number): void;
  beat(strength: number, pressed: boolean): void;
  update(dt: number, look: Look): void;
  render(): void;
  lowerQuality(): boolean;
  info(): object;
}

export async function loadBody(canvas: HTMLCanvasElement): Promise<Body> {
  try {
    const bytes = bodyFile as Uint8Array;
    const glb = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    return (await createBody(canvas, glb, { manual: MANUAL })) as unknown as Body;
  } catch (error) {
    console.info('no 3D picture:', error);
    return flatBody(canvas);
  }
}

// The old canvas may already belong to WebGL, so this needs a new one.
async function flatBody(old: HTMLCanvasElement): Promise<Body> {
  const canvas = old.cloneNode() as HTMLCanvasElement;
  old.replaceWith(canvas);
  const organs = new Organs(canvas, innerWidth > 900 ? 0.72 : 0.5);
  await organs.load();
  return {
    setLying() {}, cutTo() {}, moveTo() {}, lowerQuality: () => false, info: () => ({ flat: true }),
    beat: (strength) => organs.beat(strength),
    update: (dt, { brain, beat, ring, good, fade }) => organs.frame(dt, { glow: brain * fade, beat, guide: ring, good: good > 0 }),
    render: () => organs.render(),
  };
}

// Calls frame(dt) for each picture. Draws fewer pixels when the computer cannot keep up.
export function animate(body: Body, frame: (dt: number) => void, visible = () => true) {
  let last = performance.now();
  let slow = 0;
  let frames = 0;
  const tick = (now: number) => {
    const real = (now - last) / 1000;
    last = now;
    if (!document.hidden) {
      // On a slow computer time must not slow down, or every rate would look too fast: take several steps.
      for (let left = Math.min(real, 1); left > 0; left -= 0.25) frame(Math.min(left, 0.25));
      if (visible()) {
        if (++frames > 30) {
          slow = real > 0.03 ? slow + 1 : Math.max(0, slow - 1);
          if (slow > 45) {
            slow = 0;
            body.lowerQuality();                             // this empties the canvas, so it comes before the drawing
          }
        }
        body.render();
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
