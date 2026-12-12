import type { MarkIssue } from "@apty/ui/components/case-run";
import { ChatContext } from "@apty/ui/components/chatbot";
import { useContext } from "react";
import { caseRecorder } from "../../services/cases";

/** WP13: saves "Was this right?" on an issue into this chat's open case for the site. */
export function useMarkIssue(siteKey?: string): MarkIssue | undefined {
  const sessionId = useContext(ChatContext)?.sessionId ?? null;
  if (!sessionId) return undefined;
  return async (ruleId, mark) =>
    (await caseRecorder().markIssue(sessionId, ruleId, mark, siteKey)) !==
    undefined;
}
