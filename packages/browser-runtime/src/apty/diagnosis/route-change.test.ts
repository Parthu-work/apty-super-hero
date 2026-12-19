import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import type { Rec } from "./pack-kit";
import {
  type RouteMoved,
  routeChange4x,
  routeChange5x,
  runRouteChange4x,
  runRouteChange5x,
} from "./route-change";

type Files = Record<string, unknown>;

const condition = (source: string, key: string, value = "x"): Rec => ({
  type: "condition",
  operator: "startsWith",
  left: { kind: "var", source, key },
  right: { kind: "literal", value },
});

const ON_ORDERS = {
  id: "01000000-0000-7000-8000-0000000000aa",
  name: "On orders",
  definition: {
    type: "group",
    operator: "AND",
    children: [condition("page", "path", "/orders")],
  },
  ruleContextPool: { elementPool: {} },
};

function run5x(
  moved: RouteMoved | undefined,
  change?: (f: Files) => void,
  symptoms: SymptomId[] = ["S-LAUNCH"],
): GroupOutput {
  const files = capture() as Files;
  (files["rule.json"] as Rec[]).push(ON_ORDERS);
  const lead = (files["workflow.json"] as Rec[]).find(
    (w) => w.sourceId === "0c000000-0000-7000-8000-000000000001",
  ) as Rec;
  lead.visibilityRuleId = ON_ORDERS.id;
  change?.(files);
  return runRouteChange5x({
    evidence: evidenceFrom(files),
    symptoms,
    query: "Create a lead",
    page: moved ? { routeMoved: moved } : {},
    now: 0,
  });
}

const spa = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);

describe("SPA5-01: rules on the address after in-page navigation (5.x)", () => {
  it("is a candidate naming the rule and the player's re-check triggers", () => {
    const out = run5x(["path", "hash"]);
    expect(spa(out, "SPA5-01")).toMatchObject({
      status: "unknown",
      group: "Rules",
      label:
        'The address changed after the page loaded, and 1 rule(s) of "Create a lead" read it',
    });
    const cause = out.causes[0];
    expect(cause?.kind).toBe("candidate");
    expect(cause?.summary).toContain("(path, hash) changed");
    expect(cause?.summary).toContain("re-checks only its widget restriction");
    expect(cause?.summary).toContain("no 5 s timer runs");
    expect(cause?.summary).toContain('"On orders"');
    expect(cause?.evidence).toContain(
      'rule (visibility) "On orders" reads page.path; here not decided',
    );
  });

  it("names the 5 s timer when some rule reads the date", () => {
    const out = run5x(["path"], (f) => {
      (f["rule.json"] as Rec[]).push({
        id: "01000000-0000-7000-8000-0000000000ab",
        name: "Office hours",
        definition: condition("dateTime", "hour"),
      });
    });
    expect(out.causes[0]?.summary).toContain(
      "every 5 s because a rule reads the date",
    );
  });

  it("says nothing when the address did not move, was not read, or no gate reads it", () => {
    expect(run5x([]).rows).toEqual([]);
    expect(run5x(undefined).rows).toEqual([]);
    expect(run5x(["path"], undefined, ["S-WIDGET"]).rows).toEqual([]);
    const notUrl = run5x(["path"], (f) => {
      const rule = (f["rule.json"] as Rec[]).find(
        (r) => r.id === ON_ORDERS.id,
      ) as Rec;
      rule.definition = condition("localStorage", "role");
    });
    expect(notUrl.rows).toEqual([]);
  });

  it("reads the workflow, its rules, segments and steps for the flow symptoms on 5.x only", () => {
    expect(routeChange5x.files("5.x", "S-STEP", { itemId: "w1" })).toEqual([
      "workflow.json",
      "rule.json",
      "segment.json",
      "workflow-w1.json",
    ]);
    expect(routeChange5x.files("5.x", "S-LIST", { itemId: "w1" })).toEqual([
      "workflow.json",
      "rule.json",
      "segment.json",
    ]);
    expect(routeChange5x.files("4.x", "S-STEP")).toEqual([]);
    expect(routeChange5x.files("5.x", "S-TOOLTIP")).toEqual([]);
  });
});

const fractions = (flowId: number, stepId: number) =>
  JSON.stringify({
    fractions: [
      { path: "playFlowState.currentFlowId", state: flowId },
      { path: "playFlowState.currentStepId", state: stepId },
    ],
  });

function run4x(
  query: string,
  page: { routeMoved?: RouteMoved; sessionFractions?: string | null },
  change?: (f: Files) => void,
  symptoms: SymptomId[] = ["S-STEP"],
): GroupOutput {
  const files = capture("content-4x") as Files;
  change?.(files);
  return runRouteChange4x({
    evidence: evidenceFrom(files),
    symptoms,
    query,
    page,
    now: 0,
  });
}

describe("SPA4-01: in-page navigation under a 4.x flow", () => {
  it("names a rule on the page address", () => {
    const out = run4x("Log a call", { routeMoved: ["path"] }, (f) => {
      (f["rules.json"] as Rec[])[0] = {
        ...(f["rules.json"] as Rec[])[0],
        rule: {
          expressions: { a: { name: "getPagePath", type: "function" } },
          ruleArray: ["a"],
        },
      };
    });
    expect(spa(out, "SPA4-01")).toMatchObject({
      status: "unknown",
      group: "Rules",
    });
    expect(out.causes[0]?.summary).toContain(
      'the rule(s) "FIXTURE sales role" keep the result for the earlier address',
    );
  });

  it("says a running flow keeps waiting for the step of the earlier screen", () => {
    const out = run4x(
      "Create a lead",
      { routeMoved: ["hash"], sessionFractions: fractions(18515, 2) },
      (f) => {
        f["form.json"] = [
          {
            id: 3101,
            name: "Account page",
            frameIdentificationType: 3,
            URI: "/accounts",
          },
        ];
        (f["flow-18515.json"] as Rec[])[0] = {
          ...(f["flow-18515.json"] as Rec[])[0],
          isMilestone: true,
          formId: 3101,
        };
      },
    );
    expect(spa(out, "SPA4-01")).toMatchObject({
      group: "Steps",
      label:
        'The address changed after the page loaded, while "Create a lead" runs at step 2',
    });
    const summary = out.causes[0]?.summary ?? "";
    expect(summary).toContain('"Account page" match the address by pattern');
    expect(summary).toContain("not reset on an address change");
    expect(summary).toContain("the run fails when its wait ends");
  });

  it("says nothing without a move, or when nothing of the flow reads the address", () => {
    expect(run4x("Log a call", { routeMoved: ["path"] }).rows).toEqual([]);
    expect(
      run4x("Create a lead", {
        routeMoved: [],
        sessionFractions: fractions(18515, 1),
      }).rows,
    ).toEqual([]);
    expect(
      run4x("Create a lead", {
        routeMoved: ["path"],
        sessionFractions: fractions(18516, 1),
      }).rows,
    ).toEqual([]);
    expect(
      run4x(
        "Create a lead",
        { routeMoved: ["path"], sessionFractions: fractions(18515, 1) },
        undefined,
        ["S-LIST"],
      ).rows,
    ).toEqual([]);
  });

  it("reads the flow, rules, pages and steps on 4.x only", () => {
    expect(routeChange4x.files("4.x", "S-LAUNCH", { itemId: "7" })).toEqual([
      "flow.json",
      "rules.json",
      "form.json",
      "flow-7.json",
    ]);
    expect(routeChange4x.files("4.x", "S-LIST", { itemId: "7" })).toEqual([
      "flow.json",
      "rules.json",
    ]);
    expect(routeChange4x.files("5.x", "S-LAUNCH")).toEqual([]);
  });
});
