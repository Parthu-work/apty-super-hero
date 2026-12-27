import type { RegexOutcome } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import groups from "./fixtures/content-5x/validation-disable-element.json";
import type { Rec } from "./pack-kit";
import type { ToolPage5x } from "./tooltip-5x";
import { runValidation5x, validation5x } from "./validation-5x";

const VALIDATION = "0f000000-0000-7000-8000-000000000003";
const GROUP = "0a200000-0000-7000-8000-000000000001";
type Files = Record<string, unknown>;

function run(
  page: ToolPage5x = {},
  change?: (validation: Rec, files: Files) => void,
  regex: Record<string, RegexOutcome> = {},
): GroupOutput {
  const files: Files = capture("content-5x");
  files["validation-disable-element.json"] = JSON.parse(JSON.stringify(groups));
  const validation = (files["validation.json"] as Rec[])[0] as Rec;
  change?.(validation, files);
  const pattern = String(validation.regexValidator ?? "");
  return runValidation5x({
    evidence: {
      ...evidenceFrom(files),
      validatorRegex: { [pattern]: "no_match", ...regex },
    },
    symptoms: ["S-VALIDATION"],
    query: VALIDATION,
    page,
    now: 0,
  });
}

const row = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);
const cause = (out: GroupOutput, ruleId: string) =>
  out.causes.find((c) => c.ruleId === ruleId);

describe("5.x validation rows (VD5)", () => {
  it("reads the validation and its disable groups for S-VALIDATION on 5.x only", () => {
    expect(validation5x.files("5.x", "S-VALIDATION")).toContain(
      "validation-disable-element.json",
    );
    expect(validation5x.files("4.x", "S-VALIDATION")).toEqual([]);
    expect(
      runValidation5x({
        evidence: evidenceFrom(capture("content-5x")),
        symptoms: ["S-TOOLTIP"],
        query: VALIDATION,
        page: {},
        now: 0,
      }),
    ).toEqual({ rows: [], causes: [] });
  });

  it("finds nothing wrong in a required email format with a published group", () => {
    const out = run({ widgetHidden: false, element: "shown" });
    expect(out.causes).toEqual([]);
    expect(row(out, "VD5-V5-04")?.status).toBe("info");
    expect(row(out, "VD5-V5-09")?.status).toBe("pass");
    expect(row(out, "VD5-V5-10")?.status).toBe("pass");
    expect(row(out, "VD5-V5-12")?.status).toBe("pass");
    expect(row(out, "VD5-V5-08")?.reason).toMatch(
      /untouched empty field keeps the group blocked/,
    );
  });

  it("V5-03: a hidden field still mounts; a missing one never reports", () => {
    expect(row(run({ element: "hidden" }), "VD5-V5-03")?.status).toBe("pass");
    expect(row(run({ element: "absent" }), "VD5-V5-03")?.status).toBe("fail");
    expect(row(run(), "VD5-V5-03")?.status).toBe("unknown");
  });

  it("V5-09: a format the worker cannot compile blocks the validation and its group for good", () => {
    const out = run({}, undefined, { "^[^@\\s]+@[^@\\s]+$": "invalid" });
    expect(row(out, "VD5-V5-09")?.status).toBe("fail");
    expect(row(out, "VD5-V5-08")?.status).toBe("fail");
    const unchecked = run({}, undefined, {
      "^[^@\\s]+@[^@\\s]+$": "unavailable",
    });
    expect(row(unchecked, "VD5-V5-09")?.status).toBe("unknown");
    expect(row(unchecked, "VD5-V5-08")?.status).toBe("info");
  });

  it("V5-09, V5-07: a check that is on with nothing to check never reports", () => {
    const skipped = (ruleId: string, change: (validation: Rec) => void) =>
      cause(run({ widgetHidden: false, element: "shown" }, change), ruleId);
    expect(
      skipped("VD5-V5-09", (v) => {
        v.isRegexValidatorEnabled = true;
        v.regexValidator = null;
      })?.kind,
    ).toBe("candidate");
    expect(
      skipped("VD5-V5-07", (v) => {
        v.isCustomScriptValidatorEnabled = true;
        v.customScriptValidator = null;
      })?.kind,
    ).toBe("candidate");
  });

  it("V5-05: decides a length rule from its bounds", () => {
    const length = (min: unknown, max: unknown) => (v: Rec) =>
      Object.assign(v, {
        isLengthValidatorEnabled: true,
        minLengthValidator: min,
        maxLengthValidator: max,
      });
    const impossible = run({}, length(10, 2));
    expect(row(impossible, "VD5-V5-05")?.status).toBe("fail");
    expect(cause(impossible, "VD5-V5-05")?.summary).toContain(
      "at least 10 and at most 2",
    );
    expect(row(impossible, "VD5-V5-08")?.status).toBe("fail");
    expect(row(run({}, length(null, null)), "VD5-V5-05")?.label).toMatch(
      /always passes/,
    );
    expect(row(run({}, length(2, 10)), "VD5-V5-05")?.label).toBe(
      "Length: 2 to 10 characters",
    );
  });

  it("V5-07: reads a custom validator with acorn, never running it", () => {
    const custom = (code: string) => (v: Rec) =>
      Object.assign(v, {
        isCustomScriptValidatorEnabled: true,
        customScriptValidator: code,
      });
    const broken = run({}, custom("return field.value.length >"));
    expect(row(broken, "VD5-V5-07")?.status).toBe("fail");
    expect(cause(broken, "VD5-V5-07")?.summary).toMatch(
      /syntax error .* failed every time/,
    );
    expect(row(run({}, custom("return false")), "VD5-V5-07")?.status).toBe(
      "fail",
    );
    expect(row(run({}, custom("return true")), "VD5-V5-07")?.status).toBe(
      "pass",
    );
    const open = run({}, custom("return field.value !== ''"));
    expect(row(open, "VD5-V5-07")?.status).toBe("unknown");
    expect(cause(open, "VD5-V5-07")).toBeUndefined();
  });

  // use-validators-executor.controller.ts:110-118@3f3adba: only `field` is passed; a throw is "not valid".
  it("V5-07, SCR-25: a custom validator that needs what only 4.x passes is never valid", () => {
    const custom = (code: string) =>
      run({}, (v) =>
        Object.assign(v, {
          isCustomScriptValidatorEnabled: true,
          customScriptValidator: code,
        }),
      );
    const context = custom("return context.formFields.length > 0");
    expect(cause(context, "VD5-V5-07")).toMatchObject({ kind: "issue" });
    expect(row(context, "VD5-V5-07")?.reason).toContain("only field");
    const api = custom("return letzNavApi.flow.current() !== null");
    expect(cause(api, "SCR-25")).toMatchObject({ kind: "issue" });
    const guarded = custom(
      "return typeof letzNavApi === 'undefined' || letzNavApi.flow.step > 1",
    );
    expect(cause(guarded, "SCR-25")).toMatchObject({ kind: "candidate" });
    const own = custom("const context = field.value; return context !== ''");
    expect(row(own, "VD5-V5-07")?.status).toBe("unknown");
  });

  it("V5-10: an element that is not a field is a candidate", () => {
    const out = run({}, (v) => {
      ((v.element as Rec).elementDefinition as Rec).tagName = "DIV";
    });
    expect(row(out, "VD5-V5-10")?.status).toBe("unknown");
    expect(cause(out, "VD5-V5-10")?.kind).toBe("candidate");
  });

  it("V5-12: the group file wins; an inline copy alone is an older publish; neither disables nothing", () => {
    const inline = run({}, (_v, files) => {
      files["validation-disable-element.json"] = [];
    });
    expect(row(inline, "VD5-V5-12")?.status).toBe("info");
    const none = run({}, (v, files) => {
      files["validation-disable-element.json"] = [];
      v.disableElement = null;
    });
    expect(row(none, "VD5-V5-12")?.status).toBe("fail");
    expect(cause(none, "VD5-V5-12")?.summary).toContain(GROUP.slice(0, 8));
  });

  it("V5-08: no group, no group rows; no validator never blocks", () => {
    const free = run({}, (v) => {
      v.disableElementId = null;
      v.disableElement = null;
    });
    expect(row(free, "VD5-V5-08")).toBeUndefined();
    const empty = run({}, (v) =>
      Object.assign(v, {
        isRequiredValidator: false,
        isRegexValidatorEnabled: false,
      }),
    );
    expect(row(empty, "VD5-V5-08")?.reason).toMatch(/no validator/);
  });
});
