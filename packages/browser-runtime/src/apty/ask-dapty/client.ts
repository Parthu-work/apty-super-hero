/**
 * The Ask Dapty client (SE flow WP11): one question to the ai-service
 * widget chat, read the way the player reads it
 * (apty-dap: apps/player/src/common/widget-chat-stream.ts:18-64@dc502c81),
 * with the one-shot route as the fallback when the stream fails before the
 * server accepts it
 * (apps/player/src/main-content-script/api-client/widget-chat-api-client.service.ts:55-88@dc502c81).
 * Owner A4 (2026-12-05): once 2xx headers arrive the question is never posted
 * again; the SE asks again with Retry.
 *
 * Only the masked question leaves: no user ID, chat ID, cookie or page data.
 */
import {
  type AptyVersion,
  type AskDaptyFrame,
  type AskDaptyOutcome,
  type AskDaptyPolicy,
  type AskDaptyReply,
  type ClassifyOptions,
  classifyAskDapty,
} from "@apty/agent-core";
import { redactText } from "../../runtime/redaction-mode.js";

const ASK_DAPTY_LIMITS = {
  /** The stream has this long to answer with headers before the one-shot route is tried. */
  openMs: 5_000,
  /** No frame (or no one-shot answer) for this long ends the call as a timeout. */
  idleMs: 20_000,
  /** A reply bigger than this is not read on. */
  maxBytes: 256 * 1024,
  maxQuestionChars: 2_000,
} as const;

interface AskDaptyRequest {
  policy: Readonly<AskDaptyPolicy>;
  version: AptyVersion;
  question: string;
}

export interface AskDaptyClientOptions extends ClassifyOptions {
  fetch?: typeof fetch;
  /** Masks the question at the case's redaction level. */
  redact?: (text: string) => string;
  signal?: AbortSignal;
  limits?: Partial<typeof ASK_DAPTY_LIMITS>;
}

/** The request the client sends. */
function askDaptyRequestOf(
  { policy, version, question }: AskDaptyRequest,
  redact: (text: string) => string = redactText,
  maxQuestionChars: number = ASK_DAPTY_LIMITS.maxQuestionChars,
): { streamUrl: string; oneShotUrl: string; body: string } | null {
  const applicationId = policy.kbApplicationIds[version];
  if (!applicationId) return null;
  const base = `${policy.aiBackendURL}/ai-service/api/v1/ai/${encodeURIComponent(policy.kbTenantId)}/widget/chat`;
  const query = `?applicationId=${encodeURIComponent(applicationId)}`;
  return {
    streamUrl: `${base}/stream${query}`,
    oneShotUrl: `${base}${query}`,
    // An empty context makes the ai-service also title the chat (a second
    // model call); a made-up history to avoid it could change the answer,
    // so the cost is accepted and the caller asks once per changed question.
    body: JSON.stringify({
      message: redact(question.slice(0, maxQuestionChars)),
      context: [],
      envId: policy.envId,
      applicationType: policy.applicationType,
    }),
  };
}

const REQUEST_INIT = {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  credentials: "omit",
  cache: "no-store",
  redirect: "error",
  referrerPolicy: "no-referrer",
} as const satisfies RequestInit;

class CallTimeout extends Error {}
class TooLarge extends Error {}

const frameOf = (data: string): AskDaptyFrame | null => {
  let json: unknown;
  try {
    json = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof json !== "object" || json === null) return null;
  const frame = json as Record<string, unknown>;
  const text = (key: string) =>
    typeof frame[key] === "string" ? (frame[key] as string) : undefined;
  switch (frame.type) {
    case "token":
      return { type: "token", content: text("content") ?? "" };
    case "tool_start":
    case "tool_end": {
      const name = text("name");
      return name === undefined ? null : { type: frame.type, name };
    }
    case "done": {
      const reply = text("reply");
      if (reply === undefined) return null;
      const suggestions = Array.isArray(frame.suggestions)
        ? frame.suggestions.length
        : 0;
      return { type: "done", reply, suggestions };
    }
    case "title":
      return { type: "title", title: text("title") ?? "" };
    case "error":
      return { type: "error", message: text("message") ?? "" };
    default:
      return null;
  }
};

/**
 * `data:` payloads of an SSE byte stream, per the WHATWG event-stream
 * rules: lines end in CR, LF or CRLF (split across chunks too), a blank
 * line ends an event, `:` starts a comment, other fields are ignored.
 */
/** @internal */
export async function* sseData(
  body: ReadableStream<Uint8Array>,
  maxBytes: number,
  signal?: AbortSignal,
): AsyncGenerator<string> {
  signal?.throwIfAborted();
  const reader = body.getReader();
  // Node's fetch errors the body on abort only while it can still reach the
  // Response through a WeakRef; once that is collected an abort would leave
  // the read hanging, so the reader is cancelled here.
  const onAbort = () => {
    reader.cancel(signal?.reason).catch(() => undefined);
  };
  signal?.addEventListener("abort", onAbort, { once: true });
  const decoder = new TextDecoder();
  let buffer = "";
  let data: string[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) return;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new TooLarge();
      buffer += decoder.decode(value, { stream: true });
      for (;;) {
        const end = buffer.search(/[\r\n]/);
        if (end === -1) break;
        // A CR at the very end may be the first half of a CRLF still in flight.
        if (buffer[end] === "\r" && end === buffer.length - 1) break;
        const line = buffer.slice(0, end);
        const width = buffer.startsWith("\r\n", end) ? 2 : 1;
        buffer = buffer.slice(end + width);
        if (line === "") {
          if (data.length > 0) yield data.join("\n");
          data = [];
        } else if (line.startsWith("data:")) {
          data.push(line.slice(line.startsWith("data: ") ? 6 : 5));
        } else if (line === "data") {
          data.push("");
        }
      }
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
    reader.cancel().catch(() => undefined);
  }
}

async function readBounded(
  response: Response,
  maxBytes: number,
): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new TooLarge();
      chunks.push(value);
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }
  const all = new Uint8Array(bytes);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder().decode(all);
}

/** An abort controller that fires after `ms` of silence; `poke` restarts the wait. */
function idleTimer(ms: number, parent?: AbortSignal) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fire = () => controller.abort(new CallTimeout());
  const poke = () => {
    clearTimeout(timer);
    timer = setTimeout(fire, ms);
  };
  const onParentAbort = () => controller.abort(parent?.reason);
  parent?.addEventListener("abort", onParentAbort, { once: true });
  if (parent?.aborted) onParentAbort();
  poke();
  return {
    signal: controller.signal,
    poke,
    stop: () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", onParentAbort);
    },
  };
}

type StreamResult = AskDaptyReply | { fallback: true };

async function readStream(
  url: string,
  body: string,
  fetchImpl: typeof fetch,
  limits: typeof ASK_DAPTY_LIMITS,
  signal?: AbortSignal,
): Promise<StreamResult> {
  const idle = idleTimer(limits.idleMs, signal);
  const reply: AskDaptyReply = { route: "stream", suggestions: 0, tools: [] };
  let openTimer: ReturnType<typeof setTimeout> | undefined;
  const openTimedOut = new Promise<"open-timeout">((resolve) => {
    openTimer = setTimeout(() => resolve("open-timeout"), limits.openMs);
  });
  const request = new AbortController();
  const onIdleAbort = () => request.abort(idle.signal.reason);
  idle.signal.addEventListener("abort", onIdleAbort, { once: true });
  try {
    const raced = await Promise.race([
      fetchImpl(url, { ...REQUEST_INIT, body, signal: request.signal }),
      openTimedOut,
    ]);
    if (raced === "open-timeout") {
      request.abort();
      return { fallback: true };
    }
    clearTimeout(openTimer);
    const response = raced;
    const isSse = response.headers
      .get("content-type")
      ?.includes("text/event-stream");
    if (!response.ok) {
      response.body?.cancel().catch(() => undefined);
      if (response.status >= 400 && response.status < 500)
        return { fallback: true };
      return { ...reply, error: { reason: "http", status: response.status } };
    }
    // A proxy error page can come back as a 200 (the player's check, widget-chat-stream.ts:35-38).
    if (!isSse || !response.body) {
      response.body?.cancel().catch(() => undefined);
      return { ...reply, error: { reason: "no_done" } };
    }
    for await (const data of sseData(
      response.body,
      limits.maxBytes,
      request.signal,
    )) {
      const frame = frameOf(data);
      if (!frame) continue;
      idle.poke();
      if (frame.type === "tool_start") reply.tools.push(frame.name);
      else if (frame.type === "error") {
        return { ...reply, error: { reason: "error_event" } };
      } else if (frame.type === "done") {
        // `done.reply` is authoritative; what follows (the chat title) is not needed.
        return { ...reply, reply: frame.reply, suggestions: frame.suggestions };
      }
    }
    return { ...reply, error: { reason: "no_done" } };
  } catch (error) {
    return { ...reply, error: { reason: reasonOf(error, idle.signal) } };
  } finally {
    clearTimeout(openTimer);
    idle.stop();
    idle.signal.removeEventListener("abort", onIdleAbort);
  }
}

function reasonOf(
  error: unknown,
  signal: AbortSignal,
): "timeout" | "too_large" | "network" {
  if (error instanceof TooLarge) return "too_large";
  if (error instanceof CallTimeout || signal.reason instanceof CallTimeout) {
    return "timeout";
  }
  return "network";
}

async function readOneShot(
  url: string,
  body: string,
  fetchImpl: typeof fetch,
  limits: typeof ASK_DAPTY_LIMITS,
  signal?: AbortSignal,
): Promise<AskDaptyReply> {
  const idle = idleTimer(limits.idleMs, signal);
  const reply: AskDaptyReply = { route: "one_shot", suggestions: 0, tools: [] };
  try {
    const response = await fetchImpl(url, {
      ...REQUEST_INIT,
      body,
      signal: idle.signal,
    });
    if (!response.ok) {
      response.body?.cancel().catch(() => undefined);
      return { ...reply, error: { reason: "http", status: response.status } };
    }
    const json: unknown = JSON.parse(
      await readBounded(response, limits.maxBytes),
    );
    const record = (json ?? {}) as Record<string, unknown>;
    if (typeof record.reply !== "string") {
      return { ...reply, error: { reason: "no_done" } };
    }
    return {
      ...reply,
      reply: record.reply,
      suggestions: Array.isArray(record.suggestions)
        ? record.suggestions.length
        : 0,
    };
  } catch (error) {
    if (error instanceof SyntaxError)
      return { ...reply, error: { reason: "no_done" } };
    return { ...reply, error: { reason: reasonOf(error, idle.signal) } };
  } finally {
    idle.stop();
  }
}

/** One Ask Dapty call: the stream, or the one-shot route once when the stream fails before it is accepted. */
async function fetchAskDaptyReply(
  request: AskDaptyRequest,
  options: AskDaptyClientOptions = {},
): Promise<AskDaptyReply | null> {
  const limits = { ...ASK_DAPTY_LIMITS, ...options.limits };
  const built = askDaptyRequestOf(
    request,
    options.redact,
    limits.maxQuestionChars,
  );
  if (!built) return null;
  const fetchImpl = options.fetch ?? fetch.bind(globalThis);
  const streamed = await readStream(
    built.streamUrl,
    built.body,
    fetchImpl,
    limits,
    options.signal,
  );
  if (!("fallback" in streamed)) return streamed;
  return readOneShot(
    built.oneShotUrl,
    built.body,
    fetchImpl,
    limits,
    options.signal,
  );
}

/**
 * Ask Dapty's outcome for the case: `not_set_up` without a KB tenant (no call made).
 * @internal
 */
export async function askDapty(
  policy: Readonly<AskDaptyPolicy> | null,
  version: AptyVersion,
  question: string,
  options: AskDaptyClientOptions = {},
): Promise<AskDaptyOutcome> {
  if (!policy) return { kind: "not_set_up", reason: "no_policy" };
  const reply = await fetchAskDaptyReply(
    { policy, version, question },
    options,
  );
  if (!reply)
    return { kind: "not_set_up", reason: "no_application_for_version" };
  const verdict = classifyAskDapty(reply, options);
  const shown =
    verdict.kind === "kb_answer" || verdict.kind === "web_or_unknown";
  return {
    ...verdict,
    route: reply.route,
    ...(shown && reply.reply !== undefined ? { reply: reply.reply } : {}),
  };
}

/**
 * Asks once per changed question (AUDIT-CORRECTIONS A11): the same
 * version and masked question reuse the call in flight or its outcome.
 */
export function createAskDaptyAsker(options: AskDaptyClientOptions = {}) {
  let last:
    | { key: string; outcome: Promise<AskDaptyOutcome>; signal?: AbortSignal }
    | undefined;
  const redact = options.redact ?? redactText;
  return (
    policy: Readonly<AskDaptyPolicy> | null,
    version: AptyVersion,
    question: string,
    signal?: AbortSignal,
    { retry = false }: { retry?: boolean } = {},
  ): Promise<AskDaptyOutcome> => {
    const key = JSON.stringify([
      policy,
      version,
      redact(question.trim().replace(/\s+/g, " ")),
    ]);
    // A closed case's answer is never handed to the next one.
    if (retry || last?.key !== key || last.signal?.aborted) {
      last = {
        key,
        outcome: askDapty(policy, version, question, {
          ...options,
          ...(signal ? { signal } : {}),
        }),
        ...(signal ? { signal } : {}),
      };
    }
    return last.outcome;
  };
}
