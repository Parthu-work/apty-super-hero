import type {
  DomReadinessOutcome,
  ReadinessGateResult,
  ReadinessScoreResult,
  RunTypesMeasuredRow,
} from "@apty/browser-runtime";
import { APPLICATION_PRESETS } from "@apty/browser-runtime/apty/dom-config/index";
import { recomputeEffort } from "@apty/browser-runtime/apty/dom-readiness/effort";
import { StatusBadge } from "@apty/ui/components/ui/badge";
import { Input } from "@apty/ui/components/ui/input";
import { Notice } from "@apty/ui/components/ui/notice";
import { useTranslation } from "@apty/ui/i18n/context";
import { useId, useState } from "react";
import {
  READINESS_DIMENSIONS,
  READINESS_GATE,
  READINESS_GATE_STATUS,
  READINESS_GRADE,
  READINESS_RUN_TYPES,
} from "./dom-health-labels";

const GATE_ORDER: Record<ReadinessGateResult["status"], number> = {
  triggered: 0,
  unverified: 1,
  clear: 2,
};

const headCell = "px-1.5 py-1 font-medium";
const bodyCell = "px-1.5 py-1 text-muted-foreground";

function Gates({ gates }: { gates: readonly ReadinessGateResult[] }) {
  const { t } = useTranslation();
  const id = useId();
  const ordered = [...gates].sort(
    (a, b) => GATE_ORDER[a.status] - GATE_ORDER[b.status],
  );
  return (
    <div className="space-y-1.5">
      <h4 id={id} className="text-xs font-medium text-muted-foreground">
        {t("domHealth.readiness.gates")}
      </h4>
      {!gates.some((gate) => gate.triggered) && (
        <p className="text-small text-muted-foreground">
          {t("domHealth.readiness.gatesNone")}
        </p>
      )}
      <ul aria-labelledby={id} className="space-y-1">
        {ordered.map((gate) => {
          const status = READINESS_GATE_STATUS[gate.status];
          return (
            <li
              key={gate.id}
              className="flex items-center justify-between gap-2 text-sm"
            >
              <span className="text-foreground">
                {gate.id} {t(READINESS_GATE[gate.id])}
              </span>
              <StatusBadge tone={status.tone}>
                {t(status.label, { count: gate.evidence.count })}
              </StatusBadge>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Dimensions({ result }: { result: ReadinessScoreResult }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="space-y-1.5">
      <h4 id={id} className="text-xs font-medium text-muted-foreground">
        {t("domHealth.readiness.dimensions")}
      </h4>
      <table aria-labelledby={id} className="w-full text-left text-xs">
        <thead className="bg-muted/50 text-muted-foreground">
          <tr>
            <th scope="col" className={headCell}>
              {t("domHealth.readiness.colDimension")}
            </th>
            <th scope="col" className={headCell}>
              {t("domHealth.readiness.colScore")}
            </th>
            <th scope="col" className={headCell}>
              {t("domHealth.readiness.colEvidence")}
            </th>
          </tr>
        </thead>
        <tbody>
          {READINESS_DIMENSIONS.map(({ id: dimension, label }) => {
            const metric = result.dimensions[dimension];
            return (
              <tr key={dimension} className="border-t border-border">
                <th scope="row" className="px-1.5 py-1 font-normal">
                  {t(label)}
                </th>
                <td className={bodyCell}>
                  {metric.value === null
                    ? t("domHealth.readiness.notMeasured")
                    : Math.round(metric.value)}
                </td>
                <td className={bodyCell}>
                  {t("domHealth.readiness.evidence", {
                    numerator: metric.numerator.toLocaleString(),
                    denominator: metric.denominator.toLocaleString(),
                  })}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RunTypes({ rows }: { rows: readonly RunTypesMeasuredRow[] }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="space-y-1.5">
      <h4 id={id} className="text-xs font-medium text-muted-foreground">
        {t("domHealth.readiness.runTypes")}
      </h4>
      <div
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a keyboard must be able to scroll the region (axe scrollable-region-focusable)
        tabIndex={0}
        className="overflow-x-auto rounded-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <table aria-labelledby={id} className="w-full text-left text-xs">
          <thead className="bg-muted/50 text-muted-foreground">
            <tr>
              <th scope="col" className={headCell}>
                {t("domHealth.readiness.colState")}
              </th>
              {READINESS_RUN_TYPES.map((runType) => (
                <th key={runType.id} scope="col" className={headCell}>
                  {t(runType.label)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.stateKey} className="border-t border-border">
                <th
                  scope="row"
                  className="max-w-[140px] truncate px-1.5 py-1 font-mono font-normal"
                >
                  {row.stateKey}
                </th>
                {READINESS_RUN_TYPES.map((runType) => (
                  <td key={runType.id} className={bodyCell}>
                    {row.measured[runType.id]
                      ? t("domHealth.readiness.measured")
                      : t("domHealth.readiness.dash")}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const minutesOf = (value: string): number | undefined =>
  value.trim() === "" ? undefined : Number(value);

function Effort({ result }: { result: ReadinessScoreResult }) {
  const { t } = useTranslation();
  const id = useId();
  const [perElement, setPerElement] = useState(
    String(result.effort.minutesPerElement),
  );
  const [perGate, setPerGate] = useState(String(result.effort.minutesPerGate));
  const effort = recomputeEffort(result.effort, {
    perElement: minutesOf(perElement),
    perGate: minutesOf(perGate),
  });
  return (
    <div className="space-y-2">
      <h4 className="text-xs font-medium text-muted-foreground">
        {t("domHealth.readiness.effort")}
      </h4>
      <p className="text-sm font-medium text-foreground" aria-live="polite">
        {t("domHealth.readiness.effortHours", {
          hours: effort.hours,
          residual: effort.residualElements,
          gated: effort.gatedStates,
        })}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label
            htmlFor={`${id}-element`}
            className="block text-xs text-foreground"
          >
            {t("domHealth.readiness.minutesPerElement")}
          </label>
          <Input
            id={`${id}-element`}
            type="number"
            min={0}
            inputMode="decimal"
            value={perElement}
            aria-describedby={`${id}-note`}
            onChange={(event) => setPerElement(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <label
            htmlFor={`${id}-gate`}
            className="block text-xs text-foreground"
          >
            {t("domHealth.readiness.minutesPerGate")}
          </label>
          <Input
            id={`${id}-gate`}
            type="number"
            min={0}
            inputMode="decimal"
            value={perGate}
            aria-describedby={`${id}-note`}
            onChange={(event) => setPerGate(event.target.value)}
          />
        </div>
      </div>
      <p id={`${id}-note`} className="text-small text-muted-foreground">
        {t("domHealth.readiness.effortNote")}
      </p>
    </div>
  );
}

/**
 * The DR1 result: Baseline → Configured with the grade (Blocked when a
 * gate triggered; none on a Quick scan), the gates before the dimensions,
 * the run types each state was measured with, and the effort estimate.
 */
export function DomReadinessSection({
  readiness,
}: {
  readiness: DomReadinessOutcome;
}) {
  const { t } = useTranslation();
  const id = useId();
  if (!readiness.available) {
    return (
      <Notice
        tone="warning"
        className="mt-4"
        title={t("domHealth.readiness.unavailable")}
      >
        {readiness.error}
      </Notice>
    );
  }
  const shown = readiness.configured ?? readiness.baseline;
  const scoreText = (score: number | null) =>
    score === null ? t("domHealth.readiness.dash") : String(score);
  const grade = READINESS_GRADE[readiness.grade];
  return (
    <section
      aria-labelledby={id}
      className="mt-4 space-y-4 rounded-lg border border-border bg-card p-4"
    >
      <div className="space-y-1.5">
        <h3 id={id} className="text-sm font-medium text-foreground">
          {t("domHealth.readiness.title")}
        </h3>
        <p className="text-title font-semibold text-foreground">
          {readiness.configured
            ? t("domHealth.readiness.baselineConfigured", {
                baseline: scoreText(readiness.baseline.score),
                configured: scoreText(readiness.configured.score),
              })
            : t("domHealth.readiness.baselineOnly", {
                baseline: scoreText(readiness.baseline.score),
              })}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {readiness.quickScan ? (
            <StatusBadge tone="neutral">
              {t("domHealth.readiness.quickScan")}
            </StatusBadge>
          ) : (
            <StatusBadge tone={grade.tone}>{t(grade.label)}</StatusBadge>
          )}
        </div>
        <p
          className="text-small text-muted-foreground"
          data-testid="readiness-baseline"
        >
          {t("domConfig.tenant.baseline", {
            source: t(
              `domConfig.tenant.source.${readiness.baselineSource === "apty-default" ? "defaults" : readiness.baselineSource}`,
              {
                type:
                  APPLICATION_PRESETS.find(
                    (p) => p.code === readiness.applicationType,
                  )?.name ?? "",
              },
            ),
          })}
        </p>
        {readiness.quickScan && (
          <p className="text-small text-muted-foreground">
            {t("domHealth.readiness.quickScanNote")}
          </p>
        )}
        {readiness.reload?.runType === "repeat" && (
          <p className="text-small text-muted-foreground">
            {t("domHealth.readiness.repeatNote")}
          </p>
        )}
        <p className="text-small text-muted-foreground">
          {t("domHealth.readiness.provisional", {
            corpus: readiness.calibration.corpusVersion,
          })}
        </p>
      </div>
      <Gates gates={shown.gates} />
      <Dimensions result={shown} />
      <RunTypes rows={readiness.runTypesMeasured} />
      <Effort result={shown} />
    </section>
  );
}
