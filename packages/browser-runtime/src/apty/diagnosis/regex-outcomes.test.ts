import { afterAll, describe, expect, it } from "vitest";
import { CATASTROPHIC, nodeRegexWorker } from "../regex/regex-test-utils";
import { createRegexRunner } from "../regex/runner";
import { regexOutcomeOf, withRegexOutcomes } from "./regex-outcomes";
import type { ClientEvidence } from "./types";

const runner = createRegexRunner({ spawn: nodeRegexWorker });
afterAll(() => runner.close());

const PAGE = `https://crm.example.com/${CATASTROPHIC.input}`;

function evidence(urls: string[]): ClientEvidence {
  return {
    connection: { ok: true },
    observedNames: ["app-urls.json"],
    files: {
      "app-urls.json": {
        name: "app-urls.json",
        status: "ok",
        json: [
          {
            id: 7,
            environments: {
              1: { url: urls[0] },
              2: { url: urls[1] },
              3: { url: urls[2] },
            },
          },
        ],
      },
    },
  };
}

describe("withRegexOutcomes (owner decision: tenant patterns run only in the worker)", () => {
  it("runs a normal, an invalid and a catastrophic pattern in the worker, and the checks read the outcomes", async () => {
    const patterns = [
      "^https://crm\\.example\\.com/",
      "crm.example.com/(",
      CATASTROPHIC.pattern,
    ];
    const read = await withRegexOutcomes(evidence(patterns), PAGE, runner);

    expect(regexOutcomeOf(read, patterns[0] as string, PAGE)).toBe("match");
    expect(regexOutcomeOf(read, patterns[1] as string, PAGE)).toBe("invalid");
    expect(regexOutcomeOf(read, patterns[2] as string, PAGE)).toBe("timeout");
    expect(
      regexOutcomeOf(read, patterns[0] as string, "https://other.example/"),
    ).toBe("unavailable");
  });

  it("stops running patterns once the check's budget is spent, and runs none without a page", async () => {
    let clock = 0;
    const read = await withRegexOutcomes(
      evidence(["^a", "^b", "^c"]),
      "abc",
      runner,
      () => {
        clock += 2_000;
        return clock;
      },
    );
    expect(read.regex?.outcomes).toEqual({
      "^a": "match",
      "^b": "timeout",
      "^c": "timeout",
    });
    expect(
      await withRegexOutcomes(evidence(["^a"]), undefined, runner),
    ).not.toHaveProperty("regex");
  });
});
