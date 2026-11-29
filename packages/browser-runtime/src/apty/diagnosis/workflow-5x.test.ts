import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import stepsFixture from "./fixtures/content-5x/workflow-0c000000-0000-7000-8000-000000000002.json";
import type { Rec } from "./pack-kit";
import type { LoadedFile } from "./types";
import {
  type PageFacts5x,
  permalink5x,
  runWorkflow5x,
  workflow5x,
} from "./workflow-5x";

const WF2 = "0c000000-0000-7000-8000-000000000002";
const STEPS = `workflow-${WF2}.json`;
type Files = Record<string, unknown>;

function run(
  symptoms: SymptomId[],
  query: string | undefined,
  change?: (f: Files) => void,
  page: PageFacts5x = {},
  extra: LoadedFile[] = [],
): GroupOutput {
  const files = capture("content-5x");
  files["application-locales.json"] = [{ localeCode: "en", enabled: true }];
  files[STEPS] = JSON.parse(JSON.stringify(stepsFixture));
  change?.(files);
  let evidence = evidenceFrom(files);
  for (const f of extra)
    evidence = { ...evidence, files: { ...evidence.files, [f.name]: f } };
  return runWorkflow5x({ evidence, symptoms, query, page, now: 0 });
}

const row = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);
const wf2Name = (f: Files) => {
  const w = (f["workflow.json"] as Rec[]).find(
    (x) => x.sourceId === WF2,
  ) as Rec;
  return String((w.locales as Rec[])[0]?.name);
};
const nameOf2 = () => wf2Name(capture("content-5x"));
const steps = (f: Files) => f[STEPS] as Rec[];

describe("5.x workflow rows (WP8, finished in phase1-4x)", () => {
  it("W5-05: a missing app-data.json fails; an unread one is ?", () => {
    expect(
      row(
        run(["S-LIST"], undefined, undefined, {}, [
          { name: "app-data.json", status: "http_error", httpStatus: 404 },
        ]),
        "LD5-W5-05",
      )?.status,
    ).toBe("fail");
    expect(
      row(
        run(["S-LIST"], undefined, undefined, {}, [
          { name: "app-data.json", status: "body_denied" },
        ]),
        "LD5-W5-05",
      )?.status,
    ).toBe("unknown");
    expect(row(run(["S-LIST"], undefined), "LD5-W5-05")).toBeUndefined();
  });

  it("W5-07: no enabled language fails; one passes", () => {
    expect(
      row(
        run(["S-LIST"], undefined, (f) => {
          f["application-locales.json"] = [
            { localeCode: "en", enabled: false },
          ];
        }),
        "LD5-W5-07",
      )?.status,
    ).toBe("fail");
    expect(row(run(["S-LIST"], undefined), "LD5-W5-07")?.status).toBe("pass");
  });

  it("G5-06: a default theme missing from theme.json is a candidate", () => {
    const withTheme = (ids: string[]) => (f: Files) => {
      (f["app-data.json"] as Rec).defaultThemeId = "t1";
      f["theme.json"] = ids.map((id) => ({ id }));
    };
    expect(
      row(run(["S-LIST"], undefined, withTheme(["t2"])), "LD5-G5-06")?.status,
    ).toBe("unknown");
    expect(
      row(run(["S-LIST"], undefined, withTheme(["t1"])), "LD5-G5-06")?.status,
    ).toBe("pass");
  });

  it("W5-38 / W5-74: the link's workflow must be published; a non-WF type is rejected", () => {
    const sourceOf2 = String(
      (
        (capture("content-5x")["workflow.json"] as Rec[]).find(
          (x) => x.sourceId === WF2,
        ) as Rec
      ).sourceId,
    );
    expect(
      row(
        run(["S-LAUNCH"], nameOf2(), undefined, {
          url: `https://crm.example.com/?aptyref=WF:${sourceOf2}`,
        }),
        "LC5-W5-38",
      )?.status,
    ).toBe("pass");
    expect(
      row(
        run(["S-LAUNCH"], nameOf2(), undefined, {
          url: "https://crm.example.com/?aptyref=WF:nope",
        }),
        "LC5-W5-38",
      )?.status,
    ).toBe("fail");
    expect(
      row(
        run(["S-LAUNCH"], nameOf2(), undefined, {
          url: "https://crm.example.com/?aptyref=wf:x",
        }),
        "LC5-W5-74",
      )?.status,
    ).toBe("fail");
    expect(
      permalink5x(
        "https://x/?next=%2Fa%3Faptyref%3DWF%3Aabc%3As1&autopilot=true",
      ),
    ).toEqual({ workflow: "abc", step: "s1", autopilot: true });
    expect(permalink5x("https://x/?aptyref=KC:abc")).toBeUndefined();
  });

  it("W5-40: the entry point's rule decided on the page picks the start, or fails silently with no step 1", () => {
    const entries = (f: Files) => {
      steps(f).forEach((s, i) => {
        s.order = i + 2;
        s.stepType = "ATTACHED";
        s.enableEntryPoint = true;
        s.entryPointRuleId = "r1";
      });
    };
    const withRule = (result: boolean | "unknown") => {
      const files = capture("content-5x");
      files["application-locales.json"] = [{ localeCode: "en", enabled: true }];
      files[STEPS] = JSON.parse(JSON.stringify(stepsFixture));
      entries(files);
      const evidence = {
        ...evidenceFrom(files),
        ruleEval: {
          pageUrl: "",
          results: { r1: result },
          traces: {},
          names: {},
        },
      };
      return runWorkflow5x({
        evidence,
        symptoms: ["S-LAUNCH"],
        query: nameOf2(),
        page: {},
        now: 0,
      });
    };
    expect(row(withRule(true), "LC5-W5-40")?.status).toBe("pass");
    expect(row(withRule(false), "LC5-W5-40")?.status).toBe("fail");
    expect(row(withRule("unknown"), "LC5-W5-40")?.status).toBe("unknown");
  });

  it("W5-50: an order gap ends an S-STEP run early", () => {
    const out = run(["S-STEP"], nameOf2(), (f) => {
      const s = steps(f);
      s.forEach((x, i) => {
        x.order = i === 0 ? 1 : i + 2;
      });
    });
    expect(row(out, "ST5-W5-50")?.status).toBe("fail");
    expect(
      row(
        run(["S-STEP"], nameOf2(), (f) =>
          steps(f).forEach((x, i) => {
            x.order = i + 1;
          }),
        ),
        "ST5-W5-50",
      ),
    ).toBeUndefined();
  });

  it("W5-49, W5-66, W5-67: unknown advance, split to a missing workflow or step", () => {
    const out = run(["S-STEP"], nameOf2(), (f) => {
      const s = steps(f);
      (s[0] as Rec).advanceOn = ["DOUBLE_CLICK"];
      s.push({
        id: "split-1",
        stepType: "SPLIT",
        order: 99,
        advanceOn: ["CLICK_NEXT"],
        rules: {
          engine: [
            {
              ruleAction: {
                type: "SPLIT_STEP",
                toolDetails: { toolId: "missing-wf", stepId: "x" },
              },
            },
          ],
        },
      });
      s.push({
        id: "split-2",
        stepType: "SPLIT",
        order: 100,
        advanceOn: ["CLICK_NEXT"],
        rules: {
          engine: [
            {
              ruleAction: {
                type: "SPLIT_STEP",
                toolDetails: { toolId: WF2, stepId: "gone" },
              },
            },
          ],
        },
      });
    });
    expect(row(out, "ST5-W5-49")?.status).toBe("unknown");
    expect(row(out, "ST5-W5-66")?.status).toBe("fail");
    expect(row(out, "ST5-W5-67")?.status).toBe("fail");
  });

  it("W5-56: with the widget hidden, a run is invisible", () => {
    expect(
      row(
        run(["S-STEP"], nameOf2(), undefined, { widgetHidden: true }),
        "ST5-W5-56",
      )?.status,
    ).toBe("fail");
    expect(row(run(["S-STEP"], nameOf2()), "ST5-W5-56")).toBeUndefined();
  });

  it("G5-22: a user file the player rejects forgets completions", () => {
    const rejected: LoadedFile = {
      name: "users/{userId}.json",
      status: "ok",
      json: { favorites: [] },
      wholeFileRejected: { field: "x", reason: "y" } as never,
    };
    expect(
      row(run(["S-AUTO"], nameOf2(), undefined, {}, [rejected]), "UH5-G5-22")
        ?.status,
    ).toBe("fail");
    const fine: LoadedFile = {
      name: "users/{userId}.json",
      status: "ok",
      json: { favorites: [], toolsCompletionProgress: {}, reminders: [] },
    };
    expect(
      row(run(["S-AUTO"], nameOf2(), undefined, {}, [fine]), "UH5-G5-22")
        ?.status,
    ).toBe("pass");
    const missingField: LoadedFile = {
      name: "users/{userId}.json",
      status: "ok",
      json: { favorites: [], toolsCompletionProgress: {} },
    };
    expect(
      row(
        run(["S-AUTO"], nameOf2(), undefined, {}, [missingField]),
        "UH5-G5-22",
      )?.status,
    ).toBe("fail");
    const none: LoadedFile = {
      name: "users/{userId}.json",
      status: "ok",
      json: {},
    };
    expect(
      row(run(["S-AUTO"], nameOf2(), undefined, {}, [none]), "UH5-G5-22")
        ?.status,
    ).toBe("info");
  });

  it("lists its files per symptom", () => {
    expect(workflow5x.files("5.x", "S-AUTO")).toContain("workflow.json");
    expect(workflow5x.files("5.x", "S-STEP", { itemId: WF2 })).toContain(STEPS);
    expect(workflow5x.files("4.x", "S-LIST")).toEqual([]);
  });

  it("names what the files cannot decide: hidden tabs, a stored error run, queued triggers", () => {
    const tabs = run(["S-LIST"], undefined, (f) => {
      const data = f["app-data.json"] as Rec;
      data.config = {
        ...(data.config as Rec),
        widgetConfig: { features: { aiAssistant: false } },
      };
    });
    expect(row(tabs, "LI5-G5-11")?.label).toBe("Widget tabs hidden: Ask Dapty");
    const auto = run(["S-AUTO"], nameOf2());
    expect(
      auto.causes.filter((c) => c.kind === "candidate").map((c) => c.ruleId),
    ).toEqual(expect.arrayContaining(["AT5-W5-65", "AT5-W5-69", "AT5-W5-70"]));
    expect(row(auto, "LI5-G5-11")).toBeUndefined();
  });
});
