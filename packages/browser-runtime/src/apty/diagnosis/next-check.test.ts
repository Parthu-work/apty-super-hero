import { describe, expect, it } from "vitest";
import { nextFromOpenRows } from "./content-not-visible.js";
import type { GateResult } from "./types.js";

const row = (id: GateResult["id"], status: GateResult["status"]) =>
  ({
    id,
    status,
    ruleId: "CNV-00",
    reason: "filesRead",
    detail: "",
    params: {},
    evidence: [],
    cardPageId: "",
  }) as unknown as GateResult;

describe("the next check comes from the rows left open (A-6)", () => {
  it("never suggests a segment test when every segment is decided true", () => {
    const next = nextFromOpenRows([
      row("segments", "pass"),
      row("visibility-rule", "pass"),
      row("start-step", "unknown"),
    ]);
    expect(next).toBe("checkStartStep");
    expect(next).not.toBe("testAsMember");
  });

  it("asks for a segment test when a segment is undecided, before anything else", () => {
    expect(
      nextFromOpenRows([
        row("start-step", "unknown"),
        row("segments", "unknown"),
      ]),
    ).toBe("testAsMember");
  });

  it.each([
    ["visibility-rule", "checkVisibilityRule"],
    ["lookup", "runInConsole"],
    ["auto-trigger-rule", "checkAutoTrigger"],
    ["widget-audience", "askPlayerVersion"],
    ["language", "checkOpenRows"],
  ] as const)("an open %s row gives %s", (id, next) => {
    expect(
      nextFromOpenRows([row("segments", "pass"), row(id, "unknown")]),
    ).toBe(next);
  });
});
