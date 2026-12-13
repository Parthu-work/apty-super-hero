import { domReadinessV2Enabled } from "@apty/agent-core";
import {
  loadOrgPolicy,
  watchOrgPolicy,
} from "@apty/browser-runtime/runtime/org-policy";
import { useEffect, useState } from "react";

/** The org policy's `domReadinessV2` flag, kept current; off until read. */
export function useDomReadinessV2(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let live = true;
    void loadOrgPolicy().then((state) => {
      if (live) setEnabled(domReadinessV2Enabled(state));
    });
    const stop = watchOrgPolicy((state) =>
      setEnabled(domReadinessV2Enabled(state)),
    );
    return () => {
      live = false;
      stop();
    };
  }, []);
  return enabled;
}
