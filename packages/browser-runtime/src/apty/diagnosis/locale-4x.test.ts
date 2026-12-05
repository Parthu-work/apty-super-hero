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
  });

  it("G4-05: a language the case names that the picker lacks fails; one it lists passes", () => {
    expect(row(run("French"), "wanted:2")?.status).toBe("fail");
    expect(row(run("fr-CA"), "wanted:2")?.status).toBe("fail");
    expect(row(run("de"), "wanted:3")?.status).toBe("pass");
    expect(run("Klingon").rows.map((r) => r.id)).toEqual([
      "4.x:LO4-G4-05:picker",
    ]);
  });

  it("G4-05: the language in use, when the picker lacks it, cannot be picked again", () => {
    expect(row(run(undefined, 2), "current:2")?.status).toBe("info");
    expect(row(run(undefined, 1), "current:1")).toBeUndefined();
  });
});
