import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { evidenceFrom } from "./diagnosis-test-utils";
import { language4x, runLocale4x } from "./locale-4x";
import type { Rec } from "./pack-kit";

const LANGS: Rec[] = [
  { id: 1, code: "en", name: "English", showInPlayer: true, aliasCodes: [] },
  { id: 2, code: "fr", name: "French", aliasCodes: ["fr-ca"] },
  { id: 3, code: "de", name: "German", showInPlayer: true, aliasCodes: [] },
];

function run(query?: string, defaultId = 1, langs: Rec[] = LANGS): GroupOutput {
  return runLocale4x({
    evidence: evidenceFrom({
      "langs.json": langs,
      "app-data.json": { playerDefaultLocaleId: defaultId },
    }),
    symptoms: ["S-LOCALE"],
    ...(query ? { query } : {}),
    page: { storedLocale: "" },
    now: 0,
  });
}

const row = (out: GroupOutput, subject: string) =>
  out.rows.find((r) => r.id.endsWith(`:${subject}`));

describe("4.x language rows (LO4)", () => {
  it("reads langs.json for S-LOCALE on 4.x only", () => {
    expect(language4x.files("4.x", "S-LOCALE")).toContain("langs.json");
    expect(language4x.files("5.x", "S-LOCALE")).toEqual([]);
    expect(language4x.files("4.x", "S-KC")).toEqual([]);
  });

  it("G4-05: the picker lists only locales shown in the player", () => {
    expect(row(run(), "picker")?.label).toBe(
      "The language picker lists English, German",
    );
    expect(row(run(undefined, 1, []), "picker")).toBeUndefined();
    const hidden = LANGS.map((l) => ({ ...l, showInPlayer: false }));
    expect(run(undefined, 1, hidden).causes).toMatchObject([
      { ruleId: "LO4-G4-05", kind: "candidate" },
    ]);
  });

  it("G4-05: a language the case names that the picker lacks fails; one it lists passes", () => {
    expect(row(run("French"), "wanted:2")?.status).toBe("fail");
    expect(row(run("fr-CA"), "wanted:2")?.status).toBe("fail");
    expect(row(run("de"), "wanted:3")?.status).toBe("pass");
    expect(
      run("Klingon")
        .rows.filter((r) => r.ruleId === "LO4-G4-05")
        .map((r) => r.id),
    ).toEqual(["4.x:LO4-G4-05:picker"]);
  });

  it("G4-05: the language in use, when the picker lacks it, cannot be picked again", () => {
    expect(row(run(undefined, 2), "current:2")?.status).toBe("info");
    expect(row(run(undefined, 1), "current:1")).toBeUndefined();
  });
});

describe("4.x language rows for the reused D-39 and D-28 (LO4)", () => {
  const runFlags = (flags: Rec, langs: Rec[] = LANGS) =>
    runLocale4x({
      evidence: evidenceFrom({
        "langs.json": langs,
        "app-data.json": { playerDefaultLocaleId: 1 },
        "feature-flag.json": flags,
      }),
      symptoms: ["S-LOCALE"],
      page: { storedLocale: "" },
      now: 0,
    });

  it("D-39: with DetectLocaleOnDomChange the language follows every page change", () => {
    expect(
      row(
        runFlags({ detectLocaleOnDomChange: { status: true } }),
        "detect-locale",
      )?.label,
    ).toBe("The language is detected again after every page change");
    expect(row(runFlags({}), "detect-locale")?.label).toBe(
      "The language is detected once per page load",
    );
  });

  it("D-28: with publishing off, a language change reloads content from the legacy API", () => {
    expect(row(runFlags({}), "legacy-api")?.status).toBe("info");
    expect(
      row(runFlags({ publishingSystem: { status: true } }), "legacy-api"),
    ).toBeUndefined();
    expect(row(runFlags({}, []), "legacy-api")?.status).toBe("info");
  });
});
