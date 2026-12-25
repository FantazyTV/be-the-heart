// The three questions asked before and after the lesson, and what we do with the answers.
// An answer is six small numbers, a language and a day. Nothing says who gave it.

export const GOOD_ANSWER = { min: 100, max: 120, stop: 2 };        // stop 2: "it almost stops"

export interface Reply { rate: number | null; stop: number; sure: number }   // stop 0-3 (3: does not know), sure 1-10
export interface Answer { lang: 'en' | 'fr'; before: Reply; after: Reply }
export interface Row extends Answer { day: string }                // 2026-12-25

const whole = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

function readReply(value: unknown): Reply | null {
  if (typeof value !== 'object' || value === null) return null;
  const { rate, stop, sure } = value as Record<string, unknown>;
  const known = rate === null || whole(rate, 1, 400);
  return known && whole(stop, 0, 3) && whole(sure, 1, 10) ? { rate: rate as number | null, stop, sure } : null;
}

// Keeps only the fields we know. null when something is missing or out of range.
export function readAnswer(value: unknown): Answer | null {
  if (typeof value !== 'object' || value === null) return null;
  const { lang, before, after } = value as Record<string, unknown>;
  const [first, second] = [readReply(before), readReply(after)];
  return (lang === 'en' || lang === 'fr') && first && second ? { lang, before: first, after: second } : null;
}

export interface Side { rateRight: number; stopRight: number; sure: number; sureCounts: number[] }
export interface Evidence { people: number; since: string | null; before: Side; after: Side; moreSure: number; lessSure: number }

const rightRate = (rate: number | null) => rate !== null && rate >= GOOD_ANSWER.min && rate <= GOOD_ANSWER.max;

function side(replies: Reply[]): Side {
  const n = replies.length || 1;
  const sureCounts = Array.from({ length: 10 }, (_, i) => replies.filter((r) => r.sure === i + 1).length);
  return {
    rateRight: replies.filter((r) => rightRate(r.rate)).length,
    stopRight: replies.filter((r) => r.stop === GOOD_ANSWER.stop).length,
    sure: replies.reduce((sum, r) => sum + r.sure, 0) / n,
    sureCounts,
  };
}

export function summarise(rows: Row[]): Evidence {
  return {
    people: rows.length,
    since: rows.length ? rows.reduce((first, row) => (row.day < first ? row.day : first), rows[0].day) : null,
    before: side(rows.map((r) => r.before)),
    after: side(rows.map((r) => r.after)),
    moreSure: rows.filter((r) => r.after.sure > r.before.sure).length,
    lessSure: rows.filter((r) => r.after.sure < r.before.sure).length,
  };
}

const STOP_WORDS = ['not much', 'drops by half', 'almost stops', 'does not know'];

export function toCsv(rows: Row[]) {
  const head = 'day,language,before_rate,before_stop,before_sure,after_rate,after_stop,after_sure';
  const part = (r: Reply) => [r.rate ?? '', STOP_WORDS[r.stop], r.sure];
  return [head, ...rows.map((r) => [r.day, r.lang, ...part(r.before), ...part(r.after)].join(','))].join('\r\n') + '\r\n';
}
