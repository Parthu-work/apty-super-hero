import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Chrome parses `storage.managed_schema` with its policy-schema parser, not
 * a JSON Schema validator: an unknown keyword, or `additionalProperties`
 * given as a boolean, rejects the whole extension at load (its service
 * worker never starts). Keep the schema to the keywords Chrome's parser
 * reads, with sub-schemas as objects.
 */
const KEYWORDS = new Set([
  "type",
  "title",
  "description",
  "properties",
  "patternProperties",
  "additionalProperties",
  "items",
  "enum",
  "minimum",
  "maximum",
  "pattern",
  "id",
  "$ref",
]);

function problems(node: unknown, path: string): string[] {
  if (typeof node !== "object" || node === null || Array.isArray(node)) {
    return [`${path}: not a schema object`];
  }
  return Object.entries(node).flatMap(([key, value]) => {
    const at = `${path}.${key}`;
    if (!KEYWORDS.has(key)) return [`${at}: not a keyword Chrome reads`];
    if (key === "properties" || key === "patternProperties") {
      return Object.entries(value as Record<string, unknown>).flatMap(
        ([name, child]) => problems(child, `${at}.${name}`),
      );
    }
    if (key === "items" || key === "additionalProperties") {
      return problems(value, at);
    }
    return [];
  });
}

describe("managed-schema.json", () => {
  it("uses only what Chrome's policy-schema parser accepts", () => {
    const schema = JSON.parse(
      readFileSync(resolve(__dirname, "../../managed-schema.json"), "utf8"),
    );
    expect(problems(schema, "schema")).toEqual([]);
  });
});
