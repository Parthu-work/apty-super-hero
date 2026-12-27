/**
 * The 4.x language rows (Phase 3, LO4) for S-LOCALE. The player picks its
 * locale by G4-04's order (the load group's LD4-G4-04 row); the picker in
 * the widget's settings lists only locales with `showInPlayer`
 * (`locales.selectors.ts:7-12`; `change-language.component.tsx:155-160`).
 * Paths are under apty-assist `player3.0/src/` at `bbb4cbc`.
 */
import type { AptyVersion, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupOutput,
} from "./check-group.js";
import type { Tool4xInput } from "./item-gates-4x.js";
import { jsonOf, type Rec, records, text } from "./pack-kit.js";
import { pickLocale4x } from "./page-facts-4x.js";
import {
  flagsUnread4x,
  type Publishing4x,
  publishing4x,
} from "./publishing-4x.js";
import type { RuleId } from "./types.js";
import { flagOn } from "./widget-not-visible-4x.js";

const V: AptyVersion = "4.x";

/** @internal */
export type Locale4xInput = Tool4xInput;

const base = (subject: string) => ({
  ruleId: "LO4-G4-05" as RuleId,
  condition: "G4-05",
  group: "Item" as const,
  subject,
});

const nameOf = (l: Rec) => text(l.name) ?? text(l.code) ?? String(l.id);

/** The language the case names, by code, alias or name. */
function namedLocale(
  locales: Rec[],
  query: string | undefined,
): Rec | undefined {
  const q = query?.trim().toLowerCase();
  if (!q) return undefined;
  const found = locales.filter(
    (l) =>
      text(l.code)?.toLowerCase() === q ||
      text(l.name)?.toLowerCase() === q ||
      (Array.isArray(l.aliasCodes) &&
        l.aliasCodes.some((a) => String(a).toLowerCase() === q)),
  );
  return found.length === 1 ? found[0] : undefined;
}

/**
 * D-39 and D-28 as the language reads them: with DetectLocaleOnDomChange
 * the language is detected again after every page change
 * (`locales.effects.ts:150-157`; `feature-flag.selector.ts:32-34`); with
 * publishing off, a language change reloads knowledge content and
 * onboarding from Apty's legacy API, not the published files
 * (`resolver.effects.ts:177-204`).
 */
function switchFindings(input: Locale4xInput): Finding[] {
  const flags = jsonOf(input.evidence, "feature-flag.json");
  return [
    {
      ruleId: "LO4-D-39" as RuleId,
      condition: "D-39",
      group: "Platform",
      subject: "detect-locale",
      label: flagOn(flags, "detectLocaleOnDomChange")
        ? "The language is detected again after every page change"
        : "The language is detected once per page load",
      status: "info",
      ...(flagOn(flags, "detectLocaleOnDomChange")
        ? {
            reason:
              "With DetectLocaleOnDomChange the 4.x player reads the page's language again after each change, so a page that changes its language switches Apty's too.",
          }
        : {}),
    },
    ...legacyFindings(publishing4x(input.evidence)),
  ];
}

function legacyFindings(publishing: Publishing4x): Finding[] {
  if (publishing === "on") return [];
  const base = {
    ruleId: "LO4-D-28" as RuleId,
    condition: "D-28",
    group: "Platform" as const,
    subject: "legacy-api",
  };
  return [
    publishing === "off"
      ? {
          ...base,
          label:
            "After a language change, content comes from Apty's legacy API",
          status: "info",
          reason:
            "Publishing is off: when the user changes the language, the 4.x player reloads knowledge content, onboarding tasks and keywords from Apty's legacy API instead of the published files, so the file checks here describe the page only until then.",
        }
      : {
          ...base,
          label:
            "After a language change, content may come from Apty's legacy API",
          status: "unknown",
          reason: `${flagsUnread4x("the published files")} With publishing off, a language change reloads knowledge content, onboarding tasks and keywords from Apty's legacy API.`,
        },
  ];
}

/** @internal */
export function runLocale4x(input: Locale4xInput): GroupOutput {
  if (!input.symptoms.includes("S-LOCALE")) return { rows: [], causes: [] };
  const langs = jsonOf(input.evidence, "langs.json");
  const locales = records(langs);
  if (locales.length === 0) return collect(V, switchFindings(input));
  const listed = locales.filter((l) => l.showInPlayer === true);
  const out: Finding[] = [
    {
      ...base("picker"),
      label:
        listed.length === 0
          ? "The language picker lists no language"
          : `The language picker lists ${listed.map(nameOf).join(", ")}`,
      ...(listed.length === 0
        ? {
            status: "unknown" as const,
            candidate: true,
            fix: "In Admin, mark the application's languages Show in player, rebuild and reload.",
          }
        : { status: "info" as const }),
      reason:
        "The widget's language picker lists only the locales marked Show in player.",
    },
  ];
  const current = pickLocale4x(
    langs,
    jsonOf(input.evidence, "app-data.json"),
    input.page,
  );
  const used = current
    ? locales.find((l) => String(l.id) === current.id)
    : undefined;
  if (used && used.showInPlayer !== true) {
    out.push({
      ...base(`current:${String(used.id)}`),
      label: `The language in use, ${nameOf(used)}, is not in the picker`,
      status: "info",
      reason:
        "The player chose it without the picker; once the user picks another language, they cannot pick this one again.",
    });
  }
  const wanted = namedLocale(locales, input.page.language ?? input.query);
  if (wanted) {
    const name = nameOf(wanted);
    out.push(
      wanted.showInPlayer === true
        ? {
            ...base(`wanted:${String(wanted.id)}`),
            label: `${name} is in the language picker`,
            status: "pass",
          }
        : {
            ...base(`wanted:${String(wanted.id)}`),
            label: `${name} is in the language picker`,
            status: "fail",
            reason: `${name} is a language of this application but is not marked Show in player, so the picker does not list it.`,
            fix: `In 4.x Admin, mark ${name} Show in player, publish and reload.`,
            evidence: [
              `langs.json: ${text(wanted.code) ?? String(wanted.id)} showInPlayer not set`,
            ],
          },
    );
  }
  out.push(...switchFindings(input));
  return collect(V, out);
}

export const language4x: CheckGroupPack<Locale4xInput> = {
  id: "locale-4x",
  version: V,
  groups: ["Item", "Platform"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "4.x" && symptom === "S-LOCALE"
      ? ["langs.json", "app-data.json", "feature-flag.json"]
      : [],
  run: runLocale4x,
};
