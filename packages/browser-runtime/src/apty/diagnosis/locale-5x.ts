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
  const enabled = enabledLocales(evidence);
  const codes = enabled.flatMap((r) => text(r.localeCode) ?? []);
  if (codes.length === 0) return { how: "none" };
  if (codes.length === 1) return { code: codes[0], how: "only" };
  const preferred = text(enabled.find((r) => r.isDefault === true)?.localeCode);
  if (preferred) return { likely: preferred, how: "default" };
  const host = page.htmlLang?.split("-")[0];
  if (host && codes.includes(host)) return { likely: host, how: "html" };
  return { likely: codes[0], how: "first" };
}

function enabledLocales(evidence: ClientEvidence): Rec[] {
  const file = fileOf(evidence, "application-locales.json");
  return file.status === "ok"
    ? records(file.json).filter((r) => r.enabled === true)
    : [];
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

/**
 * G5-23: the player reads `<html lang>` only after the user's stored choice
 * and the default language, and only the part before "-", untrimmed
 * (`locale/locale.service.ts:30-54`), so a page in another enabled language
 * can still show the widget in the default one.
 */
function pageLanguageFinding(
  evidence: ClientEvidence,
  page: LocalePage5x,
  decided: WidgetLanguage,
): Finding | undefined {
  const html = page.htmlLang;
  const widget = decided.code ?? decided.likely;
  if (!html?.trim() || !widget || decided.how === "named") return undefined;
  const host = html.split("-")[0] ?? html;
  const base = row("LO5-G5-23", "G5-23", "Item", "page-language");
  if (host === widget) {
    return decided.code
      ? {
          ...base,
          label: `The widget's language matches the page's (${widget})`,
          status: "pass",
        }
      : {
          ...base,
          label: `The page is in ${html}; the widget starts in ${widget} unless the user picked another`,
          status: "info",
        };
  }
  const codes = enabledLocales(evidence).flatMap(
    (r) => text(r.localeCode) ?? [],
  );
  const label = `The page is in ${html}; the widget ${decided.code ? "shows" : "starts in"} ${widget}`;
  const evidenceLines = [
    `<html lang> = ${html}; enabled languages ${codes.join(", ")}`,
  ];
  const pick = `Ask the user to pick ${codes.includes(host) ? host : html} in the widget's language menu: the player keeps that choice.`;
  if (decided.how === "default" && codes.includes(host)) {
    return {
      ...base,
      label,
      status: "unknown",
      candidate: true,
      reason: `The 5.x player takes the application's default language (${widget}) before the page's own language, so the widget starts in ${widget} although ${host} is enabled. It follows the page's language only when no enabled language is the default.`,
      fix: pick,
      evidence: evidenceLines,
    };
  }
  if (!codes.includes(host) && codes.includes(html)) {
    return {
      ...base,
      label,
      status: "unknown",
      candidate: true,
      reason: `The player compares only the part of the page's language before "-" (${host}) with the enabled languages, so the enabled ${html} never matches it; the widget ${decided.code ? "shows" : "starts in"} ${widget}, ${HOW[decided.how]}.`,
      fix: pick,
      evidence: evidenceLines,
    };
  }
  return {
    ...base,
    label,
    status: "unknown",
    candidate: true,
    fix: `In Admin, enable ${host} as a language of the application, translate and publish the content, then reload.`,
    reason: `${host} is not an enabled language of the application, so the widget ${decided.code ? "shows" : "starts in"} ${widget}, ${HOW[decided.how]}.`,
    evidence: evidenceLines,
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

/** The list's checks that drop a 5.x workflow for missing text (`mappers/workflow.mapper.ts:38-43`, `cdn/cdn.service.ts:408`, both @719b998). */
function dropsWorkflow(item: Rec, missing: readonly string[]): boolean {
  return (
    missing.includes("name") ||
    (item.enableSuccess === true && missing.includes("successMessage")) ||
    (item.enableFeedback === true && missing.includes("feedbackMessage"))
  );
}

/**
 * G5-24: a field the reader's row lacks falls back to English only, never
 * to the application's default language (`DEFAULT_LOCALE = 'en'`,
 * `shared/core/src/constants.ts:5`; `locale-fallback.ts:18-33`). G5-14
 * covers what English fills; this names what neither row has while the
 * default language's row does.
 */
function defaultGapFinding(
  item: Rec,
  language: string,
  preferred: string | undefined,
  file: string,
): Finding | undefined {
  if (!preferred || preferred === DEFAULT_LOCALE || preferred === language) {
    return undefined;
  }
  const rows = records(item.locales);
  const own = rows.find((r) => r.locale === language);
  const en = rows.find((r) => r.locale === DEFAULT_LOCALE);
  const fallback = rows.find((r) => r.locale === preferred);
  if (!fallback) return undefined;
  const missing = Object.keys(fallback).filter(
    (field) =>
      !NOT_TEXT.has(field) &&
      filled(fallback[field]) &&
      !filled(own?.[field]) &&
      !filled(en?.[field]),
  );
  if (missing.length === 0) return undefined;
  const fields = missing.join(", ");
  const subject = text(item.sourceId) ?? labelOf(item);
  const dropped = file === "workflow.json" && dropsWorkflow(item, missing);
  return {
    ...row("LO5-G5-24", "G5-24", "Item", subject),
    label: `Missing ${language} text is not taken from ${preferred}`,
    status: "fail",
    reason: `The ${language} text lacks ${fields}. The player falls back only to English, never to the application's default language ${preferred}, and ${en ? "the English text lacks them too" : "the item has no English text"}, so it has no text for ${fields} although ${preferred} has it.${dropped ? ` The widget list leaves this workflow out in ${language}.` : ""}`,
    fix: `In Studio, add the ${language} or English text for ${fields} and publish again.`,
    evidence: [
      `${file}: ${language} and en lack ${fields}; ${preferred} has them`,
    ],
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
  const page = pageLanguageFinding(input.evidence, input.page, decided);
  if (page) out.push(page);
  const named = namedAcrossFiles(input);
  if (named && decided.code) {
    const mix = mixFinding(named.item, decided.code, named.file);
    if (mix) out.push(mix);
    const preferred = text(
      enabledLocales(input.evidence).find((r) => r.isDefault === true)
        ?.localeCode,
    );
    const gap = defaultGapFinding(
      named.item,
      decided.code,
      preferred,
      named.file,
    );
    if (gap) out.push(gap);
  }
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
