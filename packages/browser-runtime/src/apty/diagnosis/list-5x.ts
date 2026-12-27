/**
 * How a 5.x workflow shows in the widget list (SE flow WP8, Item/List and
 * the workflow-name part of Locale).
 *
 * apty-dap @3f3adba, under `packages/libs/`:
 * - each text is taken from the locale row for the current language, else
 *   the `en` row; a blank one counts as missing. On the list path a
 *   workflow with no name there is dropped; a launcher, auto-trigger or
 *   link still opens it
 *   (`client/tool-items-schema/src/mappers/workflow.mapper.ts:29-40`;
 *   `shared/core/src/utilities/locale-fallback.ts:15-31`; W5-16…18);
 * - a workflow in a label leaves the main list for that label's group;
 *   favourites and most-used still show it
 *   (`client/tool-items-schema/src/mappers/widget.mapper.ts:12-96`; K5-07).
 */

import { card5x } from "./cards-5x.js";
import { fileOf, makeGate, type Rec, records, text } from "./pack-kit.js";
import { keptRows } from "./schema-causes.js";
import type { Group5x } from "./steps-5x.js";
import type { Cause, ClientEvidence, GateResult } from "./types.js";

/**
 * The player's `hasValue` (`libs/shared/core/src/utilities/locale-fallback.ts`
 * @3f3adba): a string counts unless it is blank after trimming whitespace;
 * markup is not stripped, so "<p></p>" is a value.
 */
const plain = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

/**
 * A locale field as the player resolves it: the language's row, else `en`.
 * @internal
 */
export function localeField(
  locales: unknown,
  language: string,
  field: string,
): string | undefined {
  const rows = records(locales);
  const of = (code: string) => rows.find((row) => row.locale === code);
  return plain(of(language)?.[field]) ?? plain(of("en")?.[field]);
}

/**
 * The application's default language, from `application-locales.json`.
 * @internal
 */
export function defaultLanguage(evidence: ClientEvidence): string | undefined {
  const file = fileOf(evidence, "application-locales.json");
  if (file.status !== "ok") return undefined;
  const rows = keptRows(file).filter((row) => row.enabled === true);
  return text(
    (rows.find((row) => row.isDefault === true) ?? rows[0])?.localeCode,
  );
}

const gate = (
  id: GateResult["id"],
  status: GateResult["status"],
  ruleId: GateResult["ruleId"],
  reason: GateResult["reason"],
  detail: string,
  params: GateResult["params"] = {},
) => makeGate(card5x(ruleId), id, status, ruleId, reason, detail, params);

/** The list rows for a 5.x workflow in the language asked for, else the application's default. */
export function listGroup5x(
  evidence: ClientEvidence,
  workflow: Rec,
  label: string,
  asked?: string,
): Group5x {
  const gates: GateResult[] = [];
  const causes: Cause[] = [];
  const language = asked ?? defaultLanguage(evidence) ?? "en";
  const locales = workflow.locales;
  const named = records(locales).some((row) => plain(row.name));

  // A workflow with no name at all is CNV-04, and an empty success or
  // feedback message per language is CNV-05: only the name's fallback is new.
  if (named && !localeField(locales, language, "name")) {
    const summary = `"${label}" has no name in "${language}" or in English, so the widget list drops it in that language; a launcher, auto-trigger or link still opens it.`;
    gates.push(
      gate("list-name", "fail", "LI5-01", "listTextMissing", summary, {
        name: label,
        language,
      }),
    );
    causes.push({
      ruleId: "LI5-01",
      cardPageId: card5x("LI5-01"),
      params: { name: label, language },
      summary,
      fix: "In Studio, add the name in this language or in English, and publish again.",
      evidence: [`workflow.json "${label}": no name for ${language} or en`],
    });
  }

  const labels = fileOf(evidence, "labels.json");
  const sourceId = text(workflow.sourceId);
  if (labels.status === "ok" && sourceId) {
    const holding = records(labels.json).filter((l) =>
      Array.isArray(l.workflows) ? l.workflows.includes(sourceId) : false,
    );
    if (holding.length > 0) {
      const names = holding
        .map(
          (l) =>
            text(l.name) ?? localeField(l.locales, language, "name") ?? "?",
        )
        .join(", ");
      gates.push(
        gate(
          "list-label",
          "info",
          "LI5-02",
          "listUnderLabel",
          `"${label}" is under the label ${names} in the widget, not in the main list (favourites and most used still show it).`,
          { name: label, labels: names },
        ),
      );
    }
  }
  return { gates, causes };
}
