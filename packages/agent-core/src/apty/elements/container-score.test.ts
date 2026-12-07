import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONTAINER_THRESHOLD_5X,
  constantScreenToken,
  containersScorePasses,
} from "./container-score.js";

interface ParityCase {
  name: string;
  containers: string[];
  threshold: number;
  page: string;
  expected: boolean;
}

const parity = JSON.parse(
  readFileSync(
    new URL("./container-parity-cases.json", import.meta.url),
    "utf8",
  ),
) as { source: string; cases: ParityCase[] };

describe("ST5-07: the 5.x container score (each case also run through apty-dap's own containers.ts at 3f3adba)", () => {
  it.each(parity.cases.map((c) => [c.name, c] as const))("%s", (_, c) => {
    expect(containersScorePasses(c.containers, c.threshold)).toBe(c.expected);
  });

  it("uses the player's fixed 0.75 threshold", () => {
    expect(CONTAINER_THRESHOLD_5X).toBe(0.75);
  });
});

describe("ST5-08: a constant screen-token function (A-3)", () => {
  it.each([
    ["() => 'claims'", "claims"],
    ['(doc) => "claims"', "claims"],
    ["function (doc) { return 'claims'; }", "claims"],
    ["function () {}", null],
    ["() => ''", null],
    ["() => null", null],
    ["() => 42", null],
    ["(doc) => { return; }", null],
  ])("%s gives %j on every screen", (source, token) => {
    expect(constantScreenToken(source)).toEqual({ token });
  });

  it.each([
    "(doc) => doc.title",
    "function (doc) { return 'PRG:' + doc.title; }",
    "() => { const a = 'x'; return a; }",
    "() => /claims/",
    "'claims'",
    "(doc) => {",
  ])("%s needs the customer's code", (source) => {
    expect(constantScreenToken(source)).toBeUndefined();
  });

  it("never takes a redaction placeholder for the customer's token", () => {
    expect(constantScreenToken("() => '<REDACTED>'")).toBeUndefined();
    expect(constantScreenToken("<REDACTED>")).toBeUndefined();
  });
});
