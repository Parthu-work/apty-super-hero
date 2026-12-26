import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import {
  type ChecklistPage5x,
  checklist5x,
  runChecklist5x,
} from "./checklist-5x";
import { evidenceFrom } from "./diagnosis-test-utils";
import type { Rec } from "./pack-kit";

const LIST = "0f000000-0000-7000-8000-000000000021";
const FLOW = "0c000000-0000-7000-8000-000000000021";
const KC = "0d000000-0000-7000-8000-000000000021";
const GONE = "0c000000-0000-7000-8000-000000000099";

const checklist = (extra: Rec = {}): Rec => ({
  id: "09000000-0000-7000-8000-000000000021",
  sourceId: LIST,
  locales: [{ locale: "en", name: "Getting started", successMessage: "" }],
  items: [
    { targetId: FLOW, type: "WORKFLOW", order: 1 },
    { targetId: KC, type: "KNOWLEDGE_CONTENT", order: 2 },
  ],
  ...extra,
});

interface Run {
  list?: Rec;
  user?: Rec;
  page?: ChecklistPage5x;
  workflows?: Rec[];
  release?: string;
}

function run({
  list = checklist(),
  user,
  page = {},
  workflows = [{ sourceId: FLOW, name: "Create an order" }],
  release,
}: Run = {}): GroupOutput {
  return runChecklist5x({
    evidence: {
      ...evidenceFrom({
        "checklist.json": [list],
        "workflow.json": workflows,
        "knowledge-content.json": [
          { sourceId: KC, locales: [{ locale: "en", name: "Pricing guide" }] },
        ],
        ...(user ? { "users/{userId}.json": user } : {}),
      }),
      ...(release ? { playerRelease: release } : {}),
    },
    symptoms: ["S-CHECKLIST"],
    query: LIST,
    page,
    now: 0,
  });
}

const rows = (out: GroupOutput, ruleId: string) =>
  out.rows.filter((r) => r.ruleId === ruleId);
const status = (out: GroupOutput, ruleId: string) =>
  rows(out, ruleId)[0]?.status;
const cause = (out: GroupOutput, ruleId: string) =>
  out.causes.find((c) => c.ruleId === ruleId);

describe("5.x checklist rows (CL5)", () => {
  it("reads the checklist and its targets' files for S-CHECKLIST on 5.x only", () => {
    expect(checklist5x.files("5.x", "S-CHECKLIST")).toEqual(
      expect.arrayContaining([
        "checklist.json",
        "workflow.json",
        "knowledge-content.json",
      ]),
    );
    expect(checklist5x.files("4.x", "S-CHECKLIST")).toEqual([]);
    expect(checklist5x.files("5.x", "S-ANNOUNCE")).toEqual([]);
  });

  it("adds nothing to a case about another symptom", () => {
    expect(
      runChecklist5x({
        evidence: evidenceFrom({ "checklist.json": [checklist()] }),
        symptoms: ["S-LIST"],
        query: LIST,
        page: {},
        now: 0,
      }),
    ).toEqual({ rows: [], causes: [] });
  });

  it("C5-04: no name in the reader's language or English drops the checklist", () => {
    const french = checklist({
      locales: [{ locale: "fr", name: "Premiers pas", successMessage: "" }],
    });
    const de = run({ list: french, page: { language: "de" } });
    expect(status(de, "CL5-C5-04")).toBe("fail");
    expect(cause(de, "CL5-C5-04")?.kind).toBe("issue");
    expect(
      status(run({ list: french, page: { language: "fr" } }), "CL5-C5-04"),
    ).toBe("pass");
    expect(cause(run({ list: french }), "CL5-C5-04")?.kind).toBe("candidate");
    const blankFr = checklist({
      locales: [
        { locale: "fr", name: "  ", successMessage: "" },
        { locale: "en", name: "Getting started", successMessage: "" },
      ],
    });
    expect(
      status(run({ list: blankFr, page: { language: "fr" } }), "CL5-C5-04"),
    ).toBe("pass");
  });

  it("W5-72: an item whose target is not published is left out; with none left the checklist is dropped", () => {
    expect(rows(run(), "CL5-W5-72").map((r) => r.status)).toEqual([
      "pass",
      "info",
    ]);
    const some = run({
      list: checklist({
        items: [
          { targetId: FLOW, type: "WORKFLOW", order: 1 },
          { targetId: GONE, type: "WORKFLOW", order: 2 },
        ],
      }),
    });
    expect(status(some, "CL5-W5-72")).toBe("fail");
    expect(cause(some, "CL5-W5-72")?.summary).toContain("1 of 2");
    const none = run({
      workflows: [],
      list: checklist({ items: [{ targetId: GONE, order: 1 }] }),
    });
    expect(cause(none, "CL5-W5-72")?.summary).toContain(
      "drops the whole checklist",
    );
    expect(status(none, "CL5-C-13")).toBe("fail");
  });

  it("C5-05: items are ticked from the user's flows and custom contents only", () => {
    const user = {
      toolsCompletionProgress: {
        flows: [{ id: FLOW }],
        customContents: [],
        announcements: [{ id: KC }],
      },
    };
    const out = run({ user });
    expect(rows(out, "CL5-C5-05")[0]).toMatchObject({
      status: "info",
      label: "1 of 2 items are ticked from the user's record",
    });
    expect(rows(out, "CL5-C5-05")[0]?.evidence?.[0]).toContain("Pricing guide");
    expect(status(run(), "CL5-C5-05")).toBe("unknown");
  });

  it("C-13: the checklist tab shows when a published checklist has a name and an item", () => {
    expect(status(run(), "CL5-C-13")).toBe("pass");
    const nameless = checklist({
      locales: [{ locale: "en", name: "", successMessage: "" }],
    });
    expect(status(run({ list: nameless }), "CL5-C-13")).toBe("fail");
  });

  it.each([
    ["5.2.4", /shows no checklist tab$/],
    ["5.2.5", /Checklists page is there but says there is nothing to complete/],
    [undefined, /no checklist tab, or from player 5\.2\.5 an empty/],
  ])("C-13: on %s with nothing to list the widget says so its own way", (release, reason) => {
    const nameless = checklist({
      locales: [{ locale: "en", name: "", successMessage: "" }],
    });
    const row = rows(run({ list: nameless, release }), "CL5-C-13")[0];
    expect(row?.status).toBe("fail");
    expect(row?.reason?.replace(/\.$/, "")).toMatch(reason);
  });
});
