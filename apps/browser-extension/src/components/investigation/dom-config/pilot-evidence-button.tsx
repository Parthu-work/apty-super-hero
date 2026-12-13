import { pilotEvidence } from "@apty/browser-runtime/apty/dom-verify/index";
import { Button } from "@apty/ui/components/ui/button";
import { useTranslation } from "@apty/ui/i18n/context";
import { FileJsonIcon } from "lucide-react";
import { useId } from "react";
import { download, pilotEvidenceFileName } from "./copy-format";
import type { DomConfigState } from "./dom-config-store";

/** DOM Readiness pilot (K4): the DOM Config half of the pilot record, offered once there is a verification or a drift result to put in it. */
export function PilotEvidenceButton({ state }: { state: DomConfigState }) {
  const { t } = useTranslation();
  const hintId = useId();
  const report = state.report;
  const drift = state.drift.result;
  const verified =
    report?.verification && report.verification.status !== "skipped";
  if (!state.v2Enabled || !report || (!verified && !drift)) return null;
  return (
    <div className="space-y-1">
      <Button
        variant="secondary"
        className="w-full"
        aria-describedby={hintId}
        onClick={() =>
          download(
            JSON.stringify(
              pilotEvidence({
                report,
                choices: state.ruleChoices,
                drift,
              }),
              null,
              2,
            ),
            pilotEvidenceFileName(report.applicationName),
            "application/json",
          )
        }
      >
        <FileJsonIcon aria-hidden="true" />
        {t("domConfig.pilot.download")}
      </Button>
      <p id={hintId} className="text-muted-foreground">
        {t("domConfig.pilot.hint")}
      </p>
    </div>
  );
}
