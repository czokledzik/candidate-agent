import type { Env } from "./env.ts";
import { PROFILE_MARKDOWN } from "./facts.ts";

/**
 * Live GitHub activity for the public repos the profile names (read-only, no model involved).
 *
 * Only metadata comes back (language, stars, created/last push dates): no descriptions, READMEs or commit messages,
 * so nothing from outside the reviewed profile can leak through this route, and no fetched text ever reaches the model
 * (an API response is data, never instructions). The repo list is taken from the profile itself ("public repo `x`"), so a
 * repo that isn't in the profile is never queried. Cached in KV for an hour: GitHub allows 60 unauthenticated
 * requests an hour per IP, and an optional GITHUB_TOKEN (read-only, public repos) raises that.
 */
export const GITHUB_USER = /github\.com\/([A-Za-z0-9-]{1,39})(?=[\s/·)]|$)/.exec(PROFILE_MARKDOWN)?.[1] ?? "";
export const PUBLIC_REPOS = [...new Set([...PROFILE_MARKDOWN.matchAll(/public repo `([\w.-]{1,100})`/g)].map((m) => m[1]))];

export interface RepoActivity {
  repo: string;
  url: string;
  language: string | null;
  stars: number;
  created: string;
  last_push: string;
  archived: boolean;
}
export interface GithubActivity {
  user: string;
  fetched_at: string;
  repos: RepoActivity[];
  unavailable: string[];
}

const CACHE_KEY = "cache:github-activity"; // TOKENS keys are 64-char hashes, so this prefix can't collide
const TTL_S = 3600;

async function fetchRepo(env: Env, repo: string): Promise<RepoActivity | null> {
  const res = await fetch(`https://api.github.com/repos/${GITHUB_USER}/${repo}`, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "candidate-agent",
      "x-github-api-version": "2022-11-28",
      ...(env.GITHUB_TOKEN ? { authorization: `Bearer ${env.GITHUB_TOKEN}` } : {}),
    },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) return null;
  const r = (await res.json()) as Record<string, unknown>;
  const url = String(r.html_url ?? "");
  // Only the expected repo's own page: the response decides nothing else.
  if (url.toLowerCase() !== `https://github.com/${GITHUB_USER}/${repo}`.toLowerCase() || r.private) return null;
  const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d\d-\d\dT[\d:]+Z$/.test(v) ? v : "");
  return {
    repo,
    url,
    language: typeof r.language === "string" && r.language.length <= 40 ? r.language : null,
    stars: Number.isInteger(r.stargazers_count) ? (r.stargazers_count as number) : 0,
    created: date(r.created_at),
    last_push: date(r.pushed_at),
    archived: r.archived === true,
  };
}

export async function githubActivity(env: Env, requestId: string): Promise<GithubActivity> {
  const cached = await env.TOKENS.get<GithubActivity>(CACHE_KEY, "json").catch(() => null);
  if (cached) return cached;
  const results = await Promise.all(PUBLIC_REPOS.map((r) => fetchRepo(env, r).catch(() => null)));
  const out: GithubActivity = {
    user: GITHUB_USER,
    fetched_at: new Date().toISOString(),
    repos: results.filter((r): r is RepoActivity => r !== null).sort((a, b) => b.last_push.localeCompare(a.last_push)),
    unavailable: PUBLIC_REPOS.filter((_, i) => results[i] === null),
  };
  if (out.unavailable.length) console.warn(JSON.stringify({ requestId, event: "github_partial", unavailable: out.unavailable }));
  // A complete result is cached for an hour; a partial one (rate limit, outage) for 5 minutes.
  if (out.repos.length) await env.TOKENS.put(CACHE_KEY, JSON.stringify(out), { expirationTtl: out.unavailable.length ? 300 : TTL_S }).catch(() => undefined);
  return out;
}
