import { type ChecklistRow, rowAreas } from "@apty/agent-core";
import { useTranslation } from "../../i18n/context";
import { Card, CardContent } from "../ui/card";
import {
  ChecklistRowItem,
  GROUP_KEY,
  STATUS_ICON,
  STATUS_TONE,
} from "./checklist-row";

export interface CaseChecklistProps {
  rows: readonly ChecklistRow[];
  /** Row ids whose status a Re-check changed. */
  changed?: readonly string[];
}

/**
 * Owner U-1: the checks' rows kept above the result once the checks finish,
 * grouped by area (each open, collapsible), under a one-line summary.
 */
export function CaseChecklist({ rows, changed = [] }: CaseChecklistProps) {
  const { t } = useTranslation();
  const { areas, pass, fail, unknown } = rowAreas(rows);
  const changedIds = new Set(changed);
  return (
    <Card data-testid="case-checklist">
      <CardContent className="space-y-2 py-3">
        <p className="text-sm font-medium">
          {t(
            areas.length === 1
              ? "checklist.areasSummaryOne"
              : "checklist.areasSummary",
            {
              areas: areas.length,
              pass,
              fail,
              unknown,
            },
          )}
        </p>
        {areas.map((area) => {
          const Icon = STATUS_ICON[area.status];
          const name = t(`checklist.group.${GROUP_KEY[area.group]}`);
          return (
            <details
              key={area.group}
              open
              data-testid="checklist-area"
              data-area={area.group}
              className="group"
            >
              <summary className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                <Icon
                  aria-hidden="true"
                  className={`h-4 w-4 shrink-0 ${STATUS_TONE[area.status]}`}
                />
                <span className="sr-only">
                  {t(`checklist.status.${area.status}`)}:{" "}
                </span>
                {name}
              </summary>
              <ul
                // biome-ignore lint/a11y/noRedundantRoles: list-style: none drops list semantics in Safari; the role restores them
                role="list"
                aria-label={name}
                className="mt-1 space-y-1 pl-6"
              >
                {area.rows.map((row) => (
                  <ChecklistRowItem
                    key={row.id}
                    row={row}
                    changed={changedIds.has(row.id)}
                  />
                ))}
              </ul>
            </details>
          );
        })}
      </CardContent>
    </Card>
  );
}
