import { ChatContext } from "@apty/ui/components/chatbot";
import { Button } from "@apty/ui/components/ui/button";
import { useTranslation } from "@apty/ui/i18n/context";
import type { ToolDisplaySlotProps } from "@apty/ui/types";
import { useContext } from "react";

const paramsOf = (tool: ToolDisplaySlotProps["tool"]) =>
  (tool.input ?? {}) as { takenAs?: unknown; alsoAsked?: unknown };

/** The question a follow-up ("and the other tooltip?") was answered as. */
export function TakenAsNote({ tool }: ToolDisplaySlotProps) {
  const { t } = useTranslation();
  const { takenAs } = paramsOf(tool);
  return typeof takenAs === "string" ? (
    <p className="mb-2 text-sm text-muted-foreground" data-testid="taken-as">
      {t("turn.takenAs", { question: takenAs })}
    </p>
  ) : null;
}

/** The other problems of the message, each asked with a click. */
export function AlsoAsked({ tool }: ToolDisplaySlotProps) {
  const { t } = useTranslation();
  const chat = useContext(ChatContext);
  const { alsoAsked } = paramsOf(tool);
  if (!Array.isArray(alsoAsked) || alsoAsked.length === 0) return null;
  const busy = chat?.status !== "idle" && chat?.status !== "error";
  return (
    <section
      aria-label={t("turn.alsoAsked")}
      className="mt-2 space-y-2 rounded-lg border border-border p-3"
    >
      <p className="text-sm text-foreground">{t("turn.alsoAsked")}</p>
      <div className="flex flex-wrap gap-2">
        {alsoAsked
          .filter((q) => typeof q === "string")
          .map((question) => (
            <Button
              key={question}
              type="button"
              size="sm"
              variant="outline"
              className="h-auto max-w-full whitespace-normal text-left"
              disabled={busy}
              onClick={() => void chat?.sendMessage(question)}
            >
              {question}
            </Button>
          ))}
      </div>
    </section>
  );
}
