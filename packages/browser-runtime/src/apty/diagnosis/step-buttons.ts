/**
 * What a button or link in a workflow step's balloon opens. The player
 * looks the target up at the click, and when it is not there it does
 * nothing and says nothing on the page:
 * - 5.x: `workflow-engine.service.ts:519-540,851-883` and
 *   `cdn.service.ts:438-452` (apty-dap `packages/`, 7136bd44): a workflow
 *   must be published and pass its own visibility rule, any other content
 *   must be published;
 * - 4.x: `announcement-cta.effects.ts:89-94,164-175` and
 *   `announcements.effects.ts:340-398` (apty-assist `player3.0/src/`,
 *   bbb4cbc): a flow must be published with a name in the reader's language
 *   and be in the user's segments, knowledge content the last too.
 */
import type { AptyVersion, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
} from "./check-group.js";
import { flowStepsFile, resolveFlows } from "./content-not-visible-4x.js";
import { audienceRow, listedIn, type Tool4xInput } from "./item-gates-4x.js";
import { locale4x } from "./load-4x.js";
import {
  fileOf,
  isRead,
  isRec,
  jsonOf,
  labelOf,
  type Rec,
  records,
  resolveItems,
  short,
  text,
} from "./pack-kit.js";
import { keptRows } from "./schema-causes.js";
import { stepsFileName5x } from "./steps-5x.js";
import type { RuleId } from "./types.js";

interface Target {
  file: string;
  what: string;
}

const TARGETS_5X: Record<string, Target> = {
  WORKFLOW_STEP: { file: "workflow.json", what: "workflow" },
  POPUP: { file: "popup.json", what: "layout" },
  ...Object.fromEntries(
    ["URL", "VIDEO", "IMAGE", "DOCUMENT"].map((type) => [
      type,
      { file: "knowledge-content.json", what: "content" },
    ]),
  ),
};
/** `AnnouncementType` (`common-models.types.ts:776-781`). */
const TARGETS_4X: Record<string, Target> = {
  "0": { file: "flow.json", what: "workflow" },
  "1": { file: "knowledge-content.json", what: "content" },
  "2": { file: "knowledge-content.json", what: "content" },
};

const base = (version: AptyVersion, n: string, subject: string) => ({
  ruleId: `SB${version[0]}-${n}` as RuleId,
  condition: `SB${version[0]}-${n}`,
  group: "Steps" as const,
  subject,
});

const notRead = (
  version: AptyVersion,
  subject: string,
  button: string,
  file: string,
  status: string,
): Finding => ({
  ...base(version, "01", subject),
  label: `${button}: its target is not checked`,
  status: "unknown",
  reason: `${file} was not read (${status}).`,
});

const missing = (
  version: AptyVersion,
  subject: string,
  button: string,
  { file, what }: Target,
  id: string,
): Finding => ({
  ...base(version, "01", subject),
  label: `${button}: its target is published`,
  status: "fail",
  reason: `${button} opens ${what} ${id}, which is not published here, so a click on it does nothing.`,
  fix: `In Studio, publish that ${what} to this environment, or point the button at a published one and publish the workflow.`,
  evidence: [`${file}: no ${id}`],
});

/** Every workflow step's buttons in the steps the SE means. */
function buttons5x(input: GroupInputBase): Finding[] {
  const { evidence, query } = input;
  const [workflow, ...others] = query
    ? resolveItems(records(jsonOf(evidence, "workflow.json")), query)
    : [];
  const file = workflow && stepsFileName5x(workflow);
  if (!file || others.length > 0) return [];
  return records(jsonOf(evidence, file)).flatMap((step) =>
    input.step !== undefined && step.order !== input.step
      ? []
      : records(step.ctas).flatMap((cta) => button5x(input, step, cta)),
  );
}

function button5x(input: GroupInputBase, step: Rec, cta: Rec): Finding[] {
  const target = TARGETS_5X[text(cta.launcherType) ?? ""];
  const id = isRec(cta.target) ? text(cta.target.toolId) : undefined;
  if (!target || !id) return [];
  const locales = records(cta.locales);
  const label = text(
    (locales.find((l) => l.locale === "en") ?? locales[0])?.label,
  );
  const button = `Step ${String(step.order)}'s button${label ? ` "${label}"` : ""}`;
  const subject = `button:${text(cta.id) ?? id}`;
  const file = fileOf(input.evidence, target.file);
  if (!isRead(file)) {
    return [notRead("5.x", subject, button, target.file, file.status)];
  }
  const found = keptRows(file).find((row) => text(row.sourceId) === id);
  if (!found) return [missing("5.x", subject, button, target, short(id))];
  const name = labelOf(found);
  const pass: Finding = {
    ...base("5.x", "01", subject),
    label: `${button} opens "${name}", which is published`,
    status: "pass",
  };
  if (target.what !== "workflow") return [pass];
  const results = input.evidence.ruleEval?.results ?? {};
  const segments = keptRows(fileOf(input.evidence, "segment.json")).filter(
    (s) => Array.isArray(s.workflowIds) && s.workflowIds.includes(id),
  );
  const states = segments.map((s) =>
    s.isActive === false ? false : results[text(s.ruleId) ?? ""],
  );
  const names = segments.map(labelOf).join(", ");
  const out = states.every((state) => state === false);
  const audience: Finding[] =
    segments.length === 0 || states.includes(true)
      ? []
      : [
          {
            ...base("5.x", "02", `${subject}:segment`),
            label: `"${name}" is open to this user`,
            ...(out
              ? { status: "fail" as const }
              : { status: "unknown" as const, candidate: true }),
            reason: `${button} opens "${name}" only for users in ${names}. ${out ? "This user is not in it, so a click does nothing." : "For anyone else a click does nothing, and whether this user is in it was not decided."}`,
            fix: `Add the user to that segment, or give "${name}" the same segments as this workflow, and publish.`,
            evidence: [`segment.json: ${names} lists "${name}"`],
            variant: "segment",
          },
        ];
  const ruleId = text(found.visibilityRuleId);
  const result = ruleId && results[ruleId];
  if (!ruleId || result === true) return [pass, ...audience];
  const rule = records(jsonOf(input.evidence, "rule.json")).find(
    (r) => r.id === ruleId,
  );
  const ruleName = text(rule?.name) ?? short(ruleId);
  return [
    pass,
    {
      ...base("5.x", "02", subject),
      label: `"${name}" passes its own visibility rule here`,
      ...(result === false
        ? { status: "fail" as const }
        : { status: "unknown" as const, candidate: true }),
      reason: `${button} opens "${name}" only while its rule "${ruleName}" is true. ${result === false ? "It is false here now, so a click does nothing." : "Whether it is true here was not decided; where it is false, a click does nothing."}`,
      fix: `Check the rule "${ruleName}" on this page, or change it in Studio so "${name}" may open from here, and publish.`,
      evidence: [`workflow.json: "${name}" has rule "${ruleName}"`],
    },
    ...audience,
  ];
}

function buttons4x(input: Tool4xInput): Finding[] {
  const { evidence, query } = input;
  const [flow, ...others] = query
    ? resolveFlows(records(jsonOf(evidence, "flow.json")), query)
    : [];
  if (!flow || others.length > 0) return [];
  return records(jsonOf(evidence, flowStepsFile(String(flow.id)))).flatMap(
    (step, i) =>
      input.step !== undefined && i + 1 !== input.step
        ? []
        : records(step.CTA).flatMap((cta) => button4x(input, i + 1, cta)),
  );
}

const lowerFirst = (s: string) => `${s.charAt(0).toLowerCase()}${s.slice(1)}`;

function button4x(input: Tool4xInput, n: number, cta: Rec): Finding[] {
  const tool = isRec(cta.tool) ? cta.tool : {};
  const target = TARGETS_4X[String(tool.toolType)];
  if (!target || !tool.toolId) return [];
  const id = String(tool.toolId);
  const label = text(cta.label);
  const button = `Step ${n}'s button${label ? ` "${label}"` : ""}`;
  const subject = `button:${n}:${text(cta.id) ?? id}`;
  const file = fileOf(input.evidence, target.file);
  if (!isRead(file)) {
    return [notRead("4.x", subject, button, target.file, file.status)];
  }
  const flow = target.what === "workflow";
  const { evidence } = input;
  const found = (flow ? keptRows(file) : records(file.json)).find(
    (row) => String(row.id) === id,
  );
  if (!found) return [missing("4.x", subject, button, target, id)];
  const locale = flow ? locale4x(input)?.id : undefined;
  const names = isRec(found.name) ? found.name : {};
  const name =
    text(names[String(locale)]) ??
    Object.values(names).map(text).find(Boolean) ??
    text(found.name) ??
    id;
  if (locale !== undefined && !text(names[String(locale)])) {
    return [
      {
        ...base("4.x", "01", subject),
        label: `${button}: its target has a name in this language`,
        status: "fail",
        reason: `${button} opens "${name}", which has no name for locale ${locale}, so a click on it does nothing in this language.`,
        fix: `In 4.x Studio, translate the name of "${name}" into this language, publish and reload.`,
        evidence: [`flow.json: ${id} has no name for locale ${locale}`],
        variant: "language",
      },
    ];
  }
  const unnamed =
    flow && locale === undefined
      ? records(jsonOf(evidence, "langs.json")).filter(
          (l) => !text(names[String(l.id)]),
        )
      : [];
  return [
    {
      ...base("4.x", "01", subject),
      label: `${button} opens "${name}", which is published`,
      ...(unnamed.length === 0
        ? { status: "pass" as const }
        : {
            status: "unknown" as const,
            candidate: true,
            reason: `"${name}" has no name for ${unnamed.map((l) => text(l.name) ?? `locale ${String(l.id)}`).join(", ")}. A user in ${unnamed.length === 1 ? "that language" : "one of those languages"} gets nothing from ${lowerFirst(button)}, and this page's language was not read.`,
            fix: `In 4.x Studio, translate the name of "${name}", publish and reload.`,
            variant: "language",
          }),
    },
    {
      ...audienceRow(
        {
          family: "SB4",
          item: found,
          name,
          noun: flow ? "workflow" : "knowledge content",
          subject,
        },
        "02",
        input,
        listedIn(flow ? "flows" : "knowledgeContents", id),
        flow ? "Workflows" : "Knowledge content",
      ),
      ...base("4.x", "02", subject),
    },
  ];
}

const STEP_SYMPTOMS: ReadonlySet<SymptomId> = new Set(["S-LAUNCH", "S-STEP"]);

const pack = <I extends GroupInputBase>(
  version: AptyVersion,
  files: string[],
  run: (input: I) => Finding[],
): CheckGroupPack<I> => ({
  id: `step-buttons-${version[0]}x`,
  version,
  groups: ["Steps"],
  files: (v, symptom) =>
    v === version && STEP_SYMPTOMS.has(symptom) ? files : [],
  run: (input) => {
    if (
      input.reported !== "step-button" ||
      !input.symptoms.some((s) => STEP_SYMPTOMS.has(s))
    ) {
      return { rows: [], causes: [] };
    }
    const found = run(input);
    return collect(
      version,
      found.length > 0 || !input.query
        ? found
        : [
            {
              ...base(version, "01", "button"),
              label: `${input.step ? `Step ${input.step}` : "This workflow"} has a button of its own that opens something`,
              status: "info",
              reason:
                "The published steps hold no such button. If one shows, the page has older content: reload it and try again.",
            },
          ],
    );
  },
});

export const stepButtons5x = pack(
  "5.x",
  ["knowledge-content.json", "popup.json"],
  buttons5x,
);
export const stepButtons4x = pack(
  "4.x",
  ["knowledge-content.json", "segments.json", "langs.json"],
  buttons4x,
);
