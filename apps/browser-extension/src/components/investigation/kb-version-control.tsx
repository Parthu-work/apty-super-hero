/**
 * The site host of the active tab, whose Apty version a verdict shows
 * (KB-RAG K12), and a re-render when a site's version changes.
 */

import { siteHostOf } from "@apty/browser-runtime/conversation/site-host";
import { subscribeKbVersions } from "@apty/browser-runtime/kb/kb-version";
import { useEffect, useState } from "react";

export function useKbVersionsTick(): void {
  const [, setTick] = useState(0);
  useEffect(() => subscribeKbVersions(() => setTick((n) => n + 1)), []);
}

/** The site host of the active tab, or undefined outside the extension. */
export function useActiveSiteHost(): string | undefined {
  const [host, setHost] = useState<string | undefined>();
  useEffect(() => {
    let live = true;
    if (typeof chrome === "undefined" || !chrome.tabs?.query) return;
    chrome.tabs
      .query({ active: true, currentWindow: true })
      .then(([tab]) => live && setHost(siteHostOf(tab?.url)))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return host;
}
