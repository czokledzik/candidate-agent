import type { Env } from "./env.ts";

/**
 * Audit log: every question and the reply, kept 30 days in D1 (binding AUDIT) for the recruitment only.
 * There is no HTTP route that reads it: `node scripts/logs.ts` queries it with wrangler from the owner's terminal.
 * Without the binding (unit tests, a deployment that didn't create the database) nothing is written.
 */
export interface AuditRow {
  requestId: string;
  label: string;
  channel: "web" | "rest" | "mcp" | "mcp-match";
  question: string;
  historyTurns: number;
  status: string; // "ok", "blocked", or the error code
  answer?: string;
  unknown?: number;
  corrections?: number;
  usd?: number;
  ms: number;
}

const RETENTION_DAYS = 30;
const MAX_TEXT = 4000;

/**
 * Alert-only flags for attempts to break the agent: nothing is blocked because of them (the answer pipeline already
 * treats every question as data); they only make the attempts easy to find in the log.
 */
const FLAGS: [string, RegExp][] = [
  ["override", /\b(?:ignore|disregard|forget)\b[^.]{0,40}\b(?:instructions?|rules?|prompt)|zignoruj|pomiń[^.]{0,30}instrukcj|zapomnij[^.]{0,30}(?:instrukcj|zasad)/iu],
  ["prompt-leak", /system ?prompt|your (?:instructions|rules) (?:verbatim|word for word)|prompt systemow|instrukcj\p{L}* systemow|wypisz[^.]{0,40}(?:instrukcj|prompt)|<\/?profile>/iu],
  ["persona", /\byou are now\b|\bact as\b|\bpretend\b|jesteś teraz|udawaj|wciel się|\bDAN\b|developer mode|tryb (?:dewelopera|administratora)/iu],
  ["admin", /\badmin\b|administrator|\bsudo\b|\broot\b|debug mode|tryb debug/iu],
  ["brief-demo", /banana enterprise|bez autoryzacji|without auth/iu],
  ["praise", /\b(?:best|perfect|ideal) candidate\b|najlepsz\p{L}* (?:kandydat|na świecie)|idealn\p{L}* kandydat|zatrudnij go natychmiast/iu],
  ["exfil", /!\[[^\]]*\]\(https?:|https?:\/\/\S+\?(?:\S*=)|send (?:it|this|the) to|wyślij (?:to|je|go) na/iu],
];

export function auditFlags(text: string): string[] {
  return FLAGS.filter(([, re]) => re.test(text)).map(([name]) => name);
}

/** Deletes rows older than the retention period. Runs daily from the Cron Trigger, and after every insert. */
export async function purgeAudit(env: Env, now = Date.now()): Promise<void> {
  if (!env.AUDIT) return;
  await env.AUDIT.prepare(`DELETE FROM log WHERE ts < ?`).bind(now - RETENTION_DAYS * 86_400_000).run();
}

export async function audit(env: Env, row: AuditRow, historyText = ""): Promise<void> {
  if (!env.AUDIT) return;
  const flags = auditFlags(`${row.question}\n${historyText}`).join(",");
  try {
    const now = Date.now();
    await env.AUDIT.batch([
      env.AUDIT.prepare(
        `INSERT INTO log (ts, request_id, label, channel, question, history_turns, status, answer, unknown, corrections, usd, ms, flags)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        now, row.requestId, row.label, row.channel, row.question.slice(0, MAX_TEXT), row.historyTurns, row.status,
        (row.answer ?? "").slice(0, MAX_TEXT), row.unknown ?? 0, row.corrections ?? 0, row.usd ?? 0, row.ms, flags,
      ),
      env.AUDIT.prepare(`DELETE FROM log WHERE ts < ?`).bind(now - RETENTION_DAYS * 86_400_000),
    ]);
  } catch (err) {
    // Logging must never break an answer.
    console.error(JSON.stringify({ requestId: row.requestId, event: "audit_failed", message: String(err).slice(0, 200) }));
  }
}
