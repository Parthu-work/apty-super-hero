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

/** The first release number whose code no release branch shows (`development` at 149cfc0 is 4.30.0). */
const NOT_MERGED_FROM = "4.30.0";

/** "4.29.17" for "4.29.17", "v4.29.17.2" or "4.29.17-custom"; undefined for anything but a 4.x release. */
export function clientRelease4x(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return /^v?(4\.\d{1,4}\.\d{1,6})(?![\d])/.exec(value.trim())?.[1];
}

/** Whether a 4.x Client holds a change made in `from`. */
export function changedIn4x(
  release: string | undefined,
  from: string,
): "before" | "after" | "unknown" {
  const known = clientRelease4x(release);
  if (!known || releaseAtLeast(known, NOT_MERGED_FROM)) return "unknown";
  return releaseAtLeast(known, from) ? "after" : "before";
}
