import { describe, expect, it } from "vitest";
import {
  type DomConfigSchema,
  domConfigSchema,
  type PartialSelectorCondition,
  type RuleNode,
} from "./dom-config-schema.js";
import { mergeDomConfig } from "./merge.js";

// Cases ported one for one from apty-dap
// `libs/shared/contracts/src/accounts/application-config/dom-config.merge.spec.ts`
// at 1461e102, cited as `spec:<line>`.

const rule = (key: string): RuleNode => ({
  type: "condition",
  operator: "regex",
  left: { kind: "var", source: "attribute", key },
  right: { kind: "literal", value: "\\d" },
});

const config = (overrides: Partial<DomConfigSchema> = {}) =>
  domConfigSchema(overrides);

describe("mergeDomConfig (dom-config.merge.spec.ts)", () => {
  const preset = config({
    attributePriority: ["data-automation-id", "id"],
    ignoreElementSelectionConditions: rule("className"),
    domDebounceTime: 300,
    maxZIndex: 2000,
    partialSelectorsFunction: "function (name, value) { return value; }",
    partialSelectorAttributes: ["id"],
    scopeRootSelectors: ["div.panel"],
    screenTokenFunction: "function (doc) { return null; }",
    ignoreSelectorIdFunction: "function (id) { return /^tab_\\d+$/.test(id); }",
    ignoreSelectorClassFunction:
      "function (name) { return /^is-/.test(name); }",
    frameSelectorTagOnly: true,
  });

  it("falls back to the preset for every key the application has not set (spec:49)", () => {
    expect(mergeDomConfig(preset, config())).toEqual(preset);
  });

  it("replaces the priority order rather than interleaving it (spec:55)", () => {
    const merged = mergeDomConfig(
      preset,
      config({ attributePriority: ["data-field"] }),
    );
    expect(merged.attributePriority).toEqual(["data-field"]);
  });

  it("keeps the preset order when the application supplies an empty one (spec:62)", () => {
    expect(
      mergeDomConfig(preset, config({ attributePriority: [] }))
        .attributePriority,
    ).toEqual(["data-automation-id", "id"]);
  });

  it("adds the application's ignore rules to the preset's instead of replacing them (spec:69)", () => {
    const merged = mergeDomConfig(
      preset,
      config({ ignoreElementSelectionConditions: rule("data-uid") }),
    );
    expect(merged.ignoreElementSelectionConditions).toEqual({
      type: "group",
      operator: "OR",
      children: [rule("className"), rule("data-uid")],
    });
  });

  it("collapses identical rule trees instead of doubling every condition (spec:80)", () => {
    const merged = mergeDomConfig(
      preset,
      config({ ignoreElementSelectionConditions: rule("className") }),
    );
    expect(merged.ignoreElementSelectionConditions).toEqual(rule("className"));
  });

  it("collapses trees that differ only in key order, as lodash isEqual does (merge.ts:72)", () => {
    const reordered = JSON.parse(
      '{"right":{"value":"\\\\d","kind":"literal"},"left":{"key":"className","source":"attribute","kind":"var"},"operator":"regex","type":"condition"}',
    ) as RuleNode;
    expect(
      mergeDomConfig(
        preset,
        config({ ignoreElementSelectionConditions: reordered }),
      ).ignoreElementSelectionConditions,
    ).toBe(reordered);
  });

  it('treats null as "not set" for the nullable numbers, including zero (spec:87)', () => {
    expect(
      mergeDomConfig(preset, config({ domDebounceTime: 50, maxZIndex: null })),
    ).toMatchObject({ domDebounceTime: 50, maxZIndex: 2000 });
    expect(
      mergeDomConfig(preset, config({ domDebounceTime: 0 })).domDebounceTime,
    ).toBe(0);
  });

  it("inherits shadow DOM support from the preset when the application has not set it (spec:96)", () => {
    expect(
      mergeDomConfig(config({ enableShadowDOMSupport: true }), config())
        .enableShadowDOMSupport,
    ).toBe(true);
  });

  it("lets the application turn shadow DOM support off even when the preset enables it (spec:100)", () => {
    const shadowPreset = config({ enableShadowDOMSupport: true });
    expect(
      mergeDomConfig(shadowPreset, config({ enableShadowDOMSupport: false }))
        .enableShadowDOMSupport,
    ).toBe(false);
    expect(
      mergeDomConfig(shadowPreset, config({ enableShadowDOMSupport: true }))
        .enableShadowDOMSupport,
    ).toBe(true);
  });

  it("is a no-op when the application still holds a full copy of the preset (spec:106)", () => {
    expect(mergeDomConfig(preset, preset)).toEqual(preset);
  });

  it("takes the whole partial-selector policy from one layer, never half of each (spec:112)", () => {
    const merged = mergeDomConfig(
      preset,
      config({
        partialSelectorsFunction:
          'function (name, value) { return value.split("-")[1]; }',
        partialSelectorAttributes: ["data-uid"],
      }),
    );
    expect(merged.partialSelectorsFunction).toEqual(
      'function (name, value) { return value.split("-")[1]; }',
    );
    expect(merged.partialSelectorAttributes).toEqual(["data-uid"]);
  });

  it("keeps the preset partial-selector policy when the application declares none (spec:124)", () => {
    const merged = mergeDomConfig(
      preset,
      config({ partialSelectorAttributes: [] }),
    );
    expect(merged.partialSelectorsFunction).toEqual(
      preset.partialSelectorsFunction,
    );
    expect(merged.partialSelectorAttributes).toEqual(["id"]);
  });

  it("takes the rows from whichever layer supplied the function, and falls back to the preset when rows are cleared (spec:131)", () => {
    const rows: PartialSelectorCondition[] = [
      {
        type: "IF",
        category: "ATTRIBUTE",
        key: "src",
        relation: "pattern",
        value: ["frame=\\w+"],
      },
    ];
    const authored = mergeDomConfig(
      preset,
      config({
        partialSelectorsFunction: "function (name, value) { return value; }",
        partialSelectorAttributes: ["src"],
        partialSelectorsConditions: rows,
      }),
    );
    expect(authored.partialSelectorsConditions).toEqual(rows);
    expect(authored.partialSelectorAttributes).toEqual(["src"]);

    const cleared = mergeDomConfig(preset, config());
    expect(cleared.partialSelectorsFunction).toEqual(
      preset.partialSelectorsFunction,
    );
    expect(cleared.partialSelectorAttributes).toEqual(["id"]);
    expect(cleared.partialSelectorsConditions).toEqual([]);
  });

  it("layers the scope policy the same way (spec:152)", () => {
    expect(mergeDomConfig(preset, config()).scopeRootSelectors).toEqual([
      "div.panel",
    ]);
    expect(
      mergeDomConfig(preset, config({ scopeRootSelectors: ["div.tab"] }))
        .scopeRootSelectors,
    ).toEqual(["div.tab"]);
    expect(
      mergeDomConfig(
        preset,
        config({ screenTokenFunction: 'function () { return "x"; }' }),
      ).screenTokenFunction,
    ).toEqual('function () { return "x"; }');
  });

  it("lets the preset turn tag-only frame identification on (spec:160)", () => {
    expect(
      mergeDomConfig(preset, config({ frameSelectorTagOnly: false }))
        .frameSelectorTagOnly,
    ).toBe(true);
    expect(
      mergeDomConfig(config(), config({ frameSelectorTagOnly: true }))
        .frameSelectorTagOnly,
    ).toBe(true);
    expect(mergeDomConfig(config(), config()).frameSelectorTagOnly).toBe(false);
  });
});
