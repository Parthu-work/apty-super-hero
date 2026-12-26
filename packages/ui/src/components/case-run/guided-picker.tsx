import { Signpost } from "lucide-react";
import { useId, useRef, useState } from "react";
import { useTranslation } from "../../i18n/context";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";

export interface GuidedPickerSubject {
  id: string;
  label: string;
  group: "item" | "kind" | "other";
  problems: ReadonlyArray<{ id: string; label: string }>;
}

export interface GuidedPickerProps {
  subjects: readonly GuidedPickerSubject[];
  /** What the words already suggest: shown as chosen, never run by itself. */
  suggested?: { subject?: string; problem?: string };
  onPick: (subjectId: string, problemId: string) => void;
  /** Leave the question to the AI model. */
  onOwnWords: () => void;
  busy?: boolean;
}

const GROUPS = ["item", "kind", "other"] as const;

/**
 * A question no wording answered, in two clicks: what it is about, then
 * what is wrong. The second click starts the check.
 */
export function GuidedPicker({
  subjects,
  suggested,
  onPick,
  onOwnWords,
  busy = false,
}: GuidedPickerProps) {
  const { t } = useTranslation();
  const baseId = useId();
  const second = useRef<HTMLFieldSetElement>(null);
  const [chosen, setChosen] = useState(suggested?.subject);
  const subject = subjects.find((s) => s.id === chosen);

  const choose = (id: string) => {
    setChosen(id);
    requestAnimationFrame(() =>
      second.current?.querySelector("button")?.focus(),
    );
  };

  return (
    <Card data-testid="guided-picker">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Signpost aria-hidden="true" className="h-4 w-4" />
          {t("guide.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <fieldset className="space-y-2" disabled={busy}>
          <legend className="text-sm font-medium">{t("guide.about")}</legend>
          {GROUPS.map((group) => {
            const own = subjects.filter((s) => s.group === group);
            if (own.length === 0) return null;
            return (
              <div key={group} className="flex flex-wrap gap-2">
                {own.map((s) => (
                  <Button
                    key={s.id}
                    type="button"
                    size="sm"
                    variant={s.id === chosen ? "secondary" : "outline"}
                    aria-pressed={s.id === chosen}
                    className="h-auto whitespace-normal py-1.5 text-left"
                    onClick={() => choose(s.id)}
                  >
                    {s.label}
                  </Button>
                ))}
              </div>
            );
          })}
        </fieldset>
        {subject && (
          <fieldset
            ref={second}
            className="space-y-2"
            disabled={busy}
            aria-describedby={`${baseId}-about`}
          >
            <legend className="text-sm font-medium">{t("guide.wrong")}</legend>
            <p id={`${baseId}-about`} className="text-xs text-muted-foreground">
              {t("guide.aboutChosen", { subject: subject.label })}
            </p>
            <div className="flex flex-wrap gap-2">
              {subject.problems.map((problem) => (
                <Button
                  key={problem.id}
                  type="button"
                  size="sm"
                  variant={
                    problem.id === suggested?.problem ? "default" : "outline"
                  }
                  className="h-auto whitespace-normal py-1.5 text-left"
                  onClick={() => onPick(subject.id, problem.id)}
                >
                  {problem.label}{" "}
                  {problem.id === suggested?.problem && (
                    <span className="sr-only">{t("guide.suggested")}</span>
                  )}
                </Button>
              ))}
            </div>
          </fieldset>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={onOwnWords}
        >
          {t("guide.ownWords")}
        </Button>
      </CardContent>
    </Card>
  );
}
