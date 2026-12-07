import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { evidenceFrom } from "./diagnosis-test-utils";
import {
  type Onboarding4xInput,
  onboarding4x,
  runOnboarding4x,
} from "./onboarding-4x";
import type { Rec } from "./pack-kit";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const ON = { status: true };
/** A sales user, so a segment on role = sales is decided active. */
const SALES: Onboarding4xInput["page"] = {
  storedLocale: "",
  metadata: (key) =>
    key === "role"
      ? { known: true, value: "sales" }
      : { known: true, value: "none" },
};
const salesSegment = (extra: Rec) => ({
  id: 9,
  name: "Sales",
  conditions: [
    [
      {
        type: "FIXTURE",
        key: "role",
        value: ["sales"],
        relation: "equals",
        category: "user",
      },
    ],
  ],
  ...extra,
});

const flowItem = (extra: Rec = {}): Rec => ({
  id: 501,
  type: 4,
  itemDeployment: 2,
  ...extra,
});
const kcItem = (extra: Rec = {}): Rec => ({
  id: 601,
  type: 5,
  itemDeployment: 2,
  ...extra,
});
const task = (extra: Rec = {}): Rec => ({
  id: 77,
  name: { "1": "New starter" },
  deployment: 2,
  segments: [],
  items: [flowItem(), kcItem()],
  ...extra,
});

interface Run {
  item?: Rec;
  files?: Record<string, unknown>;
  flags?: Rec;
  query?: string;
  page?: Onboarding4xInput["page"];
}

function run({
  item = task(),
  files = {},
  flags = { publishingSystem: ON },
  query = "77",
  page = { storedLocale: "" },
}: Run = {}): GroupOutput {
  return runOnboarding4x({
    evidence: evidenceFrom({
      "onboarding.json": [item],
      "flow.json": [{ id: 501, name: { "1": "Submit a timesheet" } }],
      "knowledge-content.json": [
        { id: 601, locales: { "1": { message: "Leave policy" } } },
      ],
      "segments.json": [],
      "langs.json": [{ id: 1, code: "en" }],
      "app-data.json": { playerDefaultLocaleId: 1 },
      "feature-flag.json": flags,
      ...files,
    }),
    symptoms: ["S-ONBOARD"],
    query,
    page,
    now: NOW,
  });
}

const status = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId)?.status;

describe("4.x onboarding rows (ON4)", () => {
  it("reads the onboarding files for S-ONBOARD on 4.x only", () => {
    expect(onboarding4x.files("4.x", "S-ONBOARD")).toEqual(
      expect.arrayContaining([
        "onboarding.json",
        "flow.json",
        "knowledge-content.json",
      ]),
    );
    expect(onboarding4x.files("5.x", "S-ONBOARD")).toEqual([]);
    expect(onboarding4x.files("4.x", "S-KC")).toEqual([]);
  });

  it("finds a task by id or its name in any language", () => {
    expect(run({ query: "new starter" }).rows.length).toBeGreaterThan(0);
    // Owner 3b-Q1: an unmatched name gives the not-published row, and only it.
    expect(
      run({ query: "unknown task" }).rows.map((r) => [r.ruleId, r.status]),
    ).toEqual([["ON4-D-42", "fail"]]);
  });

  it("a deployed, named task whose items all pass shows", () => {
    const out = run();
    expect(status(out, "ON4-O4-02")).toBe("pass");
    expect(status(out, "ON4-O4-05")).toBe("pass");
    expect(status(out, "ON4-O4-03")).toBe("pass");
    expect(status(out, "ON4-O4-01")).toBe("pass");
    expect(status(out, "ON4-O4-04")).toBe("pass");
  });

  it("O4-02: with publishing the task needs a name for the locale", () => {
    expect(
      status(
        run({ item: task({ name: { "2": "Nouvel arrivant" } }), query: "77" }),
        "ON4-O4-02",
      ),
    ).toBe("fail");
    expect(status(run({ flags: {} }), "ON4-O4-02")).toBe("info");
  });

  it("O4-05: an undeployed task is dropped; a Ready one is a candidate; a Ready knowledge content is dropped", () => {
    expect(status(run({ item: task({ deployment: 0 }) }), "ON4-O4-05")).toBe(
      "fail",
    );
    expect(
      run({ item: task({ deployment: 1 }) }).causes.find(
        (c) => c.ruleId === "ON4-O4-05",
      )?.kind,
    ).toBe("candidate");
    const ready = run({
      item: task({ items: [kcItem({ itemDeployment: 1 })] }),
    });
    expect(ready.rows.find((r) => r.ruleId === "ON4-O4-05")?.label).toContain(
      "dropped as not deployed",
    );
    expect(status(ready, "ON4-O4-01")).toBe("fail");
  });

  it("O4-03 / O4-01: an item with no name for the locale is left out; with none left the task never shows", () => {
    const out = run({
      item: task({ items: [flowItem()] }),
      files: { "flow.json": [{ id: 501, name: { "2": "Feuille de temps" } }] },
    });
    expect(status(out, "ON4-O4-03")).toBe("fail");
    expect(status(out, "ON4-O4-01")).toBe("fail");
  });

  it("O4-03: an item no active segment lists is left out", () => {
    const segments = [salesSegment({ flows: [], knowledgeContents: [601] })];
    const out = run({ files: { "segments.json": segments }, page: SALES });
    expect(out.rows.find((r) => r.ruleId === "ON4-O4-03")?.label).toContain(
      "1 of",
    );
    expect(status(out, "ON4-O4-01")).toBe("pass");
  });

  it("O4-01 / O4-02: a task the mirror drops is named, not read as not found", () => {
    const evidence = evidenceFrom({ "onboarding.json": [task({ items: [] })] });
    const file = evidence.files["onboarding.json"];
    if (!file) throw new Error("no file");
    file.dropped = [
      { index: 0, field: "items", reason: "none, so the task never shows" },
    ];
    const out = runOnboarding4x({
      evidence,
      symptoms: ["S-ONBOARD"],
      query: "77",
      page: {},
      now: NOW,
    });
    expect(out.rows.map((r) => [r.ruleId, r.status])).toEqual([
      ["ON4-O4-01", "fail"],
    ]);
  });

  it("O4-04: the task's own segments decide its audience", () => {
    const segments = [salesSegment({ flows: [501], knowledgeContents: [601] })];
    expect(
      status(
        run({ files: { "segments.json": segments }, page: SALES }),
        "ON4-O4-04",
      ),
    ).toBe("fail");
    expect(
      status(
        run({
          item: task({ segments: [9] }),
          files: { "segments.json": segments },
          page: SALES,
        }),
        "ON4-O4-04",
      ),
    ).toBe("pass");
  });

  it("O4-06: ticks come from the user's completed workflows and knowledge contents", () => {
    const out = run({
      files: {
        "users/{userId}.json": {
          toolsCompletionProgress: { flows: [{ id: 501 }], customContents: [] },
        },
      },
    });
    expect(out.rows.find((r) => r.ruleId === "ON4-O4-06")?.label).toContain(
      "1 of",
    );
    expect(status(run(), "ON4-O4-06")).toBe("unknown");
  });
});
