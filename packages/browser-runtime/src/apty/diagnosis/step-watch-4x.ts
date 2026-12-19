/**
 * FL4-F4-92: a 4.x step whose CSS or XPath element is missing at the first
 * look, looked for again up to a little past the player's wait
 * (`step-watch.ts`). Paths are under apty-assist `player3.0/src/`:
 * - a required step: `checkForStepFailure` waits `customConfig.workflowWaitTime`
 *   seconds, 15 s when unset or 0, then shows "WorkFlow Error" and ends the
 *   run (`shared/helpers/app.helper.ts:44-47`; `components/app/app.selectors.ts:169-170`;
 *   `components/tools-ui/play-flow/play-flow.effects.ts:300-341`);
 * - an optional step is skipped about `optionalTimeOut` s after it starts:
 *   the frame re-polls it every 1 s and, at the first poll past
 *   `now + optionalTimeOut * 1000`, looks once more and reports it NotPresent,
 *   and the player skips it (`shared/helpers/flows.helpers.ts:22-24`;
 *   `services/play-flow.service.ts:224-245,267-268,322`;
 *   `components/player-ui/body/content/tool-list/flows/flows.effects.ts:387-397`).
 *   With no timeout it is skipped as soon as its element is missing; the
 *   `optionalTimeOut` + 1 s race in `play-flow.effects.ts:264-276` is only a
 *   fallback for a frame that never answers.
 */
import type { RegexOutcomes } from "@apty/agent-core";
import type { Page4xRequest } from "../probes/page-4x.js";
import type { Finding } from "./check-group.js";
import { flowStepsFile } from "./content-not-visible-4x.js";
import { elementWhere4x, framePath4x } from "./element-frames-4x.js";
import { isRec, jsonOf, type Rec, records } from "./pack-kit.js";
import type { PageFacts4x } from "./page-facts-4x.js";
import { startOf4x } from "./start-page-4x.js";
import {
  longestWaitMs,
  type Seen,
  type StepWait,
  seconds,
  stepTiming,
  type WatchClock,
  watchHorizonMs,
  watchUntilSeen,
} from "./step-watch.js";
import type { ClientEvidence } from "./types.js";

const DEFAULT_WAIT_S = 15;

/** `selectWorkflowWaitTime`: `workflowWaitTime * 1000 || 15000`, in seconds. */
export function workflowWait4x(evidence: ClientEvidence): number {
  const appData = jsonOf(evidence, "app-data.json");
  const custom = isRec(appData)
    ? (((appData.config as Rec | undefined)?.customConfig ?? {}) as Rec)
    : {};
  return Number(custom.workflowWaitTime) || DEFAULT_WAIT_S;
}

/** The optional step's last look is the poll that skips it, at or just past its timeout. */
function stepWait4x(evidence: ClientEvidence, step: Rec): StepWait {
  if (!step.optional) return { ms: workflowWait4x(evidence) * 1000 };
  const timeout = Number(step.optionalTimeOut);
  return { ms: timeout > 0 ? timeout * 1000 : 0, looksAtEnd: true };
}

function seenOf(page: PageFacts4x, id: string, path: string[]): Seen {
  const where = elementWhere4x(page, id, path);
  if (where.kind === "top") {
    if (where.state === "absent") return where.inFrame ? "other" : "missing";
    return where.state === "unknown" ? "other" : "found";
  }
  if (where.kind === "frame") {
    if (where.state === "absent") return "missing";
    return where.state === "unknown" ? "other" : "found";
  }
  return where.kind === "no-frame" && where.why !== "silent"
    ? "missing"
    : "other";
}

export interface StepWatchInput4x {
  evidence: ClientEvidence;
  flowId: string | undefined;
  /** The step the SE named, 1-based; else the step the run starts at. */
  step: number | undefined;
  request: Page4xRequest;
  read: (request: Page4xRequest) => Promise<PageFacts4x>;
  outcomes: RegexOutcomes;
}

/**
 * The page facts, with `stepWatch` when the named or start step's element
 * was missing at the first look; a later find reads the whole page again,
 * so every row sees the element as it is now.
 */
export async function withStepWatch4x(
  page: PageFacts4x,
  { evidence, flowId, step, request, read, outcomes }: StepWatchInput4x,
  clock: WatchClock = {},
): Promise<PageFacts4x> {
  if (!flowId) return page;
  const steps = records(jsonOf(evidence, flowStepsFile(flowId)));
  const index =
    step !== undefined
      ? step - 1
      : startOf4x({ evidence, page, outcomes }, steps)?.index;
  const target = index === undefined ? undefined : steps[index];
  if (!target || target.stepType === "Floating") return page;
  const id = String(target.id);
  const probed = request.steps.filter((s) => s.id === id);
  if (probed.length === 0) return page;
  const path = framePath4x(target);
  if (seenOf(page, id, path) !== "missing") return page;

  const shadowSteps = request.shadowSteps?.filter((s) => s.id === id);
  const narrow: Page4xRequest = {
    ...(request.baseTag ? { baseTag: request.baseTag } : {}),
    steps: probed,
    ...(shadowSteps?.length ? { shadowSteps } : {}),
  };
  const wait = stepWait4x(evidence, target);
  const watched = await watchUntilSeen(
    async () => {
      const value = await read(narrow);
      return { seen: seenOf(value, id, path), value };
    },
    watchHorizonMs(wait),
    clock,
  );
  if (watched.stopped) return page;
  const now = watched.foundAfterMs === undefined ? page : await read(request);
  return {
    ...now,
    stepWatch: {
      stepId: id,
      watchedMs: watched.watchedMs,
      waitMs: wait.ms,
      ...(watched.foundAfterMs !== undefined
        ? { foundAfterMs: watched.foundAfterMs }
        : {}),
      ...(watched.unreadAfterMs !== undefined
        ? { unreadAfterMs: watched.unreadAfterMs }
        : {}),
    },
  };
}

/** The FL4-F4-92 row for the watched step; `end` is what the player does once it gives up. */
export function stepTimingFinding4x(
  page: PageFacts4x,
  step: Rec,
  where: string,
  end: string,
): Finding | undefined {
  const watch = page.stepWatch;
  if (!watch || watch.stepId !== String(step.id)) return undefined;
  const wait: StepWait = {
    ms: watch.waitMs,
    ...(step.optional ? { looksAtEnd: true } : {}),
  };
  const waitText = `${seconds(watch.waitMs)} s`;
  const base = {
    ruleId: "FL4-F4-92" as const,
    condition: "F4-92",
    group: "Steps" as const,
    subject: watch.stepId,
    source: "page" as const,
    evidence: [
      watch.foundAfterMs !== undefined
        ? `missing at the first look, found ${watch.foundAfterMs} ms later`
        : `missing at every look for ${watch.watchedMs} ms`,
      ...(watch.unreadAfterMs !== undefined
        ? [
            `the page could not be read ${watch.unreadAfterMs} ms after the first look`,
          ]
        : []),
      `player wait: ${watch.waitMs} ms`,
    ],
  };
  const timing = stepTiming(watch, wait);
  if (timing === "notSeen") {
    const enough = watch.watchedMs > longestWaitMs(wait);
    const watched = `${seconds(watch.watchedMs)} s`;
    if (watch.unreadAfterMs !== undefined && !enough) {
      return {
        ...base,
        label: `${where}'s element was missing for ${watched}, then the Agent could not read the page`,
        status: "unknown",
        reason: `The page may have reloaded or navigated; the player waits ${waitText}, so the element may still have appeared in time.`,
      };
    }
    return {
      ...base,
      label: `${where}'s element did not appear in the ${watched} the Agent watched`,
      status: enough ? "info" : "unknown",
      reason: enough
        ? `The player waits ${waitText}, so the element is missing, not late.`
        : `The player waits ${waitText} and the Agent could watch only that long, so it cannot tell a missing element from a late one.`,
    };
  }
  const after = `${seconds(watch.foundAfterMs ?? 0)} s after the Agent's first look`;
  if (timing === "inTime") {
    return {
      ...base,
      label: `${where}'s element appeared ${after}, within the player's ${waitText} wait`,
      status: "pass",
      reason:
        "Counted from the Agent's first look: a player already waiting before it may have given up sooner.",
    };
  }
  const givesUp =
    watch.waitMs > 0
      ? `the player gives up after ${waitText}`
      : "the player skips an optional step with no timeout as soon as its element is missing";
  return {
    ...base,
    label:
      watch.waitMs > 0
        ? `${where}'s element appeared after the player's ${waitText} wait`
        : `${where}'s element appeared after the player had skipped it`,
    status: "fail",
    reason: `${where}'s element appeared ${after}, but ${givesUp}: ${end}.`,
    fix: step.optional
      ? "Raise the step's optional timeout in 4.x Studio, or make the page render the element sooner, then publish."
      : "Raise workflowWaitTime in the application's custom configuration, or make the step optional, then publish.",
  };
}
