import type {
  AskDaptyClass,
  AskDaptyErrorReason,
  AskDaptyReply,
} from "./types.js";

/** apty-dap: apps/ai-service/src/api/ai-chat-widget/ai-chat-widget.service.ts:23-24@dc502c81. */
export const ASK_DAPTY_GIVE_UP_TEXT =
  "I couldn't find information about that in the available documentation. Could you rephrase, or check with your team?";

/**
 * Sent as a normal `done` when the answer call throws (AUDIT-CORRECTIONS
 * A11): apty-dap: apps/ai-service/src/api/ai-chat-widget/ai-chat-widget.service.ts:87-92@dc502c81.
 */
export const ASK_DAPTY_ERROR_REPLY =
  "Sorry, I was unable to generate a response. Please try again.";

/** apty-dap: apps/ai-service/src/api/ai-chat-widget/ai-chat-widget.service.ts:157@dc502c81. */
export const KNOWLEDGE_RETRIEVE_TOOL = "knowledge_retrieve";

const GIVE_UP_SIMILARITY = 0.9;

const normalise = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * 1 minus the edit distance over the longer length.
 * @internal
 */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const longer = Math.max(a.length, b.length);
  if (longer === 0) return 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
    }
    previous = current;
  }
  return 1 - (previous[b.length] ?? longer) / longer;
}

/**
 * The model writes the give-up text itself too (the prompt hands it the
 * text), so a near match counts; a reply with suggestions found something.
 */
function gaveUp(reply: string, suggestions: number): boolean {
  if (reply === ASK_DAPTY_GIVE_UP_TEXT) return true;
  if (suggestions > 0) return false;
  const text = normalise(reply);
  const target = normalise(ASK_DAPTY_GIVE_UP_TEXT);
  // Edit distance is quadratic; a reply this far off in length cannot reach 0.9.
  if (Math.abs(text.length - target.length) > target.length * 0.2) return false;
  return similarity(text, target) >= GIVE_UP_SIMILARITY;
}

const URL_PATTERN = /\bhttps?:\/\/[^\s<>()"'\]]+/gi;
const CITATION_MARKER = /\[\d{1,3}\]/;

function urlsOutside(reply: string, kbOrigins: readonly string[]): string[] {
  return (reply.match(URL_PATTERN) ?? []).filter((url) => {
    try {
      return !kbOrigins.includes(new URL(url).origin);
    } catch {
      return true;
    }
  });
}

export interface ClassifyOptions {
  /** Origins of the KB tenant's own documents: a link there is not a web result. */
  kbOrigins?: readonly string[];
}

/** WP11 item 3's table; pure, so the E2E and the unit tests agree on every class. */
export function classifyAskDapty(
  reply: AskDaptyReply,
  { kbOrigins = [] }: ClassifyOptions = {},
): { kind: AskDaptyClass; reason?: AskDaptyErrorReason; status?: number } {
  if (reply.error) {
    return {
      kind: "error",
      reason: reply.error.reason,
      status: reply.error.status,
    };
  }
  if (reply.reply === undefined) return { kind: "error", reason: "no_done" };
  if (normalise(reply.reply) === normalise(ASK_DAPTY_ERROR_REPLY)) {
    return { kind: "error", reason: "error_reply" };
  }
  if (gaveUp(reply.reply, reply.suggestions)) return { kind: "gave_up" };
  const retrieved = reply.tools.includes(KNOWLEDGE_RETRIEVE_TOOL);
  if (
    retrieved &&
    (CITATION_MARKER.test(reply.reply) ||
      urlsOutside(reply.reply, kbOrigins).length === 0)
  ) {
    return { kind: "kb_answer" };
  }
  return { kind: "web_or_unknown" };
}
