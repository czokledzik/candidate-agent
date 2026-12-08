import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env.ts";

export type ReserveResult = { ok: true } | { ok: false; reason: "budget" | "quota" | "rate" };

export interface Limits {
  capUsd: number; // global daily dollar cap
  labelCapUsd: number; // per-token daily dollar cap
  labelDailyLimit: number; // per-token daily request count
  /** Per-token questions per rolling minute, exact (Cloudflare's rate-limit binding is approximate). Unset: no check. */
  labelPerMinute?: number;
}

function today(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10); // UTC day
}

/**
 * One global instance ("global"). Durable Objects run one request at a time, so reserve() is atomic:
 * concurrent requests can't jointly overspend. A reservation counts at its worst-case amount until it is
 * settled (real cost) or released (only when a misconfiguration stopped the call before the network). If a request dies in between,
 * the reservation keeps counting for the rest of the day: a crash can only lower the available budget.
 */
export class Budget extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS res (
      id TEXT PRIMARY KEY, day TEXT NOT NULL, label TEXT NOT NULL,
      usd REAL NOT NULL, ts INTEGER NOT NULL, settled INTEGER NOT NULL DEFAULT 0)`);
    this.sql.exec(`CREATE INDEX IF NOT EXISTS res_day ON res(day, label)`);
    // q = 1 for the first model call of a question, 0 for its retries and extra passes: the daily limit counts questions.
    try {
      this.sql.exec(`ALTER TABLE res ADD COLUMN q INTEGER NOT NULL DEFAULT 1`);
    } catch {
      // column already exists
    }
  }

  reserve(id: string, label: string, usd: number, limits: Limits, extraCall = false): ReserveResult {
    const now = Date.now();
    const day = today(now);
    const total = this.sql.exec<{ s: number | null }>(`SELECT SUM(usd) AS s FROM res WHERE day = ?`, day).one().s ?? 0;
    if (total + usd > limits.capUsd) return { ok: false, reason: "budget" };
    const mine = this.sql
      .exec<{ s: number | null; c: number | null }>(`SELECT SUM(usd) AS s, SUM(q) AS c FROM res WHERE day = ? AND label = ?`, day, label)
      .one();
    if (limits.labelPerMinute) {
      // Questions per rolling minute, and model calls (retries and extra passes included) at most twice that.
      const recent = this.sql
        .exec<{ q: number | null; n: number }>(`SELECT SUM(q) AS q, COUNT(*) AS n FROM res WHERE label = ? AND ts > ?`, label, now - 60_000)
        .one();
      if ((!extraCall && (recent.q ?? 0) >= limits.labelPerMinute) || recent.n >= 2 * limits.labelPerMinute) return { ok: false, reason: "rate" };
    }
    // An extra call of a question already counted is held to the dollar caps and the per-minute call count, not to the daily question count.
    if ((!extraCall && (mine.c ?? 0) >= limits.labelDailyLimit) || (mine.s ?? 0) + usd > limits.labelCapUsd) return { ok: false, reason: "quota" };
    this.sql.exec(`INSERT INTO res (id, day, label, usd, ts, q) VALUES (?, ?, ?, ?, ?, ?)`, id, day, label, usd, now, extraCall ? 0 : 1);
    // Housekeeping: keep a week of history.
    this.sql.exec(`DELETE FROM res WHERE day < ?`, today(now - 7 * 86_400_000));
    return { ok: true };
  }

  settle(id: string, usd: number): void {
    this.sql.exec(`UPDATE res SET usd = ?, settled = 1 WHERE id = ?`, usd, id);
  }

  /** Only for requests that never reached the model (see LlmConfigError). */
  release(id: string): void {
    this.sql.exec(`DELETE FROM res WHERE id = ? AND settled = 0`, id);
  }

  stats(): { day: string; spentUsd: number; requests: number } {
    const day = today();
    const row = this.sql.exec<{ s: number | null; c: number | null }>(`SELECT SUM(usd) AS s, SUM(q) AS c FROM res WHERE day = ?`, day).one();
    return { day, spentUsd: row.s ?? 0, requests: row.c ?? 0 };
  }
}
