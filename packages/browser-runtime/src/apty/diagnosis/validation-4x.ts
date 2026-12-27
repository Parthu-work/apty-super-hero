/**
 * The 4.x validation rows (Phase 2, VD4). A validation runs when it is
 * within its schedule (an empty zone is "Local"), its page (frame) is
 * active, its field is `Present`, its rule does not hide it and the active
 * segments list its id (`validations.selectors.ts:17-38`). The validators
 * are read, never run: a regex only by the regex worker, a custom script
 * only by acorn. Paths are under apty-assist `player3.0/src/` at
 * `bbb4cbc`.
 */
import {
  type AptyVersion,
  changedIn4x,
  constantScriptResult,
  DISABLE_SETS_OFFSCREEN_FROM,
  parseScript,
  type SymptomId,
  WRAPPERS,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupOutput,
} from "./check-group.js";
import {
  audienceRow,
  elementRow,
  frameRow,
  type Item4x,
  listedIn,
  namedItem4x,
  notPublishedRows4x,
  ruleRow,
  scheduleRow,
  type Tool4xInput,
} from "./item-gates-4x.js";
import { locale4x } from "./load-4x.js";
import {
  fileOf,
  given,
  isRec,
  jsonOf,
  type Rec,
  records,
  text,
} from "./pack-kit.js";
import {
  asksClient,
  clientVersionOf4x,
  unknownRelease4x,
} from "./page-facts-4x.js";
import { openUnlessFlagsRead, publishing4x } from "./publishing-4x.js";
import { keptRows } from "./schema-causes.js";
import type { RuleId } from "./types.js";

const V: AptyVersion = "4.x";
/** `ValidatorType` (`shared/types/badge.types.ts`). */
const REQUIRED = 0;
const LENGTH = 1;
const REGEX = 2;
const CUSTOM = 3;
/** `ElementIdentificationType` values `getValidationCheckState` knows (`badges.helper.ts:198-224`). */
const FIELD_TYPES = new Set([1, 2, 3, 4, 5]);
/** `defaultLocaleId` (`components/app/i18n/i18n.effects.ts:94`). */
const DEFAULT_LOCALE = "1";

const at = (g: Item4x, condition: string, part?: string) => ({
  ruleId: `VD4-${condition}` as RuleId,
  condition,
  subject: part ? `${g.subject}:${part}` : g.subject,
});

interface Verdict {
  finding: Finding;
  /** The validator can never pass, so a disable set on it stays blocked. */
  neverPasses: boolean;
  /** D-12: it throws outside the try, so the validation's status never updates. */
  aborts: boolean;
}

const lengthOf = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/**
 * V4-08 and D-12 (`checkForValidationConditions`,
 * `element-helpers.ts:245-292`): an empty value fails every validator but
 * a custom one; a regex and a custom script are built outside the try.
 */
function validatorVerdict(
  g: Item4x,
  input: Tool4xInput,
  validator: Rec,
  index: number,
): Verdict {
  const part = `validator-${index + 1}`;
  const type = Number(validator.type);
  const base = { ...at(g, "V4-08", part), group: "Element" as const };
  const ok = (label: string): Verdict => ({
    finding: { ...base, label, status: "info" },
    neverPasses: false,
    aborts: false,
  });
  const never = (label: string, reason: string, fix: string): Verdict => ({
    finding: { ...base, label, status: "fail", reason, fix },
    neverPasses: true,
    aborts: false,
  });
  if (type === REQUIRED) return ok("Required: the value must not be empty");
  if (type === LENGTH) {
    const min = lengthOf(validator.minLength);
    const max = lengthOf(validator.maxLength);
    const label = "The length rule can be met";
    if (min === null && max === null) {
      return never(
        label,
        "The length rule has neither a minimum nor a maximum; the 4.x player then compares the length with an empty maximum, which no value passes, so the validation is never valid.",
        "In 4.x Studio, give the length rule a minimum or a maximum, publish and reload.",
      );
    }
    if (min !== null && max !== null && min > max) {
      return never(
        label,
        `The length rule asks for at least ${min} and at most ${max} characters, which no value meets, so the validation is never valid.`,
        "In 4.x Studio, correct the minimum and maximum length, publish and reload.",
      );
    }
    return ok(
      `Length: ${min ?? 1} to ${max ?? "any"} characters (an empty value fails)`,
    );
  }
  if (type === REGEX) {
    const regex = text(validator.regex);
    const outcome = regex
      ? (input.evidence.validatorRegex?.[regex] ?? "unavailable")
      : "unavailable";
    const d12 = { ...at(g, "D-12", part), group: "Element" as const };
    const label = "The format (regular expression) compiles";
    if (!regex) {
      return ok(
        "Format: empty, so any value that is not empty passes (`new RegExp` of nothing matches everything)",
      );
    }
    if (outcome === "invalid") {
      return {
        finding: {
          ...d12,
          label,
          status: "fail",
          reason:
            "The format is not a valid regular expression. The 4.x player builds it outside its try, so the whole check stops and the validation's status never updates; the error is only logged.",
          fix: "In 4.x Studio, correct the format, publish and reload.",
        },
        neverPasses: true,
        aborts: true,
      };
    }
    return outcome === "match" || outcome === "no_match"
      ? {
          finding: { ...d12, label, status: "pass" },
          neverPasses: false,
          aborts: false,
        }
      : {
          finding: {
            ...d12,
            label,
            status: "unknown",
            reason: "The regex worker did not check the format.",
          },
          neverPasses: false,
          aborts: false,
        };
  }
  if (type === CUSTOM) {
    const code = text(validator.code) ?? "";
    const d12 = { ...at(g, "D-12", part), group: "Element" as const };
    const label = "The custom validator can pass";
    const parsed = parseScript(code, WRAPPERS["validator-4x"]);
    if (!parsed.ok) {
      return {
        finding: {
          ...d12,
          label,
          status: "fail",
          reason: `The custom validator has a syntax error (line ${parsed.line}). The 4.x player compiles it outside its try, so the whole check stops and the validation's status never updates.`,
          fix: "In 4.x Studio, correct the custom validator, publish and reload.",
        },
        neverPasses: true,
        aborts: true,
      };
    }
    const constant = constantScriptResult(code, "validator-4x");
    if (constant === false) {
      return never(
        label,
        "The custom validator always returns a false value, so the validation is never valid.",
        "In 4.x Studio, correct the custom validator, publish and reload.",
      );
    }
    return constant === true
      ? {
          finding: { ...base, label, status: "pass" },
          neverPasses: false,
          aborts: false,
        }
      : {
          finding: {
            ...base,
            label,
            status: "unknown",
            reason:
              "The custom validator's result depends on the field; the Agent does not run customer code. A runtime error fails it.",
          },
          neverPasses: false,
          aborts: false,
        };
  }
  return never(
    "The validator's type is one the player knows",
    `The validator's type ${given(validator.type)} is unknown to the 4.x player, which fails it every time.`,
    "In 4.x Studio, re-create the validator, publish and reload.",
  );
}

/** V4-03: an identification type the player does not know never counts as present (`badges.helper.ts:198-224`). */
function fieldRow(g: Item4x, input: Tool4xInput): Finding {
  const type = Number(g.item.elementIdentificationType);
  if (FIELD_TYPES.has(type)) return elementRow(g, "V4-03", input.page);
  return {
    ...at(g, "V4-03"),
    group: "Element",
    label: "The field's identification type is one the player knows",
    status: "fail",
    reason: `The field is identified by type ${given(g.item.elementIdentificationType)}, which the 4.x player does not know, so the validation never runs.`,
    fix: "In 4.x Studio, select the field again, publish and reload.",
  };
}

/** V4-06 (`validations.selectors.ts:46-55`, `publishing.helpers.ts:43-62`): with publishing on, the locale's message, else locale 1's. */
function messageRow(
  g: Item4x,
  input: Tool4xInput,
  validators: Rec[],
): Finding | undefined {
  const publishing = publishing4x(input.evidence);
  if (publishing === "off") return undefined;
  const open = (finding: Finding) =>
    openUnlessFlagsRead([finding], publishing, "validation.json")[0];
  const locale = locale4x(input)?.id;
  const base = { ...at(g, "V4-06"), group: "Item" as const };
  const silent = validators.filter((v) => {
    const message = v.errorMessage;
    if (!isRec(message)) return !text(message);
    return (
      !(locale ? text(message[locale]) : undefined) &&
      !text(message[DEFAULT_LOCALE])
    );
  });
  if (silent.length === 0) {
    return open({
      ...base,
      label: "Each validator has a message to show",
      status: "pass",
    });
  }
  return open({
    ...base,
    label: "Each validator has a message to show",
    status: locale ? "fail" : "unknown",
    ...(locale ? {} : { candidate: true }),
    reason: `${silent.length} validator(s) have no message ${locale ? `for locale ${locale}` : "in the page's language (not read)"} nor in the default language, so a failed check shows no text.`,
    fix: "In 4.x Studio, give each validator a message in the default language, publish and reload.",
  });
}

/**
 * V4-09 and V4-10 (`validations.service.ts:366-395`,
 * `disable-element-set.helpers.ts:19-44`): the set comes from the active
 * frames in form.json; it is enabled only when every validation on it
 * passes, and starts blocked.
 */
function disableRows(
  g: Item4x,
  input: Tool4xInput,
  verdicts: Verdict[],
): Finding[] {
  const setId = g.item.disableElementsSetId;
  if (!g.item.isDisableElementsEnabled || setId == null) return [];
  const base = { ...at(g, "V4-09"), group: "Element" as const };
  const frames = records(jsonOf(input.evidence, "form.json"));
  const holder = frames.find((f) =>
    records(f.disableElementsSets).some((s) => String(s.id) === String(setId)),
  );
  const out: Finding[] = [];
  if (fileOf(input.evidence, "form.json").status === "ok" && !holder) {
    out.push({
      ...base,
      ...at(g, "V4-09", "set"),
      label: `Disable set ${String(setId)} is published on a page`,
      status: "fail",
      reason: `No page (frame) in form.json holds disable set ${String(setId)}, so the player disables nothing for "${g.name}".`,
      fix: "In 4.x Studio, publish the page that holds the disable set, or pick the set again, then reload.",
    });
  }
  const release = clientVersionOf4x(input.evidence, input.page);
  const offscreen = changedIn4x(release, DISABLE_SETS_OFFSCREEN_FROM);
  const lets =
    "the set is also released while the field is scrolled out of view or covered";
  const seen =
    offscreen === "after"
      ? ""
      : offscreen === "before"
        ? ` On Client ${release} ${lets} (fixed in ${DISABLE_SETS_OFFSCREEN_FROM}).`
        : ` Before Client ${DISABLE_SETS_OFFSCREEN_FROM} ${lets}${unknownRelease4x(release)}.`;
  const asks = asksClient(offscreen, release, input.page.mode);
  const label = `Disable set ${String(setId)} is released once the field is valid`;
  out.push(
    verdicts.some((v) => v.neverPasses)
      ? {
          ...base,
          label,
          status: "fail",
          reason: `A validator on "${g.name}" can never pass${verdicts.some((v) => v.aborts) ? " (or stops the check)" : ""}, so its disable set stays blocked for good.${seen}`,
          fix: "Fix the validator named above; the set is released once every validation on it passes.",
        }
      : {
          ...base,
          ...asks,
          label,
          ...(verdicts.length > 0 &&
          offscreen !== "after" &&
          input.reported === "not-blocking"
            ? {
                status: "unknown" as const,
                candidate: true,
                fix: `Scroll the field out of view and try to save. If that lets the save through, update the Client to ${DISABLE_SETS_OFFSCREEN_FROM} or later.`,
              }
            : { status: "info" as const }),
          reason:
            verdicts.length === 0
              ? "The validation has no validator, so it passes once the field is left, and then never blocks the set."
              : `Each validator starts unchecked, so the set starts blocked and is released once every validation on it passes. Released, the player removes \`disabled\` from the set's elements even if the page set it.${seen}`,
        },
  );
  return out;
}

/** @internal */
export function runValidation4x(input: Tool4xInput): GroupOutput {
  if (!input.symptoms.includes("S-VALIDATION")) return { rows: [], causes: [] };
  const item = namedItem4x(
    keptRows(fileOf(input.evidence, "validation.json")),
    input.query,
  );
  if (!item) {
    return collect(
      V,
      notPublishedRows4x(input, {
        family: "VD4",
        noun: "validation",
        file: "validation.json",
      }),
    );
  }
  const g: Item4x = {
    family: "VD4",
    noun: "validation",
    item,
    name: text(item.name) ?? String(item.id),
    subject: String(item.id),
  };
  const validators = records(item.validators);
  const verdicts = validators.map((v, i) => validatorVerdict(g, input, v, i));
  const out: Finding[] = [];
  const schedule = scheduleRow(g, "V4-01", input.now, "Local");
  if (schedule) out.push(schedule);
  out.push(
    frameRow(g, "V4-02", input.evidence, item.formId),
    fieldRow(g, input),
  );
  const rule = ruleRow(g, "V4-04", input.evidence);
  if (rule) out.push(rule);
  out.push(
    audienceRow(
      g,
      "V4-05",
      input,
      listedIn("validations", item.id),
      "its validations",
    ),
  );
  const message = messageRow(g, input, validators);
  if (message) out.push(message);
  out.push(
    validators.length === 0
      ? {
          ...at(g, "V4-07"),
          group: "Element",
          label: "No validator: the field passes once it is left",
          status: "unknown",
          candidate: true,
          reason: `"${g.name}" has no validator, so it accepts every value: it never marks the field and never blocks anything.`,
          fix: "In 4.x Studio, add a validator with the check and its message, publish and reload.",
          evidence: ["validation.json: validators is empty"],
        }
      : {
          ...at(g, "V4-07"),
          group: "Element",
          label:
            "Checks run when the field is left or typed in (any event for an element that is not a form field)",
          status: "info",
        },
    ...verdicts.map((v) => v.finding),
    ...disableRows(g, input, verdicts),
  );
  return collect(V, out);
}

export const validation4x: CheckGroupPack<Tool4xInput> = {
  id: "validation-4x",
  version: V,
  groups: ["Item", "Context", "Element", "Rules", "Audience"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "4.x" && symptom === "S-VALIDATION"
      ? [
          "app-data.json",
          "langs.json",
          "feature-flag.json",
          "validation.json",
          "form.json",
          "segments.json",
          "rules.json",
        ]
      : [],
  run: runValidation4x,
};
