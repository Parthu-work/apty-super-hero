import { describe, expect, it } from "vitest";
import { activities4x, runActivities4x } from "./activities-4x";
import type { GroupOutput } from "./check-group";
import { evidenceFrom } from "./diagnosis-test-utils";
import type { Rec } from "./pack-kit";

const ON = { status: true };
const ACTIVITY: Rec = {
  id: 31,
  name: "Raise a purchase order",
  events: [
    { id: "e1", isStartEvent: true, isExitPoint: false },
    { id: "e2", isExitPoint: true },
  ],
  rules: [{ events: [], rule: {} }],
  augmentationScript: [{ events: ["e1"], customJS: "return {}" }],
};

function run(flags: Rec, query?: string): GroupOutput {
  return runActivities4x({
    evidence: evidenceFrom({
      "feature-flag.json": flags,
      "activities.json": [ACTIVITY],
    }),
    symptoms: ["S-SCRIPT"],
    ...(query ? { query } : {}),
    page: {},
    now: 0,
  });
}

const labels = (out: GroupOutput) => out.rows.map((r) => r.label);

describe("4.x activity rows (AC4)", () => {
  it("reads activities.json for S-SCRIPT on 4.x only", () => {
    expect(activities4x.files("4.x", "S-SCRIPT")).toContain("activities.json");
    expect(activities4x.files("5.x", "S-SCRIPT")).toEqual([]);
    expect(activities4x.files("4.x", "S-KC")).toEqual([]);
  });

  it("D-36: off by flag or when self-hosted, their rules and scripts never run", () => {
    expect(labels(run({}))).toEqual([
      "Activities: off (their flag is off), so their rules and scripts never run",
    ]);
    expect(
      labels(run({ enhancedActivities: ON, selfHosted: ON }))[0],
    ).toContain("self-hosted");
  });

  it("D-36: off while activities are published, that may be why a script does not run", () => {
    expect(run({}).causes).toMatchObject([
      { ruleId: "AC4-D-36", kind: "candidate" },
    ]);
  });

  it("D-36: on, it counts them, and a named one shows its start event and exit-only rules", () => {
    const out = run({ enhancedActivities: ON }, "raise a purchase order");
    expect(labels(out)[0]).toBe("Activities: on, 1 published");
    expect(labels(out)[1]).toContain(
      "events before its start event are ignored",
    );
    expect(labels(out)[1]).toContain(
      "1 rule(s) or script(s) with no event run only at an exit point",
    );
    expect(out.rows.every((r) => r.status === "info")).toBe(true);
    expect(out.causes).toEqual([]);
  });
});
