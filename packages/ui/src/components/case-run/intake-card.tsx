import {
  APTY_CONTENT_DOMAIN,
  type AptyVersion,
  contentUrlPartsIn,
  type Intake,
  type IntakeField,
  type IntakeFieldState,
  type IntakeIds,
  type IntakeIssue,
  type ItemKind,
} from "@apty/agent-core";
import { ClipboardList } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "../../i18n/context";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Input } from "../ui/input";
import { Label } from "../ui/label";

export interface IntakeCardProps {
  intake: Intake;
  /**
   * Run checks with the values the SE named or changed; the page's own
   * values are left to the page. `kind` is the SE's answer to `kindChoices`.
   */
  onRun: (given: IntakeIds, kind?: ItemKind) => void;
  busy?: boolean;
}

type Translate = ReturnType<typeof useTranslation>["t"];

const ID_FIELDS: readonly IntakeField[] = [
  "tenantId",
  "applicationId",
  "environmentId",
  "contentURL",
  "userId",
];

function issueText(
  t: Translate,
  field: IntakeField,
  issue: IntakeIssue,
): string {
  if (issue.kind === "user") return t("intake.issue.user");
  if (issue.kind === "host") {
    return t("intake.issue.host", {
      version: issue.version,
      domain: APTY_CONTENT_DOMAIN[issue.version],
    });
  }
  return t(`intake.issue.${issue.expected}`, {
    noun: t(`intake.noun.${field}`),
    version: issue.version,
  });
}

function sourceText(t: Translate, state: IntakeFieldState): string | undefined {
  if (!state.from) return undefined;
  if (state.from === "page" && state.value === undefined) {
    return t(
      state.field === "userId" ? "intake.from.pageUser" : "intake.from.pageUrl",
    );
  }
  return t(`intake.from.${state.from}`);
}

/**
 * SE flow WP6: the IDs a symptom's checks will use, each editable and
 * marked with where it came from, what is still needed, and one button.
 */
export function IntakeCard({ intake, onRun, busy = false }: IntakeCardProps) {
  const { t } = useTranslation();
  const baseId = useId();
  const initial = new Map(intake.fields.map((f) => [f.field, f]));
  const [values, setValues] = useState<Partial<Record<IntakeField, string>>>(
    () =>
      Object.fromEntries(intake.fields.map((f) => [f.field, f.value ?? ""])),
  );
  const [edited, setEdited] = useState<ReadonlySet<IntakeField>>(new Set());
  const [kind, setKind] = useState<ItemKind>();

  const edit = (field: IntakeField, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setEdited((current) => new Set(current).add(field));
  };

  // A content file's URL, as DevTools shows the player's request, fills the
  // host and every ID the card still lacks.
  const editHost = (value: string) => {
    const parts = contentUrlPartsIn(value);
    if (!parts) {
      edit("contentURL", value);
      return;
    }
    const filled: Partial<Record<IntakeField, string>> = {
      contentURL: parts.contentURL,
      tenantId: parts.tenantId,
      ...(parts.applicationId ? { applicationId: parts.applicationId } : {}),
      ...(parts.environmentId ? { environmentId: parts.environmentId } : {}),
      ...(parts.version ? { version: parts.version } : {}),
    };
    const changed = (Object.keys(filled) as IntakeField[]).filter(
      (field) => field === "contentURL" || !(values[field] ?? "").trim(),
    );
    setValues((current) => ({
      ...current,
      ...Object.fromEntries(changed.map((field) => [field, filled[field]])),
    }));
    setEdited((current) => new Set([...current, ...changed]));
  };

  const given = (): IntakeIds => {
    const ids: IntakeIds = {};
    for (const [field, raw] of Object.entries(values) as Array<
      [IntakeField, string]
    >) {
      const value = raw.trim();
      const was = initial.get(field);
      if (!value) continue;
      if (was?.from === "page" && !edited.has(field)) continue;
      if (field === "version") ids.version = value as AptyVersion;
      else ids[field] = value;
    }
    return ids;
  };

  const kindChoices = intake.kindChoices ?? [];
  // Running with an ID the card said cannot be used, or again unchanged
  // after a failure, only posts this card again.
  const stillMissing =
    intake.missing.some((field) => !(values[field] ?? "").trim()) ||
    intake.fields.some((f) => f.issue && !edited.has(f.field)) ||
    (intake.problem !== undefined &&
      !intake.confirmTenant &&
      edited.size === 0) ||
    (kindChoices.length > 0 && !kind);
  const problem = intake.problemCode
    ? t(`intake.problem.${intake.problemCode}`)
    : intake.problem;
  const hint = intake.openPage
    ? intake.pageReason
      ? t(`intake.page.${intake.pageReason}`)
      : t("intake.openPage")
    : undefined;
  const shown = intake.fields.filter(
    (f) => f.field === "version" || ID_FIELDS.includes(f.field),
  );

  return (
    <Card data-testid="intake-card">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardList aria-hidden="true" className="h-4 w-4" />
          {t("intake.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {intake.askFirst && (
          <p className="text-sm text-muted-foreground">
            {t("intake.askFirst")}
          </p>
        )}
        {intake.itemKind && (
          <p className="text-sm" data-testid="intake-item-kind">
            {intake.itemKind === "undecided"
              ? t("intake.itemKindUndecided")
              : t("intake.itemKind", {
                  kind: t(`intake.kind.${intake.itemKind}`),
                })}
          </p>
        )}
        {hint && <p className="text-sm">{hint}</p>}
        {problem && (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        )}
        {intake.clientNotOnPage && (
          <p className="text-sm text-muted-foreground">
            {t("intake.clientNotOnPage")}
          </p>
        )}
        {intake.confirmTenant && (
          <p className="text-sm font-medium">
            {t("intake.confirmTenant", {
              tenant: intake.confirmTenant.tenantId,
              page: intake.confirmTenant.pageTenantId,
            })}
          </p>
        )}
        <form
          className="space-y-3"
          aria-busy={busy}
          onSubmit={(event) => {
            event.preventDefault();
            onRun(given(), ...(kind ? [kind] : []));
          }}
        >
          {kindChoices.length > 0 && (
            <div
              role="radiogroup"
              aria-labelledby={`${baseId}-kind`}
              className="space-y-1"
            >
              <p id={`${baseId}-kind`} className="text-sm font-medium">
                {t("intake.kindQuestion")}
              </p>
              <div className="flex flex-wrap gap-4">
                {kindChoices.map((choice) => (
                  <label
                    key={choice}
                    className="flex items-center gap-1 text-sm"
                  >
                    <input
                      type="radio"
                      name={`${baseId}-kind`}
                      value={choice}
                      checked={kind === choice}
                      onChange={() => setKind(choice)}
                    />
                    {t(`intake.kind.${choice}`)}
                  </label>
                ))}
              </div>
            </div>
          )}
          {shown.map((state) => {
            const inputId = `${baseId}-${state.field}`;
            const noteId = `${inputId}-note`;
            const issue =
              state.issue && !edited.has(state.field)
                ? issueText(t, state.field, state.issue)
                : undefined;
            const flagged =
              issue !== undefined ||
              (intake.problemField === state.field && !edited.has(state.field));
            const source = edited.has(state.field)
              ? undefined
              : sourceText(t, state);
            const needed = intake.missing.includes(state.field);
            if (state.field === "version") {
              return (
                <fieldset key={state.field} className="space-y-1">
                  <legend className="text-sm font-medium">
                    {t("intake.field.version")}
                    {source && (
                      <Badge variant="secondary" className="ml-2">
                        {source}
                      </Badge>
                    )}
                  </legend>
                  <div className="flex gap-4">
                    {(["5.x", "4.x"] as const).map((version) => (
                      <label
                        key={version}
                        className="flex items-center gap-1 text-sm"
                      >
                        <input
                          type="radio"
                          name={`${baseId}-version`}
                          value={version}
                          checked={values.version === version}
                          onChange={() => edit("version", version)}
                        />
                        {version}
                      </label>
                    ))}
                  </div>
                </fieldset>
              );
            }
            const pageMatched =
              state.from === "page" && state.value === undefined;
            const isHost = state.field === "contentURL";
            const choicesId = `${inputId}-choices`;
            const placeholder = pageMatched
              ? t("intake.placeholder.page")
              : isHost
                ? t("intake.placeholder.contentURL")
                : undefined;
            return (
              <div key={state.field} className="space-y-1">
                <div className="flex items-center gap-2">
                  <Label htmlFor={inputId} className="text-sm">
                    {t(`intake.field.${state.field}`)}
                    {needed && (
                      <span className="text-muted-foreground">
                        {" "}
                        {t("intake.needed")}
                      </span>
                    )}
                  </Label>
                  {source && <Badge variant="secondary">{source}</Badge>}
                </div>
                <Input
                  id={inputId}
                  value={values[state.field] ?? ""}
                  placeholder={placeholder}
                  autoComplete="off"
                  spellCheck={false}
                  list={isHost && intake.hostChoices ? choicesId : undefined}
                  aria-invalid={flagged ? true : undefined}
                  aria-describedby={issue ? noteId : undefined}
                  onChange={(event) =>
                    isHost
                      ? editHost(event.target.value)
                      : edit(state.field, event.target.value)
                  }
                />
                {isHost && intake.hostChoices && (
                  <datalist id={choicesId}>
                    {intake.hostChoices.map((host) => (
                      <option key={host} value={host} />
                    ))}
                  </datalist>
                )}
                {issue && (
                  <p id={noteId} className="text-xs text-destructive">
                    {issue}
                  </p>
                )}
                {state.field === "userId" && intake.userCopyStep && (
                  <>
                    <p className="text-xs text-muted-foreground">
                      {t("intake.userCopyStep")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("intake.userDevModeStep")}
                    </p>
                  </>
                )}
              </div>
            );
          })}
          <Button type="submit" size="sm" disabled={busy || stillMissing}>
            {intake.confirmTenant
              ? t("intake.runOtherTenant")
              : t("intake.run")}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
