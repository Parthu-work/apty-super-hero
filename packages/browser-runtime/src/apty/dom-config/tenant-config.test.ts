import { domConfigSchema } from "@apty/dom-snapshot";
import { describe, expect, it } from "vitest";
import {
  baselineConfig,
  parseTenantDomConfig,
  TENANT_CONFIG_MAX_CHARS,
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
  it("prefers the tenant config, then the preset priority, then 5.x defaults", () => {
    const tenant = domConfigSchema({ attributePriority: ["data-qa"] });
    expect(baselineConfig({ tenant, presetPriority: ["id"] })).toEqual({
      source: "tenant",
      schema: tenant,
    });
    expect(baselineConfig({ presetPriority: ["id", "name"] })).toMatchObject({
      source: "preset",
      schema: { attributePriority: ["id", "name"] },
    });
    expect(baselineConfig({ presetPriority: [] })).toEqual({
      source: "defaults",
      schema: domConfigSchema(),
    });
  });
});
