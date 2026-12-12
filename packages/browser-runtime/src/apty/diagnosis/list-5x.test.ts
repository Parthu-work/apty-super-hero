import { describe, expect, it } from "vitest";
import { defaultLanguage, listGroup5x, localeField } from "./list-5x.js";
import type { ClientEvidence, LoadedFile } from "./types.js";

const evidence = (...files: LoadedFile[]): ClientEvidence => ({
  connection: { ok: true },
  observedNames: [],
  files: Object.fromEntries(files.map((f) => [f.name, f])),
});
const locales = (rows: unknown[]): LoadedFile => ({
  name: "application-locales.json",
  status: "ok",
  json: rows,
});

describe("localeField", () => {
  it("takes the language's row, else English, and reads only whitespace as blank, as the player's hasValue does", () => {
    const rows = [
      { locale: "fr", name: "Créer" },
      { locale: "en", name: "Create" },
      { locale: "de", name: "  " },
    ];
    expect(localeField(rows, "fr", "name")).toBe("Créer");
    expect(localeField(rows, "de", "name")).toBe("Create");
    // The player trims; it does not strip markup, so "<p> </p>" is a value.
    expect(
      localeField(
        [{ locale: "fr", successMessage: "<p> </p>" }],
        "fr",
        "successMessage",
      ),
    ).toBe("<p> </p>");
    expect(
      localeField(
        [{ locale: "fr", successMessage: " \n\t" }],
        "fr",
        "successMessage",
      ),
    ).toBeUndefined();
  });
});

describe("defaultLanguage", () => {
  it("is the enabled default, else the first enabled", () => {
    expect(
      defaultLanguage(
        evidence(
          locales([
            { localeCode: "fr", enabled: true },
            { localeCode: "de", enabled: true, isDefault: true },
          ]),
        ),
      ),
    ).toBe("de");
    expect(
      defaultLanguage(evidence(locales([{ localeCode: "es", enabled: true }]))),
    ).toBe("es");
    expect(defaultLanguage(evidence())).toBeUndefined();
  });
});

describe("listGroup5x", () => {
  const workflow = {
    sourceId: "src-1",
    locales: [{ locale: "fr", name: "Créer un prospect" }],
  };

  it("names a workflow with no name in the language or English as dropped there", () => {
    const group = listGroup5x(
      evidence(locales([{ localeCode: "de", enabled: true, isDefault: true }])),
      workflow,
      "Créer un prospect",
    );
    expect(group.causes).toMatchObject([
      { ruleId: "LI5-01", params: { language: "de" } },
    ]);
    expect(
      listGroup5x(evidence(), workflow, "Créer un prospect", "fr").causes,
    ).toEqual([]);
  });

  it("leaves a workflow with no name at all to CNV-04", () => {
    expect(
      listGroup5x(evidence(), { sourceId: "s", locales: [] }, "(unnamed)", "de")
        .causes,
    ).toEqual([]);
  });

  it("says when a label holds it instead of the main list", () => {
    const group = listGroup5x(
      evidence({
        name: "labels.json",
        status: "ok",
        json: [{ name: "Sales", workflows: ["src-1"] }],
      }),
      workflow,
      "Créer un prospect",
      "fr",
    );
    expect(group.gates).toMatchObject([
      { id: "list-label", status: "info", params: { labels: "Sales" } },
    ]);
  });
});
