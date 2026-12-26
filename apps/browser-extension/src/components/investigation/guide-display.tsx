import type { RunCheckRequest } from "@apty/agent-core";
import {
  GUIDE_PACK,
  type GuideOutput,
  type GuideSubject,
  HANDOFF_PACK,
  OWN_WORDS_PACK,
  ROUTE_PACK,
} from "@apty/browser-runtime/apty/diagnosis/guide";
import {
  type Handoff,
  handoffOf,
} from "@apty/browser-runtime/apty/diagnosis/handoffs";
import { GuidedPicker } from "@apty/ui/components/case-run";
import { Button } from "@apty/ui/components/ui/button";
import { useTranslation } from "@apty/ui/i18n/context";
import type { ToolDisplaySlotProps } from "@apty/ui/types";
import { useRunCheck } from "./use-run-check";
import { handoffVerdictKeys, VerdictFeedback } from "./verdict-feedback";

export function isGuideOutput(output: unknown): output is GuideOutput {
  return Array.isArray(
    (output as Partial<GuideOutput> | null)?.guide?.subjects,
  );
}

const runCheckFor = (
  subject: GuideSubject,
  problemId: string,
): RunCheckRequest =>
  handoffOf(problemId)
    ? { packId: HANDOFF_PACK, routeId: problemId }
    : {
        packId: ROUTE_PACK,
        routeId: problemId,
        ...(subject.kind ? { kind: subject.kind } : {}),
        ...(subject.item ? { item: subject.item } : {}),
      };

/** The two-click picker for a question no wording answered. */
export function GuideDisplay({ tool }: ToolDisplaySlotProps) {
  const question = (tool.input as { query?: unknown } | undefined)?.query;
  const { busy, run } = useRunCheck(tool, question);
  if (!isGuideOutput(tool.output)) return null;
  const { subjects, suggested } = tool.output.guide;
  return (
    <GuidedPicker
      subjects={subjects}
      {...(suggested ? { suggested } : {})}
      busy={busy}
      onPick={(subjectId, problemId) => {
        const subject = subjects.find((s) => s.id === subjectId);
        if (subject) run(runCheckFor(subject, problemId));
      }}
      onOwnWords={() => run({ packId: OWN_WORDS_PACK })}
    />
  );
}

type ShownHandoff = Pick<
  Handoff,
  "id" | "title" | "whyNotChecked" | "whatToCollect" | "kbPageIds"
>;

export function isHandoffOutput(
  output: unknown,
): output is { handoff: ShownHandoff } {
  const handoff = (output as { handoff?: Partial<ShownHandoff> } | null)
    ?.handoff;
  return (
    typeof handoff?.title === "string" && Array.isArray(handoff.whatToCollect)
  );
}

/** What the Agent does not check, why, and what to collect instead. */
export function HandoffCard({ tool }: ToolDisplaySlotProps) {
  const { t } = useTranslation();
  if (!isHandoffOutput(tool.output)) return null;
  const { id, title, whyNotChecked, whatToCollect, kbPageIds } =
    tool.output.handoff;
  const heading = t("handoff.title", { topic: title });
  return (
    <section
      aria-label={heading}
      className="space-y-2 rounded-lg border border-border bg-card p-3"
      data-testid="handoff-card"
    >
      <h3 className="text-sm font-medium text-foreground">{heading}</h3>
      <p className="text-sm text-foreground">{whyNotChecked}</p>
      <p className="text-sm font-medium">{t("handoff.collect")}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {whatToCollect.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {kbPageIds.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {t("handoff.pages", { ids: kbPageIds.join(", ") })}
        </p>
      )}
      <p className="text-xs text-muted-foreground">{t("handoff.nothingRun")}</p>
      <VerdictFeedback
        keys={handoffVerdictKeys(id)}
        answerId={tool.toolCallId}
      />
    </section>
  );
}

interface ReadAs {
  label: string;
  item?: string;
  question: string;
}

function readAsOf(input: unknown): ReadAs | undefined {
  const readAs = (input as { readAs?: Partial<ReadAs> } | null)?.readAs;
  return typeof readAs?.label === "string" &&
    typeof readAs.question === "string"
    ? (readAs as ReadAs)
    : undefined;
}

/** What the model read the question as, with a way to change it. */
export function ReadAsNote({ tool }: ToolDisplaySlotProps) {
  const { t } = useTranslation();
  const readAs = readAsOf(tool.input);
  const { busy, run } = useRunCheck(tool, readAs?.question);
  if (!readAs) return null;
  return (
    <p
      className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
      data-testid="read-as"
    >
      {readAs.item
        ? t("guide.readAsItem", { route: readAs.label, item: readAs.item })
        : t("guide.readAs", { route: readAs.label })}
      <Button
        type="button"
        size="sm"
        variant="link"
        disabled={busy}
        onClick={() => run({ packId: GUIDE_PACK })}
      >
        {t("guide.change")}
      </Button>
    </p>
  );
}
