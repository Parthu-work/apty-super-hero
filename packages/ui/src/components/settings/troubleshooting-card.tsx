import type { AppSettings } from "@apty/agent-core";
import { Bug } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
import { Textarea } from "../ui/textarea";

export interface TroubleshootingCardProps {
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
}

export function TroubleshootingCard({
  settings,
  onChange,
}: TroubleshootingCardProps) {
  const { t } = useTranslation();

  return (
    <Card id="troubleshooting" className="scroll-mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bug className="h-5 w-5" />
          {t("troubleshooting.title")}
        </CardTitle>
        <CardDescription>{t("troubleshooting.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="verbose-logging" className="text-sm font-medium">
            {t("troubleshooting.verbose")}
          </Label>
          <Switch
            id="verbose-logging"
            checked={settings.verboseLogging === true}
            onCheckedChange={(checked) => onChange({ verboseLogging: checked })}
          />
        </div>
        <LineListField
          settingKey="domHealthIgnoredRoots"
          id="dom-health-ignored-roots"
          label={t("troubleshooting.ignoredRoots.label")}
          description={t("troubleshooting.ignoredRoots.description")}
          placeholder={
            "id:acme-assist-\nclass:helpdesk-launcher\ntag:support-widget"
          }
          settings={settings}
          onChange={onChange}
        />
        <div className="mt-4 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <Label htmlFor="page-hooks" className="text-sm font-medium">
              {t("troubleshooting.pageHooks.label")}
            </Label>
            <p className="text-xs text-muted-foreground">
              {t("troubleshooting.pageHooks.description")}
            </p>
          </div>
          <Switch
            id="page-hooks"
            checked={settings.pageHooksEnabled !== false}
            onCheckedChange={(checked) =>
              onChange({ pageHooksEnabled: checked })
            }
          />
        </div>
        {settings.pageHooksEnabled !== false && (
          <LineListField
            settingKey="pageHooksExcludedSites"
            id="page-hooks-excluded-sites"
            label={t("troubleshooting.excludedSites.label")}
            description={t("troubleshooting.excludedSites.description")}
            placeholder={"bank.example.com\nhttps://*.example.org/admin/*"}
            settings={settings}
            onChange={onChange}
          />
        )}
        <div className="mt-4 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <Label htmlFor="developer-tools" className="text-sm font-medium">
              {t("troubleshooting.developerTools.label")}
            </Label>
            <p className="text-xs text-muted-foreground">
              {t("troubleshooting.developerTools.description")}
            </p>
          </div>
          <Switch
            id="developer-tools"
            checked={settings.developerTools === true}
            onCheckedChange={(checked) => onChange({ developerTools: checked })}
          />
        </div>
        {settings.developerTools === true && (
          <ThresholdOverridesField settings={settings} onChange={onChange} />
        )}
      </CardContent>
    </Card>
  );
}

const LINES_SAVE_DELAY_MS = 500;

/**
 * `{"name": number, ...}`, or null when the text is anything else. Empty text is no overrides.
 * @internal
 */
export function parseThresholdOverrides(
  text: string,
): Record<string, number> | null {
  if (!text.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const entries = Object.entries(parsed);
  return entries.every(
    ([, value]) => typeof value === "number" && Number.isFinite(value),
  )
    ? Object.fromEntries(entries)
    : null;
}

/** Developer-only: DOM Health thresholds to try while collecting real-tenant bundles. Names and ranges are checked when an audit runs, and every override is listed in its result. */
function ThresholdOverridesField({
  settings,
  onChange,
}: {
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
}) {
  const { t } = useTranslation();
  const saved = settings.domHealthThresholdOverrides;
  const [text, setText] = useState(
    saved && Object.keys(saved).length > 0
      ? JSON.stringify(saved, null, 2)
      : "",
  );
  const [invalid, setInvalid] = useState(false);

  const save = () => {
    const overrides = parseThresholdOverrides(text);
    setInvalid(overrides === null);
    if (overrides !== null)
      onChange({ domHealthThresholdOverrides: overrides });
  };

  return (
    <div className="mt-4 space-y-2">
      <Label
        htmlFor="dom-health-threshold-overrides"
        className="text-sm font-medium"
      >
        {t("troubleshooting.thresholds.label")}
      </Label>
      <p className="text-xs text-muted-foreground">
        {t("troubleshooting.thresholds.description")}
      </p>
      <Textarea
        id="dom-health-threshold-overrides"
        value={text}
        placeholder={'{ "sameUrlRatioForClickFirst": 0.4 }'}
        aria-invalid={invalid}
        onChange={(event) => setText(event.target.value)}
        onBlur={save}
        className="font-mono text-xs"
      />
      {invalid && (
        <p role="alert" className="text-xs text-destructive">
          {t("troubleshooting.thresholds.invalid")}
        </p>
      )}
    </div>
  );
}

type LineListKey = "domHealthIgnoredRoots" | "pageHooksExcludedSites";

function parseLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

/** A one-entry-per-line setting, saved once typing pauses or the field loses focus. */
function LineListField({
  settingKey,
  id,
  label,
  description,
  placeholder,
  settings,
  onChange,
}: {
  settingKey: LineListKey;
  id: string;
  label: string;
  description: string;
  placeholder: string;
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
}) {
  const [text, setText] = useState((settings[settingKey] ?? []).join("\n"));
  const pending = useRef<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const flush = () => {
    clearTimeout(saveTimer.current);
    if (pending.current === null) return;
    onChangeRef.current({ [settingKey]: parseLines(pending.current) });
    pending.current = null;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: flush on unmount only
  useEffect(() => flush, []);

  return (
    <div className="mt-4 space-y-2">
      <Label htmlFor={id} className="text-sm font-medium">
        {label}
      </Label>
      <p className="text-xs text-muted-foreground">{description}</p>
      <Textarea
        id={id}
        value={text}
        placeholder={placeholder}
        onChange={(event) => {
          setText(event.target.value);
          pending.current = event.target.value;
          clearTimeout(saveTimer.current);
          saveTimer.current = setTimeout(flush, LINES_SAVE_DELAY_MS);
        }}
        onBlur={flush}
      />
    </div>
  );
}
