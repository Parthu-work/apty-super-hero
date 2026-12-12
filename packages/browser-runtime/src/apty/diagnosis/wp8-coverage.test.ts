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
const sources = ["workflow-5x.ts", "autotrigger-5x.ts", "steps-5x.ts"]
  .map((f) => read(`./${f}`))
  .join("\n");

/** WP8's scope: the Phase 1 5.x workflow, widget, load and history conditions (scripts and platform are WP16 and WP17). */
const wp8 =
  manifest.phases["1"]?.filter((id) => /^(W5|G5|P5|K5|C5)-/.test(id)) ?? [];

describe("WP8 coverage: each Phase 1 5.x workflow condition has a rule", () => {
  it.each(wp8)("%s", (id) => {
    const entry = manifest.conditions.find(
      (c) => c.id === id || c.aliases.includes(id),
    );
    expect(entry?.version).toBe("5.x");
    expect(entry?.ruleIds.length).toBeGreaterThan(0);
    for (const rule of entry?.ruleIds ?? []) {
      const own = /^(LD5|LC5|ST5|LI5|UH5|AT5|WNV)-(W5|G5|P5|K5)-(\d+)$/.exec(
        rule,
      );
      if (own) expect(sources).toContain(`"${own[2]}-${own[3]}"`);
    }
  });
});
