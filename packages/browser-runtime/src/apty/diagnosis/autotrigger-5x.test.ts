import { describe, expect, it } from "vitest";
import {
  autoTriggerGroup5x,
  dateDiff,
  eligibleAgain,
} from "./autotrigger-5x.js";
import type { ClientEvidence } from "./types.js";

const RULE = "01000000-0000-7000-8000-0000000000a1";
const trigger = (frequency: string | null) => ({
  id: "t1",
  stepType: "ATTACHED",
  attachedRule: {
    id: RULE,
    ruleAction: {
      type: "AUTO_TRIGGER",
      toolDetails: { toolType: "WORKFLOW", toolId: "src-1", stepId: "step-1" },
      metaData: { action: "START", frequency, delay: 0 },
    },
  },
});
const workflow = (frequency: string | null = "ONCE", extra = {}) => ({
  id: "wf-1",
  sourceId: "src-1",
  stepsAutoTrigger: [trigger(frequency)],
  ...extra,
});
const evidence = (
  ruleResult?: boolean | "unknown",
  lastRun?: string,
  extra: Partial<ClientEvidence> = {},
): ClientEvidence => ({
  connection: { ok: true },
  observedNames: [],
  files: {
    ...(lastRun !== undefined
      ? {
          "users/u-1.json": {
            name: "users/u-1.json",
            status: "ok" as const,
            json: {
              toolsCompletionProgress: {
                autoTriggerData: {
                  flows: lastRun ? { "src-1": { "step-1": lastRun } } : {},
                },
              },
            },
          },
        }
      : {}),
  },
  ...(ruleResult !== undefined
    ? {
        ruleEval: {
          pageUrl: "https://crm.example.com/",
          results: { [RULE]: ruleResult },
          traces: {},
          names: { [RULE]: "On leads page" },
        },
      }
    : {}),
  ...extra,
});
const NOW = new Date("2026-11-29T12:00:00Z");

describe("the player's date differences", () => {
  it("counts days, weeks from the start's weekday, and calendar months", () => {
    const start = new Date("2026-11-27T12:00:00Z"); // a Friday
    expect(dateDiff.days(start, NOW)).toBe(2);
    expect(dateDiff.weeks(start, NOW)).toBe(1);
    expect(dateDiff.months(new Date("2026-10-31T12:00:00Z"), NOW)).toBe(1);
  });

  it("decides each frequency as the player does, and reads an unknown one as ONCE", () => {
    const yesterday = "2026-11-28T11:00:00Z";
    expect(eligibleAgain(undefined, "ONCE", NOW)).toBe(true);
    expect(eligibleAgain(yesterday, "ONCE", NOW)).toBe(false);
    expect(eligibleAgain(yesterday, null, NOW)).toBe(false);
    expect(eligibleAgain(yesterday, "HOURLY", NOW)).toBe(false);
    expect(eligibleAgain(yesterday, "EVERY_TIME", NOW)).toBe(true);
    expect(eligibleAgain(yesterday, "ONCE_A_DAY", NOW)).toBe(true);
    expect(eligibleAgain("2026-11-29T01:00:00Z", "ONCE_A_DAY", NOW)).toBe(
      false,
    );
    expect(eligibleAgain("2026-11-25T12:00:00Z", "ONCE_A_MONTH", NOW)).toBe(
      false,
    );
  });
});

describe("autoTriggerGroup5x", () => {
  it("names a workflow with no auto-trigger step, and fields the 5.x player does not read", () => {
    const none = autoTriggerGroup5x(
      evidence(),
      { id: "wf", sourceId: "s" },
      "W",
      NOW,
    );
    expect(none.causes).toMatchObject([
      { ruleId: "AT5-01", params: { name: "W" } },
    ]);
    const unused = autoTriggerGroup5x(
      evidence(),
      {
        id: "wf",
        sourceId: "s",
        autoTriggerRuleId: RULE,
        autoTriggerFrequency: "ONCE",
        autoTriggerDelay: 0,
      },
      "W",
      NOW,
    );
    expect(unused.causes[0]).toMatchObject({ params: { variant: "unused" } });
    expect(unused.causes[0]?.summary).toMatch(/reads only auto-trigger steps/);
  });

  it("says when the rule starts another workflow, or one that is not published", () => {
    const listed = (sourceIds: string[]): ClientEvidence => {
      const base = evidence(true);
      return {
        ...base,
        files: {
          ...base.files,
          "workflow.json": {
            name: "workflow.json",
            status: "ok",
            json: sourceIds.map((sourceId) => ({
              ...workflow(),
              sourceId,
              locales: [{ locale: "en", name: `Workflow ${sourceId}` }],
            })),
          },
        },
      };
    };
    const onIt = (sourceIds: string[]) =>
      autoTriggerGroup5x(
        listed(sourceIds),
        { ...workflow(), sourceId: "src-9" },
        "W",
        NOW,
      ).causes.filter((c) => c.ruleId === "AT5-06");
    expect(onIt(["src-9", "src-1"])[0]?.summary).toMatch(/Workflow src-1/);
    expect(onIt(["src-9"])[0]?.summary).toMatch(/not published/);
    expect(
      autoTriggerGroup5x(listed(["src-1"]), workflow(), "W", NOW).causes.filter(
        (c) => c.ruleId === "AT5-06",
      ),
    ).toEqual([]);
  });

  it("decides the attached rule on the page", () => {
    const off = autoTriggerGroup5x(evidence(false, ""), workflow(), "W", NOW);
    expect(off.causes.map((c) => c.ruleId)).toEqual(["AT5-02"]);
    expect(off.causes[0]?.summary).toMatch(/"On leads page"/);
    const on = autoTriggerGroup5x(evidence(true, ""), workflow(), "W", NOW);
    expect(on.causes).toEqual([]);
    expect(on.gates.find((g) => g.id === "auto-trigger-rule")?.status).toBe(
      "pass",
    );
    const open = autoTriggerGroup5x(evidence(), workflow(), "W", NOW);
    expect(open.gates.find((g) => g.id === "auto-trigger-rule")?.status).toBe(
      "unknown",
    );
    const everyTime = autoTriggerGroup5x(
      evidence(true, ""),
      workflow("EVERY_TIME"),
      "W",
      NOW,
    );
    expect(
      everyTime.gates.find((g) => g.id === "auto-trigger-rule")?.reason,
    ).toBe("autoTriggerEveryTime");
  });

  it("reads the user's record against the frequency", () => {
    const spent = autoTriggerGroup5x(
      evidence(true, "2026-11-20T09:00:00Z"),
      workflow("ONCE"),
      "W",
      NOW,
    );
    expect(spent.causes).toMatchObject([
      { ruleId: "AT5-03", params: { date: "2026-11-20", frequency: "ONCE" } },
    ]);
    expect(spent.causes[0]?.summary).toBe(
      '"W" already auto-started for this user on 2026-11-20, and its frequency is ONCE, so it does not start again.',
    );
    const due = autoTriggerGroup5x(
      evidence(true, "2026-11-20T09:00:00Z"),
      workflow("ONCE_A_DAY"),
      "W",
      NOW,
    );
    expect(due.causes).toEqual([]);
    const first = autoTriggerGroup5x(
      evidence(true, ""),
      workflow("ONCE"),
      "W",
      NOW,
    );
    expect(
      first.gates.find((g) => g.id === "auto-trigger-frequency")?.reason,
    ).toBe("autoTriggerNoRecord");
    const unread = autoTriggerGroup5x(evidence(true), workflow(), "W", NOW);
    expect(
      unread.gates.find((g) => g.id === "auto-trigger-frequency"),
    ).toMatchObject({
      status: "unknown",
      reason: "autoTriggerUserUnread",
    });
  });

  it("always asks to close an open Apty dialog, and notes restriction patterns", () => {
    const group = autoTriggerGroup5x(
      evidence(true, "", {
        files: {
          "app-data.json": {
            name: "app-data.json",
            status: "ok",
            json: {
              config: { widgetConfig: { restrictionPatterns: ["/admin"] } },
            },
          },
          "users/u-1.json": { name: "users/u-1.json", status: "ok", json: {} },
        },
      }),
      workflow(),
      "W",
      NOW,
    );
    expect(group.gates.map((g) => g.id)).toEqual([
      "auto-trigger",
      "auto-trigger-rule",
      "auto-trigger-frequency",
      "restriction",
      "auto-trigger-dialog",
    ]);
  });
});
