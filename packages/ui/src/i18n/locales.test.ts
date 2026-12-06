import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTranslationFunction, isValidLanguage, LANGUAGES } from "./index";

/** Every dotted path to a value, with the value. */
function leaves(
  value: unknown,
  prefix = "",
  out = new Map<string, unknown>(),
): Map<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      leaves(child, prefix ? `${prefix}.${key}` : key, out);
    }
  } else {
    out.set(prefix, value);
  }
  return out;
}

const placeholders = (text: unknown) =>
  [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

// Vitest runs from the package root; jsdom gives import.meta.url no file path.
const dir = join(process.cwd(), "src/i18n/locales");
const files = readdirSync(dir).filter((name) => name.endsWith(".json"));
const read = (name: string) =>
  leaves(JSON.parse(readFileSync(join(dir, name), "utf8")));
const en = read("en.json");

describe("locales (owner C13: a locale file is all a language needs)", () => {
  it("offers exactly the languages that have a file, English among them", () => {
    expect([...LANGUAGES]).toEqual(
      files.map((name) => name.replace(/\.json$/, "")).sort(),
    );
    expect(LANGUAGES).toContain("en");
  });

  it("ships English only (owner U-5)", () => {
    expect(files).toEqual(["en.json"]);
  });

  it.each(
    files,
  )("%s has every English key, each a non-empty string with English's {placeholders}", (name) => {
    const locale = read(name);
    expect([...locale.keys()].sort()).toEqual([...en.keys()].sort());
    for (const [key, value] of locale) {
      expect(typeof value, key).toBe("string");
      expect(String(value).trim(), key).not.toBe("");
      expect(placeholders(value), key).toEqual(placeholders(en.get(key)));
    }
  });

  it("translates through a language's file, and treats any other name as no language", () => {
    expect(createTranslationFunction("en")("settings.language")).toBe(
      en.get("settings.language"),
    );
    expect(isValidLanguage("en")).toBe(true);
    for (const value of ["zh", "toString", "", undefined]) {
      expect(isValidLanguage(value)).toBe(false);
    }
  });
});
