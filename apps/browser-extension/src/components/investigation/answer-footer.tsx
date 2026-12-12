/**
 * Under a verdict (KB-RAG K29, D4): one muted source line, "From a check ·
 * 5.x", whose (i) holds where the rules come from; then one action row: a ⋯
 * menu with Copy answer, Why this answer, Prepare support bundle and Open in
 * Confluence. A card no check stands behind gets the ⋯ menu with Copy answer
 * alone (`CopyAnswerMenu`).
 */
import type { CaseRecord, TurnDecision } from "@apty/agent-core";
import type { DiagnosisResult } from "@apty/browser-runtime/apty/diagnosis/types";
import { ChatContext, useTurn } from "@apty/ui/components/chatbot";
import {
  decisionText,
  WhyThisAnswerPanel,
} from "@apty/ui/components/chatbot/components/turn-decision-note";
import { Button } from "@apty/ui/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@apty/ui/components/ui/dropdown-menu";
import { useTranslation } from "@apty/ui/i18n/context";
import { copyText } from "@apty/ui/lib/clipboard";
import { InfoIcon, MoreHorizontalIcon } from "lucide-react";
import { useContext, useId, useState } from "react";
import { caseRecorder } from "../../services/cases";
import { useSupportBundle } from "../cases/support-bundle-button";

export function AnswerFooter({
  source,
  about,
  openUrl,
  copyBody,
  bundle: bundleSource,
  whyRoute,
}: {
  source: string;
  about: string[];
  /** The rule's card Open in Confluence opens. */
  openUrl?: string;
  /** What Copy answer copies. */
  copyBody: string;
  /** The check and case the support bundle is built from. */
  bundle?: {
    result: DiagnosisResult;
    loadRecord: () => Promise<CaseRecord | undefined>;
  };
  /** The route whose decision record "Why this answer" shows. */
  whyRoute: TurnDecision["route"];
}) {
  const { t } = useTranslation();
  const id = useId();
  const turn = useTurn();
  const sessionId = useContext(ChatContext)?.sessionId ?? null;
  const [infoOpen, setInfoOpen] = useState(false);
  const [whyOpen, setWhyOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const bundle = useSupportBundle(
    bundleSource ?? {
      loadRecord: async () =>
        sessionId ? caseRecorder().current(sessionId) : undefined,
    },
  );
  const decision = turn?.decision;
  const why = decision?.route === whyRoute ? decision : undefined;

  const copyAnswer = async () => {
    const text = decision
      ? `${copyBody}\n\n${decisionText(decision, t)}`
      : copyBody;
    setCopied(await copyText(text));
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p
          className="min-w-0 text-xs text-muted-foreground"
          data-testid="kb-source-line"
        >
          {source}
        </p>
        <span className="relative inline-flex">
          <button
            type="button"
            aria-label={t("answerFooter.aboutSource")}
            aria-expanded={infoOpen}
            aria-controls={`${id}-about`}
            aria-describedby={`${id}-about`}
            className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            onClick={() => setInfoOpen((open) => !open)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setInfoOpen(false);
            }}
          >
            <InfoIcon aria-hidden="true" className="size-3.5" />
          </button>
        </span>
      </div>
      <div
        id={`${id}-about`}
        role="note"
        hidden={!infoOpen}
        className="space-y-0.5 rounded-md bg-muted p-2 text-xs text-foreground"
      >
        {about.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
      <div
        className="flex flex-wrap items-center gap-1"
        data-testid="kb-action-row"
      >
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 w-7 p-0"
              aria-label={t("answerFooter.moreActions")}
            >
              <MoreHorizontalIcon aria-hidden="true" className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onSelect={() => void copyAnswer()}>
              {t("answerFooter.copyAnswer")}
            </DropdownMenuItem>
            {why && (
              <DropdownMenuItem onSelect={() => setWhyOpen(true)}>
                {t("turnDecision.why")}
              </DropdownMenuItem>
            )}
            {sessionId && (
              <DropdownMenuItem
                disabled={bundle.emptyNow}
                onSelect={() => void bundle.prepare()}
              >
                {t("supportBundle.prepare")}
              </DropdownMenuItem>
            )}
            {openUrl && (
              <DropdownMenuItem asChild>
                <a href={openUrl} target="_blank" rel="noopener noreferrer">
                  {t("answerFooter.openInConfluence")}
                </a>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <span role="status" className="text-xs text-muted-foreground">
          {copied ? t("common.copied") : ""}
        </span>
      </div>
      {why && whyOpen && (
        <WhyThisAnswerPanel decision={why} onClose={() => setWhyOpen(false)} />
      )}
      {bundle.view}
    </div>
  );
}

/** Owner P4-Q3: a card no check stands behind (a feature not in this version) offers only Copy answer. */
export function CopyAnswerMenu({ copyBody }: { copyBody: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1">
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-7 p-0"
            aria-label={t("answerFooter.moreActions")}
          >
            <MoreHorizontalIcon aria-hidden="true" className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem
            onSelect={() => void copyText(copyBody).then(setCopied)}
          >
            {t("answerFooter.copyAnswer")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <span role="status" className="text-xs text-muted-foreground">
        {copied ? t("common.copied") : ""}
      </span>
    </div>
  );
}
