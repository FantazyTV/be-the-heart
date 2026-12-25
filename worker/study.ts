// Anonymous answers to the three questions, before and after the lesson. One row for each person:
// six small numbers, a language and a day. No address, no name, no time of day, nothing to link two rows.

import { DurableObject } from 'cloudflare:workers';
import { summarise, toCsv, type Answer, type Row } from '../shared/study.ts';
import type { Env } from './index.ts';

const MOST_ROWS = 50_000;                                    // more than this is not a school, it is an attack

type Saved = {
  day: string; lang: 'en' | 'fr';
  before_rate: number | null; before_stop: number; before_sure: number;
  after_rate: number | null; after_stop: number; after_sure: number;
};

export class StudyObject extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS answers (
      day TEXT NOT NULL, lang TEXT NOT NULL,
      before_rate INTEGER, before_stop INTEGER NOT NULL, before_sure INTEGER NOT NULL,
      after_rate INTEGER, after_stop INTEGER NOT NULL, after_sure INTEGER NOT NULL)`);
  }

  add({ lang, before, after }: Answer): boolean {
    const sql = this.ctx.storage.sql;
    if (sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM answers').one().n >= MOST_ROWS) return false;
    sql.exec('INSERT INTO answers VALUES (?, ?, ?, ?, ?, ?, ?, ?)', new Date().toISOString().slice(0, 10), lang,
      before.rate, before.stop, before.sure, after.rate, after.stop, after.sure);
    return true;
  }

  summary() {
    return summarise(this.rows());
  }

  csv() {
    return toCsv(this.rows());
  }

  private rows(): Row[] {
    return this.ctx.storage.sql.exec<Saved>('SELECT * FROM answers ORDER BY day, lang').toArray().map((r) => ({
      day: r.day, lang: r.lang,
      before: { rate: r.before_rate, stop: r.before_stop, sure: r.before_sure },
      after: { rate: r.after_rate, stop: r.after_stop, sure: r.after_sure },
    }));
  }
}
