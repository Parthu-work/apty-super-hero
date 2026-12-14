/**
 * The held pages as verify-sweep states. A crawled page loads from its
 * URL, or, when a click reached it, from its click path. A page added by
 * hand replays the clicks the SE recorded to reach it, or loads from the
 * URL it was captured on, and must show the state its first run recorded;
 * with neither it needs the SE's steps.
 */

import type { ClickPath } from "../application-crawl.js";
import type { DomConfigStateVisit } from "../dom-config/crawl.js";
import type {
  ApplicationCapture,
  PageCapture,
  RecordedPath,
} from "../dom-config/types.js";
import type { BlockedPathReason, SweepState } from "./sweep.js";

type Visit = Pick<DomConfigStateVisit, "pageId" | "url"> &
  Partial<Pick<DomConfigStateVisit, "clickPath">>;

function blockedReason(path: RecordedPath): BlockedPathReason | null {
  if (path.typed) return "path-needs-typing";
  if (path.steps.some((step) => step.unsafe)) return "path-unsafe-step";
  if (path.startUrl === null) return "path-start-unknown";
  return null;
}

function recordedClickPath(path: RecordedPath, startUrl: string): ClickPath {
  return {
    startUrl,
    startFingerprint: path.startFingerprint,
    salt: path.salt,
    recorded: true,
    steps: path.steps.map(
      ({ frameKey, domPath, targetId, action, fingerprint }) => ({
        frameKey,
        domPath,
        targetId,
        fingerprint,
        action,
        recorded: true,
      }),
    ),
  };
}

/**
 * A page added by hand is reached by the SE's recorded path when there is
 * one (its URL often shows another state: a shell keeps one URL across
 * programs), else loaded from its URL. A recorded path that is not
 * replayed falls back on the URL, and blocks the state with its reason
 * only when there is none.
 */
function manualState(page: PageCapture): SweepState {
  const fingerprint = page.runs[0]?.meta.stateFingerprint;
  const base = {
    stateKey: page.pageId,
    ...(fingerprint ? { fingerprint } : {}),
    origin: "manual" as const,
  };
  const freshUrl = page.freshUrl && fingerprint ? page.freshUrl : null;
  const path = page.recordedPath;
  if (!path) return { ...base, url: freshUrl };
  const blocked = blockedReason(path);
  if (blocked === null) {
    return {
      ...base,
      url: null,
      clickPath: recordedClickPath(path, path.startUrl!),
    };
  }
  return freshUrl
    ? { ...base, url: freshUrl }
    : { ...base, url: null, blocked };
}

export function sweepStatesFor(
  capture: Pick<ApplicationCapture, "pages"> | null,
  visits: readonly Visit[] = [],
): SweepState[] {
  const byPage = new Map(visits.map((visit) => [visit.pageId, visit]));
  return (capture?.pages ?? []).map((page) => {
    const visit = byPage.get(page.pageId);
    if (visit) {
      return {
        stateKey: page.pageId,
        url: visit.url ?? null,
        ...(visit.url === null && visit.clickPath
          ? { clickPath: visit.clickPath }
          : {}),
        origin: "crawl",
      };
    }
    if (page.origin === "manual") return manualState(page);
    return {
      stateKey: page.pageId,
      url: null,
      ...(page.origin ? { origin: page.origin } : {}),
    };
  });
}
