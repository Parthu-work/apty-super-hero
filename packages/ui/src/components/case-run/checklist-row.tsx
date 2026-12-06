import type { CheckGroup, ChecklistRow, RowStatus } from "@apty/agent-core";
import {
  CircleCheck,
  CircleHelp,
  CircleX,
  Info,
  LoaderCircle,
} from "lucide-react";
import { useTranslation } from "../../i18n/context";

export const GROUP_KEY = {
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

export const STATUS_ICON: Record<RowStatus, typeof CircleCheck> = {
  pass: CircleCheck,
  fail: CircleX,
  unknown: CircleHelp,
  info: Info,
};

export const STATUS_TONE: Record<RowStatus, string> = {
  pass: "text-emerald-600 dark:text-emerald-400",
  fail: "text-destructive",
  unknown: "text-amber-600 dark:text-amber-400",
  info: "text-muted-foreground",
};

export function ChecklistRowItem({
  row,
  showGroup,
  changed,
}: {
  row: ChecklistRow;
  /** The live list names each row's area; the grouped list's heading already does. */
  showGroup?: boolean;
  changed?: boolean;
}) {
  const { t } = useTranslation();
  const Icon = row.pending ? LoaderCircle : STATUS_ICON[row.status];
  const state = row.pending
    ? t("checklist.status.pending")
    : t(`checklist.status.${row.status}`);
  return (
    <li
      data-row-id={row.id}
      data-status={row.pending ? "pending" : row.status}
      {...(changed ? { "data-changed": "" } : {})}
      className="flex items-start gap-2 text-sm"
    >
      <Icon
        aria-hidden="true"
        className={`mt-0.5 h-4 w-4 shrink-0 ${
          row.pending
            ? "text-muted-foreground motion-safe:animate-spin"
            : STATUS_TONE[row.status]
        }`}
      />
      <span className="sr-only">{state}: </span>
      <span className="min-w-0">
        {showGroup && (
          <>
            <span className="text-muted-foreground">
              {t(`checklist.group.${GROUP_KEY[row.group]}`)}
            </span>{" "}
          </>
        )}
        <span className="break-words">{row.label}</span>
        {changed && (
          <span className="ml-1 rounded bg-muted px-1 text-xs">
            {t("checklist.changed")}
          </span>
        )}
        {row.reason && !row.pending && (
          <span className="block text-xs text-muted-foreground">
            {row.reason}
          </span>
        )}
      </span>
    </li>
  );
}
