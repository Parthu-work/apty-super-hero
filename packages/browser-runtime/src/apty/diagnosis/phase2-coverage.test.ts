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

/** The Phase 2 groups written so far, and the conditions each maps. */
const GROUPS: Array<{ file: string; family: string; ids: RegExp }> = [
  { file: "tooltip-5x.ts", family: "TP5", ids: /^(T5-\d+|TI5-01)$/ },
  { file: "launcher-5x.ts", family: "LN5", ids: /^L5-\d+$/ },
  { file: "validation-5x.ts", family: "VD5", ids: /^V5-\d+$/ },
  { file: "tooltip-4x.ts", family: "TP4", ids: /^T4-\d+$/ },
  { file: "launcher-4x.ts", family: "LN4", ids: /^L4-\d+$/ },
  { file: "validation-4x.ts", family: "VD4", ids: /^(V4-\d+|D-12)$/ },
];

describe("Phase 2 coverage: each condition a group covers has a rule in its source", () => {
  for (const group of GROUPS) {
    const source = read(`./${group.file}`);
    const ids = (manifest.phases["2"] ?? []).filter((id) => group.ids.test(id));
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
