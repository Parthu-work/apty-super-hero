import type { Model, ModelRequest, StreamEvent } from "@openai/agents";
import { describe, expect, it, vi } from "vitest";
import type { ChecklistRow } from "../case-run/rows.js";
import { ConversationManager } from "../conversation/manager.js";
import { SessionStorage } from "../conversation/storage.js";
import {
  KB_EXPLAIN_INSTRUCTION,
  KB_NO_CARD_INSTRUCTION,
  kbUnknownSettingInstruction,
} from "../kb/decision.js";
import { InMemoryStorage } from "../storage/memory.js";
import {
  type AgentEvent,
  type AgentPlugin,
  type LocalResponder,
  settledAnswer,
} from "../types.js";
import { AptyAgent } from "./apty-agent.js";

function recordingModel() {
  const requests: ModelRequest[] = [];
  const model: Model = {
    async getResponse() {
      throw new Error("not used");
    },
    async *getStreamedResponse(
      request: ModelRequest,
    ): AsyncIterable<StreamEvent> {
      requests.push(request);
      yield {
        type: "output_text_delta",
        delta: "From the model",
      } as StreamEvent;
      yield {
        type: "response_done",
        response: {
          id: `resp_${requests.length}`,
          usage: {
            requests: 1,
            inputTokens: 1,
            outputTokens: 1,
            totalTokens: 2,
          },
          output: [
            {
              type: "message",
              role: "assistant",
              status: "completed",
              content: [{ type: "output_text", text: "From the model" }],
            },
          ],
        },
      } as StreamEvent;
    },
  };
  return {
    model: model as unknown as Parameters<typeof AptyAgent.create>[0]["model"],
    requests,
  };
}

const ANSWER = {
  toolName: "run_diagnosis",
  params: { kind: "workflow" },
  result: { verdict: { status: "cause_found" } },
  transcript: 'Check result: "Hide from widget" is on (rule CNV-03).',
};

function agentWith(
  localResponder: LocalResponder,
  plugins: AgentPlugin[] = [],
) {
  const { model, requests } = recordingModel();
  const conversationManager = new ConversationManager(
    new SessionStorage(new InMemoryStorage()),
  );
  const agent = AptyAgent.create({
    model,
    instructions: "test",
    conversationManager,
    localResponder,
    plugins,
  });
  return { agent, requests, conversationManager };
}

async function collect(events: AsyncGenerator<AgentEvent>) {
  const out: AgentEvent[] = [];
  for await (const event of events) out.push(event);
  return out;
}

describe("AptyAgent local answers", () => {
  it("answers a message with no model call, as a completed tool call", async () => {
    const responder = vi.fn(() => ANSWER);
    const { agent, requests } = agentWith(responder);

    const events = await collect(
      agent.chat("my workflow is not visible", { runContext: { tab: 7 } }),
    );

    expect(requests).toHaveLength(0);
    expect(responder).toHaveBeenCalledWith("my workflow is not visible", {
      runContext: { tab: 7 },
      sessionId: undefined,
    });
    expect(events.map((e) => e.type)).toEqual([
      "session_created",
      "tool_call_start",
      "tool_call_complete",
      "metrics_update",
      "execution_complete",
    ]);
    expect(events).toContainEqual({
      type: "tool_call_complete",
      toolName: "run_diagnosis",
      result: ANSWER.result,
    });
    const metrics = events.find((e) => e.type === "metrics_update");
    expect(
      metrics?.type === "metrics_update" && metrics.metrics.tokensUsed,
    ).toBe(0);
  });

  it("keeps the turn as a tool call and its result, so the next model turn reads them", async () => {
    let answered = false;
    const { agent, requests, conversationManager } = agentWith(() => {
      if (answered) return undefined;
      answered = true;
      return ANSWER;
    });

    const first = await collect(agent.chat("my workflow is not visible"));
    const created = first.find((e) => e.type === "session_created");
    const sessionId =
      created?.type === "session_created" ? created.sessionId : "";
    await collect(agent.chat("how do I fix it?", { sessionId }));

    const items = (await (
      await conversationManager.getSession(sessionId)
    )?.getItems()) as Array<Record<string, unknown>>;
    const [user, call, result, closing] = items;
    expect(user).toMatchObject({
      role: "user",
      content: "my workflow is not visible",
    });
    expect(call).toMatchObject({
      type: "function_call",
      name: "run_diagnosis",
      arguments: JSON.stringify(ANSWER.params),
    });
    expect(result).toMatchObject({
      type: "function_call_result",
      callId: call?.callId,
      name: "run_diagnosis",
      output: { type: "text", text: ANSWER.transcript },
    });
    expect(closing).toMatchObject({ type: "message", role: "assistant" });

    expect(requests).toHaveLength(1);
    const sent = requests[0]?.input as Array<Record<string, unknown>>;
    expect(sent.map((item) => item.type ?? "message")).toEqual([
      "message",
      "function_call",
      "function_call_result",
      "message",
      "message",
    ]);
    expect(JSON.stringify(sent)).toContain("CNV-03");
    expect(JSON.stringify(sent.at(-1))).toContain("how do I fix it?");
  });

  it("keeps the contexts attached to a locally answered message, for later turns (9)", async () => {
    const { agent, conversationManager } = agentWith(() => ANSWER);

    const events = await collect(
      agent.chat("my workflow is not visible", {
        contexts: [
          {
            id: "har-1",
            type: "custom",
            providerId: "har",
            label: "HAR file check",
            value: "Checked from a HAR file, not the live Apty Client.",
          },
        ],
      }),
    );
    const created = events.find((e) => e.type === "session_created");
    const sessionId =
      created?.type === "session_created" ? created.sessionId : "";

    const [user] = (await (
      await conversationManager.getSession(sessionId)
    )?.getItems()) as Array<Record<string, unknown>>;
    expect(String(user?.content)).toContain(
      "Checked from a HAR file, not the live Apty Client.",
    );
    expect(String(user?.content)).toContain("my workflow is not visible");
  });

  it("sends the message to the model when the responder has no answer", async () => {
    const { agent, requests } = agentWith(() => undefined);

    const events = await collect(agent.chat("hello"));

    expect(requests).toHaveLength(1);
    expect(events.some((e) => e.type === "tool_call_start")).toBe(false);
  });

  it("reports a responder failure as an error, without calling the model", async () => {
    const { agent, requests } = agentWith(() => {
      throw new Error("responder broke");
    });

    const events = await collect(agent.chat("my workflow is not visible"));

    expect(requests).toHaveLength(0);
    const error = events.find((e) => e.type === "error");
    expect(error?.type === "error" && error.error.message).toBe(
      "responder broke",
    );
  });

  it("leaves a message with images to the model", async () => {
    const responder = vi.fn(() => ANSWER);
    const { agent, requests } = agentWith(responder);

    await collect(
      agent.chat("what is on this screen?", {
        images: [{ image: "data:image/png;base64,AAAA" }],
      }),
    );

    expect(responder).not.toHaveBeenCalled();
    expect(requests).toHaveLength(1);
  });

  it("tells plugins about the local tool call like any other", async () => {
    const seen: string[] = [];
    const plugin: AgentPlugin = {
      id: "observer",
      hooks: {
        onToolEvent: ({ event }) => {
          seen.push(event.type);
        },
      },
    };
    const { agent } = agentWith(() => ANSWER, [plugin]);

    await collect(agent.chat("my workflow is not visible"));

    expect(seen).toEqual(["tool_call_start", "tool_call_complete"]);
  });
});

describe("the turn's decision record (KB-RAG K25, A2)", () => {
  const DECISION = {
    route: "model" as const,
    version: "4.x" as const,
    versionSource: "user" as const,
    packs: [],
    kb: { kind: "no_pack" as const, version: "4.x" as const },
  };

  it("a decision with no answer sends the turn to the model and reports the decision first", async () => {
    const { agent, requests } = agentWith(() => ({ decision: DECISION }));
    const events = await collect(agent.chat("the banner is gone"));
    expect(requests).toHaveLength(1);
    const types = events.map((e) => e.type);
    expect(types.indexOf("turn_decision")).toBeLessThan(
      types.indexOf("content_delta"),
    );
    expect(events).toContainEqual({
      type: "turn_decision",
      decision: DECISION,
    });
  });

  it("a local answer carries its decision, and the model never sees it", async () => {
    const decision = { ...DECISION, route: "kb" as const, kb: undefined };
    const { agent, requests } = agentWith(() => ({ ...ANSWER, decision }));
    const events = await collect(agent.chat("the banner is gone"));
    expect(requests).toHaveLength(0);
    expect(events[1]).toEqual({ type: "turn_decision", decision });
  });
});

describe("an instruction for a turn with no KB card (KB-RAG K27, F2)", () => {
  const DECISION = {
    route: "model" as const,
    version: "4.x" as const,
    versionSource: "user" as const,
    packs: [],
    kb: { kind: "no_pack" as const, version: "4.x" as const },
  };

  it("adds the decision's instruction to the system prompt of that turn only", async () => {
    let instruction: string | undefined = "FIXTURE: do not invent settings.";
    const { agent, requests } = agentWith(() => ({
      decision: DECISION,
      ...(instruction ? { modelInstruction: instruction } : {}),
    }));
    await collect(agent.chat("where is the FIXTURE switch"));
    instruction = undefined;
    await collect(agent.chat("hello there"));
    expect(requests[0]?.systemInstructions).toBe(
      "test\n\nFIXTURE: do not invent settings.",
    );
    expect(requests[1]?.systemInstructions).toBe("test");
  });

  it("Ask the AI anyway: skips the local responder and sends the caller's instruction", async () => {
    const responder = vi.fn(() => ANSWER);
    const { agent, requests } = agentWith(responder);
    const events = await collect(
      agent.chat("where is the FIXTURE switch", {
        skipLocalResponder: true,
        turnInstruction: "FIXTURE: say you do not know.",
      }),
    );
    expect(events).toContainEqual({
      type: "turn_decision",
      decision: {
        route: "model",
        version: "unknown",
        versionSource: "unknown",
        packs: [],
      },
    });
    expect(responder).not.toHaveBeenCalled();
    expect(requests).toHaveLength(1);
    expect(requests[0]?.systemInstructions).toBe(
      "test\n\nFIXTURE: say you do not know.",
    );
  });

  it("Ask the AI anyway after an unknown setting: the record holds the KB outcome it follows (KB-RAG K29, B6)", async () => {
    const { agent, requests } = agentWith(vi.fn(() => ANSWER));
    const events = await collect(
      agent.chat("where is the FIXTURE Glow toggle", {
        skipLocalResponder: true,
        turnInstruction: kbUnknownSettingInstruction(["FIXTURE Glow"]),
        followsKb: { kind: "unknown_setting", phrases: ["FIXTURE Glow"] },
      }),
    );
    expect(events).toContainEqual({
      type: "turn_decision",
      decision: {
        route: "model",
        version: "unknown",
        versionSource: "unknown",
        packs: [],
        follows: { kind: "unknown_setting", phrases: ["FIXTURE Glow"] },
      },
    });
    expect(requests[0]?.systemInstructions).toContain(
      "The Apty KB has no setting named 'FIXTURE Glow'.",
    );
  });

  it("Run the check (K27, E5): hands the responder the check the card maps to", async () => {
    const responder = vi.fn(() => ANSWER);
    const { agent, requests } = agentWith(responder);
    await collect(
      agent.chat("FIXTURE tour vanished", {
        runCheck: { packId: "content-not-visible", kind: "workflow" },
      }),
    );
    expect(responder).toHaveBeenCalledWith("FIXTURE tour vanished", {
      runContext: undefined,
      sessionId: undefined,
      runCheck: { packId: "content-not-visible", kind: "workflow" },
    });
    expect(requests).toHaveLength(0);
  });
});

describe("a model turn after a check or KB card explains it (KB-RAG K27, E6)", () => {
  const NO_CARD = {
    decision: {
      route: "model" as const,
      version: "4.x" as const,
      versionSource: "user" as const,
      packs: [],
      kb: {
        kind: "not_covered" as const,
        reason: "low_coverage" as const,
        coverage: 0,
        min: 0.4,
        version: "4.x" as const,
      },
    },
    modelInstruction: KB_NO_CARD_INSTRUCTION,
  };

  function answerFirstTurn() {
    let answered = false;
    return () => {
      if (answered) return NO_CARD;
      answered = true;
      return ANSWER;
    };
  }

  async function sessionAfterCheck(
    agent: ReturnType<typeof agentWith>["agent"],
  ) {
    const first = await collect(agent.chat("my workflow is not visible"));
    const created = first.find((e) => e.type === "session_created");
    return created?.type === "session_created" ? created.sessionId : "";
  }

  it("sends the explain instruction instead of the no-card one, and records it on the decision", async () => {
    const { agent, requests } = agentWith(answerFirstTurn());
    const sessionId = await sessionAfterCheck(agent);
    const events = await collect(
      agent.chat("why would that be on?", { sessionId }),
    );
    expect(requests).toHaveLength(1);
    expect(requests[0]?.systemInstructions).toBe(
      `test\n\n${KB_EXPLAIN_INSTRUCTION}`,
    );
    expect(events).toContainEqual({
      type: "turn_decision",
      decision: { ...NO_CARD.decision, grounding: "conversation" },
    });
  });

  it("keeps the no-card instruction on a conversation with no check or card", async () => {
    const { agent, requests } = agentWith(() => NO_CARD);
    const events = await collect(agent.chat("where is the FIXTURE switch"));
    expect(requests[0]?.systemInstructions).toBe(
      `test\n\n${KB_NO_CARD_INSTRUCTION}`,
    );
    expect(events).toContainEqual({
      type: "turn_decision",
      decision: NO_CARD.decision,
    });
  });

  it("keeps the caller's instruction (Ask the AI anyway) after a check", async () => {
    const { agent, requests } = agentWith(answerFirstTurn());
    const sessionId = await sessionAfterCheck(agent);
    await collect(
      agent.chat("where is the FIXTURE switch", {
        sessionId,
        skipLocalResponder: true,
        turnInstruction: "FIXTURE: say you do not know.",
      }),
    );
    expect(requests[0]?.systemInstructions).toBe(
      "test\n\nFIXTURE: say you do not know.",
    );
  });
});

describe("AptyAgent streamed local answers (SE flow WP7)", () => {
  const row = (id: string, status: ChecklistRow["status"]): ChecklistRow => ({
    id,
    group: "Load",
    label: id,
    status,
    source: "agent",
    version: "5.x",
  });

  it("yields each row in order between start and complete, then the settled result", async () => {
    const order: string[] = [];
    async function* progress() {
      order.push("row 1");
      yield row("a", "pass");
      order.push("row 2");
      yield row("b", "fail");
    }
    const final = (async () => {
      order.push("final");
      return { result: ANSWER.result, transcript: ANSWER.transcript };
    })();
    const seen: string[] = [];
    const { agent, conversationManager } = agentWith(
      () => ({
        toolName: ANSWER.toolName,
        params: ANSWER.params,
        progress: progress(),
        final,
      }),
      [
        {
          id: "watch",
          hooks: {
            onToolEvent: ({ event }) => {
              seen.push(event.type);
            },
          },
        },
      ],
    );

    const events = await collect(agent.chat("my workflow is not visible"));

    expect(events.map((e) => e.type)).toEqual([
      "session_created",
      "tool_call_start",
      "tool_call_progress",
      "tool_call_progress",
      "tool_call_complete",
      "metrics_update",
      "execution_complete",
    ]);
    expect(
      events
        .filter((e) => e.type === "tool_call_progress")
        .map((e) => e.type === "tool_call_progress" && e.progress.id),
    ).toEqual(["a", "b"]);
    expect(events).toContainEqual({
      type: "tool_call_complete",
      toolName: "run_diagnosis",
      result: ANSWER.result,
    });
    expect(seen).toEqual([
      "tool_call_start",
      "tool_call_progress",
      "tool_call_progress",
      "tool_call_complete",
    ]);

    const created = events.find((e) => e.type === "session_created");
    const sessionId =
      created?.type === "session_created" ? created.sessionId : "";
    const items = (await (
      await conversationManager.getSession(sessionId)
    )?.getItems()) as Array<Record<string, unknown>>;
    expect(JSON.stringify(items)).toContain("Hide from widget");
    expect(JSON.stringify(items)).not.toContain('"label":"a"');
  });

  it("shows the result first and adds what settles later, keeping it out of the transcript (C7)", async () => {
    async function* none() {}
    let release: (patch: Record<string, unknown>) => void = () => {};
    const after = new Promise<Record<string, unknown>>((resolve) => {
      release = resolve;
    });
    const { agent, conversationManager } = agentWith(() => ({
      toolName: ANSWER.toolName,
      params: ANSWER.params,
      progress: none(),
      final: Promise.resolve({
        result: ANSWER.result,
        transcript: ANSWER.transcript,
      }),
      after,
    }));
    const stream = agent.chat("my workflow is not visible");
    const seen: string[] = [];
    let sessionId = "";
    let event = await stream.next();
    while (!event.done && event.value.type !== "metrics_update") {
      seen.push(event.value.type);
      if (event.value.type === "session_created")
        sessionId = event.value.sessionId;
      event = await stream.next();
    }
    expect(seen).toContain("tool_call_complete");
    release({ askDapty: { label: "Ask Dapty asked: answered from the KB" } });
    const rest = [];
    for (
      event = await stream.next();
      !event.done;
      event = await stream.next()
    ) {
      rest.push(event.value);
    }
    expect(rest[0]).toEqual({
      type: "tool_call_update",
      toolName: "run_diagnosis",
      patch: { askDapty: { label: "Ask Dapty asked: answered from the KB" } },
    });
    expect(rest.at(-1)?.type).toBe("execution_complete");
    const items = await (
      await conversationManager.getSession(sessionId)
    )?.getItems();
    expect(JSON.stringify(items)).toContain("Hide from widget");
    expect(JSON.stringify(items)).not.toContain("answered from the KB");
  });

  it("adds nothing when what settles later fails or is empty", async () => {
    async function* none() {}
    const { agent } = agentWith(() => ({
      toolName: ANSWER.toolName,
      params: ANSWER.params,
      progress: none(),
      final: Promise.resolve({
        result: ANSWER.result,
        transcript: ANSWER.transcript,
      }),
      after: Promise.reject(new Error("stalled")),
    }));
    const events = await collect(agent.chat("my workflow is not visible"));
    expect(events.some((e) => e.type === "tool_call_update")).toBe(false);
  });

  it("settles a streamed answer to the plain shape, and leaves a plain one as it is", async () => {
    const plain = { ...ANSWER };
    expect(await settledAnswer(plain)).toBe(plain);
    async function* none() {}
    expect(
      await settledAnswer({
        toolName: "t",
        params: {},
        progress: none(),
        final: Promise.resolve({ result: 1, transcript: "x" }),
      }),
    ).toEqual({ toolName: "t", params: {}, result: 1, transcript: "x" });
  });
});
