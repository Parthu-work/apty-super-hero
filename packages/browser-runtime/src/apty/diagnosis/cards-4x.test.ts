import { describe, expect, it } from "vitest";
import { CARD_4X } from "./cards-4x";
import { diagnoseContentNotVisible } from "./content-not-visible";
import { diagnoseContentNotVisible4x } from "./content-not-visible-4x";
import {
  capture,
  evidenceFrom,
  KB_CARDS,
  withTestRegex,
} from "./diagnosis-test-utils";
import type { Rec } from "./pack-kit";
import type { DiagnosisResult } from "./types";
import { diagnoseWidgetNotVisible as diagnoseWidgetNotVisibleChecked } from "./widget-not-visible";
import { diagnoseWidgetNotVisible4x as diagnoseWidgetNotVisible4xChecked } from "./widget-not-visible-4x";

// The regex worker's outcomes for the page, as the responder adds them before the check.
const diagnoseWidgetNotVisible: typeof diagnoseWidgetNotVisibleChecked = (
  evidence,
  pageUrl,
) => diagnoseWidgetNotVisibleChecked(withTestRegex(evidence, pageUrl), pageUrl);
const diagnoseWidgetNotVisible4x: typeof diagnoseWidgetNotVisible4xChecked = (
  evidence,
  pageUrl,
) =>
  diagnoseWidgetNotVisible4xChecked(withTestRegex(evidence, pageUrl), pageUrl);

type Files = Record<string, unknown>;

function files4x(change?: (f: Files) => void) {
  const files = capture("content-4x");
  change?.(files);
  return evidenceFrom(files);
}
const UAT_PAGE = "https://uat.crm.example.com/leads/42";
const envOf = (f: Files, env: string) =>
  ((f["app-urls.json"] as Rec[])[0]?.environments as Rec)[env] as Rec;
const dataEnv = (f: Files, env: string) =>
  ((f["app-data.json"] as Rec).environments as Rec)[env] as Rec;

/** One verdict per 4.x rule's cause, from the synthetic 4.x fixture. */
function every4xResult(): DiagnosisResult[] {
  const widget = (change?: (f: Files) => void, page = UAT_PAGE) =>
    diagnoseWidgetNotVisible4x(files4x(change), page);
  const flow = (name: string, change?: (f: Files) => void) =>
    diagnoseContentNotVisible4x(files4x(change), "workflow", name);
  return [
    widget(),
    widget((f) => {
      delete f["app-urls.json"];
    }),
    widget((f) => {
      f["app-urls.json"] = [];
    }),
    widget(undefined, "https://other.example.org/x"),
    widget((f) => {
      f["feature-flag.json"] = {
        regExpUrl: { key: "RegExpURL", status: true },
      };
      envOf(f, "1").url = "(unclosed";
    }),
    widget((f) => {
      dataEnv(f, "2").enablePlayer = false;
    }),
    widget((f) => {
      dataEnv(f, "2").widgetConfig = {
        display: "Specific",
        selectedSegments: [],
      };
    }),
    widget((f) => {
      delete (f["app-data.json"] as Rec).config;
    }),
    flow("Create a lead"),
    flow("Create a lead", (f) => {
      delete f["flow.json"];
    }),
    flow("Create a lead", (f) => {
      f["flow.json"] = [];
    }),
    flow("No such flow"),
    flow("Close a deal"),
    flow("Log a call"),
    flow("Book a meeting"),
    flow("Create a lead", (f) => {
      f["flow-18515.json"] = [];
    }),
  ];
}

const KNOWN_4X_CARD_IDS = new Set(
  KB_CARDS.cards.filter((c) => c.version === "4.x").map((c) => c.pageId),
);

describe("F3: every 4.x cause cites a 4.x card", () => {
  it("lists no tree root or routing page among the 4.x cards", () => {
    expect(KNOWN_4X_CARD_IDS.size).toBeGreaterThanOrEqual(108);
    for (const id of [KB_CARDS.roots["4.x"], ...KB_CARDS.routingPages])
      expect(KNOWN_4X_CARD_IDS.has(id)).toBe(false);
  });

  it("maps each rule to a known card", () => {
    for (const [ruleId, pageId] of Object.entries(CARD_4X))
      expect(KNOWN_4X_CARD_IDS.has(pageId), ruleId).toBe(true);
  });

  it("cites a known card on every result, gate and cause the 4.x checks give", () => {
    const results = every4xResult();
    const ruleIds = new Set(
      results.flatMap((r) => r.verdict.causes.map((c) => c.ruleId)),
    );
    expect([...ruleIds].sort()).toEqual([
      "C4X-01",
      "C4X-02",
      "C4X-03",
      "C4X-06",
      "W4X-01",
      "W4X-02",
      "W4X-03",
      "W4X-04",
      "W4X-05",
      "W4X-06",
    ]);
    for (const result of results) {
      const cited = [
        result.cardPageId,
        ...result.gates.map((g) => g.cardPageId),
        ...result.verdict.causes.map((c) => c.cardPageId),
      ];
      for (const pageId of cited) {
        expect(KNOWN_4X_CARD_IDS.has(pageId ?? ""), pageId).toBe(true);
      }
      for (const cause of result.verdict.causes) {
        expect(cause.cardPageId).toBe(
          CARD_4X[cause.ruleId as keyof typeof CARD_4X],
        );
      }
    }
  });
});

describe("F4: the 4.x rules say where they come from", () => {
  const LINE =
    "4.x code, apty-assist commit bbb4cbc, compared with rc-4.29.20 (53ba67b); from code, not runtime-verified";

  it("names the pinned apty-assist commit and player version on every 4.x result", () => {
    for (const result of every4xResult()) {
      expect(result.verifiedOn).toBe(LINE);
    }
  });

  it("is as certain as the 5.x rules once read from code: likely where 5.x says likely", () => {
    const found = every4xResult().filter(
      (r) => r.verdict.status === "cause_found",
    );
    expect(found.length).toBeGreaterThan(0);
    for (const result of found) expect(result.confidence).toBe("likely");
    expect(
      diagnoseWidgetNotVisible(
        evidenceFrom(capture()),
        "https://other.example.org/x",
      ).confidence,
    ).toBe("likely");
    expect(
      diagnoseContentNotVisible(
        evidenceFrom(capture()),
        "workflow",
        "Take a tour",
      ).confidence,
    ).toBe("likely");
  });
});
