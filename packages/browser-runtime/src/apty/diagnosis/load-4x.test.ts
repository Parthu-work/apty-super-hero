import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import {
  capture,
  evidenceFrom,
  snippet4x,
  withTestRegex,
} from "./diagnosis-test-utils";
import { load4x, runLoad4x } from "./load-4x";
import type { Rec } from "./pack-kit";
import type { PageFacts4x } from "./page-facts-4x";
import type { LoadedFile } from "./types";

const PAGE = "https://crm.example.com/leads/42";
const NOW = Date.parse("2026-11-29T12:00:00Z");

type Files = Record<string, unknown>;

function run(
  change?: (f: Files) => void,
  page: PageFacts4x = { url: PAGE, baseTagPresent: true },
  symptoms: SymptomId[] = ["S-LIST"],
  extra: LoadedFile[] = [],
): GroupOutput {
  const files = capture("content-4x");
  change?.(files);
  let evidence = evidenceFrom(files);
  for (const file of extra)
    evidence = { ...evidence, files: { ...evidence.files, [file.name]: file } };
  return runLoad4x({
    evidence: withTestRegex(evidence, page.url ?? PAGE),
    symptoms,
    page,
    now: NOW,
  });
}

const row = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);
const issues = (out: GroupOutput) =>
  out.causes.filter((c) => c.kind === "issue").map((c) => c.ruleId);
const appData = (f: Files) => f["app-data.json"] as Rec;
const flag = (f: Files, name: string, status: unknown) => {
  f["feature-flag.json"] = {
    ...(f["feature-flag.json"] as Rec),
    [name]: { key: name, status },
  };
};

describe("4.x Load and Widget groups (WP9)", () => {
  it("passes a fixture tenant whose page matches, with no issue", () => {
    const out = run();
    expect(issues(out)).toEqual([]);
    expect(row(out, "W4X-02")?.status).toBe("pass");
    expect(row(out, "LD4-G4-01")?.status).toBe("pass");
    expect(out.rows.every((r) => r.version === "4.x")).toBe(true);
  });

  it("D-15: every case says a clean console proves nothing", () => {
    for (const symptoms of [["S-LIST"], ["S-STEP"]] as SymptomId[][]) {
      const said = row(run(undefined, undefined, symptoms), "LD4-D-15");
      expect(said?.status).toBe("unknown");
      expect(said?.label).toBe(
        "A clean console proves nothing for the 4.x player",
      );
    }
  });

  it("D-15: production logs exist from 4.29.12, in Extension mode only", () => {
    const said = (page: PageFacts4x) =>
      row(
        run(undefined, { url: PAGE, baseTagPresent: true, ...page }),
        "LD4-D-15",
      );
    const at = (
      clientVersion: string,
      mode: PageFacts4x["mode"] = "extension",
    ) => said({ mode, snippet: snippet4x(clientVersion) })?.reason;
    expect(at("4.29.11")).toContain("logs only in development builds");
    expect(at("4.29.12")).toContain("switched on");
    expect(at("4.29.12", "injected")).toContain(
      "Injected mode has no production logs",
    );
    expect(said({ mode: "extension" })?.reason).toContain(
      "depends on the Client version",
    );
  });

  it("D-41: a flag given without a status replaces its default and reads as off", () => {
    const out = run((f) => {
      f["feature-flag.json"] = {
        ...(f["feature-flag.json"] as Rec),
        customTabOrder: { key: "customTabOrder" },
        clientVersion: "4.16.0",
      };
    });
    expect(row(out, "LD4-D-41")).toMatchObject({
      status: "fail",
      evidence: ["feature-flag.json: customTabOrder has no status"],
    });
    expect(row(out, "LD4-D-41")?.reason).toMatch(
      /customTabOrder default to on/,
    );
    expect(row(run(), "LD4-D-41")).toBeUndefined();
  });

  it("D-41: a flag that is off by default reads the same without a status; publishing, which most tenants have on, is a candidate", () => {
    const partial = (name: string) => {
      const out = run((f) => {
        f["feature-flag.json"] = {
          ...(f["feature-flag.json"] as Rec),
          [name]: { key: name },
        };
      });
      return [
        row(out, "LD4-D-41")?.status,
        out.causes.find((c) => c.ruleId === "LD4-D-41")?.kind,
      ];
    };
    expect(partial("errorInsightsConfig")).toEqual(["info", undefined]);
    expect(partial("publishingSystem")).toEqual(["unknown", "candidate"]);
  });

  it("D-41: a value flag's numeric status, and a flag the player has no default for, are not partial (live 4.x check)", () => {
    const out = run((f) => {
      f["feature-flag.json"] = {
        ...(f["feature-flag.json"] as Rec),
        publishingEnvironments: { status: 2, type: "value" },
        contentLength: { status: 50, type: "value" },
        contentLengthConfig: { status: 0, type: "value" },
        serverOnlyFlag: { key: "ServerOnly" },
      };
    });
    expect(row(out, "LD4-D-41")).toBeUndefined();
  });

  it("D-01 / SCR-13: a matched page in Extension mode with no widget element is a candidate, never confirmed while segment-js.js is unread", () => {
    const out = (page: Partial<PageFacts4x>) =>
      run(undefined, {
        url: PAGE,
        baseTagPresent: true,
        mode: "extension",
        ...page,
      });
    const at = (page: Partial<PageFacts4x>) => row(out(page), "LD4-SCR-13");
    const frozen = out({
      playerRoot: "none",
      windowVarJs: false,
      cspBlocksEval: true,
    });
    expect(row(frozen, "LD4-SCR-13")?.status).toBe("unknown");
    expect(frozen.causes.find((c) => c.ruleId === "LD4-SCR-13")?.kind).toBe(
      "candidate",
    );
    expect(issues(frozen)).not.toContain("LD4-SCR-13");
    expect(at({ playerRoot: "rendered", windowVarJs: true })).toBeUndefined();
    expect(at({ playerRoot: "isolated" })).toBeUndefined();
    expect(at({})).toBeUndefined();
  });

  it("D-01 / SCR-13: a read segment-js.js under a CSP that blocks it is no freeze (window.var.js replies {})", () => {
    const frozen = run(
      undefined,
      {
        url: PAGE,
        baseTagPresent: true,
        mode: "extension",
        playerRoot: "none",
        windowVarJs: false,
        cspBlocksEval: true,
      },
      ["S-WIDGET"],
      [{ name: "segment-js.js", status: "ok", text: "window.__ran = true;" }],
    );
    expect(row(frozen, "LD4-SCR-13")?.status).toBe("unknown");
    expect(issues(frozen)).not.toContain("LD4-SCR-13");
    expect(row(frozen, "LD4-SCR-13")?.reason).toMatch(
      /window\.var\.js is not on the page[^.]*\(D-01\)/,
    );
    const empty = run(
      undefined,
      {
        url: PAGE,
        baseTagPresent: true,
        mode: "extension",
        playerRoot: "none",
        windowVarJs: false,
        cspBlocksEval: true,
      },
      ["S-WIDGET"],
      [{ name: "segment-js.js", status: "empty", text: "  " }],
    );
    expect(row(empty, "LD4-SCR-13")?.status).toBe("unknown");
  });

  it("P4-06: names the environment the text sort picks over the numeric one", () => {
    const out = run((f) => {
      const app = (f["app-urls.json"] as Rec[])[0] as Rec;
      app.environments = {
        "2": { name: "Two", url: "crm.example.com" },
        "10": { name: "Ten", url: "https://crm.example.com/*" },
      };
    });
    const r = row(out, "LD4-P4-06");
    expect(r?.status).toBe("fail");
    expect(r?.label).toContain("Ten is picked, not Two");
    expect(run().rows.some((x) => x.ruleId === "LD4-P4-06")).toBe(false);
  });

  it("P4-10: a feature-flag.json the player cannot load means defaults, publishing off", () => {
    const out = run(
      undefined,
      undefined,
      ["S-LIST"],
      [{ name: "feature-flag.json", status: "http_error", httpStatus: 404 }],
    );
    expect(row(out, "LD4-P4-10")?.status).toBe("fail");
    const unread = run(
      undefined,
      undefined,
      ["S-LIST"],
      [{ name: "feature-flag.json", status: "body_denied", detail: "x" }],
    );
    expect(row(unread, "LD4-P4-10")?.status).toBe("unknown");
    expect(row(run(), "LD4-P4-10")).toBeUndefined();
  });

  it("P4-11 / A4: an SSO tenant's content is a candidate, and the Agent sends no cookies", () => {
    const out = run((f) => {
      flag(f, "widgetSSO", true);
      f["tenant-config.json"] = { widgetSSOConfig: { enabled: true } };
    });
    const r = row(out, "LD4-P4-11");
    expect(r?.status).toBe("unknown");
    expect(r?.reason).toContain("the Agent sends no cookies");
    expect(out.causes.find((c) => c.ruleId === "LD4-P4-11")?.kind).toBe(
      "candidate",
    );
    const old = run(
      (f) => {
        flag(f, "widgetSSO", true);
        f["tenant-config.json"] = { widgetSSOConfig: { enabled: true } };
      },
      { url: PAGE, snippet: snippet4x("4.29.17") },
    );
    expect(row(old, "LD4-P4-11")?.label).toContain(
      "Client 4.29.17 has no widget SSO",
    );
    const off = run((f) => {
      f["tenant-config.json"] = { widgetSSOConfig: { enabled: true } };
    });
    expect(row(off, "LD4-P4-11")).toBeUndefined();
  });

  it("P4-13: a base tag missing from the page leaves no widget; present passes; unread is ?", () => {
    expect(
      row(run(undefined, { url: PAGE, baseTagPresent: false }), "LD4-P4-13")
        ?.status,
    ).toBe("fail");
    expect(
      row(run(undefined, { url: PAGE, baseTagPresent: true }), "LD4-P4-13")
        ?.status,
    ).toBe("pass");
    expect(row(run(undefined, { url: PAGE }), "LD4-P4-13")?.status).toBe(
      "unknown",
    );
  });

  it("F4-81: in injected mode a missing base tag is a candidate (inferred)", () => {
    const out = run(undefined, {
      url: PAGE,
      baseTagPresent: false,
      mode: "injected",
    });
    expect(row(out, "LD4-F4-81")?.status).toBe("unknown");
    expect(out.causes.find((c) => c.ruleId === "LD4-F4-81")?.kind).toBe(
      "candidate",
    );
  });

  it("P4-14: a restricted URL that matches hides the widget and balloons; an invalid one is skipped", () => {
    const hit = run((f) => {
      appData(f).restrictURLs = ["leads/\\d+"];
    });
    expect(row(hit, "LD4-P4-14")?.status).toBe("fail");
    expect(row(hit, "LD4-P4-14")?.reason).toContain("no flow balloon");
    const miss = run((f) => {
      appData(f).restrictURLs = ["accounts/", "(unclosed"];
    });
    expect(row(miss, "LD4-P4-14")?.status).toBe("pass");
  });

  it("P4-14: the first matching restricted URL decides, and an empty one first restricts nothing", () => {
    const emptyFirst = run((f) => {
      appData(f).restrictURLs = ["", "leads/\\d+"];
    });
    expect(row(emptyFirst, "LD4-P4-14")).toMatchObject({
      status: "pass",
      evidence: [expect.stringContaining("empty restricted URL")],
    });
    const emptyLater = run((f) => {
      appData(f).restrictURLs = ["leads/\\d+", ""];
    });
    expect(row(emptyLater, "LD4-P4-14")?.status).toBe("fail");
  });

  it("P4-14: notes a restricted URL that looks like a wildcard, which the player reads as a regular expression", () => {
    const out = run((f) => {
      appData(f).restrictURLs = ["https://*.example.com", "*/admin"];
    });
    const note = out.rows.find(
      (r) => r.ruleId === "LD4-P4-14" && r.status === "info",
    );
    expect(note?.reason).toContain('"https://*.example.com", "*/admin" do not');
    expect(row(out, "LD4-P4-14")?.status).toBe("pass");
  });

  it("ADM4-02: compares the environment the page's own app-urls list picks with app-urls.json's", () => {
    const withEmbedded = (
      embeddedAppUrls: unknown,
      extra: Partial<PageFacts4x> = {},
    ) =>
      row(
        run(undefined, {
          url: PAGE,
          mode: "extension",
          embeddedAppUrls,
          ...extra,
        }),
        "LD4-ADM4-02",
      );
    const published = capture("content-4x")["app-urls.json"];

    expect(withEmbedded(published)?.status).toBe("pass");
    expect(
      withEmbedded([
        {
          id: 301,
          environments: { 1: { url: "https://old-crm.example.com/*" } },
        },
      ]),
    ).toMatchObject({
      status: "fail",
      label:
        "The installed Client carries old environment URLs, which do not match this page",
      evidence: [
        "the installed Apty Client's app-urls: no match",
        "app-urls.json: FIXTURE CRM: Production",
      ],
    });
    expect(
      withEmbedded([
        {
          id: 301,
          name: "FIXTURE CRM",
          environments: { 2: { name: "UAT", url: "crm.example.com" } },
        },
      ])?.label,
    ).toBe(
      "The page's own app-urls list picks another environment than app-urls.json",
    );
    expect(withEmbedded([])).toBeUndefined();
    expect(withEmbedded(published, { embeddedAppUrlsCut: true })?.status).toBe(
      "unknown",
    );
  });

  it("R1-m4: ADM4-02 gives no pass when neither list resolves the page", () => {
    const nowhere = [
      {
        id: 301,
        environments: { 1: { url: "https://elsewhere.example.org/*" } },
      },
    ];
    const none = run(
      (f) => {
        f["app-urls.json"] = nowhere;
      },
      { url: PAGE, mode: "extension", embeddedAppUrls: nowhere },
    );
    expect(row(none, "LD4-ADM4-02")).toBeUndefined();
    const broken = [
      { id: 301, environments: { 1: { url: "crm.example.com/(" } } },
    ];
    const invalid = run(
      (f) => {
        f["app-urls.json"] = broken;
        flag(f, "regExpUrl", true);
      },
      { url: PAGE, mode: "extension", embeddedAppUrls: broken },
    );
    expect(row(invalid, "LD4-ADM4-02")).toBeUndefined();
  });

  it("R1-m3: ADM4-02 does not blame the Client when the page matches only a disabled environment", () => {
    const out = run(
      (f) => {
        const apps = f["app-urls.json"] as Rec[];
        const crm = apps[0] as Rec;
        const envs = crm.environments as Record<string, Rec>;
        envs["1"] = { ...(envs["1"] as Rec), enableEnvironment: false };
      },
      {
        url: PAGE,
        mode: "extension",
        // A Rebuild keeps only enabled environments (applications.helper.repo.ts:31).
        embeddedAppUrls: [
          { id: 301, environments: { 2: { url: "uat.crm.example.com" } } },
        ],
      },
    );
    expect(row(out, "LD4-ADM4-02")).toBeUndefined();
  });

  it("P4-05: says the SelfHosted flag moves content only for a self-hosted Client build", () => {
    const on = (f: Files) => flag(f, "selfHosted", true);
    const p405 = (selfHosted?: boolean) =>
      row(
        run(on, {
          url: PAGE,
          mode: "extension",
          ...(selfHosted === undefined ? {} : { selfHosted }),
        }),
        "LD4-P4-05",
      );

    expect(p405(false)).toMatchObject({
      status: "unknown",
      label: "SelfHosted flag on, but this Client is not a self-hosted build",
    });
    expect(p405(true)).toMatchObject({
      status: "info",
      label: "Self-hosted: content comes from the Client's own content URL",
    });
    expect(p405()?.status).toBe("info");
    expect(
      row(
        run(undefined, { url: PAGE, mode: "extension", selfHosted: false }),
        "LD4-P4-05",
      ),
    ).toBeUndefined();
  });

  it("ADM4-05: judges Admin's Max Z-Index against the browser's limit and the page", () => {
    const runZ = (zindex: unknown, clientVersion = "4.29.17") =>
      run(
        (f) => {
          const config = (appData(f).config ?? {}) as Rec;
          appData(f).config = {
            ...config,
            customConfig: {
              ...((config.customConfig ?? {}) as Rec),
              zindex,
            },
          };
        },
        { url: PAGE, snippet: snippet4x(clientVersion) },
      );
    const withZ = (zindex: unknown, clientVersion?: string) =>
      row(runZ(zindex, clientVersion), "LD4-ADM4-05");

    expect(withZ(undefined)).toBeUndefined();
    expect(withZ(0)).toBeUndefined();
    expect(withZ(-1)?.status).toBe("fail");
    expect(withZ(2147483645)?.status).toBe("unknown");
    expect(
      runZ(2147483645).causes.find((c) => c.ruleId === "LD4-ADM4-05")?.kind,
    ).toBe("candidate");
    expect(withZ(100000)).toMatchObject({
      status: "pass",
      evidence: ["app-data.json: config.customConfig.zindex = 100000"],
    });
    // Before 4.29.11 the top page's player likely never gets the setting.
    for (const old of ["4.29.4", "4.29.6"]) {
      expect(withZ(-1, old)?.status).toBe("unknown");
      expect(withZ(100000, old)?.status).toBe("unknown");
    }
    expect(withZ(-1, "4.30.0")?.reason).toContain("which was not checked");
  });

  it("G4-01 / F4-07: publishing off drops every flow from the list (S-LIST only)", () => {
    const off = (f: Files) => flag(f, "publishingSystem", false);
    expect(row(run(off), "LD4-G4-01")?.status).toBe("fail");
    expect(row(run(off, undefined, ["S-AUTO"]), "LD4-G4-01")).toBeUndefined();
  });

  it("P4-17: hide-when-no-content with no flows is a candidate; with flows it passes", () => {
    const on = (f: Files) => flag(f, "hideAptyWidgetWhenNoContent", true);
    expect(row(run(on), "LD4-P4-17")?.status).toBe("pass");
    const empty = run(
      on,
      undefined,
      ["S-LIST"],
      [{ name: "flow.json", status: "empty", httpStatus: 200 }],
    );
    expect(row(empty, "LD4-P4-17")?.status).toBe("unknown");
  });

  it("P4-02: OneX mode is read only in extension mode", () => {
    expect(
      row(
        run(undefined, { url: PAGE, mode: "extension", oneX: true }),
        "LD4-P4-02",
      )?.status,
    ).toBe("fail");
    expect(
      row(run(undefined, { url: PAGE, mode: "extension" }), "LD4-P4-02")
        ?.status,
    ).toBe("unknown");
    expect(
      row(run(undefined, { url: PAGE, mode: "injected" }), "LD4-P4-02"),
    ).toBeUndefined();
  });

  it("P4-16 / F4-65 / F4-64: a segment-hidden widget stops the page checks and hides balloons (S-AUTO)", () => {
    const hidden = (f: Files) => {
      const env = (appData(f).environments as Rec)["1"] as Rec;
      env.widgetConfig = { display: "None" };
    };
    const out = run(
      hidden,
      { url: PAGE, baseTagPresent: true, mode: "extension", oneX: false },
      ["S-AUTO"],
    );
    expect(row(out, "LD4-F4-65")?.status).toBe("fail");
    expect(row(out, "LD4-F4-64")?.status).toBe("fail");
    expect(row(run(hidden), "LD4-F4-65")).toBeUndefined();
    expect(
      row(run(undefined, undefined, ["S-AUTO"]), "LD4-F4-65"),
    ).toBeUndefined();
  });

  it("G4-04: the locale follows the player's order", () => {
    const withLangs = (f: Files) => {
      f["langs.json"] = [
        { id: 1, code: "en", default: true },
        { id: 3, code: "fr", aliasCodes: ["fr-CA"] },
      ];
    };
    const byPage = run(withLangs, {
      url: PAGE,
      baseTagPresent: true,
      storedLocale: null,
      htmlLang: "fr-FR",
    });
    expect(row(byPage, "LD4-G4-04")?.label).toContain(
      "locale 3, the page's language",
    );
    const stored = run(withLangs, {
      url: PAGE,
      baseTagPresent: true,
      storedLocale: "1",
      htmlLang: "fr",
    });
    expect(row(stored, "LD4-G4-04")?.label).toContain("chosen in the player");
    expect(row(run(withLangs, { url: PAGE }), "LD4-G4-04")?.status).toBe(
      "unknown",
    );
  });

  it("lists its files per symptom, and none for 5.x", () => {
    expect(load4x.files("4.x", "S-LIST")).toContain("flow.json");
    expect(load4x.files("4.x", "S-STEP")).toContain("app-data.json");
    expect(load4x.files("5.x", "S-LIST")).toEqual([]);
  });
});
