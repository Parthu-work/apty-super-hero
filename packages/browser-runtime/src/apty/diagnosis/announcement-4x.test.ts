import { describe, expect, it } from "vitest";
import {
  type Announcement4xInput,
  announcement4x,
  runAnnouncement4x,
} from "./announcement-4x";
import type { GroupOutput } from "./check-group";
import { evidenceFrom } from "./diagnosis-test-utils";
import type { Rec } from "./pack-kit";

const NOW = Date.parse("2026-11-29T12:00:00Z");

const ann = (extra: Rec = {}): Rec => ({
  id: 7001,
  name: "Quarter close",
  priority: 2,
  formId: 11,
  isAlert: false,
  conditions: [],
  properties: { "1": { title: "Quarter close" } },
  ...extra,
});

interface Run {
  item?: Rec;
  others?: Rec[];
  files?: Record<string, unknown>;
  page?: Announcement4xInput["page"];
  symptoms?: Array<"S-ANNOUNCE" | "S-LINK">;
}

function run({
  item = ann(),
  others = [],
  files = {},
  page = {},
  symptoms = ["S-ANNOUNCE"],
}: Run = {}): GroupOutput {
  return runAnnouncement4x({
    evidence: evidenceFrom({
      "announcement.json": [item, ...others],
      "form.json": [{ id: 11, name: "Home" }],
      "segments.json": [],
      "rules.json": [],
      ...files,
    }),
    symptoms,
    query: "7001",
    page,
    now: NOW,
  });
}

const status = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId)?.status;
const cause = (out: GroupOutput, ruleId: string) =>
  out.causes.find((c) => c.ruleId === ruleId);

describe("4.x announcement rows (AN4)", () => {
  it("reads the announcement files for S-ANNOUNCE and S-LINK on 4.x only", () => {
    expect(announcement4x.files("4.x", "S-ANNOUNCE")).toEqual(
      expect.arrayContaining([
        "announcement.json",
        "segments.json",
        "form.json",
      ]),
    );
    expect(announcement4x.files("5.x", "S-ANNOUNCE")).toEqual([]);
    expect(run({ symptoms: [] as never })).toEqual({ rows: [], causes: [] });
  });

  it("A4-03 / A4-04: outside its schedule it does not show, and a failed check lasts until reload", () => {
    const out = run({
      item: ann({
        scheduleConfig: {
          type: "One Time",
          scheduleRange: { startDate: "2026-12-10", endDate: "2026-12-20" },
        },
      }),
    });
    expect(status(out, "AN4-A4-03")).toBe("fail");
    expect(status(out, "AN4-A4-04")).toBe("info");
    const old = run({
      item: ann({
        scheduleEnabled: true,
        fromDate: "2026-11-01",
        toDate: "2026-11-10",
      }),
    });
    expect(status(old, "AN4-A4-03")).toBe("fail");
    expect(status(run(), "AN4-A4-03")).toBe("pass");
    const edge = run({
      item: ann({
        scheduleConfig: {
          type: "One Time",
          scheduleRange: { startDate: "2026-11-29", endDate: "2026-12-20" },
        },
      }),
    });
    expect(cause(edge, "AN4-A4-03")?.kind).toBe("candidate");
  });

  it("A4-05 / A4-06: accepted it is not shown again, unless an alert was sent again", () => {
    const user = (completionTime: string) => ({
      "users/{userId}.json": {
        toolsCompletionProgress: {
          announcements: [{ id: 7001, completionTime }],
        },
      },
    });
    expect(
      status(run({ files: user("2026-11-20T00:00:00Z") }), "AN4-A4-05"),
    ).toBe("fail");
    const again = run({
      item: ann({ isAlert: true, lastPublishedDate: "2026-11-25T00:00:00Z" }),
      files: user("2026-11-20T00:00:00Z"),
    });
    expect(status(again, "AN4-A4-05")).toBe("pass");
    const buttons = run({
      item: ann({ CTA: [{ id: "b1" }] }),
      files: user("2026-11-20T00:00:00Z"),
    });
    expect(cause(buttons, "AN4-A4-05")?.kind).toBe("candidate");
    expect(status(run(), "AN4-A4-05")).toBe("unknown");
    expect(
      status(
        run({
          files: {
            "users/{userId}.json": {
              toolsCompletionProgress: { announcements: [] },
            },
          },
        }),
        "AN4-A4-05",
      ),
    ).toBe("pass");
  });

  it("A4-07: a goal alert targets users at risk, a candidate", () => {
    const goal = run({
      item: ann({
        isAlert: true,
        krDetails: {
          targetAudience: "AtRisk",
          correctness: 80,
          segmentIds: [],
        },
      }),
    });
    expect(cause(goal, "AN4-A4-07")?.kind).toBe("candidate");
    expect(status(run(), "AN4-A4-07")).toBeUndefined();
  });

  it("A4-08: dismissed in this browser session hides it", () => {
    expect(
      status(run({ page: { dismissedAnnouncements: ["7001"] } }), "AN4-A4-08"),
    ).toBe("fail");
    expect(
      status(run({ page: { dismissedAnnouncements: [] } }), "AN4-A4-08"),
    ).toBe("pass");
    expect(cause(run(), "AN4-A4-08")?.kind).toBe("candidate");
  });

  it("A4-10: it needs a page (frame) form.json holds", () => {
    expect(status(run({ item: ann({ formId: 99 }) }), "AN4-A4-10")).toBe(
      "fail",
    );
  });

  it("A4-11: segments, the alert's own segments and ignoreSegmentationCheck", () => {
    const segments = [
      { id: 1, name: "Sales", conditions: [], announcements: [] },
    ];
    const flags = { ignoreSegmentationCheck: { status: true } };
    expect(
      status(
        run({
          files: { "segments.json": segments, "feature-flag.json": flags },
        }),
        "AN4-A4-11",
      ),
    ).toBe("pass");
    const alert = run({
      item: ann({ isAlert: true, krDetails: { segmentIds: [] } }),
    });
    expect(alert.rows.find((r) => r.ruleId === "AN4-A4-11")?.label).toContain(
      "every segment",
    );
    expect(status(run(), "AN4-A4-11")).toBe("pass");
  });

  it("A4-12: conditions are candidates; none, no row", () => {
    const out = run({ item: ann({ conditions: [{ id: 1 }, { id: 2 }] }) });
    expect(cause(out, "AN4-A4-12")?.kind).toBe("candidate");
    expect(status(run(), "AN4-A4-12")).toBeUndefined();
  });

  it("A4-14: a template smart-canvas-templates.json lacks gives it no buttons", () => {
    const gone = run({
      item: ann({ templateId: 5 }),
      files: { "smart-canvas-templates.json": [{ id: 6 }] },
    });
    expect(status(gone, "AN4-A4-14")).toBe("fail");
    expect(
      status(
        run({
          item: ann({ templateId: 5 }),
          files: { "smart-canvas-templates.json": [{ id: 5 }] },
        }),
        "AN4-A4-14",
      ),
    ).toBe("pass");
  });

  it("A4-16: one ahead by priority then name is a candidate", () => {
    const out = run({
      others: [ann({ id: 7002, name: "Alpha", priority: 1 })],
    });
    expect(cause(out, "AN4-A4-16")?.summary).toContain("Alpha");
    expect(
      status(
        run({ others: [ann({ id: 7002, name: "Zed", priority: 2 })] }),
        "AN4-A4-16",
      ),
    ).toBe("pass");
  });

  it("A4-15: an announcement the player drops for missing text gets the schema row, not silence", () => {
    const item = ann({ properties: {} });
    const evidence = evidenceFrom({
      "announcement.json": [item],
      "form.json": [],
    });
    const file = evidence.files["announcement.json"];
    if (!file) throw new Error("no file");
    file.dropped = [
      {
        index: 0,
        field: "properties.1",
        reason:
          "missing, and so is locale 1, so the player throws when it shows the announcement",
      },
    ];
    const out = runAnnouncement4x({
      evidence,
      symptoms: ["S-ANNOUNCE"],
      query: "7001",
      page: {},
      now: NOW,
    });
    expect(out.rows.map((r) => [r.ruleId, r.status])).toEqual([
      ["AN4-A4-15", "fail"],
    ]);
    expect(cause(out, "AN4-A4-15")?.summary).toContain("properties.1");
  });

  it("A4-01: a link needs the announcement's external ID", () => {
    const link = (extra: Rec) =>
      status(run({ item: ann(extra), symptoms: ["S-LINK"] }), "AN4-A4-01");
    expect(link({ externalUniqueId: "q-close" })).toBe("pass");
    expect(link({})).toBe("fail");
    expect(run({ symptoms: ["S-LINK"] }).rows.map((r) => r.ruleId)).toEqual([
      "AN4-A4-01",
    ]);
  });
});
