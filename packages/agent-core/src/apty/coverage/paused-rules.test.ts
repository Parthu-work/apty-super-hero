import { describe, expect, it } from "vitest";
import type { CaseCause, CaseRunResult } from "../../case-run/aggregate.js";
import type { ChecklistRow } from "../../case-run/rows.js";
import { collectFor, pausedCaseRun, pausedRow } from "./paused-rules.js";

const row = (
  ruleId: string,
  status: ChecklistRow["status"],
): ChecklistRow => ({
  id: `4.x:${ruleId}:`,
  group: "Audience",
  label: `label of ${ruleId}`,
  status,
  source: "agent",
  ruleId,
  version: "4.x",
  evidence: ["segments.json: 1"],
  reason: "what the check found",
});
const cause = (ruleId: string, kind: CaseCause["kind"]): CaseCause => ({
  ruleId,
  group: "Audience",
  kind,
  summary: ruleId,
  fix: "f",
  evidence: [],
  subject: "",
});
const caseRun = (over: Partial<CaseRunResult>): CaseRunResult => ({
  status: "issues",
  headline: "Issues found, please fix all of these",
  version: "4.x",
  symptoms: ["S-ANNOUNCE"],
  issues: [],
  candidates: [],
  notChecked: [],
  rows: [],
  ...over,
});
const paused = new Set(["AN4-A4-11"]);

describe("pausedCaseRun", () => {
  it("withholds a paused rule's issue and says what to collect", () => {
    const out = pausedCaseRun(
      caseRun({
        issues: [cause("AN4-A4-11", "issue")],
        rows: [row("AN4-A4-11", "fail"), row("AN4-A4-03", "pass")],
      }),
      paused,
    );
    expect(out.status).toBe("clear");
    expect(out.issues).toEqual([]);
    expect(out.notChecked).toEqual(["label of AN4-A4-11"]);
    expect(out.rows[0]).toMatchObject({
      status: "unknown",
      reason: `This check is paused; collect: ${collectFor("AN4-A4-11")}.`,
    });
    expect(out.rows[0]).not.toHaveProperty("evidence");
    expect(out.rows[1]).toEqual(row("AN4-A4-03", "pass"));
  });

  it("withholds a pass too: a paused rule clears nothing", () => {
    expect(pausedRow(row("AN4-A4-11", "pass"), paused).status).toBe("unknown");
  });

  it.each(["issue", "candidate"] as const)(
    "keeps another rule's %s",
    (kind) => {
      const kept = cause("CNV-03", kind);
      const out = pausedCaseRun(
        caseRun({
          issues: [
            cause("AN4-A4-11", "issue"),
            ...(kind === "issue" ? [kept] : []),
          ],
          candidates: kind === "candidate" ? [kept] : [],
        }),
        paused,
      );
      expect(out.status).toBe(kind === "issue" ? "issues" : "candidates");
      expect([...out.issues, ...out.candidates]).toEqual([kept]);
    },
  );

  it("stays no_data when Apty's files could not be read", () => {
    expect(
      pausedCaseRun(
        caseRun({ status: "no_data", rows: [row("AN4-A4-11", "unknown")] }),
        paused,
      ).status,
    ).toBe("no_data");
  });

  it("returns the case itself when it holds no paused rule", () => {
    const run = caseRun({ rows: [row("CNV-03", "fail")] });
    expect(pausedCaseRun(run, paused)).toBe(run);
  });
});
