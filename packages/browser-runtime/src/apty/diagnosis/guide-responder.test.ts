import { type AskDaptyOutcome, isLocalAnswer } from "@apty/agent-core";
import { describe, expect, it, vi } from "vitest";

(globalThis as { chrome?: unknown }).chrome = {
  runtime: { id: "a".repeat(32), sendMessage: vi.fn(), lastError: undefined },
  storage: {
    local: { get: vi.fn(async () => ({})) },
    onChanged: { addListener: vi.fn() },
    managed: { get: vi.fn(async () => ({})) },
  },
  tabs: { get: vi.fn() },
};

import { createGuideResponder } from "./responder";

/** The classifier's request body for a message, with one published workflow. */
async function requestsFor(message: string, name = "Close Books") {
  const bodies: string[] = [];
  let reads = 0;
  const respond = createGuideResponder(
    async () => undefined,
    { hasKey: async () => true, sendsNamesOf: async () => true },
    {
      pageUrlOf: async () => undefined,
      askFirstOf: async () => false,
      filesOf: (async () => {
        reads += 1;
        return {
          connection: { ok: true },
          observedNames: ["workflow.json"],
          files: {
            "workflow.json": {
              name: "workflow.json",
              status: "ok",
              json: [{ sourceId: "src-1", name }],
            },
          },
        };
      }) as never,
      askAiSlotsOf: async () => [
        {
          id: "B",
          label: "mock",
          complete: async (prompt: { user: string }) => {
            bodies.push(prompt.user);
            return "";
          },
        } as never,
      ],
    },
  );
  const answer = await respond(message, { runContext: {} });
  return { bodies, answer, reads };
}

async function sentFor(message: string, name?: string) {
  const { bodies } = await requestsFor(message, name);
  expect(bodies).toHaveLength(1);
  return bodies[0] ?? "";
}

describe("with a key, what stays with the model", () => {
  it.each([
    "capture the network requests again",
    "check the apty page logs again",
    "get the data from segments.json again and summarize it",
    "open Close Books again",
    "and again, agent",
    "Why can't I click Submit order on this page?",
  ])("%s", async (message) => {
    expect((await requestsFor(message)).answer).toBeUndefined();
  });

  it.each([
    "Use tenant T-1, application 301 and environment 1",
    "tell me a short story about harbour cranes",
    "summarize this page for me",
  ])("and reads no published file, nor asks the classifier: %s", async (message) => {
    expect(await requestsFor(message)).toEqual({
      bodies: [],
      answer: undefined,
      reads: 0,
    });
  });

  it.each([
    "the survey never appears",
    "this one fails",
  ])("but not a problem in other words: %s", async (message) => {
    const { bodies, answer } = await requestsFor(message);
    expect(bodies).toHaveLength(1);
    expect(answer).toBeDefined();
  });
});

describe("what the classifier's request holds", () => {
  it("masks secrets before the message is cut and escaped", async () => {
    const pem = "Zm9vYmFyYmF6cXV4".repeat(60);
    const body = await sentFor(
      [
        "Close Books is odd and not working",
        "Cookie: sid=s3cr3tcookievalue; theme=dark",
        "Authorization: Bearer abcdef0123456789abcdef",
        "-----BEGIN PRIVATE KEY-----",
        pem,
        "-----END PRIVATE KEY-----",
      ].join("\n"),
    );
    expect(body).toContain("Close Books is odd");
    for (const secret of [
      "s3cr3tcookievalue",
      "abcdef0123456789abcdef",
      pem.slice(0, 40),
    ]) {
      expect(body).not.toContain(secret);
    }
  });

  it("masks a secret in an item's name", async () => {
    const body = await sentFor(
      "something is odd and not working in the workflow",
      "Demo password=hunter2hunter2",
    );
    expect(body).not.toContain("hunter2hunter2");
  });
});

describe("a how-to with no AI key", () => {
  const answered = async (message: string, outcome: AskDaptyOutcome) => {
    const respond = createGuideResponder(
      async () => undefined,
      { hasKey: async () => false },
      {
        pageUrlOf: async () => undefined,
        askFirstOf: async () => false,
        askDaptyOf: async () => outcome,
      },
    );
    const answer = await respond(message, { runContext: {} });
    if (!isLocalAnswer(answer) || !answer.final) {
      throw new Error("expected Ask Dapty's streamed answer");
    }
    return answer.final;
  };
  const gaveUp: AskDaptyOutcome = { kind: "gave_up", text: "" } as never;

  it("ends in what to collect when the KB has no answer on a topic outside the page", async () => {
    const { result, transcript } = await answered(
      "how do we back up the postgres of our own installation",
      gaveUp,
    );
    expect(result).toMatchObject({ handoff: { id: "ONPREM_INFRA" } });
    expect(transcript).toContain("To collect:");
  });

  it("adds none for something of the page", async () => {
    const { result } = await answered("how do I add a tooltip", gaveUp);
    expect(result).not.toHaveProperty("handoff");
  });
});
