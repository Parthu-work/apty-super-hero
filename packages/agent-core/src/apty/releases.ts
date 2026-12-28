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

/**
 * The first 5.x player with the new widget panel. Its pages are Ask Dapty,
 * Resources (only with the AI assistant off; with it on the help library is
 * on the Ask Dapty page) and Checklists, which is always there and opens on
 * an empty state when no checklist has an item
 * (rc-5.2.5:packages/apps/player/src/main-content-script/widget/panel/WidgetNavigation.tsx:55-68;
 * packages/libs/client/tool-items-components/src/common/widget-home-fallback.ts:6-10;
 * widget/content/checklists/ChecklistsPage.tsx:61-72). It has no reminders
 * page, and `tool-items/reminder/reminder-scheduler.service.ts` is gone:
 * nothing in the player reads `features.reminders` or schedules a reminder.
 * rc-5.2.4 has both (widget/WidgetTabBar.tsx:47-62).
 */
export const NEW_PANEL_FROM = "5.2.5";

/**
 * The first 5.x player that sends a user-file save up to three times
 * (rc-5.2.5:packages/libs/shared/storage-api/src/storage-api.ts:21-38; the
 * third failure is still only returned, so it stays silent), reads the file
 * up to three times, falls back to the browser's last copy, and saves
 * nothing while the file cannot be fetched
 * (packages/libs/shared/cdn-api/src/cdn-reader-api.ts:101-108;
 * widget/content/user-preference/user-preference.service.ts:49-53). A file
 * that fails its schema is still read as empty (:104) and saved over.
 */
export const USER_FILE_RETRIED_FROM = "5.2.5";

/**
 * The first 5.x player where a rule that cannot be evaluated is false on its
 * own (rc-5.2.5:packages/libs/client/rules-evaluation/src/evaluation/rule-evaluation.service.ts:116-130,
 * `Promise.allSettled`); before, one such rule stops the pass for every rule
 * (rc-5.2.4, the same file, `Promise.all`).
 */
export const RULE_FAILS_ALONE_FROM = "5.2.5";

/**
 * The first 5.x player that reads a weekly schedule's weekdays as Studio
 * saves them, Sunday 1 to Saturday 7
 * (rc-5.2.5:packages/libs/shared/core/src/utilities/announcement-recurrence.ts:213-223).
 * Before it the player compares them with JavaScript's Sunday 0 to Saturday 6,
 * so a weekly announcement shows a day late, and Saturday's never
 * (rc-5.2.4:packages/apps/player/src/main-content-script/visibility-rules/recurrence-rule.service.ts:94).
 */
export const SAVED_WEEKDAYS_FROM = "5.2.5";

/**
 * The last 5.x release known to take a segment out of the segment file when
 * it is turned off
 * (rc-5.2.5:packages/apps/core-service/src/dap/segment/segment.service.ts:112,545-568),
 * so content linked only to it is shown to everyone. The change that keeps
 * it (apty-dap abacbdc71, segment-publish.service.ts:17-22@ca376582) is on
 * `development` only: no release holds it yet.
 */
const INACTIVE_SEGMENTS_LEAVE_FILE_UP_TO = "5.2.5";

/**
 * The first 5.x player that compares two plain numbers as numbers
 * (rc-5.2.5:packages/libs/shared/rules-engine/src/rule/compare.ts:103-113).
 * Before it the date parser takes them first, so "5" > "13" is true
 * (rc-5.2.4:packages/libs/shared/rules-engine/src/rule/compare.ts:118-119).
 */
export const NUMBERS_COMPARED_FROM = "5.2.5";

/**
 * The first 5.x player that leaves a missing page variable unset, so
 * "is empty" holds
 * (rc-5.2.4:packages/libs/client/rules-evaluation/src/context/rule-evaluation-context.service.ts:197-202).
 * Before it the value is the text "undefined" (rc-5.2.3, the same file, :193).
 */
export const UNSET_WINDOW_FROM = "5.2.4";

/** The oldest 5.x player whose code was read for the defects below. */
export const DEFECTS_READ_FROM = "5.2.1";

/**
 * The first 5.x player that leaves out a language turned off for the
 * application (rc-5.2.2:packages/apps/player/src/main-content-script/cdn/cdn.service.ts:224-225;
 * rc-5.2.1, the same file, :223, returns every row).
 */
export const DISABLED_LANGUAGES_LEFT_OUT_FROM = "5.2.2";

/**
 * The first 5.x player that hangs the message of a validation shown as a
 * field highlight on the field
 * (rc-5.2.2:packages/libs/client/tool-items-components/src/validation/Validation.tsx:167-172;
 * rc-5.2.1:160-161 places it on the icon that is not drawn, with no arrow).
 */
export const FIELD_MESSAGE_ON_FIELD_FROM = "5.2.2";

/**
 * The first 5.x player that plays an uploaded, YouTube or Vimeo video in a
 * layout (rc-5.2.4:packages/libs/client/tool-items-components/src/popup/PopupBlockViews.tsx:169-171;
 * rc-5.2.3:162-163 gives the link to a `<video>` as it is), and that
 * reads YouTube's /shorts/ and /embed/ links
 * (rc-5.2.4:packages/libs/shared/core/src/utilities/video-url.ts:2;
 * rc-5.2.3:packages/libs/client/tool-items-components/src/media/video-helpers.ts:9).
 */
export const VIDEO_LINKS_READ_FROM = "5.2.4";

/**
 * The first 5.x player that keeps a balloon beside its element when it has
 * to flip and its position is past the element's edge
 * (rc-5.2.5:packages/libs/client/tool-items-components/src/common/use-popper-modifiers.controller.ts:532-534;
 * rc-5.2.4:484-493 slides it by its own size on every side).
 */
export const FLIPPED_BALLOON_STAYS_FROM = "5.2.5";

/**
 * The buttons of a step, a launcher and a layout take the theme's primary
 * colour (rc-5.2.5:packages/libs/client/tool-items-theme/src/theme-with-overrides.ts:324-325).
 * Before, the secondary one (rc-5.2.4:same file:256).
 */
export const BUTTONS_PRIMARY_FROM = "5.2.5";

/**
 * The first 5.x player that takes the highlight away with the balloon when
 * the page covers the element
 * (rc-5.2.5:packages/libs/client/tool-items-components/src/workflow/AttachedWorkflowStep.tsx:264-265,
 * validation/Validation.tsx:99; rc-5.2.4:260 and :98 have no such condition).
 */
export const HIGHLIGHT_LEAVES_FROM = "5.2.5";

/**
 * The first 5.x player that translates "Done" on a workflow's last step
 * (rc-5.2.5:packages/libs/client/tool-items-components/src/workflow/AttachedWorkflowStepBalloon.tsx:212;
 * rc-5.2.4:169 has the English word in the code).
 */
export const DONE_TRANSLATED_FROM = "5.2.5";

export type Change5x = "before" | "after" | "unknown";

/** Whether a 5.x player holds a change made in `from`. */
export function changedIn5x(
  release: string | undefined,
  from: string,
): Change5x {
  const after = release ? releaseAtLeast(release, from) : undefined;
  return after === undefined ? "unknown" : after ? "after" : "before";
}

/** What the 5.x player adds to JavaScript's weekday before it compares it with a weekly schedule's days; undefined when the release was not read. */
export function savedWeekdayOffset(
  release: string | undefined,
): 0 | 1 | undefined {
  const change = changedIn5x(release, SAVED_WEEKDAYS_FROM);
  return change === "unknown" ? undefined : change === "after" ? 1 : 0;
}

/** Whether turning a segment off takes it out of the 5.x segment file; undefined when no read code says. */
export function inactiveSegmentsLeaveFile(
  release: string | undefined,
): boolean | undefined {
  if (!release) return undefined;
  return releaseAtLeast(INACTIVE_SEGMENTS_LEAVE_FILE_UP_TO, release)
    ? true
    : undefined;
}

/** The commits the rules were read at, and the newest release each was compared with (`coverage-manifest.json`, `repos`). */
export const CODE_PINS = {
  "5.x": { code: "3f3adba", release: "rc-5.2.5", releaseCommit: "7136bd4" },
  "4.x": { code: "bbb4cbc", release: "rc-4.29.20", releaseCommit: "53ba67b" },
} as const;

const pinned = (version: keyof typeof CODE_PINS): string => {
  const pin = CODE_PINS[version];
  return `commit ${pin.code}, compared with ${pin.release} (${pin.releaseCommit})`;
};

/** The 5.x commit the packs with no citation in the manifest were read at; they were not compared with a release. */
const NOT_COMPARED_5X =
  "commit 4c406d5, not re-read at the 5.x release pin" as const;

/** What each pack's verdicts were read from, as the verdict's provenance says it. */
export const VERIFIED_ON = {
  content5x: `5.x code, ${pinned("5.x")}; from code, not runtime-verified`,
  widget5x: `5.x code, ${pinned("5.x")}, and support cases; not runtime-verified`,
  element: `5.x code, ${NOT_COMPARED_5X}, and support cases; not runtime-verified`,
  logs: `5.x code, ${NOT_COMPARED_5X}, and support cases; not runtime-verified`,
  dapty:
    "Apty widget chat and ai-service code, apty-dap development, 2026-10-30, not re-read at the 5.x release pin; from code, not runtime-verified",
  pageReadiness: `DOM Health's audit of this page, read against the 5.x KB cards (5.x code, ${NOT_COMPARED_5X}); not runtime-verified`,
  fourX: `4.x code, apty-assist ${pinned("4.x")}; from code, not runtime-verified`,
} as const;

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
