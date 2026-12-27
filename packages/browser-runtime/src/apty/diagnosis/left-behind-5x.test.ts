import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupInputBase } from "./check-group.js";
import { evidenceFrom } from "./diagnosis-test-utils.js";
import { leftBehind5x } from "./left-behind-5x.js";
import type { ClientEvidence, LoadedFile } from "./types.js";

const SCRIPTS = "application-script.json";
const tooltip = { sourceId: "t1", name: "Owner help" };
const workflow = { id: "w0", sourceId: "w1", name: "Create a lead" };
const readsRole = {
  id: "r1",
  name: "Sales only",
  definition: {
    type: "condition",
    operator: "eq",
    left: { kind: "var", source: "augmentation", key: "role.name" },
    right: { kind: "literal", value: "sales" },
  },
};

const files = (over: Record<string, unknown> = {}) => ({
  "tooltip.json": [tooltip],
  "workflow.json": [workflow],
  "segment.json": [],
  "rule.json": [readsRole],
  ...over,
});

const missing = (evidence: ClientEvidence, name: string): ClientEvidence => ({
  ...evidence,
  files: {
    ...evidence.files,
    [name]: { name, status: "http_error", httpStatus: 404 } as LoadedFile,
  },
});

function run(
  symptom: SymptomId,
  query: string | undefined,
  evidence: ClientEvidence,
  more: Partial<GroupInputBase> & { page?: unknown } = {},
) {
  const { causes } = leftBehind5x.run({
    evidence,
    symptoms: [symptom],
    ...(query ? { query } : {}),
    now: 0,
    ...more,
  } as never);
  return causes.map((c) => ({ id: c.ruleId, kind: c.kind, ...c }));
}
const ids = (causes: ReturnType<typeof run>) =>
  causes.map((c) => `${c.id}:${c.kind}`);

describe("floating steps with no stored position", () => {
  const steps = (...rows: unknown[]) =>
    evidenceFrom(files({ "workflow-w1.json": rows }));
  const floating = (order: number, popupPosition: unknown = null) => ({
    order,
    stepType: "FLOATING",
    popupPosition,
  });
  const ask = (evidence: ClientEvidence, more = {}) =>
    run("S-STEP", "Create a lead", evidence, more);

  it("are a possible cause only when the message says where the step is", () => {
    const evidence = steps(floating(1), floating(2));
    const [found, ...rest] = ask(evidence, { reported: "misplaced" });
    expect(rest).toEqual([]);
    expect(found).toMatchObject({ id: "ST5-12", kind: "candidate" });
    expect(found?.evidence).toEqual(["popupPosition is empty on step 1, 2"]);
    expect(ask(evidence)).toEqual([]);
  });

  it("leaves out placed steps, attached steps and steps not asked about", () => {
    const evidence = steps(
      floating(1, { x: 10, y: 20 }),
      { order: 2, stepType: "ATTACHED" },
      floating(3),
    );
    expect(ask(evidence, { reported: "misplaced" })[0]?.evidence).toEqual([
      "popupPosition is empty on step 3",
    ]);
    expect(ask(evidence, { reported: "misplaced", step: 1 })).toEqual([]);
  });
});

describe("application scripts left as drafts", () => {
  const ruled = { ...tooltip, visibilityRuleId: "r1" };

  it.each([
    ["no file", missing(evidenceFrom(files()), SCRIPTS), ["SCR-27:candidate"]],
    [
      "an empty list",
      evidenceFrom(files({ [SCRIPTS]: [] })),
      ["SCR-27:candidate"],
    ],
    ["a script", evidenceFrom(files({ [SCRIPTS]: [{ id: "a" }] })), []],
    ["a file that was not read", evidenceFrom(files()), []],
  ])("a script question with %s", (_what, evidence, expected) => {
    expect(ids(run("S-SCRIPT", undefined, evidence))).toEqual(expected);
  });

  it("are named for an item whose own rule reads a page key", () => {
    const evidence = missing(
      evidenceFrom(files({ "tooltip.json": [ruled] })),
      SCRIPTS,
    );
    const [found] = run("S-TOOLTIP", "Owner help", evidence);
    expect(found).toMatchObject({ id: "SCR-27", kind: "candidate" });
    expect(found?.summary).toContain('reads "role"');
    expect(
      run("S-TOOLTIP", "Owner help", evidence, {
        page: { augmentation: { state: "keys", keys: ["role"] } },
      }),
    ).toEqual([]);
    expect(
      run("S-TOOLTIP", "Owner help", evidence, { excess: "people" }),
    ).toEqual([]);
  });

  it("are not named for an item that does not use that rule, nor for a rule that is true", () => {
    expect(
      run("S-TOOLTIP", "Owner help", missing(evidenceFrom(files()), SCRIPTS)),
    ).toEqual([]);
    const evidence = missing(
      evidenceFrom(files({ "tooltip.json": [ruled] })),
      SCRIPTS,
    );
    expect(
      run("S-TOOLTIP", "Owner help", {
        ...evidence,
        ruleEval: {
          pageUrl: "",
          names: {},
          results: { r1: true },
          traces: { r1: [] },
        },
      } as never),
    ).toEqual([]);
  });
});

describe("an element script that reads another frame", () => {
  const scripted = (
    customScript: string,
    identificationType = "CUSTOM_SCRIPT",
  ) =>
    evidenceFrom(
      files({
        "tooltip.json": [
          { ...tooltip, element: { identificationType, customScript } },
        ],
      }),
    );
  const ask = (evidence: ClientEvidence) =>
    ids(run("S-TOOLTIP", "Owner help", evidence));

  it.each([
    "return window.parent.document.querySelector('#a')",
    "return parent.document.getElementById('a')",
    "var d = window.top.document; return d.body",
    "return window.frameElement.ownerDocument.body",
  ])("is a possible cause: %s", (script) => {
    expect(ask(scripted(script))).toEqual(["SEL-19:candidate"]);
  });

  it.each([
    "return document.querySelector('#a').parentElement",
    "const parent = document.querySelector('#a'); return parent.firstChild",
    "return el.parent.document",
    "return document.querySelector('.top')",
  ])("is not one: %s", (script) => {
    expect(ask(scripted(script))).toEqual([]);
  });

  it("counts only when the script is what finds the element", () => {
    expect(ask(scripted("return parent.document.body", "CSS"))).toEqual([]);
  });
});

describe("a Hide rule that was not decided on the page", () => {
  const hidden = evidenceFrom(
    files({
      "tooltip.json": [
        { ...tooltip, visibilityRuleId: "r1", visibilityRuleAction: "HIDE" },
      ],
    }),
  );

  it("is a possible cause: 5.x shows the item only where the rule is true", () => {
    const [found, ...rest] = run("S-TOOLTIP", "Owner help", hidden);
    expect(rest).toEqual([]);
    expect(found).toMatchObject({ id: "CNV-12", kind: "candidate" });
    expect(found?.fix).toContain("turn the conditions");
  });

  it("is left to the visibility gate once the rule is decided", () => {
    const decided = {
      ...hidden,
      ruleEval: { pageUrl: "", names: {}, results: { r1: false }, traces: {} },
    } as never;
    expect(run("S-TOOLTIP", "Owner help", decided)).toEqual([]);
  });
});
