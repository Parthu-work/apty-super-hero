import type {
  DomConfigPartialSelectorRule,
  DomConfigReport,
} from "@apty/browser-runtime/apty/dom-config/index";
import { useTranslation } from "@apty/ui/i18n/context";
import type { I18nContextValue, TranslationKey } from "@apty/ui/i18n/types";
import {
  isPartialIncluded,
  partialTable,
  pathOf,
  type RuleChoices,
} from "./copy-format";
import { CopyButton, Wrapped } from "./report-parts";
import { VerificationLine } from "./verification-parts";

type Translate = I18nContextValue["t"];

const KEEPS_LABEL: Record<
  DomConfigPartialSelectorRule["keeps"],
  TranslationKey
> = {
  start: "domConfig.partial.keepsStart",
  end: "domConfig.partial.keepsEnd",
  middle: "domConfig.partial.keepsMiddle",
};

export function partialTableText(
  t: Translate,
  rules: DomConfigPartialSelectorRule[],
): string {
  return partialTable(rules, [
    t("domConfig.partial.attribute"),
    t("domConfig.partial.regex"),
    t("domConfig.partial.kept"),
    t("domConfig.partial.elements"),
    t("domConfig.table.pages"),
  ]);
}

function PartialItem({
  rule,
  choice,
}: {
  rule: DomConfigPartialSelectorRule;
  /** DOM Config v2: the row's include box; absent before v2, when every row is exported. */
  choice?: { included: boolean; onToggle: (included: boolean) => void };
}) {
  const { t } = useTranslation();
  const rejected = rule.verification?.status === "rejected";
  const label = `${rule.attribute} ${rule.pattern}`;
  return (
    <li className="space-y-1 rounded-md border p-2">
      <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs">
        {choice && (
          <input
            type="checkbox"
            checked={choice.included}
            disabled={rejected}
            onChange={(e) => choice.onToggle(e.target.checked)}
            aria-label={
              rejected
                ? t("domConfig.verify.rejectedLocked", { rule: label })
                : t("domConfig.rules.include", { rule: label })
            }
            className="shrink-0"
          />
        )}
        <code className="rounded-sm border bg-muted px-1 py-0.5 font-mono text-foreground">
          {rule.attribute}
        </code>
        <code className="min-w-0 rounded-sm border bg-background px-1 py-0.5 font-mono text-foreground [overflow-wrap:anywhere]">
          {rule.pattern}
        </code>
        <CopyButton
          text={rule.pattern}
          what={t("domConfig.partial.regexOf", { attribute: rule.attribute })}
        />
      </div>
      {choice && <VerificationLine verification={rule.verification} />}
      <p className="text-xs text-muted-foreground">
        {t(KEEPS_LABEL[rule.keeps])}{" "}
        {t("domConfig.partial.elementCount", { count: rule.elementCount })}
        {rule.exampleParts.length > 0 &&
          ` ${t("domConfig.partial.examples", { parts: rule.exampleParts.join(", ") })}`}
      </p>
      <p className="text-xs text-foreground">
        <Wrapped>{rule.reason}</Wrapped>
      </p>
      <p className="text-xs text-muted-foreground">
        <Wrapped>
          {t("domConfig.rules.pages", {
            pages: rule.pages.map(pathOf).join(", "),
          })}
        </Wrapped>
      </p>
    </li>
  );
}

/** Partial Selector conditions, one row per attribute and pattern, as Apty's editor holds them. */
export function PartialSelectorsView({
  report,
  choices,
  onChoice,
}: {
  report: DomConfigReport;
  choices?: RuleChoices;
  onChoice?: (ruleId: string, included: boolean) => void;
}) {
  const { t } = useTranslation();
  const rules = report.partialSelectors;
  return (
    <section aria-label={t("domConfig.partial.title")} className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h4 className="text-xs font-semibold text-foreground">
          {t("domConfig.partial.title")}
        </h4>
        {rules.length > 0 && (
          <CopyButton
            text={partialTableText(t, rules)}
            what={t("domConfig.partial.title")}
            label={t("domConfig.copyTable")}
            ariaLabel={t("domConfig.copyTableAria", {
              section: t("domConfig.partial.title"),
            })}
          />
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {t("domConfig.partial.hint")}
      </p>
      {rules.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {t("domConfig.partial.none")}
        </p>
      ) : (
        <ul className="space-y-1.5">
          {rules.map((rule) => (
            <PartialItem
              key={rule.id}
              rule={rule}
              {...(choices?.v2 && onChoice
                ? {
                    choice: {
                      included: isPartialIncluded(rule, choices),
                      onToggle: (included: boolean) =>
                        onChoice(rule.id, included),
                    },
                  }
                : {})}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
