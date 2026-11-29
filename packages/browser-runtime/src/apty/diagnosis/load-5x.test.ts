import { describe, expect, it } from "vitest";
import { loadGroup5x } from "./load-5x.js";
import type { ClientEvidence, LoadedFile } from "./types.js";

const file = (
  name: string,
  json: unknown,
  over: Partial<LoadedFile> = {},
): LoadedFile => ({
  name,
  status: "ok",
  json,
  ...over,
});
const missing = (name: string): LoadedFile => ({
  name,
  status: "http_error",
  httpStatus: 404,
});
const evidence = (...files: LoadedFile[]): ClientEvidence => ({
  connection: { ok: true },
  observedNames: [],
  files: Object.fromEntries(files.map((f) => [f.name, f])),
});
const APP = file("app-data.json", { properties: { defaultThemeId: "th-1" } });

describe("loadGroup5x", () => {
  it("names an unpublished app-data.json as the reason nothing shows", () => {
    const group = loadGroup5x(evidence(missing("app-data.json")));
    expect(group.causes.map((c) => c.ruleId)).toEqual(["LD5-01"]);
    expect(group.causes[0]?.summary).toMatch(/No application found/);
  });

  it("stops on no enabled language, or no languages file, as the player does", () => {
    const none = loadGroup5x(
      evidence(
        APP,
        file("application-locales.json", [
          { localeCode: "en", enabled: false },
        ]),
      ),
    );
    expect(none.causes.map((c) => c.ruleId)).toEqual(["LD5-03"]);
    const gone = loadGroup5x(
      evidence(APP, missing("application-locales.json")),
    );
    expect(gone.causes).toMatchObject([
      { ruleId: "LD5-03", params: { variant: "missing" } },
    ]);
    const ok = loadGroup5x(
      evidence(
        APP,
        file("application-locales.json", [{ localeCode: "en", enabled: true }]),
      ),
    );
    expect(ok.causes).toEqual([]);
    expect(ok.gates).toMatchObject([
      { id: "load-locales", status: "pass", params: { languages: "en" } },
    ]);
  });

  it("passes a default theme in theme.json, and leaves a system theme open", () => {
    expect(
      loadGroup5x(evidence(APP, file("theme.json", [{ id: "th-1" }]))).gates,
    ).toMatchObject([{ id: "load-theme", status: "pass" }]);
    expect(
      loadGroup5x(evidence(APP, file("theme.json", [{ id: "other" }]))).gates,
    ).toMatchObject([
      { id: "load-theme", status: "unknown", reason: "themeNotInApp" },
    ]);
  });

  it("gives no row for a file it did not read", () => {
    expect(loadGroup5x(evidence(APP))).toEqual({ gates: [], causes: [] });
    expect(
      loadGroup5x(
        evidence({ name: "application-locales.json", status: "not_observed" }),
      ),
    ).toEqual({ gates: [], causes: [] });
  });
});
