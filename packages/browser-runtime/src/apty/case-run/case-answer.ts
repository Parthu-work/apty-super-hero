/**
 * The case run as a check's answer (SE flow WP10): the 4.x workflow
 * symptoms run the WP9 groups through the orchestrator, and the result is
 * returned as the check's `DiagnosisResult` with the case result on it, so
 * the chat, the case recorder and the transcript keep working unchanged.
 */
import type {
  CaseRunResult,
  CheckGroup,
  ChecklistRow,
  SymptomId,
} from "@apty/agent-core";
import { jsonOf, records, resolveItems, text } from "../diagnosis/pack-kit.js";
import { withRegexOutcomes } from "../diagnosis/regex-outcomes.js";
import type {
  Cause,
  ClientEvidence,
  DiagnosisResult,
  GateId,
  PackId,
  RuleId,
  VerdictStatus,
} from "../diagnosis/types.js";
import { FOUR_X_VERIFIED_ON } from "../diagnosis/widget-not-visible-4x.js";
import { workflow5x } from "../diagnosis/workflow-5x.js";
import type { Page4xRead, Page4xRequest } from "../probes/page-4x.js";
import {
  flowIdOf,
  GROUPS_4X,
  noData4x,
  page4xRequest,
  pageFacts4x,
} from "./case-4x.js";
import { type CaseGroup, runCase } from "./orchestrator.js";

/** The symptoms the case run answers in Phase 1 (PHASE-1-WORKFLOWS §3). */
export const CASE_SYMPTOMS: ReadonlySet<SymptomId> = new Set([
  "S-LIST",
  "S-AUTO",
  "S-LAUNCH",
  "S-STEP",
]);

export interface CaseRun4xSources {
  load(names: readonly string[]): Promise<ClientEvidence>;
  readPage(request: Page4xRequest): Promise<Page4xRead | undefined>;
  pageUrl?: string;
  mode?: "extension" | "injected";
  signal?: AbortSignal;
  onRow?(row: ChecklistRow): void;
  previous?: readonly ChecklistRow[];
  online?: boolean;
  now?: number;
}

export async function runCase4x(
  symptoms: readonly SymptomId[],
  query: string | undefined,
  sources: CaseRun4xSources,
): Promise<CaseRunResult> {
  const wanted = symptoms.filter((s) => CASE_SYMPTOMS.has(s));
  return runCase({
    version: "4.x",
    symptoms: wanted,
    ...(query ? { query } : {}),
    groups: GROUPS_4X,
    load: sources.load,
    itemIdOf: (evidence) => flowIdOf(evidence, query),
    prepare: (evidence) => withRegexOutcomes(evidence, sources.pageUrl),
    noDataOf: (evidence) => noData4x(evidence, sources.online ?? true),
    pageOf: async (evidence) => {
      const read = await sources.readPage(
        page4xRequest(evidence, flowIdOf(evidence, query)),
      );
      return pageFacts4x(read, sources.mode);
    },
    now: sources.now ?? Date.now(),
    ...(sources.signal ? { signal: sources.signal } : {}),
    ...(sources.onRow ? { onRow: sources.onRow } : {}),
    ...(sources.previous ? { previous: sources.previous } : {}),
  });
}

const VERDICT: Record<CaseRunResult["status"], VerdictStatus> = {
  issues: "cause_found",
  candidates: "candidates",
  clear: "no_cause_in_data",
  no_data: "no_data",
};

/** The case result as the check's result: causes for the transcript, the case on `caseRun`. */
export function caseAsDiagnosis(
  result: CaseRunResult,
  packId: PackId,
  query: string | undefined,
): DiagnosisResult {
  const shown = result.issues.length > 0 ? result.issues : result.candidates;
  const causes: Cause[] = shown.map((c) => ({
    ruleId: c.ruleId as RuleId,
    cardPageId: c.cardPageId ?? "",
    params: { subject: c.subject },
    summary: c.summary,
    fix: c.fix,
    evidence: c.evidence,
  }));
  return {
    packId,
    cardPageId: shown[0]?.cardPageId ?? "",
    verifiedOn: FOUR_X_VERIFIED_ON,
    aptyVersion: "4.x",
    subject: { kind: "workflow", ...(query ? { query } : {}), matched: [] },
    gates: [],
    verdict: {
      status: VERDICT[result.status],
      headline:
        result.status === "no_data" && result.noDataReason
          ? `${result.headline}: ${result.noDataReason}`
          : result.headline,
      causes,
    },
    confidence:
      result.status === "issues"
        ? "likely"
        : result.status === "candidates"
          ? "possible"
          : "unknown",
    files: [],
    notChecked: [],
    filesFromReplay: true,
    caseRun: result,
  };
}

/** The rows of the conversation's last case, for "Changed since last check" on Re-check. */
const lastRows = new Map<string, readonly ChecklistRow[]>();

export const previousCaseRows = (conversation: string, key: string) =>
  lastRows.get(`${conversation}\u0000${key}`);

export function rememberCaseRows(
  conversation: string,
  key: string,
  rows: readonly ChecklistRow[],
) {
  if (lastRows.size > 50) lastRows.clear();
  lastRows.set(`${conversation}\u0000${key}`, rows);
}

/** The checklist group a 5.x check's gate belongs to (C6's names). */
const GATE_GROUP: Partial<Record<GateId, CheckGroup>> = {
  data: "Load",
  version: "Load",
  environment: "Load",
  "environment-match": "Load",
  page: "Load",
  flags: "Item",
  published: "Item",
  language: "Item",
  schema: "Item",
  restriction: "Widget",
  "widget-audience": "Widget",
  segments: "Audience",
  "segment-consistency": "Audience",
  "visibility-rule": "Rules",
  "auto-trigger": "Auto-trigger",
  "auto-trigger-rule": "Auto-trigger",
  "auto-trigger-dialog": "Auto-trigger",
  "auto-trigger-frequency": "User history",
  "start-step": "Launch",
  steps: "Steps",
  element: "Element",
};

/**
 * A finished check pack as a case group: its gates as rows, its verdict's
 * causes as issues (or candidates when the verdict is "candidates"). It
 * reads no file of its own: the pack already read them.
 */
export function packAsGroup(result: DiagnosisResult): CaseGroup<unknown> {
  const version = result.aptyVersion ?? "5.x";
  const kind = result.verdict.status === "cause_found" ? "issue" : "candidate";
  return {
    id: `pack:${result.packId}`,
    files: () => [],
    run: () => ({
      rows: result.gates.map((gate, index) => ({
        id: `${version}:${gate.ruleId}:${gate.id}:${index}`,
        group: GATE_GROUP[gate.id] ?? "Item",
        label: gate.detail,
        status: gate.status,
        source: gate.source === "client" ? "client" : "agent",
        ruleId: gate.ruleId,
        version,
        ...(gate.evidence.length ? { evidence: gate.evidence } : {}),
        cardPageId: gate.cardPageId,
      })),
      causes:
        result.verdict.status === "cause_found" ||
        result.verdict.status === "candidates"
          ? result.verdict.causes.map((cause) => ({
              ruleId: cause.ruleId,
              condition: "",
              group:
                GATE_GROUP[
                  result.gates.find((g) => g.ruleId === cause.ruleId)?.id ??
                    "published"
                ] ?? "Item",
              kind,
              summary: cause.summary,
              fix: cause.fix,
              evidence: cause.evidence,
              subject: String(cause.params.name ?? cause.params.subject ?? ""),
              cardPageId: cause.cardPageId,
            }))
          : [],
    }),
  };
}

export interface CaseRun5xSources {
  load(names: readonly string[]): Promise<ClientEvidence>;
  prepare?(evidence: ClientEvidence): Promise<ClientEvidence>;
  pageUrl?: string;
  mode?: "extension" | "injected";
  onRow?(row: ChecklistRow): void;
  previous?: readonly ChecklistRow[];
  now?: number;
}

/** The 5.x case: the check pack's result beside the WP8 rows it does not hold. */
export async function runCase5x(
  symptoms: readonly SymptomId[],
  query: string | undefined,
  checked: DiagnosisResult,
  sources: CaseRun5xSources,
): Promise<CaseRunResult> {
  const widgetGate = checked.gates.find((g) => g.id === "widget-audience");
  const widgetHidden =
    widgetGate?.status === "fail"
      ? true
      : widgetGate?.status === "unknown"
        ? ("unknown" as const)
        : undefined;
  return runCase<unknown>({
    version: "5.x",
    symptoms: symptoms.filter((s) => CASE_SYMPTOMS.has(s)),
    ...(query ? { query } : {}),
    groups: [packAsGroup(checked), workflow5x as CaseGroup<unknown>],
    load: sources.load,
    itemIdOf: (evidence) => {
      if (!query) return undefined;
      const [item, ...others] = resolveItems(
        records(jsonOf(evidence, "workflow.json")),
        query,
      );
      return item && others.length === 0
        ? (text(item.sourceId) ?? text(item.id))
        : undefined;
    },
    ...(sources.prepare ? { prepare: sources.prepare } : {}),
    noDataOf: () =>
      checked.verdict.status === "no_data"
        ? checked.verdict.headline
        : undefined,
    pageOf: () => ({
      ...(sources.pageUrl ? { url: sources.pageUrl } : {}),
      ...(sources.mode ? { mode: sources.mode } : {}),
      ...(widgetHidden !== undefined ? { widgetHidden } : {}),
    }),
    now: sources.now ?? Date.now(),
    ...(sources.onRow ? { onRow: sources.onRow } : {}),
    ...(sources.previous ? { previous: sources.previous } : {}),
  });
}
