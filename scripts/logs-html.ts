/**
 * The audit log as one HTML table for the owner (filter by token, search), built locally: no HTTP route reads
 * the log. Terminal views (summary, flagged, one entry): scripts/logs.ts. Needs CLOUDFLARE_API_TOKEN.
 *   npm run logs                       # last 7 days, every token, deployed database
 *   npm run logs -- --days 2 --label mkm-manual
 *   npm run logs -- --local            # wrangler dev storage
 * The file goes to the system temp folder, outside the repo; the page has no scripts from outside and no network.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const arg = (name: string) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const days = Number(arg("--days") ?? 7);
if (!Number.isFinite(days) || days <= 0 || days > 30) throw new Error("--days must be 1–30 (the log keeps 30 days).");
const label = arg("--label");
if (label !== undefined && !/^[a-z0-9-]{2,32}$/.test(label)) throw new Error("bad --label");
const out = arg("--out") ?? join(tmpdir(), "candidate-agent-logs.html");

const since = Date.now() - days * 86_400_000;
const sql = `SELECT ts, label, channel, question, history_turns, status, answer, unknown, corrections, usd, ms, flags FROM log WHERE ts >= ${since}${label ? ` AND label = '${label}'` : ""} ORDER BY ts DESC LIMIT 2000`;
const raw = execFileSync("npx", ["wrangler", "d1", "execute", "AUDIT", process.argv.includes("--local") ? "--local" : "--remote", "--json", "--command", sql], {
  encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 * 1024 * 1024,
});
type Row = { ts: number; label: string; channel: string; question: string; history_turns: number; status: string; answer: string; unknown: number; corrections: number; usd: number; ms: number; flags: string };
const rows = (JSON.parse(raw) as { results: Row[] }[])[0]?.results ?? [];

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const when = (ts: number) => new Date(ts).toLocaleString("pl-PL", { timeZone: "Europe/Warsaw", dateStyle: "short", timeStyle: "medium" });
const labels = [...new Set(rows.map((r) => r.label))].sort();
const cost = rows.reduce((n, r) => n + r.usd, 0);

const html = `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Logi agenta</title>
<style>
:root{--bg:#faf8f3;--fg:#17161a;--mut:#6b6870;--line:#e3dfd6;--acc:#6d3df5;--warn:#b4561b}
@media (prefers-color-scheme:dark){:root{--bg:#141317;--fg:#eceae6;--mut:#9a97a0;--line:#2c2a31;--acc:#a58bff;--warn:#f0a36b}}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,sans-serif}
header{position:sticky;top:0;background:var(--bg);border-bottom:1px solid var(--line);padding:12px 16px;display:flex;gap:12px;flex-wrap:wrap;align-items:center;z-index:1}
h1{font-size:16px;margin:0 12px 0 0}.mut{color:var(--mut)}
select,input{font:inherit;padding:4px 8px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--fg)}
table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:top;padding:8px 10px;border-bottom:1px solid var(--line)}
th{font-size:12px;color:var(--mut);font-weight:600;white-space:nowrap}
td.q{max-width:30ch;font-weight:600}td.a{max-width:70ch;white-space:pre-wrap}td.n{white-space:nowrap;font-variant-numeric:tabular-nums}
.a details summary{cursor:pointer;color:var(--fg)}.tag{font-size:12px;padding:1px 6px;border-radius:4px;border:1px solid var(--line)}
.unk{color:var(--warn)}.st-error,.st-refused{color:var(--warn)}
</style></head><body>
<header><h1>Logi agenta</h1><span class="mut">${rows.length} wpisów · ostatnie ${days} dni · $${cost.toFixed(2)} · pobrano ${esc(when(Date.now()))}</span>
<label>Token <select id="lab"><option value="">wszystkie</option>${labels.map((l) => `<option>${esc(l)}</option>`).join("")}</select></label>
<input id="q" type="search" placeholder="Szukaj w pytaniach i odpowiedziach"></header>
<table><thead><tr><th>Kiedy</th><th>Token</th><th>Kanał</th><th>Pytanie</th><th>Odpowiedź</th><th>Status</th><th>Czas</th><th>Koszt</th></tr></thead><tbody>
${rows.map((r) => {
  const short = r.answer.length > 280;
  const a = short ? `<details><summary>${esc(r.answer.slice(0, 280))}…</summary>${esc(r.answer.slice(280))}</details>` : esc(r.answer);
  return `<tr data-label="${esc(r.label)}"><td class="n">${esc(when(r.ts))}</td><td><span class="tag">${esc(r.label)}</span></td><td>${esc(r.channel)}${r.history_turns ? ` <span class="mut">· tura ${r.history_turns + 1}</span>` : ""}</td><td class="q">${esc(r.question)}</td><td class="a">${a}</td><td class="st-${esc(r.status)}">${esc(r.status)}${r.unknown ? ` <span class="unk">· „nie wiem” ×${r.unknown}</span>` : ""}${r.flags && r.flags !== "[]" ? ` <span class="mut">${esc(r.flags)}</span>` : ""}</td><td class="n">${(r.ms / 1000).toFixed(1)} s</td><td class="n">$${r.usd.toFixed(3)}</td></tr>`;
}).join("\n")}
</tbody></table>
<script>
const lab = document.getElementById("lab"), q = document.getElementById("q");
function filter() { const l = lab.value, s = q.value.toLowerCase(); for (const tr of document.querySelectorAll("tbody tr")) tr.hidden = (l && tr.dataset.label !== l) || (s && !tr.textContent.toLowerCase().includes(s)); }
lab.onchange = filter; q.oninput = filter;
</script></body></html>`;
writeFileSync(out, html);
console.log(`${rows.length} rows → ${out}`);
try { execFileSync("xdg-open", [out], { stdio: "ignore" }); } catch { /* no desktop: open the file by hand */ }
