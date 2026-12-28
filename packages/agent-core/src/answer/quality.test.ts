import { describe, expect, it } from "vitest";
import { claimsOf, qualityCheck } from "./quality.js";

const check = (answer: string) =>
  qualityCheck({
    answer,
    kbCards: new Map(),
    rows: [],
    codeAllowlist: [],
    version: "5.x",
  });

/** The best of five runs: a cold start under coverage is not the regex's time. */
const timed = <T>(run: () => T): [T, number] => {
  let result = run();
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 5; i++) {
    const started = performance.now();
    result = run();
    best = Math.min(best, performance.now() - started);
  }
  return [result, best];
};

// CodeQL js/polynomial-redos: the sentence and claim regexes on model text.
describe("the quality check on hostile model text", () => {
  it("reads 50 000 '!' with no space after them in under 50 ms", () => {
    for (const answer of ["!".repeat(50_000), `${"!".repeat(50_000)}x`]) {
      const [, ms] = timed(() => check(answer));
      expect(ms).toBeLessThan(50);
    }
  });

  it("reads 20 000 opening quotes with no closing one in under 50 ms", () => {
    const [claims, ms] = timed(() => claimsOf(`${"“".repeat(20_000)}.`));
    expect(ms).toBeLessThan(50);
    expect(claims).toEqual([]);
  });

  it("fails an answer longer than it reads, naming where the unread part starts", () => {
    const head = "No Apty claim here. ".repeat(1_000);
    const result = check(`${head}The setting is on.`);
    expect(result.passed).toBe(false);
    expect(result.unsupported).toEqual([
      { claim: "The setting is on.", why: "too_long" },
    ]);
    expect(check(head).passed).toBe(true);
  });
});

describe("claimsOf splits sentences as before", () => {
  it("ends a sentence at . ! ? before a space or the end, and keeps a citation's dots whole", () => {
    expect(
      claimsOf(
        "See the setting in a.ts:12 now!! Is the flow published? Done.\nThe tab → Rules",
      ).map((c) => c.text),
    ).toEqual([
      "See the setting in a.ts:12 now!!",
      "Is the flow published?",
      "The tab → Rules",
    ]);
  });

  it("drops a line with no end mark that is not the last, as the old regex did", () => {
    expect(
      claimsOf("The setting is on\nThe flow is published.").map((c) => c.text),
    ).toEqual(["The flow is published."]);
  });

  it('reads a quoted name of two or more characters as Apty\'s: "…" and “…”', () => {
    expect(claimsOf('Open "Leads".').length).toBe(1);
    expect(claimsOf("Open “Leads”.").length).toBe(1);
    expect(claimsOf('Open "L".').length).toBe(0);
    expect(claimsOf("Open “Leads.").length).toBe(0);
  });
});
