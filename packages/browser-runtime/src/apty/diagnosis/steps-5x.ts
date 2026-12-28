/**
 * The 5.x workflow's steps file (SE flow WP8, Launch and Steps groups):
 * whether it is there, where a run starts, and where it ends early.
 *
 * apty-dap @3f3adba, paths under packages/libs/client/workflow-engine/src/run/:
 * - the file is `workflow-{sourceId}.json`: the player asks for the mapped
 *   item's `id`, which the mapper sets from `sourceId`
 *   (`tool-items-schema/src/mappers/workflow.mapper.ts:45`, `cdn.service.ts:786-788`,
 *   `cdn-api/src/application-environment-files.ts:204-205`), parsed whole
 *   (WP4);
 * - the next step is the one with `order === current.order + 1`, else the
 *   run ends as done (`workflow-step.service.ts:150-153`);
 * - the start step is the last visible attached step with
 *   `enableEntryPoint`, else the one with `order === 1`, else none and
 *   nothing opens (`workflow-step.service.ts:129-143`).
 */
import { card5x } from "./cards-5x.js";
import { fileOf, makeGate, type Rec, records, text } from "./pack-kit.js";
import { rejectedFileCause } from "./schema-causes.js";
import type { Cause, ClientEvidence, GateResult, LoadedFile } from "./types.js";

export interface Group5x {
  gates: GateResult[];
  causes: Cause[];
}

/** The name of a workflow's steps file: by its `sourceId` (see above), else its `id`. */
export const stepsFileName5x = (workflow: Rec): string | undefined => {
  const id = text(workflow.sourceId) ?? text(workflow.id);
  return id ? `workflow-${id}.json` : undefined;
};

/** The workflow's steps file as loaded. */
function stepsFileOf(
  evidence: ClientEvidence,
  workflow: Rec,
): LoadedFile | undefined {
  const name = stepsFileName5x(workflow);
  return name ? fileOf(evidence, name) : undefined;
}

const orderOf = (step: Rec) =>
  typeof step.order === "number" ? step.order : undefined;

/**
 * The first order the run never reaches: steps 1, 2, 4 end after 2.
 * @internal
 */
export function orderGap(
  steps: readonly Rec[],
): { endsAfter: number; next: number; orders: number[] } | undefined {
  const orders = [
    ...new Set(steps.map(orderOf).filter((o) => o !== undefined)),
  ].sort((a, b) => a - b);
  if (!orders.includes(1)) return undefined;
  for (let at = 1; ; at++) {
    if (orders.includes(at + 1)) continue;
    const next = orders.find((o) => o > at);
    return next === undefined ? undefined : { endsAfter: at, next, orders };
  }
}

/**
 * An entry point's rule on this page. A rule the published rule.json does not
 * hold has no result in the player, and a Show rule with no result is false
 * (`visibility-rules/rule-engine-visibility-rule.service.ts:31-38`).
 */
const entryResult = (
  ruleId: string,
  ruleEval: ClientEvidence["ruleEval"],
): boolean | "unknown" | undefined =>
  ruleEval && !(ruleId in ruleEval.names) ? false : ruleEval?.results[ruleId];

/** The entry points' rules that rule.json does not hold, once it was read. */
const unlistedRules = (
  steps: readonly Rec[],
  ruleEval: ClientEvidence["ruleEval"],
): string[] =>
  ruleEval
    ? steps.flatMap((s) => {
        const id =
          s.stepType === "ATTACHED" && s.enableEntryPoint === true
            ? text(s.entryPointRuleId)
            : undefined;
        return id && !(id in ruleEval.names) ? [id] : [];
      })
    : [];

type StartStep =
  | { kind: "entry"; order: number | undefined; rule?: string; entries: number }
  | { kind: "unknown"; rule: string; entries: number }
  | { kind: "first"; entries: number }
  | { kind: "none"; entries: number };

/**
 * Where a launch with no requested step starts: the last ATTACHED entry
 * point (file order) whose `entryPointRuleId` is true on the page (none set
 * passes), else step 1, else nothing. An undecided rule after the last
 * true one leaves it open.
 * @internal
 */
export function startStepOf(
  steps: readonly Rec[],
  ruleEval: ClientEvidence["ruleEval"],
): StartStep {
  const entries = steps.filter(
    (s) => s.stepType === "ATTACHED" && s.enableEntryPoint === true,
  );
  for (const entry of [...entries].reverse()) {
    const ruleId = text(entry.entryPointRuleId);
    if (!ruleId) {
      return { kind: "entry", order: orderOf(entry), entries: entries.length };
    }
    const rule = ruleEval?.names[ruleId] ?? ruleId;
    const result = entryResult(ruleId, ruleEval);
    if (result === true) {
      return {
        kind: "entry",
        order: orderOf(entry),
        rule,
        entries: entries.length,
      };
    }
    if (result !== false)
      return { kind: "unknown", rule, entries: entries.length };
  }
  return steps.some((s) => orderOf(s) === 1)
    ? { kind: "first", entries: entries.length }
    : { kind: "none", entries: entries.length };
}

/**
 * The step a launch with no requested step starts at, by its order and its
 * place in the steps file (1-based, as the element check numbers steps),
 * once the start is decided (A-5).
 */
function startStepPart5x(
  evidence: ClientEvidence,
  workflow: Rec,
): { order: number; n: number; step: Rec } | undefined {
  const file = stepsFileOf(evidence, workflow);
  if (file?.status !== "ok") return undefined;
  const steps = records(file.json);
  const start = startStepOf(steps, evidence.ruleEval);
  const order =
    start.kind === "entry"
      ? start.order
      : start.kind === "first"
        ? 1
        : undefined;
  if (order === undefined) return undefined;
  const index = steps.findIndex((s) => orderOf(s) === order);
  const step = steps[index];
  return step ? { order, n: index + 1, step } : undefined;
}

/**
 * The steps a launch may start at while an entry point's rule is not
 * decided: each undecided entry point (last first) until one with no rule or
 * a true rule, else step 1 too (startStepOf's walk, keeping every branch).
 */
export function startStepCandidates5x(
  evidence: ClientEvidence,
  workflow: Rec,
): Array<{ order: number; n: number; step: Rec }> {
  const decided = startStepPart5x(evidence, workflow);
  if (decided) return [decided];
  const file = stepsFileOf(evidence, workflow);
  if (file?.status !== "ok") return [];
  const steps = records(file.json);
  const orders: number[] = [];
  let ended = false;
  for (const entry of steps
    .filter((s) => s.stepType === "ATTACHED" && s.enableEntryPoint === true)
    .reverse()) {
    const ruleId = text(entry.entryPointRuleId);
    const result = ruleId ? entryResult(ruleId, evidence.ruleEval) : true;
    if (result === false) continue;
    const order = orderOf(entry);
    if (order !== undefined) orders.push(order);
    if (result === true) {
      ended = true;
      break;
    }
  }
  if (!ended) orders.push(1);
  return [...new Set(orders)].flatMap((order) => {
    const index = steps.findIndex((s) => orderOf(s) === order);
    const step = steps[index];
    return step ? [{ order, n: index + 1, step }] : [];
  });
}

const gate = (
  id: GateResult["id"],
  status: GateResult["status"],
  ruleId: GateResult["ruleId"],
  reason: GateResult["reason"],
  detail: string,
  params: GateResult["params"] = {},
  evidence: string[] = [],
) =>
  makeGate(
    card5x(ruleId),
    id,
    status,
    ruleId,
    reason,
    detail,
    params,
    evidence,
  );

/** The Steps file and start-step rows, with their causes, for a 5.x workflow. */
export function stepsGroup5x(
  evidence: ClientEvidence,
  workflow: Rec,
  name: string,
): Group5x {
  const file = stepsFileOf(evidence, workflow);
  if (file?.httpStatus === 404) {
    const params = { name, file: file.name };
    const summary = `"${name}" is in the workflow list, but its steps file is not published, so nothing opens when it is launched.`;
    const lines = [`${file.name}: HTTP 404`];
    return {
      gates: [
        gate(
          "steps",
          "fail",
          "ST5-02",
          "stepsNotPublished",
          summary,
          params,
          lines,
        ),
      ],
      causes: [
        {
          ruleId: "ST5-02",
          cardPageId: card5x("ST5-02"),
          params: { ...params, variant: "missing" },
          summary,
          fix: "In Studio, publish the workflow again.",
          evidence: lines,
        },
      ],
    };
  }
  if (!file || (file.status !== "ok" && file.status !== "empty")) {
    return {
      gates: [
        gate(
          "steps",
          "unknown",
          "ST5-02",
          "stepsUnread",
          `The steps of "${name}" were not read${file ? ` (${file.name}: ${file.status})` : ""}.`,
          { name, file: file?.name ?? "workflow-{id}.json" },
        ),
      ],
      causes: [],
    };
  }
  const rejected = rejectedFileCause(file, card5x("ST5-02"));
  if (rejected) {
    return {
      gates: [
        gate(
          "steps",
          "fail",
          "SCH-02",
          "fileRejected",
          rejected.summary,
          rejected.params,
          rejected.evidence,
        ),
      ],
      causes: [rejected],
    };
  }
  const steps = records(file.json);
  if (steps.length === 0) {
    const summary = `"${name}" has no steps in ${file.name}, so nothing opens when it is launched.`;
    return {
      gates: [
        gate("steps", "fail", "ST5-02", "stepsEmpty", summary, {
          name,
          file: file.name,
        }),
      ],
      causes: [
        {
          ruleId: "ST5-02",
          cardPageId: card5x("ST5-02"),
          params: { name, file: file.name },
          summary,
          fix: "In Studio, add the workflow's steps and publish again.",
          evidence: [`${file.name}: []`],
        },
      ],
    };
  }

  const gates: GateResult[] = [];
  const causes: Cause[] = [];
  const gap = orderGap(steps);
  if (gap) {
    const listed = gap.orders.slice(0, 8).join(", ");
    const summary = `The steps of "${name}" go ${listed}, so the run ends after step ${gap.endsAfter}: the player looks for step ${gap.endsAfter + 1} only.`;
    gates.push(
      gate(
        "steps",
        "fail",
        "ST5-01",
        "stepOrderGap",
        summary,
        { name, orders: listed, endsAfter: gap.endsAfter },
        [`${file.name}: orders ${listed}`],
      ),
    );
    causes.push({
      ruleId: "ST5-01",
      cardPageId: card5x("ST5-01"),
      params: { name, orders: listed, endsAfter: gap.endsAfter },
      summary,
      fix: "In Studio, reorder the steps so they follow on without a gap, and publish again.",
      evidence: [`${file.name}: orders ${listed}`],
    });
  } else {
    gates.push(
      gate(
        "steps",
        "pass",
        "ST5-01",
        "stepsRead",
        `${steps.length} steps, in order.`,
        { name, count: steps.length },
      ),
    );
  }

  const start = startStepOf(steps, evidence.ruleEval);
  const unlisted = unlistedRules(steps, evidence.ruleEval).map(
    (id) => `rule ${id} is not in rule.json, so it is never true`,
  );
  if (start.kind === "entry") {
    gates.push(
      gate(
        "start-step",
        "pass",
        "LC5-01",
        "startStepEntry",
        `The run starts at step ${start.order}, an entry point whose rule${start.rule ? ` "${start.rule}"` : ""} is true on this page.`,
        { count: start.entries, order: start.order ?? "?" },
      ),
    );
  } else if (start.kind === "unknown") {
    gates.push(
      gate(
        "start-step",
        "unknown",
        "LC5-01",
        "startStepEntry",
        `The run starts at the last entry point whose rule is true on the page; the rule "${start.rule}" was not decided here (${start.entries} entry points).`,
        { count: start.entries },
      ),
    );
  } else if (start.kind === "first") {
    gates.push(
      gate(
        "start-step",
        "pass",
        "LC5-01",
        "startStepFirst",
        start.entries > 0
          ? "No entry point's rule is true on this page, so the run starts at step 1."
          : "The run starts at step 1.",
        {},
        unlisted,
      ),
    );
  } else {
    const summary =
      start.entries > 0
        ? `"${name}" has no step 1, and none of its ${start.entries} entry points has a rule true on this page, so launching it opens nothing.`
        : `"${name}" has no step 1 and no entry point, so launching it opens nothing.`;
    gates.push(
      gate(
        "start-step",
        "fail",
        "LC5-01",
        "startStepNone",
        summary,
        { name },
        unlisted,
      ),
    );
    causes.push({
      ruleId: "LC5-01",
      cardPageId: card5x("LC5-01"),
      params: { name, ...(start.entries > 0 ? { variant: "rulesFalse" } : {}) },
      summary,
      fix:
        start.entries > 0
          ? "Check the entry points' rules against this page, or make one step the first, and publish again."
          : "In Studio, make one step the first, or mark an entry point, and publish again.",
      evidence: [
        `${file.name}: orders ${steps.map(orderOf).join(", ")}, ${start.entries} entry points`,
        ...unlisted,
      ],
    });
  }
  return { gates, causes };
}
