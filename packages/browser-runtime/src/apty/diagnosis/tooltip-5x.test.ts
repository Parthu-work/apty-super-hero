import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import type { Rec } from "./pack-kit";
import {
  elementFinding,
  runTooltip5x,
  type ToolPage5x,
  tooltip5x,
} from "./tooltip-5x";
import type { LoadedFile } from "./types";

const TIP = "0b000000-0000-7000-8000-000000000001";
type Files = Record<string, unknown>;

function run(
  query: string | undefined,
  page: ToolPage5x = {},
  change?: (tip: Rec) => void,
  file?: (f: LoadedFile) => LoadedFile,
): GroupOutput {
  const files: Files = capture("content-5x");
  const tip = (files["tooltip.json"] as Rec[])[0] as Rec;
  change?.(tip);
  const evidence = evidenceFrom(files);
  const loaded = evidence.files["tooltip.json"] as LoadedFile;
  return runTooltip5x({
    evidence: {
      ...evidence,
      files: {
        ...evidence.files,
        "tooltip.json": file ? file(loaded) : loaded,
      },
    },
    symptoms: ["S-TOOLTIP"],
    ...(query ? { query } : {}),
    page,
    now: 0,
  });
}

const row = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);
const cause = (out: GroupOutput, ruleId: string) =>
  out.causes.find((c) => c.ruleId === ruleId);

describe("5.x tooltip rows (TP5)", () => {
  it("reads the tooltip files for S-TOOLTIP on 5.x only", () => {
    expect(tooltip5x.files("5.x", "S-TOOLTIP")).toContain("tooltip.json");
    expect(tooltip5x.files("4.x", "S-TOOLTIP")).toEqual([]);
    expect(tooltip5x.files("5.x", "S-LIST")).toEqual([]);
  });

  it("adds nothing to a case about another symptom", () => {
    const files = capture("content-5x");
    expect(
      runTooltip5x({
        evidence: evidenceFrom(files),
        symptoms: ["S-LIST"],
        query: TIP,
        page: { widgetHidden: true },
        now: 0,
      }),
    ).toEqual({ rows: [], causes: [] });
  });

  it("TI5-01: a widget hidden for the user loads no tooltip at all", () => {
    const hidden = run(undefined, { widgetHidden: true });
    expect(row(hidden, "TP5-TI5-01")?.status).toBe("fail");
    expect(cause(hidden, "TP5-TI5-01")?.kind).toBe("issue");
    expect(
      row(run(undefined, { widgetHidden: false }), "TP5-TI5-01")?.status,
    ).toBe("pass");
    const open = run(undefined, { widgetHidden: "unknown" });
    expect(row(open, "TP5-TI5-01")?.status).toBe("unknown");
    expect(cause(open, "TP5-TI5-01")?.kind).toBe("candidate");
  });

  it("gives no item rows without one named tooltip, nor for one the schema dropped", () => {
    expect(run(undefined).rows.map((r) => r.ruleId)).toEqual(["TP5-TI5-01"]);
    expect(run("No such tooltip").rows).toHaveLength(1);
    const dropped = run(TIP, {}, undefined, (f) => ({
      ...f,
      dropped: [
        { index: 0, field: "locales.0.contentHTML", reason: "empty HTML" },
      ],
    }));
    expect(dropped.rows.map((r) => r.ruleId)).toEqual(["TP5-TI5-01"]);
  });

  it("T5-02: English text covers every language; without it the widget's language decides", () => {
    expect(row(run(TIP), "TP5-T5-02")?.status).toBe("pass");
    const french = (t: Rec) => {
      (t.locales as Rec[])[0] = { ...(t.locales as Rec[])[0], locale: "fr" };
    };
    const de = run(TIP, { language: "de" }, french);
    expect(row(de, "TP5-T5-02")?.status).toBe("fail");
    expect(cause(de, "TP5-T5-02")?.summary).toContain(
      "no de text and no English text",
    );
    expect(row(run(TIP, { language: "fr" }, french), "TP5-T5-02")?.status).toBe(
      "pass",
    );
    const unknown = run(TIP, {}, french);
    expect(row(unknown, "TP5-T5-02")?.status).toBe("unknown");
    expect(cause(unknown, "TP5-T5-02")?.kind).toBe("candidate");
  });

  it("T5-07: says whether the tooltip floats, and whether an icon opens by itself", () => {
    expect(row(run(TIP), "TP5-T5-07")?.label).toMatch(
      /opens on hover or click only/,
    );
    expect(
      row(
        run(TIP, {}, (t) => Object.assign(t, { type: "FLOATING" })),
        "TP5-T5-07",
      )?.label,
    ).toMatch(/floating/);
    const auto = run(TIP, {}, (t) =>
      Object.assign(t, {
        type: "ICON",
        enableAutoPilot: true,
        autoPilotDelay: 5,
      }),
    );
    expect(row(auto, "TP5-T5-07")?.label).toMatch(/opens by itself/);
    const noDelay = run(TIP, {}, (t) =>
      Object.assign(t, { enableAutoPilot: true, autoPilotDelay: null }),
    );
    expect(row(noDelay, "TP5-T5-07")?.label).toMatch(/hover or click only/);
    expect(row(auto, "TP5-T5-07")?.status).toBe("info");
  });

  it("T5-04: decides the element from the probe; hidden is a candidate, not probed is open", () => {
    expect(row(run(TIP, { element: "shown" }), "TP5-T5-04")?.status).toBe(
      "pass",
    );
    const absent = run(TIP, { element: "absent" });
    expect(row(absent, "TP5-T5-04")?.status).toBe("fail");
    expect(cause(absent, "TP5-T5-04")?.subject).toBe(TIP);
    const hidden = run(TIP, { element: "hidden" });
    expect(cause(hidden, "TP5-T5-04")?.kind).toBe("candidate");
    const open = run(TIP);
    expect(row(open, "TP5-T5-04")?.status).toBe("unknown");
    expect(cause(open, "TP5-T5-04")).toBeUndefined();
  });

  it("T5-05: notes frames and custom-script elements", () => {
    expect(row(run(TIP), "TP5-T5-05")).toBeUndefined();
    const framed = run(TIP, {}, (t) => {
      (t.element as Rec).iframesPath = ["iframe#a", "iframe#b"];
    });
    expect(row(framed, "TP5-T5-05")?.label).toMatch(/inside 2 frames/);
    const script = run(TIP, {}, (t) => {
      (t.element as Rec).identificationType = "CUSTOM_SCRIPT";
    });
    expect(row(script, "TP5-T5-05")?.label).toMatch(/every frame/);
  });
});

describe("the element row carries what the probe saw (Phase 2 step 4)", () => {
  it("T5-04: the lookup's own words are the row's evidence", () => {
    const row = elementFinding(
      {
        element: "absent",
        elementSeen:
          "Its element: the stored selector matches nothing on this page.",
      },
      "TP5",
      "T5-04",
      "tooltip",
      "x",
      {},
    );
    expect(row.status).toBe("fail");
    expect(row.evidence).toEqual([
      "Its element: the stored selector matches nothing on this page.",
    ]);
  });
});

describe("a tooltip whose own selector is empty", () => {
  const select = (element: Rec) => (tip: Rec) => {
    tip.element = element;
  };

  it("is found by nothing: the cause, and the page is not asked", () => {
    const out = run(
      TIP,
      {},
      select({ identificationType: "CSS", xPath: "//a" }),
    );
    expect(cause(out, "SEL-02")).toMatchObject({
      kind: "issue",
      evidence: ["element: identificationType CSS, cssSelector empty"],
    });
    expect(row(out, "TP5-T5-04")).toBeUndefined();
  });

  it("is not claimed for a type the check does not know", () => {
    const out = run(TIP, {}, select({ identificationType: "SOMETHING_NEW" }));
    expect(row(out, "SEL-02")).toBeUndefined();
  });
});
