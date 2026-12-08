import type { Env } from "./env.ts";
import { parseLimitations, parseLogistics, parseProjects, parseSkills, PROFILE_MARKDOWN, SKILL_SCALE, smallerItems } from "./facts.ts";
import { audit } from "./audit.ts";
import { githubActivity, PUBLIC_REPOS } from "./github.ts";
import { MATCH_LIMITS, MatchInputError, matchRequirements, parseRequirements } from "./match.ts";
import { answer } from "./pipeline.ts";
import { InputError, LIMITS, parseChatInput } from "./validate.ts";

/**
 * Minimal stateless MCP server (Streamable HTTP, JSON responses only, no sessions, no SSE).
 * Hand-written on purpose: ~100 lines that are easy to audit, and the same auth / rate limits /
 * budget as REST run before this is reached.
 */
const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];

const ASK = {
  name: "ask_candidate",
  title: "Ask the candidate's recruitment agent",
  description:
    "Ask a question about the candidate's CV, experience, projects, skills, working style or limitations. " +
    "Answers come only from a reviewed profile; unknown facts are answered with an explicit \"I don't have that information\". " +
    "Pass earlier turns in `history` for follow-ups. The result also lists what the profile doesn't cover (unknown), " +
    "corrected false premises (corrections) and the verbatim profile quotes behind the answer (sources), each checked by the server.",
  inputSchema: {
    type: "object",
    properties: {
      question: { type: "string", minLength: 1, maxLength: LIMITS.questionChars, description: "The question, in English or Polish." },
      history: {
        type: "array",
        maxItems: LIMITS.historyTurns * 2,
        description: `Earlier turns, alternating user/assistant, starting with user and ending with assistant (an even number of items). At most ${LIMITS.totalChars} characters across question and history.`,
        items: {
          type: "object",
          properties: { role: { type: "string", enum: ["user", "assistant"] }, content: { type: "string", maxLength: LIMITS.historyMessageChars } },
          required: ["role", "content"],
          additionalProperties: false,
        },
      },
    },
    required: ["question"],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    properties: {
      answer: { type: "string", description: "The whole answer, ready to show." },
      unknown: { type: "array", items: { type: "string" }, description: "Asked things the profile doesn't cover." },
      unanswered: { type: "array", items: { type: "string" }, description: "Asked things past the 20-per-question limit: not answered here, ask about them separately." },
      corrections: { type: "array", items: { type: "string" }, description: "False premises the answer corrects." },
      sources: {
        type: "array",
        items: { type: "object", properties: { quote: { type: "string" }, section: { type: "string" } }, required: ["quote", "section"] },
        description: "Verbatim profile quotes behind the answer, verified by the server.",
      },
      options: { type: "array", items: { type: "string" }, description: "Optional follow-up questions for broad questions." },
    },
    required: ["answer", "unknown", "corrections", "sources"],
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
};

// Deterministic tools: data straight from the profile, no model call (instant, free, always the same).
const DATA = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const str = { type: "string" };
const PROJECT_SCHEMA = {
  type: "object",
  properties: {
    id: str, title: str, status: str, status_evidence: { type: ["string", "null"] },
    stack: { type: "array", items: str }, public_repo: { type: ["string", "null"] },
    fields: { type: "object", additionalProperties: str, description: "Labelled excerpts: Context, Problem, What I built, Stack, Outcome, …" },
  },
  required: ["id", "title", "status", "stack", "public_repo", "fields"],
};
const NO_ARGS = { type: "object", properties: {}, additionalProperties: false };

const DATA_TOOLS = [
  {
    name: "list_projects",
    title: "List the candidate's projects",
    description:
      "The candidate's selected projects as structured data (no model call): id, title, status (from the profile's own wording), stack, public repo, " +
      "and labelled excerpts (Context, Problem, What I built, Stack, Outcome). Optional filters. Excerpts are verbatim and in the first person. " +
      "\"~\" marks the candidate's own estimates. Use get_project for one project.",
    inputSchema: {
      type: "object",
      properties: {
        tech: { type: "string", maxLength: 60, description: "Keep projects whose stack or text mentions this (case-insensitive), e.g. \"ElevenLabs\", \"Next.js\"." },
        status: { type: "string", enum: ["in production", "any"], description: "\"in production\" keeps only projects the profile says are live." },
      },
      additionalProperties: false,
    },
    outputSchema: { type: "object", properties: { projects: { type: "array", items: PROJECT_SCHEMA }, smaller_items: { type: "array", items: str } }, required: ["projects"] },
    annotations: DATA,
  },
  {
    name: "get_project",
    title: "One project in detail",
    description: "One project by id (from list_projects, e.g. \"project-2\"): all labelled excerpts, verbatim. No model call.",
    inputSchema: { type: "object", properties: { id: { type: "string", pattern: "^project-\\d{1,2}$" } }, required: ["id"], additionalProperties: false },
    outputSchema: PROJECT_SCHEMA,
    annotations: DATA,
  },
  {
    name: "get_skills",
    title: "Self-rated skills",
    description: `The candidate's self-rated skills table (${SKILL_SCALE}; level null = not self-rated), with notes. No model call.`,
    inputSchema: NO_ARGS,
    outputSchema: {
      type: "object",
      properties: { scale: str, skills: { type: "array", items: { type: "object", properties: { skill: str, level: { type: ["number", "null"] }, notes: str }, required: ["skill", "level", "notes"] } } },
      required: ["scale", "skills"],
    },
    annotations: DATA,
  },
  {
    name: "get_limitations",
    title: "Stated limitations and gaps",
    description: "The limitations the candidate states up front (e.g. no model training, no AWS/Azure), verbatim. No model call.",
    inputSchema: NO_ARGS,
    outputSchema: { type: "object", properties: { limitations: { type: "array", items: { type: "object", properties: { title: str, detail: str }, required: ["title", "detail"] } } }, required: ["limitations"] },
    annotations: DATA,
  },
  {
    name: "get_logistics",
    title: "Logistics",
    description:
      "Location, notice period, contract, interview format, contact. Items the candidate keeps for a direct conversation (salary/rates, hours per week) " +
      "come back with disclosed=false: ask the candidate. No model call.",
    inputSchema: NO_ARGS,
    outputSchema: {
      type: "object",
      properties: { logistics: { type: "array", items: { type: "object", properties: { item: str, value: str, disclosed: { type: "boolean" } }, required: ["item", "value", "disclosed"] } } },
      required: ["logistics"],
    },
    annotations: DATA,
  },
];

const MATCH = {
  name: "match_job_requirements",
  title: "Match job requirements to evidence",
  description:
    `For each job requirement (1–${MATCH_LIMITS.requirements}, one per item, ≤${MATCH_LIMITS.chars} chars), returns met / partial / no_evidence / not_met with verbatim quotes from the profile. ` +
    "The server checks every quote against the profile and drops any it can't find; a requirement without a verified quote is no_evidence, whatever the model said. " +
    "Three independent passes run in parallel; each row's status is their median and `stability` says how many agreed (e.g. 2/3). A failed pass is retried once; `passes` says how many were combined and `degraded` marks fewer than 3. " +
    "Counts as one question against the token's daily limit (all three passes count against the dollar caps). Pass the requirements themselves, not a whole job post.",
  inputSchema: {
    type: "object",
    properties: {
      requirements: { type: "array", minItems: 1, maxItems: MATCH_LIMITS.requirements, items: { type: "string", minLength: 1, maxLength: MATCH_LIMITS.chars } },
      language: { type: "string", enum: ["en", "pl"], description: "Language of the notes (quotes stay in the profile's English). Default en." },
    },
    required: ["requirements"],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    properties: {
      summary: { type: "object", properties: { met: { type: "integer" }, partial: { type: "integer" }, no_evidence: { type: "integer" }, not_met: { type: "integer" } }, required: ["met", "partial", "no_evidence", "not_met"] },
      passes: { type: "integer", description: "How many independent passes returned a readable result (normally 3; a failed pass is retried once)." },
      degraded: { type: "boolean", description: "Present and true when fewer than 3 passes could be combined." },
      results: {
        type: "array",
        items: {
          type: "object",
          properties: {
            requirement: str, status: { type: "string", enum: ["met", "partial", "no_evidence", "not_met"], description: "not_met: the profile says he doesn't have it; no_evidence: the profile doesn't say either way." }, note: str,
            stability: { type: "string", description: "How many of the independent passes reached this status, e.g. 2/3." },
            evidence: { type: "array", items: { type: "object", properties: { quote: str, section: str }, required: ["quote", "section"] } },
          },
          required: ["requirement", "status", "evidence", "note", "stability"],
        },
      },
    },
    required: ["summary", "results", "passes"],
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: false },
};

const GITHUB = {
  name: "get_github_activity",
  title: "Live GitHub activity of the public repos",
  description:
    `Live metadata of the candidate's public repos named in the profile (${PUBLIC_REPOS.join(", ")}): language, stars, created and last push dates, ` +
    "fetched from the GitHub API (cached up to an hour). Only metadata: no descriptions or commit messages. No model call.",
  inputSchema: NO_ARGS,
  outputSchema: {
    type: "object",
    properties: {
      user: str, fetched_at: str, unavailable: { type: "array", items: str },
      repos: { type: "array", items: { type: "object", properties: { repo: str, url: str, language: { type: ["string", "null"] }, stars: { type: "number" }, created: str, last_push: str, archived: { type: "boolean" } }, required: ["repo", "url", "language", "stars", "created", "last_push", "archived"] } },
    },
    required: ["user", "fetched_at", "repos", "unavailable"],
  },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
};

const TOOLS = [ASK, MATCH, ...DATA_TOOLS, GITHUB];
const PROFILE_URI = "candidate://profile";

/** Structured result: JSON text for older clients plus structuredContent (MCP 2025-06-18+). */
const structured = (data: Record<string, unknown>) => ({ content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data, isError: false });
const toolError = (text: string) => ({ content: [{ type: "text", text }], isError: true });

function dataTool(name: string, args: Record<string, unknown>): Record<string, unknown> | string {
  const extra = (allowed: string[]) => Object.keys(args).filter((k) => !allowed.includes(k));
  switch (name) {
    case "list_projects": {
      const bad = extra(["tech", "status"]);
      if (bad.length) return `invalid_arguments: unknown field(s): ${bad.join(", ")}.`;
      if (args.tech !== undefined && (typeof args.tech !== "string" || args.tech.length > 60)) return "invalid_arguments: tech must be a string of at most 60 characters.";
      if (args.status !== undefined && args.status !== "in production" && args.status !== "any") return 'invalid_arguments: status must be "in production" or "any".';
      const tech = typeof args.tech === "string" ? args.tech.trim().toLowerCase() : "";
      const projects = parseProjects().filter((p) =>
        (!tech || [p.title, ...Object.values(p.fields)].join(" ").toLowerCase().includes(tech)) &&
        (args.status !== "in production" || p.status === "in production"));
      return { projects, ...(tech || args.status === "in production" ? {} : { smaller_items: smallerItems() }) };
    }
    case "get_project": {
      if (extra(["id"]).length || typeof args.id !== "string") return 'invalid_arguments: pass {"id": "project-N"} (ids come from list_projects).';
      const p = parseProjects().find((x) => x.id === args.id);
      return p ? (p as unknown as Record<string, unknown>) : `invalid_arguments: no project "${args.id}". Ids: ${parseProjects().map((x) => x.id).join(", ")}.`;
    }
    case "get_skills":
      return extra([]).length ? "invalid_arguments: this tool takes no arguments." : { scale: SKILL_SCALE, skills: parseSkills() };
    case "get_limitations":
      return extra([]).length ? "invalid_arguments: this tool takes no arguments." : { limitations: parseLimitations() };
    case "get_logistics":
      return extra([]).length ? "invalid_arguments: this tool takes no arguments." : { logistics: parseLogistics() };
  }
  return "invalid_arguments: unknown tool.";
}

type JsonRpcId = string | number | null;
interface RpcRequest {
  jsonrpc: "2.0";
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

const ok = (id: JsonRpcId, result: unknown) => Response.json({ jsonrpc: "2.0", id, result });
const fail = (id: JsonRpcId, code: number, message: string, status = 200) =>
  Response.json({ jsonrpc: "2.0", id, error: { code, message } }, { status });

export async function handleMcp(
  env: Env,
  label: string,
  body: unknown,
  requestId: string,
  protocolHeader?: string,
  keepAlive: <T>(p: Promise<T>) => Promise<T> = (p) => p,
): Promise<Response> {
  if (Array.isArray(body)) return fail(null, -32600, "Batch requests are not supported.", 400);
  if (typeof body !== "object" || body === null || (body as RpcRequest).jsonrpc !== "2.0") {
    return fail(null, -32600, "Invalid JSON-RPC 2.0 request.", 400);
  }
  const msg = body as RpcRequest;
  // Notifications (no id) and responses (result/error, no method) are acknowledged without a body.
  const isResponse = msg.method === undefined && ("result" in msg || "error" in msg);
  if (msg.method === undefined && !isResponse) return fail(msg.id ?? null, -32600, "Invalid request: no method.", 400);
  if (msg.id === undefined || isResponse) return new Response(null, { status: 202 });
  if (protocolHeader && !SUPPORTED_VERSIONS.includes(protocolHeader)) {
    const rid = typeof msg.id === "string" || typeof msg.id === "number" ? msg.id : null;
    return fail(rid, -32600, `Unsupported MCP-Protocol-Version. Supported: ${SUPPORTED_VERSIONS.join(", ")}.`, 400);
  }
  if (typeof msg.method !== "string") return fail(msg.id ?? null, -32600, "Invalid request: method must be a string.", 400);
  if (msg.id === null || (typeof msg.id !== "string" && typeof msg.id !== "number")) {
    return fail(null, -32600, "Request id must be a string or number.", 400);
  }
  const id = msg.id;

  switch (msg.method) {
    case "initialize": {
      const requested = String(msg.params?.protocolVersion ?? "");
      return ok(id, {
        protocolVersion: SUPPORTED_VERSIONS.includes(requested) ? requested : SUPPORTED_VERSIONS[0],
        capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
        serverInfo: { name: "candidate-recruitment-agent", version: "1.0.0" },
        instructions:
          "Facts about one job candidate. For structured data with no model call use list_projects, get_project, get_skills, get_limitations, get_logistics. " +
          "To check a job post use match_job_requirements (verified quotes). For open questions use ask_candidate (pass history for follow-ups). " +
          "The full reviewed profile is also a resource (candidate://profile). Rate- and cost-limited; nothing is invented: unknown facts are stated as unknown.",
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: TOOLS });
    case "resources/list":
      return ok(id, { resources: [{ uri: PROFILE_URI, name: "profile", title: "The candidate's reviewed profile", description: "The whole profile the agent answers from (Markdown, first person). Not secret.", mimeType: "text/markdown" }] });
    case "resources/templates/list":
      return ok(id, { resourceTemplates: [] });
    case "resources/read": {
      if (msg.params?.uri !== PROFILE_URI) return fail(id, -32002, `Resource not found. Available: ${PROFILE_URI}.`);
      return ok(id, { contents: [{ uri: PROFILE_URI, mimeType: "text/markdown", text: PROFILE_MARKDOWN }] });
    }
    case "tools/call": {
      const name = msg.params?.name;
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      if (typeof args !== "object" || args === null || Array.isArray(args)) return ok(id, toolError("invalid_arguments: arguments must be an object."));
      if (DATA_TOOLS.some((t) => t.name === name)) {
        const out = dataTool(String(name), args);
        return ok(id, typeof out === "string" ? toolError(out) : structured(out));
      }
      if (name === GITHUB.name) {
        if (Object.keys(args).length) return ok(id, toolError("invalid_arguments: this tool takes no arguments."));
        return ok(id, structured({ ...(await githubActivity(env, requestId)) }));
      }
      if (name === MATCH.name) {
        let parsed;
        try {
          parsed = parseRequirements(args);
        } catch (err) {
          if (err instanceof MatchInputError) return ok(id, toolError(`invalid_arguments: ${err.message}`));
          throw err;
        }
        const started = Date.now();
        const out = await keepAlive(matchRequirements(env, label, requestId, parsed.requirements, parsed.language));
        void keepAlive(audit(env, {
          requestId, label, channel: "mcp-match", question: parsed.requirements.join("\n"), historyTurns: 0, ms: Date.now() - started,
          status: out.ok ? "ok" : out.error, ...(out.ok ? { answer: JSON.stringify(out.summary) } : {}),
        }));
        return ok(id, out.ok ? structured({ summary: out.summary, results: out.results, passes: out.passes, ...(out.degraded ? { degraded: true } : {}) }) : toolError(`${out.error}: ${out.hint}`));
      }
      if (name !== ASK.name) return fail(id, -32602, `Unknown tool. Available: ${TOOLS.map((t) => t.name).join(", ")}.`);
      let input;
      try {
        input = parseChatInput(msg.params?.arguments ?? {});
      } catch (err) {
        // A tool-execution error, not a protocol error: the calling model reads it and can fix its arguments (MCP 2025-11-25).
        if (err instanceof InputError) return ok(id, { content: [{ type: "text", text: `invalid_arguments: ${err.message}` }], isError: true });
        throw err;
      }
      const started = Date.now();
      const out = await keepAlive(answer(env, label, input, requestId));
      void keepAlive(audit(env, {
        requestId, label, channel: "mcp", question: input.question, historyTurns: input.history.length, ms: Date.now() - started, usd: out.timings.usd,
        ...(out.ok
          ? { status: out.blocked ? "blocked" : "ok", answer: out.answer, unknown: out.unknown.length, corrections: out.corrections.length }
          : { status: out.error }),
      }, input.history.map((h) => h.content).join("\n")));
      if (out.ok) {
        const data = { answer: out.answer, unknown: out.unknown, ...(out.unanswered ? { unanswered: out.unanswered } : {}), corrections: out.corrections, sources: out.sources, ...(out.options ? { options: out.options } : {}) };
        // First block: the readable answer (what most clients show); second: the serialized structured result (MCP spec).
        return ok(id, { content: [{ type: "text", text: out.answer }, { type: "text", text: JSON.stringify(data) }], structuredContent: data, isError: false });
      }
      return ok(id, toolError(`${out.error}: ${out.hint}`));
    }
    default:
      return fail(id, -32601, `Method not found: ${msg.method}`);
  }
}
