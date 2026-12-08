import { Button } from "@apty/ui/components/ui/button";
import { Notice } from "@apty/ui/components/ui/notice";
import { useTranslation } from "@apty/ui/i18n/context";
import { openOptions } from "../../lib/open-options";

export function isNoAiKeyOutput(output: unknown): boolean {
  return (output as { noAiKey?: unknown } | null)?.noAiKey === true;
}

/** A question no check or lookup answered, with no AI key set: what to do instead. */
export function NoAiKeyCard() {
  const { t } = useTranslation();
  return (
    <Notice
      tone="warning"
      title={t("noAiKey.title")}
      action={
        <Button
          type="button"
          size="sm"
          onClick={() => void openOptions({ section: "ai-provider" })}
        >
          {t("noAiKey.setKey")}
        </Button>
      }
    >
      <p>{t("noAiKey.description")}</p>
    </Notice>
  );
}
