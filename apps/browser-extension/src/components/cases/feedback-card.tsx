/**
 * Options → General → Feedback (KB-RAG K25, L3): the case outcomes on this
 * device and the pilot's measures, exported as CSV, each reviewed in the
 * dialog before Copy or Download. Clear is off while a policy is set.
 * Nothing is sent.
 */

import {
  type CaseRecord,
  type PilotMeasures,
  pilotMeasures,
  pilotMeasuresCsv,
  rulePrecision,
  rulePrecisionCsv,
  symptomResolution,
  symptomResolutionCsv,
  type VerdictCount,
  verdictReport,
} from "@apty/agent-core";
import { feedbackCsv } from "@apty/browser-runtime/case/feedback-store";
import { loadOrgPolicy } from "@apty/browser-runtime/runtime/org-policy";
import type { FeedbackRow } from "@apty/browser-runtime/storage/case-store";
import {
  clearVerdictCounts,
  verdictCounts,
} from "@apty/browser-runtime/storage/verdict-count-store";
import { Button } from "@apty/ui/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@apty/ui/components/ui/card";
import { useTranslation } from "@apty/ui/i18n/context";
import { copyText } from "@apty/ui/lib/clipboard";
import { MessageSquareWarning } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { caseStore } from "../../services/cases";
import { BundleReviewDialog } from "../investigation/bundle-review-dialog";

type Export = {
  kind: "csv" | "measures" | "precision" | "resolution";
  text: string;
} | null;

const EXPORTS = {
  csv: {
    filename: "apty-kb-feedback",
    extension: "csv",
    descriptionKey: "feedback.csvDescription",
    labelKey: "feedback.csvLabel",
  },
  measures: {
    filename: "apty-pilot-measures",
    extension: "csv",
    descriptionKey: "feedback.measures.csvDescription",
    labelKey: "feedback.measures.csvLabel",
  },
  precision: {
    filename: "apty-rule-precision",
    extension: "csv",
    descriptionKey: "feedback.measures.precisionDescription",
    labelKey: "feedback.measures.precisionLabel",
  },
  resolution: {
    filename: "apty-symptom-resolution",
    extension: "csv",
    descriptionKey: "feedback.measures.resolutionDescription",
    labelKey: "feedback.measures.resolutionLabel",
  },
} as const;

const MEASURE_COLUMNS = [
  "cases",
  "checkAnswered",
  "notCovered",
  "resolved",
  "escalated",
] as const;

/** K27, R4: the pilot's counts by version, and the median time to a first verdict. */
function PilotMeasuresTable({ measures }: { measures: PilotMeasures[] }) {
  const { t } = useTranslation();
  if (measures.length === 0) return null;
  return (
    <div className="overflow-x-auto" data-testid="pilot-measures">
      <table className="w-full text-left text-sm">
        <caption className="pb-1 text-left text-sm font-medium text-foreground">
          {t("feedback.measures.title")}
        </caption>
        <thead className="text-muted-foreground">
          <tr>
            <th scope="col" className="py-1 pr-3 font-medium">
              {t("feedback.measures.version")}
            </th>
            {MEASURE_COLUMNS.map((column) => (
              <th key={column} scope="col" className="py-1 pr-3 font-medium">
                {t(`feedback.measures.${column}`)}
              </th>
            ))}
            <th scope="col" className="py-1 pr-3 font-medium">
              {t("feedback.measures.median")}
            </th>
          </tr>
        </thead>
        <tbody>
          {measures.map((m) => (
            <tr key={m.version} className="border-t border-border">
              <th scope="row" className="py-1.5 pr-3 font-medium">
                {m.version}
              </th>
              {MEASURE_COLUMNS.map((column) => (
                <td key={column} className="py-1.5 pr-3">
                  {m[column]}
                </td>
              ))}
              <td className="py-1.5 pr-3">
                {m.medianSecondsToVerdict === null
                  ? "-"
                  : t("feedback.measures.seconds", {
                      seconds: m.medianSecondsToVerdict,
                    })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FeedbackCard() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<FeedbackRow[]>([]);
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [verdicts, setVerdicts] = useState<VerdictCount[]>([]);
  const [copied, setCopied] = useState(false);
  const [locked, setLocked] = useState(true);
  const [exported, setExported] = useState<Export>(null);

  const reload = useCallback(() => {
    void caseStore()
      .feedback()
      .then(setRows)
      .catch(() => setRows([]));
    void Promise.resolve()
      .then(() => caseStore().list())
      .then((list) => setCases(list ?? []))
      .catch(() => setCases([]));
    void verdictCounts()
      .then(setVerdicts)
      .catch(() => setVerdicts([]));
  }, []);

  useEffect(() => {
    reload();
    void loadOrgPolicy()
      .then((state) => setLocked(state.kind !== "none"))
      .catch(() => setLocked(true));
  }, [reload]);

  const day = new Date().toISOString().slice(0, 10);
  const shown = EXPORTS[exported?.kind ?? "csv"];
  const measures = pilotMeasures(cases);
  const precision = rulePrecision(cases);
  const resolution = symptomResolution(cases);

  return (
    <Card id="feedback">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageSquareWarning aria-hidden="true" className="h-5 w-5" />
          {t("feedback.title")}
        </CardTitle>
        <CardDescription>{t("feedback.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-foreground" data-testid="feedback-count">
          {t("feedback.count", { count: rows.length })}
        </p>
        <p className="text-sm text-foreground" data-testid="verdict-count">
          {t("verdictFeedback.counted", {
            right: verdicts.reduce((sum, v) => sum + v.up, 0),
            wrong: verdicts.reduce((sum, v) => sum + v.down, 0),
          })}
        </p>
        <PilotMeasuresTable measures={measures} />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={rows.length === 0}
            onClick={() =>
              setExported({
                kind: "csv",
                text: feedbackCsv(rows),
              })
            }
          >
            {t("feedback.exportCsv")}
          </Button>
          <Button
            variant="secondary"
            disabled={measures.length === 0}
            onClick={() =>
              setExported({
                kind: "measures",
                text: pilotMeasuresCsv(measures),
              })
            }
          >
            {t("feedback.measures.export")}
          </Button>
          <Button
            variant="secondary"
            disabled={precision.length === 0}
            onClick={() =>
              setExported({
                kind: "precision",
                text: rulePrecisionCsv(precision),
              })
            }
          >
            {t("feedback.measures.precisionExport")}
          </Button>
          <Button
            variant="secondary"
            disabled={resolution.length === 0}
            onClick={() =>
              setExported({
                kind: "resolution",
                text: symptomResolutionCsv(resolution),
              })
            }
          >
            {t("feedback.measures.resolutionExport")}
          </Button>
          <Button
            variant="secondary"
            disabled={verdicts.length === 0}
            onClick={() =>
              void copyText(verdictReport(verdicts)).then(setCopied)
            }
          >
            {t(copied ? "common.copied" : "verdictFeedback.copyVerdicts")}
          </Button>
          <Button
            variant="danger"
            disabled={locked || rows.length + verdicts.length === 0}
            onClick={() =>
              void Promise.all([
                caseStore().clearFeedback(),
                clearVerdictCounts(),
              ]).then(reload)
            }
          >
            {t("feedback.clear")}
          </Button>
        </div>
        {locked && (
          <p className="text-xs text-muted-foreground">
            {t("feedback.clearLocked")}
          </p>
        )}
      </CardContent>
      <BundleReviewDialog
        json={exported?.text ?? null}
        filePrefix="apty-kb-feedback"
        filename={`${shown.filename}-${day}.${shown.extension}`}
        mediaType="text/csv"
        descriptionKey={shown.descriptionKey}
        labelKey={shown.labelKey}
        onClose={() => setExported(null)}
      />
    </Card>
  );
}
