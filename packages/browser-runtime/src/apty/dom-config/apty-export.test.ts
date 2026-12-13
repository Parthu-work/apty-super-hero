import { domConfigSchema } from "@apty/dom-snapshot";
import { describe, expect, it } from "vitest";
import { capture, page, profile, run, values } from "./__tests__/fixtures";
import {
  type AptyRuleNode,
  effectiveConfig,
  isExportedV2,
  PARTIAL_ROWS_FUNCTION,
  toAptyCondition,
  toAptyDomConfig,
  toAptyDomConfigV2,
  toRuleNode,
} from "./apty-export";
import { buildDomConfigReport } from "./build-report";
import { ruleMatches } from "./rule-match";
import type {
  DomConfigReport,
  RuleCondition,
  RuleVerificationStatus,
} from "./types";

/**
 * Apty's own reading of a stored tree (`rule-node-to-snippet.helpers.ts`):
 * `selection` tests the name; any other key tests that attribute's value;
 * Contains and Regex are unescaped regular expressions; In is a list.
 */
function aptyIgnores(node: AptyRuleNode, name: string, value: string): boolean {
  if (node.type === "group") {
    const results = node.children.map((child) =>
      aptyIgnores(child, name, value),
    );
    return node.operator === "OR"
      ? results.some(Boolean)
      : results.every(Boolean);
  }
  const key = node.left.key === "className" ? "class" : node.left.key;
  const nameOnly = key === "selection" || key === "name";
  const subject = nameOnly ? name : value;
  const literal = node.right.value;
  const test = (() => {
    switch (node.operator) {
      case "eq":
        return subject === literal;
      case "neq":
        return subject !== literal;
      case "contains":
        return new RegExp(literal as string).test(subject);
      case "notContains":
        return !new RegExp(literal as string).test(subject);
      case "regex":
        return new RegExp(literal as string).test(subject);
      case "in":
        return (literal as string[]).includes(subject);
      case "notIn":
        return !(literal as string[]).includes(subject);
    }
  })();
  return nameOnly ? test : name === key && test;
}

describe("toAptyCondition", () => {
  it("stores an Attribute Name row under `selection` and an Attribute Value row under its attribute", () => {
    expect(
      toAptyCondition({
        category: "Attribute Name",
        operator: "In",
        value: "width, height",
        items: ["width", "height"],
      }),
    ).toEqual({
      type: "condition",
      operator: "in",
      left: { kind: "var", source: "attribute", key: "selection" },
      right: { kind: "literal", value: ["width", "height"] },
    });
    expect(
      toAptyCondition({
        category: "Attribute Value",
        attribute: "id",
        operator: "Regex",
        value: "^ui-id-\\d+$",
      }).left.key,
    ).toBe("id");
  });

  it("refuses an Attribute Value row on `name` or `selection`, which 5.x would read as an attribute-name test", () => {
    for (const attribute of ["name", "selection"]) {
      expect(() =>
        toAptyCondition({
          category: "Attribute Value",
          attribute,
          operator: "Regex",
          value: "^j_idt\\d+$",
        }),
      ).toThrow(/attribute-name test/);
    }
  });

  it("writes nothing for no conditions and an OR group for several", () => {
    const one: RuleCondition = {
      category: "Attribute Name",
      operator: "Equals",
      value: "nowrap",
    };
    expect(toRuleNode([])).toBeNull();
    expect(toRuleNode([one])).toMatchObject({ type: "condition" });
    expect(toRuleNode([one, one])).toMatchObject({
      type: "group",
      operator: "OR",
    });
  });
});

describe("toAptyDomConfig", () => {
  const report = buildDomConfigReport(
    capture([
      page("p1", [
        run(
          "initial",
          profile({
            id: values(
              "ui-id-1",
              "ui-id-2",
              "win3-save-button",
              "win3-cancel-button",
              "home",
            ),
            href: values("/home?nocache=1729700000111"),
            class: values("row even", "row odd", "panel"),
            height: values("40"),
            name: values("j_idt12", "j_idt13", "email"),
          }),
        ),
        run(
          "after-reload",
          profile({
            id: values(
              "ui-id-3",
              "ui-id-4",
              "win7-save-button",
              "win7-cancel-button",
              "home",
            ),
            href: values("/home?nocache=1729700000222"),
            class: values("row even", "row odd", "panel"),
            height: values("40"),
            name: values("j_idt45", "j_idt46", "email"),
          }),
        ),
      ]),
    ]),
  );
  const config = toAptyDomConfig(report);

  it("ignores in Apty exactly the values the engine says its rules ignore", () => {
    const tree = toAptyDomConfig({
      ...report,
      rules: report.rules,
    }).ignoreElementSelectionConditions!;
    const samples: Array<[string, string]> = [
      ["id", "ui-id-9"],
      ["id", "home"],
      ["href", "/home?nocache=1"],
      ["href", "/home"],
      ["class", "row even"],
      ["class", "panel"],
      ["height", "40"],
      ["title", "Save"],
      ["name", "j_idt99"],
      ["name", "email"],
    ];
    for (const [name, value] of samples) {
      expect(aptyIgnores(tree, name, value)).toBe(
        report.rules.some((rule) => ruleMatches(rule, name, value)),
      );
    }
  });

  it("carries the partial selector rows, the priority and the measured settings", () => {
    expect(config.partialSelectorsConditions).toEqual([
      {
        type: "IF",
        category: "ATTRIBUTE",
        key: "id",
        relation: "pattern",
        value: ["^win\\d+(.+)$"],
      },
    ]);
    expect(config.attributePriority).toEqual(
      report.attributePriority.value.split(","),
    );
    expect(config.domDebounceTime).toBeNull();
    expect(config.ignoreDomChangeConditions).toBeNull();
  });

  it("leaves maxZIndex out: 5.x stores it but never reads it (D-DR6)", () => {
    expect(report.maxZIndex.value).toEqual(expect.any(Number));
    expect(Object.keys(config)).not.toContain("maxZIndex");
    expect(JSON.stringify(config)).not.toMatch(/maxZIndex/);
  });
});

const verified = (status: RuleVerificationStatus) => ({
  rescued: status === "rejected" ? 0 : 3,
  harmed: status === "accepted" ? 0 : 1,
  status,
  states: ["orders"],
});

describe("DOM Config v2 export", () => {
  const base = buildDomConfigReport(
    capture([
      page("p1", [
        run(
          "initial",
          profile({
            id: values(
              "ui-id-1",
              "win3-save-button",
              "win3-cancel-button",
              "home",
            ),
            class: values("row even", "panel"),
          }),
        ),
        run(
          "after-reload",
          profile({
            id: values(
              "ui-id-2",
              "win7-save-button",
              "win7-cancel-button",
              "home",
            ),
            class: values("row even", "panel"),
          }),
        ),
      ]),
    ]),
  );
  const idRule = (id: string, value: string) => ({
    ...base.rules[0]!,
    id,
    conditions: [
      {
        category: "Attribute Value" as const,
        attribute: "id",
        operator: "Regex" as const,
        value,
      },
    ],
  });
  const report: DomConfigReport = {
    ...base,
    rules: [
      { ...idRule("accepted", "^a-"), verification: verified("accepted") },
      { ...idRule("review", "^r-"), verification: verified("review") },
      { ...idRule("rejected", "^x-"), verification: verified("rejected") },
      idRule("unverified", "^u-"),
    ],
  };
  const exportedValues = (choices: Record<string, boolean>) =>
    toAptyDomConfigV2(report, choices).overrides
      .ignoreElementSelectionConditions;

  it("exports accepted rules by default and review or unverified ones only when ticked; rejected never", () => {
    expect(exportedValues({})).toMatchObject({ right: { value: "^a-" } });
    const ticked = exportedValues({
      review: true,
      unverified: true,
      rejected: true,
      accepted: false,
    });
    expect(ticked).toMatchObject({
      type: "group",
      children: [{ right: { value: "^r-" } }, { right: { value: "^u-" } }],
    });
    expect(
      isExportedV2(
        { id: "rejected", verification: verified("rejected") },
        { rejected: true },
      ),
    ).toBe(false);
  });

  it("keeps an unverified item out unless ticked, so a skipped verification exports nothing by itself", () => {
    expect(isExportedV2({ id: "u" }, {})).toBe(false);
    expect(isExportedV2({ id: "u" }, { u: true })).toBe(true);
  });

  it("lists as inexpressible what 5.x cannot read instead of exporting it", () => {
    const condition = (
      attribute: string,
      operator: "Equals" | "Not Equals" | "Regex",
    ) => ({
      category: "Attribute Value" as const,
      attribute,
      operator,
      value: "x",
    });
    const result = toAptyDomConfigV2(
      {
        ...report,
        rules: [
          {
            ...idRule("name-key", "^n-"),
            conditions: [condition("name", "Regex")],
            verification: verified("accepted"),
          },
        ],
        ignoreEvents: {
          ...report.ignoreEvents,
          value: [
            condition("id", "Regex"),
            condition("tag", "Equals"),
            condition("class", "Regex"),
            condition("id", "Not Equals"),
            condition("data-row", "Equals"),
          ],
        },
      },
      {},
    );
    expect(result.overrides.ignoreElementSelectionConditions).toBeNull();
    expect(result.overrides.ignoreDomChangeConditions).toMatchObject({
      children: [{ left: { key: "id" } }, { left: { key: "tag" } }],
    });
    expect(
      result.inexpressible.map((item) => [
        item.setting,
        item.condition.attribute,
      ]),
    ).toEqual([
      ["ignoreElementSelectionConditions", "name"],
      ["ignoreDomChangeConditions", "class"],
      ["ignoreDomChangeConditions", "id"],
      ["ignoreDomChangeConditions", "data-row"],
    ]);
    expect(result.inexpressible[1]!.reason).toMatch(/className/);
  });

  it("writes null or empty for what was not measured, and never maxZIndex", () => {
    const { overrides } = toAptyDomConfigV2(
      {
        ...report,
        attributePriority: { ...report.attributePriority, basis: "default" },
        shadowDom: { ...report.shadowDom, basis: "default" },
        debounce: { ...report.debounce, basis: "default" },
      },
      {},
    );
    expect(overrides.attributePriority).toEqual([]);
    expect(overrides.enableShadowDOMSupport).toBeNull();
    expect(overrides.domDebounceTime).toBeNull();
    expect(JSON.stringify(overrides)).not.toMatch(/maxZIndex/);
  });

  it("merges the overrides over the Baseline and warns when partial rows replace the Baseline's partial function", () => {
    const partial = {
      ...report,
      partialSelectors: report.partialSelectors.map((row) => ({
        ...row,
        verification: verified("accepted"),
      })),
    };
    const exported = toAptyDomConfigV2(partial, {});
    expect(exported.overrides.partialSelectorsConditions).toHaveLength(1);
    const tenant = domConfigSchema({
      attributePriority: ["data-qa"],
      partialSelectorsFunction: "return null;",
      domDebounceTime: 250,
    });
    const merged = effectiveConfig(
      { source: "tenant", schema: tenant },
      exported,
    );
    expect(merged.baseline).toBe("tenant");
    expect(merged.replacesBaselinePartial).toBe(true);
    expect(merged.effective.partialSelectorsFunction).toBe(
      PARTIAL_ROWS_FUNCTION,
    );
    expect(merged.effective.domDebounceTime).toBe(250);
    expect(JSON.stringify(merged)).not.toMatch(/maxZIndex/);
    expect(
      effectiveConfig(
        { source: "defaults", schema: domConfigSchema() },
        exported,
      ).replacesBaselinePartial,
    ).toBe(false);
  });

  it("leaves the flag-off export untouched by verification", () => {
    expect(toAptyDomConfig(report)).toEqual(
      toAptyDomConfig({
        ...report,
        rules: report.rules.map(({ verification: _, ...rule }) => rule),
      }),
    );
    expect(
      toAptyDomConfig(report).ignoreElementSelectionConditions,
    ).toMatchObject({ children: { length: 4 } });
  });
});
