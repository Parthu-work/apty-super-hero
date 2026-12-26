import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom, snippet4x } from "./diagnosis-test-utils";
import type { Rec } from "./pack-kit";
import {
  type RouteMoved,
  type RoutePage4x,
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
  (files["rule.json"] as Rec[]).push(structuredClone(ON_ORDERS));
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

  it("raises a row only when a part the rule reads moved", () => {
    const keyed = (key: string) => (f: Files) => {
      const rule = (f["rule.json"] as Rec[]).find(
        (r) => r.id === ON_ORDERS.id,
      ) as Rec;
      rule.definition = condition("page", key);
    };
    expect(run5x(["hash"]).rows).toEqual([]);
    expect(run5x(["path"], keyed("hash")).rows).toEqual([]);
    expect(run5x(["hash"], keyed("params.tab")).rows).toEqual([]);
    expect(
      spa(run5x(["search"], keyed("params.tab")), "SPA5-01"),
    ).toBeDefined();
    expect(spa(run5x(["hash"], keyed("url")), "SPA5-01")).toBeDefined();
    expect(run5x(["search", "hash"]).rows).toEqual([]);
  });

  it("reads the item, its rules and segments, and a run's steps, on 5.x only", () => {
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
    expect(routeChange5x.files("5.x", "S-TOOLTIP")).toEqual([
      "tooltip.json",
      "rule.json",
      "segment.json",
    ]);
    expect(routeChange5x.files("5.x", "S-WIDGET")).toEqual([]);
  });
});

describe("SPA5-01, SPA4-01: tooltips, launchers, announcements and validations", () => {
  const kinds: Array<[SymptomId, string]> = [
    ["S-TOOLTIP", "tooltip"],
    ["S-LAUNCHER", "launcher"],
    ["S-ANNOUNCE", "announcement"],
    ["S-VALIDATION", "validation"],
  ];

  it.each(
    kinds,
  )("5.x %s: its rule on the address may be stale", (symptom, kind) => {
    const files = capture() as Files;
    (files["rule.json"] as Rec[]).push(structuredClone(ON_ORDERS));
    const [item] = files[`${kind}.json`] as Rec[];
    if (!item) throw new Error("no fixture item");
    item.visibilityRuleId = ON_ORDERS.id;
    const at = (routeMoved: RouteMoved) =>
      runRouteChange5x({
        evidence: evidenceFrom(files),
        symptoms: [symptom],
        query: String(item.sourceId),
        page: { routeMoved },
        now: 0,
      });
    expect(spa(at(["path"]), "SPA5-01")).toMatchObject({
      status: "unknown",
      label: expect.stringContaining("1 rule(s) of"),
    });
    expect(at(["hash"]).rows).toEqual([]);
  });

  it.each(
    kinds,
  )("4.x %s: the release decides the rule, never the URI page", (symptom, kind) => {
    const on = (release: string, change: Rec) => {
      const files = capture("content-4x") as Files;
      files[`${kind}.json`] = [{ id: 1, name: "Help", ...change }];
      files["form.json"] = [
        { id: 3, name: "Orders page", frameIdentificationType: 3 },
      ];
      files["rules.json"] = [
        {
          id: 9,
          name: "On orders",
          rule: { ruleArray: [{ name: "getPagePath" }] },
        },
      ];
      return spa(
        runRouteChange4x({
          evidence: evidenceFrom(files),
          symptoms: [symptom],
          query: "Help",
          page: { routeMoved: ["path"], snippet: snippet4x(release) },
          now: 0,
        }),
        "SPA4-01",
      );
    };
    const ruled = { attachedRule: { id: 9 } };
    expect(on("4.29.4", ruled)?.reason).toContain(
      'rule(s) "On orders" keep the result',
    );
    expect(on("4.29.16", ruled)).toBeUndefined();
    expect(on("4.29.16", { ...ruled, formId: 3 })?.reason).toContain(
      'Its page "Orders page" matches the address by pattern',
    );
    expect(on("4.29.16", { formId: 4 })).toBeUndefined();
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
  page: RoutePage4x,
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
  const reading = (name: string) => (f: Files) => {
    (f["rules.json"] as Rec[])[0] = {
      ...(f["rules.json"] as Rec[])[0],
      rule: {
        expressions: { a: { name, type: "function" } },
        ruleArray: ["a"],
      },
    };
  };

  it("names a rule on the page address", () => {
    const out = run4x(
      "Log a call",
      { routeMoved: ["path"] },
      reading("getPagePath"),
    );
    expect(spa(out, "SPA4-01")).toMatchObject({
      status: "unknown",
      group: "Rules",
    });
    expect(out.causes[0]?.summary).toContain(
      'the rule(s) "FIXTURE sales role" keep the result for the earlier address',
    );
  });

  it.each([
    ["4.29.4", "Until then the rule(s)"],
    ["4.29.6", "Until then the rule(s)"],
    ["4.29.16", undefined],
    ["4.29.17", undefined],
    ["4.30.0", "from then on they run again on an address change"],
  ])("on Client %s, re-running rules on an address change decides the rule part: %s", (release, words) => {
    const out = run4x(
      "Log a call",
      { routeMoved: ["path"], snippet: snippet4x(release) },
      reading("getPagePath"),
    );
    const reason = spa(out, "SPA4-01")?.reason;
    if (words) expect(reason).toContain(words);
    else expect(reason).toBeUndefined();
  });

  it("on 4.29.14 and later still says the running step is not reset", () => {
    const reason = spa(
      run4x("Create a lead", {
        routeMoved: ["path"],
        sessionFractions: fractions(18515, 2),
        elements: { "2": "absent" },
        snippet: snippet4x("4.29.17"),
      }),
      "SPA4-01",
    )?.reason;
    expect(reason).toContain("runs its rules again on an address change");
    expect(reason).toContain("not reset on an address change");
  });

  it("raises a rule only when a part its page function reads moved", () => {
    const call = (moved: RouteMoved, name: string) =>
      run4x("Log a call", { routeMoved: moved }, reading(name)).rows;
    expect(call(["hash"], "getPagePath")).toEqual([]);
    expect(call(["hash"], "getPageParameters")).toEqual([]);
    expect(call(["path"], "getPageHash")).toEqual([]);
    expect(call(["search"], "getPageParameters")).toHaveLength(1);
    expect(call(["hash"], "getPageURL")).toHaveLength(1);
  });

  it("makes no earlier-screen claim when the running step's element is on this page", () => {
    const page = (state: "present" | "absent"): RoutePage4x => ({
      routeMoved: ["path"],
      sessionFractions: fractions(18515, 2),
      elements: { "2": state },
    });
    expect(run4x("Create a lead", page("present")).rows).toEqual([]);
    const absent = run4x("Create a lead", page("absent"));
    expect(spa(absent, "SPA4-01")?.group).toBe("Steps");
    expect(absent.causes[0]?.summary).toContain(
      "step 2's element is not on this page. If step 2 belongs to the earlier screen",
    );
    const floating = run4x("Create a lead", page("absent"), (f) => {
      (f["flow-18515.json"] as Rec[])[1] = {
        ...(f["flow-18515.json"] as Rec[])[1],
        stepType: "Floating",
      };
    });
    expect(floating.rows).toEqual([]);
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
    expect(summary).toContain(
      "could not tell whether step 2's element is on this page. If step 2 belongs to the earlier screen",
    );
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
