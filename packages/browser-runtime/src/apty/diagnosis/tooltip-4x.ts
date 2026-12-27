/**
 * The 4.x tooltip rows (Phase 2, TP4). A tooltip shows when it is within
 * its schedule, its page (frame) is active, its element is `Present`, its
 * rule does not hide it and an active segment lists it, or none is active
 * (`tooltips.selectors.ts:20-42`). A tooltip with no message is the schema
 * row's (SCH-01). Paths are under apty-assist `player3.0/src/` at
 * `bbb4cbc`.
 */
import type { AptyVersion, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupOutput,
} from "./check-group.js";
import {
  audienceRow,
  elementRow,
  frameRow,
  type Item4x,
  listedIn,
  namedItem4x,
  notPublishedRows4x,
  ruleRow,
  scheduleRow,
  type Tool4xInput,
} from "./item-gates-4x.js";
import { locale4x } from "./load-4x.js";
import { fileOf, isRec, text } from "./pack-kit.js";
import { keptRows } from "./schema-causes.js";
import type { RuleId } from "./types.js";

const V: AptyVersion = "4.x";
/** `defaultLocaleId` (`components/app/i18n/i18n.effects.ts:94`). */
const DEFAULT_LOCALE = "1";

/**
 * T4-06: `getHoverMessage` (`publishing.helpers.ts:64-73`): a text is
 * shown as it is; a message per language needs the default language's key,
 * else it is null, and then gives the reader's text or the default's.
 */
function messageRow(g: Item4x, locale: string | undefined): Finding {
  const base = {
    ruleId: "TP4-T4-06" as RuleId,
    condition: "T4-06",
    group: "Item" as const,
    subject: g.subject,
  };
  const label = "The tooltip has text to show";
  const message = g.item.hoverMessage;
  if (!isRec(message)) return { ...base, label, status: "pass" };
  const languages = Object.keys(message);
  const evidence = [
    `tooltip.json: hoverMessage languages ${languages.join(", ")}`,
  ];
  const empty = {
    ...base,
    label,
    status: "fail" as const,
    fix: "In 4.x Studio, give the tooltip its default language's text, publish and reload.",
    evidence,
  };
  if (!languages.includes(DEFAULT_LOCALE)) {
    return {
      ...empty,
      reason: `"${g.name}" has no text in the default language (locale ${DEFAULT_LOCALE}), so the player shows its icon with an empty balloon in every language.`,
    };
  }
  const fallback = text(message[DEFAULT_LOCALE]);
  const own = locale ? text(message[locale]) : undefined;
  if (own) return { ...base, label, status: "pass", evidence };
  if (fallback) {
    return {
      ...base,
      label: locale
        ? `The tooltip has no text for locale ${locale}, so it shows the default language's`
        : label,
      status: locale ? "info" : "pass",
      evidence,
    };
  }
  if (!locale) {
    return {
      ...base,
      label,
      status: "unknown",
      candidate: true,
      reason: `"${g.name}"'s default-language text is empty, so a reader with no text of their own sees an empty balloon; the page's language decides.`,
      evidence,
    };
  }
  return {
    ...empty,
    reason: `"${g.name}" has no text for locale ${locale} and its default-language text is empty, so the player shows an empty balloon.`,
  };
}

/** @internal */
export function runTooltip4x(input: Tool4xInput): GroupOutput {
  if (!input.symptoms.includes("S-TOOLTIP")) return { rows: [], causes: [] };
  const item = namedItem4x(
    keptRows(fileOf(input.evidence, "tooltip.json")),
    input.query,
  );
  if (!item) {
    return collect(
      V,
      notPublishedRows4x(input, {
        family: "TP4",
        noun: "tooltip",
        file: "tooltip.json",
        dropped: { ruleId: "TP4-T4-06", condition: "T4-06" },
      }),
    );
  }
  const g: Item4x = {
    family: "TP4",
    noun: "tooltip",
    item,
    name: text(item.name) ?? String(item.id),
    subject: String(item.id),
  };
  const out: Finding[] = [];
  const schedule = scheduleRow(g, "T4-01", input.now);
  if (schedule) out.push(schedule);
  out.push(
    frameRow(g, "T4-02", input.evidence, item.formId),
    elementRow(g, "T4-03", input.page),
  );
  const rule = ruleRow(g, "T4-04", input.evidence);
  if (rule) out.push(rule);
  out.push(
    audienceRow(
      g,
      "T4-05",
      input,
      listedIn("tooltips", item.id),
      "its tooltips",
    ),
    messageRow(g, locale4x(input)?.id),
  );
  return collect(V, out);
}

export const tooltip4x: CheckGroupPack<Tool4xInput> = {
  id: "tooltip-4x",
  version: V,
  groups: ["Item", "Context", "Element", "Rules", "Audience"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "4.x" && symptom === "S-TOOLTIP"
      ? [
          "app-data.json",
          "langs.json",
          "tooltip.json",
          "form.json",
          "segments.json",
          "rules.json",
        ]
      : [],
  run: runTooltip4x,
};
