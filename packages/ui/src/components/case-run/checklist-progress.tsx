import {
  type CheckGroup,
  type ChecklistRow,
  type RowStatus,
  rowSummary,
} from "@apty/agent-core";
import {
  CircleCheck,
  CircleHelp,
  CircleX,
  Info,
  LoaderCircle,
} from "lucide-react";
import { useTranslation } from "../../i18n/context";
import { Card, CardContent } from "../ui/card";

export interface ChecklistProgressProps {
  rows: readonly ChecklistRow[];
}

const GROUP_KEY = {
  Context: "context",
  Platform: "platform",
  Load: "load",
  Widget: "widget",
  Item: "item",
  Audience: "audience",
  Rules: "rules",
  "Auto-trigger": "autoTrigger",
  Launch: "launch",
  Steps: "steps",
  Element: "element",
  Scripts: "scripts",
  "User history": "userHistory",
  Knowledge: "knowledge",
  "Not checked": "notChecked",
} as const satisfies Record<CheckGroup, string>;

const ICON: Record<RowStatus, typeof CircleCheck> = {
  pass: CircleCheck,
  fail: CircleX,
  unknown: CircleHelp,
  info: Info,
};

const TONE: Record<RowStatus, string> = {
  pass: "text-emerald-600 dark:text-emerald-400",
  fail: "text-destructive",
  unknown: "text-amber-600 dark:text-amber-400",
  info: "text-muted-foreground",
};

/**
 * SE flow WP7: the checks' rows as they stream in. The summary is announced
 * politely; the rows themselves are not, so a screen reader hears progress
 * once, not every file.
 */
export function ChecklistProgress({ rows }: ChecklistProgressProps) {
  const { t } = useTranslation();
  const { done, total, issues } = rowSummary(rows);
  const summary =
    issues === 0
      ? t("checklist.summaryNone", { done, total })
      : issues === 1
        ? t("checklist.summaryOne", { done, total })
        : t("checklist.summaryMany", { done, total, issues });
  return (
    <Card data-testid="checklist-progress">
      <CardContent className="space-y-2 py-3">
        <p aria-live="polite" className="text-sm font-medium">
          {summary}
        </p>
        <ul
          // biome-ignore lint/a11y/noRedundantRoles: list-style: none drops list semantics in Safari; the role restores them
          role="list"
          aria-label={t("checklist.listLabel")}
          className="space-y-1"
        >
          {rows.map((row) => {
            const Icon = row.pending ? LoaderCircle : ICON[row.status];
            const state = row.pending
              ? t("checklist.status.pending")
              : t(`checklist.status.${row.status}`);
            return (
              <li
                key={row.id}
                data-row-id={row.id}
                className="flex items-start gap-2 text-sm"
              >
                <Icon
                  aria-hidden="true"
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    row.pending
                      ? "text-muted-foreground motion-safe:animate-spin"
                      : TONE[row.status]
                  }`}
                />
                <span className="sr-only">{state}: </span>
                <span className="min-w-0">
                  <span className="text-muted-foreground">
                    {t(`checklist.group.${GROUP_KEY[row.group]}`)}
                  </span>{" "}
                  <span className="break-words">{row.label}</span>
                  {row.reason && !row.pending && (
                    <span className="block text-xs text-muted-foreground">
                      {row.reason}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
