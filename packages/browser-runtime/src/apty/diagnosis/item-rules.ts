/**
 * The rules that decide one item, as published, for a question about them
 * ("what is the entry point rule for …"): each rule with its conditions
 * (type, operator and value, the value masked by the redaction mode) and
 * its result on this page: true, false, or not decided with why. Nothing is
 * guessed: a rule the Agent cannot decide says so.
 *
 * 5.x: the item's visibility rule, the rules of the active segments that
 * list it, and, for a workflow whose steps file was read, its entry-point
 * rules; decided by `rule-results.ts` when the page's values were read.
 * 4.x: the item's attached rule (decided by the player's closed rules
 * engine) and the segments that list it (decided from the tenant's segment
 * script); the Agent decides neither.
 */
import type { rules } from "@apty/agent-core";
import { names4x } from "./named-item.js";
import {
  fileOf,
  isRead,
  isRec,
  looks4x,
  type Rec,
  records,
  resolveItems,
  text,
  texts,
} from "./pack-kit.js";
import { decidingText, shown } from "./rule-rows.js";
import { keptRows } from "./schema-causes.js";
import { stepsFileName5x } from "./steps-5x.js";
import {
  type ClientEvidence,
  type ContentKind,
  type ItemRule,
  type ItemRuleCondition,
  KINDS,
} from "./types.js";

export const FILES_4X: Record<
  ContentKind,
  { file: string; segmentField?: string }
> = {
  workflow: { file: "flow.json", segmentField: "flows" },
  tooltip: { file: "tooltip.json", segmentField: "tooltips" },
  launcher: { file: "launcher.json", segmentField: "launchers" },
  announcement: { file: "announcement.json", segmentField: "announcements" },
  validation: { file: "validation.json", segmentField: "validations" },
  checklist: { file: "onboarding.json" },
  knowledgeContent: {
    file: "knowledge-content.json",
    segmentField: "knowledgeContents",
  },
};

const NOT_READ_5X =
  "the page's values for this rule were not read, so it is not decided";
const NOT_REACHED = "not reached: the rule was decided by an earlier condition";
const CLOSED_4X =
  "the 4.x player decides its rules with its closed rules engine, which the Agent does not run";
const SEGMENT_SCRIPT_4X =
  "a 4.x segment's keys come from the tenant's segment script, which the Agent does not run";

const operandText = (op: unknown, source: string, key: string): string => {
  if (!isRec(op)) return "";
  if (op.kind === "var") {
    return op.source === "customScript"
      ? "custom script"
      : `${String(op.source)}.${String(op.key)}`;
  }
  return shown(op.value, source, key);
};

/** Each condition of a 5.x rule's definition, in the order the player reads them. */
function conditions5x(definition: unknown): Rec[] {
  if (!isRec(definition)) return [];
  if (definition.type === "condition") return [definition];
  return Array.isArray(definition.children)
    ? definition.children.flatMap(conditions5x)
    : [];
}

function rule5x(
  role: ItemRule["role"],
  ruleId: string,
  known: Rec[] | undefined,
  evaluation: ClientEvidence["ruleEval"],
  label?: string,
): ItemRule {
  const rule = known?.find((r) => text(r.id) === ruleId);
  const name = label ?? text(rule?.name) ?? ruleId;
  if (!rule) {
    return {
      role,
      name,
      result: "unknown",
      why: known
        ? "rule.json does not hold this rule"
        : "rule.json was not read",
      conditions: [],
    };
  }
  const traces = [...(evaluation?.traces[ruleId] ?? [])];
  const conditions: ItemRuleCondition[] = conditions5x(rule.definition).map(
    (c) => {
      const left = isRec(c.left) ? c.left : {};
      const source = String(left.source ?? "");
      const key = String(left.key ?? "");
      const at = traces.findIndex(
        (t) =>
          t.source === source && t.key === key && t.operator === c.operator,
      );
      const trace: rules.ConditionTrace | undefined =
        at >= 0 ? traces.splice(at, 1)[0] : undefined;
      const base = {
        type: source === "customScript" ? "custom script" : `${source}.${key}`,
        operator: String(c.operator ?? ""),
        value: c.right == null ? "" : operandText(c.right, source, key),
      };
      if (!evaluation) return { ...base, result: "unknown", why: NOT_READ_5X };
      if (!trace) return { ...base, result: "unknown", why: NOT_REACHED };
      return trace.result === "unknown"
        ? {
            ...base,
            result: "unknown",
            why: trace.why ?? "its value was not read",
          }
        : { ...base, result: trace.result === true };
    },
  );
  const result = evaluation?.results[ruleId] ?? "unknown";
  return {
    role,
    name,
    result,
    ...(result === "unknown"
      ? {
          why: evaluation
            ? decidingText(evaluation, ruleId) ||
              "the rule's definition does not have the rule grammar's shape"
            : NOT_READ_5X,
        }
      : {}),
    conditions,
  };
}

function itemRules5x(
  evidence: ClientEvidence,
  kind: ContentKind,
  query: string,
): ItemRule[] | undefined {
  const spec = KINDS[kind];
  const [item, ...others] = resolveItems(
    records(
      fileOf(evidence, spec.file).status === "ok"
        ? fileOf(evidence, spec.file).json
        : undefined,
    ),
    query,
  );
  if (!item || others.length > 0) return undefined;
  const ruleFile = fileOf(evidence, "rule.json");
  const known = isRead(ruleFile) ? keptRows(ruleFile) : undefined;
  const evaluation = evidence.ruleEval;
  const found: ItemRule[] = [];
  const visibility = text(item.visibilityRuleId);
  if (visibility) {
    found.push(rule5x("visibility", visibility, known, evaluation));
  }
  const sourceId = text(item.sourceId) ?? text(item.id) ?? "";
  const segmentFile = fileOf(evidence, "segment.json");
  if (!isRead(segmentFile)) {
    found.push({
      role: "segment",
      name: "segment.json",
      result: "unknown",
      why: `segment.json was not read (${segmentFile.status}), so the segments that limit this item and their rules are not known`,
      conditions: [],
    });
  }
  const segments = records(
    isRead(segmentFile) ? segmentFile.json : undefined,
  ).filter(
    (s) =>
      s.isActive !== false && texts(s[spec.segmentField]).includes(sourceId),
  );
  for (const segment of segments) {
    const ruleId = text(segment.ruleId);
    if (ruleId) {
      found.push(
        rule5x("segment", ruleId, known, evaluation, text(segment.name)),
      );
    }
  }
  if (kind === "workflow") {
    // Only this workflow's own steps file: another workflow's entry points are not its rules.
    const name = stepsFileName5x(item);
    const file = name ? fileOf(evidence, name) : undefined;
    if (!file || !isRead(file)) {
      found.push({
        role: "entryPoint",
        name: name ?? "its steps file",
        result: "unknown",
        why: `the workflow's steps file was not read (${file?.status ?? "no sourceId"}), so its entry-point rules are not known`,
        conditions: [],
      });
      return found;
    }
    for (const step of records(file.json)) {
      const ruleId = text(step.entryPointRuleId);
      if (ruleId && step.enableEntryPoint === true) {
        found.push(rule5x("entryPoint", ruleId, known, evaluation));
      }
    }
  }
  return found;
}

/** A 4.x rule's inputs, by pool: what it reads, never a script's code. */
function conditions4x(rule: Rec): ItemRuleCondition[] {
  const pools = isRec(rule.ruleContextPool) ? rule.ruleContextPool : {};
  const pool = (name: string) =>
    isRec(pools[name]) ? Object.entries(pools[name] as Rec) : [];
  const open = { result: "unknown" as const, why: CLOSED_4X };
  return [
    ...pool("customScriptPool").map(() => ({
      type: "custom script",
      operator: "returns",
      value: "(code not shown)",
      ...open,
    })),
    ...pool("elementPool").map(([key, element]) => ({
      type: "element",
      operator: "is on the page",
      value: shown(
        (isRec(element) && isRec(element.label)
          ? text(element.label.text)
          : undefined) ?? key,
        "element",
        key,
      ),
      ...open,
    })),
    ...pool("windowPool").map(([key]) => ({
      type: `window.${key}`,
      operator: "is read",
      value: "",
      ...open,
    })),
  ];
}

function itemRules4x(
  evidence: ClientEvidence,
  kind: ContentKind,
  query: string,
): ItemRule[] | undefined {
  const spec = FILES_4X[kind];
  const items = records(
    fileOf(evidence, spec.file).status === "ok"
      ? fileOf(evidence, spec.file).json
      : undefined,
  );
  const wanted = query.trim().toLowerCase();
  const matching = items.filter(
    (i) =>
      String(i.id) === query.trim() ||
      names4x(i).some((n) => n.trim().toLowerCase() === wanted),
  );
  const [item, ...others] = matching;
  if (!item || others.length > 0) return undefined;
  const found: ItemRule[] = [];
  const attached = isRec(item.attachedRule) ? item.attachedRule : undefined;
  if (attached?.id != null) {
    const id = String(attached.id);
    const rule = records(
      fileOf(evidence, "rules.json").status === "ok"
        ? fileOf(evidence, "rules.json").json
        : undefined,
    ).find((r) => String(r.id) === id);
    found.push({
      role: "visibility",
      name: text(rule?.name) ?? id,
      result: "unknown",
      why: rule
        ? CLOSED_4X
        : "rules.json does not hold this rule, or was not read",
      conditions: rule ? conditions4x(rule) : [],
    });
  }
  const field = spec.segmentField;
  const segments = field
    ? records(
        fileOf(evidence, "segments.json").status === "ok"
          ? fileOf(evidence, "segments.json").json
          : undefined,
      ).filter(
        (s) =>
          Array.isArray(s[field]) &&
          (s[field] as unknown[]).some((x) => String(x) === String(item.id)),
      )
    : [];
  for (const segment of segments) {
    const groups = Array.isArray(segment.conditions) ? segment.conditions : [];
    found.push({
      role: "segment",
      name: text(segment.name) ?? String(segment.id),
      result: "unknown",
      why: SEGMENT_SCRIPT_4X,
      conditions: groups.flatMap((group) =>
        (Array.isArray(group) ? group : []).flatMap((c) => {
          if (!isRec(c)) return [];
          const key = String(c.key ?? "");
          return [
            {
              type: `${text(c.category) ?? "user"}.${key}`,
              operator: String(c.relation ?? ""),
              value: shown(c.value, "segment", key),
              result: "unknown" as const,
              why: SEGMENT_SCRIPT_4X,
            },
          ];
        }),
      ),
    });
  }
  return found;
}

/** The item's rules, or undefined when the query does not name exactly one item in the files read. */
export function itemRulesOf(
  evidence: ClientEvidence,
  kind: ContentKind,
  query: string,
): ItemRule[] | undefined {
  return looks4x(evidence)
    ? itemRules4x(evidence, kind, query)
    : itemRules5x(evidence, kind, query);
}

const RESULT_TEXT = (r: ItemRule["result"]) =>
  r === true ? "true" : r === false ? "false" : "not decided";

/** The rules as the transcript keeps them. */
export function itemRulesText(itemRules: readonly ItemRule[]): string[] {
  if (itemRules.length === 0) {
    return ["Rules: the item has no visibility, segment or entry-point rule."];
  }
  return itemRules.flatMap((r) => [
    `Rule (${r.role}) "${r.name}": ${RESULT_TEXT(r.result)}${r.why ? ` (${r.why})` : ""}`,
    ...r.conditions.map(
      (c) =>
        `  - ${c.type} ${c.operator}${c.value ? ` ${c.value}` : ""}: ${RESULT_TEXT(c.result)}${c.why ? ` (${c.why})` : ""}`,
    ),
  ]);
}

/** The page keys (`window.aptyAugmentation`) this item's rules read, each with the rule that is not true. */
export function pageKeysOf(
  evidence: ClientEvidence,
  kind: ContentKind,
  query: string,
): Array<{ key: string; rule: ItemRule }> {
  const seen = new Set<string>();
  return (itemRulesOf(evidence, kind, query) ?? [])
    .filter((rule) => rule.result !== true)
    .flatMap((rule) =>
      rule.conditions.flatMap((c) => {
        const key = /^augmentation\.([^.]+)/.exec(c.type)?.[1];
        if (!key || seen.has(key)) return [];
        seen.add(key);
        return [{ key, rule }];
      }),
    );
}
