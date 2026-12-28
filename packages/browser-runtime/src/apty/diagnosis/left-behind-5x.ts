/**
 * What a move from 4.x to 5.x can leave behind in the published 5.x files
 * (rc-5.2.5 @7136bd44). Each is read from the files alone, so it is found
 * whether or not the message says that the tenant was migrated.
 */
import type { SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
} from "./check-group.js";
import { isHideRule } from "./content-not-visible.js";
import { pageKeysOf } from "./item-rules.js";
import {
  fileOf,
  isRec,
  jsonOf,
  labelOf,
  type Rec,
  records,
  resolveItems,
  text,
} from "./pack-kit.js";
import { stepsFileName5x } from "./steps-5x.js";
import { kindAsked } from "./too-much.js";
import { type ContentKind, KINDS } from "./types.js";
import type { PageFacts5x } from "./workflow-5x.js";

const SCRIPTS = "application-script.json";

type Input = GroupInputBase & { page?: PageFacts5x };

function itemAsked(
  { evidence, query }: Input,
  kind: ContentKind,
): Rec | undefined {
  const found = resolveItems(
    records(jsonOf(evidence, KINDS[kind].file)),
    query ?? "",
  );
  return query && found.length === 1 ? found[0] : undefined;
}

/** The named workflow's steps, or the one the SE named. */
function stepsAsked(input: Input): Rec[] {
  const workflow = itemAsked(input, "workflow");
  const file = workflow && stepsFileName5x(workflow);
  return records(file ? jsonOf(input.evidence, file) : undefined).filter(
    (s) => input.step === undefined || s.order === input.step,
  );
}

/**
 * A floating step with no `popupPosition` is drawn in the middle
 * (`FloatingStep.tsx:167`). Before rc-5.2.5 the migration wrote none
 * (`workflow.mapper.ts:1282-1308`).
 */
function centredSteps(input: Input): Finding[] {
  if (input.reported !== "misplaced") return [];
  const unset = stepsAsked(input).filter(
    (s) => s.stepType === "FLOATING" && !isRec(s.popupPosition),
  );
  if (unset.length === 0) return [];
  const orders = unset.map((s) => String(s.order)).join(", ");
  return [
    {
      ruleId: "ST5-12",
      condition: "ST5-12/5x",
      group: "Steps",
      subject: "position",
      label: `No position is stored for ${unset.length === 1 ? `step ${orders}` : `steps ${orders}`}`,
      status: "unknown",
      candidate: true,
      reason: `${unset.length === 1 ? `Step ${orders} is a floating step` : `Steps ${orders} are floating steps`} with no stored position, so the player draws ${unset.length === 1 ? "it" : "them"} in the middle of the page. Steps moved from 4.x often have none.`,
      fix: "In Studio, set where each of these steps should be, publish and reload.",
      evidence: [`popupPosition is empty on step ${orders}`],
    },
  ];
}

/** Nothing published: the file answers 404, or holds an empty list. */
function noScripts({ evidence }: Input): boolean {
  const file = fileOf(evidence, SCRIPTS);
  return (
    file.httpStatus === 404 ||
    file.status === "empty" ||
    (file.status === "ok" && Array.isArray(file.json) && file.json.length === 0)
  );
}

const DRAFTS =
  "The migration copies 4.x scripts as drafts, and a draft never runs.";
const PUBLISH_SCRIPTS =
  "In Studio, open the application scripts, check them, publish them and reload.";

/**
 * Application scripts are migrated as drafts only
 * (`application-script-target.repository.ts:43-77`), so a rule that reads
 * what they set is false until they are published.
 */
function draftScripts(input: Input): Finding[] {
  if (input.excess || !noScripts(input)) return [];
  const base = {
    ruleId: "SCR-27" as const,
    condition: "SCR-27/5x",
    label: "No application script is published",
    status: "unknown" as const,
    candidate: true,
    evidence: [
      `${SCRIPTS}: ${fileOf(input.evidence, SCRIPTS).httpStatus === 404 ? "HTTP 404" : "[]"}`,
    ],
    fix: PUBLISH_SCRIPTS,
  };
  if (input.symptoms.includes("S-SCRIPT")) {
    return [
      {
        ...base,
        group: "Scripts",
        subject: SCRIPTS,
        reason: `No application script is published here, so none runs. ${DRAFTS}`,
      },
    ];
  }
  const kind = kindAsked(input.symptoms);
  if (!kind || !input.query) return [];
  const seen = input.page?.augmentation;
  const present = new Set(seen?.state === "keys" ? seen.keys : []);
  return pageKeysOf(input.evidence, kind, input.query)
    .filter(({ key }) => !present.has(key))
    .map(({ key, rule }) => ({
      ...base,
      group: "Rules" as const,
      subject: key,
      reason: `The rule "${rule.name}" reads "${key}", which an application script sets, and no application script is published here. ${DRAFTS}`,
    }));
}

/** The element script's own words for another frame: `parent.document`, `window.top.document`, `frameElement`. */
const OTHER_FRAME =
  /(?<![.\w$])(?:(?:window|self|globalThis)\s*\.\s*)?(?:parent|top)\s*\.\s*(?:document|frames|window)\b|\bframeElement\b/;

const ELEMENT_SYMPTOMS: Partial<Record<SymptomId, ContentKind>> = {
  "S-TOOLTIP": "tooltip",
  "S-LAUNCHER": "launcher",
  "S-VALIDATION": "validation",
};

/**
 * 5.x runs an element script in the top page and in every frame, each
 * against its own document (`filter-iframe-tool-items.ts:47-52,79`;
 * `element-identification.ts:81-94`), where 4.x ran it in the item's frame.
 */
function otherFrameScripts(input: Input): Finding[] {
  if (input.excess || input.reported === "misplaced") return [];
  const stepping = input.symptoms.includes("S-STEP");
  const kind = input.symptoms
    .map((s) => ELEMENT_SYMPTOMS[s])
    .find((k) => k !== undefined);
  const item = kind && itemAsked(input, kind);
  const owners = [
    ...(stepping
      ? stepsAsked(input).map((s) => ({ name: `Step ${s.order}`, of: s }))
      : []),
    ...(item ? [{ name: `"${labelOf(item)}"`, of: item }] : []),
  ];
  return owners.flatMap(({ name, of }) => {
    const element = isRec(of.element) ? of.element : {};
    const script = text(element.customScript);
    return element.identificationType === "CUSTOM_SCRIPT" &&
      script &&
      OTHER_FRAME.test(script)
      ? [
          {
            ruleId: "SEL-19" as const,
            condition: "SEL-19/5x",
            group: "Element" as const,
            subject: `frame:${name}`,
            label: `${name}: its element script looks in another frame`,
            status: "unknown" as const,
            candidate: true,
            reason: `${name} is found by a script that reads the parent page. 4.x ran it in the item's own frame; 5.x runs it in the top page and in every frame, each on its own document, and a frame from another address refuses to be read. So it can find nothing, or something else.`,
            fix: "In Studio, write the script for the document the element is in (document.querySelector), or select the element with the picker, then publish.",
            evidence: ["customScript reads parent or top"],
          },
        ]
      : [];
  });
}

/** A Hide rule the page did not decide: 5.x reads Hide as Show (`rule-engine.mapper.ts:13-24`). */
function hideRule(input: Input): Finding[] {
  const kind = kindAsked(input.symptoms);
  const item = kind && itemAsked(input, kind);
  const ruleId = item && text(item.visibilityRuleId);
  if (input.excess || !item || !ruleId || !isHideRule(item)) return [];
  const rule = records(jsonOf(input.evidence, "rule.json")).find(
    (r) => r.id === ruleId,
  );
  const result = input.evidence.ruleEval?.results[ruleId] ?? "unknown";
  if (!rule || result !== "unknown") return [];
  const name = text(rule.name) ?? ruleId;
  return [
    {
      ruleId: "CNV-12",
      condition: "W5-22",
      group: "Rules",
      subject: "hide",
      label: `Visibility rule "${name}" was set to Hide`,
      status: "unknown",
      candidate: true,
      reason: `"${labelOf(item)}" was set to hide where "${name}" is true, but 5.x shows an item only while its rule is true. So it is hidden everywhere else.`,
      fix: `In Studio, turn the conditions of "${name}" around, so it is true where the item should show, then publish and reload.`,
      evidence: ["visibilityRuleAction HIDE"],
      variant: "hide",
    },
  ];
}

const RULED: ReadonlySet<SymptomId> = new Set([
  "S-LIST",
  "S-AUTO",
  "S-TOOLTIP",
  "S-LAUNCHER",
  "S-VALIDATION",
  "S-ANNOUNCE",
  "S-KC",
]);

export const leftBehind5x: CheckGroupPack<Input> = {
  id: "left-behind-5x",
  version: "5.x",
  groups: ["Rules", "Steps", "Element", "Scripts"],
  files: (version, symptom) =>
    version === "5.x" && (symptom === "S-SCRIPT" || RULED.has(symptom))
      ? [SCRIPTS]
      : [],
  run: (input) =>
    collect("5.x", [
      ...centredSteps(input),
      ...draftScripts(input),
      ...otherFrameScripts(input),
      ...hideRule(input),
    ]),
};
