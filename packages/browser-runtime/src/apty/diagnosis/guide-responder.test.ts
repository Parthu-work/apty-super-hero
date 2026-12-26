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
async function sentFor(message: string, name = "Close Books") {
  const bodies: string[] = [];
  const respond = createGuideResponder(
    async () => undefined,
    { hasKey: async () => true, sendsNamesOf: async () => true },
    {
      pageUrlOf: async () => undefined,
      askFirstOf: async () => false,
      filesOf: (async () => ({
        connection: { ok: true },
        observedNames: ["workflow.json"],
        files: {
          "workflow.json": {
            name: "workflow.json",
            status: "ok",
            json: [{ sourceId: "src-1", name }],
          },
        },
      })) as never,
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
  await respond(message, { runContext: {} });
  expect(bodies).toHaveLength(1);
  return bodies[0] ?? "";
}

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
