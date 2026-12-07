import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

interface Condition {
  id: string;
  ruleIds: string[];
}

const here = fileURLToPath(new URL(".", import.meta.url));
const manifest = JSON.parse(
  readFileSync(
    join(here, "../../../../../docs/development/coverage-manifest.json"),
    "utf8",
  ),
) as { conditions: Condition[] };

function sourcesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourcesUnder(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")
      ? [readFileSync(path, "utf8")]
      : [];
  });
}
/** The Scripts group's rule IDs come from agent-core's static script verdicts. */
const sources = [
  ...sourcesUnder(join(here, "..")),
  ...sourcesUnder(join(here, "../../../../agent-core/src/apty/scripts")),
].join("\n");

/** Block B of the Phase 1 completion: the conditions mapped so far. */
const BLOCK_B = [
  "C-14",
  "C-15",
  "D-32",
  "D-33",
  "D-15",
  "C-10",
  "C-17",
  "D-34",
  "D-35",
  "C-16",
  "SCR-13/4x",
  "SCR-06/4x",
  "SCR-14/5x",
  "SCR-11/4x",
  "SCR-07/5x",
  "SCR-15/5x",
  "SCR-16/4x",
  "SCR-17/4x",
  "SCR-20/4x",
  "SCR-21/4x",
  "SCR-08/4x",
  "SCR-08/5x",
  "SCR-09/4x",
  "SCR-09/5x",
  "SCR-22/5x",
  "C-6",
  "C-7",
  "C-18",
  "D-02",
  "D-03",
  "D-05",
  "D-07",
  "D-08",
  "D-10",
  "D-13",
  "D-14",
  "D-29",
  "D-38",
  "D-17",
  "D-18",
  "D-19",
  "D-20",
  "D-21",
  "D-22",
  "D-23",
  "D-24",
  "D-25",
  "D-26",
  "D-27",
  "D-04",
  "D-06",
  "D-09",
  "D-30",
  "D-31",
  "D-37",
  "D-39",
];

/** A 4.x rule ID built as `<group>-${condition}` names its condition in the source. */
const implemented = (rule: string) => {
  if (sources.includes(`"${rule}"`)) return true;
  const own = /^(LD4|FL4|AT4|FR4)-(.+)$/.exec(rule);
  return own ? sources.includes(`"${own[2]}"`) : false;
};

describe("Block B coverage: each mapped condition names rules the runtime implements", () => {
  it.each(BLOCK_B)("%s", (id) => {
    const entry = manifest.conditions.find((c) => c.id === id);
    expect(entry?.ruleIds.length).toBeGreaterThan(0);
    for (const rule of entry?.ruleIds ?? []) {
      expect(implemented(rule), rule).toBe(true);
    }
  });
});
