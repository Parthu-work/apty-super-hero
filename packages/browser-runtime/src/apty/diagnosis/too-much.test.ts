import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { Excess, GroupInputBase } from "./check-group.js";
import { evidenceFrom } from "./diagnosis-test-utils.js";
import { tooMuch4x, tooMuch5x } from "./too-much.js";

const NOW = Date.parse("2027-03-10T12:00:00Z");

interface Asked {
  excess?: Excess;
  symptom?: SymptomId;
  release?: string;
  query?: string;
  migrated?: boolean;
}

const ask = (
  pack: typeof tooMuch5x,
  files: Record<string, unknown>,
  {
    excess,
    symptom = "S-TOOLTIP",
    release,
    query = "Owner help",
    migrated,
  }: Asked,
) => {
  const evidence = {
    ...evidenceFrom(files),
    ...(release ? { playerRelease: release } : {}),
  };
  const { rows, causes } = pack.run({
    evidence,
    symptoms: [symptom],
    query,
    now: NOW,
    ...(excess ? { excess } : {}),
    ...(migrated ? { migrated } : {}),
  } as GroupInputBase);
  return {
    rows,
    ids: rows.map((r) => r.ruleId),
    stated: causes.filter((c) => c.kind === "issue").map((c) => c.ruleId),
    possible: causes.filter((c) => c.kind === "candidate").map((c) => c.ruleId),
    words: JSON.stringify([rows, causes]),
  };
};

describe("5.x: more than it should", () => {
  const tooltip = { sourceId: "t1", name: "Owner help" };
  const files = (item = {}, segments: unknown[] = []) => ({
    "tooltip.json": [{ ...tooltip, ...item }],
    "segment.json": segments,
    "rule.json": [{ id: "r1", name: "On the form" }],
  });
  const LISTED = [{ id: "s1", name: "Managers", tooltipIds: ["t1"] }];

  it("says nothing when the message does not complain of too much", () => {
    expect(ask(tooMuch5x, files(), {}).ids).toEqual([]);
  });

  it("no rule and no segment is the cause", () => {
    expect(ask(tooMuch5x, files(), { excess: "people" }).stated).toEqual([
      "OVR-01",
    ]);
  });

  it("with a rule and a segment, both are only possible: what they should match is not in the files", () => {
    const got = ask(tooMuch5x, files({ visibilityRuleId: "r1" }, LISTED), {
      excess: "people",
    });
    expect(got.stated).toEqual([]);
    expect(got.possible).toEqual(["OVR-03", "OVR-04"]);
    expect(got.words).toContain("On the form");
    expect(got.words).toContain("Managers");
  });

  it("a Hide rule is the cause: 5.x shows the item where the rule is true", () => {
    const got = ask(
      tooMuch5x,
      files({ visibilityRuleId: "r1", visibilityRuleAction: "HIDE" }, LISTED),
      { excess: "pages" },
    );
    expect(got.stated).toEqual(["OVR-03"]);
    expect(got.words).toContain("set to hide where");
  });

  it("says a 4.x rule may have been left out only when the message says it was moved", () => {
    const asked = { excess: "pages" } as const;
    expect(ask(tooMuch5x, files(), asked).words).not.toContain("4.x");
    const moved = ask(tooMuch5x, files(), { ...asked, migrated: true });
    expect(moved.stated).toEqual(["OVR-01"]);
    expect(moved.words).toContain("may not have been able to convert it");
  });

  it("no rule is the cause of too many pages, and not of too many people", () => {
    expect(
      ask(tooMuch5x, files({}, LISTED), { excess: "pages" }).stated,
    ).toEqual(["OVR-02"]);
    expect(
      ask(tooMuch5x, files({}, LISTED), { excess: "people" }).stated,
    ).toEqual([]);
  });

  it("segments that were not read are said to be, never taken as none", () => {
    const { "segment.json": _unread, ...rest } = files();
    const got = ask(tooMuch5x, rest, { excess: "people" });
    expect(got.stated).toEqual([]);
    expect(got.rows.find((r) => r.ruleId === "OVR-04")?.status).toBe("unknown");
  });

  it("two items with the name decide nothing", () => {
    const two = files();
    two["tooltip.json"].push({ sourceId: "t2", name: "Owner help" });
    expect(ask(tooMuch5x, two, { excess: "people" }).ids).toEqual([]);
  });

  it("nothing ends on a date, unless a rule or a number of occurrences could end it", () => {
    expect(ask(tooMuch5x, files(), { excess: "ended" }).stated).toEqual([
      "OVR-10",
    ]);
    expect(
      ask(tooMuch5x, files({ visibilityRuleId: "r1" }), { excess: "ended" })
        .possible,
    ).toEqual(["OVR-10"]);
    const repeating = {
      "announcement.json": [
        { ...tooltip, recurrenceConfig: { type: "REPEAT" } },
      ],
      "segment.json": [],
      "rule.json": [],
    };
    expect(
      ask(tooMuch5x, repeating, { excess: "ended", symptom: "S-ANNOUNCE" })
        .possible,
    ).toEqual(["OVR-10"]);
  });

  const workflow = (frequency?: string) => ({
    "workflow.json": [
      {
        sourceId: "w1",
        name: "Owner help",
        stepsAutoTrigger: frequency
          ? [
              {
                attachedRule: {
                  id: "r1",
                  ruleAction: { type: "AUTO_TRIGGER", metaData: { frequency } },
                },
              },
            ]
          : [],
      },
    ],
  });
  const often = { excess: "often", symptom: "S-AUTO" } as const;

  it("Every time is the cause of a start at every visit; any other frequency is not", () => {
    expect(ask(tooMuch5x, workflow("EVERY_TIME"), often).stated).toEqual([
      "OVR-06",
    ]);
    const once = ask(tooMuch5x, workflow("ONCE"), often);
    expect(once.stated).toEqual([]);
    expect(once.possible).toEqual(["OVR-06"]);
  });

  it("with no auto-trigger, something else starts it: possible, never stated", () => {
    const got = ask(tooMuch5x, workflow(), often);
    expect(got.stated).toEqual([]);
    expect(got.possible).toEqual(["OVR-07"]);
  });

  it("a script on DOM change is why it runs again; one on load is not", () => {
    const scripts = (executeOn: string) => ({
      "application-script.json": [{ executeOn, scriptContent: "return 1" }],
    });
    const again = { excess: "script", symptom: "S-SCRIPT" } as const;
    expect(ask(tooMuch5x, scripts("DOM_CHANGE"), again).stated).toEqual([
      "OVR-09",
    ]);
    expect(ask(tooMuch5x, scripts("APPLICATION_LOAD"), again).ids).toEqual([]);
  });
});

describe("4.x: more than it should", () => {
  const files = (item = {}, segments: unknown[] = []) => ({
    "tooltip.json": [{ id: 7, name: "Owner help", ...item }],
    "segments.json": segments,
    "rules.json": [{ id: 3, name: "On the form" }],
  });
  const LISTED = [{ id: 1, name: "Managers", tooltips: [7] }];

  it("no rule and no segment is the cause, for the people outside the segments", () => {
    const got = ask(tooMuch4x, files(), { excess: "people" });
    expect(got.stated).toEqual(["OVR-01"]);
    expect(got.words).toContain("outside your segments");
  });

  it("a segment does not limit who is in none", () => {
    const got = ask(tooMuch4x, files({ attachedRule: { id: 3 } }, LISTED), {
      excess: "people",
    });
    expect(got.stated).toEqual([]);
    expect(got.possible).toEqual(["OVR-05", "OVR-03", "OVR-04"]);
  });

  it.each([
    ["4.29.18", false],
    ["4.29.16", true],
    [undefined, true],
  ])("an announcement on Client %s: shown outside its segment %s", (release, shown) => {
    const got = ask(
      tooMuch4x,
      {
        "announcement.json": [{ id: 7, name: "Owner help" }],
        "segments.json": [{ id: 1, name: "Managers", announcements: [7] }],
        "rules.json": [],
      },
      {
        excess: "people",
        symptom: "S-ANNOUNCE",
        ...(release ? { release } : {}),
      },
    );
    expect(got.possible.includes("OVR-05" as never)).toBe(shown);
  });

  it("an announcement with a link of its own may have been opened by it", () => {
    const got = (excess: "people" | "often") =>
      ask(
        tooMuch4x,
        {
          "announcement.json": [
            { id: 7, name: "Owner help", externalUniqueId: "owner-help" },
          ],
          "segments.json": [{ id: 1, name: "Managers", announcements: [7] }],
          "rules.json": [],
        },
        { excess, symptom: "S-ANNOUNCE", release: "4.29.18" },
      ).possible;
    expect(got("people")).toContain("OVR-08");
    expect(got("often")).not.toContain("OVR-08");
  });

  it("a checklist names its own segments", () => {
    const task = (segments: number[]) => ({
      "onboarding.json": [{ id: 7, name: { 1: "Owner help" }, segments }],
      "segments.json": [{ id: 1, name: "Managers" }],
      "rules.json": [],
    });
    const asked = { excess: "people", symptom: "S-ONBOARD" } as const;
    expect(ask(tooMuch4x, task([]), asked).stated).toEqual(["OVR-01"]);
    expect(ask(tooMuch4x, task([1]), asked).stated).toEqual([]);
  });

  const scheduled = (fromDate: string, toDate?: string) =>
    files({
      scheduleEnabled: true,
      timeZone: "Local",
      fromDate,
      ...(toDate ? { toDate } : {}),
    });

  it("no end date is why it stays; a past one means the page is not up to date", () => {
    const ended = { excess: "ended" } as const;
    expect(ask(tooMuch4x, files(), ended).stated).toEqual(["OVR-10"]);
    expect(ask(tooMuch4x, scheduled("2027-01-01"), ended).stated).toEqual([
      "OVR-10",
    ]);
    const past = ask(tooMuch4x, scheduled("2027-01-01", "2027-02-01"), ended);
    expect(past.stated).toEqual([]);
    expect(past.words).toContain("Today is outside");
    const open = ask(tooMuch4x, scheduled("2027-01-01", "2027-05-01"), ended);
    expect(open.stated).toEqual([]);
    expect(open.words).toContain("today it still shows");
  });

  it("rule scripts run at every page change, the segment script does not", () => {
    const again = { excess: "script", symptom: "S-SCRIPT" } as const;
    const scripted = [
      {
        id: 3,
        name: "On the form",
        ruleContextPool: { customScriptPool: { a: "1" } },
      },
    ];
    const got = ask(tooMuch4x, { "rules.json": scripted }, again);
    expect(got.possible).toEqual(["OVR-09"]);
    expect(got.words).toContain("On the form");
    expect(ask(tooMuch4x, { "rules.json": [] }, again).words).toContain(
      "once per page load",
    );
  });
});
