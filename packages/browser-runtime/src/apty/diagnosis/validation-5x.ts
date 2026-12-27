/**
 * The 5.x validation rows (Phase 2, VD5) on the shared group shape. The
 * validators are read, never run: required and length are decided from
 * their settings, a regex only by the regex worker (it compiles it as the
 * player does, `new RegExp(regex)`), a custom script only when acorn finds
 * a syntax error or a constant result. Publish, segments and the
 * visibility rule (V5-02) are the content check's rows; a locale (V5-01)
 * is the load check's. Paths are under apty-dap `packages/` at `3f3adba`.
 */
import {
  type AptyVersion,
  apiReads4x,
  type CheckGroup,
  constantScriptResult,
  NO_API_5X_FIX,
  parseScript,
  type ScriptFacts,
  type SymptomId,
  staticFacts,
  WRAPPERS,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupOutput,
} from "./check-group.js";
import { fileOf, isRec, namesOf, type Rec, short, text } from "./pack-kit.js";
import { keptRows } from "./schema-causes.js";
import {
  namedItem,
  noSelectorFinding,
  type ToolGroupInput,
  type ToolPage5x,
  toolLoadFinding,
} from "./tooltip-5x.js";
import type { RuleId } from "./types.js";

const V: AptyVersion = "5.x";
/** The tags whose value the 5.x executor reads (`use-validators-executor.controller.ts:14-25`). */
const FIELD_TAGS = new Set(["INPUT", "SELECT", "TEXTAREA"]);

const row = (
  ruleId: string,
  condition: string,
  group: CheckGroup,
  subject: string,
) => ({ ruleId: ruleId as RuleId, condition, group, subject });

/** V5-03 and V5-11: the validation mounts whenever its field is found, visible or not (`Validation.tsx:26-31`; `validation.service.ts:55-65`). */
function fieldFinding(page: ToolPage5x, subject: string): Finding {
  const base = {
    ...row("VD5-V5-03", "V5-03", "Element", subject),
    ...(page.elementSeen ? { evidence: [page.elementSeen] } : {}),
  };
  const label = "The validated field is on the page";
  if (page.element === "shown" || page.element === "hidden") {
    return { ...base, label, status: "pass" };
  }
  if (page.element === "absent") {
    return {
      ...base,
      label,
      status: "fail",
      reason:
        "The field is not on this page, so the validation never mounts: nothing is checked and it never blocks its disable group.",
      fix: "Open the page where the field is; if it is there, select the field again in Studio and publish.",
    };
  }
  return {
    ...base,
    label,
    status: "unknown",
    reason:
      "The page was not probed for the field. A field that leaves the page stops blocking its group.",
  };
}

/** V5-10: a target that is not a field never runs its validators (`use-validators-executor.controller.ts:14-25,69-72`). */
function fieldKindFinding(item: Rec, subject: string): Finding | undefined {
  const element = isRec(item.element) ? item.element : undefined;
  const definition = isRec(element?.elementDefinition)
    ? element.elementDefinition
    : undefined;
  const tag = text(definition?.tagName)?.toUpperCase();
  if (!tag) return undefined;
  const base = row("VD5-V5-10", "V5-10", "Element", subject);
  const label = "The validated element is a form field";
  return FIELD_TAGS.has(tag)
    ? { ...base, label, status: "pass", evidence: [`element: ${tag}`] }
    : {
        ...base,
        label,
        status: "unknown",
        candidate: true,
        reason: `The element was a ${tag} when it was picked. Unless the page gives it Apty's field-value attribute, the player never runs its validators, so it stays invalid and blocks its group.`,
        evidence: [`element: ${tag}`],
      };
}

interface Verdict {
  finding: Finding;
  /** The validator can never pass, so the validation stays invalid. */
  neverPasses: boolean;
}

const lengthOf = (value: unknown) =>
  typeof value === "number" && Number.isInteger(value) ? value : null;

/** V5-04 to V5-07 and V5-09: each enabled validator, read (`mappers/validation.mapper.ts:49-99`; `use-validators-executor.controller.ts:93-120`). */
function validatorVerdicts(
  input: ToolGroupInput,
  item: Rec,
  subject: string,
): Verdict[] {
  const out: Verdict[] = [];
  const info = (ruleId: string, condition: string, label: string): Verdict => ({
    finding: {
      ...row(ruleId, condition, "Element", subject),
      label,
      status: "info",
    },
    neverPasses: false,
  });
  if (item.isRequiredValidator === true) {
    out.push(
      info(
        "VD5-V5-04",
        "V5-04",
        "Required: the value, trimmed, must not be empty",
      ),
    );
  }
  if (item.isLengthValidatorEnabled === true) {
    const min = lengthOf(item.minLengthValidator);
    const max = lengthOf(item.maxLengthValidator);
    const base = row("VD5-V5-05", "V5-05", "Element", subject);
    if (min !== null && max !== null && min > max) {
      out.push({
        finding: {
          ...base,
          label: "The length rule can be met",
          status: "fail",
          reason: `The length rule asks for at least ${min} and at most ${max} characters, which no value meets, so the validation is never valid.`,
          fix: "In Studio, correct the minimum and maximum length and publish.",
        },
        neverPasses: true,
      });
    } else {
      out.push(
        info(
          "VD5-V5-05",
          "V5-05",
          min === null && max === null
            ? "Length: no bound is set, so this rule always passes"
            : `Length: ${min ?? 0} to ${max ?? "any"} characters`,
        ),
      );
    }
  }
  const skipped = (
    ruleId: string,
    condition: string,
    check: string,
    holds: string,
  ) =>
    out.push({
      finding: {
        ...row(ruleId, condition, "Element", subject),
        label: `The ${check} check has ${holds}`,
        status: "unknown",
        candidate: true,
        reason: `The ${check} check is on but has no ${holds}, so the player skips it and lets every value pass it.`,
        fix: `In Studio, give the ${check} check its ${holds}, then publish and reload.`,
      },
      neverPasses: false,
    });
  const regex = text(item.regexValidator);
  if (item.isRegexValidatorEnabled === true && !regex) {
    skipped("VD5-V5-09", "V5-09", "format", "regular expression");
  }
  if (item.isRegexValidatorEnabled === true && regex) {
    const outcome = input.evidence.validatorRegex?.[regex] ?? "unavailable";
    const base = row("VD5-V5-09", "V5-09", "Element", subject);
    const label = "The format (regular expression) compiles";
    out.push(
      outcome === "invalid"
        ? {
            finding: {
              ...base,
              label,
              status: "fail",
              reason:
                "The format is not a valid regular expression. The player builds it without a try, so the check stops: the validation stays invalid and its group stays blocked.",
              fix: "In Studio, correct the format and publish.",
            },
            neverPasses: true,
          }
        : outcome === "match" || outcome === "no_match"
          ? { finding: { ...base, label, status: "pass" }, neverPasses: false }
          : {
              finding: {
                ...base,
                label,
                status: "unknown",
                reason: "The regex worker did not check the format.",
              },
              neverPasses: false,
            },
    );
  }
  const script = text(item.customScriptValidator);
  if (item.isCustomScriptValidatorEnabled === true && !script) {
    skipped("VD5-V5-07", "V5-07", "custom", "script");
  }
  if (item.isCustomScriptValidatorEnabled === true && script) {
    const base = row("VD5-V5-07", "V5-07", "Element", subject);
    const label = "The custom validator can pass";
    const parsed = parseScript(script, WRAPPERS["validator-5x"]);
    const constant = parsed.ok
      ? constantScriptResult(script, "validator-5x")
      : undefined;
    const missing4x = parsed.ok
      ? reads4xOnly(staticFacts(parsed.body, V), subject)
      : undefined;
    if (!parsed.ok || constant === false) {
      out.push({
        finding: {
          ...base,
          label,
          status: "fail",
          reason: parsed.ok
            ? "The custom validator always returns a false value, so the validation is never valid."
            : `The custom validator has a syntax error (line ${parsed.line}): the player catches it and counts the validator as failed every time.`,
          fix: "In Studio, correct the custom validator and publish.",
        },
        neverPasses: true,
      });
    } else if (parsed.ok && missing4x) {
      out.push({ finding: missing4x.finding, neverPasses: missing4x.throws });
    } else {
      out.push({
        finding:
          constant === true
            ? {
                ...base,
                label,
                status: "pass",
                evidence: ["it always returns true"],
              }
            : {
                ...base,
                label,
                status: "unknown",
                reason:
                  "The custom validator's result depends on the field; the Agent does not run customer code. A throw or no return value fails it.",
              },
        neverPasses: false,
      });
    }
  }
  return out;
}

/**
 * SCR-25, V5-07: what only a 4.x validator gets. The 5.x executor passes
 * `field` alone, and a throw counts as not valid
 * (`tool-items-components/src/validation/use-validators-executor.controller.ts:110-118`,
 * the same file in rc-5.2.5); 4.x also passes `context`
 * (`element-helpers.ts:273-276@bbb4cbc`).
 */
function reads4xOnly(
  facts: ScriptFacts,
  subject: string,
): { finding: Finding; throws: boolean } | undefined {
  const api = apiReads4x(facts);
  const context = facts.globalReads.includes("context");
  if (api.names.length === 0 && !context) return undefined;
  const throws =
    api.throws || (context && !facts.guardedReads.includes("context"));
  const name = context ? "context" : api.names[0];
  const base = context
    ? row("VD5-V5-07", "V5-07", "Element", subject)
    : row("SCR-25", "SCR-25/5x", "Element", subject);
  return {
    throws,
    finding: {
      ...base,
      label: `The custom validator uses ${name}, which 5.x does not have`,
      status: throws ? "fail" : "unknown",
      reason: `The custom validator reads ${name}${context ? " (context.formFields and the like)" : ""}, which the 5.x player does not pass: a 5.x validator gets only field. ${throws ? "The read throws, and the player counts a throw as not valid, so the validation is never valid." : "The part that needs it does not work."}`,
      fix: context
        ? "In Studio, rewrite the custom validator to use field and, for other fields, to read their values from the page; then publish."
        : NO_API_5X_FIX,
      ...(throws ? {} : { candidate: true }),
    },
  };
}

/** V5-12: the group's elements come from their own file, else the validation's inline copy (`cdn.service.ts:757-776`). */
function groupFinding(
  input: ToolGroupInput,
  item: Rec,
  groupId: string,
  subject: string,
): Finding {
  const base = row("VD5-V5-12", "V5-12", "Element", subject);
  const label = "The disable group's elements are published";
  const inFile = keptRows(
    fileOf(input.evidence, "validation-disable-element.json"),
  ).find((g) => text(g.id) === groupId);
  if (inFile) {
    return {
      ...base,
      label,
      status: "pass",
      evidence: [`validation-disable-element.json: ${short(groupId)}`],
    };
  }
  const inline =
    isRec(item.disableElement) && text(item.disableElement.id) === groupId;
  return inline
    ? {
        ...base,
        label,
        status: "info",
        evidence: [
          `${short(groupId)}: the validation's own copy (an older publish)`,
        ],
      }
    : {
        ...base,
        label,
        status: "fail",
        reason: `The disable group ${short(groupId)} is not in validation-disable-element.json and the validation holds no copy, so the player disables nothing.`,
        fix: "In Studio, publish the disable group to this environment, or pick it again on the validation.",
      };
}

/** V5-08: the group is blocked while any validation on it is invalid, an untouched empty field included (`validation.service.ts:82-93`; `use-validators-executor.controller.ts:59-61,74-76`). */
function blockFinding(
  groupId: string,
  verdicts: Verdict[],
  validators: number,
  subject: string,
): Finding {
  const base = row("VD5-V5-08", "V5-08", "Element", subject);
  const label = `Disable group ${short(groupId)} is released once the field is valid`;
  if (verdicts.some((v) => v.neverPasses)) {
    return {
      ...base,
      label,
      status: "fail",
      reason:
        "A validator on this validation can never pass, so its disable group stays blocked for good.",
      fix: "Fix the validator named above; the group is released once every validation on it is valid.",
    };
  }
  return {
    ...base,
    label,
    status: "info",
    reason:
      validators === 0
        ? "The validation has no validator, so it is always valid and never blocks the group."
        : "Every validator starts invalid and an empty field is not checked when the page loads, so an untouched empty field keeps the group blocked; the group is released once every validation on it is valid.",
  };
}

/** @internal */
export function runValidation5x(input: ToolGroupInput): GroupOutput {
  if (!input.symptoms.includes("S-VALIDATION")) return { rows: [], causes: [] };
  const out: Finding[] = [toolLoadFinding(input.page, "VD5")];
  const { item } = namedItem(input, "validation.json");
  if (item) {
    const subject = text(item.sourceId) ?? namesOf(item)[0] ?? "";
    const verdicts = validatorVerdicts(input, item, subject);
    const kind = fieldKindFinding(item, subject);
    out.push(
      noSelectorFinding(item, "validation", subject) ??
        fieldFinding(input.page, subject),
      ...(kind ? [kind] : []),
      ...verdicts.map((v) => v.finding),
      ...(verdicts.length === 0
        ? [
            {
              ...row("VD5-V5-08", "V5-08", "Element", `${subject}:none`),
              label: "It has a validator",
              status: "unknown" as const,
              candidate: true,
              reason: `"${namesOf(item)[0] ?? subject}" has no validator, so every value is valid: it never marks the field and never blocks anything.`,
              fix: "In Studio, add a validator with the check and its message, then publish and reload.",
              evidence: ["validation.json: no check is on"],
            },
          ]
        : []),
      {
        ...row("VD5-V5-13", "V5-13", "Element", subject),
        label:
          "Checks run on change, on blur, 300 ms after typing and after each render; an unchanged value is not checked again",
        status: "info",
      },
    );
    const groupId =
      text(item.disableElementId) ??
      (isRec(item.disableElement) ? text(item.disableElement.id) : undefined);
    if (groupId) {
      out.push(
        groupFinding(input, item, groupId, subject),
        blockFinding(groupId, verdicts, verdicts.length, subject),
      );
    }
  }
  return collect(V, out);
}

export const validation5x: CheckGroupPack<ToolGroupInput> = {
  id: "validation-5x",
  version: V,
  groups: ["Load", "Element"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "5.x" && symptom === "S-VALIDATION"
      ? [
          "app-data.json",
          "validation.json",
          "validation-disable-element.json",
          "segment.json",
          "rule.json",
        ]
      : [],
  run: runValidation5x,
};
