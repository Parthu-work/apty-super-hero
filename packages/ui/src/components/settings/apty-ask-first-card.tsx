import type { AppSettings } from "@apty/agent-core";
import { ListChecks } from "lucide-react";
import { useTranslation } from "../../i18n/context";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../ui/card";
import { Label } from "../ui/label";
import { Switch } from "../ui/switch";

export interface AptyAskFirstCardProps {
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
  /** The organization policy sets it (`aptyAskFirst`). */
  locked?: boolean;
}

/** D-ASKFIRST: whether the intake card waits for Run checks before any Apty file is read. */
export function AptyAskFirstCard({
  settings,
  onChange,
  locked = false,
}: AptyAskFirstCardProps) {
  const { t } = useTranslation();
  return (
    <Card id="apty-ask-first" className="scroll-mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ListChecks aria-hidden="true" className="h-5 w-5" />
          {t("settings.aptyAskFirst.title")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <Label htmlFor="apty-ask-first-switch" className="text-sm">
              {t("settings.aptyAskFirst.label")}
            </Label>
            <CardDescription className="text-xs">
              {t("settings.aptyAskFirst.help")}
            </CardDescription>
            {locked && (
              <p className="text-xs text-muted-foreground">
                {t("orgPolicy.setByOrg")}
              </p>
            )}
          </div>
          <Switch
            id="apty-ask-first-switch"
            checked={settings.askFirst === true}
            disabled={locked}
            onCheckedChange={(checked) => onChange({ askFirst: checked })}
          />
        </div>
      </CardContent>
    </Card>
  );
}
