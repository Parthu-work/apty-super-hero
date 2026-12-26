/**
 * "Was this verdict right?" under a diagnosis answer. A vote adds one to
 * this device's counters (ids, statuses and version numbers only); a thumbs
 * down also offers those same fields to copy into a report. Nothing is sent.
 */
import {
  NO_RULE,
  type VerdictFacts,
  type VerdictKey,
  type VerdictVote,
  verdictKey,
  wrongVerdictReport,
} from "@apty/agent-core";
import type { DiagnosisResult, VerdictStatus } from "@apty/browser-runtime";
import { countVerdict } from "@apty/browser-runtime/storage/verdict-count-store";
import { MessageActionsWithFeedback } from "@apty/ui/components/chatbot";
import { Button } from "@apty/ui/components/ui/button";
import { useTranslation } from "@apty/ui/i18n/context";
import { copyText } from "@apty/ui/lib/clipboard";
import { useState } from "react";
import { agentBuild } from "./agent-build";

const STATUS: Record<VerdictStatus, string> = {
  cause_found: "issue",
  candidates: "candidate",
  no_cause_in_data: "no_cause",
  no_data: "no_data",
  out_of_scope: "not_checked",
};

/** What the answer said, as counter keys: each rule it stated, or none. */
export function verdictKeysOf(result: DiagnosisResult): VerdictKey[] {
  const { verdict, caseRun } = result;
  const stated = (rules: readonly { ruleId: string }[], status: string) =>
    [...new Set(rules.map((rule) => rule.ruleId))].map((id) => ({
      id,
      status,
    }));
  const readCase = caseRun?.status !== "no_data";
  const answers = [
    stated(verdict.causes, STATUS[verdict.status]),
    stated(readCase ? (caseRun?.issues ?? []) : [], "issue"),
    stated(readCase ? (caseRun?.candidates ?? []) : [], "candidate"),
  ].find((rules) => rules.length > 0) ?? [
    {
      id: NO_RULE,
      status: result.notInVersion ? "not_in_version" : STATUS[verdict.status],
    },
  ];
  const versions: Omit<VerdictFacts, "id" | "status"> = {
    aptyMajor:
      result.aptyVersion ?? result.notInVersion?.version ?? caseRun?.version,
    agentVersion: agentBuild().agent,
    clientVersion: result.playerRelease,
  };
  return answers.flatMap(
    (answer) => verdictKey({ ...answer, ...versions }) ?? [],
  );
}

/** One vote per answer, also when its card is drawn again. */
const votes = new Map<string, VerdictVote>();

/** The key of an answer that hands the topic to someone else. */
export const handoffVerdictKeys = (id: string): VerdictKey[] => {
  const key = verdictKey({
    id,
    status: "handoff",
    agentVersion: agentBuild().agent,
  });
  return key ? [key] : [];
};

export function VerdictFeedback({
  keys,
  answerId,
}: {
  keys: readonly VerdictKey[];
  answerId: string;
}) {
  const { t } = useTranslation();
  const [vote, setVote] = useState(votes.get(answerId));
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  if (keys.length === 0) return null;

  const onFeedback = async (id: string, next: VerdictVote) => {
    if (votes.has(id)) return;
    votes.set(id, next);
    setVote(next);
    try {
      await countVerdict(keys, next);
      setFailed(false);
    } catch {
      votes.delete(id);
      setVote(undefined);
      setFailed(true);
    }
  };

  const report = wrongVerdictReport(keys);
  return (
    <div
      className="space-y-2 border-t border-border pt-2"
      data-testid="verdict-feedback"
    >
      {vote === undefined ? (
        <div className="text-xs text-muted-foreground">
          <p>{t("verdictFeedback.question")}</p>
          <MessageActionsWithFeedback
            message={{ id: answerId, role: "assistant", parts: [] }}
            onFeedback={(id, next) => void onFeedback(id, next)}
          />
        </div>
      ) : (
        <p className="text-xs text-muted-foreground" role="status">
          {t(
            vote === "up"
              ? "verdictFeedback.countedRight"
              : "verdictFeedback.countedWrong",
          )}
        </p>
      )}
      {failed && (
        <p className="text-xs text-destructive" role="alert">
          {t("verdictFeedback.failed")}
        </p>
      )}
      {vote === "down" && (
        <section
          aria-label={t("verdictFeedback.reportTitle")}
          className="space-y-2 rounded-md border border-border p-2.5"
        >
          <h4 className="text-sm font-medium text-foreground">
            {t("verdictFeedback.reportTitle")}
          </h4>
          <p className="text-xs text-muted-foreground">
            {t("verdictFeedback.reportDescription")}
          </p>
          <pre
            className="overflow-x-auto rounded-md bg-muted p-2 font-mono text-xs text-foreground"
            data-testid="wrong-verdict-report"
          >
            {report}
          </pre>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => void copyText(report).then(setCopied)}
          >
            {t(copied ? "common.copied" : "verdictFeedback.copyReport")}
          </Button>
        </section>
      )}
    </div>
  );
}
