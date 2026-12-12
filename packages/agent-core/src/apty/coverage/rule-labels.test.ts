import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { RULE_LABELS } from "./rule-labels.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const manifest = JSON.parse(
  readFileSync(
    join(here, "../../../../../docs/development/coverage-manifest.json"),
    "utf8",
  ),
) as { conditions: Array<{ ruleIds: string[] }> };

describe("RULE_LABELS (owner C9-1)", () => {
  it("names every rule the coverage manifest maps", () => {
    const missing = [
      ...new Set(manifest.conditions.flatMap((c) => c.ruleIds)),
    ].filter((ruleId) => !RULE_LABELS[ruleId]);
    expect(missing).toEqual([]);
  });

  it("holds no slot for a name: no quotes, ellipsis, template or data number", () => {
    const bad = Object.entries(RULE_LABELS).filter(
      ([, label]) =>
        label.length > 70 ||
        /["“”'‘’…]|\$\{|\.$/.test(label.replace(/(\w)'(\w)/g, "$1$2")) ||
        /\d/.test(label.replace(/[45]\.x|[\w-]+\.json/g, "")),
    );
    expect(bad).toEqual([]);
  });

  it("is not a bare rule ID", () => {
    const bare = Object.entries(RULE_LABELS).filter(
      ([ruleId, label]) => label.includes(ruleId) || /^Rule [A-Z0-9]/.test(label),
    );
    expect(bare).toEqual([]);
  });
});
