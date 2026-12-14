import type {
  DomConfigRecordedPath,
  DomConfigRecordingView,
} from "@apty/browser-runtime/apty/dom-config/index";
import { Button } from "@apty/ui/components/ui/button";
import { useTranslation } from "@apty/ui/i18n/context";
import { cn } from "@apty/ui/lib/utils";
import {
  CircleDotIcon,
  LoaderCircleIcon,
  SquareIcon,
  TriangleAlertIcon,
  XIcon,
} from "lucide-react";
import { useId, useState } from "react";
import { toneTextClass } from "../tone-classes";
import type { PathRecordingState } from "./dom-config-store";

function Warning({ children }: { children: string }) {
  return (
    <p className="flex items-start gap-1.5 rounded-md border border-warning-border bg-warning-muted p-1.5 text-foreground">
      <TriangleAlertIcon
        className={cn("mt-0.5 size-3 shrink-0", toneTextClass("warning"))}
        aria-hidden="true"
      />
      {children}
    </p>
  );
}

function StepList({ view }: { view: DomConfigRecordingView }) {
  const { t } = useTranslation();
  if (view.steps.length === 0) return null;
  return (
    <ol className="list-decimal space-y-0.5 pl-5 text-foreground">
      {view.steps.map((step, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: steps are positional
        <li key={i}>
          {t(
            step.action === "dblclick"
              ? "domConfig.path.stepDoubleClick"
              : "domConfig.path.stepClick",
            { label: step.label || t("domConfig.path.unnamed") },
          )}
          {step.unsafe && (
            <span className="text-muted-foreground">
              {` · ${t("domConfig.path.stepUnsafe")}`}
            </span>
          )}
          {step.frameNotKept && (
            <span className="text-muted-foreground">
              {` · ${t("domConfig.path.stepFrameNotKept")}`}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Problems that keep a path from being replayed, said once each. */
function PathWarnings({
  path,
  lost = 0,
}: {
  path: DomConfigRecordedPath;
  lost?: number;
}) {
  const { t } = useTranslation();
  return (
    <>
      {path.typed && <Warning>{t("domConfig.path.typed")}</Warning>}
      {path.steps.some((step) => step.unsafe) && (
        <Warning>{t("domConfig.path.unsafe")}</Warning>
      )}
      {lost > 0 && (
        <Warning>{t("domConfig.path.lost", { count: lost })}</Warning>
      )}
    </>
  );
}

/**
 * Records the SE's clicks from a start screen to the page they capture
 * next, for a page its URL does not reopen. Nothing is clicked or typed
 * for them; labels are shown here only and never kept.
 */
export function RecordPathPanel({
  recording,
  disabledReason,
  onStart,
  onStop,
  onCancel,
}: {
  recording: PathRecordingState;
  disabledReason: string | null;
  onStart: () => void;
  onStop: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const headingId = useId();
  const { status, view } = recording;
  const count = view?.steps.length ?? 0;
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-2 rounded-md border p-2 text-xs"
    >
      <h4 id={headingId} className="font-medium text-foreground">
        {t("domConfig.path.title")}
      </h4>
      {status === "idle" || status === "starting" ? (
        <>
          <p className="text-muted-foreground">{t("domConfig.path.hint")}</p>
          <Button
            size="sm"
            variant="outline"
            className="gap-1"
            disabled={Boolean(disabledReason) || status === "starting"}
            onClick={onStart}
          >
            {status === "starting" ? (
              <LoaderCircleIcon
                className="size-3 motion-safe:animate-spin"
                aria-hidden="true"
              />
            ) : (
              <CircleDotIcon className="size-3" aria-hidden="true" />
            )}
            {t("domConfig.path.record")}
          </Button>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {status === "recording" && (
            <Button
              size="sm"
              variant="outline"
              className="gap-1"
              onClick={onStop}
            >
              <SquareIcon className="size-3" aria-hidden="true" />
              {t("domConfig.path.stop")}
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="gap-1"
            onClick={onCancel}
          >
            <XIcon className="size-3" aria-hidden="true" />
            {t(
              status === "recording"
                ? "domConfig.path.cancel"
                : "domConfig.path.discard",
            )}
          </Button>
        </div>
      )}
      <div role="status" aria-live="polite" className="space-y-1">
        {status === "recording" && (
          <p className="font-medium text-foreground">
            {t("domConfig.path.recording", { count })}
          </p>
        )}
        {status === "stopped" && (
          <p className="text-foreground">
            {t("domConfig.path.recorded", { count })}
          </p>
        )}
      </div>
      {view && status !== "idle" && (
        <>
          <StepList view={view} />
          <PathWarnings path={view.path} lost={view.lost} />
        </>
      )}
      {recording.error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/30 p-1.5 text-foreground"
        >
          {t("domConfig.path.failed", { error: recording.error })}
        </p>
      )}
    </section>
  );
}

/** A held page's recorded path: its length, what blocks its replay, and re-pointing its start. */
export function RecordedPathSummary({
  path,
  disabled,
  onSetStart,
  onRemove,
}: {
  path: DomConfigRecordedPath;
  disabled: boolean;
  onSetStart: () => Promise<"set" | "different" | "busy">;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const [outcome, setOutcome] = useState<"set" | "different" | null>(null);
  return (
    <section aria-label={t("domConfig.path.title")} className="space-y-1">
      <h5 className="font-medium text-foreground">
        {t("domConfig.path.title")}
      </h5>
      <p className="text-foreground">
        {t("domConfig.path.summary", { count: path.steps.length })}
      </p>
      {path.startUrl === null && (
        <Warning>{t("domConfig.path.startUnknown")}</Warning>
      )}
      <PathWarnings path={path} />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          className="h-6 px-2 text-xs"
          disabled={disabled}
          onClick={() => {
            void onSetStart().then((result) =>
              setOutcome(result === "busy" ? null : result),
            );
          }}
        >
          {t("domConfig.path.useAsStart")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-2 text-xs"
          disabled={disabled}
          onClick={onRemove}
        >
          {t("domConfig.path.remove")}
        </Button>
      </div>
      <p role="status" aria-live="polite" className="text-foreground">
        {outcome === "set" && t("domConfig.path.startSet")}
        {outcome === "different" && t("domConfig.path.startDifferent")}
      </p>
    </section>
  );
}
