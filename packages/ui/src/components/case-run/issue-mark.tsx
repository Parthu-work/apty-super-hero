import { useId, useState } from "react";
import { useTranslation } from "../../i18n/context";
import { Button } from "../ui/button";

export type IssueMarkValue = "correct" | "wrong";

/** Saves the SE's mark on one issue; false when there is no open case to hold it. */
export type MarkIssue = (
  ruleId: string,
  mark: IssueMarkValue,
) => Promise<boolean>;

/**
 * SE flow WP13: "Was this right? Yes · No" on one issue, one tap. The case
 * keeps the rule ID and the mark only; the per-rule precision built from
 * the marks can demote a rule to a possible cause.
 */
export function IssueMark({
  ruleId,
  onMark,
}: {
  ruleId: string;
  onMark: MarkIssue;
}) {
  const { t } = useTranslation();
  const labelId = useId();
  const [mark, setMark] = useState<IssueMarkValue | undefined>();
  const [noCase, setNoCase] = useState(false);
  const choose = async (value: IssueMarkValue) => {
    const saved = await onMark(ruleId, value);
    setNoCase(!saved);
    setMark(saved ? value : undefined);
  };
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="issue-mark">
      <fieldset
        aria-labelledby={labelId}
        className="flex flex-wrap items-center gap-1"
      >
        <span id={labelId} className="text-xs text-muted-foreground">
          {t("issueMark.label")}
        </span>
        {(["correct", "wrong"] as const).map((value) => (
          <Button
            key={value}
            type="button"
            size="sm"
            variant={mark === value ? "secondary" : "ghost"}
            aria-pressed={mark === value}
            onClick={() => void choose(value)}
          >
            {t(`issueMark.${value}`)}
          </Button>
        ))}
      </fieldset>
      <span role="status" className="text-xs text-muted-foreground">
        {noCase
          ? t("issueMark.noCase")
          : mark
            ? t(`issueMark.saved.${mark}`)
            : ""}
      </span>
    </div>
  );
}
