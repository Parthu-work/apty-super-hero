import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupInputBase } from "./check-group.js";
import { evidenceFrom } from "./diagnosis-test-utils.js";
import { knownDefects5x } from "./known-defects-5x.js";
import type { RuleEvaluation } from "./types.js";

const tooltip = {
  sourceId: "t1",
  name: "Owner help",
  visibilityRuleId: "r1",
  autoPosition: true,
  position: 175,
};
const workflow = { id: "w0", sourceId: "w1", name: "Create a lead" };

function run(
  symptom: SymptomId,
  query: string,
  release: string | undefined,
  files: Record<string, unknown>,
  more: Partial<GroupInputBase> & { ruleEval?: RuleEvaluation } = {},
) {
  const { ruleEval, ...input } = more;
  return knownDefects5x
    .run({
      evidence: {
        ...evidenceFrom({ "segment.json": [], ...files }),
        ...(release ? { playerRelease: release } : {}),
        ...(ruleEval ? { ruleEval } : {}),
      },
      symptoms: [symptom],
      query,
      now: 0,
      ...input,
    } as never)
    .causes.map((c) => `${c.ruleId}:${c.kind}`);
}

describe("the release decides, with the content", () => {
  const away = (release: string | undefined, over: object = {}) =>
    run(
      "S-TOOLTIP",
      "Owner help",
      release,
      { "tooltip.json": [{ ...tooltip, ...over }] },
      { reported: "away" },
    );

  it("names the flipped balloon as possible before 5.2.5 only", () => {
    expect(away("5.2.4")).toEqual(["REL5-02:candidate"]);
    expect(away("5.2.5")).toEqual([]);
  });

  it("says nothing when the release is not known, or the content does not meet the defect", () => {
    expect(away(undefined)).toEqual([]);
    expect(away("5.2.4", { position: 100 })).toEqual([]);
    expect(away("5.2.4", { autoPosition: false })).toEqual([]);
  });

  it("leaves a release whose code was not read at possible", () => {
    const field = {
      "validation.json": [
        { sourceId: "v1", name: "Email", displayMode: "field_highlight" },
      ],
    };
    const more = { reported: "away" } as const;
    expect(run("S-VALIDATION", "Email", "5.2.1", field, more)).toEqual([
      "REL5-04:issue",
    ]);
    expect(run("S-VALIDATION", "Email", "5.2.0", field, more)).toEqual([
      "REL5-04:candidate",
    ]);
  });
});

describe("a rule the old player decides the other way", () => {
  const evaluated = (result: boolean): RuleEvaluation => ({
    results: { r1: result },
    names: { r1: "Large deals" },
    traces: {},
    defects: { r1: ["numbers"] },
  });
  const asked = (
    result: boolean,
    more: Partial<GroupInputBase> = {},
    item: object = tooltip,
  ) =>
    run(
      "S-TOOLTIP",
      "Owner help",
      "5.2.4",
      { "tooltip.json": [item] },
      { ruleEval: evaluated(result), ...more },
    );

  it("explains only what is reported: false for a missing item, true for one too many", () => {
    expect(asked(false)).toEqual(["REL5-01:issue"]);
    expect(asked(true)).toEqual([]);
    expect(asked(true, { excess: "users" })).toEqual(["REL5-01:issue"]);
    expect(asked(false, { excess: "users" })).toEqual([]);
  });

  it("leaves a rule the asked item does not use", () => {
    expect(asked(false, {}, { ...tooltip, visibilityRuleId: null })).toEqual(
      [],
    );
  });
});

describe("steps", () => {
  const steps = (...rows: object[]) => ({
    "workflow.json": [workflow],
    "workflow-w1.json": rows,
  });

  it("looks at the step the message names, and leaves a floating one", () => {
    const rows = steps(
      { order: 1, stepType: "ATTACHED", autoPosition: true, position: 50 },
      { order: 2, stepType: "ATTACHED", autoPosition: true, position: -40 },
      { order: 3, stepType: "FLOATING", autoPosition: true, position: -40 },
    );
    const at = (step?: number) =>
      run("S-STEP", "Create a lead", "5.2.4", rows, {
        reported: "away",
        ...(step ? { step } : {}),
      });
    expect(at(1)).toEqual([]);
    expect(at(2)).toEqual(["REL5-02:candidate"]);
    expect(at(3)).toEqual([]);
    expect(at()).toEqual(["REL5-02:candidate"]);
  });

  it("names the highlight only for a step that has one and hides when it is covered", () => {
    const at = (step: object) =>
      run(
        "S-STEP",
        "Create a lead",
        "5.2.4",
        steps({ order: 1, stepType: "ATTACHED", ...step }),
        { reported: "highlight-stays" },
      );
    expect(at({ highlightType: "HIGHLIGHT_ELEMENT" })).toEqual([
      "REL5-03:issue",
    ]);
    expect(at({ highlightType: "NONE" })).toEqual([]);
    expect(
      at({ highlightType: "HIGHLIGHT_ELEMENT", showWhenOutsideViewPort: true }),
    ).toEqual([]);
  });
});

describe("videos", () => {
  const opened = (contentURL: string, reported?: "not-opening") =>
    run(
      "S-KC",
      "Playbook",
      "5.2.3",
      {
        "knowledge-content.json": [
          { sourceId: "k1", name: "Playbook", type: "VIDEO", contentURL },
        ],
      },
      reported ? { reported } : {},
    );

  it("states the YouTube link only when it is what does not open", () => {
    const short = "https://www.youtube.com/shorts/abcdefgh";
    expect(opened(short, "not-opening")).toEqual(["REL5-08:issue"]);
    expect(opened(short)).toEqual(["REL5-08:candidate"]);
    expect(
      opened("https://www.youtube.com/watch?v=abcdefgh", "not-opening"),
    ).toEqual([]);
  });

  it.each([
    "https://intranet.example/play?from=youtube.com/shorts/abcdefgh",
    "https://notyoutube.com/shorts/abcdefgh",
    "https://youtube.com.example/embed/abcdefgh",
  ])("does not take a link of another site for YouTube's: %s", (url) => {
    expect(opened(url, "not-opening")).toEqual([]);
  });
});
