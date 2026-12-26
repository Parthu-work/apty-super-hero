import type { EffectiveSettings } from "@apty/agent-core";
import {
  loadEffectiveSettings,
  watchEffectiveSettings,
} from "@apty/browser-runtime/runtime/effective-settings";
import type { OrgPolicyView } from "@apty/ui";
import { useEffect, useState } from "react";

/** What Options shows of the policy (KB-RAG K22): the effective settings, the locked fields and an invalid policy's reason. */
function orgPolicyView(effective: EffectiveSettings): OrgPolicyView {
  return {
    settings: effective.settings,
    locked: effective.locked,
    ...(effective.policy.kind === "invalid"
      ? { invalidReason: effective.policy.reason }
      : {}),
    ...(effective.redactionFloor
      ? { redactionFloor: effective.redactionFloor }
      : {}),
  };
}

/** Whether the user may set their own AI key; true until the policy is read. */
export function usePersonalKeysAllowed(): boolean {
  const [allowed, setAllowed] = useState(true);
  useEffect(() => {
    let live = true;
    void loadEffectiveSettings()
      .then((effective) => {
        if (live) setAllowed(effective.personalKeysAllowed);
      })
      .catch(() => undefined);
    const stop = watchEffectiveSettings((effective) =>
      setAllowed(effective.personalKeysAllowed),
    );
    return () => {
      live = false;
      stop();
    };
  }, []);
  return allowed;
}

/** The policy view, kept current as the settings, the policy or the packs change. */
export function useOrgPolicyView(): OrgPolicyView | undefined {
  const [view, setView] = useState<OrgPolicyView>();
  useEffect(() => {
    let live = true;
    void loadEffectiveSettings()
      .then((effective) => {
        if (live) setView(orgPolicyView(effective));
      })
      .catch(() => undefined);
    const stop = watchEffectiveSettings((effective) =>
      setView(orgPolicyView(effective)),
    );
    return () => {
      live = false;
      stop();
    };
  }, []);
  return view;
}
