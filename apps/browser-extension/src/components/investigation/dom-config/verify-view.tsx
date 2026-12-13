/**
 * DOM Config v2 (org policy `domReadinessV2`): the verify sweep, the
 * tenant config that becomes the Baseline, the merge preview of what 5.x
 * will run, and the drift check. The sweep and the check navigate the
 * crawl's tab and replay recorded click paths in it; everything they
 * report comes from `dom-verify`, each page's reason included.
 */
import {
  type DomConfigReport,
  parseTenantDomConfig,
  TENANT_CONFIG_MAX_CHARS,
} from "@apty/browser-runtime/apty/dom-config/index";
import { isReachReason } from "@apty/browser-runtime/apty/dom-verify/index";
import { Button } from "@apty/ui/components/ui/button";
import { Notice } from "@apty/ui/components/ui/notice";
import { useTranslation } from "@apty/ui/i18n/context";
import { type ReactNode, useId, useState } from "react";
import { exportedReport, pathOf, type RuleChoices } from "./copy-format";
import { type DomConfigState, ruleChoicesOf } from "./dom-config-store";
import { Wrapped } from "./report-parts";
import { verificationSummary } from "./verification-parts";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-1.5">
      <h4 className="text-xs font-semibold text-foreground">{title}</h4>
      {children}
    </section>
  );
}

function Json({ label, value }: { label: string; value: unknown }) {
  return (
    <figure className="space-y-1">
      <figcaption className="text-xs text-muted-foreground">{label}</figcaption>
      <pre
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a keyboard must be able to scroll the region (axe scrollable-region-focusable)
        tabIndex={0}
        className="max-h-64 overflow-auto rounded-md border bg-muted p-2 font-mono text-xs text-foreground"
      >
        {JSON.stringify(value, null, 2)}
      </pre>
    </figure>
  );
}

function TenantImport({
  state,
  onImport,
}: {
  state: DomConfigState;
  onImport: (config: DomConfigState["tenantConfig"]) => void;
}) {
  const { t } = useTranslation();
  const fieldId = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const source = state.tenantConfig ? "tenant" : "defaults";
  return (
    <Section title={t("domConfig.tenant.title")}>
      <p className="text-xs text-muted-foreground">
        {t("domConfig.tenant.body")}
      </p>
      <p className="text-xs text-foreground" data-testid="baseline-source">
        {t("domConfig.tenant.baseline", {
          source: t(`domConfig.tenant.source.${source}`),
        })}
      </p>
      <label htmlFor={fieldId} className="block text-xs text-foreground">
        {t("domConfig.tenant.label")}
      </label>
      <textarea
        id={fieldId}
        value={text}
        maxLength={TENANT_CONFIG_MAX_CHARS}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        spellCheck={false}
        className="w-full rounded-md border bg-background p-2 font-mono text-xs"
      />
      {error && (
        <Notice tone="error">{t("domConfig.tenant.invalid", { error })}</Notice>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={!text.trim()}
          onClick={() => {
            const parsed = parseTenantDomConfig(text);
            if (!parsed.ok) {
              setError(parsed.error);
              return;
            }
            setError(null);
            setText("");
            onImport(parsed.config);
          }}
        >
          {t("domConfig.tenant.import")}
        </Button>
        {state.tenantConfig && (
          <Button size="sm" variant="secondary" onClick={() => onImport(null)}>
            {t("domConfig.tenant.remove")}
          </Button>
        )}
      </div>
    </Section>
  );
}

function MergePreview({
  report,
  choices,
}: {
  report: DomConfigReport;
  choices: RuleChoices;
}) {
  const { t } = useTranslation();
  const merged = exportedReport(report, choices).effectiveConfig;
  if (!merged) return null;
  return (
    <Section title={t("domConfig.merge.title")}>
      {merged.replacesBaselinePartial && (
        <Notice tone="warning">{t("domConfig.merge.replacesPartial")}</Notice>
      )}
      <Json label={t("domConfig.merge.overrides")} value={merged.overrides} />
      <Json label={t("domConfig.merge.effective")} value={merged.effective} />
      {merged.inexpressible.length > 0 && (
        <details className="rounded-md border px-2 py-1.5">
          <summary className="cursor-pointer text-xs font-medium text-foreground">
            {t("domConfig.merge.inexpressible", {
              count: merged.inexpressible.length,
            })}
          </summary>
          <ul className="mt-1 space-y-1 text-xs text-foreground">
            {merged.inexpressible.map((item) => (
              <li
                key={`${item.setting}-${item.condition.attribute ?? ""}-${item.condition.operator}-${item.condition.value}`}
              >
                <code className="font-mono [overflow-wrap:anywhere]">
                  {[
                    item.condition.attribute,
                    item.condition.operator,
                    item.condition.value,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </code>{" "}
                · <Wrapped>{item.reason}</Wrapped>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

export function VerifyView({
  state,
  report,
  disabledReason,
  onVerify,
  onStop,
  onSkip,
  onTenantConfig,
}: {
  state: DomConfigState;
  report: DomConfigReport;
  disabledReason: string | null;
  onVerify: () => void;
  onStop: () => void;
  onSkip: (skip: boolean) => void;
  onTenantConfig: (config: DomConfigState["tenantConfig"]) => void;
}) {
  const { t } = useTranslation();
  const { verify } = state;
  const running = verify.phase === "running";
  const verification = report.verification;
  return (
    <div className="space-y-4 text-xs">
      <p className="text-muted-foreground">{t("domConfig.verify.intro")}</p>
      <label className="flex items-start gap-2 text-foreground">
        <input
          type="checkbox"
          className="mt-0.5"
          checked={state.skipVerification}
          disabled={running}
          onChange={(e) => onSkip(e.target.checked)}
        />
        <span>
          {t("domConfig.verify.skip")}
          <span className="block text-muted-foreground">
            {t("domConfig.verify.skipHint")}
          </span>
        </span>
      </label>
      {disabledReason && <Notice tone="info">{disabledReason}</Notice>}
      {verify.phase === "failed" && (
        <Notice tone="error">
          {t("domConfig.verify.failed", { error: verify.error ?? "" })}
        </Notice>
      )}
      <p
        className="text-foreground"
        role="status"
        data-testid="verify-status"
        data-phase={verify.phase}
      >
        {running
          ? t("domConfig.verify.running", {
              index: verify.progress?.stateIndex ?? 1,
              count: verify.progress?.stateCount ?? 1,
            })
          : verificationSummary(t, verification)}
      </p>
      {verification?.status === "partial" && (
        <Notice tone="warning">{t("domConfig.verify.partial")}</Notice>
      )}
      {running ? (
        <Button variant="danger" className="w-full" onClick={onStop}>
          {t("domConfig.verify.stop")}
        </Button>
      ) : (
        <Button
          className="w-full"
          disabled={state.skipVerification || disabledReason !== null}
          onClick={onVerify}
        >
          {t(
            verification && verification.status !== "skipped"
              ? "domConfig.verify.runAgain"
              : "domConfig.verify.run",
          )}
        </Button>
      )}
      {verification && verification.states.length > 0 && (
        <Section title={t("domConfig.verify.states")}>
          <ul className="space-y-1 text-foreground">
            {verification.states.map((s) => (
              <li key={s.stateKey} data-testid="verify-state">
                <Wrapped>
                  {t("domConfig.verify.stateRow", {
                    state: pathOf(s.stateKey),
                    status: t(`domConfig.verify.stateStatus.${s.status}`),
                    configs: s.configsChecked,
                    elements: s.elements,
                  })}
                </Wrapped>
                {s.reason && (
                  <span
                    data-testid="verify-state-reason"
                    data-reason={s.reason}
                  >
                    {` · ${t(`domConfig.verify.stateReason.${s.reason}`)}`}
                  </span>
                )}
                {s.partial && ` · ${t("domConfig.verify.partialState")}`}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <TenantImport state={state} onImport={onTenantConfig} />
      <MergePreview report={report} choices={ruleChoicesOf(state)} />
    </div>
  );
}

export function DriftView({
  state,
  disabledReason,
  onCheck,
  onStop,
}: {
  state: DomConfigState;
  disabledReason: string | null;
  onCheck: () => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  const { drift } = state;
  const running = drift.phase === "running";
  const result = drift.result;
  return (
    <div className="space-y-4 text-xs">
      <p className="text-muted-foreground">{t("domConfig.drift.intro")}</p>
      {disabledReason && <Notice tone="info">{disabledReason}</Notice>}
      {drift.phase === "failed" && (
        <Notice tone="error">
          {t("domConfig.drift.failed", { error: drift.error ?? "" })}
        </Notice>
      )}
      {running ? (
        <>
          <p role="status" className="text-foreground">
            {t("domConfig.drift.running")}
          </p>
          <Button variant="danger" className="w-full" onClick={onStop}>
            {t("domConfig.verify.stop")}
          </Button>
        </>
      ) : (
        <Button
          className="w-full"
          disabled={disabledReason !== null}
          onClick={onCheck}
        >
          {t("domConfig.drift.run")}
        </Button>
      )}
      {result && (
        <Section title={t("domConfig.drift.title")}>
          <p
            className="text-foreground"
            role="status"
            data-testid="drift-total"
            data-breaking={result.breaking}
          >
            {result.breaking === 0
              ? t("domConfig.drift.noBreaks")
              : t("domConfig.drift.breaking", { count: result.breaking })}
          </p>
          <ul className="space-y-2">
            {result.states.map((s) => (
              <li key={s.stateKey} data-testid="drift-state">
                <p className="text-foreground">
                  <Wrapped>
                    {s.status === "checked"
                      ? t("domConfig.drift.stateRow", {
                          state: pathOf(s.stateKey),
                          breaking: s.breaking.length,
                          checked: s.checked,
                          absent: s.absent,
                          notCheckable: s.notCheckable,
                        })
                      : s.status === "not-checkable"
                        ? t("domConfig.drift.notCheckable", {
                            state: pathOf(s.stateKey),
                            reason: t(
                              s.reason === "url"
                                ? "domConfig.drift.notCheckableReason.url"
                                : "domConfig.drift.notCheckableReason.selectors",
                            ),
                          })
                        : t("domConfig.drift.stateFailed", {
                            state: pathOf(s.stateKey),
                            reason: isReachReason(s.reason)
                              ? t(`domConfig.verify.stateReason.${s.reason}`)
                              : (s.reason ?? ""),
                          })}
                  </Wrapped>
                </p>
                {s.breaking.length > 0 && (
                  <ul className="mt-1 space-y-0.5 pl-3">
                    {s.breaking.map((b) => (
                      <li
                        key={`${b.selector}-${b.verdict}`}
                        data-testid="drift-break"
                        className="text-foreground"
                      >
                        <code className="font-mono [overflow-wrap:anywhere]">
                          {b.selector}
                        </code>{" "}
                        · {b.tag}
                        {b.role ? ` (${b.role})` : ""} · {b.verdict}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
