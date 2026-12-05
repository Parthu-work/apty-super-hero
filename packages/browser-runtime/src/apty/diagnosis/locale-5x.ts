/**
 * The 5.x widget language and the per-field fallback (Phase 3, LO5).
 * Paths are under apty-dap `packages/` at `3f3adba`.
 */
import type { AptyVersion, CheckGroup, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "./check-group.js";
import {
  fileOf,
  isRec,
  labelOf,
  namesOf,
  type Rec,
  records,
  text,
} from "./pack-kit.js";
import { namedItem } from "./tooltip-5x.js";
import type { ClientEvidence, RuleId } from "./types.js";

export interface LocalePage5x {
  /** The reader's language, as the SE named it. */
  language?: string;
  /** The page's `<html lang>`, as the page probe read it. */
  htmlLang?: string;
}

/** @internal */
export interface LocaleGroupInput extends GroupInputBase {
  page: LocalePage5x;
}

export interface WidgetLanguage {
  /** The widget's language when it is decided; undefined while the user's stored choice could differ. */
  code?: string;
  /** The language the player starts in when the user picked none. */
  likely?: string;
  how: "named" | "only" | "default" | "html" | "first" | "none";
}

const V: AptyVersion = "5.x";
const DEFAULT_LOCALE = "en";

const row = (
  ruleId: string,
  condition: string,
  group: CheckGroup,
  subject: string,
) => ({ ruleId: ruleId as RuleId, condition, group, subject });

/**
 * G5-13: the stored choice, else the enabled default, else the `<html lang>`
 * prefix, else the first enabled (`locale/locale.service.ts:30-54`), over the
 * enabled rows only (`cdn/cdn.service.ts:224-225`). The stored choice lives
 * in the extension's storage, which the Agent does not read: with more than
 * one enabled language the widget's language is decided only when the SE
 * names it.
 */
export function widgetLanguage5x(
  evidence: ClientEvidence,
  page: LocalePage5x,
): WidgetLanguage {
  if (page.language) return { code: page.language, how: "named" };
  const file = fileOf(evidence, "application-locales.json");
  if (file.status !== "ok") return { how: "none" };
  const enabled = records(file.json).filter((r) => r.enabled === true);
  const codes = enabled.flatMap((r) => text(r.localeCode) ?? []);
  if (codes.length === 0) return { how: "none" };
  if (codes.length === 1) return { code: codes[0], how: "only" };
  const preferred = text(enabled.find((r) => r.isDefault === true)?.localeCode);
  if (preferred) return { likely: preferred, how: "default" };
  const host = page.htmlLang?.split("-")[0];
  if (host && codes.includes(host)) return { likely: host, how: "html" };
  return { likely: codes[0], how: "first" };
}

const HOW: Record<WidgetLanguage["how"], string> = {
  named: "as you named it",
  only: "the only enabled language",
  default: "the application's default language",
  html: "the page's own language",
  first: "the first enabled language",
  none: "",
};

function languageFinding(decided: WidgetLanguage): Finding | undefined {
  const base = row("LO5-G5-13", "G5-13", "Item", "language");
  if (decided.code) {
    return {
      ...base,
      label: `The widget shows ${decided.code}: ${HOW[decided.how]}`,
      status: "info",
    };
  }
  if (!decided.likely) return undefined;
  return {
    ...base,
    label: "The widget's language",
    status: "unknown",
    reason: `Without a choice of the user's own, the widget shows ${decided.likely} (${HOW[decided.how]}). A language the user picked in the widget is kept in the extension's storage, which the Agent does not read: name the user's language to decide it.`,
  };
}

const ITEM_FILES = [
  "workflow.json",
  "tooltip.json",
  "launcher.json",
  "announcement.json",
  "checklist.json",
  "knowledge-content.json",
];

const filled = (v: unknown) => typeof v === "string" && v.trim() !== "";
/** A locale row's bookkeeping, not text the reader sees. */
const NOT_TEXT = new Set([
  "locale",
  "id",
  "createdAt",
  "updatedAt",
  "createdBy",
  "updatedBy",
]);

/**
 * G5-14: each translated field falls back to English on its own
 * (`shared/core/src/utilities/locale-fallback.ts:18-33`), so a row can mix
 * languages. Lists the text fields the reader's row lacks and English has.
 */
function mixFinding(
  item: Rec,
  language: string,
  file: string,
): Finding | undefined {
  const rows = records(item.locales);
  const own = rows.find((r) => r.locale === language);
  const en = rows.find((r) => r.locale === DEFAULT_LOCALE);
  const subject = text(item.sourceId) ?? labelOf(item);
  const base = row("LO5-G5-14", "G5-14", "Item", subject);
  const label = `The item's text is all in ${language}`;
  // With neither row the item is dropped, which its own kind's rows say.
  if (language === DEFAULT_LOCALE || !en) {
    return own ? { ...base, label, status: "pass" } : undefined;
  }
  const borrowed = Object.keys(en).filter(
    (field) =>
      !NOT_TEXT.has(field) && filled(en[field]) && !filled(own?.[field]),
  );
  if (borrowed.length === 0) return { ...base, label, status: "pass" };
  return {
    ...base,
    label,
    status: "fail",
    reason: own
      ? `The ${language} text lacks ${borrowed.join(", ")}, so the player shows those in English beside the ${language} text.`
      : `The item has no ${language} text, so the player shows it in English.`,
    fix: `In Studio, add the ${language} text for ${borrowed.join(", ")} and publish again.`,
    evidence: [`${file}: ${language} lacks ${borrowed.join(", ")}`],
  };
}

function namedAcrossFiles(
  input: GroupInputBase,
): { item: Rec; file: string } | undefined {
  const found = ITEM_FILES.flatMap((file) => {
    const { item } = namedItem(input, file);
    return item && isRec(item) ? [{ item, file }] : [];
  });
  if (found.length === 1) return found[0];
  // "Create a lead" names the workflow, not the launcher "Start: Create a lead".
  const wanted = input.query?.trim().toLowerCase();
  const exact = found.filter(
    ({ item }) =>
      text(item.sourceId)?.toLowerCase() === wanted ||
      text(item.id)?.toLowerCase() === wanted ||
      namesOf(item).some((n) => n.trim().toLowerCase() === wanted),
  );
  return exact.length === 1 ? exact[0] : undefined;
}

/** @internal */
export function runLocale5x(input: LocaleGroupInput): GroupOutput {
  if (!input.symptoms.includes("S-LOCALE")) return { rows: [], causes: [] };
  const decided = widgetLanguage5x(input.evidence, input.page);
  const out: Finding[] = [];
  const language = languageFinding(decided);
  if (language) out.push(language);
  const named = namedAcrossFiles(input);
  const mix =
    named && decided.code
      ? mixFinding(named.item, decided.code, named.file)
      : undefined;
  if (mix) out.push(mix);
  return collect(V, out);
}

export const locale5x: CheckGroupPack<LocaleGroupInput> = {
  id: "locale-5x",
  version: V,
  groups: ["Item"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "5.x" && symptom === "S-LOCALE"
      ? ["application-locales.json", ...ITEM_FILES]
      : [],
  run: runLocale5x,
};
