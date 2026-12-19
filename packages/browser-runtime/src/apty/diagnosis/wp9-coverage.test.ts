import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (rel: string) =>
  readFileSync(new URL(rel, import.meta.url), "utf8");

interface Condition {
  id: string;
  version: string;
  aliases: string[];
  ruleIds: string[];
}

const manifest = JSON.parse(
  read("../../../../../docs/development/coverage-manifest.json"),
) as {
  phases: Record<string, string[]>;
  conditions: Condition[];
};
const sources = [
  "load-4x.ts",
  "flow-4x.ts",
  "frames-4x.ts",
  "start-page-4x.ts",
  "shadow-4x.ts",
  "step-watch-4x.ts",
]
  .map((f) => read(`./${f}`))
  .join("\n");

/** WP9's scope: the Phase 1 4.x load, widget, flow and frame conditions (scripts and platform are WP16 and WP17). */
const wp9 =
  manifest.phases["1"]?.filter((id) => /^(P4|F4|G4|R4)-/.test(id)) ?? [];

describe("WP9 coverage: each Phase 1 4.x flow condition has a rule the groups implement", () => {
  it.each(wp9)("%s", (id) => {
    const entry = manifest.conditions.find(
      (c) => c.id === id || c.aliases.includes(id),
    );
    expect(entry?.version).toBe("4.x");
    expect(entry?.ruleIds.length).toBeGreaterThan(0);
    for (const rule of entry?.ruleIds ?? []) {
      const own = /^(LD4|FL4|AT4|FR4)-(.+)$/.exec(rule);
      if (own) expect(sources).toContain(`"${own[2]}"`);
    }
  });
});
