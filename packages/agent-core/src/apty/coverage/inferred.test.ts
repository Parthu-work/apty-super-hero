import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  INFERRED_CONDITIONS,
  isInferredFinding,
  PARTLY_INFERRED_CONDITIONS,
} from "./inferred.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const manifest = JSON.parse(
  readFileSync(
    join(here, "../../../../../docs/development/coverage-manifest.json"),
    "utf8",
  ),
) as { conditions: Array<{ id: string; status: string }> };

describe("inferred → candidate, in one place (owner Q5)", () => {
  it("lists every condition the coverage manifest marks inferred, once, and no other", () => {
    const inferred = manifest.conditions
      .filter((c) => c.status === "inferred")
      .map((c) => c.id)
      .sort();
    const listed = [...INFERRED_CONDITIONS, ...PARTLY_INFERRED_CONDITIONS];
    expect(listed.sort()).toEqual(inferred);
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("makes a whole inferred condition a candidate, and only the marked part of a partly inferred one", () => {
    expect(isInferredFinding("D-22")).toBe(true);
    expect(isInferredFinding("SCR-14/4x")).toBe(false);
    expect(isInferredFinding("SCR-14/4x", true)).toBe(true);
    expect(isInferredFinding("SCR-09/4x")).toBe(false);
    expect(isInferredFinding(undefined)).toBe(false);
  });
});
