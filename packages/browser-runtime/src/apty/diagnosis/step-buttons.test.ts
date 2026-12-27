import { describe, expect, it } from "vitest";
import { reportedOf } from "./router.js";
import { stepButtons4x, stepButtons5x } from "./step-buttons.js";
import type { ClientEvidence } from "./types.js";

const evidence = (
  files: Record<string, unknown>,
  results?: Record<string, boolean | "unknown">,
) =>
  ({
    files: Object.fromEntries(
      Object.entries(files).map(([name, json]) => [
        name,
        json === undefined
          ? { name, status: "blocked" }
          : { name, status: "ok", json },
      ]),
    ),
    ...(results ? { ruleEval: { results } } : {}),
  }) as unknown as ClientEvidence;

const workflow = (sourceId: string, name: string, more = {}) => ({
  sourceId,
  id: sourceId,
  locales: [{ locale: "en", name }],
  ...more,
});
const cta = (launcherType: string, toolId: string) => ({
  id: `cta-${toolId}`,
  launcherType,
  target: { toolId },
  locales: [{ locale: "en", label: "Open" }],
});

function run5x(
  target: ReturnType<typeof cta>,
  more: Record<string, unknown> = {},
  results?: Record<string, boolean | "unknown">,
  step?: number,
) {
  return stepButtons5x.run({
    evidence: evidence(
      {
        "workflow.json": [
          workflow("wf-1", "Create a lead"),
          workflow("wf-2", "Report", { visibilityRuleId: "r1" }),
        ],
        "workflow-wf-1.json": [{ order: 1, ctas: [target] }],
        "knowledge-content.json": [],
        "popup.json": [],
        "segment.json": [],
        "rule.json": [{ id: "r1", name: "Managers" }],
        ...more,
      },
      results,
    ),
    symptoms: ["S-LAUNCH"],
    query: "Create a lead",
    reported: "step-button",
    now: 0,
    ...(step ? { step } : {}),
  });
}

describe("what a 5.x step's button opens", () => {
  it.each([
    ["WORKFLOW_STEP", "workflow"],
    ["POPUP", "layout"],
    ["DOCUMENT", "content"],
  ])("states a missing %s target", (type, what) => {
    const { causes } = run5x(cta(type, "gone"));
    expect(causes).toMatchObject([{ ruleId: "SB5-01", kind: "issue" }]);
    expect(causes[0]?.summary).toContain(`opens ${what} gone`);
  });

  it("does not call a target missing when its file was not read", () => {
    const { rows, causes } = run5x(cta("URL", "gone"), {
      "knowledge-content.json": undefined,
    });
    expect(causes).toEqual([]);
    expect(rows[0]).toMatchObject({ status: "unknown" });
  });

  it.each([
    [true, []],
    [false, ["issue"]],
    ["unknown", ["candidate"]],
  ] as const)("a target whose rule is %s here: %j", (result, kinds) => {
    const { causes } = run5x(cta("WORKFLOW_STEP", "wf-2"), {}, { r1: result });
    expect(causes.map((c) => c.kind)).toEqual(kinds);
  });

  it("reads only the step asked about, and leaves a script alone", () => {
    expect(run5x(cta("URL", "gone"), {}, undefined, 2).causes).toEqual([]);
    expect(run5x(cta("CUSTOM_SCRIPT", "x")).causes).toEqual([]);
  });
});

it("a 4.x button to a flow without a name in some language is a possible cause", () => {
  const { causes } = stepButtons4x.run({
    evidence: evidence({
      "flow.json": [
        { id: 1, name: { 1: "Create a lead" } },
        { id: 2, name: { 1: "Report" } },
      ],
      "flow-1.json": [
        {
          id: 1,
          CTA: [{ id: "a", label: "Open", tool: { toolType: 0, toolId: 2 } }],
        },
      ],
      "langs.json": [
        { id: 1, name: "English" },
        { id: 2, name: "German" },
      ],
      "segments.json": [],
    }),
    symptoms: ["S-LAUNCH"],
    query: "Create a lead",
    reported: "step-button",
    now: 0,
    page: {},
  } as never);
  expect(causes).toMatchObject([{ ruleId: "SB4-01", kind: "candidate" }]);
  expect(causes[0]?.summary).toContain("German");
});

it.each([
  ["the button in step 2 does nothing", true],
  ["the link in the step balloon does not open anything", true],
  ["our custom action in the workflow is dead", true],
  ["the Next button in step 2 does nothing", false],
  ["the workflow's permalink does not open the workflow", false],
  ["the button in step 2 is the wrong colour", false],
])("a button of the step's own that opens nothing: %s", (message, own) => {
  expect(reportedOf(message, ["S-LAUNCH"]) === "step-button").toBe(own);
});
