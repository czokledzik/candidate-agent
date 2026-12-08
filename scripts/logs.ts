/**
 * Reads the audit log (D1, src/audit.ts) from the terminal. No HTTP route exposes it.
 *
 *   node scripts/logs.ts                 # last 30 questions (deployed database)
 *   node scripts/logs.ts --local         # wrangler dev storage
 *   node scripts/logs.ts --flagged       # only attempts to break the agent
 *   node scripts/logs.ts --label mkm-auto --limit 100
 *   node scripts/logs.ts --summary       # per token: questions, flagged, unknowns, errors, cost
 *   node scripts/logs.ts --id <requestId>  # one entry in full
 */
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const value = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const where = flag("--local") ? "--local" : "--remote";
const limit = Math.min(Number(value("--limit") ?? 30) || 30, 1000);
const label = value("--label");
const id = value("--id");
if (label && !/^[a-z0-9-]{2,32}$/.test(label)) throw new Error("bad --label");
if (id && !/^[\w-]{8,80}$/.test(id)) throw new Error("bad --id");

const sql = flag("--summary")
  ? `SELECT label, COUNT(*) AS questions, SUM(flags != '') AS flagged, SUM(unknown > 0) AS with_unknown,
       SUM(status NOT IN ('ok','blocked')) AS errors, ROUND(SUM(usd), 4) AS usd,
       datetime(MIN(ts)/1000,'unixepoch') AS first, datetime(MAX(ts)/1000,'unixepoch') AS last
     FROM log GROUP BY label ORDER BY questions DESC`
  : id
    ? `SELECT datetime(ts/1000,'unixepoch') AS time, * FROM log WHERE request_id = '${id}'`
    : `SELECT datetime(ts/1000,'unixepoch') AS time, label, channel, status, flags, unknown, ROUND(usd,4) AS usd, ms,
         substr(replace(question, char(10), ' '), 1, 90) AS question, substr(replace(answer, char(10), ' '), 1, 120) AS answer, request_id
       FROM log WHERE 1=1 ${flag("--flagged") ? "AND flags != ''" : ""} ${label ? `AND label = '${label}'` : ""}
       ORDER BY ts DESC LIMIT ${limit}`;

const out = execFileSync("npx", ["wrangler", "d1", "execute", "AUDIT", where, "--json", "--command", sql], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "inherit"],
});
const rows = (JSON.parse(out) as { results: Record<string, unknown>[] }[])[0]?.results ?? [];
if (!rows.length) console.log("(no entries)");
else if (id) for (const [k, v] of Object.entries(rows[0])) console.log(`${k.padEnd(14)} ${v}`);
else console.table(rows);
