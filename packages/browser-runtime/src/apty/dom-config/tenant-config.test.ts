import { compileDomConfig, domConfigSchema } from "@apty/dom-snapshot";
import { describe, expect, it } from "vitest";
import { APPLICATION_PRESETS } from "./application-presets";
import {
  applicationPreset,
  baselineConfig,
  parseTenantDomConfig,
  presetConfig,
  TENANT_CONFIG_MAX_CHARS,
  uninterpretedBaselineFields,
} from "./tenant-config";

const idRule = {
  type: "condition",
  operator: "regex",
  left: { kind: "var", source: "attribute", key: "id" },
  right: { kind: "literal", value: "^ui-id-\\d+$" },
};

describe("parseTenantDomConfig", () => {
  it("reads a domConfig object or an application configuration that holds one", () => {
    const domConfig = {
      attributePriority: ["data-qa", "id"],
      ignoreElementSelectionConditions: {
        type: "group",
        operator: "OR",
        children: [idRule],
      },
      partialSelectorsFunction: "return null;",
      partialSelectorsConditions: [
        {
          type: "IF",
          category: "ATTRIBUTE",
          key: "id",
          relation: "pattern",
          value: ["^win\\d+(.+)$"],
        },
      ],
      domDebounceTime: 300,
      maxZIndex: 2147483647,
      unknownField: "dropped",
    };
    const direct = parseTenantDomConfig(JSON.stringify(domConfig));
    const wrapped = parseTenantDomConfig(
      JSON.stringify({ name: "Acme", domConfig }),
    );
    expect(direct).toEqual(wrapped);
    expect(direct).toMatchObject({
      ok: true,
      config: {
        attributePriority: ["data-qa", "id"],
        domDebounceTime: 300,
        enableShadowDOMSupport: domConfigSchema().enableShadowDOMSupport,
      },
    });
    expect(direct.ok && "unknownField" in direct.config).toBe(false);
  });

  it.each([
    ["not json", "{", "not JSON"],
    ["an array", "[]", "JSON object"],
    ["a bad list", '{"attributePriority":"id"}', "attributePriority"],
    ["a bad number", '{"domDebounceTime":"fast"}', "domDebounceTime"],
    [
      "a malformed rule tree",
      JSON.stringify({
        ignoreDomChangeConditions: {
          type: "group",
          operator: "XOR",
          children: [],
        },
      }),
      "ignoreDomChangeConditions",
    ],
    [
      "a partial row with another relation",
      JSON.stringify({
        partialSelectorsConditions: [
          {
            type: "IF",
            category: "ATTRIBUTE",
            key: "id",
            relation: "eq",
            value: ["x"],
          },
        ],
      }),
      "partialSelectorsConditions",
    ],
  ])("refuses %s and names the field, never the input", (_, text, message) => {
    const result = parseTenantDomConfig(text);
    expect(result).toMatchObject({ ok: false });
    expect(!result.ok && result.error).toContain(message);
    expect(!result.ok && result.error).not.toContain("fast");
  });

  it("refuses a rule tree nested beyond any real config", () => {
    let node: unknown = idRule;
    for (let i = 0; i < 40; i++) {
      node = { type: "group", operator: "AND", children: [node] };
    }
    expect(
      parseTenantDomConfig(
        JSON.stringify({ ignoreElementSelectionConditions: node }),
      ),
    ).toMatchObject({ ok: false });
  });

  it("refuses an oversized paste before parsing it", () => {
    expect(
      parseTenantDomConfig(" ".repeat(TENANT_CONFIG_MAX_CHARS + 1)),
    ).toEqual({ ok: false, error: "The pasted config is too large." });
  });
});

describe("baselineConfig", () => {
  it("is 5.x's defaults with neither a tenant config nor an application type", () => {
    expect(baselineConfig({})).toEqual({
      source: "defaults",
      schema: domConfigSchema(),
    });
    expect(baselineConfig({ applicationType: "DYNAMICS365" })).toEqual({
      source: "defaults",
      schema: domConfigSchema(),
    });
  });

  it("is the whole preset of the application type, ignore rules included", () => {
    const baseline = baselineConfig({ applicationType: "WORKDAY" });
    expect(baseline).toMatchObject({
      source: "preset",
      applicationType: "WORKDAY",
      schema: {
        attributePriority: ["data-automation-id", "id", "href"],
        enableShadowDOMSupport: false,
      },
    });
    expect(
      JSON.stringify(baseline.schema.ignoreElementSelectionConditions),
    ).toContain("data-automation-id");
  });

  it("merges the tenant config over the preset, as APP_DATA is published", () => {
    const tenant = domConfigSchema({
      attributePriority: ["data-qa"],
      ignoreElementSelectionConditions: {
        type: "condition",
        operator: "eq",
        left: { kind: "var", source: "attribute", key: "id" },
        right: { kind: "literal", value: "tmp" },
      },
    });
    const baseline = baselineConfig({ tenant, applicationType: "SALESFORCE" });
    expect(baseline.source).toBe("preset+tenant");
    expect(baseline.schema.attributePriority).toEqual(["data-qa"]);
    expect(baseline.schema.ignoreElementSelectionConditions).toMatchObject({
      type: "group",
      operator: "OR",
      children: [
        presetConfig("SALESFORCE").ignoreElementSelectionConditions,
        tenant.ignoreElementSelectionConditions,
      ],
    });
    expect(baselineConfig({ tenant, applicationType: null })).toEqual({
      source: "tenant",
      schema: tenant,
    });
  });

  it("changes nothing when the tenant config was already published with the preset", () => {
    const published = baselineConfig({
      tenant: domConfigSchema({ attributePriority: ["data-qa"] }),
      applicationType: "ORACLE",
    }).schema;
    const again = baselineConfig({
      tenant: published,
      applicationType: "ORACLE",
    }).schema;
    const decisions = (schema: typeof published) => {
      const { desConfig } = compileDomConfig(schema);
      return [
        ["id", "j_id0:12"],
        ["id", "save"],
        ["class", "slds-button"],
        ["data-ptkey", "a:b"],
        ["name", "q"],
      ].map(([name, value]) => desConfig.ignore.attribute?.(name!, value));
    };
    expect(again.attributePriority).toEqual(published.attributePriority);
    expect(decisions(again)).toEqual(decisions(published));
  });
});

describe("application presets", () => {
  it("holds every seeded type once, and none the migrations never inserted", () => {
    const codes = APPLICATION_PRESETS.map((p) => p.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toEqual(
      expect.arrayContaining(["GENERIC", "SALESFORCE", "ORACLE", "WORKDAY"]),
    );
    expect(codes).not.toContain("DYNAMICS365");
    expect(codes).not.toContain("SERVICE_NOW");
    expect(applicationPreset("INFOR_M3")?.name).toBe("Infor M3");
  });

  it("parses every preset as a tenant config would be", () => {
    for (const preset of APPLICATION_PRESETS) {
      expect(
        parseTenantDomConfig(JSON.stringify(preset.domConfig)),
        preset.code,
      ).toMatchObject({ ok: true });
    }
  });

  it("names the preset functions the Agent does not run", () => {
    expect(uninterpretedBaselineFields(presetConfig("GENERIC"))).toEqual([]);
    expect(uninterpretedBaselineFields(presetConfig("INFOR_CSI"))).toEqual([
      "ignoreSelectorClassFunction",
    ]);
  });
});
