/**
 * Tool-display dispatcher: gives `analyze_element_selectors`,
 * `run_diagnosis` and `case_intake` dedicated visuals (see
 * `selector-analysis-display.tsx` and `check-result-card.tsx`) and every
 * other tool the existing default
 * rendering. Only dispatches once the tool call has
 * actually completed with output — in-flight/error states always fall back
 * to the default display so failures are never hidden behind a
 * specialized view that doesn't know how to render them.
 */

import type { ChecklistRow, VersionNote } from "@apty/agent-core";
import type { DiagnosisResult } from "@apty/browser-runtime";
import { ASK_DAPTY_RETRY_TOOL } from "@apty/browser-runtime/apty/ask-dapty/case";
import {
  GUIDE_TOOL,
  HANDOFF_TOOL,
} from "@apty/browser-runtime/apty/diagnosis/guide";
import { WHICH_ITEM_TOOL } from "@apty/browser-runtime/apty/diagnosis/item-identity";
import { CaseChecklist, ChecklistProgress } from "@apty/ui/components/case-run";
import { DefaultToolDisplay } from "@apty/ui/components/chatbot";
import { useTranslation } from "@apty/ui/i18n/context";
import type { ToolDisplaySlotProps } from "@apty/ui/types";
import { NO_AI_KEY_TOOL } from "../../services/send-gate";
import { OtherSiteFold } from "../cases/other-site-fold";
import { AskAiCard, isAskAiOutput } from "./ask-ai-card";
import { AskDaptyGuidancePanel, CheckResultCard } from "./check-result-card";
import {
  GuideDisplay,
  HandoffCard,
  isGuideOutput,
  isHandoffOutput,
  ReadAsNote,
} from "./guide-display";
import { IntakeDisplay, isIntakeOutput } from "./intake-display";
import { isLookupResult, LookupCard } from "./lookup-card";
import { isNoAiKeyOutput, NoAiKeyCard } from "./no-ai-key-card";
import { evidenceIdOf, ResponseBodyViewer } from "./response-body-viewer";
import { SelectorAnalysisDisplay } from "./selector-analysis-display";
import { AlsoAsked, TakenAsNote } from "./turn-notes";
import { isWhichItemOutput, WhichItemDisplay } from "./which-item-display";

export function AptyToolDisplay(props: ToolDisplaySlotProps) {
  const siteKey = (props.tool.output as { siteKey?: unknown } | null)?.siteKey;
  if (typeof siteKey === "string") {
    return (
      <OtherSiteFold siteKey={siteKey}>
        <Turn {...props} />
      </OtherSiteFold>
    );
  }
  return <Turn {...props} />;
}

function Turn(props: ToolDisplaySlotProps) {
  return (
    <>
      <TakenAsNote {...props} />
      <ToolDisplay {...props} />
      <AlsoAsked {...props} />
    </>
  );
}

function isAskDaptyRetryOutput(
  output: unknown,
): output is { askDapty: NonNullable<DiagnosisResult["askDapty"]> } {
  const askDapty = (output as { askDapty?: unknown } | null)?.askDapty;
  return (
    typeof askDapty === "object" &&
    askDapty !== null &&
    typeof (askDapty as { label?: unknown }).label === "string"
  );
}

/** A stored case tool's result: its content stayed in memory (D-2, AUDIT A13). */
function isNotKept(output: unknown): boolean {
  return (output as { notKept?: unknown } | null)?.notKept === true;
}

function CaseNotKept() {
  const { t } = useTranslation();
  return (
    <p className="text-xs text-muted-foreground">
      {t("investigation.caseNotKept")}
    </p>
  );
}

/** Owner U-1: the rows a completed check keeps, or, before that output arrives, the streamed ones. */
function keptRows(props: ToolDisplaySlotProps): readonly ChecklistRow[] {
  const kept = (props.tool.output as { checklist?: unknown } | null)?.checklist;
  return Array.isArray(kept) && kept.length > 0
    ? (kept as ChecklistRow[])
    : (props.tool.progress ?? []);
}

function KeptChecklist(props: ToolDisplaySlotProps) {
  const rows = keptRows(props);
  if (rows.length === 0) return null;
  const changed = (
    props.tool.output as { caseRun?: { changed?: string[] } } | null
  )?.caseRun?.changed;
  return <CaseChecklist rows={rows} {...(changed ? { changed } : {})} />;
}

/** Owner 3b-F3: a reopened case still says what the asked kind is called in its version. */
function KeptVersionNotes(props: ToolDisplaySlotProps) {
  const { t } = useTranslation();
  const notes = (
    props.tool.output as { caseRun?: { versionNotes?: VersionNote[] } } | null
  )?.caseRun?.versionNotes;
  return notes?.map((note) =>
    note.kind === "renamed" && note.name ? (
      <p key={note.asked} className="text-sm text-muted-foreground">
        {t("caseResult.versionName", {
          version: note.version,
          name: t(`versionFeature.${note.name}`),
        })}
      </p>
    ) : null,
  );
}

const ASKS_WHICH_ITEM: ReadonlySet<string> = new Set([
  WHICH_ITEM_TOOL,
  "run_diagnosis",
]);

function ToolDisplay(props: ToolDisplaySlotProps) {
  if (props.tool.state === "completed" && isNotKept(props.tool.output)) {
    return props.tool.toolName === "run_diagnosis" ? (
      <div className="space-y-2">
        <KeptVersionNotes {...props} />
        <KeptChecklist {...props} />
        <CaseNotKept />
      </div>
    ) : (
      <CaseNotKept />
    );
  }
  if (
    props.tool.state === "completed" &&
    ASKS_WHICH_ITEM.has(props.tool.toolName) &&
    isWhichItemOutput(props.tool.output)
  ) {
    return (
      <div className="space-y-2">
        <ReadAsNote {...props} />
        <WhichItemDisplay {...props} />
      </div>
    );
  }
  if (
    props.tool.toolName === "analyze_element_selectors" &&
    props.tool.state === "completed"
  ) {
    return <SelectorAnalysisDisplay {...props} />;
  }
  // Owner U-1: the checklist stays above the result card.
  if (
    props.tool.toolName === "run_diagnosis" &&
    props.tool.state === "completed"
  ) {
    return (
      <div className="space-y-2">
        <ReadAsNote {...props} />
        <KeptChecklist {...props} />
        <CheckResultCard {...props} />
      </div>
    );
  }
  // SE flow WP7: the rows stream in while the check runs.
  if (
    props.tool.toolName === "run_diagnosis" &&
    props.tool.state === "executing" &&
    props.tool.progress?.length
  ) {
    return <ChecklistProgress rows={props.tool.progress} />;
  }
  // SE flow WP12: "Asking <model>…" while it runs, then the answer card.
  if (
    props.tool.toolName === "ask_ai_anyway" &&
    props.tool.state === "completed" &&
    isAskAiOutput(props.tool.output)
  ) {
    return <AskAiCard {...props} />;
  }
  if (
    props.tool.toolName === "ask_ai_anyway" &&
    props.tool.state === "executing" &&
    props.tool.progress?.length
  ) {
    return <ChecklistProgress rows={props.tool.progress} />;
  }
  // Owner A4: the SE's Retry after Ask Dapty timed out.
  if (
    props.tool.toolName === ASK_DAPTY_RETRY_TOOL &&
    props.tool.state === "executing" &&
    props.tool.progress?.length
  ) {
    return <ChecklistProgress rows={props.tool.progress} />;
  }
  if (
    props.tool.toolName === ASK_DAPTY_RETRY_TOOL &&
    props.tool.state === "completed" &&
    isAskDaptyRetryOutput(props.tool.output)
  ) {
    return (
      <div className="space-y-2">
        <AskDaptyGuidancePanel
          askDapty={props.tool.output.askDapty}
          question={
            (props.tool.input as { question?: string } | null)?.question
          }
        />
        {isHandoffOutput(props.tool.output) && <HandoffCard {...props} />}
      </div>
    );
  }
  if (
    props.tool.toolName === "case_intake" &&
    props.tool.state === "completed" &&
    isIntakeOutput(props.tool.output)
  ) {
    return (
      <div className="space-y-2">
        <ReadAsNote {...props} />
        <IntakeDisplay {...props} />
      </div>
    );
  }
  if (
    props.tool.toolName === GUIDE_TOOL &&
    props.tool.state === "completed" &&
    isGuideOutput(props.tool.output)
  ) {
    return <GuideDisplay {...props} />;
  }
  if (
    props.tool.toolName === HANDOFF_TOOL &&
    props.tool.state === "completed" &&
    isHandoffOutput(props.tool.output)
  ) {
    return (
      <div className="space-y-2">
        <ReadAsNote {...props} />
        <HandoffCard {...props} />
      </div>
    );
  }
  if (
    props.tool.toolName === "lookup_content" &&
    props.tool.state === "completed" &&
    isLookupResult(props.tool.output)
  ) {
    return <LookupCard {...props} />;
  }
  if (
    props.tool.toolName === NO_AI_KEY_TOOL &&
    props.tool.state === "completed" &&
    isNoAiKeyOutput(props.tool.output)
  ) {
    return <NoAiKeyCard />;
  }
  return <DefaultToolDisplay {...props} />;
}

/** Tools whose result records a response body. */
const BODY_TOOLS: ReadonlySet<string> = new Set([
  "inspect_extension_network",
  "fetch_apty_file",
]);

/** Under a completed file read: the full response viewer. */
export function AptyToolFooter({ tool }: ToolDisplaySlotProps) {
  if (!BODY_TOOLS.has(tool.toolName) || tool.state !== "completed") {
    return null;
  }
  const evidenceId = evidenceIdOf(tool.output);
  return evidenceId ? <ResponseBodyViewer evidenceId={evidenceId} /> : null;
}
