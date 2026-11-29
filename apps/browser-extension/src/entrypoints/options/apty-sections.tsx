import {
  askDaptyPolicy,
  type OrgPolicyState,
  policyOf,
} from "@apty/agent-core";
import {
  loadOrgPolicy,
  watchOrgPolicy,
} from "@apty/browser-runtime/runtime/org-policy";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@apty/ui/components/ui/card";
import { useTranslation } from "@apty/ui/i18n/context";
import { Globe } from "lucide-react";
import { useEffect, useState } from "react";
import { AptyClientPanel } from "./apty-client-panel";

interface AptyPolicyView {
  clientRecord: "off" | "optional";
  contentOrigins: readonly string[];
  askDaptySet: boolean;
}

const viewOf = (state: OrgPolicyState): AptyPolicyView => {
  const policy = policyOf(state);
  return {
    clientRecord: policy?.aptyClientRecord ?? "off",
    contentOrigins: policy?.aptyContentOrigins ?? [],
    askDaptySet: askDaptyPolicy(state) !== null,
  };
};

/** The Apty part of the policy, kept current; undefined until read. */
function useAptyPolicy(): AptyPolicyView | undefined {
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

/** The hosts the Agent may read Apty's published files from (A1): read-only, IT sets them. */
function AptyContentHostsPanel({ origins }: { origins: readonly string[] }) {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Globe className="h-4 w-4" aria-hidden />
          {t("aptyContentHosts.title")}
        </CardTitle>
        <CardDescription>{t("aptyContentHosts.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {origins.length > 0 ? (
          <ul
            aria-label={t("aptyContentHosts.listLabel")}
            className="space-y-1"
          >
            {origins.map((origin) => (
              <li key={origin} className="font-mono text-sm">
                {origin}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("aptyContentHosts.none")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/** Whether Ask Dapty has a KB tenant (SE flow WP11): read-only, IT sets it. */
function AskDaptyStatusPanel({ set }: { set: boolean }) {
  const { t } = useTranslation();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("askDaptyStatus.title")}</CardTitle>
        <CardDescription>{t("askDaptyStatus.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm" data-testid="ask-dapty-status">
          {t(set ? "askDaptyStatus.set" : "askDaptyStatus.notSet")}
        </p>
      </CardContent>
    </Card>
  );
}

/**
 * The Apty sections of Options (SE flow WP3): the content hosts always, and
 * the Client's ID, connection and network calls only when the policy lets
 * the Agent read the Client's record.
 */
export function AptySections() {
  const policy = useAptyPolicy();
  if (!policy) return null;
  return (
    <>
      <AptyContentHostsPanel origins={policy.contentOrigins} />
      <AskDaptyStatusPanel set={policy.askDaptySet} />
      {policy.clientRecord === "optional" && <AptyClientPanel />}
    </>
  );
}
