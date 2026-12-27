import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { evidenceFrom } from "./diagnosis-test-utils";
import { type Kc4xInput, kc4x, runKc4x } from "./kc-4x";
import type { Rec } from "./pack-kit";

const NOW = Date.parse("2026-11-29T12:00:00Z");
/** A sales user, so a segment on role = sales is decided active. */
const SALES: Kc4xInput["page"] = {
  storedLocale: "",
  metadata: (key) =>
    key === "role"
      ? { known: true, value: "sales" }
      : { known: true, value: "none" },
};
const salesSegment = (extra: Rec) => ({
  id: 1,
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
const ON = { status: true };

const kc = (extra: Rec = {}): Rec => ({
  id: 9101,
  name: "Expense policy",
  type: 3,
  keywords: [],
  locales: { "1": { message: "Expense policy" } },
  ...extra,
});

interface Run {
  item?: Rec;
  files?: Record<string, unknown>;
  flags?: Rec;
  symptoms?: Array<"S-KC" | "S-LIST" | "S-LINK">;
  query?: string;
  page?: Kc4xInput["page"];
  reported?: Kc4xInput["reported"];
}

function run({
  item = kc(),
  files = {},
  flags = { publishingSystem: ON },
  symptoms = ["S-KC"],
  query = "9101",
  page = { storedLocale: "" },
  reported,
}: Run = {}): GroupOutput {
  return runKc4x({
    evidence: evidenceFrom({
      "knowledge-content.json": [item],
      "segments.json": [],
      "langs.json": [{ id: 1, code: "en" }],
      "app-data.json": { playerDefaultLocaleId: 1 },
      "feature-flag.json": flags,
      ...files,
    }),
    symptoms,
    query,
    page,
    reported,
    now: NOW,
  });
}

const status = (out: GroupOutput, ruleId: string, subject?: string) =>
  out.rows.find(
    (r) => r.ruleId === ruleId && (!subject || r.id.endsWith(`:${subject}`)),
  )?.status;

describe("4.x knowledge content rows (KC4)", () => {
  it("reads the knowledge content files for S-KC, S-LIST and S-LINK on 4.x only", () => {
    expect(kc4x.files("4.x", "S-KC")).toContain("knowledge-content.json");
    expect(kc4x.files("4.x", "S-LIST")).toContain("tags.json");
    expect(kc4x.files("5.x", "S-KC")).toEqual([]);
    expect(run({ symptoms: [] as never })).toEqual({ rows: [], causes: [] });
  });

  it("finds it by id, external ID or its text in any language", () => {
    expect(run({ query: "Expense policy" }).rows.length).toBeGreaterThan(0);
    expect(
      run({ item: kc({ externalUniqueId: "exp-1" }), query: "exp-1" }).rows
        .length,
    ).toBeGreaterThan(0);
    // Owner 3b-Q1: an unmatched name gives the not-published row, and only it.
    expect(
      run({ query: "nothing like it" }).rows.map((r) => [r.ruleId, r.status]),
    ).toEqual([["KC4-D-42", "fail"]]);
  });

  it("K4-03: with publishing it needs text for the locale, with no fallback", () => {
    expect(status(run(), "KC4-K4-03")).toBe("pass");
    expect(
      status(
        run({ item: kc({ locales: { "2": { message: "Politique" } } }) }),
        "KC4-K4-03",
      ),
    ).toBe("fail");
    expect(status(run({ flags: {} }), "KC4-K4-03")).toBe("info");
  });

  it("K4-03: one the mirror drops is named instead of read as not found", () => {
    const evidence = evidenceFrom({
      "knowledge-content.json": [kc({ locales: {} })],
    });
    const file = evidence.files["knowledge-content.json"];
    if (!file) throw new Error("no file");
    file.dropped = [
      {
        index: 0,
        field: "locales.1",
        reason:
          "missing, and knowledge content has no fallback, so it is not listed",
      },
    ];
    const out = runKc4x({
      evidence,
      symptoms: ["S-LIST"],
      query: "9101",
      page: {},
      now: NOW,
    });
    expect(out.rows.map((r) => [r.ruleId, r.status])).toEqual([
      ["KC4-K4-03", "fail"],
    ]);
  });

  it("K4-01: outside its schedule it is not listed", () => {
    const out = run({
      item: kc({
        scheduleEnabled: true,
        timeZone: "UTC",
        fromDate: "2026-12-10",
        toDate: "2026-12-20",
      }),
    });
    expect(status(out, "KC4-K4-01")).toBe("fail");
  });

  it("K4-02: an active segment that lists no knowledge content hides it", () => {
    const listing = (ids: number[]) =>
      status(
        run({
          files: {
            "segments.json": [salesSegment({ knowledgeContents: ids })],
          },
          page: SALES,
        }),
        "KC4-K4-02",
      );
    expect(listing([])).toBe("fail");
    expect(listing([9101])).toBe("pass");
    expect(status(run(), "KC4-K4-02")).toBe("pass");
  });

  it("K4-04 / D-29: hidden from the widget, or only under untranslated tags", () => {
    expect(status(run({ item: kc({ hideInWidget: true }) }), "KC4-K4-04")).toBe(
      "fail",
    );
    const tagged = (name: Rec, reported?: "not-opening") =>
      status(
        run({
          reported,
          flags: { publishingSystem: ON, clientGroupContent: ON },
          files: { "tags.json": [{ id: 3, name, knowledgeContents: [9101] }] },
        }),
        "KC4-D-29",
      );
    expect(tagged({ "1": "Finance" })).toBe("unknown");
    expect(tagged({ "1": "Finance" }, "not-opening")).toBe("info");
    expect(tagged({ "2": "Finances" })).toBe("fail");
    expect(status(run(), "KC4-D-29")).toBe("info");
  });

  it("D-30 / K4-08 / K4-06: most-used past five is noted; favourites come from the user's file", () => {
    const used = { workflows: [], knowledgeCenter: [1, 2, 3, 4, 5, 9101] };
    const out = run({
      flags: {
        publishingSystem: ON,
        clientMostUsedContent: ON,
        clientFavoriteContent: ON,
      },
      files: {
        "most-used-content.json": used,
        "users/{userId}.json": { favorites: { knowledgeCenter: [9101] } },
      },
    });
    expect(out.rows.find((r) => r.ruleId === "KC4-D-30")?.label).toContain(
      "number 6",
    );
    expect(status(out, "KC4-K4-08")).toBe("info");
    expect(out.rows.find((r) => r.ruleId === "KC4-K4-06")?.label).toContain(
      "is a favourite",
    );
    expect(
      status(
        run({ flags: { clientFavoriteContent: ON, selfHosted: ON } }),
        "KC4-K4-06",
        "favourites",
      ),
    ).toBe("unknown");
  });

  it("D-30: says the most-used rank is not known when the file was not read, and not in it only when it was", () => {
    const mostUsed = (files: Record<string, unknown>) =>
      run({
        flags: { publishingSystem: ON, clientMostUsedContent: ON },
        files,
      }).rows.find((r) => r.ruleId === "KC4-D-30");
    expect(mostUsed({})).toMatchObject({
      status: "unknown",
      label: expect.stringContaining("is not known"),
    });
    expect(
      mostUsed({ "most-used-content.json": { knowledgeCenter: [1] } }),
    ).toMatchObject({
      status: "info",
      label: expect.stringContaining("is not in it"),
    });
  });

  it("D-31: a keyword with no name in the language is a candidate", () => {
    const out = run({
      item: kc({ keywords: [41] }),
      files: { "keywords.json": [{ id: 41, names: { "2": "frais" } }] },
    });
    expect(status(out, "KC4-D-31", "keywords:9101")).toBe("unknown");
    expect(out.causes.find((c) => c.ruleId === "KC4-D-31")?.kind).toBe(
      "candidate",
    );
  });

  it("K4-05 / K4-07: a URL opens in a new tab; a link needs the external ID", () => {
    expect(
      status(
        run({ item: kc({ type: 0, url: "https://docs.example.test" }) }),
        "KC4-K4-05",
      ),
    ).toBe("info");
    expect(status(run(), "KC4-K4-05")).toBeUndefined();
    const link = (extra: Rec) =>
      status(run({ item: kc(extra), symptoms: ["S-LINK"] }), "KC4-K4-07");
    expect(link({ externalUniqueId: "exp-1" })).toBe("pass");
    expect(link({})).toBe("fail");
  });
});
