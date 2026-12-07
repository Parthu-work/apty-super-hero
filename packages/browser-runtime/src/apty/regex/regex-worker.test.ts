import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// CodeQL js/missing-origin-check: a dedicated Worker takes messages only from
// the extension page that created it, and event.origin does not apply. The
// worker still answers only "ping" and a well-formed request.
describe("the regex worker's message guard", () => {
  const posted = vi.fn();
  let onmessage: (event: { data: unknown }) => void;

  beforeEach(async () => {
    vi.resetModules();
    posted.mockReset();
    const self = { postMessage: posted } as unknown as typeof globalThis & {
      onmessage: typeof onmessage;
    };
    vi.stubGlobal("self", self);
    await import("./regex-worker.js");
    onmessage = self.onmessage;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("answers a ping and a well-formed request", () => {
    onmessage({ data: "ping" });
    onmessage({ data: { id: 7, pattern: "^a", input: "abc" } });
    expect(posted.mock.calls).toEqual([
      ["pong"],
      [{ id: 7, outcome: "match" }],
    ]);
  });

  it.each([
    ["null", null],
    ["another string", "pong"],
    ["a number", 7],
    ["an array", [7, "^a", "abc"]],
    ["an id that is not a whole number", { id: "7", pattern: "a", input: "a" }],
    ["a fractional id", { id: 1.5, pattern: "a", input: "a" }],
    ["a pattern that is not text", { id: 7, pattern: /a/, input: "a" }],
    ["no input", { id: 7, pattern: "a" }],
  ])("ignores %s", (_label, data) => {
    onmessage({ data });
    expect(posted).not.toHaveBeenCalled();
  });
});
