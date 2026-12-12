/** `PerformanceNavigationTiming.type`; other values a browser may add pass through. */
export type NavigationType =
  | "navigate"
  | "reload"
  | "back_forward"
  | "prerender"
  | (string & {});

/** What proves a document is fresh: a new `timeOrigin` per document, and how it was reached. */
export interface NavigationFacts {
  timeOrigin: number;
  navigationType: NavigationType;
}

export function readNavigationFacts(
  win: Pick<Window, "performance"> = window,
): NavigationFacts {
  const performance = win.performance;
  let navigationType: NavigationType = "navigate";
  try {
    const entry = performance.getEntriesByType("navigation")[0] as
      | PerformanceNavigationTiming
      | undefined;
    if (entry?.type) navigationType = entry.type;
  } catch {
    // An engine without Navigation Timing reports a plain navigation.
  }
  return { timeOrigin: performance.timeOrigin, navigationType };
}
