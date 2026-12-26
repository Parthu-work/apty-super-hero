import { describe, expect, it } from "vitest";
import { capture, evidenceFrom } from "./diagnosis-test-utils";
import {
  asManifestUrl5x,
  chromePatternVerdict,
  extensionPatterns4x,
  extensionPatterns5x,
  frameCoverageFinding,
  matchPatternCovers,
  rejectedPatternFinding5x,
  rejectedPatterns5x,
  withFrameCoverage4x,
} from "./frame-coverage";
import type { ClientEvidence } from "./types";

type Rec = Record<string, unknown>;

describe("matchPatternCovers (Chrome match patterns)", () => {
  it.each([
    ["https://*.force.com/*", "https://acme.vf.force.com/apex/page", true],
    ["https://*.force.com/*", "https://force.com/", true],
    ["https://*.force.com/*", "https://notforce.com/", false],
    ["*://pay.example.com/*", "http://pay.example.com/x", true],
    ["https://pay.example.com/*", "http://pay.example.com/x", false],
    ["https://pay.example.com:8443/*", "https://pay.example.com/x", false],
    ["https://pay.example.com:8443/*", "https://pay.example.com:8443/x", true],
    ["https://pay.example.com:443/*", "https://pay.example.com/x", true],
    ["https://pay.example.com/app/*", "https://pay.example.com/other", false],
    ["pay.example.com/*", "https://pay.example.com/x", true],
    ["https://acme-*.example.com/*", "https://acme-1.example.com/", false],
  ])("%s covers %s: %s", (pattern, url, covers) => {
    expect(matchPatternCovers(pattern, url)).toBe(covers);
  });
});

describe("the URLs each Client is built for", () => {
  it("4.x: environment and cross-origin iframe URLs, a URL with no * ending in /*", () => {
    const files = capture("content-4x");
    (files["app-data.json"] as Rec).prodIFrameUrls = [
      "https://pay.example.com",
    ];
    expect(extensionPatterns4x(evidenceFrom(files))).toEqual({
      kind: "patterns",
      patterns: [
        "https://crm.example.com/*",
        "uat.crm.example.com/*",
        "https://hr.example.com/*",
        "https://pay.example.com/*",
      ],
    });
    files["feature-flag.json"] = {
      regExpUrl: { key: "RegExpURL", status: true },
    };
    expect(extensionPatterns4x(evidenceFrom(files))).toEqual({
      kind: "manifest-list",
    });
  });

  it("4.x: marks each cross-origin frame the page read found as built for or not, with where to add it", () => {
    const files = capture("content-4x");
    (files["app-data.json"] as Rec).prodIFrameUrls = [
      "https://pay.example.com",
    ];
    const frame = (url: string, sameOriginAsTop = false) =>
      ({ depth: 1, sameOriginAsTop, url }) as never;
    const page = {
      frames: [
        frame("https://pay.example.com/form"),
        frame("https://other.example.com/form"),
        frame("https://crm.example.com/side", true),
      ],
    };
    const built = withFrameCoverage4x(page, evidenceFrom(files)).frames?.map(
      (f) => f.built,
    );
    expect(built?.[0]).toEqual({ covered: true });
    expect(built?.[1]).toMatchObject({
      covered: false,
      fix: expect.stringContaining("https://other.example.com/*"),
    });
    expect(built?.[2]).toBeUndefined();
    files["feature-flag.json"] = {
      regExpUrl: { key: "RegExpURL", status: true },
    };
    expect(withFrameCoverage4x(page, evidenceFrom(files))).toBe(page);
  });

  it("5.x: each environment URL's scheme and host, the port dropped; none at all is every site", () => {
    const files = capture();
    const apps = files["app-urls.json"] as Rec[];
    ((apps[0] as Rec).environments as Rec[])[0] = {
      ...(((apps[0] as Rec).environments as Rec[])[0] as Rec),
      urls: ["https://crm.example.com:8443/app/*"],
    };
    const built = extensionPatterns5x(evidenceFrom(files));
    expect(built).toMatchObject({ kind: "patterns" });
    expect(built.kind === "patterns" && built.patterns).toContain(
      "https://crm.example.com/*",
    );
    expect(
      extensionPatterns5x(evidenceFrom({ ...files, "app-urls.json": [] })),
    ).toEqual({ kind: "all-urls" });
  });
});

describe("frameCoverageFinding (ADM4-01, ADM5-01)", () => {
  const four: ClientEvidence = evidenceFrom(capture("content-4x"));
  const finding = (
    frameUrls: string[],
    extra: Partial<Parameters<typeof frameCoverageFinding>[0]> = {},
  ) =>
    frameCoverageFinding({
      version: "4.x",
      evidence: four,
      mode: "extension",
      frameUrls,
      symptoms: ["S-ADMIN"],
      ...extra,
    });

  it("passes frames the Client is built for, and notes the rest", () => {
    expect(finding(["https://crm.example.com/embed"])?.status).toBe("pass");
    expect(finding(["https://pay.example.com/checkout"])).toMatchObject({
      status: "info",
      group: "Load",
      evidence: [
        "frame: https://pay.example.com/checkout: no environment or cross-origin iframe URL covers it",
        expect.stringContaining("the installed Client may also be older"),
      ],
    });
  });

  it("R1-m14, R2-m16: a frame covered only by another application's URL is noted, and unknown on a step's frame path", () => {
    expect(finding(["https://crm.example.com/embed"])).not.toHaveProperty(
      "reason",
    );
    const other = finding(["https://hr.example.com/embed"]);
    expect(other).toMatchObject({
      status: "info",
      label:
        "1 cross-origin frame(s) are covered only by another application's URL",
      reason: expect.stringContaining(
        "not built for Injected-mode applications",
      ),
    });
    expect(
      finding(["https://hr.example.com/embed"], {
        onPath: (url) => url.startsWith("https://hr."),
      }),
    ).toMatchObject({
      status: "unknown",
      label: "A step's frame is covered only by another application's URL",
    });
    expect(other?.evidence).toContain(
      "frame: https://hr.example.com/embed: covered only by another application's URL",
    );
    const files = capture();
    (files["app-urls.json"] as Rec[]).push({
      id: "0a000000-0000-7000-8000-000000000002",
      environments: [{ name: "Production", urls: ["https://hr.example.com/"] }],
    });
    const frame = "https://hr.example.com/embed";
    expect(
      frameCoverageFinding({
        version: "5.x",
        evidence: evidenceFrom(files),
        mode: "extension",
        frameUrls: [frame],
        symptoms: ["S-ADMIN"],
      })?.reason,
    ).toContain("not built for Injected-mode applications");
  });

  it("R1-C ADM5-01: the caveat names only mobile applications, as desktop ones are in app-urls.json", () => {
    const caveat = frameCoverageFinding({
      version: "5.x",
      evidence: evidenceFrom(capture()),
      mode: "extension",
      frameUrls: ["https://pay.example.com/checkout"],
      symptoms: ["S-ADMIN"],
    })?.evidence?.at(-1);
    expect(caveat).toContain("mobile applications' URLs");
    expect(caveat).not.toMatch(/desktop/i);
  });

  it("R1-C S-ADMIN: frames are not passed when app-urls.json was not read", () => {
    for (const [version, files] of [
      ["5.x", capture()],
      ["4.x", capture("content-4x")],
    ] as const) {
      const { "app-urls.json": _, ...rest } = files;
      expect(
        frameCoverageFinding({
          version,
          evidence: evidenceFrom(rest),
          mode: "extension",
          frameUrls: ["https://pay.example.com/checkout"],
          symptoms: ["S-ADMIN"],
        }),
      ).toMatchObject({
        status: "unknown",
        label: "Which frames the Apty Client runs in is not known",
      });
    }
  });

  it("makes a frame on a step's frame path a candidate, in Element for a step problem", () => {
    const out = finding(["https://pay.example.com/checkout"], {
      symptoms: ["S-STEP"],
      onPath: (url) => url === "https://pay.example.com/checkout",
    });
    expect(out).toMatchObject({
      status: "unknown",
      candidate: true,
      group: "Element",
    });
    expect(out?.fix).toContain("add https://pay.example.com/*");
  });

  it("says each frame needs its own snippet in Injected mode, and nothing without frames or a mode", () => {
    expect(
      finding(["https://pay.example.com/"], { mode: "injected" })?.status,
    ).toBe("info");
    expect(finding([])).toBeUndefined();
    expect(
      finding(["https://pay.example.com/"], { mode: undefined }),
    ).toBeUndefined();
  });
});

describe("ADM5-04: environment URLs whose built pattern Chrome refuses", () => {
  const withUrls = (urls: string[]) => {
    const files = capture();
    (files["app-urls.json"] as Rec[]).push({
      id: "0a000000-0000-7000-8000-000000000002",
      environments: [{ name: "Production", urls }],
    });
    return evidenceFrom(files);
  };

  it("lists the URLs whose host has a * Chrome rejects, as Chromium loads them", () => {
    const evidence = withUrls([
      "https://acme-*.example.com/*",
      "*crm.example.test*",
      "https://[bad/",
      "https://*.force.com/",
      "https://exa mple.com/",
      "https://bücher.example/",
      "*",
    ]);
    expect(rejectedPatterns5x(evidence).map((r) => r.pattern)).toEqual([
      "https://acme-*.example.com/*",
      "https://*crm.example.test*/*",
      "https://[bad/*",
    ]);
    const row = rejectedPatternFinding5x(evidence, ["S-ADMIN"]);
    expect(row).toMatchObject({
      ruleId: "LD5-ADM5-04",
      status: "unknown",
      candidate: true,
      group: "Load",
      label:
        "An environment URL may make the Apty Client build one Chrome will not load (https://acme-*.example.com/*)",
    });
    expect(row?.evidence?.[0]).toBe(
      'app-urls.json: application 0a000000-0000-7000-8000-000000000002: "https://acme-*.example.com/*" builds https://acme-*.example.com/*',
    );
  });

  it("leaves out the current application when it is in Injected mode, and says nothing when every URL builds", () => {
    expect(rejectedPatterns5x(withUrls(["https://*.force.com/"]))).toEqual([]);
    expect(
      rejectedPatternFinding5x(withUrls(["https://ok.example.com/"]), [
        "S-ADMIN",
      ]),
    ).toBeUndefined();
    const files = capture();
    const appData = files["app-data.json"] as Rec;
    appData.config = {
      ...(appData.config as Rec),
      widgetConfig: { enableForInjectedWidget: true },
    };
    ((files["app-urls.json"] as Rec[])[0] as Rec).environments = [
      { name: "Production", urls: ["https://acme-*.example.com/"] },
    ];
    expect(rejectedPatterns5x(evidenceFrom(files))).toEqual([]);
  });
});

describe("R2-M1: the build's pattern for a URL", () => {
  it("falls to the no-scheme split when the hand split finds no host, as the build does", () => {
    expect(asManifestUrl5x("https://")).toBe("https://https/*");
    expect(asManifestUrl5x("https://a^b.example.com/")).toBe(
      "https://a^b.example.com/*",
    );
    expect(asManifestUrl5x("HTTPS://CRM.Example.com:8443/app")).toBe(
      "https://crm.example.com/*",
    );
  });
});

describe("R2-m17: which built patterns Chrome refuses", () => {
  it.each([
    ["https://a^b.example.com/*", "refused"],
    ["https://a|b.example.com/*", "refused"],
    ["HTTPS://x.example.com/*", "refused"],
    [" https://x.example.com/*", "refused"],
    ["ws://x.example.com/*", "refused"],
    ["https://[zz]/*", "refused"],
    ["https://a b.example.com/*", "accepted"],
    ['https://a{b}"c.example.com/*', "accepted"],
    ["https://[::1]/*", "accepted"],
    ["file:///*", "accepted"],
    ["https://a[b.example.com/*", "unknown"],
    ["https:///*", "unknown"],
  ] as const)("%s: %s", (pattern, verdict) => {
    expect(chromePatternVerdict(pattern)).toBe(verdict);
  });

  it("fails a refused pattern, naming what Chrome refuses, and makes an unknown shape a candidate", () => {
    const withUrl = (url: string) => {
      const files = capture();
      ((files["app-urls.json"] as Rec[])[0] as Rec).environments = [
        { name: "Production", urls: [url] },
      ];
      return rejectedPatternFinding5x(evidenceFrom(files), ["S-ADMIN"]);
    };
    expect(withUrl("https://a^b.example.com/")).toMatchObject({
      status: "fail",
      reason: expect.stringContaining('its host has "^"'),
    });
    expect(withUrl("https://a[b.example.com/")).toMatchObject({
      status: "unknown",
      candidate: true,
    });
  });
});

describe("R2-M2: ADM5-04 fails only for the case's own Client-mode application", () => {
  const withUrls = (own: string[], other: string[]) => {
    const files = capture();
    const apps = files["app-urls.json"] as Rec[];
    (apps[0] as Rec).environments = [{ name: "Production", urls: own }];
    apps.push({
      id: "0a000000-0000-7000-8000-000000000002",
      environments: [{ name: "Production", urls: other }],
    });
    return rejectedPatternFinding5x(evidenceFrom(files), ["S-ADMIN"]);
  };

  it("fails the current application's URL, and makes another application's a candidate", () => {
    expect(withUrls(["https://acme-*.example.com/"], [])).toMatchObject({
      status: "fail",
    });
    const other = withUrls(
      ["https://ok.example.com/"],
      ["https://a*.example.com/"],
    );
    expect(other).toMatchObject({ status: "unknown", candidate: true });
    expect(other?.reason).toContain(
      "if that application is in Client mode, the build includes it",
    );
  });
});
