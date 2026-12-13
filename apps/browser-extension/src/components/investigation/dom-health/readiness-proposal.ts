import {
  type DomConfigReport,
  toAptyDomConfig,
} from "@apty/browser-runtime/apty/dom-config/index";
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
