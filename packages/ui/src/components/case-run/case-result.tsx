import {
  type CaseCause,
  type CaseRunResult,
  groupsFine,
  whoFixes,
} from "@apty/agent-core";
import { CircleCheck, CircleHelp, CircleX, RefreshCw } from "lucide-react";
import { useTranslation } from "../../i18n/context";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";
import { GROUP_KEY } from "./checklist-row";
import { IssueMark, type MarkIssue } from "./issue-mark";

export interface CaseResultProps {
  result: CaseRunResult;
  /** Re-check: the same case again, with conditional requests and the page re-read. */
  onRecheck?: () => void;
  busy?: boolean;
  /** WP13: saves "Was this right?" on an issue; without it no mark is offered. */
  onMark?: MarkIssue;
  /** The card above already shows the item's own cause: these are the other findings. */
  besides?: boolean;
}

const HEADER_KEY = {
  issues: "caseResult.header.issues",
  candidates: "caseResult.header.candidates",
  clear: "caseResult.header.clear",
  no_data: "caseResult.header.noData",
} as const;

function headerKey(result: CaseRunResult, besides: boolean | undefined) {
  if (besides && result.status === "issues") {
    return result.issues.length > 0
      ? "caseResult.header.otherIssues"
      : "caseResult.header.nothingElse";
  }
  return HEADER_KEY[result.status];
}

const reasonOf = (result: CaseRunResult, label: string) => {
  const reason = result.rows.find(
    (row) => row.status === "unknown" && row.label === label,
  )?.reason;
  return reason ? `: ${reason}` : "";
};

function CauseList({
  causes,
  changed,
  onMark,
}: {
  causes: readonly CaseCause[];
  changed: ReadonlySet<string>;
  onMark?: MarkIssue;
}) {
  const { t } = useTranslation();
  return (
    <ol className="space-y-2">
      {causes.map((cause) => {
        const who = whoFixes(cause.fix);
        return (
          <li
            key={`${cause.ruleId}:${cause.subject}`}
            data-rule-id={cause.ruleId}
            className="rounded-md border border-border p-2 text-sm"
          >
            <p className="break-words">{cause.summary}</p>
            {cause.fix && (
              <p className="mt-1">
                <span className="font-medium">{t("caseResult.fix")}: </span>
                {cause.fix}
              </p>
            )}
            {who && (
              <p className="text-xs text-muted-foreground">
                {t("caseResult.who", { who: t(`caseResult.fixer.${who}`) })}
              </p>
            )}
            {cause.evidence.length > 0 && (
              <ul className="mt-1 text-xs text-muted-foreground">
                {cause.evidence.map((line) => (
                  <li key={line} className="break-words">
                    {line}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {cause.ruleId}
              {changed.has(cause.ruleId) && (
                <span className="ml-2 font-medium">
                  {t("caseResult.changed")}
                </span>
              )}
            </p>
            {onMark && <IssueMark ruleId={cause.ruleId} onMark={onMark} />}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * SE flow WP10: one result for the case. The header says which of the four
 * outcomes it is; then every issue (or candidate) with its evidence and
 * fix, then what the checks could not decide.
 */
export function CaseResult({
  result,
  onRecheck,
  busy,
  onMark,
  besides,
}: CaseResultProps) {
  const { t } = useTranslation();
  const Icon =
    result.status === "issues"
      ? CircleX
      : result.status === "clear"
        ? CircleCheck
        : CircleHelp;
  const fine = groupsFine(result.rows);
  const changedRules = new Set(
    (result.changed ?? []).flatMap((id) => {
      const row = result.rows.find((r) => r.id === id);
      return row?.ruleId ? [row.ruleId] : [];
    }),
  );
  return (
    <Card data-testid="case-result" data-status={result.status}>
      <CardContent className="space-y-3 py-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
          {t(headerKey(result, besides))}
        </h3>
        {result.versionNotes?.map((note) =>
          note.kind === "renamed" && note.name ? (
            <p key={note.asked} className="text-sm text-muted-foreground">
              {t("caseResult.versionName", {
                version: note.version,
                name: t(`versionFeature.${note.name}`),
              })}
            </p>
          ) : null,
        )}
        {result.status === "no_data" && result.noDataReason && (
          <p className="text-sm text-muted-foreground">{result.noDataReason}</p>
        )}
        {result.hidesTheRest && (
          <p className="text-sm">
            {t("caseResult.hidesTheRest", { cause: result.hidesTheRest })}
          </p>
        )}
        {result.leftToDo && fine.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {t("caseResult.fine", {
              groups: fine
                .map((group) => t(`checklist.group.${GROUP_KEY[group]}`))
                .join(", "),
            })}
          </p>
        )}
        {result.leftToDo && (
          <p className="text-sm">
            <span className="font-medium">{t("caseResult.leftToDo")}: </span>
            {result.leftToDo}
          </p>
        )}
        {result.issues.length > 0 && (
          <CauseList
            causes={result.issues}
            changed={changedRules}
            {...(onMark ? { onMark } : {})}
          />
        )}
        {result.candidates.length > 0 && (
          <section
            aria-label={t("caseResult.candidates")}
            className="space-y-1"
          >
            {result.issues.length > 0 && (
              <h4 className="text-xs font-medium text-muted-foreground">
                {t("caseResult.candidates")}
              </h4>
            )}
            <CauseList causes={result.candidates} changed={changedRules} />
          </section>
        )}
        {result.notChecked.length > 0 && (
          <details>
            <summary className="w-fit cursor-pointer text-xs font-medium text-muted-foreground">
              {t("caseResult.notChecked", { count: result.notChecked.length })}
            </summary>
            <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">
              {result.notChecked.map((label) => (
                <li key={label}>
                  <span>{label}</span>
                  {reasonOf(result, label)}
                </li>
              ))}
            </ul>
          </details>
        )}
        {onRecheck && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={onRecheck}
          >
            <RefreshCw aria-hidden="true" className="mr-1 h-4 w-4" />
            {t("caseResult.recheck")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
