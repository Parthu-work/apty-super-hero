import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import forms from "./fixtures/content-4x/form.json";
import launchers from "./fixtures/content-4x/launcher.json";
import { launcher4x, runLauncher4x } from "./launcher-4x";
import type { Rec } from "./pack-kit";
import type { PageFacts4x } from "./page-facts-4x";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const DAY = 86_400_000;
const LAUNCHER = "5201";
type Files = Record<string, unknown>;

const LANGS = [
  { id: 1, code: "en", default: true },
  { id: 3, code: "fr" },
];
const EN: PageFacts4x = { htmlLang: "en", storedLocale: null };
const FR: PageFacts4x = { htmlLang: "fr", storedLocale: null };

function run(
  change?: (launcher: Rec, files: Files) => void,
  page: PageFacts4x = EN,
): GroupOutput {
  const files: Files = capture("content-4x");
  files["langs.json"] = LANGS;
  files["launcher.json"] = JSON.parse(JSON.stringify(launchers));
  files["form.json"] = JSON.parse(JSON.stringify(forms));
  files["knowledge-content.json"] = [{ id: 7001, name: "Lead guide" }];
  files["smart-canvas-templates.json"] = [{ id: 8001, name: "Welcome" }];
  change?.((files["launcher.json"] as Rec[])[0] as Rec, files);
  return runLauncher4x({
    evidence: evidenceFrom(files),
    symptoms: ["S-LAUNCHER"],
    query: LAUNCHER,
    page,
    now: NOW,
  });
}

const row = (out: GroupOutput, ruleId: string, subject = LAUNCHER) =>
  out.rows.find((r) => r.ruleId === ruleId && r.id.endsWith(`:${subject}`));
const candidate = (out: GroupOutput, ruleId: string) =>
  out.causes.find((c) => c.ruleId === ruleId)?.kind === "candidate";
const segments = (files: Files) => files["segments.json"] as Rec[];

describe("4.x launcher rows (LN4)", () => {
  it("reads the launcher and every kind of target for S-LAUNCHER on 4.x only", () => {
    expect(launcher4x.files("4.x", "S-LAUNCHER")).toEqual(
      expect.arrayContaining([
        "launcher.json",
        "flow.json",
        "knowledge-content.json",
        "smart-canvas-templates.json",
      ]),
    );
    expect(launcher4x.files("5.x", "S-LAUNCHER")).toEqual([]);
    expect(
      runLauncher4x({
        evidence: evidenceFrom(capture("content-4x")),
        symptoms: ["S-TOOLTIP"],
        query: LAUNCHER,
        page: {},
        now: NOW,
      }),
    ).toEqual({ rows: [], causes: [] });
  });

  it("a flow launcher whose flow is named in the reader's language, with its element found, has nothing wrong", () => {
    const out = run(undefined, {
      ...EN,
      metadata: () => ({ known: true, value: "none" }),
      elements: { [`launcher-${LAUNCHER}`]: "present" },
    });
    expect(out.causes).toEqual([]);
    expect(row(out, "LN4-L4-01")?.status).toBe("pass");
    expect(row(out, "LN4-L4-02", `${LAUNCHER}:element`)?.status).toBe("pass");
    expect(row(out, "LN4-L4-05")?.label).toMatch(
      /A button .* plays flow 18515 from step 1/,
    );
  });

  it("L4-01: the target must exist; a flow also needs a name in the reader's language", () => {
    expect(
      row(
        run((l) => {
          l.flowId = 999;
        }),
        "LN4-L4-01",
      )?.status,
    ).toBe("fail");
    const unnamed = run((l) => {
      l.flowId = 18516;
    }, FR);
    expect(row(unnamed, "LN4-L4-01")?.reason).toMatch(/no name for locale 3/);
    const content = (id: number) => (l: Rec) =>
      Object.assign(l, { launcherType: 1, flowId: null, customContentId: id });
    expect(row(run(content(7001)), "LN4-L4-01")?.status).toBe("pass");
    expect(row(run(content(7002)), "LN4-L4-01")?.status).toBe("fail");
    const template = (l: Rec) =>
      Object.assign(l, { launcherType: 5, templateId: 8001 });
    expect(row(run(template), "LN4-L4-01")?.status).toBe("pass");
    expect(candidate(run(undefined, {}), "LN4-L4-01")).toBe(true);
  });

  it("L4-02: the schedule, the page and the element are separate rows, so one never hides another", () => {
    const out = run(
      (l) =>
        Object.assign(l, { scheduleEnabled: true, timeZone: "", formId: null }),
      {
        ...EN,
        elements: { [`launcher-${LAUNCHER}`]: "absent" },
      },
    );
    for (const part of ["schedule", "frame", "element"]) {
      expect(row(out, "LN4-L4-02", `${LAUNCHER}:${part}`)?.status).toBe("fail");
    }
    expect(out.causes.filter((c) => c.ruleId === "LN4-L4-02")).toHaveLength(3);
    const past = run((l) =>
      Object.assign(l, {
        scheduleEnabled: true,
        timeZone: "UTC",
        toDate: new Date(NOW - 5 * DAY).toISOString(),
        fromDate: new Date(NOW - 9 * DAY).toISOString(),
      }),
    );
    expect(row(past, "LN4-L4-02", `${LAUNCHER}:schedule`)?.status).toBe("fail");
  });

  it("L4-04: no fallback language: the reader's locale must have a message", () => {
    expect(row(run(undefined, FR), "LN4-L4-04")?.status).toBe("fail");
    const text = (l: Rec) =>
      Object.assign(l, { hoverMessage: "<p>Go</p>", localeId: 3 });
    expect(row(run(text, FR), "LN4-L4-04")?.status).toBe("pass");
    expect(row(run(text), "LN4-L4-04")?.status).toBe("fail");
    expect(candidate(run(undefined, {}), "LN4-L4-04")).toBe(true);
  });

  it("L4-03: a rule missing from rules.json never hides the launcher", () => {
    expect(
      row(
        run((l) => {
          l.attachedRule = { id: 404 };
        }),
        "LN4-L4-03",
      )?.status,
    ).toBe("pass");
    expect(
      candidate(
        run((l) => {
          l.attachedRule = { id: 77 };
        }),
        "LN4-L4-03",
      ),
    ).toBe(true);
  });

  it("L4-06: active segments must list the launcher and its flow, possibly in different segments", () => {
    const sales: PageFacts4x = {
      ...EN,
      metadata: (key) =>
        key === "role"
          ? { known: true, value: "sales" }
          : { known: true, value: "calls" },
    };
    // Both segments are active: the launcher in one, its flow (18515) in the other.
    const split = run((_l, f) => {
      (segments(f)[1] as Rec).launchers = [5201];
      (segments(f)[0] as Rec).launchers = [];
    }, sales);
    expect(row(split, "LN4-L4-06")?.status).toBe("pass");
    const flowOnly = run((_l, f) => {
      for (const s of segments(f)) s.launchers = [];
    }, sales);
    expect(row(flowOnly, "LN4-L4-06")?.status).toBe("fail");
    const template = run((l, f) => {
      Object.assign(l, { launcherType: 5, templateId: 8001 });
      (segments(f)[1] as Rec).launchers = [5201];
      for (const s of segments(f)) s.flows = [];
    }, sales);
    expect(row(template, "LN4-L4-06")?.status).toBe("pass");
  });
});
