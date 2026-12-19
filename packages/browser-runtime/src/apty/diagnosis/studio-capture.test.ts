import { describe, expect, it } from "vitest";
import { studioSideOnly } from "./studio-capture.js";
import type { GateResult } from "./types.js";

const row = (
  reason: string,
  status: GateResult["status"] = "pass",
  id = "capture",
): GateResult =>
  ({
    id,
    status,
    reason,
    ruleId: "CAP-01",
    params: {},
  }) as unknown as GateResult;

const part = (...gates: GateResult[]) => ({ gates, causes: [] });

describe("studioSideOnly", () => {
  it("hands over to Studio only when every element read for capture has a steady selector", () => {
    expect(studioSideOnly([part(row("captureStable"))])).toBe(true);
    expect(
      studioSideOnly([
        part(row("captureStable")),
        part(row("captureNotRead", "unknown")),
      ]),
    ).toBe(false);
    expect(
      studioSideOnly([
        part(row("captureStable")),
        part(row("capturePositional", "info")),
      ]),
    ).toBe(false);
  });

  it("does not hand over with a cause or candidate anywhere, or with no element read for capture", () => {
    const cause = { ruleId: "SEL-08" } as never;
    expect(
      studioSideOnly([
        part(row("captureStable")),
        { gates: [row("severalMatches", "fail", "lookup")], causes: [cause] },
      ]),
    ).toBe(false);
    expect(
      studioSideOnly([
        { gates: [row("captureStable")], causes: [], candidates: [cause] },
      ]),
    ).toBe(false);
    expect(studioSideOnly([part(row("oneMatch", "pass", "lookup"))])).toBe(
      false,
    );
  });
});
