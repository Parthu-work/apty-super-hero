/**
 * Apty 4.x Client releases a mirrored rule depends on. Customers run the
 * `rc-4.29.x` branches of apty-assist; each constant is the first of them
 * that holds the change, read at the line cited.
 *
 * The branches are not one line of history: `development` calls itself
 * 4.30.0 and, at 149cfc0, holds none of these changes. So a release from
 * NOT_MERGED_FROM on answers "unknown" until a 4.30 branch exists to read.
 */
import { releaseAtLeast } from "./releases.js";

/**
 * Goal alerts are no longer limited to users at risk: `showGoalsAnnouncement`
 * is gone from `player3.0/src/shared/helpers/announcement.helpers.ts`
 * (rc-4.29.9:126-157 has it, rc-4.29.10 does not).
 */
export const AT_RISK_DROPPED_FROM = "4.29.10";

/**
 * The player's diagnostic log, turned on by `localStorage.apty_player_logs`
 * (rc-4.29.12:player3.0/src/shared/logger/logger.constants.ts:4-5;
 * rc-4.29.11 has no logger).
 */
export const PROD_LOGS_FROM = "4.29.12";

/**
 * An announcement that is not an alert, that some segment lists and no
 * active one does, is hidden (rc-4.29.17 and rc-4.29.18:
 * player3.0/src/components/tools-ui/announcements/announcements.selectors.ts:61-68;
 * rc-4.29.16 has no `isAnnouncementHiddenBySegments`).
 */
export const ANNOUNCE_NO_SEGMENT_HIDDEN_FROM = "4.29.17";

/**
 * The player reads a page nonce from `window.__APTY_CSP_CONFIG__.nonce` and
 * puts it on its loader's inline script, its own script tags, the
 * custom-css `<style>` and window.var.js's inline segment script
 * (rc-4.29.5: player3.0/src/constants.ts:89,
 * player3.0/src/shared/helpers/csp.helper.ts:11, player3.0/window.var.js:4;
 * rc-4.29.4 has none of them).
 */
export const NONCE_FROM = "4.29.5";

/**
 * The injected player skips a child frame only when it takes no space
 * (rc-4.29.5:player3.0/src/shared/helpers/injected.helpers.ts:232).
 * rc-4.29.4:220-235 skips one whose computed style is `display: none` or
 * `visibility: hidden`.
 */
export const HIDDEN_FRAMES_FROM = "4.29.5";

/**
 * Ignore DOM events is tested on each page change by itself
 * (rc-4.29.5:player3.0/src/services/dom-tracking.service.ts:50-78,198).
 * Before, the first ignored change dropped the rest of its batch
 * (rc-4.29.4: the `break`s at :48-71).
 */
export const IGNORE_PER_CHANGE_FROM = "4.29.5";

/**
 * With its isolation bundle, the injected player runs rule, element and
 * activity scripts in its Sval (ES2018) with the page's `window` and
 * `document` passed in, not in the page's own `Function`, so they need no
 * 'unsafe-eval'
 * (rc-4.29.6:player3.0/src/services/rule-engine.service.ts:264,
 * player3.0/src/services/rules-context-builder.service.ts:202,
 * player3.0/src/shared/helpers/element-helpers.ts:48, called for
 * activities at player3.0/src/components/tools-ui/activities/helpers/activities.helper.ts:146;
 * rc-4.29.5 has `windowObject.Function` there).
 */
export const SVAL_FROM = "4.29.6";

/**
 * The Client may fetch any host without CORS: `<all_urls>` is a host
 * permission from rc-4.29.7 (player3.0/src/manifests/manifest.json:12;
 * rc-4.29.6:12 lists only apty.io and localhost).
 */
export const ANY_HOST_FROM = "4.29.7";

/**
 * `<all_urls>` is an optional host permission, off until it is granted
 * (rc-4.29.17:player3.0/src/manifests/manifest.json:13).
 */
export const ANY_HOST_OPTIONAL_FROM = "4.29.17";

/**
 * A late reader still gets the application's settings:
 * `applicationConfigs$` replays its last value
 * (rc-4.29.11:player3.0/src/services/application-config.enroll.ts:33). In
 * rc-4.29.10 it is a plain Subject that dom tracking and the z-index
 * service subscribe to after it has fired in the top page.
 */
export const IGNORE_DOM_FROM = "4.29.11";

/**
 * Segments and rules read a window variable through
 * `getWindowVariableValue`: in Extension mode window.var.js answers from the
 * page, or the read gives up after 2 s
 * (rc-4.29.11:player3.0/src/shared/helpers/window-variable.helpers.ts:9,54-77,
 * player3.0/src/shared/helpers/segments.helpers.ts:114; rc-4.29.10 has no
 * such file).
 */
export const WINDOW_VARIABLES_FROM = "4.29.11";

/**
 * Rules run again when the page's address changes: Back, Forward, a hash
 * change, pushState and replaceState
 * (rc-4.29.14:player3.0/src/services/index.ts:67,
 * player3.0/src/components/app/rule-engine/rule-engine.effects.ts:96-100;
 * rc-4.29.13 has no `UrlChangeService`).
 */
export const SPA_RERUN_FROM = "4.29.14";

/**
 * A step not found while its tab is hidden no longer ends the run: the
 * check waits until the tab shows again, because the run may have moved to
 * another tab
 * (rc-4.29.17:player3.0/src/components/tools-ui/play-flow/play-flow.effects.ts:337-345,
 * player3.0/src/shared/storage/storage.effects.ts:226-249,317;
 * rc-4.29.16 has no `isHostDocumentHidden`).
 */
export const NEW_TAB_FIX_FROM = "4.29.17";

/**
 * A validation keeps its disable set while its field is scrolled out of
 * view or covered
 * (rc-4.29.17:player3.0/src/components/tools-ui/validations/validations.selectors.ts:48-52,
 * validations.effects.ts:317; rc-4.29.16 takes visible fields only).
 */
export const DISABLE_SETS_OFFSCREEN_FROM = "4.29.17";

/**
 * A launcher clicked while the step it starts is on screen does nothing
 * (rc-4.29.19:player3.0/src/components/player-ui/body/content/tool-list/flows/flows.effects.ts:583-590).
 * Before, the run starts over and a floating step is not drawn again
 * (rc-4.29.18:player3.0/src/services/play-flow.service.ts:195-204).
 */
export const RELAUNCH_KEEPS_STEP_FROM = "4.29.19";

/**
 * A storage value on the way to a segment's key that is not JSON makes only
 * that key miss (rc-4.29.11:player3.0/src/shared/helpers/localstorage.helper.ts:35-57).
 * Before, it stops the detection of every segment
 * (rc-4.29.10:player3.0/src/shared/helpers/localstorage.helper.ts:33-57,
 * player3.0/src/components/tools-ui/segments/segments.effects.ts:56-73).
 */
export const BAD_STORAGE_VALUE_SKIPPED_FROM = "4.29.11";

/**
 * A theme's own custom CSS wraps the validation icon too
 * (rc-4.29.11:player3.0/src/components/tools-ui/common/validation-indicator/validation-indicator.tsx:139).
 * Before, only the message (rc-4.29.10:same file:137).
 */
export const THEME_CSS_ON_VALIDATION_ICON_FROM = "4.29.11";

/**
 * A change inside a shadow root starts a new look for the elements
 * (rc-4.29.14:player3.0/src/services/dom-tracking.service.ts:487-493;
 * rc-4.29.13:467-486 only watches the hosts it adds).
 */
export const SHADOW_CHANGES_READ_FROM = "4.29.14";

/**
 * A step's page event moves on from the step it was attached to
 * (rc-4.29.9:player3.0/src/services/play-flow.service.ts:133-142). Before,
 * a second event of the old element moves on from the step now on screen
 * (rc-4.29.8:player3.0/src/services/play-flow.service.ts:133-139).
 */
export const STEP_EVENTS_KEEP_STEP_FROM = "4.29.9";

/**
 * The injected player puts itself in the frames when it starts and when one
 * loads (rc-4.29.19:player3.0/src/services/common-services.ts:47-58;
 * rc-4.29.18:23-31 only after the page changes).
 */
export const FRAMES_FILLED_AT_START_FROM = "4.29.19";

/**
 * The sideways scroll of a cross-origin frame is not added to an item's
 * position (rc-4.29.20:player3.0/src/shared/helpers/element-identification.helpers.ts:307-311;
 * rc-4.29.19:307-310 adds it).
 */
export const FRAME_SCROLL_NOT_ADDED_FROM = "4.29.20";

/**
 * Widget SSO: only `development` has it
 * (bbb4cbc:player3.0/src/main.bootstrap.ts:186-197,
 * player3.0/src/background-scripts/send-request.ts:92-100); no
 * rc-4.29.0-4.29.20 player holds `widgetSSO`.
 */
const WIDGET_SSO_FROM = "4.30.0";

/** False only for a release known to have no widget SSO. */
export function mayHaveWidgetSso(release: string | undefined): boolean {
  const known = clientRelease4x(release);
  return !known || releaseAtLeast(known, WIDGET_SSO_FROM) === true;
}

/** The first release number whose code no release branch shows (`development` at 149cfc0 is 4.30.0). */
const NOT_MERGED_FROM = "4.30.0";

/** "4.29.17" for "4.29.17", "v4.29.17.2" or "4.29.17-custom"; undefined for anything but a 4.x release. */
export function clientRelease4x(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return /^v?(4\.\d{1,4}\.\d{1,6})(?![\d])/.exec(value.trim())?.[1];
}

export type Change4x = "before" | "after" | "unknown";

/** Whether a 4.x Client holds a change made in `from`. */
export function changedIn4x(
  release: string | undefined,
  from: string,
): Change4x {
  const known = clientRelease4x(release);
  if (!known || releaseAtLeast(known, NOT_MERGED_FROM)) return "unknown";
  return releaseAtLeast(known, from) ? "after" : "before";
}
