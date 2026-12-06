import { type ChecklistRow, rowSummary } from "@apty/agent-core";
import { useTranslation } from "../../i18n/context";
import { Card, CardContent } from "../ui/card";
import { ChecklistRowItem } from "./checklist-row";

export interface ChecklistProgressProps {
  rows: readonly ChecklistRow[];
}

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
          {rows.map((row) => (
            <ChecklistRowItem key={row.id} row={row} showGroup />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
