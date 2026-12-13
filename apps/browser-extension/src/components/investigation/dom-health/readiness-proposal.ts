import {
  baselineConfig,
  type DomConfigReport,
  toAptyDomConfig,
} from "@apty/browser-runtime/apty/dom-config/index";
import type { DomHealthReadinessOptions } from "@apty/browser-runtime/apty/dom-readiness/index";
import { PARTIAL_ROWS_FUNCTION } from "@apty/browser-runtime/apty/dom-verify/plan";
import { type DomConfigSchema, domConfigSchema } from "@apty/dom-snapshot";
import { useMemo, useSyncExternalStore } from "react";
import { exportedReport, type RuleChoices } from "../dom-config/copy-format";
import type { DomConfigState } from "../dom-config/dom-config-store";

/** DOM Config's held proposal, as exported (the rules the SE left included), as overrides on the Baseline. */
export function domConfigProposal(
  report: DomConfigReport,
  choices: RuleChoices,
): DomConfigSchema {
  const overrides = toAptyDomConfig(exportedReport(report, choices));
  return domConfigSchema({
    ...overrides,
    partialSelectorsFunction: overrides.partialSelectorsConditions.length
      ? PARTIAL_ROWS_FUNCTION
      : null,
  });
}

export interface DomConfigSource {
  getState: () => DomConfigState;
  subscribe: (listener: () => void) => () => void;
  setTenantConfig: (config: DomConfigSchema | null) => void;
  setApplicationType: (
    code: string | null,
    ignoredRoots?: readonly string[],
  ) => void;
}

/** The readiness options for DOM Config's Baseline; none for 5.x's defaults, which the audit assumes. */
export function readinessBaseline(
  choice: Pick<DomConfigState, "tenantConfig" | "applicationType">,
): Pick<
  DomHealthReadinessOptions,
  "baseline" | "baselineSource" | "applicationType"
> {
  const baseline = baselineConfig({
    tenant: choice.tenantConfig,
    applicationType: choice.applicationType,
  });
  if (baseline.source === "defaults") return {};
  return {
    baseline: baseline.schema,
    baselineSource: baseline.source,
    ...(baseline.applicationType
      ? { applicationType: baseline.applicationType }
      : {}),
  };
}

/** The Baseline DOM Config holds now (tenant config and application type). */
export function useDomConfigBaselineChoice(
  store: DomConfigSource,
): Pick<DomConfigState, "tenantConfig" | "applicationType"> {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  return useMemo(
    () => ({
      tenantConfig: state.tenantConfig,
      applicationType: state.applicationType,
    }),
    [state.tenantConfig, state.applicationType],
  );
}

/** The proposal DOM Config holds now; null when it holds no report. */
export function useDomConfigProposal(
  store: DomConfigSource,
): DomConfigSchema | null {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const { report, ruleChoices, includeReview, includeRecordSpecific } = state;
  return useMemo(
    () =>
      report
        ? domConfigProposal(report, {
            ruleChoices,
            includeReview,
            includeRecordSpecific,
          })
        : null,
    [report, ruleChoices, includeReview, includeRecordSpecific],
  );
}
