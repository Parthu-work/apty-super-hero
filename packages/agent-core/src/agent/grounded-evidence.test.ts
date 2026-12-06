import type { AgentInputItem } from "@openai/agents";
import { describe, expect, it } from "vitest";
import { LOCAL_ANSWER_CALL_PREFIX } from "../conversation/compressor.js";
import { holdsGroundedEvidence } from "./grounded-evidence.js";

const result = (callId: string, text: string) =>
  ({
    type: "function_call_result",
    callId,
    name: "fixture_tool",
    status: "completed",
    output: { type: "text", text },
  }) as AgentInputItem;

describe("holdsGroundedEvidence (KB-RAG K27, E6)", () => {
  it("is true for a turn the runtime answered itself: a check or a file lookup", () => {
    expect(
      holdsGroundedEvidence([
        result(`${LOCAL_ANSWER_CALL_PREFIX}1`, "Check result: FIXTURE"),
      ]),
    ).toBe(true);
  });

  it("is false for other tool results and plain messages", () => {
    expect(
      holdsGroundedEvidence([
        { type: "message", role: "user", content: "hi" } as AgentInputItem,
        result("call_1", '{"page":"FIXTURE"}'),
      ]),
    ).toBe(false);
  });
});
