/**
 * The held pages as verify-sweep states. A crawled page loads from its
 * URL, or, when a click reached it, from its click path. A page added by
 * hand loads from the URL it was captured on and must show the state its
 * first run recorded; without such a URL it needs the SE's steps.
 */
import type { DomConfigStateVisit } from "../dom-config/crawl.js";
import type { ApplicationCapture, PageCapture } from "../dom-config/types.js";
import type { SweepState } from "./sweep.js";

type Visit = Pick<DomConfigStateVisit, "pageId" | "url"> &
  Partial<Pick<DomConfigStateVisit, "clickPath">>;

function manualState(page: PageCapture): SweepState {
  const fingerprint = page.runs[0]?.meta.stateFingerprint;
  return {
    stateKey: page.pageId,
    url: page.freshUrl && fingerprint ? page.freshUrl : null,
    ...(fingerprint ? { fingerprint } : {}),
    origin: "manual",
  };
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
