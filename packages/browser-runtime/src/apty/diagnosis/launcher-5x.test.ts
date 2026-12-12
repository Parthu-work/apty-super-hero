import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import { launcher5x, runLauncher5x } from "./launcher-5x";
import type { Rec } from "./pack-kit";
import type { ToolPage5x } from "./tooltip-5x";

const LAUNCHER = "0f000000-0000-7000-8000-000000000001";
const WF3 = "0c000000-0000-7000-8000-000000000003";
const WF1 = "0c000000-0000-7000-8000-000000000001";
const KC = "0f000000-0000-7000-8000-000000000005";
const POPUP = "0b500000-0000-7000-8000-000000000001";
type Files = Record<string, unknown>;

function run(
  page: ToolPage5x = {},
  change?: (launcher: Rec, files: Files) => void,
  query: string | undefined = LAUNCHER,
): GroupOutput {
  const files: Files = capture("content-5x");
  files["popup.json"] = [{ sourceId: POPUP, name: "Welcome layout" }];
  change?.((files["launcher.json"] as Rec[])[0] as Rec, files);
  return runLauncher5x({
    evidence: evidenceFrom(files),
    symptoms: ["S-LAUNCHER"],
    ...(query ? { query } : {}),
    page,
    now: 0,
  });
}

const row = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);
const cause = (out: GroupOutput, ruleId: string) =>
  out.causes.find((c) => c.ruleId === ruleId);
const action = (launcher: Rec, value: Rec) => {
  launcher.launcherAction = value;
};

describe("5.x launcher rows (LN5)", () => {
  it("reads the launcher and its possible targets for S-LAUNCHER on 5.x only", () => {
    expect(launcher5x.files("5.x", "S-LAUNCHER")).toEqual(
      expect.arrayContaining([
        "launcher.json",
        "workflow.json",
        "knowledge-content.json",
        "popup.json",
      ]),
    );
    expect(launcher5x.files("4.x", "S-LAUNCHER")).toEqual([]);
    expect(launcher5x.files("5.x", "S-TOOLTIP")).toEqual([]);
  });

  it("adds nothing to a case about another symptom", () => {
    expect(
      runLauncher5x({
        evidence: evidenceFrom(capture("content-5x")),
        symptoms: ["S-TOOLTIP"],
        query: LAUNCHER,
        page: { widgetHidden: true },
        now: 0,
      }),
    ).toEqual({ rows: [], causes: [] });
  });

  it("TI5-01: a widget hidden for the user loads no launcher", () => {
    expect(row(run({ widgetHidden: true }), "LN5-TI5-01")?.status).toBe("fail");
  });

  it("L5-02: a published workflow with no audience of its own passes", () => {
    const out = run();
    expect(row(out, "LN5-L5-02")?.status).toBe("pass");
    expect(row(out, "LN5-L5-04")?.label).toMatch(
      /starts workflow 0c000000 at step/,
    );
  });

  it("L5-02: a target missing from its file drops the launcher", () => {
    const gone = run({}, (l) =>
      action(l, {
        launcherType: "WORKFLOW_STEP",
        toolId: "0c000000-0000-7000-8000-0000000000ff",
        stepId: WF3,
      }),
    );
    expect(row(gone, "LN5-L5-02")?.status).toBe("fail");
    expect(cause(gone, "LN5-L5-02")?.summary).toContain("not in workflow.json");
    const layout = run({}, (l) =>
      action(l, {
        launcherType: "POPUP",
        toolId: "0b500000-0000-7000-8000-0000000000ff",
      }),
    );
    expect(cause(layout, "LN5-L5-02")?.summary).toContain("not in popup.json");
    const content = run({}, (l) =>
      action(l, {
        launcherType: "VIDEO",
        toolId: "0f000000-0000-7000-8000-0000000000ff",
      }),
    );
    expect(cause(content, "LN5-L5-02")?.summary).toContain(
      "not in knowledge-content.json",
    );
  });

  it("L5-02: a layout or content that is published passes; a custom script always does", () => {
    expect(
      row(
        run({}, (l) => action(l, { launcherType: "POPUP", toolId: POPUP })),
        "LN5-L5-02",
      )?.status,
    ).toBe("pass");
    expect(
      row(
        run({}, (l) => action(l, { launcherType: "DOCUMENT", toolId: KC })),
        "LN5-L5-02",
      )?.status,
    ).toBe("pass");
    const script = run({}, (l) =>
      action(l, { launcherType: "CUSTOM_SCRIPT", script: "x" }),
    );
    expect(row(script, "LN5-L5-02")?.status).toBe("pass");
    expect(row(script, "LN5-L5-04")?.label).toMatch(
      /runs the launcher's script .* opens nothing/,
    );
  });

  it("L5-02: a target with its own segments is a candidate: hidden for the user, it drops the launcher", () => {
    const out = run({}, (l) =>
      action(l, { launcherType: "WORKFLOW_STEP", toolId: WF1, stepId: WF3 }),
    );
    expect(row(out, "LN5-L5-02")?.status).toBe("unknown");
    expect(cause(out, "LN5-L5-02")?.kind).toBe("candidate");
  });

  it("L5-02 with W5-16: a target workflow with no name in English or the widget's language drops the launcher", () => {
    const out = run({ language: "fr" }, (_l, files) => {
      const wf = (files["workflow.json"] as Rec[]).find(
        (w) => w.sourceId === WF3,
      ) as Rec;
      wf.locales = (wf.locales as Rec[]).map((l) => ({ ...l, locale: "de" }));
    });
    expect(row(out, "LN5-L5-02")?.status).toBe("fail");
    expect(cause(out, "LN5-L5-02")?.summary).toMatch(
      /no name in English or fr/,
    );
  });

  it("L5-03: a button needs a label in English or the widget's language", () => {
    expect(row(run(), "LN5-L5-03")).toBeUndefined();
    const button = (label: Rec) => (l: Rec) => {
      l.type = "BUTTON";
      l.locales = [{ locale: "fr", buttonLabel: "Aide", ...label }];
    };
    expect(row(run({ language: "fr" }, button({})), "LN5-L5-03")?.status).toBe(
      "pass",
    );
    const de = run({ language: "de" }, button({}));
    expect(row(de, "LN5-L5-03")?.status).toBe("fail");
    expect(cause(de, "LN5-L5-03")?.summary).toContain(
      "no de label and no English one",
    );
    expect(cause(run({}, button({})), "LN5-L5-03")?.kind).toBe("candidate");
    expect(row(run({}, button({ locale: "en" })), "LN5-L5-03")?.status).toBe(
      "pass",
    );
  });

  it("L5-05: decides the element from the probe and says an element launcher has no icon", () => {
    expect(row(run({ element: "absent" }), "LN5-L5-05")?.status).toBe("fail");
    const element = run({ element: "shown" }, (l) => {
      l.type = "ELEMENT";
    });
    expect(row(element, "LN5-L5-05")).toMatchObject({ status: "pass" });
    expect(row(element, "LN5-L5-05")?.label).toMatch(/no icon/);
  });
});
