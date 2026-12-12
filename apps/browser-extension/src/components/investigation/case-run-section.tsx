import {
  type CaseCause,
  type CaseRunResult,
  offersAskAi,
} from "@apty/agent-core";
import { CaseResult } from "@apty/ui/components/case-run";
import { ChatContext } from "@apty/ui/components/chatbot";
import { Button } from "@apty/ui/components/ui/button";
import { useTranslation } from "@apty/ui/i18n/context";
import { Sparkles } from "lucide-react";
import { useContext } from "react";
import { useMarkIssue } from "./use-mark-issue";

/** The case's findings the check's own card does not already show (same evidence line). */
function addedTo(
  caseRun: CaseRunResult,
  shown: readonly { evidence: string[] }[],
): CaseRunResult {
  const seen = new Set(shown.flatMap((cause) => cause.evidence));
  const fresh = (cause: CaseCause) =>
    !cause.evidence.some((line) => seen.has(line));
  const issues = caseRun.issues.filter(fresh);
  const candidates = caseRun.candidates.filter(fresh);
  return {
    ...caseRun,
    // With the card's issues left out, what remains is no longer "fix all of these".
    status:
      caseRun.status === "issues" &&
      issues.length === 0 &&
      candidates.length > 0
        ? "candidates"
        : caseRun.status,
    issues,
    candidates,
  };
}

/**
 * SE flow WP10: the case's one result in the check's card. Re-check asks the
 * same question again as a check: the files are read again with
 * conditional requests, the page is read again, and rows whose status
 * changed are marked. WP12: when nothing was found and Ask Dapty gave up,
 * errored or is not set up, "Ask AI anyway" is the one question put to the
 * SE.
 */
export function CaseRunSection({
  caseRun: full,
  packId,
  kind,
  shownCauses = [],
  askDapty,
  siteKey,
}: {
  caseRun: CaseRunResult;
  packId: string;
  kind?: string;
  /** The causes the check's own card lists, left out of the case section. */
  shownCauses?: readonly { evidence: string[] }[];
  /** Ask Dapty's outcome, once it has settled (C7). */
  askDapty?: { kind: string };
  siteKey?: string;
}) {
  const { t } = useTranslation();
  const caseRun = addedTo(full, shownCauses);
  const chat = useContext(ChatContext);
  const onMark = useMarkIssue(siteKey);
  const busy = chat?.status !== "idle" && chat?.status !== "error";
  const question = caseRun.question;
  const offered = offersAskAi({
    status: full.status,
    ...(askDapty ? { askDaptyKind: askDapty.kind } : {}),
  });
  return (
    <>
      <CaseResult
        result={caseRun}
        besides={shownCauses.length > 0}
        busy={busy}
        {...(onMark ? { onMark } : {})}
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
      {offered && chat && question && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            void chat.sendMessage(question, undefined, undefined, {
              runCheck: { packId: "ask-ai" },
            });
          }}
        >
          <Sparkles aria-hidden="true" className="mr-1 h-4 w-4" />
          {t("askAi.button")}
        </Button>
      )}
    </>
  );
}
