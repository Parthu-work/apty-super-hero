import { describe, expect, it } from "vitest";
import { captureSelector } from "../apty-selector.js";
import { DEFAULT_PRIORITY } from "../health-attribute-classification.js";
import {
  compileDomConfig,
  compileIgnoreRules,
  compilePartialSelectorRows,
} from "./config-compiler.js";
import {
  domConfigSchema,
  type PartialSelectorCondition,
  type RuleNode,
} from "./dom-config-schema.js";

// Cases ported from apty-dap `libs/client/tool-items-schema/src/helpers/rule-node-to-snippet.helpers.spec.ts`
// at 1461e102 (cited as `spec:<line>`): the snippet each case pins is read
// as behaviour, which attribute name/value pairs the function ignores.

const condition = (
  key: unknown,
  operator: string,
  value: unknown,
  source = "attribute",
): RuleNode =>
  ({
    type: "condition",
    operator,
    left: { kind: "var", source, key },
    right: { kind: "literal", value },
  }) as RuleNode;

const group = (operator: "AND" | "OR", ...children: RuleNode[]): RuleNode => ({
  type: "group",
  operator,
  children,
});

function ignoreOf(node: RuleNode | null | undefined) {
  const compiled = compileIgnoreRules(node);
  if (compiled.status !== "compiled") {
    throw new Error(`expected a compiled function, got ${compiled.status}`);
  }
  return compiled.ignore;
}

describe("compileIgnoreRules (rule-node-to-snippet.helpers.spec.ts)", () => {
  it.each([null, undefined])("returns no function for %s (spec:27)", (node) => {
    expect(compileIgnoreRules(node)).toEqual({ status: "none" });
  });

  it("emits only an attribute ignore, never id or class token ignores (spec:35)", () => {
    const { desConfig } = compileDomConfig(
      domConfigSchema({
        ignoreElementSelectionConditions: condition("id", "eq", "main"),
      }),
    );
    expect(Object.keys(desConfig.ignore)).toEqual(["attribute"]);
    expect(desConfig.ignore.attribute!("id", "main")).toBe(true);
  });

  describe("attribute name and value checks (spec:44)", () => {
    it.each<[string, unknown, Array<[string, string, boolean]>]>([
      [
        "eq",
        "main",
        [
          ["id", "main", true],
          ["id", "mainx", false],
          ["class", "main", false],
        ],
      ],
      [
        "neq",
        "main",
        [
          ["id", "other", true],
          ["id", "main", false],
          ["title", "other", false],
        ],
      ],
      [
        "contains",
        "a/b",
        [
          ["id", "xa/by", true],
          ["id", "ab", false],
        ],
      ],
      [
        "notContains",
        "a/b",
        [
          ["id", "ab", true],
          ["id", "a/b", false],
        ],
      ],
      [
        "regex",
        "^x/\\d+$",
        [
          ["id", "x/12", true],
          ["id", "x/1a", false],
        ],
      ],
      [
        "startsWith",
        "pre",
        [
          ["id", "prefix", true],
          ["id", "apre", false],
        ],
      ],
      [
        "endsWith",
        "post",
        [
          ["id", "lamppost", true],
          ["id", "poster", false],
        ],
      ],
      [
        "in",
        ["a", "b"],
        [
          ["id", "b", true],
          ["id", "c", false],
          ["title", "a", false],
        ],
      ],
      [
        "notIn",
        ["a", "b"],
        [
          ["id", "c", true],
          ["id", "a", false],
          ["title", "c", false],
        ],
      ],
    ])("%s %j (spec:45-57)", (operator, value, cases) => {
      const ignore = ignoreOf(condition("id", operator, value));
      for (const [name, attributeValue, ignored] of cases) {
        expect(ignore(name, attributeValue), `${name}=${attributeValue}`).toBe(
          ignored,
        );
      }
    });

    it("keeps regex metacharacters live in Contains: `.` matches any character (spec:48, snippet :30)", () => {
      const ignore = ignoreOf(condition("id", "contains", "a.b"));
      expect(ignore("id", "axb")).toBe(true);
    });

    it("compiles Contains and Regex without flags (snippet :30)", () => {
      expect(ignoreOf(condition("id", "contains", "Main"))("id", "main")).toBe(
        false,
      );
    });

    it("maps className to the class attribute and tests the whole class string (spec:59)", () => {
      const ignore = ignoreOf(condition("className", "eq", "btn"));
      expect(ignore("class", "btn")).toBe(true);
      expect(ignore("class", "btn active")).toBe(false);
      expect(ignore("className", "btn")).toBe(false);
    });

    it("uses any other key as the attribute name (spec:65)", () => {
      const ignore = ignoreOf(condition("data-test", "eq", "x"));
      expect(ignore("data-test", "x")).toBe(true);
      expect(ignore("id", "x")).toBe(false);
    });

    it("escapes single quotes in the attribute name and value but not in patterns (spec:71)", () => {
      expect(ignoreOf(condition("o'k", "eq", "it's"))("o'k", "it's")).toBe(
        true,
      );
      expect(ignoreOf(condition("id", "contains", "it's"))("id", "it's")).toBe(
        true,
      );
    });

    it("compares a non-string attribute key loosely (spec:80)", () => {
      const ignore = ignoreOf(condition(7, "eq", "x"));
      expect(ignore("7", "x")).toBe(true);
      expect(ignore("07", "x")).toBe(true);
      expect(ignore("id", "x")).toBe(false);
    });

    it.each<[string, unknown, Array<[string, boolean]>]>([
      [
        "eq",
        42,
        [
          ["42", true],
          ["042", true],
          ["42a", false],
        ],
      ],
      [
        "neq",
        true,
        [
          ["1", false],
          ["true", true],
        ],
      ],
      [
        "startsWith",
        1,
        [
          ["123", true],
          ["21", false],
        ],
      ],
      [
        "contains",
        42,
        [
          ["x42", true],
          ["4", false],
        ],
      ],
      [
        "notContains",
        false,
        [
          ["x", true],
          ["isfalse", false],
        ],
      ],
      [
        "regex",
        7,
        [
          ["a7", true],
          ["a", false],
        ],
      ],
      [
        "in",
        ["it's", 1, true, null],
        [
          ["it's", true],
          ["01", true],
          ["true", false],
          ["null", false],
        ],
      ],
      [
        "notIn",
        ["it's", 2],
        [
          ["x", true],
          ["2.0", false],
          ["it's", false],
        ],
      ],
    ])("%s with %j compares non-string values as JavaScript's == does (spec:86-101)", (operator, value, cases) => {
      const ignore = ignoreOf(condition("id", operator, value));
      for (const [attributeValue, ignored] of cases) {
        expect(ignore("id", attributeValue), attributeValue).toBe(ignored);
      }
    });

    it("compares a Date value as its ISO string (spec:103)", () => {
      const ignore = ignoreOf(
        condition("id", "eq", new Date("2024-01-02T03:04:05.000Z")),
      );
      expect(ignore("id", "2024-01-02T03:04:05.000Z")).toBe(true);
    });
  });

  describe("attribute name only checks (spec:110)", () => {
    it.each<[string, unknown, Array<[string, boolean]>]>([
      [
        "eq",
        "title",
        [
          ["title", true],
          ["id", false],
        ],
      ],
      [
        "neq",
        "title",
        [
          ["id", true],
          ["title", false],
        ],
      ],
      [
        "contains",
        "a/b",
        [
          ["xa/b", true],
          ["ab", false],
        ],
      ],
      [
        "notContains",
        "a/b",
        [
          ["ab", true],
          ["a/b", false],
        ],
      ],
      [
        "regex",
        "^data-/",
        [
          ["data-/x", true],
          ["data-x", false],
        ],
      ],
      [
        "startsWith",
        "data-",
        [
          ["data-id", true],
          ["id", false],
        ],
      ],
      [
        "endsWith",
        "-id",
        [
          ["data-id", true],
          ["id", false],
        ],
      ],
      [
        "in",
        ["title", "o'k", 3],
        [
          ["o'k", true],
          ["3", true],
          ["x", false],
        ],
      ],
      [
        "notIn",
        ["title", false],
        [
          ["x", true],
          ["0", false],
          ["title", false],
        ],
      ],
      [
        "eq",
        5,
        [
          ["5", true],
          ["6", false],
        ],
      ],
      [
        "contains",
        5,
        [
          ["a5", true],
          ["a", false],
        ],
      ],
    ])("selection %s %j tests the attribute name, whatever the value (spec:111-125)", (operator, value, cases) => {
      const ignore = ignoreOf(condition("selection", operator, value));
      for (const [name, ignored] of cases) {
        expect(ignore(name, "any value"), name).toBe(ignored);
      }
    });

    it("treats the name key like the selection key, so a rule on the value of `name` cannot be written (spec:127, snippet :115)", () => {
      const ignore = ignoreOf(condition("name", "eq", "title"));
      expect(ignore("title", "x")).toBe(true);
      expect(ignore("name", "title")).toBe(false);
    });
  });

  describe("conditions that produce no code (spec:132)", () => {
    it.each<[string, RuleNode]>([
      ["an unsupported operator", condition("id", "gt", 3)],
      [
        "a predicate operator",
        { ...condition("id", "isEmpty", "x"), right: null } as RuleNode,
      ],
      [
        "a variable right operand",
        {
          ...condition("id", "eq", "x"),
          right: { kind: "var", source: "page", key: "url" },
        } as RuleNode,
      ],
      ["a null value", condition("id", "eq", null)],
      ["a list for a non-list operator", condition("id", "eq", ["a"])],
      ["a scalar for in", condition("id", "in", "a")],
      ["a scalar for notIn", condition("id", "notIn", "a")],
      [
        "a Date for in",
        condition("id", "in", new Date("2024-01-02T03:04:05.000Z")),
      ],
      ["an empty list for in", condition("id", "in", [])],
      ["an empty list for notIn", condition("selection", "notIn", [])],
      ["a non-attribute source", condition("url", "eq", "x", "page")],
      ["an empty group", group("AND")],
      [
        "a group of conditions that produce no code",
        group(
          "OR",
          condition("id", "gt", 1),
          condition("url", "eq", "x", "page"),
        ),
      ],
    ])("returns no function for %s (spec:133-155)", (_, node) => {
      expect(compileIgnoreRules(node)).toEqual({ status: "none" });
    });
  });

  describe("groups (spec:158)", () => {
    const idIsA = condition("id", "eq", "a");
    const idIsB = condition("id", "eq", "b");
    const titleName = condition("selection", "eq", "title");

    it("splits an OR group into else-if branches (spec:166)", () => {
      const compiled = compileIgnoreRules(group("OR", idIsA, idIsB, titleName));
      expect(compiled).toMatchObject({ status: "compiled", branches: 3 });
      const ignore = ignoreOf(group("OR", idIsA, idIsB, titleName));
      expect(ignore("id", "b")).toBe(true);
      expect(ignore("title", "z")).toBe(true);
      expect(ignore("id", "c")).toBe(false);
    });

    it("keeps the first occurrence of duplicate OR branches (spec:170)", () => {
      expect(
        compileIgnoreRules(
          group("OR", idIsA, idIsB, condition("id", "eq", "a")),
        ),
      ).toMatchObject({ branches: 2 });
    });

    it("combines an AND group into one condition (spec:174)", () => {
      const ignore = ignoreOf(group("AND", idIsA, titleName));
      expect(ignore("id", "a")).toBe(false);
      expect(compileIgnoreRules(group("AND", idIsA, titleName))).toMatchObject({
        branches: 1,
      });
    });

    it("uses the only child of an AND group unwrapped (spec:178)", () => {
      expect(ignoreOf(group("AND", idIsA))("id", "a")).toBe(true);
    });

    it("skips children that produce no code, even inside an AND (spec:182)", () => {
      const and = ignoreOf(
        group("AND", condition("id", "gt", 1), idIsA, group("OR")),
      );
      expect(and("id", "a")).toBe(true);
      const or = ignoreOf(
        group("OR", condition("url", "eq", "x", "page"), idIsB),
      );
      expect(or("id", "b")).toBe(true);
    });

    it("flattens nested OR groups into one branch list (spec:187)", () => {
      const node = group("OR", idIsA, group("OR", idIsB, titleName));
      expect(compileIgnoreRules(node)).toMatchObject({ branches: 3 });
      expect(ignoreOf(node)("title", "")).toBe(true);
    });

    it("keeps an AND group nested in an OR as one branch (spec:191)", () => {
      const node = group("OR", group("AND", idIsA, titleName), idIsB);
      expect(compileIgnoreRules(node)).toMatchObject({ branches: 2 });
      expect(ignoreOf(node)("id", "a")).toBe(false);
      expect(ignoreOf(node)("id", "b")).toBe(true);
    });

    it("wraps a nested AND group as one operand of the outer AND (spec:197)", () => {
      const node = group("AND", group("AND", idIsA, idIsB), titleName);
      expect(ignoreOf(node)("id", "a")).toBe(false);
    });

    it("joins the branches of an OR group nested in an AND with && (spec:203, pinned 5.x quirk)", () => {
      const node = group("AND", group("OR", idIsA, idIsB), titleName);
      expect(ignoreOf(node)("id", "a")).toBe(false);
      expect(ignoreOf(node)("title", "a")).toBe(false);
    });

    it("uses a multi-branch OR as the only operand of an AND joined with && (spec:210)", () => {
      const ignore = ignoreOf(group("AND", group("OR", idIsA, idIsB)));
      expect(ignore("id", "a")).toBe(false);
      expect(ignore("id", "b")).toBe(false);
    });
  });

  describe("source 5.x cannot revive (snippet :11-12, :30)", () => {
    it.each<[string, RuleNode]>([
      [
        "an empty pattern, which reads as a comment",
        condition("id", "contains", ""),
      ],
      ["a pattern starting with *", condition("id", "regex", "*x")],
      ["a backslash before a slash", condition("id", "regex", "a\\/b")],
      ["a raw newline in a value", condition("id", "eq", "a\nb")],
      ["a trailing backslash in a value", condition("id", "eq", "a\\")],
      ["an unclosed character class", condition("id", "regex", "[a")],
      ["a pattern that does not compile", condition("id", "regex", "(")],
    ])("reports %s as not parsing", (_, node) => {
      expect(compileIgnoreRules(node)).toMatchObject({
        status: "does-not-parse",
      });
    });

    it("names the first condition whose code does not parse, as stored", () => {
      const result = compileIgnoreRules(
        group(
          "OR",
          condition("id", "regex", "^ok$"),
          condition("className", "contains", "["),
          condition("id", "regex", "("),
        ),
      );
      expect(result).toEqual({
        status: "does-not-parse",
        broken: { key: "className", operator: "contains", value: "[" },
      });
      expect(
        compileDomConfig(
          domConfigSchema({
            ignoreElementSelectionConditions: condition("id", "regex", "("),
          }),
        ).issues,
      ).toContainEqual({
        code: "ignore-rules-do-not-parse",
        field: "ignoreElementSelectionConditions",
        condition: { key: "id", operator: "regex", value: "(" },
      });
    });

    it("reads a quoted value as a JavaScript string literal, so its escapes apply (snippet :11-12)", () => {
      const ignore = ignoreOf(condition("id", "eq", "a\\tb\\x41\\101\\q"));
      expect(ignore("id", "a\tbAAq")).toBe(true);
      expect(ignore("id", "a\\tb\\x41\\101\\q")).toBe(false);
    });

    it("lets a slash inside a character class through, escaped like any other (snippet :30)", () => {
      expect(ignoreOf(condition("id", "regex", "^[/]x$"))("id", "/x")).toBe(
        true,
      );
    });
  });
});

describe("compilePartialSelectorRows (partial-selector-conditions.spec.ts)", () => {
  const row = (key: string, pattern: string): PartialSelectorCondition => ({
    type: "OR_IF",
    category: "ATTRIBUTE",
    key,
    relation: "pattern",
    value: [pattern],
  });

  it("keeps capture group 1 when it participated, otherwise the whole match (spec:34)", () => {
    const partials = compilePartialSelectorRows([
      row("id", "frame_(\\w+)_main"),
      row("src", "search=[a-zA-Z0-9]+"),
    ]);
    expect(partials.id!("id", "frame_orders_main")).toBe("orders");
    expect(partials.src!("src", "/app?search=abc123&t=99")).toBe(
      "search=abc123",
    );
  });

  it("falls back to the whole match when group 1 did not take part, but keeps an empty group 1 (spec:44)", () => {
    expect(
      compilePartialSelectorRows([row("id", "x(y)?z|(q)")]).id!("id", "axz"),
    ).toBe("xz");
    expect(
      compilePartialSelectorRows([row("id", "a()b")]).id!("id", "ab"),
    ).toBe("");
  });

  it("tries one attribute's patterns in order and returns the first match (spec:53)", () => {
    const partials = compilePartialSelectorRows([
      row("id", "staging-id-[0-9]+"),
      row("id", "test-id"),
    ]);
    expect(partials.id!("id", "x-staging-id-42-test-id")).toBe("staging-id-42");
    expect(partials.id!("id", "only-test-id-here")).toBe("test-id");
  });

  it("returns an empty string for an unmatched value and nothing for an attribute without rows (spec:63)", () => {
    const partials = compilePartialSelectorRows([row("id", "abc")]);
    expect(partials.id!("id", "xyz")).toBe("");
    expect(partials.src).toBeUndefined();
  });

  it("survives slashes, quotes and backslashes in the pattern (spec:81)", () => {
    const partials = compilePartialSelectorRows([
      row("data-x", "https://[^/]+/(app)"),
      row("title", `'"(\\d+)"`),
    ]);
    expect(partials["data-x"]!("data-x", "https://host.example/app/1")).toBe(
      "app",
    );
    expect(partials.title!("title", `x'"42"`)).toBe("42");
  });

  it("does not let an attribute named like an Object.prototype member reach the prototype (spec:92)", () => {
    const partials = compilePartialSelectorRows([row("id", "a")]);
    expect(partials.__proto__).toBeUndefined();
    expect(partials.constructor).toBeUndefined();
  });
});

describe("compileDomConfig", () => {
  it("uses 5.x's default priority when none is configured, with no identity attributes (options.ts:121, :108)", () => {
    const { desConfig, issues } = compileDomConfig(domConfigSchema());
    expect(desConfig.priority).toEqual(DEFAULT_PRIORITY);
    expect(desConfig.identityAttributes).toEqual([]);
    expect(desConfig.ignore).toEqual({});
    expect(desConfig.partialSelectors).toBeUndefined();
    expect(desConfig.strictUniqueness).toBe(false);
    expect(issues).toEqual([]);
  });

  it("takes the configured priority, plus the partial attributes as identity (options.ts:108, :166)", () => {
    const { desConfig } = compileDomConfig(
      domConfigSchema({
        attributePriority: ["aria-label", "title", "href", "id"],
        partialSelectorAttributes: ["id"],
        scopeRootSelectors: ["div.panel"],
      }),
    );
    expect(desConfig.priority).toEqual(["aria-label", "title", "href", "id"]);
    expect(desConfig.identityAttributes).toEqual([
      "aria-label",
      "title",
      "href",
      "id",
      "id",
    ]);
    expect(desConfig.partialSelectorAttributes).toEqual(["id"]);
    expect(desConfig.scopeRootSelectors).toEqual(["div.panel"]);
  });

  it("keeps 5.x's default ignore under the configured rules (options.ts:148-153)", () => {
    const { desConfig } = compileDomConfig(
      domConfigSchema({
        ignoreElementSelectionConditions: condition("data-row", "regex", "^r"),
      }),
    );
    const element = document.createElement("div");
    element.innerHTML =
      '<button id="save-12" data-row="r1" data-kind="save">Save</button><button id="x" data-row="r2" data-kind="open">Open</button>';
    document.body.replaceChildren(element);
    const selector = captureSelector(
      element.firstElementChild!,
      desConfig,
    ).selector;
    expect(selector).not.toContain("save-12");
    expect(selector).not.toContain("data-row");
    expect(selector).toContain('data-kind="save"');
  });

  it("runs partial rows before the ignores, so a partial attribute bypasses an ignore rule on it (pattern.ts addAttribute)", () => {
    const { desConfig } = compileDomConfig(
      domConfigSchema({
        ignoreElementSelectionConditions: condition("id", "regex", "^win"),
        partialSelectorsFunction:
          "function (name, value) { /* compiled from rows */ }",
        partialSelectorAttributes: ["id"],
        partialSelectorsConditions: [
          {
            type: "IF",
            category: "ATTRIBUTE",
            key: "id",
            relation: "pattern",
            value: ["^win\\d+-(.*)$"],
          },
        ],
      }),
    );
    document.body.innerHTML =
      '<button id="win7-save">Save</button><button id="win7-open">Open</button>';
    expect(
      captureSelector(document.body.firstElementChild!, desConfig).selector,
    ).toContain('[id$="save"]');
  });

  it("applies a class rule to the whole class string, dropping every class (pattern.ts addAttribute, snippet :99)", () => {
    const { desConfig } = compileDomConfig(
      domConfigSchema({
        attributePriority: ["class", "id"],
        ignoreElementSelectionConditions: condition(
          "className",
          "contains",
          "active",
        ),
      }),
    );
    document.body.innerHTML =
      '<button class="save active">Save</button><button class="open">Open</button>';
    expect(
      captureSelector(document.body.firstElementChild!, desConfig).selector,
    ).not.toContain(".save");
  });

  it("reports source fields it cannot interpret, and leaves them out", () => {
    const { desConfig, issues, frameSelectorTagOnly } = compileDomConfig(
      domConfigSchema({
        partialSelectorsFunction: "function (name, value) { return value; }",
        ignoreSelectorIdFunction: "function (id) { return true; }",
        screenTokenFunction: "function (doc) { return null; }",
        ignoreElementSelectionConditions: condition("id", "regex", ""),
        frameSelectorTagOnly: true,
      }),
    );
    expect(issues).toEqual([
      {
        code: "ignore-rules-do-not-parse",
        field: "ignoreElementSelectionConditions",
        condition: { key: "id", operator: "regex", value: "" },
      },
      { code: "uninterpretable-function", field: "ignoreSelectorIdFunction" },
      { code: "uninterpretable-function", field: "screenTokenFunction" },
      { code: "uninterpretable-function", field: "partialSelectorsFunction" },
    ]);
    expect(desConfig.ignore).toEqual({});
    expect(desConfig.partialSelectors).toBeUndefined();
    expect(frameSelectorTagOnly).toBe(true);
  });

  it("leaves partial rows inert when no function carries them (application.mapper.ts:29)", () => {
    const { desConfig } = compileDomConfig(
      domConfigSchema({
        partialSelectorsConditions: [
          {
            type: "IF",
            category: "ATTRIBUTE",
            key: "id",
            relation: "pattern",
            value: ["a"],
          },
        ],
      }),
    );
    expect(desConfig.partialSelectors).toBeUndefined();
  });

  it("skips and reports a row 5.x would refuse to save (partial-selector-conditions.ts:35-40)", () => {
    const { desConfig, issues } = compileDomConfig(
      domConfigSchema({
        partialSelectorsFunction: "compiled",
        partialSelectorsConditions: [
          {
            type: "IF",
            category: "ATTRIBUTE",
            key: "id",
            relation: "pattern",
            value: ["("],
          },
          {
            type: "IF",
            category: "ATTRIBUTE",
            key: "id",
            relation: "pattern",
            value: ["x(\\d)"],
          },
        ],
      }),
    );
    expect(issues).toEqual([
      { code: "invalid-partial-row", field: "partialSelectorsConditions" },
    ]);
    expect(desConfig.partialSelectors!.id!("id", "ax1")).toBe("1");
  });
});
