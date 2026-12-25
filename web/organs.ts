// The body on a phone: two pictures of the 3D body, dark and lit, mixed by how much blood reaches the
// brain, plus a ring of light for every press. It looks like the big screen but costs a phone almost
// nothing. The pictures are made from the 3D body by tools/stills.mjs.

import darkFile from './stills/dark.webp';
import hotFile from './stills/hot.webp';
import litFile from './stills/lit.webp';
import { MANUAL } from './lib.ts';

export const W = 900;                                        // size of the pictures
export const H = 1948;
export const HEART_AT = [0.507, 0.536];                      // where the heart is in them
const SOFT = 150;                                            // width of the ring of light, picture pixels
const SPEED = 900;                                           // how fast the light travels, picture pixels a second
const RING = 0.34;                                           // the guide: inner ring, part of the picture width

interface Look {
  glow: number;                                              // how lit the body is, 0 to 1
  beat: number;                                              // guide: 0 to 1 until the next beat
  guide: number;                                             // how visible the guide is
  good: boolean;                                             // in rhythm: the guide turns amber
}

const picture = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = reject;
  image.src = src;
});

export class Organs {
  private dark?: HTMLImageElement;
  private lit?: HTMLImageElement;
  private hot?: HTMLImageElement;
  private pulses: { age: number; strength: number }[] = [];
  private flash = 0;
  private look: Look = { glow: 0.3, beat: 0, guide: 0, good: false };
  private readonly ring = Object.assign(document.createElement('canvas'), { width: W / 3, height: Math.round(H / 3) });
  private readonly canvas: HTMLCanvasElement;
  private readonly at: number;
  private readonly g: CanvasRenderingContext2D;

  // at: where the heart stands, 0 is the left edge and 1 the right one
  constructor(canvas: HTMLCanvasElement, at = 0.5) {
    this.canvas = canvas;
    this.at = at;
    this.g = canvas.getContext('2d', { alpha: false })!;
  }

  async load() {
    [this.dark, this.lit, this.hot] = await Promise.all([darkFile, litFile, hotFile].map(picture));
  }

  beat(strength: number) {
    this.pulses = [...this.pulses.slice(-4), { age: 0, strength }];
    this.flash = Math.max(this.flash, 0.4 + 0.6 * strength);
  }

  frame(dt: number, look: Look) {
    const ease = 1 - Math.exp(-dt / 0.16);
    this.look.glow += (look.glow - this.look.glow) * ease;
    this.look.guide += (look.guide - this.look.guide) * ease;
    this.look.beat = look.beat;
    this.look.good = look.good;
    this.flash *= Math.exp(-dt / 0.14);
    for (const pulse of this.pulses) pulse.age += dt;
    this.pulses = this.pulses.filter((p) => p.age < 1.3);
  }

  // The part of the "hot" picture that lies on a ring around (cx, cy), with soft edges.
  private cutRing(cx: number, cy: number, radius: number) {
    const r = this.ring.getContext('2d')!;
    r.setTransform(1 / 3, 0, 0, 1 / 3, 0, 0);
    r.globalCompositeOperation = 'source-over';
    r.clearRect(0, 0, W, H);
    r.drawImage(this.hot!, 0, 0, W, H);
    r.globalCompositeOperation = 'destination-in';
    const outer = radius + SOFT;
    const mask = r.createRadialGradient(cx, cy, 0, cx, cy, outer);
    const at = (distance: number) => Math.max(0, Math.min(1, distance / outer));
    mask.addColorStop(at(radius - SOFT * 1.8), 'rgba(0, 0, 0, 0)');
    mask.addColorStop(at(radius), 'rgba(0, 0, 0, 1)');
    mask.addColorStop(1, 'rgba(0, 0, 0, 0)');
    r.fillStyle = mask;
    r.fillRect(0, 0, W, H);
  }

  render() {
    const { canvas, g, look } = this;
    const ratio = Math.min(devicePixelRatio || 1, MANUAL ? 3 : 2);
    const [w, h] = [Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio)];
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#020305';
    g.fillRect(0, 0, w, h);
    if (!this.dark || !this.lit || !this.hot) return;

    const scale = w > h ? h / H : Math.max(h / H, Math.min(w / W, (h / H) * 1.12));     // fills a phone, whole on a wide screen
    const x = w * this.at - HEART_AT[0] * W * scale;
    const y = Math.min(0, Math.max(h - H * scale, h * HEART_AT[1] - HEART_AT[1] * H * scale));
    const draw = (image: HTMLImageElement, alpha: number) => {
      g.globalAlpha = alpha;
      g.drawImage(image, x, y, W * scale, H * scale);
    };
    const cx = x + HEART_AT[0] * W * scale;
    const cy = y + HEART_AT[1] * H * scale;
    const lit = Math.max(0, Math.min(1, (look.glow - 0.12) / 0.8));
    draw(this.dark, 1);
    draw(this.lit, lit);

    // Each press: a soft ring of the "hot" picture that grows from the heart, weaker as it goes.
    g.globalCompositeOperation = 'lighter';
    for (const { age, strength } of this.pulses) {
      const alpha = 0.95 * strength * Math.exp(-age * 1.4) * (0.4 + 0.6 * lit);
      if (alpha < 0.03) continue;
      this.cutRing((cx - x) / scale, (cy - y) / scale, age * SPEED);
      g.globalAlpha = alpha;
      g.drawImage(this.ring, x, y, W * scale, H * scale);
    }
    g.globalCompositeOperation = 'source-over';
    if (x > 0) {                                             // a wide screen: let the edges of the picture melt away
      for (const [edge, inside] of [[x, x + 150 * scale], [x + W * scale, x + (W - 150) * scale]]) {
        const melt = g.createLinearGradient(edge, 0, inside, 0);
        melt.addColorStop(0, '#020305');
        melt.addColorStop(1, 'rgba(2, 3, 5, 0)');
        g.globalAlpha = 1;
        g.fillStyle = melt;
        g.fillRect(Math.min(edge, inside) - 1, 0, 150 * scale + 2, h);
      }
    }
    g.globalCompositeOperation = 'lighter';
    if (this.flash > 0.02) {
      const shine = g.createRadialGradient(cx, cy, 0, cx, cy, 190 * scale);
      shine.addColorStop(0, `rgba(255, 92, 48, ${0.34 * this.flash})`);
      shine.addColorStop(1, 'rgba(255, 60, 30, 0)');
      g.globalAlpha = 1;
      g.fillStyle = shine;
      g.fillRect(cx - 190 * scale, cy - 190 * scale, 380 * scale, 380 * scale);
    }

    // The guide: press when the outer ring meets the inner one.
    if (look.guide > 0.02) {
      const colour = look.good ? '255, 176, 82' : '236, 229, 216';
      const inner = RING * Math.min(W * scale, w) / 2 * 1.25;
      const ring = (r: number, alpha: number, width: number) => {
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.strokeStyle = `rgba(${colour}, ${alpha * look.guide})`;
        g.lineWidth = width * ratio;
        g.stroke();
      };
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      ring(inner, 0.9, 3);
      ring(inner * (1 + 1.1 * (1 - look.beat)), Math.min(1, look.beat * 1.6) * 0.75, 2);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }
}
