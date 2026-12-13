import type {
  DomConfigReportVerification,
  DomConfigRuleVerification,
} from "@apty/browser-runtime/apty/dom-config/index";
import { StatusBadge } from "@apty/ui/components/ui/badge";
import { useTranslation } from "@apty/ui/i18n/context";
import type { TranslationKey } from "@apty/ui/i18n/types";

type Status = DomConfigRuleVerification["status"];

const BADGE: Record<
  Status,
  { key: TranslationKey; tone: "success" | "warning" | "danger" | "neutral" }
> = {
  accepted: { key: "domConfig.verify.badge.accepted", tone: "success" },
  review: { key: "domConfig.verify.badge.review", tone: "warning" },
  rejected: { key: "domConfig.verify.badge.rejected", tone: "danger" },
  "not-verified": {
    key: "domConfig.verify.badge.not-verified",
    tone: "neutral",
  },
};

const NOT_VERIFIED: DomConfigRuleVerification = {
  status: "not-verified",
  rescued: 0,
  harmed: 0,
  states: [],
};

/** A rule's or Partial Selector row's verification: the badge, its counts, and why when it was not accepted. */
export function VerificationLine({
  verification = NOT_VERIFIED,
}: {
  verification?: DomConfigRuleVerification;
}) {
  const { t } = useTranslation();
  const badge = BADGE[verification.status];
  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
      data-testid="rule-verification"
      data-status={verification.status}
    >
      <StatusBadge tone={badge.tone}>{t(badge.key)}</StatusBadge>
      {verification.status !== "not-verified" && (
        <span>
          {t("domConfig.verify.counts", {
            rescued: verification.rescued,
            harmed: verification.harmed,
            states: verification.states.length,
          })}
        </span>
      )}
      {verification.reason && (
        <span>{t(`domConfig.verify.reason.${verification.reason}`)}</span>
      )}
    </div>
  );
}

/** "3 accepted · 1 to review · …", or why there are no verdicts. */
export function verificationSummary(
  t: ReturnType<typeof useTranslation>["t"],
  verification: DomConfigReportVerification | undefined,
): string {
  if (!verification) return t("domConfig.verify.notVerified");
  if (verification.status === "skipped") return t("domConfig.verify.skipped");
  return t("domConfig.verify.summary", {
    accepted: verification.accepted,
    review: verification.review,
    rejected: verification.rejected,
    notVerified: verification.notVerified,
  });
}
