import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), "utf8");

interface Condition {
  id: string;
  ruleIds: string[];
}

const manifest = JSON.parse(
  read("../../../../../docs/development/coverage-manifest.json"),
) as { phases: Record<string, string[]>; conditions: Condition[] };

/** The Phase 3 groups written so far, and the conditions each maps. */
const GROUPS: Array<{ file: string; family: string; ids: RegExp }> = [
  { file: "announcement-5x.ts", family: "AN5", ids: /^A5-\d+$/ },
  { file: "checklist-5x.ts", family: "CL5", ids: /^(C5-0[45]|C-13|W5-72)$/ },
  { file: "kc-5x.ts", family: "KC5", ids: /^(K5-0[1-6]|C-19)$/ },
  {
    file: "widget-list-5x.ts",
    family: "WL5",
    ids: /^(K5-(07|08|09|10|11)|C-22)$/,
  },
  { file: "locale-5x.ts", family: "LO5", ids: /^G5-1[34]$/ },
  { file: "user-history-5x.ts", family: "UH5", ids: /^C-(11|20)$/ },
  { file: "user-history-4x.ts", family: "UH4", ids: /^U4-0[1-4]$/ },
  { file: "announcement-4x.ts", family: "AN4", ids: /^A4-\d+$/ },
  { file: "kc-4x.ts", family: "KC4", ids: /^(K4-0[1-8]|D-(29|30|31))$/ },
  { file: "onboarding-4x.ts", family: "ON4", ids: /^O4-0[1-6]$/ },
  { file: "locale-4x.ts", family: "LO4", ids: /^(G4-05|D-28|D-39)$/ },
  { file: "activities-4x.ts", family: "AC4", ids: /^D-36$/ },
  { file: "theme-rows.ts", family: "TH4", ids: /^D-(11|40)$/ },
  { file: "theme-rows.ts", family: "TH5", ids: /^C-21$/ },
];

describe("Phase 3 coverage: each condition a group covers has a rule in its source", () => {
  for (const group of GROUPS) {
    const source = read(`./${group.file}`);
    const ids = (manifest.phases["3"] ?? []).filter((id) => group.ids.test(id));
    it.each(ids)(`${group.family}: %s`, (id) => {
      const entry = manifest.conditions.find((c) => c.id === id);
      expect(entry?.ruleIds.length).toBeGreaterThan(0);
      for (const rule of entry?.ruleIds ?? []) {
        if (rule.startsWith(`${group.family}-`)) {
          expect(source).toContain(rule.slice(group.family.length + 1));
        }
      }
    });
  }
});
