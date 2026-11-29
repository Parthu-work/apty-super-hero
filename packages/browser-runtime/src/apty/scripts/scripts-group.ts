/**
 * The Scripts group (SE flow WP16): the static checks on the customer
 * scripts in the case's files, for both versions. It reads the files the
 * case fetched, parses each script with the player's wrapper and never runs
 * any of them (O-4 off). A row names the script by its owner and field and
 * never prints it.
 */
import {
  type AptyVersion,
  type InventoryFile,
  inventory,
  type SymptomId,
  scriptVerdicts,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type FilesContext,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "../diagnosis/check-group.js";
import { flowStepsFile } from "../diagnosis/content-not-visible-4x.js";
import type { PageFacts4x } from "../diagnosis/page-facts-4x.js";

const CARD_PAGE_ID = "1496842241";
/** The coverage-manifest condition of a rule for the version (`SCR-02/5x`); a script with no problem is SCR-02's. */
const conditionOf = (ruleId: string, version: AptyVersion) =>
  `${ruleId === "SCR-OK" ? "SCR-02" : ruleId}/${version === "4.x" ? "4x" : "5x"}`;

const STEP_SYMPTOMS = new Set<SymptomId>(["S-LAUNCH", "S-STEP"]);

function filesOf(evidence: GroupInputBase["evidence"]): InventoryFile[] {
  return Object.values(evidence.files)
    .filter((f) => f.status === "ok" || f.status === "empty")
    .map((f) => ({
      name: f.name,
      ...(f.json !== undefined ? { json: f.json } : {}),
      ...(f.text !== undefined ? { text: f.text } : {}),
    }));
}

function runScripts(
  version: AptyVersion,
  input: GroupInputBase & { page?: PageFacts4x | unknown },
): GroupOutput {
  const mode =
    version === "4.x"
      ? (input.page as PageFacts4x | undefined)?.mode
      : undefined;
  const findings: Finding[] = inventory(
    version,
    filesOf(input.evidence),
    mode,
  ).flatMap((script) =>
    scriptVerdicts(script).map(
      (verdict): Finding => ({
        ruleId: verdict.ruleId,
        condition: conditionOf(verdict.ruleId, version),
        group: "Scripts",
        label: verdict.summary,
        status: verdict.status,
        evidence: verdict.evidence,
        ...(verdict.fix ? { fix: verdict.fix, reason: verdict.summary } : {}),
        subject: `${script.id}:${verdict.ruleId}`,
        cardPageId: CARD_PAGE_ID,
      }),
    ),
  );
  return collect(version, findings);
}

export const scripts5x: CheckGroupPack<GroupInputBase> = {
  id: "scripts-5x",
  version: "5.x",
  groups: ["Scripts"],
  files: (version: AptyVersion, symptom: SymptomId, context?: FilesContext) =>
    version !== "5.x"
      ? []
      : [
          "rule.json",
          ...(STEP_SYMPTOMS.has(symptom) && context?.itemId
            ? [`workflow-${context.itemId}.json`]
            : []),
        ],
  run: (input) => runScripts("5.x", input),
};

export const scripts4x: CheckGroupPack<
  GroupInputBase & { page?: PageFacts4x }
> = {
  id: "scripts-4x",
  version: "4.x",
  groups: ["Scripts"],
  files: (version: AptyVersion, symptom: SymptomId, context?: FilesContext) =>
    version !== "4.x"
      ? []
      : [
          "rules.json",
          "segment-js.js",
          ...(STEP_SYMPTOMS.has(symptom) && context?.itemId
            ? [flowStepsFile(context.itemId)]
            : []),
        ],
  run: (input) => runScripts("4.x", input),
};
