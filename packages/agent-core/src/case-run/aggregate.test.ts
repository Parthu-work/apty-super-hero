import { describe, expect, it } from "vitest";
import { aggregate, type CaseCause, changedRows } from "./aggregate.js";
import type { ChecklistRow } from "./rows.js";

const cause = (over: Partial<CaseCause>): CaseCause => ({
  ruleId: "FL4-F4-05",
  group: "Item",
  kind: "issue",
  summary: "s",
  fix: "f",
  evidence: [],
  subject: "1",
  ...over,
});

const row = (over: Partial<ChecklistRow>): ChecklistRow => ({
  id: "4.x:X:1",
  group: "Item",
  label: "l",
  status: "pass",
  source: "agent",
  version: "4.x",
  ...over,
});

describe("aggregate (WP10)", () => {
  it("WP13: lists a demoted rule's issue as a possible cause, never under Issues found", () => {
    const result = aggregate({
      version: "5.x",
      symptoms: ["S-STEP"],
      rows: [],
      causes: [
        cause({ ruleId: "SEL-07", kind: "issue" }),
        cause({ ruleId: "ST5-01", kind: "issue", subject: "2" }),
      ],
      registry: { candidates: ["SEL-07"] },
    });
    expect(result.issues.map((c) => c.ruleId)).toEqual(["ST5-01"]);
    expect(result.candidates.map((c) => c.ruleId)).toEqual(["SEL-07"]);
    const only = aggregate({
      version: "5.x",
      symptoms: ["S-STEP"],
      rows: [],
      causes: [cause({ ruleId: "SEL-07" })],
      registry: { candidates: ["SEL-07"] },
    });
    expect([only.status, only.issues.length]).toEqual(["candidates", 0]);
  });

  it("lists an issue on an inferred condition as a possible cause, whichever group sent it (owner Q5)", () => {
    const result = aggregate({
      version: "4.x",
      symptoms: ["S-LIST"],
      rows: [],
      causes: [
        cause({ ruleId: "LD4-D-22", condition: "D-22" }),
        cause({ ruleId: "SCR-09", condition: "SCR-09/4x", subject: "2" }),
      ],
    });
    expect(result.issues.map((c) => c.ruleId)).toEqual(["SCR-09"]);
    expect(result.candidates.map((c) => c.ruleId)).toEqual(["LD4-D-22"]);
  });

  it("orders causes by gate, scripts that block right after load, and dedupes by rule and subject", () => {
    const result = aggregate({
      version: "4.x",
      symptoms: ["S-LIST"],
      rows: [],
      causes: [
        cause({ ruleId: "U", group: "User history" }),
        cause({ ruleId: "I", group: "Item" }),
        cause({ ruleId: "SCR-13/4x", group: "Scripts" }),
        cause({ ruleId: "W", group: "Widget" }),
        cause({ ruleId: "L", group: "Load" }),
        cause({ ruleId: "I", group: "Item" }),
      ],
    });
    expect(result.issues.map((c) => c.ruleId)).toEqual([
      "L",
      "SCR-13/4x",
      "W",
      "I",
      "U",
    ]);
    expect(result.status).toBe("issues");
    expect(result.headline).toBe("Issues found, please fix all of these");
  });

  it("an issue outranks a candidate for the same rule and subject", () => {
    const result = aggregate({
      version: "5.x",
      symptoms: ["S-AUTO"],
      rows: [],
      causes: [cause({ kind: "candidate" }), cause({ kind: "issue" })],
    });
    expect(result.issues).toHaveLength(1);
    expect(result.candidates).toHaveLength(0);
  });

  it("is candidates, clear or no_data when nothing is an issue", () => {
    const base = {
      version: "4.x" as const,
      symptoms: ["S-STEP" as const],
      rows: [],
    };
    expect(
      aggregate({ ...base, causes: [cause({ kind: "candidate" })] }).status,
    ).toBe("candidates");
    expect(aggregate({ ...base, causes: [] }).headline).toBe(
      "No issue found in Apty's data",
    );
    const none = aggregate({
      ...base,
      causes: [],
      noData: "flow.json: request failed",
    });
    expect(none.status).toBe("no_data");
    expect(none.noDataReason).toBe("flow.json: request failed");
    expect(
      aggregate({ ...base, causes: [cause({})], noData: "x" }).status,
    ).toBe("no_data");
  });

  it("lists undecided rows that are not candidates as not checked", () => {
    const result = aggregate({
      version: "4.x",
      symptoms: ["S-STEP"],
      rows: [
        row({
          id: "4.x:A:1",
          ruleId: "A",
          status: "unknown",
          label: "Frame decided by the player",
        }),
        row({
          id: "4.x:B:1",
          ruleId: "B",
          status: "unknown",
          label: "Candidate row",
        }),
        row({
          id: "4.x:C:1",
          ruleId: "C",
          status: "unknown",
          pending: true,
          label: "Still running",
        }),
      ],
      causes: [cause({ ruleId: "B", kind: "candidate" })],
    });
    expect(result.notChecked).toEqual(["Frame decided by the player"]);
  });

  it("names the rows whose status changed since the last run", () => {
    const before = [
      row({ id: "a", status: "fail" }),
      row({ id: "b", status: "pass" }),
    ];
    const after = [
      row({ id: "a", status: "pass" }),
      row({ id: "b", status: "pass" }),
      row({ id: "c" }),
    ];
    expect(changedRows(before, after)).toEqual(["a"]);
    expect(
      aggregate({
        version: "4.x",
        symptoms: [],
        rows: after,
        causes: [],
        previous: before,
      }).changed,
    ).toEqual(["a"]);
  });
});
