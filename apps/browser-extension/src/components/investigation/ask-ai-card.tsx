/**
 * SE flow WP12: Ask AI anyway's result. An answer that passed the citation
 * check is shown as plain text with its `kb://` citations linked to the
 * cards (nothing else from the model becomes a link or an image, A8), with
 * "Why this answer" listing the checks used; otherwise "Not enough
 * evidence" lists the claims to check.
 */
import { kbCardUrl } from "@apty/agent-core";
import type { AskAiOutput } from "@apty/browser-runtime/answer/ask-ai";
import { Card, CardContent } from "@apty/ui/components/ui/card";
import { useTranslation } from "@apty/ui/i18n/context";
import type { TranslationKey } from "@apty/ui/i18n/types";
import type { ToolDisplaySlotProps } from "@apty/ui/types";
import type { ReactNode } from "react";

const LINK_CLASS =
  "font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring rounded-sm";
const KB_CITE = /kb:\/\/(\d+)(?:#L[1-4])?/g;

export function isAskAiOutput(output: unknown): output is AskAiOutput {
  const value = output as Partial<AskAiOutput> | null;
  return (
    typeof value === "object" &&
    value !== null &&
    (value.status === "answered" ||
      value.status === "not_enough_evidence" ||
      value.status === "not_offered") &&
    Array.isArray(value.checksUsed)
  );
}

/**
 * The model writes markdown, but the card shows text, so its marks would
 * read as typed: headings, bold and inline code lose their marks.
 */
function plainText(text: string): string {
  return text
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/__([^_\n]+)__/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1");
}

/** A claim is one line of the answer: its list mark goes too. */
const plainClaim = (claim: string): string =>
  plainText(claim).replace(/^[ \t]*(?:[-*+]|\d{1,3}[.)])[ \t]+/, "");

/** The answer's text with only its `kb://` citations turned into links. */
function withCardLinks(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0;
  for (const match of text.matchAll(KB_CITE)) {
    const index = match.index ?? 0;
    out.push(text.slice(at, index));
    out.push(
      <a
        key={`${index}-${match[0]}`}
        href={kbCardUrl(match[1] ?? "")}
        target="_blank"
        rel="noopener noreferrer"
        className={LINK_CLASS}
      >
        {match[0]}
      </a>,
    );
    at = index + match[0].length;
  }
  out.push(text.slice(at));
  return out;
}

export function AskAiCard({ tool }: ToolDisplaySlotProps) {
  const { t } = useTranslation();
  const output = tool.output;
  if (!isAskAiOutput(output)) return null;
  if (output.status === "not_offered") {
    return (
      <Card data-testid="ask-ai-card" data-status="not_offered">
        <CardContent className="py-3 text-sm">
          {t("askAi.notOffered")}
        </CardContent>
      </Card>
    );
  }
  const fallbacks = output.attempts.filter((a) => a.reason);
  const why = (
    <details>
      <summary className="w-fit cursor-pointer text-xs font-medium text-muted-foreground">
        {t("askAi.whyTitle")}
      </summary>
      <ul className="mt-1 list-disc pl-5 text-xs text-muted-foreground">
        {output.checksUsed.length > 0 && (
          <li>
            {t("askAi.whyChecks", { checks: output.checksUsed.join(", ") })}
          </li>
        )}
        {fallbacks.map((a) => (
          <li key={a.slot}>
            {t("askAi.fellBack", {
              label: a.label,
              reason: t(`askAi.reason.${a.reason}` as TranslationKey),
            })}
          </li>
        ))}
      </ul>
    </details>
  );
  if (output.status === "answered") {
    return (
      <Card data-testid="ask-ai-card" data-status="answered">
        <CardContent className="space-y-2 py-3">
          <h3 className="text-sm font-semibold">
            {t("askAi.answerTitle", { label: output.label })}
          </h3>
          <p className="whitespace-pre-wrap break-words text-sm">
            {withCardLinks(plainText(output.answer))}
          </p>
          {why}
        </CardContent>
      </Card>
    );
  }
  return (
    <Card data-testid="ask-ai-card" data-status="not_enough_evidence">
      <CardContent className="space-y-2 py-3">
        <h3 className="text-sm font-semibold">{t("askAi.notEnoughTitle")}</h3>
        <p className="text-sm">{t("askAi.notEnoughBody")}</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {output.unsupported.map((item) => (
            <li key={item.claim}>
              <span className="break-words">{plainClaim(item.claim)}</span>{" "}
              <span className="text-xs text-muted-foreground">
                ({t(`askAi.why.${item.why}` as TranslationKey)})
              </span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">{t("askAi.nextCheck")}</p>
        {why}
      </CardContent>
    </Card>
  );
}
