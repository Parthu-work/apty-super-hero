import { describe, expect, it } from "vitest";
import {
  type AnnouncementPage5x,
  announcement5x,
  runAnnouncement5x,
  scheduledToday,
} from "./announcement-5x";
import type { GroupOutput } from "./check-group";
import { evidenceFrom } from "./diagnosis-test-utils";
import type { Rec } from "./pack-kit";

const ANN = "0f000000-0000-7000-8000-000000000011";
const OTHER = "0f000000-0000-7000-8000-000000000012";
const POPUP = "0f000000-0000-7000-8000-000000000013";
const DONE = "a0000000-0000-7000-8000-000000000001";
const DISMISS = "a0000000-0000-7000-8000-000000000002";
const LATER = "a0000000-0000-7000-8000-000000000003";
/** Wednesday 2 December 2026, local noon. */
const NOW = new Date(2026, 11, 2, 12).getTime();

const body = {
  rows: [
    {
      columns: [
        {
          ctas: {
            actions: [
              { id: DONE, actionType: "DONE", label: "Got it" },
              { id: LATER, actionType: "LATER", label: "Later" },
            ],
          },
        },
      ],
    },
  ],
};

const announcement = (extra: Rec = {}): Rec => ({
  id: "09000000-0000-7000-8000-000000000011",
  sourceId: ANN,
  name: "Release notes",
  order: 2,
  locales: [{ locale: "en", contentJSON: body }],
  recurrenceConfig: { type: "NONE", summary: "Once" },
  ...extra,
});

interface Run {
  release?: string;
  ann?: Rec;
  others?: Rec[];
  user?: Rec;
  popups?: Rec[];
  page?: AnnouncementPage5x;
  symptoms?: Array<"S-ANNOUNCE" | "S-LINK">;
  query?: string;
}

function run({
  ann = announcement(),
  others = [],
  user,
  popups,
  page = {},
  symptoms = ["S-ANNOUNCE"],
  query = ANN,
  release,
}: Run = {}): GroupOutput {
  const files: Record<string, unknown> = {
    "announcement.json": [ann, ...others],
    ...(popups ? { "popup.json": popups } : {}),
    ...(user ? { "users/{userId}.json": user } : {}),
  };
  return runAnnouncement5x({
    evidence: { ...evidenceFrom(files), playerRelease: release },
    symptoms,
    query,
    page,
    now: NOW,
  });
}

const status = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId)?.status;
const cause = (out: GroupOutput, ruleId: string) =>
  out.causes.find((c) => c.ruleId === ruleId);
const ended = (actionID: string, completionTime = "2026-11-20T10:00:00Z") => ({
  toolsCompletionProgress: {
    announcements: [{ id: ANN, actionID, completionTime }],
  },
});

describe("5.x announcement rows (AN5)", () => {
  it("reads the announcement files for S-ANNOUNCE and S-LINK on 5.x only", () => {
    expect(announcement5x.files("5.x", "S-ANNOUNCE")).toContain(
      "announcement.json",
    );
    expect(announcement5x.files("5.x", "S-LINK")).toContain("popup.json");
    expect(announcement5x.files("4.x", "S-ANNOUNCE")).toEqual([]);
    expect(announcement5x.files("5.x", "S-LIST")).toEqual([]);
  });

  it("A5-05: with no Done or Dismiss button nothing ends a one-time announcement (announcement.mapper.ts:80-91)", () => {
    const endless = {
      rows: [
        {
          columns: [
            { ctas: { actions: [{ id: LATER, actionType: "LATER" }] } },
          ],
        },
      ],
    };
    const row = run({
      ann: announcement({ locales: [{ locale: "en", contentJSON: endless }] }),
      user: ended(LATER),
    }).rows.find((r) => r.ruleId === "AN5-A5-05");
    expect(row?.status).toBe("info");
    expect(row?.label).toContain("shows again on every load");
    expect(status(run({ user: ended(LATER) }), "AN5-A5-05")).toBe("pass");
  });

  it("C-2: says when the page does not hold the user's ID the settings name", () => {
    const named = (pageUser: "found" | "absent") =>
      runAnnouncement5x({
        evidence: evidenceFrom({
          "announcement.json": [announcement()],
          "app-data.json": {
            config: {
              userIdentificationConfig: { type: "WINDOW", value: "app.user" },
            },
          },
        }),
        symptoms: ["S-ANNOUNCE"],
        query: ANN,
        page: { pageUser },
        now: NOW,
      });
    expect(status(named("absent"), "UH5-C-2")).toBe("fail");
    expect(status(named("found"), "UH5-C-2")).toBeUndefined();
  });

  it("adds nothing for another symptom or without one named announcement", () => {
    expect(run({ symptoms: [] as never })).toEqual({ rows: [], causes: [] });
    expect(run({ query: "nothing like it" })).toEqual({
      rows: [],
      causes: [],
    });
  });

  it("A5-02: no text in the reader's language or English and no layout drops it", () => {
    const french = announcement({
      locales: [{ locale: "fr", contentJSON: body }],
    });
    const de = run({ ann: french, page: { language: "de" } });
    expect(status(de, "AN5-A5-02")).toBe("fail");
    expect(cause(de, "AN5-A5-02")?.kind).toBe("issue");
    expect(
      status(run({ ann: french, page: { language: "fr" } }), "AN5-A5-02"),
    ).toBe("pass");
    const unnamed = run({ ann: french });
    expect(status(unnamed, "AN5-A5-02")).toBe("unknown");
    expect(cause(unnamed, "AN5-A5-02")?.kind).toBe("candidate");
    expect(status(run({ page: { language: "de" } }), "AN5-A5-02")).toBe("pass");
  });

  it("A5-02: a published layout stands in for the text; an unpublished one does not", () => {
    const linked = announcement({ locales: [], popupSourceId: POPUP });
    const popup = {
      sourceId: POPUP,
      definition: {
        footer: {
          dismiss: { id: DISMISS },
          doneActionId: DONE,
          customActions: [],
        },
      },
      locales: [],
    };
    expect(status(run({ ann: linked, popups: [popup] }), "AN5-A5-02")).toBe(
      "pass",
    );
    const gone = run({ ann: linked, popups: [] });
    expect(status(gone, "AN5-A5-02")).toBe("fail");
    expect(cause(gone, "AN5-A5-02")?.fix).toContain("layout");
  });

  it("P5-01: a layout's text in the reader's language, else English, else none", () => {
    const linked = announcement({ popupSourceId: POPUP });
    const layout = (codes: string[]) => [
      {
        sourceId: POPUP,
        definition: {
          footer: {
            dismiss: { id: DISMISS },
            doneActionId: DONE,
            customActions: [],
          },
        },
        locales: codes.map((locale) => ({ locale, translations: {} })),
      },
    ];
    const de = { language: "de" };
    expect(
      status(
        run({ ann: linked, popups: layout(["de"]), page: de }),
        "AN5-P5-01",
      ),
    ).toBe("pass");
    expect(
      status(
        run({ ann: linked, popups: layout(["en"]), page: de }),
        "AN5-P5-01",
      ),
    ).toBe("info");
    const none = run({ ann: linked, popups: layout(["fr"]), page: de });
    expect(status(none, "AN5-P5-01")).toBe("fail");
    expect(cause(none, "AN5-P5-01")?.summary).toContain("default names");
    expect(status(run(), "AN5-P5-01")).toBeUndefined();
  });

  it("A5-04: Later in this tab's session hides it", () => {
    const hidden = run({ page: { later: [ANN] } });
    expect(status(hidden, "AN5-A5-04")).toBe("fail");
    expect(status(run({ page: { later: [OTHER] } }), "AN5-A5-04")).toBe("pass");
    const unread = run();
    expect(status(unread, "AN5-A5-04")).toBe("unknown");
    expect(cause(unread, "AN5-A5-04")?.kind).toBe("candidate");
  });

  it("A5-05: once ended by Done or Dismiss it never shows again; Later does not end it", () => {
    const done = run({ user: ended(DONE) });
    expect(status(done, "AN5-A5-05")).toBe("fail");
    expect(cause(done, "AN5-A5-05")?.summary).toContain("2026-11-20");
    expect(status(run({ user: ended(LATER) }), "AN5-A5-05")).toBe("pass");
    expect(status(run({ user: {} }), "AN5-A5-05")).toBe("pass");
    expect(status(run(), "AN5-A5-05")).toBe("unknown");
  });

  it("A5-05: with a layout, its dismiss and done end it; custom actions end it only once all are played", () => {
    const linked = announcement({ popupSourceId: POPUP });
    const footer = (customActions: Rec[]) => [
      {
        sourceId: POPUP,
        definition: {
          footer: {
            dismiss: { id: DISMISS },
            doneActionId: DONE,
            customActions,
          },
        },
        locales: [],
      },
    ];
    expect(
      status(
        run({ ann: linked, popups: footer([]), user: ended(DISMISS) }),
        "AN5-A5-05",
      ),
    ).toBe("fail");
    const custom = footer([{ id: "c1" }, { id: "c2" }]);
    expect(
      status(
        run({ ann: linked, popups: custom, user: ended(DONE) }),
        "AN5-A5-05",
      ),
    ).toBe("pass");
    const both = {
      toolsCompletionProgress: {
        announcements: [
          { id: ANN, actionID: "c1", completionTime: "2026-11-20T10:00:00Z" },
          { id: ANN, actionID: "c2", completionTime: "2026-11-21T10:00:00Z" },
        ],
      },
    };
    expect(
      status(run({ ann: linked, popups: custom, user: both }), "AN5-A5-05"),
    ).toBe("fail");
  });

  it("A5-05: a schedule on a one-time announcement is reported as not enforced", () => {
    const once = announcement({
      recurrenceConfig: {
        type: "ONCE",
        summary: "Once",
        scheduleRange: { startDate: "2030-01-01", endDate: "2030-01-02" },
      },
    });
    const out = run({ ann: once, user: {} });
    expect(
      out.rows.filter((r) => r.ruleId === "AN5-A5-05").map((r) => r.status),
    ).toEqual(["pass", "info"]);
  });

  it("A5-06: a repeat ended today waits for its next day; a day off the schedule is a candidate", () => {
    const daily = (startDate: string, extra: Rec = {}) =>
      announcement({
        recurrenceConfig: {
          type: "REPEAT",
          summary: "Daily",
          scheduleRange: { startDate },
          repeatProperties: {
            repeatType: "DAILY",
            repeatFrequency: 1,
            endType: "NEVER",
            ...extra,
          },
        },
      });
    const repeatEnded = (when: string) => ({
      toolsCompletionProgress: {
        announcements: [
          {
            id: ANN,
            scheduleRange: {
              r1: { actions: { [DONE]: { completionTime: when } } },
            },
          },
        ],
      },
    });
    const today = new Date(2026, 11, 2, 9).toISOString();
    const yesterday = new Date(2026, 11, 1, 9).toISOString();
    expect(
      status(
        run({ ann: daily("2026-11-01"), user: repeatEnded(today) }),
        "AN5-A5-06",
      ),
    ).toBe("fail");
    expect(
      status(
        run({ ann: daily("2026-11-01"), user: repeatEnded(yesterday) }),
        "AN5-A5-06",
      ),
    ).toBe("pass");
    const over = run({
      ann: daily("2026-11-01", { endType: "OCCURRENCES", occurrences: 3 }),
      user: {},
    });
    expect(status(over, "AN5-A5-06")).toBe("unknown");
    expect(cause(over, "AN5-A5-06")?.kind).toBe("candidate");
  });

  it("A5-06: before 5.2.5 a weekly announcement shows a day late", () => {
    const weekly = (weekday: number) =>
      announcement({
        recurrenceConfig: {
          type: "REPEAT",
          scheduleRange: {
            startDate: new Date(2026, 10, 1, 9).toISOString(),
            timeZoneId: "UTC",
          },
          repeatProperties: {
            repeatType: "WEEKLY",
            repeatFrequency: 1,
            endType: "DATE",
            selectedWeekDays: [weekday],
          },
        },
      });
    const today = new Date(NOW).getDay();
    const rowOf = (weekday: number, release?: string) =>
      run({ ann: weekly(weekday), user: {}, release }).rows.find(
        (r) => r.ruleId === "AN5-A5-06",
      );

    expect(rowOf(today + 1, "5.2.5")?.status).toBe("pass");
    expect(rowOf(today, "5.2.5")?.status).toBe("unknown");
    for (const release of ["5.2.1", "5.2.4"]) {
      expect(rowOf(today, release)?.status).toBe("pass");
      expect(rowOf(today + 1, release)).toMatchObject({
        status: "unknown",
        reason: expect.stringContaining("one day after each day chosen"),
      });
    }
    expect(rowOf(today + 1)?.reason).toContain("depends on the Client version");
  });

  it("A5-06: the schedule arithmetic follows the player's", () => {
    const wed = new Date(2026, 11, 2, 12);
    const at = (start: Date) => start.toISOString();
    expect(
      scheduledToday(
        { repeatType: "DAILY", repeatFrequency: 3 },
        at(new Date(2026, 10, 29, 12)),
        wed,
      ),
    ).toBe(true);
    expect(
      scheduledToday(
        { repeatType: "DAILY", repeatFrequency: 3 },
        at(new Date(2026, 10, 30, 12)),
        wed,
      ),
    ).toBe(false);
    expect(
      scheduledToday(
        { repeatType: "WEEKLY", repeatFrequency: 1, selectedWeekDays: [4] },
        at(new Date(2026, 10, 2, 12)),
        wed,
      ),
    ).toBe(true);
    expect(
      scheduledToday(
        { repeatType: "WEEKLY", repeatFrequency: 1, selectedWeekDays: [3] },
        at(new Date(2026, 10, 2, 12)),
        wed,
      ),
    ).toBe(false);
    expect(
      scheduledToday(
        {
          repeatType: "MONTHLY",
          repeatFrequency: 1,
          selectedRepeatOption: { type: "DATE", date: 2 },
        },
        at(new Date(2026, 0, 2, 12)),
        wed,
      ),
    ).toBe(true);
    // The first Wednesday of December 2026 is the 2nd.
    expect(
      scheduledToday(
        {
          repeatType: "MONTHLY",
          repeatFrequency: 1,
          selectedRepeatOption: { type: "WEEK", day: 3, week: 1 },
        },
        at(new Date(2026, 0, 2, 12)),
        wed,
      ),
    ).toBe(true);
    expect(
      scheduledToday(
        {
          repeatType: "YEARLY",
          repeatFrequency: 1,
          selectedRepeatOption: { type: "DATE", date: 2, month: 10 },
        },
        at(new Date(2025, 0, 1, 12)),
        wed,
      ),
    ).toBe(false);
    expect(
      scheduledToday(
        {
          repeatType: "MONTHLY",
          repeatFrequency: 1,
          endType: "OCCURRENCES",
          occurrences: 2,
          selectedRepeatOption: { type: "FIRST_VISIT" },
        },
        at(new Date(2026, 9, 2, 12)),
        wed,
      ),
    ).toBe(false);
  });

  it("A5-07: an announcement ahead by order and name is a candidate; an open dialog blocks it", () => {
    const first = announcement({ sourceId: OTHER, name: "Alpha", order: 1 });
    const behind = run({ others: [first] });
    expect(status(behind, "AN5-A5-07")).toBe("unknown");
    expect(cause(behind, "AN5-A5-07")?.summary).toContain("Alpha");
    const unordered = announcement({
      sourceId: OTHER,
      name: "Alpha",
      order: null,
    });
    expect(status(run({ others: [unordered] }), "AN5-A5-07")).toBe("pass");
  });

  it("A5-07: another Apty dialog on the page is a candidate, never a definite cause; its own marker does not count", () => {
    const dialogRows = (out: ReturnType<typeof run>) =>
      out.rows.filter((r) => r.id.endsWith(":dialog"));
    const open = run({
      page: { openDialogs: [{ kind: "knowledgeContent" }] },
    });
    expect(dialogRows(open).map((r) => r.status)).toEqual(["unknown"]);
    expect(open.causes.find((c) => c.subject.endsWith(":dialog"))?.kind).toBe(
      "candidate",
    );
    expect(open.rows.some((r) => r.status === "fail")).toBe(false);
    const own = run({
      page: { openDialogs: [{ kind: "announcement", key: "release-notes" }] },
    });
    expect(dialogRows(own)).toEqual([]);
    expect(dialogRows(run({ page: { openDialogs: [] } }))).toEqual([]);
  });

  it("A5-08: a link skips the audience and rules but not the missing text", () => {
    const link = run({ symptoms: ["S-LINK"], page: { later: [ANN] } });
    expect(link.rows.map((r) => r.ruleId)).toEqual(["AN5-A5-02", "AN5-A5-08"]);
    expect(status(link, "AN5-A5-08")).toBe("pass");
    const dropped = run({
      symptoms: ["S-LINK"],
      ann: announcement({ locales: [{ locale: "fr", contentJSON: body }] }),
      page: { language: "de" },
    });
    expect(status(dropped, "AN5-A5-08")).toBe("fail");
  });
});
