import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { evidenceFrom } from "./diagnosis-test-utils";
import { type KcPage5x, kc5x, runKc5x } from "./kc-5x";
import type { Rec } from "./pack-kit";
import { runWidgetList5x, widgetList5x } from "./widget-list-5x";

const KC = "0d000000-0000-7000-8000-000000000031";
const FLOW = "0c000000-0000-7000-8000-000000000031";

const content = (extra: Rec = {}): Rec => ({
  id: "09000000-0000-7000-8000-000000000031",
  sourceId: KC,
  type: "DOCUMENT",
  locales: [{ locale: "en", name: "Pricing guide" }],
  hideFromWidget: false,
  ...extra,
});

function run(
  item: Rec = content(),
  page: KcPage5x = {},
  symptoms: Array<"S-KC" | "S-LINK"> = ["S-KC"],
): GroupOutput {
  return runKc5x({
    evidence: evidenceFrom({ "knowledge-content.json": [item] }),
    symptoms,
    query: KC,
    page,
    now: 0,
  });
}

const status = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId)?.status;
const cause = (out: GroupOutput, ruleId: string) =>
  out.causes.find((c) => c.ruleId === ruleId);

describe("5.x knowledge content rows (KC5)", () => {
  it("reads the knowledge content file for S-KC and S-LINK on 5.x only", () => {
    expect(kc5x.files("5.x", "S-KC")).toContain("knowledge-content.json");
    expect(kc5x.files("5.x", "S-LINK")).toContain("knowledge-content.json");
    expect(kc5x.files("4.x", "S-KC")).toEqual([]);
    expect(kc5x.files("5.x", "S-LIST")).toEqual([]);
  });

  it("K5-02: no name in the reader's language or English drops it", () => {
    const french = content({ locales: [{ locale: "fr", name: "Tarifs" }] });
    expect(status(run(french, { language: "de" }), "KC5-K5-02")).toBe("fail");
    expect(status(run(french, { language: "fr" }), "KC5-K5-02")).toBe("pass");
    expect(cause(run(french), "KC5-K5-02")?.kind).toBe("candidate");
  });

  it("K5-01 and K5-04: absent hideFromWidget hides it as true does; false shows it", () => {
    const absent = content();
    delete absent.hideFromWidget;
    expect(status(run(absent), "KC5-K5-01")).toBe("fail");
    expect(status(run(absent), "KC5-K5-04")).toBeUndefined();
    const hidden = run(content({ hideFromWidget: true }));
    expect(status(hidden, "KC5-K5-04")).toBe("fail");
    expect(cause(hidden, "KC5-K5-04")?.summary).toContain("launcher");
    expect(status(run(), "KC5-K5-04")).toBe("pass");
  });

  it("K5-06: opened by id it still needs its audience", () => {
    expect(status(run(), "KC5-K5-06")).toBe("info");
  });

  it("K5-05: a KC: link is a candidate Apty defect, for S-LINK only", () => {
    const link = run(content(), {}, ["S-LINK"]);
    expect(cause(link, "KC5-K5-05")).toMatchObject({ kind: "candidate" });
    expect(cause(link, "KC5-K5-05")?.summary).toContain("Apty defect");
    expect(status(run(), "KC5-K5-05")).toBeUndefined();
    expect(link.rows.map((r) => r.ruleId)).not.toContain("KC5-K5-04");
  });

  it("C-19: a URL item opened without a click may be popup-blocked (inferred, a candidate)", () => {
    const url = run(content({ type: "URL" }));
    expect(cause(url, "KC5-C-19")?.kind).toBe("candidate");
    expect(status(run(), "KC5-C-19")).toBeUndefined();
  });
});

describe("5.x widget list rows (WL5)", () => {
  const list = (
    symptoms: Array<"S-KC" | "S-LIST">,
    user?: Rec,
    query = KC,
  ): GroupOutput =>
    runWidgetList5x({
      evidence: evidenceFrom({
        "knowledge-content.json": [content()],
        "workflow.json": [{ sourceId: FLOW, name: "Create an order" }],
        ...(user ? { "users/{userId}.json": user } : {}),
      }),
      symptoms,
      query,
      now: 0,
    });

  it("reads most-used content for S-KC and S-LIST on 5.x only", () => {
    expect(widgetList5x.files("5.x", "S-LIST")).toEqual([
      "most-used-content.json",
    ]);
    expect(widgetList5x.files("4.x", "S-KC")).toEqual([]);
    expect(list(["S-KC"]).rows.length).toBeGreaterThan(0);
    expect(
      runWidgetList5x({
        evidence: evidenceFrom({}),
        symptoms: ["S-ANNOUNCE"],
        now: 0,
      }),
    ).toEqual({ rows: [], causes: [] });
  });

  it("K5-08, K5-10, K5-11, C-22 and K5-07 are info rows; most-used and labels leave knowledge content out", () => {
    const out = list(["S-KC"]);
    expect(out.rows.map((r) => [r.ruleId, r.status])).toEqual([
      ["WL5-K5-08", "info"],
      ["WL5-K5-10", "info"],
      ["WL5-K5-11", "info"],
      ["WL5-C-22", "info"],
      ["WL5-K5-07", "info"],
    ]);
    expect(out.rows[0]?.label).toContain("never knowledge content");
    expect(out.rows[4]?.label).toContain("Labels group workflows only");
    expect(
      list(["S-LIST"]).rows.find((r) => r.ruleId === "WL5-K5-07"),
    ).toBeUndefined();
    expect(out.causes).toEqual([]);
  });

  it("K5-09: a favourite comes from the user's record for the item's kind", () => {
    const user = {
      favorites: { knowledgeCenter: [KC], workflows: [] },
    };
    const kc = list(["S-KC"], user);
    expect(kc.rows.find((r) => r.ruleId === "WL5-K5-09")?.label).toContain(
      "A favourite",
    );
    const flow = list(["S-LIST"], user, FLOW);
    expect(flow.rows.find((r) => r.ruleId === "WL5-K5-09")?.label).toBe(
      "Not a favourite in the user's record",
    );
    expect(
      list(["S-KC"]).rows.find((r) => r.ruleId === "WL5-K5-09"),
    ).toBeUndefined();
  });
});
