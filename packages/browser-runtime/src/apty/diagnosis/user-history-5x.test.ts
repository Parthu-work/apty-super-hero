import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { evidenceFrom } from "./diagnosis-test-utils";
import type { Rec } from "./pack-kit";
import { runUserHistory5x, userHistory5x } from "./user-history-5x";

const FLOW = "0c000000-0000-7000-8000-000000000051";
const NOW = Date.UTC(2026, 11, 2, 12);
const DAY = 24 * 60 * 60 * 1000;

const appData = (reminders: boolean) => ({
  config: { widgetConfig: { features: { reminders } } },
});

function run(
  symptoms: Array<"S-SAVE" | "S-REMIND" | "S-DAPTY">,
  user?: unknown,
  query?: string,
  reminders = true,
  playerRelease: string | undefined = "5.2.4",
): GroupOutput {
  return runUserHistory5x({
    evidence: {
      ...evidenceFrom({
        "app-data.json": appData(reminders),
        "workflow.json": [{ sourceId: FLOW, name: "Create an order" }],
        ...(user !== undefined ? { "users/{userId}.json": user } : {}),
      }),
      playerRelease,
    },
    symptoms,
    ...(query ? { query } : {}),
    page: {},
    now: NOW,
  });
}

const rows = (out: GroupOutput, ruleId: string) =>
  out.rows.filter((r) => r.ruleId === ruleId);
const cause = (out: GroupOutput, ruleId: string) =>
  out.causes.find((c) => c.ruleId === ruleId);
const reminder = (extra: Rec): Rec => ({
  id: "r1",
  name: "Submit timesheet",
  dateTime: new Date(NOW + DAY).toISOString(),
  completed: false,
  ...extra,
});

describe("5.x user history rows for saves, reminders and chats (UH5)", () => {
  it("reads app data and the item files for S-SAVE and S-REMIND on 5.x only", () => {
    expect(userHistory5x.files("5.x", "S-SAVE")).toContain("workflow.json");
    expect(userHistory5x.files("5.x", "S-REMIND")).toContain("app-data.json");
    expect(userHistory5x.files("4.x", "S-SAVE")).toEqual([]);
    expect(userHistory5x.files("5.x", "S-LIST")).toEqual([]);
  });

  it("C-3 (S-SAVE): a favourite missing from the user's file is a candidate failed save", () => {
    const missing = run(["S-SAVE"], { favorites: { workflows: [] } }, FLOW);
    expect(cause(missing, "UH5-C-3")?.kind).toBe("candidate");
    const saved = run(["S-SAVE"], { favorites: { workflows: [FLOW] } }, FLOW);
    expect(rows(saved, "UH5-C-3")[0]?.status).toBe("pass");
    expect(rows(run(["S-SAVE"], {}), "UH5-C-3")).toEqual([]);
  });

  it("C-4: an unreadable user file means the next save overwrites the user's progress", () => {
    const broken = runUserHistory5x({
      evidence: {
        ...evidenceFrom({ "app-data.json": appData(true) }),
        files: {
          "users/{userId}.json": {
            name: "users/{userId}.json",
            status: "unparsable",
          },
        },
      } as never,
      symptoms: ["S-SAVE"],
      page: {},
      now: NOW,
    });
    expect(cause(broken, "UH5-C-4")?.kind).toBe("issue");
    expect(rows(broken, "UH5-C-3")).toEqual([]);
  });

  it("C-11: reminders off in the widget's settings schedule none", () => {
    const off = run(
      ["S-REMIND"],
      { reminders: [reminder({})] },
      "Submit timesheet",
      false,
    );
    expect(cause(off, "UH5-C-11")?.kind).toBe("issue");
    expect(rows(off, "UH5-C-11")).toHaveLength(1);
  });

  it("C-11: a done or past reminder never fires; one ahead does; beyond 24.8 days is a candidate", () => {
    const status = (r: Rec) =>
      rows(
        run(["S-REMIND"], { reminders: [r] }, "Submit timesheet"),
        "UH5-C-11",
      ).map((x) => x.status);
    expect(status(reminder({ completed: true }))).toEqual(["pass", "fail"]);
    expect(
      status(reminder({ dateTime: new Date(NOW - DAY).toISOString() })),
    ).toEqual(["pass", "fail"]);
    expect(status(reminder({}))).toEqual(["pass", "pass"]);
    const far = run(
      ["S-REMIND"],
      {
        reminders: [
          reminder({ dateTime: new Date(NOW + 30 * DAY).toISOString() }),
        ],
      },
      "Submit timesheet",
    );
    expect(cause(far, "UH5-C-11")?.kind).toBe("candidate");
  });

  it.each([
    true,
    false,
  ])("C-11: from player 5.2.5 there are no reminders, with the setting %s", (setting) => {
    const out = run(
      ["S-REMIND"],
      { reminders: [reminder({})] },
      "Submit timesheet",
      setting,
      "5.2.5",
    );
    expect(rows(out, "UH5-C-11").map((r) => r.status)).toEqual(["fail"]);
    expect(cause(out, "UH5-C-11")?.fix).not.toMatch(/turn on/i);
    expect(rows(out, "UH5-C-3")).toEqual([]);
    const earlier = run(
      ["S-REMIND"],
      { reminders: [reminder({})] },
      "Submit timesheet",
      setting,
      "5.2.1",
    );
    expect(rows(earlier, "UH5-C-11")[0]?.status).toBe(
      setting ? "pass" : "fail",
    );
  });

  it("C-11: with the player version unread, a reminder is not promised", () => {
    const out = run(
      ["S-REMIND"],
      { reminders: [reminder({})] },
      "Submit timesheet",
      true,
      "",
    );
    expect(rows(out, "UH5-C-11").map((r) => r.status)).toEqual([
      "unknown",
      "unknown",
    ]);
    expect(cause(out, "UH5-C-11")?.summary).toContain("From 5.2.5");
  });

  it.each([
    ["5.2.1", "never reports an error"],
    ["5.2.4", "never reports an error"],
    ["5.2.5", "tries the save three times and then reports nothing"],
  ])("C-3: a failed favourite save is silent in %s: it %s", (release, says) => {
    const out = run(
      ["S-SAVE"],
      { favorites: { workflows: [] } },
      FLOW,
      true,
      release,
    );
    expect(rows(out, "UH5-C-3")[0]?.reason).toContain(says);
  });

  it("C-3 (S-REMIND): no reminder in the user's file is a candidate failed save", () => {
    const none = run(["S-REMIND"], { reminders: [] });
    expect(cause(none, "UH5-C-3")?.kind).toBe("candidate");
    expect(
      rows(run(["S-REMIND"], { reminders: [reminder({})] }), "UH5-C-3")[0]
        ?.status,
    ).toBe("info");
  });

  it("C-20 (S-DAPTY): chats follow the user's ID, as info", () => {
    const out = run(["S-DAPTY"]);
    expect(out.rows.map((r) => [r.ruleId, r.status])).toEqual([
      ["UH5-C-20", "info"],
    ]);
  });
});
