import type { CaseRunResult } from "@apty/agent-core";
import { CaseResult } from "@apty/ui/components/case-run";
import { ChatContext } from "@apty/ui/components/chatbot";
import { useContext } from "react";

/**
 * SE flow WP10: the case's one result in the check's card. Re-check asks the
 * same question again as a check: the files are read again with
 * conditional requests, the page is read again, and rows whose status
 * changed are marked.
 */
export function CaseRunSection({
  caseRun,
  packId,
  kind,
}: {
  caseRun: CaseRunResult;
  packId: string;
  kind?: string;
}) {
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
