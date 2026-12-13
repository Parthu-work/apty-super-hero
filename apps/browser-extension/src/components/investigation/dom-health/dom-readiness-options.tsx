import type { DeploymentMode } from "@apty/browser-runtime";
import type { DomConfigSchema } from "@apty/dom-snapshot";
import { useTranslation } from "@apty/ui/i18n/context";
import { useId } from "react";
import {
  type BaselineChoice,
  BaselineChooser,
} from "../dom-config/baseline-chooser";
import { type DomHealthStore, useDomHealthState } from "../dom-health-store";

const checkbox =
  "mt-0.5 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * DOM Readiness choices for the next check: whether it may reload the tab
 * (the only way to a full check with a grade), how Apty is deployed, the
 * Baseline (shared with DOM Config), and whether DOM Config's held proposal
 * is scored as Configured.
 */
export function DomReadinessOptions({
  store,
  disabled,
  hasProposal,
  baselineChoice,
  onTenantConfig,
  onApplicationType,
}: {
  store: DomHealthStore;
  disabled: boolean;
  hasProposal: boolean;
  baselineChoice: BaselineChoice;
  onTenantConfig: (config: DomConfigSchema | null) => void;
  onApplicationType: (code: string | null) => void;
}) {
  const { t } = useTranslation();
  const { readinessChoices } = useDomHealthState(store);
  const id = useId();
  return (
    <fieldset disabled={disabled} className="mt-6 space-y-3">
      <legend className="mb-2 text-xs font-medium text-muted-foreground">
        {t("domHealth.readiness.options")}
      </legend>
      <div className="flex items-start gap-2">
        <input
          id={`${id}-reload`}
          type="checkbox"
          className={checkbox}
          checked={readinessChoices.allowReload}
          aria-describedby={`${id}-reload-help`}
          onChange={(event) =>
            store.setReadinessChoices({ allowReload: event.target.checked })
          }
        />
        <div className="space-y-0.5">
          <label
            htmlFor={`${id}-reload`}
            className="block text-sm font-medium text-foreground"
          >
            {t("domHealth.readiness.allowReload")}
          </label>
          <p
            id={`${id}-reload-help`}
            className="text-small text-muted-foreground"
          >
            {t("domHealth.readiness.allowReloadHelp")}
          </p>
        </div>
      </div>
      <div className="space-y-1.5">
        <label
          htmlFor={`${id}-mode`}
          className="block text-sm font-medium text-foreground"
        >
          {t("domHealth.readiness.deploymentMode")}
        </label>
        <select
          id={`${id}-mode`}
          value={readinessChoices.deploymentMode}
          aria-describedby={`${id}-mode-help`}
          onChange={(event) =>
            store.setReadinessChoices({
              deploymentMode: event.target.value as DeploymentMode,
            })
          }
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
        >
          <option value="extension">
            {t("domHealth.readiness.modeExtension")}
          </option>
          <option value="injected">
            {t("domHealth.readiness.modeInjected")}
          </option>
        </select>
        <p id={`${id}-mode-help`} className="text-small text-muted-foreground">
          {t("domHealth.readiness.deploymentModeHelp")}
        </p>
      </div>
      <BaselineChooser
        choice={baselineChoice}
        disabled={disabled}
        onTenantConfig={onTenantConfig}
        onApplicationType={onApplicationType}
      />
      {hasProposal ? (
        <div className="flex items-start gap-2">
          <input
            id={`${id}-proposal`}
            type="checkbox"
            className={checkbox}
            checked={readinessChoices.useProposal}
            aria-describedby={`${id}-proposal-help`}
            onChange={(event) =>
              store.setReadinessChoices({ useProposal: event.target.checked })
            }
          />
          <div className="space-y-0.5">
            <label
              htmlFor={`${id}-proposal`}
              className="block text-sm font-medium text-foreground"
            >
              {t("domHealth.readiness.useProposal")}
            </label>
            <p
              id={`${id}-proposal-help`}
              className="text-small text-muted-foreground"
            >
              {t("domHealth.readiness.useProposalHelp")}
            </p>
          </div>
        </div>
      ) : (
        <p className="text-small text-muted-foreground">
          {t("domHealth.readiness.noProposal")}
        </p>
      )}
    </fieldset>
  );
}
