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
import type { RuleId } from "./types.js";

const V: AptyVersion = "4.x";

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

/** @internal */
export function runLocale4x(input: Locale4xInput): GroupOutput {
  if (!input.symptoms.includes("S-LOCALE")) return { rows: [], causes: [] };
  const langs = jsonOf(input.evidence, "langs.json");
  const locales = records(langs);
  if (locales.length === 0) return { rows: [], causes: [] };
  const listed = locales.filter((l) => l.showInPlayer === true);
  const out: Finding[] = [
    {
      ...base("picker"),
      label:
        listed.length === 0
          ? "The language picker lists no language"
          : `The language picker lists ${listed.map(nameOf).join(", ")}`,
      status: "info",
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
  const wanted = namedLocale(locales, input.query);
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
  return collect(V, out);
}

export const language4x: CheckGroupPack<Locale4xInput> = {
  id: "locale-4x",
  version: V,
  groups: ["Item"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "4.x" && symptom === "S-LOCALE"
      ? ["langs.json", "app-data.json"]
      : [],
  run: runLocale4x,
};
