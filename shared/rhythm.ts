// Small helpers about press times. All times here are in seconds.

const PAUSE = 1.6;              // a gap longer than this is a pause, not a slow rhythm

export const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

// The usual gap: the average of the gaps that are close to the middle one. A missed press or a double
// tap does not count, and small timing errors cancel out.
export function usualGap(gaps: number[]) {
  const middle = median(gaps);
  const close = gaps.filter((gap) => Math.abs(gap - middle) <= middle * 0.25);
  return close.reduce((sum, gap) => sum + gap, 0) / close.length;
}

// Presses a minute over the last few presses. 0 while there is no steady rhythm.
export function rateOf(times: number[], now: number) {
  if (times.length < 3 || now - times.at(-1)! > PAUSE) return 0;
  const recent = times.slice(-7);
  const gaps = recent.slice(1).map((t, i) => t - recent[i]).filter((gap) => gap > 0 && gap < PAUSE);
  return gaps.length < 2 ? 0 : 60 / usualGap(gaps);
}

export const onBeat = (rate: number) => rate >= 96 && rate <= 124;
