import { describe, expect, it, vi } from "vitest";

vi.mock("@apty/browser-runtime", () => ({}));
vi.mock("@apty/browser-runtime/hooks", () => ({}));

import { NO_AI_KEY_TOOL } from "../services/send-gate";
import { combineResponders, withNoKeyAnswer } from "./browser-agent-config";

const decision = {
  route: "model" as const,
  version: "unknown" as const,
  versionSource: "unknown" as const,
  packs: [],
  kb: { kind: "how_to" as const },
};
const fileAnswer = {
  toolName: "inspect_extension_network",
  params: {},
  result: {},
  transcript: "{}",
};

describe("combineResponders (KB-RAG K25, A2)", () => {
  it("a later responder's answer is a file fetch with the earlier decision", async () => {
    const respond = combineResponders([
      async () => ({ decision }),
      async () => fileAnswer,
    ]);
    expect(await respond("get segments.json", {})).toEqual({
      ...fileAnswer,
      decision: { ...decision, route: "file_fetch" },
    });
  });

  it("no answer keeps the decision for the model's turn", async () => {
    const respond = combineResponders([
      async () => ({ decision }),
      async () => undefined,
    ]);
    expect(await respond("hello", {})).toEqual({ decision });
  });

  it("an answer with its own decision keeps it", async () => {
    const own = { ...decision, route: "kb" as const };
    const respond = combineResponders([
      async () => ({ ...fileAnswer, decision: own }),
    ]);
    expect(await respond("x", {})).toMatchObject({ decision: own });
  });
});

describe("withNoKeyAnswer (PR 139 item 4)", () => {
  it("with no AI key, a turn nothing answers says a key is needed instead of calling a model", async () => {
    const respond = withNoKeyAnswer(
      async () => ({ decision }),
      async () => false,
    );
    const answer = await respond("which segments list Ledger Claim Review", {});
    expect(answer).toMatchObject({
      toolName: NO_AI_KEY_TOOL,
      result: { noAiKey: true },
      decision,
    });
  });

  it("an answer from the content stands, and with a key the model takes the rest", async () => {
    const answered = withNoKeyAnswer(
      async () => fileAnswer,
      async () => false,
    );
    expect(await answered("get segments.json", {})).toEqual(fileAnswer);
    const keyed = withNoKeyAnswer(
      async () => ({ decision }),
      async () => true,
    );
    expect(await keyed("hello", {})).toEqual({ decision });
  });
});
