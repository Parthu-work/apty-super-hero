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
import type { PageFacts5x } from "../diagnosis/workflow-5x.js";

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
  return collect(version, [
    ...findings,
    ...(version === "5.x"
      ? augmentationFindings(
          input.evidence,
          input.page as PageFacts5x | undefined,
        )
      : []),
    ...(version === "4.x"
      ? cspFindings(
          scripts4xOf(input),
          input.page as PageFacts4x | undefined,
          input.evidence,
        )
      : []),
  ]);
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** The top-level augmentation keys each 5.x rule and the user ID read, with who reads them. */
function augmentationUses(
  evidence: GroupInputBase["evidence"],
): Map<string, string> {
  const uses = new Map<string, string>();
  const visit = (node: unknown, owner: string) => {
    if (!isRec(node)) return;
    const left = node.left;
    if (
      node.type === "condition" &&
      isRec(left) &&
      left.source === "augmentation" &&
      typeof left.key === "string" &&
      left.key !== ""
    ) {
      const key = left.key.split(".")[0] as string;
      if (!uses.has(key)) uses.set(key, owner);
    }
    if (Array.isArray(node.children)) {
      for (const child of node.children) visit(child, owner);
    }
  };
  const rules = evidence.files["rule.json"];
  if (rules?.status === "ok" && Array.isArray(rules.json)) {
    for (const rule of rules.json.filter(isRec)) {
      visit(rule.definition, `rule "${String(rule.name ?? rule.id ?? "?")}"`);
    }
  }
  const appData = evidence.files["app-data.json"];
  const ident =
    appData?.status === "ok" &&
    isRec(appData.json) &&
    isRec(appData.json.config)
      ? appData.json.config.userIdentificationConfig
      : undefined;
  if (
    isRec(ident) &&
    ident.type === "Augmentation" &&
    typeof ident.value === "string" &&
    ident.value
  ) {
    const key = ident.value.split(".")[0] as string;
    if (!uses.has(key)) uses.set(key, "the user ID (userIdentificationConfig)");
  }
  return uses;
}

/**
 * SCR-10: each augmentation key a 5.x rule or the user ID reads must be one
 * the page's `window.aptyAugmentation` holds. DOM_CHANGE scripts merge their
 * results into it (apty-dap @3f3adba
 * `player-rule-evaluation.bindings.ts:132-184`,
 * `window-ipc-handles.service.ts:62-75`). The keys are read in the MAIN
 * world; nothing runs.
 */
function augmentationFindings(
  evidence: GroupInputBase["evidence"],
  page: PageFacts5x | undefined,
): Finding[] {
  const uses = augmentationUses(evidence);
  const seen = page?.augmentation;
  if (uses.size === 0 || !seen) return [];
  const out: Finding[] = [];
  if (seen.state === "unreadable") {
    return [
      {
        ruleId: "SCR-10",
        condition: "SCR-10/5x",
        group: "Scripts",
        label:
          "The page's augmentation could not be read without running page code",
        status: "unknown",
        candidate: true,
        reason:
          "window.aptyAugmentation is a getter on this page, so its keys were not read.",
        subject: "augmentation",
        cardPageId: CARD_PAGE_ID,
      },
    ];
  }
  const present = new Set(seen.state === "keys" ? seen.keys : []);
  for (const [key, owner] of uses) {
    if (present.has(key)) continue;
    out.push({
      ruleId: "SCR-10",
      condition: "SCR-10/5x",
      group: "Scripts",
      label: `Augmentation key "${key}" is missing on this page`,
      status: "fail",
      reason: `Key "${key}" is used by ${owner}, but the page's window.aptyAugmentation has no such key, so no DOM_CHANGE script produced it here and the value reads as missing.`,
      fix: "Check the application's DOM_CHANGE script that should set this key, or the key's name in the rule.",
      evidence: [
        `window.aptyAugmentation: ${seen.state === "keys" ? `${seen.keys.length} keys` : "absent"}`,
      ],
      subject: `augmentation:${key}`,
      cardPageId: CARD_PAGE_ID,
    });
  }
  if (
    seen.state === "absent" &&
    page?.widgetPresent === true &&
    out.length > 0
  ) {
    out.push({
      ruleId: "SCR-10",
      condition: "C-9",
      group: "Scripts",
      label: "No augmentation at all while the widget is on the page",
      status: "info",
      reason:
        "The widget is on the page but window.aptyAugmentation is not: the player's window script may not be running (see C-9).",
      subject: "augmentation:c-9",
      cardPageId: CARD_PAGE_ID,
    });
  }
  return out;
}

const scripts4xOf = (
  input: GroupInputBase & { page?: PageFacts4x | unknown },
) =>
  inventory(
    "4.x",
    filesOf(input.evidence),
    (input.page as PageFacts4x | undefined)?.mode,
  );

/**
 * SCR-12: the page CSP stops what a 4.x script type needs (apty-assist
 * @bbb4cbc): segment-js in Extension mode runs as `new Function` in the
 * page, falling back to an inline `<script>` (`window.var.js:15-53,65-77`);
 * injected rule, element and activity scripts use the page's `Function`
 * (`rule-engine.service.ts:238-246`, `element-helpers.ts:38-57`,
 * `activities.helper.ts:137-157`); custom-css.css is an inline `<style>`
 * (`custom-theme.service.ts:27-37`). 5.x runs scripts in Sval, which needs
 * no `unsafe-eval`. With no policy known the row is "?".
 */
function cspFindings(
  scripts: ReturnType<typeof scripts4xOf>,
  page: PageFacts4x | undefined,
  evidence: GroupInputBase["evidence"],
): Finding[] {
  const allows = page?.cspAllows ?? {};
  const out: Finding[] = [];
  const add = (
    subject: string,
    owner: string,
    needs: string,
    allowed: boolean | undefined,
  ) => {
    if (allowed === true) return;
    out.push({
      ruleId: "SCR-12",
      condition: "SCR-12/4x",
      group: "Scripts",
      label:
        allowed === false
          ? `${owner}: the page CSP blocks it (needs ${needs})`
          : `${owner}: whether the page CSP allows ${needs} is not known`,
      status: allowed === false ? "fail" : "unknown",
      ...(allowed === false
        ? {
            reason: `${owner} needs ${needs}, which this page's Content-Security-Policy does not allow, so the player cannot run or apply it.`,
            fix: `Allow ${needs} in the page's CSP for the Apty player, or move the logic out of this script.`,
          }
        : {
            candidate: true,
            reason:
              "Neither the page's CSP header nor a <meta> policy was read.",
          }),
      subject: `csp:${subject}`,
      cardPageId: CARD_PAGE_ID,
    });
  };
  const or = (a: boolean | undefined, b: boolean | undefined) =>
    a === true || b === true
      ? true
      : a === false && b === false
        ? false
        : undefined;
  for (const script of scripts) {
    if (script.source.trim() === "") continue;
    if (script.kind === "segment" && page?.mode !== "injected") {
      add(
        script.id,
        "segment-js.js",
        "'unsafe-eval' or inline scripts",
        or(allows.eval, allows.inlineScript),
      );
    }
    if (
      page?.mode === "injected" &&
      (script.kind === "rule" ||
        script.kind === "element" ||
        script.kind === "activity")
    ) {
      add(
        script.id,
        `${script.owner} → ${script.field}`,
        "'unsafe-eval'",
        allows.eval,
      );
    }
  }
  const css = evidence.files["custom-css.css"];
  if (css?.status === "ok" && css.text?.trim()) {
    add("custom-css", "custom-css.css", "inline styles", allows.inlineStyle);
  }
  return out;
}

export const scripts5x: CheckGroupPack<
  GroupInputBase & { page?: PageFacts5x }
> = {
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
          "custom-css.css",
          "activities.json",
          ...(STEP_SYMPTOMS.has(symptom) && context?.itemId
            ? [flowStepsFile(context.itemId)]
            : []),
        ],
  run: (input) => runScripts("4.x", input),
};
