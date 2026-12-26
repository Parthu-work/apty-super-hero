/**
 * "It doesn't start here" (A-5, SE on-call): a 5.x workflow has no start
 * URL. It starts at the last attached entry-point step whose
 * `entryPointRuleId` is true, else at order 1, and waits `workflowWaitTime`
 * (8 s) for that step's element before the step is broken
 * (apty-dap @3f3adba `workflow-step.service.ts:129-138`, `:201-232`). So when
 * the start step's element is not on the page, the page is not where the run
 * starts: the Agent runs every step's selector here and says which step this
 * page belongs to, and whether an entry point's rule is what keeps the run
 * from starting at it.
 */
import { CARD_5X } from "./cards-5x.js";
import { diagnoseElementNotFound, type Probe } from "./element-not-found.js";
import {
  fileOf,
  makeGate,
  type Rec,
  records,
  resolveItems,
  text,
} from "./pack-kit.js";
import { decidingText } from "./rule-rows.js";
import { startStepCandidates5x, stepsFileName5x } from "./steps-5x.js";
import type {
  Cause,
  ClientEvidence,
  DiagnosisResult,
  GateResult,
} from "./types.js";

const CARD = CARD_5X["LC5-05"] as string;
const STEPS_LISTED = 6;

const MISSING = new Set(["noMatch", "noMatchHere", "brokenShadowHost"]);
const FOUND = new Set([
  "oneMatch",
  "severalMatches",
  "notRendered",
  "outOfView",
  "outOfViewHandled",
  "frameScope",
  "framePathDepth",
  "framePathOther",
  "shadowScope",
  "closedShadowRoot",
  "closedShadowScope",
]);

type Presence = "here" | "missing" | "open";

/** Each step's element on this page, by its place in the steps file (1-based). */
function presenceOf(gates: readonly GateResult[]): Map<number, Presence> {
  const out = new Map<number, Presence>();
  for (const g of gates) {
    if (g.id !== "lookup" || g.params.part !== "step") continue;
    const n = Number(g.params.n);
    out.set(
      n,
      FOUND.has(g.reason) ? "here" : MISSING.has(g.reason) ? "missing" : "open",
    );
  }
  return out;
}

const orderOf = (step: Rec) =>
  typeof step.order === "number" ? step.order : undefined;

const listed = (orders: number[]) =>
  orders.length > STEPS_LISTED
    ? `${orders.slice(0, STEPS_LISTED).join(", ")} and ${orders.length - STEPS_LISTED} more`
    : orders.join(", ");

interface StepHere {
  order: number;
  entry: boolean;
  ruleId?: string;
}

function entryRuleCause(
  name: string,
  start: number,
  here: StepHere,
  evidence: ClientEvidence,
): Cause | undefined {
  const ruleId = here.ruleId;
  const evaluation = evidence.ruleEval;
  if (!ruleId || !evaluation || evaluation.results[ruleId] !== false) {
    return undefined;
  }
  const rule = evaluation.names[ruleId] ?? ruleId;
  return {
    ruleId: "LC5-05",
    cardPageId: CARD,
    params: { name, order: here.order, start, rule },
    summary: `Step ${here.order} of "${name}" is an entry point and its element is on this page, but its entry rule "${rule}" is false here, so the run starts at step ${start}, whose element is not on this page.`,
    fix: `In Studio, fix the entry rule "${rule}" of step ${here.order} so it is true on this page, then publish and reload.`,
    evidence: [`rule "${rule}": ${decidingText(evaluation, ruleId)}`],
  };
}

/**
 * Says where the run starts when the start step's element is not here: on
 * the page of another step, or on none of this page's.
 */
export async function withStepPages5x(
  result: DiagnosisResult,
  evidence: ClientEvidence,
  query: string | undefined,
  probe: Probe,
): Promise<DiagnosisResult> {
  if (!query) return result;
  const [workflow, ...others] = resolveItems(
    records(fileOf(evidence, "workflow.json").json),
    query,
  );
  if (!workflow || others.length > 0) return result;
  const fileName = stepsFileName5x(workflow);
  const file = fileName ? fileOf(evidence, fileName) : undefined;
  if (file?.status !== "ok") return result;
  const steps = records(file.json);
  const starts = startStepCandidates5x(evidence, workflow);
  if (starts.length !== 1) return result;
  const [start] = starts;
  if (!start) return result;

  const all = await diagnoseElementNotFound(
    evidence,
    { kind: "workflow", query },
    probe,
  );
  const presence = presenceOf(all.gates);
  if (presence.get(start.n) !== "missing") return result;

  const name = text(workflow.name) ?? query;
  const here: StepHere[] = steps.flatMap((step, i) => {
    const order = orderOf(step);
    if (order === undefined || order === start.order) return [];
    if (presence.get(i + 1) !== "here") return [];
    const ruleId = text(step.entryPointRuleId);
    return [
      {
        order,
        entry: step.stepType === "ATTACHED" && step.enableEntryPoint === true,
        ...(ruleId ? { ruleId } : {}),
      },
    ];
  });
  here.sort((a, b) => a.order - b.order);
  const orders = here.map((s) => s.order);
  const params = { name, start: start.order, count: here.length };

  const entryCauses = here.flatMap(
    (s) => entryRuleCause(name, start.order, s, evidence) ?? [],
  );
  const gate =
    here.length > 0
      ? makeGate(
          CARD,
          "start-step",
          "fail",
          "LC5-05",
          "startOnOtherPage",
          `"${name}" starts at step ${start.order}, whose element is not on this page; this page holds the element of step ${listed(orders)}.`,
          { ...params, steps: listed(orders) },
          [`steps with their element here: ${listed(orders)}`],
        )
      : makeGate(
          CARD,
          "start-step",
          "fail",
          "LC5-05",
          "noStepHere",
          `"${name}" starts at step ${start.order}, and no step of it has its element on this page: the run does not start on this page.`,
          params,
          [`${steps.length} step(s) checked; none has its element here`],
        );
  const cause: Cause =
    entryCauses[0] ??
    (here.length > 0
      ? {
          ruleId: "LC5-05",
          cardPageId: CARD,
          params,
          summary: `"${name}" starts at step ${start.order}, whose element is on another page; this page is where step ${listed(orders)} runs.`,
          fix: `Open the page where step ${start.order}'s element is and play "${name}" there, or in Studio make step ${orders[0]} an entry point with a rule that is true on this page, then publish.`,
          evidence: gate.evidence,
        }
      : {
          ruleId: "LC5-05",
          cardPageId: CARD,
          params,
          summary: `"${name}" starts at step ${start.order}, and none of its steps' elements are on this page, so it is played from a page it does not run on.`,
          fix: `Open the page where step ${start.order}'s element is and play "${name}" there. If that is this page, select step ${start.order}'s element again in Studio and publish.`,
          evidence: gate.evidence,
        });
  const causes = [cause, ...result.verdict.causes];
  return {
    ...result,
    gates: [...result.gates, gate],
    verdict: {
      ...result.verdict,
      status: "cause_found",
      headline: cause.summary,
      causes,
    },
  };
}
