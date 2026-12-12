import { type OrgPolicyState, policyOf } from "@apty/agent-core";
import {
  loadOrgPolicy,
  watchOrgPolicy,
} from "@apty/browser-runtime/runtime/org-policy";
import { useEffect, useState } from "react";

interface AptyPolicyView {
  clientRecord: "off" | "optional";
  contentOrigins: readonly string[];
}

const viewOf = (state: OrgPolicyState): AptyPolicyView => {
  const policy = policyOf(state);
  return {
    clientRecord: policy?.aptyClientRecord ?? "off",
    contentOrigins: policy?.aptyContentOrigins ?? [],
  };
};

/** The Apty part of the policy, kept current; undefined until read. */
export function useAptyPolicy(): AptyPolicyView | undefined {
  const [view, setView] = useState<AptyPolicyView>();
  useEffect(() => {
    let live = true;
    void loadOrgPolicy().then((state) => {
      if (live) setView(viewOf(state));
    });
    const stop = watchOrgPolicy((state) => setView(viewOf(state)));
    return () => {
      live = false;
      stop();
    };
  }, []);
  return view;
}
