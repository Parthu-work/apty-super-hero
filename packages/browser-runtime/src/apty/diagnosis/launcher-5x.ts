/**
 * The 5.x launcher rows (Phase 2, LN5) on the shared group shape. Publish,
 * segments and the visibility rule (L5-01) are the content check's rows;
 * an action the schema rejects (L5-06) is the schema cause. Paths are
 * under apty-dap `packages/` at `3f3adba`.
 */
import type { AptyVersion, CheckGroup, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupOutput,
} from "./check-group.js";
import {
  fileOf,
  isRec,
  labelOf,
  namesOf,
  type Rec,
  records,
  short,
  text,
} from "./pack-kit.js";
import { keptRows } from "./schema-causes.js";
import {
  elementFinding,
  namedItem,
  type ToolGroupInput,
  type ToolPage5x,
  toolLoadFinding,
} from "./tooltip-5x.js";
import type { RuleId } from "./types.js";

const V: AptyVersion = "5.x";
const DEFAULT_LOCALE = "en";
const CONTENT_TYPES = new Set(["URL", "VIDEO", "IMAGE", "DOCUMENT"]);

const row = (
  ruleId: string,
  condition: string,
  group: CheckGroup,
  subject: string,
) => ({ ruleId: ruleId as RuleId, condition, group, subject });

const actionOf = (launcher: Rec) =>
  isRec(launcher.launcherAction) ? launcher.launcherAction : {};

/** The segments in segment.json that list an item under a field (the target's own audience). */
function listedIn(input: ToolGroupInput, field: string, id: string): Rec[] {
  return keptRows(fileOf(input.evidence, "segment.json")).filter(
    (s) => Array.isArray(s[field]) && (s[field] as unknown[]).includes(id),
  );
}

/** A name for the reader's language or English (W5-16). */
function hasName(item: Rec, language: string | undefined): boolean {
  const rows = records(item.locales);
  const named = (code: string) =>
    rows.some((l) => l.locale === code && text(l.name) !== undefined);
  return named(DEFAULT_LOCALE) || (language ? named(language) : false);
}

/**
 * L5-02: the launcher is kept only if its target is published and passes
 * the help list's own checks (`cdn.service.ts:383-409,537-556`).
 */
function targetFinding(
  input: ToolGroupInput,
  launcher: Rec,
  subject: string,
): Finding {
  const base = row("LN5-L5-02", "L5-02", "Item", subject);
  const label = "The launcher's target is published for this environment";
  const action = actionOf(launcher);
  const type = text(action.launcherType) ?? "";
  const toolId = text(action.toolId) ?? "";
  if (type === "CUSTOM_SCRIPT") {
    return {
      ...base,
      label,
      status: "pass",
      evidence: ["a custom script: nothing else to publish"],
    };
  }
  const missing = (file: string, what: string): Finding => ({
    ...base,
    label,
    status: "fail",
    reason: `The ${what} the launcher opens (${short(toolId)}) is not in ${file}, so the player drops the launcher.`,
    fix: `In Studio, publish the ${what} to this environment, or point the launcher at a published one.`,
    evidence: [`${file}: no ${short(toolId)}`],
  });
  if (type === "POPUP") {
    const found = keptRows(fileOf(input.evidence, "popup.json")).some(
      (p) => text(p.sourceId) === toolId,
    );
    return found
      ? {
          ...base,
          label,
          status: "pass",
          evidence: [`popup.json: ${short(toolId)}`],
        }
      : missing("popup.json", "layout");
  }
  const workflow = type === "WORKFLOW_STEP";
  if (!workflow && !CONTENT_TYPES.has(type)) {
    return {
      ...base,
      label,
      status: "fail",
      reason: `The launcher's action type ${type || "(none)"} is not one the player opens, so it drops the launcher.`,
      fix: "In Studio, choose what the launcher opens again and publish.",
    };
  }
  const file = workflow ? "workflow.json" : "knowledge-content.json";
  const target = keptRows(fileOf(input.evidence, file)).find(
    (i) => text(i.sourceId) === toolId,
  );
  if (!target) return missing(file, workflow ? "workflow" : "content");
  const name = labelOf(target);
  if (workflow && !hasName(target, input.page.language)) {
    return {
      ...base,
      label,
      status: "fail",
      reason: `The workflow "${name}" has no name in English${input.page.language ? ` or ${input.page.language}` : ""}, so the help list drops it and the player drops the launcher with it.`,
      fix: `In Studio, give the workflow "${name}" a name and publish.`,
    };
  }
  const limited =
    text(target.visibilityRuleId) !== undefined ||
    listedIn(input, workflow ? "workflowIds" : "knowledgeContentIds", toolId)
      .length > 0;
  return limited
    ? {
        ...base,
        label,
        status: "unknown",
        candidate: true,
        reason: `The ${workflow ? "workflow" : "content"} "${name}" has its own segments or visibility rule; when it is hidden for this user, the player drops the launcher too.`,
        evidence: [`${file}: "${name}"`],
      }
    : { ...base, label, status: "pass", evidence: [`${file}: "${name}"`] };
}

/** L5-03: a BUTTON launcher needs a label in the reader's language or English (`mappers/launcher.mapper.ts:18-28`). */
function labelFinding(
  launcher: Rec,
  page: ToolPage5x,
  subject: string,
): Finding | undefined {
  if (launcher.type !== "BUTTON") return undefined;
  const base = row("LN5-L5-03", "L5-03", "Item", subject);
  const label = "The button has a label in the widget's language or in English";
  const labelled = records(launcher.locales).flatMap((l) =>
    text(l.buttonLabel) && text(l.locale) ? [String(l.locale)] : [],
  );
  if (labelled.includes(DEFAULT_LOCALE))
    return { ...base, label, status: "pass" };
  if (page.language) {
    return labelled.includes(page.language)
      ? { ...base, label, status: "pass" }
      : {
          ...base,
          label,
          status: "fail",
          reason: `The button has no ${page.language} label and no English one, so the player drops the launcher in ${page.language}.`,
          fix: `In Studio, add the button's ${page.language} or English label and publish.`,
        };
  }
  return {
    ...base,
    label,
    status: "unknown",
    candidate: true,
    reason: `The button has no English label, so it shows only in ${labelled.join(", ") || "no language"}; the widget's language decides.`,
  };
}

/** L5-04: what a click opens (`launcher.service.ts:34-65`; `tool-items-ipc.service.ts:184-191`). */
function launchFinding(launcher: Rec, subject: string): Finding {
  const action = actionOf(launcher);
  const toolId = short(text(action.toolId) ?? "");
  const label = (() => {
    switch (action.launcherType) {
      case "WORKFLOW_STEP":
        return `A click starts workflow ${toolId} at step ${short(text(action.stepId) ?? "")}`;
      case "POPUP":
        return `A click opens layout ${toolId}`;
      case "CUSTOM_SCRIPT":
        return "A click runs the launcher's script (5 s at most) and opens nothing";
      default:
        return `A click opens content ${toolId}`;
    }
  })();
  return {
    ...row("LN5-L5-04", "L5-04", "Launch", subject),
    label,
    status: "info",
  };
}

/** @internal */
export function runLauncher5x(input: ToolGroupInput): GroupOutput {
  if (!input.symptoms.includes("S-LAUNCHER")) return { rows: [], causes: [] };
  const out: Finding[] = [toolLoadFinding(input.page, "LN5")];
  const { item } = namedItem(input, "launcher.json");
  if (item) {
    const subject = text(item.sourceId) ?? namesOf(item)[0] ?? "";
    const labelRow = labelFinding(item, input.page, subject);
    const element = elementFinding(
      input.page,
      "LN5",
      "L5-05",
      "launcher",
      subject,
      item,
    );
    out.push(
      targetFinding(input, item, subject),
      ...(labelRow ? [labelRow] : []),
      launchFinding(item, subject),
      item.type === "ELEMENT"
        ? {
            ...element,
            ...(element.ruleId === "SEL-02"
              ? {}
              : {
                  label:
                    "The launcher's element is on the page (an element launcher has no icon: a click on the element launches)",
                }),
          }
        : element,
    );
  }
  return collect(V, out);
}

export const launcher5x: CheckGroupPack<ToolGroupInput> = {
  id: "launcher-5x",
  version: V,
  groups: ["Load", "Item", "Launch", "Element"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "5.x" && symptom === "S-LAUNCHER"
      ? [
          "app-data.json",
          "application-locales.json",
          "launcher.json",
          "workflow.json",
          "knowledge-content.json",
          "popup.json",
          "segment.json",
          "rule.json",
        ]
      : [],
  run: runLauncher5x,
};
