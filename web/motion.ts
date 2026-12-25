// The phone's motion sensor, turned into presses. The finding itself is in shared/detector.ts.

import { PressDetector } from '../shared/detector.ts';

export type Motion = 'ok' | 'none' | 'https' | 'denied';

type AskFirst = typeof DeviceMotionEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

// Starts listening. Call it from a tap: iPhones only ask for permission then.
// onPress gets the time of each press on the performance.now() clock, in ms.
export async function startMotion(onPress: (at: number) => void): Promise<{ motion: Motion; stop: () => void }> {
  const nothing = () => {};
  if (!isSecureContext) return { motion: 'https', stop: nothing };
  if (!('DeviceMotionEvent' in window)) return { motion: 'none', stop: nothing };
  const ask = (DeviceMotionEvent as AskFirst).requestPermission;
  if (ask) {
    const answer = await ask.call(DeviceMotionEvent).catch(() => 'denied');
    if (answer !== 'granted') return { motion: 'denied', stop: nothing };
  }
  const detector = new PressDetector();
  let working = nothing;
  const read = (event: DeviceMotionEvent) => {
    const a = event.accelerationIncludingGravity;
    if (!a || a.x === null || a.y === null || a.z === null) return;            // a computer without a sensor sends one empty event
    working();
    const t = detector.add(event.timeStamp / 1000, a.x, a.y, a.z);
    if (t !== null) onPress(t * 1000);
  };
  addEventListener('devicemotion', read);
  const stop = () => removeEventListener('devicemotion', read);
  const alive = await new Promise<boolean>((resolve) => {
    working = () => resolve(true);
    setTimeout(() => resolve(false), 1200);
  });
  if (!alive) stop();
  return { motion: alive ? 'ok' : 'none', stop };
}
