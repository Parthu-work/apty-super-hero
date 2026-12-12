import type { TurnDecision } from "@apty/agent-core";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "../../../i18n/context";
import { copyText } from "../../../lib/clipboard";
import { decisionDetails } from "../../../lib/turn-decision";

/** The record's lines as one text, for copying and exports (K27, F10): ids, numbers and codes only. */
export function decisionText(
  decision: TurnDecision,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  return [
    t("turnDecision.why"),
    ...decisionDetails(decision, t).map((line) => `- ${line}`),
  ].join("\n");
}

export function TurnDecisionDetails({ decision }: { decision: TurnDecision }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-start gap-x-2">
      <details className="text-small" data-testid="turn-decision">
        <summary className="w-fit cursor-pointer rounded-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          {t("turnDecision.why")}
        </summary>
        <ul className="mt-1 space-y-0.5 text-muted-foreground">
          {decisionDetails(decision, t).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>
      <button
        type="button"
        className="rounded-sm text-small text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        aria-label={t("turnDecision.copy")}
        onClick={() => {
          void copyText(decisionText(decision, t)).then(
            (ok) => ok && setCopied(true),
          );
        }}
      >
        {t(copied ? "common.copied" : "common.copy")}
      </button>
    </div>
  );
}

/**
 * "Why this answer" as a small panel (K29, D2), opened from a verdict's ⋯
 * menu: the record's lines, with its own Copy and Close.
 */
export function WhyThisAnswerPanel({
  decision,
  onClose,
}: {
  decision: TurnDecision;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <section
      aria-labelledby={id}
      className="space-y-1 rounded-md border border-border bg-popover p-2 text-small shadow-sm"
      data-testid="turn-decision-popover"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
    >
      <h4
        id={id}
        ref={heading}
        tabIndex={-1}
        className="font-medium text-foreground outline-none"
      >
        {t("turnDecision.why")}
      </h4>
      <ul className="space-y-0.5 text-muted-foreground">
        {decisionDetails(decision, t).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <div className="flex items-center gap-3">
        <button
          type="button"
          className="rounded-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          aria-label={t("turnDecision.copy")}
          onClick={() => {
            void copyText(decisionText(decision, t)).then(
              (ok) => ok && setCopied(true),
            );
          }}
        >
          {t(copied ? "common.copied" : "common.copy")}
        </button>
        <button
          type="button"
          className="rounded-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          onClick={onClose}
        >
          {t("common.close")}
        </button>
      </div>
    </section>
  );
}

/**
 * Where a reply came from, on top of it (KB-RAG K27, E1): Check, Apty Client
 * file or Model, and the Apty version and how it was decided. Ids, numbers
 * and codes only.
 */
export function TurnSourceChips({
  decision,
  explains = false,
}: {
  decision: TurnDecision;
  /** The model explained the checks earlier in the chat (K27, E6). */
  explains?: boolean;
}) {
  const { t } = useTranslation();
  const source =
    decision.route === "model"
      ? explains
        ? t("turnDecision.chip.modelExplains")
        : t("turnDecision.chip.model")
      : t(`turnDecision.chip.${decision.route}`);
  const version =
    decision.version === "unknown"
      ? t("turnDecision.chip.versionUnknown")
      : t(
          decision.versionSource === "user"
            ? "turnDecision.chip.versionChosen"
            : decision.versionSource === "question"
              ? "turnDecision.chip.versionQuestion"
              : "turnDecision.chip.versionFiles",
          { version: decision.version },
        );
  return (
    <ul
      className="flex flex-wrap gap-1"
      aria-label={t("turnDecision.chip.label")}
      data-testid="turn-source-chips"
    >
      {[source, version].map((chip) => (
        <li
          key={chip}
          className="rounded-sm border border-border px-1.5 py-0.5 text-xs text-muted-foreground"
        >
          {chip}
        </li>
      ))}
    </ul>
  );
}
