#!/usr/bin/env node
/**
 * Phase 4 step 6: the owner's live check of Ask Dapty. Never in CI: it
 * runs only with APTY_LIVE_ASK_DAPTY=1 set. It sends one question, as the
 * Agent sends it (browser-runtime `ask-dapty/client.ts`: the stream route,
 * then the one-shot route when the stream does not open, gives a 4xx or
 * is not an event stream), and prints status and timing only: HTTP status,
 * whether the body was an event stream, milliseconds to the headers, the
 * first byte and the end, the byte count, and whether a final answer came.
 * The question and the answer are never printed or stored.
 *
 * Ask only a synthetic question (the default is one): this script is not
 * the Agent, and nothing here redacts.
 *
 *   APTY_LIVE_ASK_DAPTY=1 node tooling/scripts/live-ask-dapty.mjs --built-in --version 5.x
 *   APTY_LIVE_ASK_DAPTY=1 node tooling/scripts/live-ask-dapty.mjs \
 *     --backend https://<ai backend> --kb-tenant <uuid> --app <uuid> \
 *     --env <id> --type GENERIC --version 4.x
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { argsOf } from "./smoke-real-tenant.mjs";

export const OPT_IN = "APTY_LIVE_ASK_DAPTY";
export const SYNTHETIC_QUESTION = "How do I create a workflow?";
/** The client's limits (`ASK_DAPTY_LIMITS`, `ask-dapty/client.ts`). */
const LIMITS = { openMs: 5_000, idleMs: 20_000, maxBytes: 256 * 1024 };
const MAX_QUESTION = 2_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORG_POLICY = new URL(
  "../../packages/agent-core/src/config/org-policy.ts",
  import.meta.url,
);

/** `BUILT_IN_ASK_DAPTY` as agent-core's `org-policy.ts` holds it (read from its text). */
export function builtInPolicy(text = readFileSync(ORG_POLICY, "utf8")) {
  const start = text.indexOf("export const BUILT_IN_ASK_DAPTY");
  const block = start < 0 ? "" : text.slice(start, text.indexOf("});", start));
  const value = (key) => new RegExp(`${key}: "([^"]+)"`).exec(block)?.[1];
  const ids = /kbApplicationIds:[^}]*/.exec(block)?.[0] ?? "";
  const app = (version) =>
    new RegExp(`"${version.replace(".", "\\.")}": "([^"]+)"`).exec(ids)?.[1];
  const policy = {
    aiBackendURL: value("aiBackendURL"),
    kbTenantId: value("kbTenantId"),
    kbApplicationIds: { "4.x": app("4.x"), "5.x": app("5.x") },
    envId: value("envId"),
    applicationType: value("applicationType"),
  };
  if (!policy.aiBackendURL || !policy.kbTenantId || !policy.envId) {
    throw new Error("BUILT_IN_ASK_DAPTY not found in org-policy.ts");
  }
  return policy;
}

function originOf(url) {
  const parsed = new URL(String(url ?? ""));
  const loopback = ["127.0.0.1", "localhost"].includes(parsed.hostname);
  if (parsed.protocol !== "https:" && !loopback) {
    throw new Error("--backend must be https");
  }
  if (parsed.pathname !== "/" || parsed.search || parsed.username) {
    throw new Error("--backend is an origin only");
  }
  return parsed.origin;
}

/** The two routes and the request, as `askDaptyRequestOf` and `REQUEST_INIT` build them. */
export function askDaptyRequest(policy, version, question) {
  const applicationId = policy.kbApplicationIds?.[version];
  if (!UUID.test(policy.kbTenantId ?? "") || !UUID.test(applicationId ?? "")) {
    throw new Error(`no KB tenant or ${version} application ID`);
  }
  if (question.length > MAX_QUESTION)
    throw new Error("the question is too long");
  const base = `${originOf(policy.aiBackendURL)}/ai-service/api/v1/ai/${encodeURIComponent(policy.kbTenantId)}/widget/chat`;
  const query = `?applicationId=${encodeURIComponent(applicationId)}`;
  return {
    streamUrl: `${base}/stream${query}`,
    oneShotUrl: `${base}${query}`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      body: JSON.stringify({
        message: question,
        context: [],
        envId: policy.envId,
        applicationType: policy.applicationType,
      }),
    },
  };
}

/** Whether a chunk of SSE text holds a `done` frame; nothing of it is kept. */
function holdsDone(lines) {
  return lines.some((line) => {
    if (!line.startsWith("data:")) return false;
    try {
      return JSON.parse(line.slice(5).trim())?.type === "done";
    } catch {
      return false;
    }
  });
}

/** One call, timed; the body is counted and scanned for a final answer, never kept. */
export async function timeCall(fetchImpl, url, init, { stream, now }) {
  const started = now();
  const since = () => Math.round(now() - started);
  const controller = new AbortController();
  let idle = setTimeout(() => controller.abort(), LIMITS.idleMs);
  const poke = () => {
    clearTimeout(idle);
    idle = setTimeout(() => controller.abort(), LIMITS.idleMs);
  };
  let openTimer;
  try {
    const opened = await Promise.race([
      fetchImpl(url, { ...init, signal: controller.signal }),
      ...(stream
        ? [
            new Promise((resolve) => {
              openTimer = setTimeout(
                () => resolve("open-timeout"),
                LIMITS.openMs,
              );
            }),
          ]
        : []),
    ]);
    clearTimeout(openTimer);
    if (opened === "open-timeout") {
      controller.abort();
      return { outcome: "open_timeout", headersMs: null };
    }
    const response = opened;
    const result = {
      status: response.status,
      eventStream:
        response.headers.get("content-type")?.includes("text/event-stream") ===
        true,
      headersMs: since(),
      firstByteMs: null,
      endMs: null,
      bytes: 0,
      answered: false,
    };
    if (!response.body) return { ...result, endMs: since() };
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let pending = "";
    let tail = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      poke();
      result.firstByteMs ??= since();
      result.bytes += value.byteLength;
      if (result.bytes > LIMITS.maxBytes) {
        controller.abort();
        return { ...result, outcome: "too_large", endMs: since() };
      }
      if (stream) {
        const lines = (pending + decoder.decode(value, { stream: true })).split(
          /\r?\n/,
        );
        pending = lines.pop() ?? "";
        if (holdsDone(lines)) result.answered = true;
      } else {
        tail += decoder.decode(value, { stream: true });
      }
    }
    if (stream && holdsDone([pending])) result.answered = true;
    if (!stream) {
      try {
        result.answered = typeof JSON.parse(tail)?.reply === "string";
      } catch {
        result.answered = false;
      }
      tail = "";
    }
    return { ...result, outcome: "read", endMs: since() };
  } catch (error) {
    return {
      outcome: controller.signal.aborted ? "timeout" : "network",
      error: error?.name ?? "Error",
      headersMs: null,
    };
  } finally {
    clearTimeout(openTimer);
    clearTimeout(idle);
  }
}

/** Why the client would leave the stream for the one-shot route, or undefined. */
function fallbackOf(stream) {
  if (stream.outcome === "open_timeout")
    return "the stream did not open in 5 s";
  if (stream.status >= 400 && stream.status < 500)
    return `stream HTTP ${stream.status}`;
  if (stream.status === 200 && !stream.eventStream)
    return "not an event stream";
  return undefined;
}

export async function liveAskDapty({
  policy,
  version,
  question = SYNTHETIC_QUESTION,
  fetchImpl = fetch,
  now = () => performance.now(),
}) {
  const request = askDaptyRequest(policy, version, question);
  const stream = await timeCall(fetchImpl, request.streamUrl, request.init, {
    stream: true,
    now,
  });
  const fallback = fallbackOf(stream);
  const oneShot = fallback
    ? await timeCall(fetchImpl, request.oneShotUrl, request.init, {
        stream: false,
        now,
      })
    : undefined;
  return {
    version,
    stream,
    ...(fallback ? { fallback, oneShot } : {}),
    sentCredentials: false,
  };
}

function policyOf(args) {
  if (args["built-in"] === true) return builtInPolicy();
  const version = args.version ?? "5.x";
  return {
    aiBackendURL: args.backend,
    kbTenantId: args["kb-tenant"],
    kbApplicationIds: { [version]: args.app },
    envId: args.env,
    applicationType: args.type ?? "GENERIC",
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (process.env[OPT_IN] !== "1") {
    process.stderr.write(
      `Live call, never in CI: set ${OPT_IN}=1 to send one synthetic question to Ask Dapty.\n`,
    );
    process.exit(2);
  }
  const args = argsOf(process.argv.slice(2));
  Promise.resolve()
    .then(() =>
      liveAskDapty({
        policy: policyOf(args),
        version: args.version ?? "5.x",
        ...(typeof args.question === "string"
          ? { question: args.question }
          : {}),
      }),
    )
    .then((report) =>
      process.stdout.write(`${JSON.stringify(report, null, 2)}\n`),
    )
    .catch((error) => {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 1;
    });
}
