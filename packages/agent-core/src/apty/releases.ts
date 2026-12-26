/**
 * Apty player releases a mirrored rule depends on (AUDIT-CORRECTIONS A6,
 * decision D-RELEASES).
 */

/**
 * The first 5.x player that decides the widget per environment
 * (apty-dap 9b2eef11). Older players read the application-level
 * `widgetConfig`, which the server keeps equal to Production's from
 * apty-dap 3ad61ef9 on
 * (packages/apps/core-service/src/accounts/application-config/application-config.service.ts,
 * `mirrorProductionWidgetDisplay`: "Players before 5.2.4 read who sees the
 * widget from here").
 */
export const WIDGET_DISPLAY_PER_ENVIRONMENT_FROM = "5.2.4";

/**
 * The first 5.x player whose non-optional steps wait the application's
 * `workflowWaitTime` (8 s when unset) instead of a fixed 5 s, and that also
 * locks a step whose own focus lock is on: apty-dap a2d73e67, which
 * `rc-5.2.4` contains and `rc-5.2.3` does not
 * (packages/libs/client/tool-items-schema/src/mappers/flow-step.mapper.ts:47-50@a2d73e67;
 * `application.mapper.ts:54` and `constants/workflow.ts:5`@3f3adba).
 */
export const STEP_WAIT_TIME_FROM = "5.2.4";

/**
 * The first 5.x player release whose split step checks its rule for the
 * split's own `waitForSplit` seconds (never under 5, at most 60) instead of
 * always 5 (`libs/shared/core/src/types/split-step.ts:20-26` in rc-5.2.5,
 * not in rc-5.2.4).
 */
export const SPLIT_WAIT_FROM = "5.2.5";

/**
 * The first 5.x player that evaluates each rule on its own
 * (`Promise.allSettled`): a rule with an invalid pattern is false and the
 * others still count
 * (rc-5.2.5:packages/libs/client/rules-evaluation/src/evaluation/rule-evaluation.service.ts:115-128).
 * rc-5.2.4 and 3f3adba use `Promise.all` at :109, so one such rule fails
 * the whole pass there.
 */
export const RULES_ISOLATED_FROM = "5.2.5";

/** How many times a 5.x split checks its rule, one second apart, from SPLIT_WAIT_FROM (`splitAttemptsOf`). */
export function splitAttempts(waitForSplit: unknown): number {
  const seconds =
    typeof waitForSplit === "number" && Number.isFinite(waitForSplit)
      ? Math.ceil(waitForSplit)
      : 5;
  return Math.min(60, Math.max(5, seconds));
}

const parts = (release: string): number[] | undefined => {
  const match = /^v?(\d+)\.(\d+)\.(\d+)/.exec(release.trim());
  return match ? match.slice(1, 4).map(Number) : undefined;
};

/** Whether `release` is `minimum` or later; undefined when either is not a release number. */
export function releaseAtLeast(
  release: string,
  minimum: string,
): boolean | undefined {
  const a = parts(release);
  const b = parts(minimum);
  if (!a || !b) return undefined;
  for (let i = 0; i < 3; i++) {
    const diff = (a[i] as number) - (b[i] as number);
    if (diff !== 0) return diff > 0;
  }
  return true;
}
