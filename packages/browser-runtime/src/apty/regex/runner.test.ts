import { afterEach, describe, expect, it, vi } from "vitest";
import { answerRegexRequest } from "./answer";
import { CATASTROPHIC, nodeRegexWorker } from "./regex-test-utils";
import { createRegexRunner, type RegexRunner } from "./runner";

let runner: RegexRunner | undefined;
afterEach(() => runner?.close());

describe("the regex worker's answer (the players' semantics)", () => {
  it("runs the pattern with no flags, unanchored", () => {
    expect(
      answerRegexRequest({ id: 1, pattern: "lead", input: "/LEADS/lead/7" }),
    ).toEqual({
      id: 1,
      outcome: "match",
    });
    expect(
      answerRegexRequest({ id: 2, pattern: "LEAD", input: "/lead" }).outcome,
    ).toBe("no_match");
    expect(
      answerRegexRequest({ id: 3, pattern: "([", input: "x" }).outcome,
    ).toBe("invalid");
  });
});

describe("the regex runner (owner decision: a worker, 50 ms per match)", () => {
  it("answers a normal pattern, and an invalid one, from the worker", async () => {
    runner = createRegexRunner({ spawn: nodeRegexWorker });
    expect(
      await runner.test(
        "^https://crm\\.example\\.com/leads",
        "https://crm.example.com/leads/4",
      ),
    ).toBe("match");
    expect(
      await runner.test("^https://uat\\.", "https://crm.example.com/"),
    ).toBe("no_match");
    expect(await runner.test("(unclosed", "anything")).toBe("invalid");
  });

  it("stops a catastrophic pattern at the limit, then answers the next one from a new worker", async () => {
    const spawn = vi.fn(nodeRegexWorker);
    runner = createRegexRunner({ spawn });
    await runner.test("warm", "up");
    const started = Date.now();
    expect(await runner.test(CATASTROPHIC.pattern, CATASTROPHIC.input)).toBe(
      "timeout",
    );
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(await runner.test("^a", "abc")).toBe("match");
    expect(spawn).toHaveBeenCalledTimes(2);
  });

  it("says unavailable where no worker can run, and runs nothing", async () => {
    runner = createRegexRunner({ spawn: () => undefined });
    expect(await runner.test("^a", "abc")).toBe("unavailable");
  });

  it("answers the same pattern and input again without asking the worker", async () => {
    const spawn = vi.fn(nodeRegexWorker);
    runner = createRegexRunner({ spawn });
    await runner.test("^a", "abc");
    runner.close();
    expect(await runner.test("^a", "abc")).toBe("match");
    expect(spawn).toHaveBeenCalledTimes(1);
  });
});
