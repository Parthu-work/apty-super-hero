import type { RegexOutcome } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { PageInputFacts } from "../probes/page-inputs";
import type { RegexRunner } from "../regex/runner";
import { diagnoseContentNotVisible } from "./content-not-visible";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import { withRuleResults } from "./rule-results";
import { decidingText } from "./rule-rows";
import { startStepOf } from "./steps-5x";
import { diagnoseWidgetNotVisible } from "./widget-not-visible";

const PAGE = "https://crm.example.com/leads/42";

/** Patterns in these tests are fixed and small; the extension runs them only in its worker. */
function runner(slow: string[] = []): RegexRunner {
  return {
    test: async (pattern: string, input: string): Promise<RegexOutcome> => {
      if (slow.includes(pattern)) return "timeout";
      try {
        return new RegExp(pattern).test(input) ? "match" : "no_match";
      } catch {
        return "invalid";
      }
    },
    close: () => {},
  };
}

function facts(
  local: Record<string, string | null>,
  extra: Partial<PageInputFacts> = {},
): PageInputFacts {
  return {
    page: {
      url: PAGE,
      origin: "https://crm.example.com",
      host: "crm.example.com",
      path: "/leads/42",
      search: "",
      hash: "",
      params: {},
    },
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0 Safari/537.36",
    timezone: "Europe/London",
    window: {},
    localStorage: local,
    sessionStorage: {},
    cookie: {},
    augmentation: null,
    ...extra,
  };
}

async function checked(
  name: string,
  page: PageInputFacts | undefined,
  options: {
    rules?: unknown[];
    only?: unknown[];
    slow?: string[];
    release?: string;
  } = {},
) {
  const files = capture();
  if (options.rules)
    files["rule.json"] = [
      ...(files["rule.json"] as unknown[]),
      ...options.rules,
    ];
  if (options.only) files["rule.json"] = options.only;
  const requests: unknown[] = [];
  const read = {
    ...evidenceFrom(files),
    ...(options.release ? { playerRelease: options.release } : {}),
  };
  const evidence = await withRuleResults(read, 7, PAGE, {
    readPage: async (_tab, request) => {
      requests.push(request);
      return page;
    },
    regex: runner(options.slow),
  });
  return {
    result: diagnoseContentNotVisible(evidence, "workflow", name),
    requests,
  };
}

const gate = (
  result: Awaited<ReturnType<typeof checked>>["result"],
  id: string,
) => result.gates.find((g) => g.id === id);

describe("segment and visibility rows decided on the page (SE flow WP5)", () => {
  it("asks the page only for the keys the rules read", async () => {
    const { requests } = await checked(
      "Create a lead",
      facts({ role: "sales" }),
    );
    expect(requests).toEqual([
      {
        window: [],
        localStorage: ["role", "tenure", "status", "page"],
        sessionStorage: [],
        cookie: [],
        augmentation: [],
      },
    ]);
  });

  it("✓ an active segment whose rule is true, with the deciding value", async () => {
    const { result } = await checked("Create a lead", facts({ role: "sales" }));
    expect(gate(result, "segments")).toMatchObject({
      status: "pass",
      reason: "segmentMatched",
      detail:
        '✓ Segment "Sales team" active: localStorage.role "sales" is "sales"',
    });
  });

  it("✗ no active segment matches this user: a cause, hidden for them", async () => {
    const { result } = await checked("Create a lead", facts({ role: "hr" }));
    expect(gate(result, "segments")).toMatchObject({
      status: "fail",
      reason: "segmentsFalse",
    });
    expect(result.verdict.causes.map((c) => c.ruleId)).toContain("CNV-09");
    expect(
      result.verdict.causes.find((c) => c.ruleId === "CNV-09")?.evidence,
    ).toEqual([
      '✗ Segment "Sales team" does not match: localStorage.role "hr" is not "sales"',
    ]);
  });

  it("✗ a visibility rule that is false, with the value that made it false", async () => {
    const { result } = await checked(
      "Qualify a lead",
      facts({ role: "sales", page: "account" }),
    );
    expect(gate(result, "visibility-rule")).toMatchObject({
      status: "fail",
      detail:
        '✗ Visibility rule "On a lead page" false: localStorage.page "account" is not "lead"',
    });
    expect(result.verdict.causes.map((c) => c.ruleId)).toContain("CNV-12");
  });

  it("decides a numeric rule as the installed release does, and says when a newer one would not", async () => {
    const rules = (capture()["rule.json"] as Record<string, unknown>[]).map(
      (rule) =>
        rule.name === "On a lead page"
          ? {
              ...rule,
              definition: {
                type: "condition",
                operator: "gt",
                left: { kind: "var", source: "localStorage", key: "amount" },
                right: { kind: "literal", value: "5" },
              },
            }
          : rule,
    );
    const page = facts({ role: "sales", amount: "50" });
    const on = async (release?: string) =>
      (
        await checked("Qualify a lead", page, {
          only: rules,
          ...(release ? { release } : {}),
        })
      ).result;
    expect(gate(await on("5.2.5"), "visibility-rule")?.status).toBe("pass");
    expect(gate(await on(), "visibility-rule")?.status).toBe("unknown");
    const old = await on("5.2.4");
    expect(gate(old, "visibility-rule")).toMatchObject({
      status: "fail",
      detail:
        '✗ Visibility rule "On a lead page" false: localStorage.amount "50" is greater than "5", but this Client decides it the other way (it reads the numbers as dates)',
    });
    expect(old.verdict.causes.find((c) => c.ruleId === "CNV-12")?.fix).toBe(
      "Update the Apty Client to 5.2.5 or newer: it decides this rule the right way.",
    );
  });

  it("? says why a rule is not decided: storage the page does not allow to be read", async () => {
    const { result } = await checked(
      "Create a lead",
      facts({}, { storageBlocked: true }),
    );
    expect(gate(result, "segments")).toMatchObject({
      status: "unknown",
      reason: "segmentsUndecided",
      detail: expect.stringContaining("does not allow its storage to be read"),
    });
  });

  it("? a rule whose pattern took too long, and every rule '?' when one pattern is invalid", async () => {
    const regexRule = (id: string, pattern: string) => ({
      id,
      name: `Regex ${id}`,
      definition: {
        type: "condition",
        operator: "regex",
        left: { kind: "var", source: "page", key: "path" },
        right: { kind: "literal", value: pattern },
      },
      summary: null,
      ruleContextPool: { elementPool: {} },
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
      createdBy: "a",
      updatedBy: "a",
    });
    const slow = await checked("Create a lead", facts({ role: "sales" }), {
      rules: [regexRule("0a0a0a0a-0000-7000-8000-000000000001", "(a+)+$")],
      slow: ["(a+)+$"],
    });
    expect(gate(slow.result, "segments")?.status).toBe("pass");
    const invalid = await checked("Create a lead", facts({ role: "sales" }), {
      rules: [regexRule("0a0a0a0a-0000-7000-8000-000000000002", "(")],
    });
    expect(gate(invalid.result, "segments")).toMatchObject({
      status: "unknown",
      detail: expect.stringContaining(
        'the pattern in rule "Regex 0a0a0a0a-0000-7000-8000-000000000002" is invalid, so a player before 5.2.5 fails every rule in this pass (5.2.5 and later fail only that rule)',
      ),
    });
    const before = await checked("Create a lead", facts({ role: "sales" }), {
      rules: [regexRule("0a0a0a0a-0000-7000-8000-000000000002", "(")],
      release: "5.2.4",
    });
    expect(gate(before.result, "segments")).toMatchObject({
      status: "unknown",
      detail: expect.stringContaining("so the player fails every rule"),
    });
    const from = await checked("Create a lead", facts({ role: "sales" }), {
      rules: [regexRule("0a0a0a0a-0000-7000-8000-000000000002", "(")],
      release: "5.2.5",
    });
    expect(gate(from.result, "segments")?.status).toBe("pass");
  });

  it("leaves the rows to the browser when the page cannot be read at all", async () => {
    const { result } = await checked("Create a lead", undefined);
    expect(gate(result, "segments")).toMatchObject({
      status: "unknown",
      reason: "mustMatch",
    });
  });

  it("masks a value by its key, and never shows a cookie's value (security review, 2026-11-29)", async () => {
    const ruleOn = (n: number, source: string, key: string) => ({
      id: `0b0b0b0b-0000-7000-8000-00000000000${n}`,
      name: `Rule ${n}`,
      definition: {
        type: "condition",
        operator: "eq",
        left: { kind: "var", source, key },
        right: { kind: "literal", value: "x" },
      },
      summary: null,
      ruleContextPool: { elementPool: {} },
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
      createdBy: "a",
      updatedBy: "a",
    });
    const files = capture();
    const rules = [
      ruleOn(1, "localStorage", "sessionToken"),
      ruleOn(2, "cookie", "sid"),
    ];
    files["rule.json"] = rules;
    const evidence = await withRuleResults(evidenceFrom(files), 7, PAGE, {
      readPage: async () =>
        facts(
          { sessionToken: "a1b2c3d4e5f6" },
          { cookie: { sid: "s3cr3tvalue" } },
        ),
      regex: runner(),
    });
    const rows = rules.map((r) =>
      evidence.ruleEval ? decidingText(evidence.ruleEval, r.id) : "",
    );
    expect(rows.join(" ")).not.toContain("a1b2c3d4e5f6");
    expect(rows.join(" ")).not.toContain("s3cr3tvalue");
    expect(rows[1]).toContain("characters, masked");
  });

  it("says a constant script was decided by reading it, and never shows a script (A-3, A8)", async () => {
    const ruleOf = (n: number, script: string) => ({
      id: `0c0c0c0c-0000-7000-8000-00000000000${n}`,
      name: `Script rule ${n}`,
      definition: {
        type: "condition",
        operator: "eq",
        left: { kind: "var", source: "customScript", key: script },
        right: { kind: "literal", value: true },
      },
      summary: null,
      ruleContextPool: { elementPool: {} },
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
      createdBy: "a",
      updatedBy: "a",
    });
    const files = capture();
    const rules = [
      ruleOf(1, "return true"),
      ruleOf(2, "return window.secretFlag === 'x9q'"),
    ];
    files["rule.json"] = rules;
    const evidence = await withRuleResults(evidenceFrom(files), 7, PAGE, {
      readPage: async () => facts({}),
      regex: runner(),
    });
    expect(evidence.ruleEval?.results[rules[0]?.id ?? ""]).toBe(true);
    expect(evidence.ruleEval?.results[rules[1]?.id ?? ""]).toBe("unknown");
    const rows = rules.map((r) =>
      evidence.ruleEval ? decidingText(evidence.ruleEval, r.id) : "",
    );
    expect(rows[0]).toBe(
      "custom script: decided by reading the script: it always returns true",
    );
    expect(rows.join(" ")).not.toContain("secretFlag");
    expect(rows.join(" ")).not.toContain("return window");
  });

  describe("element conditions, decided by the selector probe (A-4)", () => {
    const ENTRY_RULE = "0d0d0d0d-0000-7000-8000-000000000001";
    const elementRule = (field: string) => ({
      id: ENTRY_RULE,
      name: "Save button visible",
      definition: {
        type: "condition",
        operator: "eq",
        left: { kind: "var", source: "element", key: `el1.${field}` },
        right: { kind: "literal", value: true },
      },
      summary: null,
      ruleContextPool: {
        elementPool: {
          el1: { identificationType: "CSS", cssSelector: "#save" },
        },
      },
      createdAt: "2026-10-01T00:00:00Z",
      updatedAt: "2026-10-01T00:00:00Z",
      createdBy: "a",
      updatedBy: "a",
    });
    const frame = (matchCount: number, rendered: boolean) => ({
      depth: 0,
      sameOriginAsTop: true,
      answered: true,
      test: {
        invalid: false,
        matchCount,
        renderedCount: rendered ? matchCount : 0,
        brokenHostIndex: null,
        brokenHostCause: null,
        shadowMatches: 0,
        closedShadowMatches: 0,
        chosen: matchCount > 0 ? { rendered, inViewport: true } : null,
      },
    });
    const run = async (field: string, matchCount: number, rendered = true) => {
      const files = capture();
      files["rule.json"] = [elementRule(field)];
      const targets: unknown[] = [];
      const evidence = await withRuleResults(evidenceFrom(files), 7, PAGE, {
        readPage: async () => facts({}),
        regex: runner(),
        probe: async (target) => {
          targets.push(target);
          return { ok: true, frames: [frame(matchCount, rendered)] };
        },
      });
      return { evidence, targets };
    };

    it("decides `visible` and `exists` from one unambiguous match", async () => {
      const shown = await run("visible", 1, true);
      expect(shown.targets).toEqual([
        { language: "css", selector: "#save", shadowRoots: [] },
      ]);
      expect(shown.evidence.ruleEval?.results[ENTRY_RULE]).toBe(true);
      const hidden = await run("visible", 1, false);
      expect(hidden.evidence.ruleEval?.results[ENTRY_RULE]).toBe(false);
      expect(
        (await run("exists", 1)).evidence.ruleEval?.results[ENTRY_RULE],
      ).toBe(true);
    });

    it("leaves several matches, no match and the text '?', with the reason", async () => {
      for (const [field, count, why] of [
        ["visible", 2, "matches 2 elements"],
        ["visible", 0, "matches nothing"],
        ["text", 1, "text is not read"],
      ] as const) {
        const { evidence } = await run(field, count);
        expect(evidence.ruleEval?.results[ENTRY_RULE]).toBe("unknown");
        expect(
          evidence.ruleEval ? decidingText(evidence.ruleEval, ENTRY_RULE) : "",
        ).toContain(why);
      }
    });

    it("names the start step once the entry point's element rule is decided (W5-40)", async () => {
      const { evidence } = await run("visible", 1, true);
      const steps = [
        { order: 1, stepType: "ATTACHED" },
        {
          order: 4,
          stepType: "ATTACHED",
          enableEntryPoint: true,
          entryPointRuleId: ENTRY_RULE,
        },
      ];
      expect(startStepOf(steps, evidence.ruleEval)).toMatchObject({
        kind: "entry",
        order: 4,
      });
    });
  });

  it("masks a value by the redaction mode before it reaches the row", async () => {
    const { result } = await checked(
      "Create a lead",
      facts({ role: "jane.doe@example.com" }),
    );
    const row =
      result.verdict.causes
        .find((c) => c.ruleId === "CNV-09")
        ?.evidence.join(" ") ?? "";
    expect(row).not.toContain("jane.doe@example.com");
  });
});

describe("the widget's segments decided on the page (SE flow WP5)", () => {
  const UAT = "https://uat.crm.example.com/leads/42";
  const widget = async (local: Record<string, string | null>) => {
    const evidence = await withRuleResults(evidenceFrom(capture()), 7, UAT, {
      readPage: async () => facts(local),
      regex: runner(),
    });
    return diagnoseWidgetNotVisible(evidence, UAT);
  };
  const audience = (result: Awaited<ReturnType<typeof widget>>) =>
    result.gates.find((g) => g.id === "widget-audience");

  it("✓ shows the widget for a user in one of its segments", async () => {
    expect(audience(await widget({ role: "sales" }))).toMatchObject({
      status: "pass",
      detail:
        '✓ Segment "Sales team" active: localStorage.role "sales" is "sales"',
    });
  });

  it("✗ names the widget's segments none of which match this user", async () => {
    const result = await widget({ role: "hr", tenure: "old" });
    expect(audience(result)).toMatchObject({
      status: "fail",
      ruleId: "WNV-06",
    });
    expect(result.verdict.causes.map((c) => c.ruleId)).toContain("WNV-06");
  });
});
