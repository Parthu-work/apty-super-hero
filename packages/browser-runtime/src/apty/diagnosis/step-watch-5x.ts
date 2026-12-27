/**
 * ST5-11: a 5.x step whose element is missing at the first look, looked for
 * again up to a little past the step's wait (`step-watch.ts`). The player
 * looks at once, then every second for ⌊`stepTimeoutMs` / 1000⌋ − 1 s: the step's
 * `optionalTimeOut` when optional, else the application's
 * `workflowWaitTime` (8 s unset, from 5.2.4; 5 s before), and then skips an
 * optional step or shows "Step broken" until the element appears
 * (apty-dap `libs/client/tool-items-schema/src/mappers/flow-step.mapper.ts:48-51`;
 * `libs/client/tool-items-content-script/src/main/messaging/ipc.service.ts:355-392`).
 */
import { CARD_5X } from "./cards-5x.js";
import {
  diagnoseElementNotFound,
  type Probe,
  stepFileFor,
  stepNumber5x,
} from "./element-not-found.js";
import {
  fileOf,
  jsonOf,
  makeGate,
  type Rec,
  records,
  resolveItems,
} from "./pack-kit.js";
import { stepWait5x } from "./step-play-5x.js";
import {
  longestWaitMs,
  type Seen,
  type StepWait,
  seconds,
  stepTiming,
  type WatchClock,
  type Watched,
  watchHorizonMs,
  watchUntilSeen,
} from "./step-watch.js";
import { startStepCandidates5x, stepsFileName5x } from "./steps-5x.js";
import type {
  Cause,
  ClientEvidence,
  DiagnosisResult,
  GateReason,
} from "./types.js";

const CARD_PAGE_ID = CARD_5X["ST5-11"] as string;

const MISSING: ReadonlySet<GateReason> = new Set<GateReason>([
  "noMatch",
  "noMatchHere",
  "brokenShadowHost",
  "shadowHostNoRoot",
  "shadowHostNotUpgraded",
]);

/** How one step's element check reads: missing while its lookup matches nothing or its shadow host is not there yet. */
function seenOf(result: DiagnosisResult): Seen {
  const lookups = result.gates.filter((g) => g.id === "lookup");
  if (lookups.some((g) => MISSING.has(g.reason))) return "missing";
  return lookups.some((g) => g.status === "pass") ? "found" : "other";
}

/** Step `n` in the workflow's steps file. */
function stepAt(
  evidence: ClientEvidence,
  query: string,
  workflow: Rec,
  n: number,
) {
  const name = stepFileFor(evidence, query) ?? stepsFileName5x(workflow);
  const file = name ? fileOf(evidence, name) : undefined;
  if (file?.status !== "ok") return undefined;
  const roots = records(Array.isArray(file.json) ? file.json : [file.json]);
  const steps = roots.some((r) => Array.isArray(r.steps))
    ? roots.flatMap((r) => records(r.steps))
    : roots;
  return steps.find((step, i) => stepNumber5x(step, i) === n);
}

function timingOf(
  n: number,
  optional: boolean,
  wait: StepWait,
  watched: Watched<unknown>,
) {
  const { foundAfterMs, unreadAfterMs, watchedMs } = watched;
  const timing = stepTiming({ foundAfterMs }, wait);
  const waitSeconds = seconds(wait.ms);
  const params = {
    step: n,
    waitSeconds,
    watchedSeconds: seconds(watchedMs),
    ...(foundAfterMs !== undefined
      ? { afterSeconds: seconds(foundAfterMs) }
      : {}),
    ...(unreadAfterMs !== undefined
      ? { unreadSeconds: seconds(unreadAfterMs) }
      : {}),
    ...(wait.olderMs !== undefined
      ? { olderSeconds: seconds(wait.olderMs) }
      : {}),
  };
  const after = `${seconds(foundAfterMs ?? 0)} s after the Agent's first look`;
  const givesUp = optional
    ? "skips the step"
    : 'shows "Step broken" until the element appears';
  const fix = optional
    ? "Raise the step's optional timeout in Studio, or make the page render the element sooner, then publish."
    : "Raise the workflow wait time (workflowWaitTime) in the application's workflow settings, or make the step optional, then publish.";
  const gate = (
    status: "pass" | "fail" | "unknown" | "info",
    reason: GateReason,
    detail: string,
    evidence: string[],
  ) =>
    makeGate(
      CARD_PAGE_ID,
      "step-timing",
      status,
      "ST5-11",
      reason,
      detail,
      params,
      evidence,
    );
  const evidence = [
    foundAfterMs !== undefined
      ? `step ${n}: missing at the first look, found ${foundAfterMs} ms later`
      : `step ${n}: missing at every look for ${watchedMs} ms`,
    ...(unreadAfterMs !== undefined
      ? [
          `step ${n}: the page could not be read ${unreadAfterMs} ms after the first look`,
        ]
      : []),
    `step wait: ${wait.ms} ms${wait.olderMs !== undefined ? ` (${wait.olderMs} ms before 5.2.4)` : ""}`,
  ];
  const cause = (summary: string): Cause => ({
    ruleId: "ST5-11",
    cardPageId: CARD_PAGE_ID,
    params,
    summary,
    fix,
    evidence,
  });
  if (timing === "late") {
    const summary = `Step ${n}'s element appeared ${after}, but the player waits only ${waitSeconds} s for it and then ${givesUp}.`;
    return {
      gate: gate("fail", "stepAppearedLate", summary, evidence),
      cause: cause(summary),
      sure: true,
    };
  }
  if (timing === "lateByRelease") {
    const summary = `Step ${n}'s element appeared ${after}. Players from 5.2.4 wait ${waitSeconds} s and players before it ${seconds(wait.olderMs ?? 0)} s, then the player ${givesUp}; which applies depends on the Apty player's version.`;
    return {
      gate: gate("unknown", "stepAppearedLateByRelease", summary, evidence),
      cause: cause(summary),
      sure: false,
    };
  }
  if (timing === "inTime") {
    return {
      gate: gate(
        "pass",
        "stepAppearedInTime",
        `Step ${n}'s element appeared ${after}, within the ${waitSeconds} s the player waits for it when the step starts then; a player already waiting before the Agent looked may have given up sooner.`,
        evidence,
      ),
    };
  }
  const watchedSeconds = seconds(watchedMs);
  const longest = longestWaitMs(wait);
  const enough = watchedMs > longest;
  if (unreadAfterMs !== undefined && !enough) {
    return {
      gate: gate(
        "unknown",
        "stepUnreadInWatch",
        `Step ${n}'s element was missing at every look for ${watchedSeconds} s, then the Agent could not read the page (it may have reloaded or navigated); the player waits ${seconds(longest)} s, so the element may still have appeared in time.`,
        evidence,
      ),
    };
  }
  return {
    gate: gate(
      enough ? "info" : "unknown",
      "stepNotSeenInWatch",
      enough
        ? `Step ${n}'s element did not appear in the ${watchedSeconds} s the Agent watched, longer than the ${waitSeconds} s the player waits, so it is missing, not late.`
        : `Step ${n}'s element did not appear in the ${watchedSeconds} s the Agent watched, no longer than the ${seconds(longest)} s the player waits, so the Agent cannot tell a missing element from a late one.`,
      evidence,
    ),
  };
}

const isStepCause = (cause: Cause, n: number) =>
  cause.params.part === "step" && cause.params.n === n;

/**
 * The element check for the named step (or the start step, when the launch
 * starts at only one), with ST5-11 when its element was missing at the first
 * look; once it is found, the element check is run again so no row still
 * reads it as missing.
 */
export async function withStepWatch5x(
  result: DiagnosisResult,
  evidence: ClientEvidence,
  query: string | undefined,
  named: number | undefined,
  probe: Probe,
  clock: WatchClock = {},
): Promise<DiagnosisResult> {
  if (!query) return result;
  const [workflow, ...others] = resolveItems(
    records(jsonOf(evidence, "workflow.json")),
    query,
  );
  if (!workflow || others.length > 0) return result;
  const starts =
    named === undefined ? startStepCandidates5x(evidence, workflow) : [];
  const n = named ?? (starts.length === 1 ? starts[0]?.order : undefined);
  if (n === undefined) return result;
  const step = stepAt(evidence, query, workflow, n);
  if (!step || step.stepType === "FLOATING") return result;
  const check = () =>
    diagnoseElementNotFound(
      evidence,
      { kind: "workflow", query, step: n },
      probe,
    );
  const first = named === undefined ? await check() : result;
  if (seenOf(first) !== "missing") return result;

  const optional = step.enableOptional === true;
  const waited = stepWait5x(evidence, step);
  const wait: StepWait = {
    ms: waited.seconds * 1000,
    ...(waited.olderSeconds !== undefined
      ? { olderMs: waited.olderSeconds * 1000 }
      : {}),
  };
  const watched = await watchUntilSeen(
    async () => {
      const value = await check();
      return { seen: seenOf(value), value };
    },
    watchHorizonMs(wait),
    clock,
  );
  if (watched.stopped) return result;
  const { gate, cause, sure } = timingOf(n, optional, wait, watched);
  const found = watched.foundAfterMs !== undefined;
  const base = !found
    ? result
    : ((named !== undefined ? watched.last : undefined) ??
      (await diagnoseElementNotFound(
        evidence,
        { kind: "workflow", query },
        probe,
      )));
  const gates = [...base.gates, gate];
  if (!cause) {
    return {
      ...base,
      gates,
      verdict: found
        ? base.verdict
        : {
            ...base.verdict,
            causes: base.verdict.causes.map((c) =>
              isStepCause(c, n)
                ? { ...c, evidence: [...c.evidence, ...gate.evidence] }
                : c,
            ),
          },
    };
  }
  const settled = base.verdict.status === "cause_found";
  return {
    ...base,
    gates,
    verdict: sure
      ? {
          ...base.verdict,
          status: "cause_found",
          headline: cause.summary,
          causes: [cause, ...base.verdict.causes],
        }
      : settled
        ? { ...base.verdict, causes: [...base.verdict.causes, cause] }
        : {
            ...base.verdict,
            status: "candidates",
            headline: cause.summary,
            causes: [cause, ...base.verdict.causes],
          },
  };
}
