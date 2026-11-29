import { describe, expect, it } from "vitest";
import type { DiagnosisResult, GateResult } from "../diagnosis/types";
import { packAsGroup } from "./case-answer";

const gate = (
  id: GateResult["id"],
  ruleId: GateResult["ruleId"],
): GateResult => ({
  id,
  status: "fail",
  ruleId,
  reason: "filesRead",
  params: {},
  detail: `${ruleId} detail`,
  evidence: [`${ruleId} evidence`],
  cardPageId: "1",
});

describe("packAsGroup (WP10 with session A's WP8 gates)", () => {
  it("puts each check gate in its checklist group, and the verdict's causes in the case", () => {
    const result = {
      packId: "element-not-found",
      cardPageId: "1",
      verifiedOn: "5.x",
      aptyVersion: "5.x",
      subject: { kind: "workflow", matched: [] },
      gates: [
        gate("load-locales", "LD5-03"),
        gate("permalink", "LC5-02"),
        gate("step-timing", "ST5-03"),
        gate("step-screen-token", "ST5-08"),
        gate("list-label", "LI5-02"),
      ],
      verdict: {
        status: "cause_found",
        headline: "x",
        causes: [
          {
            ruleId: "ST5-03",
            cardPageId: "1",
            params: { name: "Step 2" },
            summary: "s",
            fix: "f",
            evidence: ["e"],
          },
        ],
      },
      confidence: "likely",
      files: [],
      notChecked: [],
    } as DiagnosisResult;
    const out = packAsGroup(result).run({
      evidence: { connection: { ok: true }, observedNames: [], files: {} },
      symptoms: ["S-STEP"],
      page: {},
      now: 0,
    });
    expect(out.rows.map((r) => [r.ruleId, r.group])).toEqual([
      ["LD5-03", "Load"],
      ["LC5-02", "Launch"],
      ["ST5-03", "Steps"],
      ["ST5-08", "Element"],
      ["LI5-02", "Item"],
    ]);
    expect(out.causes).toEqual([
      expect.objectContaining({
        ruleId: "ST5-03",
        group: "Steps",
        kind: "issue",
        subject: "Step 2",
      }),
    ]);
  });
});
