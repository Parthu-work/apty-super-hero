import type { RedactionFloor, RedactionModeSetting } from "@apty/agent-core";
import { useState } from "react";
import { useTranslation } from "../../i18n/context";
import { Button } from "../ui/button";
import { ConfirmDialog } from "../ui/confirm-dialog";

/**
 * Fake data shown by Preview: personal data, page context and secrets, none of it real.
 * @internal
 */
export const REDACTION_PREVIEW_SAMPLE = JSON.stringify(
  {
    page_title: "Chart for Jane Testpatient (MRN 0000000)",
    page_path: "/chart/0000000/summary",
    username: "jtestpatient",
    patientName: "Jane Testpatient",
    email: "jane.testpatient@example.test",
    authorization:
      "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJlLW5vdC1yZWFs",
    segment: "sales",
  },
  null,
  2,
);

interface ModeOption {
  value: RedactionModeSetting;
  label: string;
  description: string;
}

const MODES: readonly RedactionModeSetting[] = ["strict", "standard", "off"];

export interface RedactionModeControlProps {
  mode: RedactionModeSetting;
  onChange: (mode: RedactionModeSetting) => void;
  /** Redacts the preview sample in a given mode; Preview is hidden without it. */
  preview?: (text: string, mode: RedactionModeSetting) => string;
  /** The weakest mode the policy allows (D-SEC3); weaker ones are disabled. */
  floor?: RedactionFloor;
}

const STRENGTH: Record<RedactionModeSetting, number> = {
  off: 0,
  standard: 1,
  strict: 2,
};

export function RedactionModeControl({
  mode,
  onChange,
  preview,
  floor,
}: RedactionModeControlProps) {
  const { t } = useTranslation();
  const belowFloor = (value: RedactionModeSetting) =>
    floor !== undefined && STRENGTH[value] < STRENGTH[floor.mode];
  const [previewing, setPreviewing] = useState<RedactionModeSetting | null>(
    null,
  );
  const [confirmingOff, setConfirmingOff] = useState(false);
  const options: ModeOption[] = MODES.map((value) => ({
    value,
    label: t(`redactionControl.mode.${value}.label`),
    description: t(`redactionControl.mode.${value}.description`),
  }));

  const choose = (next: RedactionModeSetting) => {
    if (next === mode) return;
    if (next === "off") {
      setConfirmingOff(true);
      return;
    }
    onChange(next);
  };

  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">
        {t("redactionControl.title")}
      </legend>
      <p className="text-xs text-muted-foreground">
        {t("redactionControl.description")}
      </p>
      {floor && (
        <p
          id="redaction-floor-note"
          className="text-xs font-medium"
          data-testid="redaction-floor-note"
        >
          {t("orgPolicy.redactionFloorPolicy")}
        </p>
      )}
      {options.map((option) => {
        const id = `redaction-mode-${option.value}`;
        return (
          <div key={option.value} className="rounded-md border p-2">
            <div className="flex items-start gap-2">
              <input
                type="radio"
                id={id}
                name="redaction-mode"
                value={option.value}
                checked={mode === option.value}
                disabled={belowFloor(option.value)}
                onChange={() => choose(option.value)}
                aria-describedby={
                  belowFloor(option.value)
                    ? `${id}-description redaction-floor-note`
                    : `${id}-description`
                }
                className="mt-1"
              />
              <div className="flex-1">
                <label htmlFor={id} className="text-sm font-medium">
                  {option.label}
                </label>
                <p
                  id={`${id}-description`}
                  className="text-xs text-muted-foreground"
                >
                  {option.description}
                </p>
              </div>
              {preview && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-expanded={previewing === option.value}
                  aria-label={`${t("redactionControl.preview")} ${option.label}`}
                  onClick={() =>
                    setPreviewing((current) =>
                      current === option.value ? null : option.value,
                    )
                  }
                >
                  {t("redactionControl.preview")}
                </Button>
              )}
            </div>
            {preview && previewing === option.value && (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <figure>
                  <figcaption className="text-xs font-medium">
                    {t("redactionControl.before")}
                  </figcaption>
                  <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-muted/40 p-2 font-mono text-xs">
                    {REDACTION_PREVIEW_SAMPLE}
                  </pre>
                </figure>
                <figure>
                  <figcaption className="text-xs font-medium">
                    {t("redactionControl.after")}: {option.label}
                  </figcaption>
                  <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-muted/40 p-2 font-mono text-xs">
                    {preview(REDACTION_PREVIEW_SAMPLE, option.value)}
                  </pre>
                </figure>
              </div>
            )}
          </div>
        );
      })}

      <ConfirmDialog
        open={confirmingOff}
        onOpenChange={setConfirmingOff}
        title={t("redactionControl.confirmOff.title")}
        description={t("redactionControl.confirmOff.body")}
        cancelLabel={t("redactionControl.confirmOff.cancel")}
        confirmLabel={t("redactionControl.confirmOff.confirm")}
        onConfirm={() => {
          setConfirmingOff(false);
          onChange("off");
        }}
      />
    </fieldset>
  );
}
