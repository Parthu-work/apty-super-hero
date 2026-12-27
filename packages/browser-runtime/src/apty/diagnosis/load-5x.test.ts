import { describe, expect, it, vi } from "vitest";
import { diagnoseContentNotVisible } from "./content-not-visible.js";
import { capture, evidenceFrom } from "./diagnosis-test-utils.js";
import { diagnoseElementNotFound } from "./element-not-found.js";
import { loadGroup5x, rootFiles5x } from "./load-5x.js";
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
const APP = file("app-data.json", { defaultThemeId: "th-1" });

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

  const LOCALES = file("application-locales.json", [
    { localeCode: "en", enabled: true },
    { localeCode: "fr", enabled: true, isDefault: true },
  ]);

  it("stops when the default language's root strings file is not published, in the one languages row", () => {
    const gone = loadGroup5x(
      evidence(APP, LOCALES, missing("locales/fr.json")),
    );
    expect(gone.gates).toMatchObject([
      {
        id: "load-locales",
        status: "fail",
        reason: "localeStringsMissing",
        params: { file: "locales/fr.json" },
      },
    ]);
    expect(gone.causes).toMatchObject([
      {
        ruleId: "LD5-03",
        params: { variant: "strings", file: "locales/fr.json" },
      },
    ]);
    expect(gone.causes[0]?.summary).toMatch(/No locale resources found/);
    const unread = {
      name: "locales/fr.json",
      status: "not_observed",
    } as LoadedFile;
    expect(loadGroup5x(evidence(APP, LOCALES, unread)).gates).toMatchObject([
      { id: "load-locales", status: "pass", reason: "localesEnabled" },
    ]);
  });

  it("reads the strings the player's own check would reject as none, and one server error as open", () => {
    const strings = (loaded: LoadedFile) =>
      loadGroup5x(evidence(APP, LOCALES, loaded));
    const partial = strings(file("locales/fr.json", {}));
    expect(partial.causes[0]).toMatchObject({
      ruleId: "LD5-03",
      params: { variant: "stringsPartial" },
    });
    expect(
      strings({
        name: "locales/fr.json",
        status: "unparsable",
      } as LoadedFile).causes[0],
    ).toMatchObject({ params: { variant: "stringsBroken" } });
    const failing = strings({
      name: "locales/fr.json",
      status: "http_error",
      httpStatus: 503,
    } as LoadedFile);
    expect(failing.causes).toEqual([]);
    expect(failing.gates).toMatchObject([
      { id: "load-locales", status: "unknown" },
    ]);
  });

  it("decides a default theme outside theme.json from Apty's built-in themes once they are read", () => {
    const appThemes = file("theme.json", [{ id: "other" }]);
    const system = loadGroup5x(
      evidence(
        APP,
        appThemes,
        file("themes/default-themes.json", [{ id: "th-1" }]),
      ),
    );
    expect(system).toMatchObject({
      gates: [{ id: "load-theme", status: "pass", reason: "themeSystem" }],
      causes: [],
    });
    const nowhere = loadGroup5x(
      evidence(
        APP,
        appThemes,
        file("themes/default-themes.json", [{ id: "apty-light" }]),
      ),
    );
    expect(nowhere.gates).toMatchObject([
      { id: "load-theme", status: "fail", reason: "themeMissing" },
    ]);
    expect(nowhere.causes).toMatchObject([
      { ruleId: "LD5-02", params: { themeId: "th-1" } },
    ]);
    expect(nowhere.causes[0]?.summary).toMatch(/No Default Theme available/);
    expect(
      loadGroup5x(
        evidence(APP, appThemes, missing("themes/default-themes.json")),
      ).gates,
    ).toMatchObject([{ status: "unknown", reason: "themeNotInApp" }]);
  });

  it("asks for the default language's strings, and the built-in themes only when theme.json lacks the default theme", () => {
    expect(
      rootFiles5x(evidence(APP, LOCALES, file("theme.json", [{ id: "th-1" }]))),
    ).toEqual(["locales/fr.json"]);
    expect(rootFiles5x(evidence(APP, LOCALES, file("theme.json", [])))).toEqual(
      ["locales/fr.json", "themes/default-themes.json"],
    );
    expect(
      rootFiles5x(
        evidence(
          APP,
          file("application-locales.json", [
            { localeCode: "../x", enabled: true },
          ]),
        ),
      ),
    ).toEqual([]);
    expect(rootFiles5x(evidence(APP))).toEqual([]);
  });
});

describe("C-1: players before 5.2.2 (WP17)", () => {
  const WORKFLOWS = file("workflow.json", [
    { id: "w1", autoTriggerFrequency: "EVERY_TIME" },
  ]);
  const withRelease = (release?: string) => ({
    ...evidence(WORKFLOWS, file("segment.json", [])),
    ...(release ? { playerRelease: release } : {}),
  });

  it("names the files an older player rejects whole, with the release", () => {
    const old = loadGroup5x(withRelease("5.2.1"));
    expect(old.gates).toMatchObject([
      {
        id: "load-player-version",
        status: "fail",
        ruleId: "LD5-C-1",
        params: { files: "workflow.json" },
      },
    ]);
    expect(old.causes[0]?.evidence).toEqual([
      "player release: 5.2.1",
      "workflow.json: EVERY_TIME",
    ]);
  });

  it("is open when the release is not known, and gives no row from 5.2.2 or with no such value", () => {
    expect(loadGroup5x(withRelease()).gates).toMatchObject([
      { status: "unknown", reason: "oldPlayerVersionUnknown" },
    ]);
    expect(loadGroup5x(withRelease("5.2.2")).gates).toEqual([]);
    expect(loadGroup5x(withRelease("5.10.0")).gates).toEqual([]);
    expect(
      loadGroup5x({
        ...evidence(file("workflow.json", [{ id: "w" }])),
        playerRelease: "5.1.0",
      }).gates,
    ).toEqual([]);
  });

  it("A-28: on an Injected page that names no release, uses the environment's pinned client version", () => {
    const ENV = "0e000000-0000-7000-8000-000000000001";
    const appUrls = file("app-urls.json", [
      {
        id: "a",
        environments: [{ id: ENV, urls: ["x"], clientVersion: "5.1.0" }],
      },
    ]);
    const presence = {
      widgetHosts: 1,
      windowScript: false,
      injected: true,
      resourceBufferFull: false,
    };
    const injected = {
      ...evidence(WORKFLOWS, appUrls),
      envId: `env-${ENV}`,
      presence,
    };
    expect(loadGroup5x(injected).gates).toMatchObject([
      { status: "fail", params: { release: "5.1.0" } },
    ]);
    expect(
      loadGroup5x({
        ...injected,
        presence: { ...presence, injected: false, windowScript: true },
      }).gates,
    ).toMatchObject([{ status: "unknown" }]);
  });

  it("compares releases by number", async () => {
    const { before522 } = await import("./load-5x.js");
    expect([
      before522("5.2.1"),
      before522("5.2.1.9"),
      before522("5.2.2"),
      before522("5.10.0"),
      before522("4.99.9"),
      before522("x"),
    ]).toEqual([true, true, false, false, true, undefined]);
  });
});

describe("C-8 and C-9: the player on the page (WP17)", () => {
  const at = (presence: Partial<NonNullable<ClientEvidence["presence"]>>) =>
    loadGroup5x({
      ...evidence(),
      fromCdn: true,
      presence: {
        widgetHosts: 1,
        windowScript: true,
        injected: false,
        resourceBufferFull: false,
        ...presence,
      },
    });

  it("passes silently when the widget and window-script are there, or the page is in Injected mode", () => {
    expect(at({}).gates).toEqual([]);
    expect(
      at({ widgetHosts: 1, windowScript: false, injected: true }).gates,
    ).toEqual([]);
    expect(
      loadGroup5x({
        ...evidence(),
        fromReplay: true,
        presence: {
          widgetHosts: 0,
          windowScript: false,
          injected: false,
          resourceBufferFull: false,
        },
      }).gates,
    ).toEqual([]);
  });

  it("C-8: no player at all, or two Client builds", () => {
    expect(at({ widgetHosts: 0, windowScript: false })).toMatchObject({
      gates: [
        {
          id: "load-player-presence",
          status: "fail",
          ruleId: "LD5-C-8",
          reason: "playerAbsent",
        },
      ],
      causes: [{ ruleId: "LD5-C-8", params: {} }],
    });
    expect(
      loadGroup5x({
        ...evidence(),
        presence: {
          widgetHosts: 0,
          windowScript: false,
          injected: false,
          resourceBufferFull: false,
        },
      }).gates,
    ).toEqual([]);
    expect(at({ widgetHosts: 2 })).toMatchObject({
      gates: [{ reason: "playerTwice", params: { count: "2" } }],
      causes: [{ ruleId: "LD5-C-8", params: { variant: "two" } }],
    });
  });

  it("A-23: an installed Client that did not run here points at its build's site list", () => {
    expect(
      at({ widgetHosts: 0, windowScript: false, clientInstalled: true }),
    ).toMatchObject({
      gates: [
        {
          ruleId: "LD5-C-8",
          reason: "playerAbsent",
          params: { variant: "notListed" },
        },
      ],
      causes: [{ ruleId: "LD5-C-8", params: { variant: "notListed" } }],
    });
  });

  it("C-9: the widget without window-script; open when the resource list is full", () => {
    expect(at({ windowScript: false })).toMatchObject({
      gates: [
        { status: "fail", ruleId: "LD5-C-9", reason: "windowScriptDead" },
      ],
      causes: [{ ruleId: "LD5-C-9" }],
    });
    expect(at({ windowScript: false, resourceBufferFull: true })).toMatchObject(
      {
        gates: [{ status: "unknown", reason: "presenceUnsure" }],
        causes: [],
      },
    );
  });
});

describe("every environment file 404 while the application's files load (hand test 2026-12-08)", () => {
  const APP_LEVEL = new Set([
    "app-urls.json",
    "content-config.json",
    "app-data.json",
    "application-locales.json",
  ]);
  const ENV_KEY = "0e000000-0000-7000-8000-000000000002";

  /** The 5.x capture with every environment file unpublished, as when the environment holds no published content. */
  function nothingInEnvironment(
    over: Partial<ClientEvidence> = {},
  ): ClientEvidence {
    const base = evidenceFrom(capture());
    for (const name of Object.keys(base.files)) {
      if (!APP_LEVEL.has(name) && !name.includes("/")) {
        base.files[name] = missing(name);
      }
    }
    return { ...base, ...over };
  }

  it("content-not-visible names the environment ID matched from the page as the cause, not just the 404", () => {
    const result = diagnoseContentNotVisible(
      nothingInEnvironment(),
      "workflow",
      "Create a lead",
    );
    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes.map((c) => c.ruleId)).toEqual(["LD5-04"]);
    expect(result.verdict.causes[0]?.params).toEqual({ env: ENV_KEY });
    expect(result.verdict.headline).toContain(ENV_KEY);
    expect(result.verdict.headline).toMatch(/matched from the page/);
    expect(result.verdict.nextCheck).toBe("checkEnvironmentId");
    expect(result.gates).toContainEqual(
      expect.objectContaining({
        id: "load-environment",
        status: "fail",
        ruleId: "LD5-04",
        reason: "envNothingPublished",
      }),
    );
  });

  it("element-not-found says the same, and that a typed environment ID may be wrong", async () => {
    const result = await diagnoseElementNotFound(
      nothingInEnvironment({
        idsGiven: { applicationId: "app-1", environmentId: ENV_KEY },
      }),
      { kind: "tooltip", query: "Lead source help" },
      vi.fn(),
    );
    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes).toEqual([
      expect.objectContaining({
        ruleId: "LD5-04",
        params: { env: ENV_KEY, variant: "given" },
      }),
    ]);
    expect(result.verdict.headline).toMatch(/given for this case/);
  });

  it("says none of that kind is published when one file is missing but others of the environment load", () => {
    const evidence = evidenceFrom(capture());
    evidence.files["workflow.json"] = missing("workflow.json");
    const result = diagnoseContentNotVisible(
      evidence,
      "workflow",
      "Create a lead",
    );
    expect(result.verdict.status).toBe("cause_found");
    expect(result.verdict.causes).toMatchObject([
      { ruleId: "CNV-02", params: { variant: "notThere" } },
    ]);
  });

  it("leaves it to LD5-01 when app-data.json is not published either", () => {
    const evidence = nothingInEnvironment();
    evidence.files["app-data.json"] = missing("app-data.json");
    const result = diagnoseContentNotVisible(
      evidence,
      "workflow",
      "Create a lead",
    );
    expect(result.verdict.causes.map((c) => c.ruleId)).not.toContain("LD5-04");
  });
});
