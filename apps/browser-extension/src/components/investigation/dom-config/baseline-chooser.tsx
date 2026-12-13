/**
 * The Baseline DOM Config verifies against and DOM Readiness scores on: the
 * application type's preset, with the tenant's own config merged over it,
 * as 5.x publishes APP_DATA. Held by DOM Config's store and shared with DOM
 * Health, so both pages measure the same configuration.
 */
import {
  APPLICATION_PRESETS,
  baselineConfig,
  parseTenantDomConfig,
  TENANT_CONFIG_MAX_CHARS,
  uninterpretedBaselineFields,
} from "@apty/browser-runtime/apty/dom-config/index";
import type { DomConfigSchema } from "@apty/dom-snapshot";
import { Button } from "@apty/ui/components/ui/button";
import { Notice } from "@apty/ui/components/ui/notice";
import { useTranslation } from "@apty/ui/i18n/context";
import { useId, useMemo, useState } from "react";

export interface BaselineChoice {
  tenantConfig: DomConfigSchema | null;
  applicationType: string | null;
}

const FIELD =
  "w-full rounded-md border border-input bg-background text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50";

export function BaselineChooser({
  choice,
  disabled = false,
  onTenantConfig,
  onApplicationType,
}: {
  choice: BaselineChoice;
  disabled?: boolean;
  onTenantConfig: (config: DomConfigSchema | null) => void;
  onApplicationType: (code: string | null) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const baseline = useMemo(
    () =>
      baselineConfig({
        tenant: choice.tenantConfig,
        applicationType: choice.applicationType,
      }),
    [choice.tenantConfig, choice.applicationType],
  );
  const unrun = useMemo(
    () => uninterpretedBaselineFields(baseline.schema),
    [baseline.schema],
  );
  const presetName = APPLICATION_PRESETS.find(
    (p) => p.code === baseline.applicationType,
  )?.name;
  return (
    <section aria-labelledby={`${id}-title`} className="space-y-2">
      <h4 id={`${id}-title`} className="text-xs font-semibold text-foreground">
        {t("domConfig.tenant.title")}
      </h4>
      <p className="text-xs text-muted-foreground">
        {t("domConfig.tenant.body")}
      </p>
      <div className="space-y-1">
        <label
          htmlFor={`${id}-type`}
          className="block text-xs font-medium text-foreground"
        >
          {t("domConfig.tenant.applicationType")}
        </label>
        <select
          id={`${id}-type`}
          value={choice.applicationType ?? ""}
          disabled={disabled}
          aria-describedby={`${id}-type-help`}
          onChange={(e) => onApplicationType(e.target.value || null)}
          className={`h-9 px-2 text-xs ${FIELD}`}
        >
          <option value="">{t("domConfig.tenant.noApplicationType")}</option>
          {APPLICATION_PRESETS.map((preset) => (
            <option key={preset.code} value={preset.code}>
              {preset.name}
            </option>
          ))}
        </select>
        <p id={`${id}-type-help`} className="text-xs text-muted-foreground">
          {t("domConfig.tenant.applicationTypeHelp")}
        </p>
      </div>
      <p className="text-xs text-foreground" data-testid="baseline-source">
        {t("domConfig.tenant.baseline", {
          source: t(`domConfig.tenant.source.${baseline.source}`, {
            type: presetName ?? "",
          }),
        })}
      </p>
      {unrun.length > 0 && (
        <Notice tone="warning">
          {t("domConfig.tenant.unrunFunctions", { fields: unrun.join(", ") })}
        </Notice>
      )}
      <label
        htmlFor={`${id}-json`}
        className="block text-xs font-medium text-foreground"
      >
        {t("domConfig.tenant.label")}
      </label>
      <textarea
        id={`${id}-json`}
        value={text}
        disabled={disabled}
        maxLength={TENANT_CONFIG_MAX_CHARS}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        spellCheck={false}
        className={`p-2 font-mono text-xs ${FIELD}`}
      />
      {error && (
        <Notice tone="error">{t("domConfig.tenant.invalid", { error })}</Notice>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={disabled || !text.trim()}
          onClick={() => {
            const parsed = parseTenantDomConfig(text);
            if (!parsed.ok) {
              setError(parsed.error);
              return;
            }
            setError(null);
            setText("");
            onTenantConfig(parsed.config);
          }}
        >
          {t("domConfig.tenant.import")}
        </Button>
        {choice.tenantConfig && (
          <Button
            size="sm"
            variant="secondary"
            disabled={disabled}
            onClick={() => onTenantConfig(null)}
          >
            {t("domConfig.tenant.remove")}
          </Button>
        )}
      </div>
    </section>
  );
}
