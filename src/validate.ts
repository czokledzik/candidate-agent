export const LIMITS = {
  // Generous enough for the maximum conversation even with every character \u-escaped (Python's json.dumps default).
  bodyBytes: 64 * 1024,
  questionChars: 1500,
  historyTurns: 6, // user+assistant pairs
  historyMessageChars: 2000,
  totalChars: 8000,
} as const;

export interface Turn {
  role: "user" | "assistant";
  content: string;
}

export interface ChatInput {
  question: string;
  history: Turn[];
}

export class InputError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 413 = 400,
  ) {
    super(message);
  }
}

/**
 * Invisible characters carry nothing a recruiter means to ask: zero-width space/joiners, word joiner, BOM,
 * soft hyphen, bidi embeddings/overrides/isolates, and Unicode tag characters (used to hide instructions).
 */
const INVISIBLE = /[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u{E0000}-\u{E007F}]/gu;
const clean = (s: string) => s.replace(INVISIBLE, "");
/** Limits count characters as people see them (code points), so an emoji counts once, not twice. */
const chars = (s: string) => [...s].length;

/** Validates the untrusted request body. Throws InputError with a message safe to show the caller. */
export function parseChatInput(raw: unknown): ChatInput {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new InputError('Body must be a JSON object like {"question": "..."}.');
  }
  const body = raw as Record<string, unknown>;
  const allowed = new Set(["question", "history"]);
  for (const key of Object.keys(body)) {
    if (!allowed.has(key)) throw new InputError(`Unknown field "${key}". Allowed: question, history.`);
  }
  const { question: rawQuestion, history = [] } = body;
  const question = typeof rawQuestion === "string" ? clean(rawQuestion) : rawQuestion;
  if (typeof question !== "string" || question.trim() === "") {
    throw new InputError('"question" must be a non-empty string.');
  }
  if (chars(question) > LIMITS.questionChars) {
    throw new InputError(`"question" is too long (max ${LIMITS.questionChars} characters).`, 413);
  }
  if (!Array.isArray(history)) throw new InputError('"history" must be an array.');
  if (history.length > LIMITS.historyTurns * 2) {
    throw new InputError(`"history" is too long (max ${LIMITS.historyTurns} question/answer pairs).`, 413);
  }
  const turns: Turn[] = [];
  let total = chars(question);
  history.forEach((item, i) => {
    if (typeof item !== "object" || item === null) throw new InputError(`history[${i}] must be an object.`);
    const { role, content: rawContent, ...extra } = item as Record<string, unknown>;
    if (Object.keys(extra).length) throw new InputError(`history[${i}] may only have "role" and "content".`);
    const content = typeof rawContent === "string" ? clean(rawContent) : rawContent;
    const expected = i % 2 === 0 ? "user" : "assistant";
    if (role !== expected) {
      throw new InputError(`history[${i}].role must be "${expected}" (turns alternate, starting with "user").`);
    }
    if (typeof content !== "string") throw new InputError(`history[${i}].content must be a string.`);
    if (chars(content) > LIMITS.historyMessageChars) {
      throw new InputError(`history[${i}].content is too long (max ${LIMITS.historyMessageChars}).`, 413);
    }
    total += chars(content);
    turns.push({ role, content } as Turn);
  });
  if (history.length % 2 !== 0) throw new InputError('"history" must end with an "assistant" turn.');
  if (total > LIMITS.totalChars) {
    throw new InputError(`Conversation is too long (max ${LIMITS.totalChars} characters in total).`, 413);
  }
  return { question: question.trim(), history: turns };
}
