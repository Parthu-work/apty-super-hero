import type { CaseCause, CaseRunResult } from "@apty/agent-core";
import { CaseResult } from "@apty/ui/components/case-run";
import { ChatContext } from "@apty/ui/components/chatbot";
import { useContext } from "react";

/**
 * SE flow WP10: the case's one result in the check's card. Re-check asks the
 * same question again as a check: the files are read again with
 * conditional requests, the page is read again, and rows whose status
 * changed are marked.
 */
/** The case's findings the check's own card does not already show (same evidence line). */
function addedTo(
  caseRun: CaseRunResult,
  shown: readonly { evidence: string[] }[],
): CaseRunResult {
  const seen = new Set(shown.flatMap((cause) => cause.evidence));
  const fresh = (cause: CaseCause) =>
    !cause.evidence.some((line) => seen.has(line));
  return {
    ...caseRun,
    issues: caseRun.issues.filter(fresh),
    candidates: caseRun.candidates.filter(fresh),
  };
}

export function CaseRunSection({
  caseRun: full,
  packId,
  kind,
  shownCauses = [],
}: {
  caseRun: CaseRunResult;
  packId: string;
  kind?: string;
  /** The causes the check's own card lists, left out of the case section. */
  shownCauses?: readonly { evidence: string[] }[];
}) {
  const caseRun = addedTo(full, shownCauses);
  const chat = useContext(ChatContext);
  const busy = chat?.status !== "idle" && chat?.status !== "error";
  const question = caseRun.question;
  return (
    <CaseResult
      result={caseRun}
      busy={busy}
      {...(chat && question
        ? {
            onRecheck: () => {
              void chat.sendMessage(question, undefined, undefined, {
                runCheck: { packId, ...(kind ? { kind } : {}), fresh: true },
              });
            },
          }
        : {})}
    />
  );
}
