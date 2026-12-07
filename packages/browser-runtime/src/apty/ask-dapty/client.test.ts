import { once } from "node:events";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import {
  ASK_DAPTY_ERROR_REPLY,
  ASK_DAPTY_GIVE_UP_TEXT,
  type AskDaptyPolicy,
} from "@apty/agent-core";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { askDapty, createAskDaptyAsker, sseData } from "./client.js";

const TENANT = "0b7c2a2e-4c1d-4e59-9a55-1f7e1e3c0a11";
const APP_5X = "6f9d1c3e-2b4a-4c8d-9e7f-0a1b2c3d4e5f";
const FAST = { openMs: 150, idleMs: 300 };
const mask = (text: string) => text.replace(/\S+@\S+/g, "[email]");

type Mode =
  | "kb"
  | "give_up"
  | "error_event"
  | "error_reply"
  | "stall"
  | "never_opens"
  | "stream_400"
  | "stream_502"
  | "non_sse"
  | "huge";

interface Seen {
  method: string;
  path: string;
  cookie?: string;
  body: Record<string, unknown>;
}

const sse = (res: ServerResponse) =>
  res.writeHead(200, { "Content-Type": "text/event-stream" });
const frame = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;

/** The ai-service's two widget chat routes, as the controller serves them. */
function handle(mode: Mode, req: IncomingMessage, res: ServerResponse) {
  const stream = req.url?.includes("/widget/chat/stream") ?? false;
  if (!stream) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ reply: "One-shot answer [1].", suggestions: [] }));
    return;
  }
  switch (mode) {
    case "kb": {
      sse(res);
      const text =
        frame({ type: "tool_start", name: "knowledge_retrieve", args: {} }) +
        frame({ type: "tool_end", name: "knowledge_retrieve" }) +
        frame({ type: "token", content: "Open " }) +
        frame({
          type: "done",
          reply: "Open the Auto-trigger tab [1].",
          suggestions: [{}],
        }) +
        frame({ type: "title", title: "Auto-trigger" });
      // Frames split mid-line and mid-CRLF across writes.
      const crlf = text.replace(/\n/g, "\r\n");
      for (let at = 0; at < crlf.length; at += 7)
        res.write(crlf.slice(at, at + 7));
      res.end();
      return;
    }
    case "give_up":
      sse(res);
      res.end(
        frame({ type: "done", reply: ASK_DAPTY_GIVE_UP_TEXT, suggestions: [] }),
      );
      return;
    case "error_event":
      sse(res);
      res.end(
        frame({
          type: "error",
          message: "The assistant could not complete this reply.",
        }),
      );
      return;
    case "error_reply":
      sse(res);
      res.end(
        frame({ type: "done", reply: ASK_DAPTY_ERROR_REPLY, suggestions: [] }),
      );
      return;
    case "stall":
      sse(res);
      res.write(": comment\n\n");
      return;
    case "never_opens":
      return;
    case "stream_400":
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end("{}");
      return;
    case "stream_502":
      res.writeHead(502);
      res.end();
      return;
    case "non_sse":
      res.writeHead(200, { "Content-Type": "text/html" });
      res.end("<html>proxy</html>");
      return;
    case "huge":
      sse(res);
      res.end(frame({ type: "token", content: "x".repeat(300 * 1024) }));
      return;
  }
}

let server: Server;
let mode: Mode = "kb";
let seen: Seen[] = [];
let policy: AskDaptyPolicy;

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      seen.push({
        method: req.method ?? "",
        path: req.url ?? "",
        cookie: req.headers.cookie,
        body: JSON.parse(raw || "{}"),
      });
      // Each call on its own connection, so closing one between tests never breaks the next.
      res.setHeader("Connection", "close");
      handle(mode, req, res);
    });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  policy = {
    aiBackendURL: `http://127.0.0.1:${port}`,
    kbTenantId: TENANT,
    kbApplicationIds: { "5.x": APP_5X },
    envId: "prod",
    applicationType: "GENERIC",
  };
});

afterEach(async () => {
  seen = [];
  server.closeAllConnections();
  await new Promise((resolve) => setTimeout(resolve, 20));
});

afterAll(() => {
  server.close();
});

/**
 * Waits for the stalled stream to open, then collects garbage: Node's fetch
 * reaches the Response from an abort only through a WeakRef, and a
 * collection under load (the coverage run) is what once broke that link.
 */
async function openThenCollect() {
  while (seen.length === 0) await new Promise((r) => setTimeout(r, 5));
  await new Promise((r) => setTimeout(r, 50));
  setFlagsFromString("--expose-gc");
  (runInNewContext("gc") as () => void)();
}

const ask = (
  question = "why does my workflow not start for bob@example.com?",
) => askDapty(policy, "5.x", question, { redact: mask, limits: FAST });

describe("askDapty", () => {
  it("reads a KB answer from frames split across chunks", async () => {
    mode = "kb";
    expect(await ask()).toEqual({
      kind: "kb_answer",
      route: "stream",
      reply: "Open the Auto-trigger tab [1].",
    });
  });

  it("sends only the masked question, with no user or chat ID and no cookie", async () => {
    mode = "kb";
    await ask();
    expect(seen).toHaveLength(1);
    expect(seen[0]).toEqual({
      method: "POST",
      path: `/ai-service/api/v1/ai/${TENANT}/widget/chat/stream?applicationId=${APP_5X}`,
      cookie: undefined,
      body: {
        message: "why does my workflow not start for [email]",
        context: [],
        envId: "prod",
        applicationType: "GENERIC",
      },
    });
  });

  it.each([
    ["give_up", { kind: "gave_up", route: "stream" }],
    ["error_event", { kind: "error", route: "stream", reason: "error_event" }],
    ["error_reply", { kind: "error", route: "stream", reason: "error_reply" }],
    [
      "stream_502",
      { kind: "error", route: "stream", reason: "http", status: 502 },
    ],
    ["huge", { kind: "error", route: "stream", reason: "too_large" }],
  ] as const)("reads %s", async (m, expected) => {
    mode = m;
    expect(await ask()).toEqual(expected);
  });

  it("ends a stream that goes quiet as a timeout, without the one-shot route", async () => {
    mode = "stall";
    const outcome = ask();
    await openThenCollect();
    expect(await outcome).toEqual({
      kind: "error",
      route: "stream",
      reason: "timeout",
    });
    expect(seen).toHaveLength(1);
  });

  it.each([
    "never_opens",
    "stream_400",
  ] as const)("falls back to the one-shot route once when the stream fails before it is accepted (%s)", async (m) => {
    mode = m;
    const outcome = await ask();
    // The one-shot reply carries no tool rounds, so it cannot count as a KB answer.
    expect(outcome).toEqual({
      kind: "web_or_unknown",
      route: "one_shot",
      reply: "One-shot answer [1].",
    });
    expect(seen.map((s) => s.path)).toEqual([
      expect.stringContaining("/widget/chat/stream?"),
      `/ai-service/api/v1/ai/${TENANT}/widget/chat?applicationId=${APP_5X}`,
    ]);
  });

  // Owner A4 (2026-12-05): once 2xx headers arrive, the server has the question; a second POST would ask it twice.
  it.each([
    ["sends a 200 that is not a stream", "non_sse", "no_done"],
    ["accepts the stream and then goes quiet", "stall", "timeout"],
  ] as const)("never posts again when the server %s", async (_what, m, reason) => {
    mode = m;
    const outcome = ask();
    if (m === "stall") await openThenCollect();
    expect(await outcome).toEqual({ kind: "error", route: "stream", reason });
    expect(seen.map((s) => s.path)).toEqual([
      expect.stringContaining("/widget/chat/stream?"),
    ]);
  });

  it("makes no call without a KB tenant, or without an application for the version", async () => {
    expect(await askDapty(null, "5.x", "q")).toEqual({
      kind: "not_set_up",
      reason: "no_policy",
    });
    expect(await askDapty(policy, "4.x", "q")).toEqual({
      kind: "not_set_up",
      reason: "no_application_for_version",
    });
    expect(seen).toHaveLength(0);
  });

  it("stops when the case is closed", async () => {
    mode = "stall";
    const controller = new AbortController();
    const outcome = askDapty(policy, "5.x", "q", {
      limits: { openMs: 5_000, idleMs: 5_000 },
      signal: controller.signal,
    });
    await openThenCollect();
    controller.abort();
    expect(await outcome).toMatchObject({ kind: "error", reason: "network" });
  });
});

describe("createAskDaptyAsker", () => {
  it("asks once per changed question", async () => {
    mode = "give_up";
    const asker = createAskDaptyAsker({ redact: mask, limits: FAST });
    await asker(policy, "5.x", "workflow not starting");
    await asker(policy, "5.x", "  workflow   not starting ");
    expect(seen).toHaveLength(1);
    await asker(policy, "5.x", "workflow stuck on step 3");
    expect(seen).toHaveLength(2);
  });

  it("asks again only when the SE presses Retry, after a timeout (owner A4)", async () => {
    mode = "stall";
    const asker = createAskDaptyAsker({ redact: mask, limits: FAST });
    const first = asker(policy, "5.x", "workflow not starting");
    await openThenCollect();
    expect(await first).toMatchObject({ kind: "error", reason: "timeout" });
    expect(await asker(policy, "5.x", "workflow not starting")).toMatchObject({
      reason: "timeout",
    });
    expect(seen).toHaveLength(1);
    mode = "give_up";
    expect(
      await asker(policy, "5.x", "workflow not starting", undefined, {
        retry: true,
      }),
    ).toMatchObject({ kind: "gave_up" });
    expect(seen).toHaveLength(2);
  });

  it("stops the stream when the case's signal fires, and asks afresh for a new case (D-2)", async () => {
    mode = "stall";
    const asker = createAskDaptyAsker({
      redact: mask,
      limits: { openMs: 5_000, idleMs: 5_000 },
    });
    const closed = new AbortController();
    const outcome = asker(
      policy,
      "5.x",
      "workflow not starting",
      closed.signal,
    );
    await openThenCollect();
    closed.abort();
    expect(await outcome).toMatchObject({ kind: "error", reason: "network" });
    mode = "give_up";
    await asker(
      policy,
      "5.x",
      "workflow not starting",
      new AbortController().signal,
    );
    expect(seen).toHaveLength(2);
  });
});

describe("sseData", () => {
  const streamOf = (...chunks: string[]) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks)
          controller.enqueue(new TextEncoder().encode(chunk));
        controller.close();
      },
    });
  const all = async (stream: ReadableStream<Uint8Array>) => {
    const out: string[] = [];
    for await (const data of sseData(stream, 1024)) out.push(data);
    return out;
  };

  it("joins multi-line data, skips comments and drops an unfinished event", async () => {
    expect(
      await all(
        streamOf(
          ": hi\r",
          "\ndata: a\ndata:b\n\nevent: x\ndata: c\r\r",
          "data: lost",
        ),
      ),
    ).toEqual(["a\nb", "c"]);
  });
});
