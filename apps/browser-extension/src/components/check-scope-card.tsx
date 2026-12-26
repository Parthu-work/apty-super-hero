/**
 * Options → General: what the Agent can and cannot check, generated from
 * the symptoms its router enables and its hand-off topics.
 */
import { checkedTopics, handoffTopics } from "@apty/agent-core";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@apty/ui/components/ui/card";
import { useTranslation } from "@apty/ui/i18n/context";
import { ListChecks } from "lucide-react";

const CHECKED = checkedTopics();
const HANDOFFS = handoffTopics();

export function CheckScopeCard() {
  const { t } = useTranslation();
  return (
    <Card id="check-scope" className="scroll-mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ListChecks aria-hidden="true" className="size-5" />
          {t("checkScope.title")}
        </CardTitle>
        <CardDescription>{t("checkScope.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <section aria-labelledby="check-scope-can">
          <h3 id="check-scope-can" className="font-medium text-foreground">
            {t("checkScope.can")}
          </h3>
          <ul className="list-disc space-y-0.5 pl-5 text-foreground">
            {CHECKED.map(({ symptom, versions }) => (
              <li key={symptom}>
                {t(`checkScope.symptom.${symptom}`)}{" "}
                <span className="text-muted-foreground">
                  ({versions.join(", ")})
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="check-scope-cannot">
          <h3 id="check-scope-cannot" className="font-medium text-foreground">
            {t("checkScope.cannot")}
          </h3>
          {HANDOFFS.some((topic) => !topic.ready) && (
            <p className="text-muted-foreground">
              {t("checkScope.handoffPartial")}
            </p>
          )}
          <ul className="list-disc space-y-0.5 pl-5 text-foreground">
            {HANDOFFS.map(({ id }) => (
              <li key={id}>{t(`checkScope.handoff.${id}`)}</li>
            ))}
          </ul>
        </section>
      </CardContent>
    </Card>
  );
}
