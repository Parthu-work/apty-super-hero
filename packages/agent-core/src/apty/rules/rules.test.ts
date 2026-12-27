import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RegexOutcome } from "../regex.js";
import {
  audience5x,
  condition4x,
  countryOfTimezone,
  evaluatePass,
  getByPath,
  keysOf,
  type PlayerDefects,
  platformOf,
  type RuleInputs,
  regexPairsOf,
  segmentActive4x,
  type Tri,
} from "./index.js";

/** Test patterns are fixed and small, so they run here; the extension runs them only in its worker. */
const directRegex = (pattern: string, input: string): RegexOutcome => {
  try {
    return new RegExp(pattern).test(input) ? "match" : "no_match";
  } catch {
    return "invalid";
  }
};

interface ParityFile {
  now: string;
  ctx: {
    windowPool: Record<string, string>;
    localStoragePool: Record<string, string>;
    sessionStoragePool: Record<string, string>;
    cookiePool: Record<string, string>;
    page: Record<string, unknown>;
    os: Record<string, unknown>;
    browser: Record<string, unknown>;
    device: Record<string, unknown>;
    elements: Record<string, unknown>;
    augmentationPool: Record<string, unknown>;
    userActivity: Record<string, unknown>;
  };
  cases: Array<{
    name: string;
    source: string;
    rule: unknown;
    expected: boolean | "throws";
  }>;
}

const parity = JSON.parse(
  readFileSync(new URL("./parity-cases.json", import.meta.url), "utf8"),
) as ParityFile;

/**
 * The player's context in the parity file, as the Agent's inputs: the keys
 * a rule reads are filled as the page reader returns them, so a key the page
 * lacks is unset (window, cookie) or null (storage), as the player sees it.
 */
function inputsOf(
  ctx: ParityFile["ctx"],
  now: string,
  rule: unknown,
): RuleInputs {
  const known = (value: unknown) => ({ known: true as const, value });
  const keys = keysOf([{ id: "r", definition: rule }]);
  const filled = <T>(pool: Record<string, T>, source: string, missing: T) =>
    Object.fromEntries(
      (keys[source] ?? []).map((k) => [
        k,
        Object.hasOwn(pool, k) ? pool[k] : missing,
      ]),
    ) as Record<string, T>;
  return {
    window: Object.fromEntries(
      (keys.window ?? []).map((k) => [k, known(ctx.windowPool[k])]),
    ),
    localStorage: filled<string | null>(
      ctx.localStoragePool,
      "localStorage",
      null,
    ),
    sessionStorage: filled<string | null>(
      ctx.sessionStoragePool,
      "sessionStorage",
      null,
    ),
    cookie: filled<string | undefined>(ctx.cookiePool, "cookie", undefined),
    page: ctx.page,
    os: ctx.os,
    browser: ctx.browser,
    device: ctx.device,
    elements: Object.fromEntries(
      Object.entries(ctx.elements).map(([k, v]) => [k, known(v)]),
    ),
    augmentation: Object.fromEntries(
      (keys.augmentation ?? []).map((k) => [
        k,
        known(getByPath(ctx.augmentationPool, k)),
      ]),
    ),
    userActivity: ctx.userActivity,
    now: new Date(now),
  };
}

describe("5.x rule parity with the player (each case also run through apty-dap's own engine at 3f3adba)", () => {
  it.each(
    parity.cases.map((c) => [c.name, c.source, c] as const),
  )("%s (%s)", (_name, _source, c) => {
    const pass = evaluatePass(
      [{ id: "r", definition: c.rule }],
      inputsOf(parity.ctx, parity.now, c.rule),
      directRegex,
    );
    expect(pass.invalid ? "throws" : pass.results.r).toBe(c.expected);
  });

  it("has at least 60 cases", () => {
    expect(parity.cases.length).toBeGreaterThanOrEqual(60);
  });
});

const rule = (definition: unknown, id = "r1", name?: string) => ({
  id,
  definition,
  ...(name ? { name } : {}),
});
const cond = (
  source: string,
  key: string,
  operator: string,
  value?: unknown,
) => ({
  type: "condition",
  operator,
  left: { kind: "var", source, key },
  right: value === undefined ? null : { kind: "literal", value },
});

describe("a constant custom script is decided by reading it (A-3)", () => {
  const script = (source: string) => ({
    type: "condition",
    operator: "eq",
    left: { kind: "var", source: "customScript", key: source },
    right: { kind: "literal", value: true },
  });

  it("decides `return true` and `return !1` without running them, and says so", () => {
    const pass = evaluatePass(
      [rule(script("return true"), "all"), rule(script("return !1"), "none")],
      {},
      directRegex,
    );
    expect(pass.results).toEqual({ all: true, none: false });
    expect(pass.traces.all?.[0]?.note).toBe(
      "decided by reading the script: it always returns true",
    );
    expect(pass.traces.none?.[0]?.note).toBe(
      "decided by reading the script: it always returns false",
    );
  });

  it("keeps a script with any other statement '?'", () => {
    const pass = evaluatePass(
      [rule(script("return window.isAdmin"))],
      {},
      directRegex,
    );
    expect(pass.results.r1).toBe("unknown");
  });
});

describe("what the Agent cannot read is '?', with the reason", () => {
  it("leaves a condition on an unread source unknown, naming why", () => {
    const pass = evaluatePass(
      [rule(cond("localStorage", "role", "eq", "sales"))],
      {},
      directRegex,
    );
    expect(pass.results.r1).toBe("unknown");
    expect(pass.traces.r1?.[0]?.why).toBe(
      "the page's localStorage was not read",
    );
  });

  it("decides an AND by a false condition and an OR by a true one, whatever is unknown before it", () => {
    const inputs: RuleInputs = { page: { path: "/leads" } };
    const unknownCond = cond("localStorage", "role", "eq", "x");
    const results = evaluatePass(
      [
        rule(
          {
            type: "group",
            operator: "AND",
            children: [unknownCond, cond("page", "path", "eq", "/x")],
          },
          "and",
        ),
        rule(
          {
            type: "group",
            operator: "OR",
            children: [unknownCond, cond("page", "path", "eq", "/leads")],
          },
          "or",
        ),
        rule(
          {
            type: "group",
            operator: "AND",
            children: [unknownCond, cond("page", "path", "eq", "/leads")],
          },
          "open",
        ),
      ],
      inputs,
      directRegex,
    ).results;
    expect(results).toEqual<Record<string, Tri>>({
      and: false,
      or: true,
      open: "unknown",
    });
  });

  it("names the window path that goes through a function, and never calls it", () => {
    const pass = evaluatePass(
      [rule(cond("window", "app.user.getRole", "eq", "x"))],
      {
        window: {
          "app.user.getRole": {
            known: false,
            why: "the player calls this function",
          },
        },
      },
      directRegex,
    );
    expect(pass.traces.r1?.[0]).toMatchObject({
      result: "unknown",
      why: "the player calls this function",
    });
  });

  it("says the last activity time and a custom script are not readable", () => {
    const pass = evaluatePass(
      [
        rule(cond("userActivity", "lastActivityTime", "gt", 1), "a"),
        rule(cond("customScript", "return window.isAdmin", "eq", true), "b"),
      ],
      { userActivity: {} },
      directRegex,
    );
    expect(pass.traces.a?.[0]?.why).toContain("Client's own storage");
    expect(pass.traces.b?.[0]?.why).toContain("custom script");
  });
});

describe("tenant regular expressions (owner decision: run in the worker, 50 ms)", () => {
  const regexRule = (pattern: string, id: string, name: string) =>
    rule(cond("page", "path", "regex", pattern), id, name);
  const inputs: RuleInputs = { page: { path: "/leads/42" } };

  it("fails the whole pass on an invalid pattern, naming that rule", () => {
    const pass = evaluatePass(
      [
        rule(cond("page", "path", "eq", "/leads/42"), "ok", "Lead page"),
        regexRule("(", "bad", "Broken"),
      ],
      inputs,
      directRegex,
    );
    expect(pass.invalid).toEqual({ id: "bad", name: "Broken" });
    expect(pass.results).toEqual({ ok: "unknown", bad: "unknown" });
  });

  it("from 5.2.5, fails only the rule with the invalid pattern and decides the others", () => {
    const pass = evaluatePass(
      [
        regexRule("(", "bad", "Broken"),
        rule(cond("page", "path", "eq", "/leads/42"), "ok", "Lead page"),
      ],
      inputs,
      directRegex,
      { isolateInvalid: true },
    );
    expect(pass.invalid).toBeUndefined();
    expect(pass.invalidRules).toEqual(["bad"]);
    expect(pass.results).toEqual({ ok: true, bad: false });
  });

  it("leaves a rule unknown when its pattern took too long, and decides the others", () => {
    const slow = (pattern: string, input: string): RegexOutcome =>
      pattern === "(a+)+$" ? "timeout" : directRegex(pattern, input);
    const pass = evaluatePass(
      [
        regexRule("(a+)+$", "slow", "Slow"),
        regexRule("^/leads", "fast", "Fast"),
      ],
      inputs,
      slow,
    );
    expect(pass.invalid).toBeUndefined();
    expect(pass.results).toEqual({ slow: "unknown", fast: true });
  });

  it("lists the pairs to run in the worker, and only the keys the rules read", () => {
    const rules = [
      regexRule("^/leads", "a", "A"),
      rule(
        {
          type: "group",
          operator: "AND",
          children: [
            cond("localStorage", "role", "eq", "x"),
            cond("window", "app.tier", "isEmpty"),
          ],
        },
        "b",
      ),
    ];
    expect(regexPairsOf(rules, inputs)).toEqual([
      { pattern: "^/leads", input: "/leads/42" },
    ]);
    expect(keysOf(rules)).toEqual({
      page: ["path"],
      localStorage: ["role"],
      window: ["app.tier"],
    });
  });

  it("calls a definition without the grammar's shape malformed, and unknown", () => {
    const pass = evaluatePass(
      [rule({ type: "group", operator: "XOR", children: [] })],
      inputs,
      directRegex,
    );
    expect(pass.malformed).toEqual(["r1"]);
    expect(pass.results.r1).toBe("unknown");
  });
});

describe("5.x segments (segments.service.ts:51-55, segments-rule.service.ts:26-34)", () => {
  const seg = (
    name: string,
    isActive: boolean,
    ruleId: string,
    ids = ["w1"],
  ) => ({
    name,
    isActive,
    ruleId,
    workflowIds: ids,
  });
  const results: Record<string, Tri> = {
    yes: true,
    no: false,
    open: "unknown",
  };
  const of = (segments: Record<string, unknown>[]) =>
    audience5x("w1", segments, "workflowIds", (id) => results[id] ?? false);

  it("passes an item in no segment", () => {
    expect(of([seg("Other", true, "yes", ["w2"])]).value).toBe(true);
  });
  it("needs one active segment whose rule is true", () => {
    expect(
      of([seg("Off", false, "yes"), seg("Sales", true, "yes")]).value,
    ).toBe(true);
    expect(of([seg("Off", false, "yes"), seg("Sales", true, "no")]).value).toBe(
      false,
    );
  });
  it("counts an inactive segment as listing the item, so it is hidden when none is active", () => {
    expect(of([seg("Off", false, "yes")]).value).toBe(false);
  });
  it("is unknown when the only candidate's rule could not be decided", () => {
    expect(of([seg("Sales", true, "open"), seg("HR", true, "no")]).value).toBe(
      "unknown",
    );
  });
});

describe("4.x segments (segment-executor.helpers.ts:130-179, segments.helpers.ts:11-37)", () => {
  const meta = (values: Record<string, unknown>) => (key: string) =>
    Object.hasOwn(values, key)
      ? { known: true as const, value: values[key] }
      : { known: true as const, value: undefined };
  const c = (key: string, relation: string, value: unknown) => ({
    key,
    relation,
    value,
  });

  it.each([
    [
      "equals joins exactly",
      c("page_path", "equals", ["/leads"]),
      { page_path: "/leads" },
      true,
    ],
    [
      "equals is case-sensitive",
      c("page_path", "equals", ["/Leads"]),
      { page_path: "/leads" },
      false,
    ],
    [
      "contains lowercases",
      c("page_title", "contains", ["LEAD"]),
      { page_title: "My leads" },
      true,
    ],
    [
      "is_in_list lowercases",
      c("user_id", "is_in_list", ["Jane", "Bob"]),
      { user_id: "jane" },
      true,
    ],
    [
      "is_not_in_list",
      c("user_id", "is_not_in_list", ["bob"]),
      { user_id: "jane" },
      true,
    ],
    [
      "is_number compares joined strings",
      c("x", "is_number", ["5"]),
      { x: 5 },
      true,
    ],
    [
      "not_equals compares sorted lists, no coercion",
      c("x", "not_equals", ["5"]),
      { x: 5 },
      true,
    ],
    [
      "not_equals on an equal value",
      c("x", "not_equals", ["a"]),
      { x: "a" },
      false,
    ],
    [
      "an absent key is false even for not_equals",
      c("x", "not_equals", ["a"]),
      {},
      false,
    ],
    [
      "an absent key is false for is_not_in_list",
      c("x", "is_not_in_list", ["a"]),
      {},
      false,
    ],
    [
      "a value that is not a list fails, except for not_equals",
      c("x", "equals", "a"),
      { x: "a" },
      false,
    ],
    [
      "the timezone is normalised",
      c("platform_timezone", "equals", ["Asia/Kolkata"]),
      { platform_timezone: "Asia/Calcutta" },
      true,
    ],
    [
      "an unknown relation is false",
      c("x", "matches", ["a"]),
      { x: "a" },
      false,
    ],
  ] as const)("%s", (_name, condition, values, expected) => {
    expect(condition4x(condition, meta(values)).result).toBe(expected);
  });

  it("does not run a key the player evaluates as code", () => {
    expect(
      condition4x(c("$..[?(@.x)]", "equals", ["a"]), meta({})).result,
    ).toBe("unknown");
  });

  it("a storage key the page has not set still holds for not_equals and is_not_in_list, as the player keeps the key with no value (live 4.x check)", () => {
    const role = "application_storageData.LOCAL_STORAGE.role";
    expect(condition4x(c(role, "not_equals", ["admin"]), meta({})).result).toBe(
      true,
    );
    expect(
      condition4x(c(role, "is_not_in_list", ["admin"]), meta({})).result,
    ).toBe(true);
    expect(condition4x(c(role, "equals", ["admin"]), meta({})).result).toBe(
      false,
    );
    expect(condition4x(c(role, "contains", ["ad"]), meta({})).result).toBe(
      false,
    );
  });

  it("is active when one group of conditions all hold (OR of ANDs), and not with no group", () => {
    const values = meta({ a: "1", b: "2" });
    expect(
      segmentActive4x(
        [
          [c("a", "equals", ["1"]), c("b", "equals", ["x"])],
          [c("b", "equals", ["2"])],
        ],
        values,
      ),
    ).toBe(true);
    expect(segmentActive4x([[c("a", "equals", ["x"])]], values)).toBe(false);
    expect(segmentActive4x([], values)).toBe(false);
  });
});

describe("the os, browser, device and country sources (D-UA: no dependency)", () => {
  it("tells the common families apart", () => {
    expect(
      platformOf(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.2849.68",
      ),
    ).toEqual({
      os: { name: "Windows", version: "10" },
      browser: { name: "Edge", version: "130.0.2849.68", major: "130" },
      device: { type: "desktop" },
    });
    expect(
      platformOf(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
      ),
    ).toMatchObject({
      os: { name: "macOS", version: "10.15.7" },
      browser: { name: "Safari", major: "17" },
    });
  });

  it("leaves a value it cannot tell out, and a zone it does not know as no country", () => {
    expect(platformOf("curl/8.0").browser).toEqual({});
    expect(countryOfTimezone("Asia/Kolkata")).toBe("India");
    expect(countryOfTimezone("Antarctica/Troll")).toBeNull();
  });
});

describe("a window path written as JavaScript (5.x segment rule)", () => {
  it("says the player looks up '__preload?' as a name and how to write it", () => {
    const pass = evaluatePass(
      [
        rule(
          cond(
            "window",
            "window.top.__preload?.aadLoginHint",
            "eq",
            "user@example.com",
          ),
        ),
      ],
      {
        window: {
          "window.top.__preload?.aadLoginHint": {
            known: true,
            value: undefined,
          },
        },
      },
      directRegex,
    );
    expect(pass.results.r1).toBe(false);
    expect(pass.traces.r1?.[0]?.note).toBe(
      'the player splits the path at each "." and looks up "__preload?" as a name, so it is never set: write window.top.__preload.aadLoginHint',
    );
  });

  it("adds nothing to a plain path", () => {
    const pass = evaluatePass(
      [rule(cond("window", "user.role", "eq", "admin"))],
      { window: { "user.role": { known: true, value: "admin" } } },
      directRegex,
    );
    expect(pass.traces.r1?.[0]?.note).toBeUndefined();
  });
});

describe("what an older player decides the other way", () => {
  const decided = (
    condition: Parameters<typeof rule>[0],
    defects: PlayerDefects,
    inputs: RuleInputs = {
      localStorage: { amount: "50" },
      window: { plan: { known: true, value: undefined } },
    },
  ) => {
    const pass = evaluatePass([rule(condition)], inputs, directRegex, {
      defects,
    });
    return [pass.results.r1, pass.traces.r1?.[0]?.defect];
  };
  const fixed: PlayerDefects = { numbers: false, unset: false };

  it("compares plain numbers as numbers from 5.2.5, as dates before", () => {
    const amount = cond("localStorage", "amount", "gt", "5");
    expect(decided(amount, fixed)).toEqual([true, undefined]);
    expect(decided(amount, { ...fixed, numbers: true })).toEqual([
      false,
      "numbers",
    ]);
    expect(decided(amount, { ...fixed, numbers: "unknown" })).toEqual([
      "unknown",
      undefined,
    ]);
  });

  it("names no defect where both read the two numbers the same way", () => {
    const amount = cond("localStorage", "amount", "gt", "60");
    expect(decided(amount, { numbers: true, unset: true })).toEqual([
      false,
      undefined,
    ]);
  });

  it('reads a page variable that is not set as the text "undefined" before 5.2.4', () => {
    const empty = cond("window", "plan", "isEmpty");
    const text = cond("window", "plan", "eq", "undefined");
    const old = { ...fixed, unset: true } as const;
    expect(decided(empty, fixed)).toEqual([true, undefined]);
    expect(decided(empty, old)).toEqual([false, "unset"]);
    expect(decided(text, fixed)).toEqual([false, undefined]);
    expect(decided(text, old)).toEqual([true, "unset"]);
  });
});
