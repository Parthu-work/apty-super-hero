import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import {
  capture,
  evidenceFrom,
  snippet4x,
  withTestRegex,
} from "./diagnosis-test-utils";
import { runLoad4x } from "./load-4x";
import type { Rec } from "./pack-kit";
import type { PageFacts4x } from "./page-facts-4x";
import { runPlatform4x } from "./platform-4x";
import type { LoadedFile } from "./types";

const PAGE = "https://crm.example.com/leads/42";
const NOW = Date.parse("2026-11-29T12:00:00Z");

type Files = Record<string, unknown>;

function evidenceOf(
  change?: (f: Files) => void,
  extra: LoadedFile[] = [],
  url = PAGE,
) {
  const files = capture("content-4x");
  change?.(files);
  let evidence = evidenceFrom(files);
  for (const file of extra)
    evidence = { ...evidence, files: { ...evidence.files, [file.name]: file } };
  return withTestRegex(evidence, url);
}

function run(
  page: PageFacts4x,
  change?: (f: Files) => void,
  symptoms: SymptomId[] = ["S-WIDGET"],
  extra: LoadedFile[] = [],
): GroupOutput {
  return runPlatform4x({
    evidence: evidenceOf(change, extra, page.url ?? PAGE),
    symptoms,
    page: { url: PAGE, ...page },
    now: NOW,
  });
}

const rows = (out: GroupOutput, ruleId: string) =>
  out.rows.filter((r) => r.ruleId === ruleId);
const row = (out: GroupOutput, ruleId: string) => rows(out, ruleId)[0];
const issues = (out: GroupOutput) =>
  out.causes.filter((c) => c.kind === "issue").map((c) => c.ruleId);
const candidates = (out: GroupOutput) =>
  out.causes.filter((c) => c.kind === "candidate").map((c) => c.ruleId);
const flag = (f: Files, name: string, status: unknown) => {
  f["feature-flag.json"] = {
    ...(f["feature-flag.json"] as Rec),
    [name]: { key: name, status },
  };
};
const environment = (f: Files, fields: Rec) => {
  const apps = f["app-urls.json"] as Rec[];
  const envs = (apps[0] as Rec).environments as Rec;
  envs["1"] = { ...(envs["1"] as Rec), ...fields };
};
const sso = (f: Files) => {
  flag(f, "widgetSSO", true);
  f["tenant-config.json"] = { widgetSSOConfig: { enabled: true } };
};

describe("Block B-4 4.x platform rows (D-17 … D-27)", () => {
  it("D-17, D-18: an Extension-mode page with no player may be waiting for OneX; Firefox likely starts none", () => {
    const none = run({ mode: "extension", playerRoot: "none" });
    expect(row(none, "LD4-D-17")).toMatchObject({ status: "unknown" });
    expect(none.causes.some((c) => c.ruleId === "LD4-D-17")).toBe(false);
    expect(
      row(run({ mode: "extension", playerRoot: "rendered" }), "LD4-D-17"),
    ).toBeUndefined();
    expect(
      row(run({ mode: "injected", playerRoot: "none" }), "LD4-D-17"),
    ).toBeUndefined();

    // D-18 is inferred (NOT VERIFIED in Firefox): a candidate, never an issue (owner Q5).
    const firefox = run({ mode: "extension", firefox: true });
    expect(row(firefox, "LD4-D-18")?.status).toBe("unknown");
    expect(row(firefox, "LD4-D-18")?.reason).toMatch(/NOT VERIFIED/);
    expect(candidates(firefox)).toContain("LD4-D-18");
    expect(issues(firefox)).not.toContain("LD4-D-18");
    expect(row(run({ mode: "extension" }), "LD4-D-18")).toBeUndefined();
  });

  it("D-19: the self-hosted test-extension row is a candidate that likely never fires", () => {
    const out = runLoad4x({
      evidence: evidenceOf((f) => flag(f, "selfHosted", true)),
      symptoms: ["S-WIDGET"],
      page: { url: PAGE, mode: "extension" },
      now: NOW,
    });
    const said = out.rows.find((r) => r.ruleId === "LD4-P4-04");
    expect(said?.status).toBe("unknown");
    expect(said?.reason).toMatch(/lacks the management permission/);
    expect(out.causes.find((c) => c.ruleId === "LD4-P4-04")?.kind).toBe(
      "candidate",
    );
  });

  it("D-20: a self-hosted content host outside *.apty.io and localhost needs CORS", () => {
    const on = (clientVersion?: string) =>
      run(
        {
          mode: "extension",
          selfHosted: true,
          ...(clientVersion ? { snippet: snippet4x(clientVersion) } : {}),
        },
        (f) =>
          environment(f, {
            hostedContentUrl: "http://content.example.org:8080/apty",
          }),
      );
    const outside = on("4.29.4");
    expect(row(outside, "LD4-D-20")).toMatchObject({
      status: "fail",
      label:
        "The Client needs CORS from the self-hosted content host content.example.org:8080 over HTTP",
    });
    expect(issues(outside)).toContain("LD4-D-20");
    expect(row(on("4.29.6"), "LD4-D-20")?.status).toBe("fail");
    // `<all_urls>` is granted from 4.29.7 and optional from 4.29.17.
    expect(row(on("4.29.16"), "LD4-D-20")?.status).toBe("pass");
    for (const unread of ["4.29.17", "4.30.0", undefined]) {
      expect(row(on(unread), "LD4-D-20")?.status).toBe("unknown");
      expect(candidates(on(unread))).toContain("LD4-D-20");
    }
    for (const host of ["https://cdn.apty.io", "http://localhost:4000"]) {
      const inside = run({ mode: "extension", selfHosted: true }, (f) =>
        environment(f, { hostedContentUrl: host }),
      );
      expect(row(inside, "LD4-D-20")?.status).toBe("pass");
    }
    expect(
      row(
        run({ mode: "injected", selfHosted: true }, (f) =>
          environment(f, { hostedContentUrl: "https://content.example.org" }),
        ),
        "LD4-D-20",
      ),
    ).toBeUndefined();
  });

  it("R1-C D-20: names where the hosted URL came from, the Client's own list or app-urls.json", () => {
    const fromFile = run({ mode: "extension", selfHosted: true }, (f) =>
      environment(f, { hostedContentUrl: "https://content.example.org" }),
    );
    expect(row(fromFile, "LD4-D-20")?.evidence).toEqual([
      "app-urls.json: hostedContentUrl content.example.org",
    ]);
    const embedded = run(
      {
        mode: "extension",
        selfHosted: true,
        embeddedAppUrls: [
          {
            id: 301,
            environments: {
              "1": {
                url: "https://crm.example.com/*",
                hostedContentUrl: "https://old-content.example.org",
              },
            },
          },
        ],
      },
      (f) =>
        environment(f, { hostedContentUrl: "https://content.example.org" }),
    );
    expect(row(embedded, "LD4-D-20")?.evidence).toEqual([
      "The installed Apty Client's own app-urls list: hostedContentUrl old-content.example.org",
      "app-urls.json has hostedContentUrl https://content.example.org for this page; the Client uses its own list until a Rebuild",
    ]);
  });

  it("D-21: the self-hosted flag turns off the user file, activities, tracking and system config", () => {
    expect(
      row(
        run({ mode: "extension" }, (f) => flag(f, "selfHosted", true)),
        "LD4-D-21",
      ),
    ).toMatchObject({ status: "info" });
    expect(row(run({ mode: "extension" }), "LD4-D-21")).toBeUndefined();
  });

  it("D-22: the injected loader's inline script against the page CSP", () => {
    const blocked = run({
      mode: "injected",
      playerRoot: "none",
      cspAllows: { inlineScript: false, eval: true },
    });
    // D-22 is inferred (the browser's CSP in the loader's frame): a candidate (owner Q5).
    expect(row(blocked, "LD4-D-22")?.status).toBe("unknown");
    expect(candidates(blocked)).toContain("LD4-D-22");
    expect(issues(blocked)).not.toContain("LD4-D-22");
    expect(
      row(
        run({ mode: "injected", cspAllows: { inlineScript: true } }),
        "LD4-D-22",
      )?.status,
    ).toBe("pass");
    expect(
      row(
        run({ mode: "injected", playerRoot: "none", cspAllows: {} }),
        "LD4-D-22",
      )?.status,
    ).toBe("unknown");
    expect(
      row(
        run({
          mode: "injected",
          playerRoot: "isolated",
          cspAllows: { inlineScript: false },
        }),
        "LD4-D-22",
      ),
    ).toBeUndefined();
    expect(
      row(
        run({ mode: "extension", cspAllows: { inlineScript: false } }),
        "LD4-D-22",
      ),
    ).toBeUndefined();
  });

  it("D-22: from 4.29.5 the page's nonce may let the loader's inline script run", () => {
    const reason = (clientVersion: string) =>
      row(
        run({
          mode: "injected",
          playerRoot: "none",
          cspAllows: { inlineScript: false },
          snippet: snippet4x(clientVersion),
        }),
        "LD4-D-22",
      )?.reason ?? "";
    expect(reason("4.29.4")).toContain("so the frame gets no player");
    for (const release of ["4.29.6", "4.29.17"]) {
      expect(reason(release)).toContain(`The loader of Client ${release} puts`);
    }
    expect(reason("4.30.0")).toContain("4.30.0, was not checked for this");
  });

  it("LD4-CSP-01: Trusted Types in Extension mode are decided by whether window.var.js runs a segment script, and not shown without one", () => {
    const tt = {
      policies: ["require-trusted-types-for 'script'; trusted-types 'none'"],
      headerRead: true,
    };
    const segment = (text: string): LoadedFile => ({
      name: "segment-js.js",
      status: "ok",
      text,
    });
    const page: PageFacts4x = { mode: "extension", csp: tt };
    const withScript = row(
      run(page, undefined, ["S-WIDGET"], [segment("return { tier: 1 };")]),
      "LD4-CSP-01",
    );
    expect(withScript).toMatchObject({ status: "fail" });
    expect(
      issues(run(page, undefined, ["S-WIDGET"], [segment("return {};")])),
    ).toContain("LD4-CSP-01");
    expect(
      row(
        run(page, undefined, ["S-WIDGET"], [segment('{"status":404}')]),
        "LD4-CSP-01",
      ),
    ).toBeUndefined();
    expect(candidates(run(page, undefined, ["S-WIDGET"]))).toContain(
      "LD4-CSP-01",
    );
    expect(
      row(
        run({ mode: "extension", csp: { policies: [], headerRead: true } }),
        "LD4-CSP-01",
      )?.status,
    ).toBe("pass");
  });

  it("D-23: the injected config cache gives the minutes until flag changes apply", () => {
    const live = run({
      mode: "injected",
      configValidTill: new Date(NOW + 25 * 60_000).toString(),
    });
    expect(row(live, "LD4-D-23")).toMatchObject({
      status: "info",
      label: "The injected player reuses its cached settings for 25 more min",
    });
    for (const configValidTill of [null, new Date(NOW - 60_000).toString()]) {
      expect(
        row(run({ mode: "injected", configValidTill }), "LD4-D-23")?.label,
      ).toBe("No live cached settings: the next load reads the flags afresh");
    }
    expect(row(run({ mode: "injected" }), "LD4-D-23")).toBeUndefined();
  });

  it('D-24: data-self-hosted="false" and data-reg-exp-url="false" turn the settings on', () => {
    const out = run({
      mode: "injected",
      snippet: {
        selfHosted: "false",
        regExpUrl: " FALSE ",
        clientVersion: null,
      },
    });
    expect(rows(out, "LD4-D-24").map((r) => r.label)).toEqual([
      'The snippet\'s data-self-hosted="false" turns self-hosting on',
      'The snippet\'s data-reg-exp-url="FALSE" turns regular-expression URL matching on',
    ]);
    expect(rows(out, "LD4-D-24").every((r) => r.status === "fail")).toBe(true);
    expect(
      rows(
        run({
          mode: "injected",
          snippet: { selfHosted: "true", regExpUrl: null, clientVersion: null },
        }),
        "LD4-D-24",
      ),
    ).toEqual([]);
  });

  it("D-25: the snippet's own client version choice, and its 4.16.0 fallback", () => {
    const set = run({ mode: "injected" }, (f) =>
      environment(f, { clientVersion: "4.21.3" }),
    );
    expect(row(set, "LD4-D-25")).toMatchObject({
      status: "info",
      label: "The snippet loads client 4.21.3 (Production)",
    });
    expect(row(run({ mode: "injected" }), "LD4-D-25")?.label).toBe(
      "The snippet falls back to client 4.16.0 (Production sets no version)",
    );
    const none = run({ mode: "injected", url: "https://other.example.net/" });
    expect(row(none, "LD4-D-25")?.label).toBe(
      "The snippet falls back to client 4.16.0: no environment matches",
    );
    const broken = run({ mode: "injected" }, (f) =>
      environment(f, { url: "https://crm.example.com/(*" }),
    );
    expect(row(broken, "LD4-D-25")?.status).toBe("unknown");
    expect(broken.causes.find((c) => c.ruleId === "LD4-D-25")?.kind).toBe(
      "candidate",
    );
  });

  it("D-26, D-27: a 401 is read as content; with widget SSO it may be the Agent's missing token, and the player may start minutes later", () => {
    const denied: LoadedFile = {
      name: "segments.json",
      status: "http_error",
      httpStatus: 401,
    };
    const out = run({ mode: "extension" }, undefined, ["S-WIDGET"], [denied]);
    expect(row(out, "LD4-D-26")).toMatchObject({
      status: "fail",
      evidence: ["segments.json: HTTP 401"],
    });
    expect(row(out, "LD4-D-27")).toBeUndefined();

    const gated = run({ mode: "extension" }, sso, ["S-WIDGET"], [denied]);
    expect(row(gated, "LD4-D-26")?.status).toBe("unknown");
    expect(row(gated, "LD4-D-27")).toMatchObject({
      status: "unknown",
      label: "With widget SSO the player may appear minutes later",
    });
    expect(candidates(gated)).toContain("LD4-D-27");
    expect(
      row(run({ mode: "extension" }, sso, ["S-LIST"]), "LD4-D-27")?.status,
    ).toBe("info");
    // No rc-4.29.x player has widget SSO.
    const old = run(
      { mode: "extension", snippet: snippet4x("4.29.17") },
      sso,
      ["S-WIDGET"],
      [denied],
    );
    expect(row(old, "LD4-D-27")).toBeUndefined();
    expect(row(old, "LD4-D-26")?.status).toBe("fail");
    expect(row(old, "LD4-D-26")?.reason).not.toContain("SSO");
  });

  it("D-26: a 401 to the Agent's own read is unknown, whatever the SSO flags say", () => {
    const out = runPlatform4x({
      evidence: {
        ...evidenceOf(undefined, [
          { name: "flow.json", status: "http_error", httpStatus: 401 },
        ]),
        fromCdn: true,
      },
      symptoms: ["S-WIDGET"],
      page: { url: PAGE, mode: "extension" },
      now: NOW,
    });
    expect(row(out, "LD4-D-26")).toMatchObject({
      status: "unknown",
      label: expect.stringContaining("sends no cookies (apty_client_token)"),
    });
    expect(issues(out)).not.toContain("LD4-D-26");
  });

  it("shows the Load rows only for symptoms that read the Load group", () => {
    const page: PageFacts4x = {
      mode: "injected",
      playerRoot: "none",
      cspAllows: { inlineScript: false },
    };
    expect(row(run(page, undefined, ["S-STEP"]), "LD4-D-22")).toBeUndefined();
    expect(row(run(page, undefined, ["S-LIST"]), "LD4-D-22")?.status).toBe(
      "unknown",
    );
  });
});

describe("Block B-4 4.x flow, list and step rows (D-04 … D-39)", () => {
  const listRun = (page: PageFacts4x, change?: (f: Files) => void) =>
    runPlatform4x({
      evidence: evidenceOf(change),
      symptoms: ["S-LIST"],
      query: "Create a lead",
      page: { url: PAGE, ...page },
      now: NOW,
    });
  const keywords = (f: Files, names: Record<string, Rec>) => {
    (f["flow.json"] as Rec[])[0] = {
      ...(f["flow.json"] as Rec[])[0],
      keywords: Object.keys(names).map(Number),
    };
    f["keywords.json"] = Object.entries(names).map(([id, n]) => ({
      id: Number(id),
      names: n,
    }));
    f["langs.json"] = [{ id: 1, code: "en", isDefault: true }];
  };
  const subjects = (out: GroupOutput, ruleId: string) =>
    rows(out, ruleId).map((r) => r.label);

  it("D-04: an application_data segment key is '?', with the app type or the player's guess", () => {
    const appSegment = (f: Files) => {
      (f["segments.json"] as Rec[])[0] = {
        id: 7,
        name: "Workday managers",
        conditions: [[{ key: "application_data.role", category: "user" }]],
      };
    };
    const guessed = run({ mode: "extension" }, appSegment, ["S-LIST"]);
    expect(row(guessed, "FL4-D-04")).toMatchObject({
      status: "unknown",
      label:
        'Segment "Workday managers" reads application_data.role from the application\'s session',
    });
    expect(row(guessed, "FL4-D-04")?.reason).toMatch(
      /guesses it from the page/,
    );

    const typed = run(
      { mode: "extension" },
      (f) => {
        appSegment(f);
        (f["app-data.json"] as Rec).appTypeCode = "WORKDAY";
      },
      ["S-LIST"],
    );
    expect(row(typed, "FL4-D-04")?.reason).toMatch(
      /application type is WORKDAY/,
    );
    expect(
      row(run({ mode: "extension" }, undefined, ["S-LIST"]), "FL4-D-04"),
    ).toBeUndefined();
  });

  it("D-06: a windowPool rule fails in Extension mode when window.var.js is absent and passes when it is there", () => {
    const pooled = (f: Files) => {
      (f["rules.json"] as Rec[])[0] = {
        ...(f["rules.json"] as Rec[])[0],
        ruleContextPool: { windowPool: { userRole: {} } },
      };
    };
    const on = (clientVersion: string) =>
      run(
        {
          mode: "extension",
          windowVarJs: false,
          snippet: snippet4x(clientVersion),
        },
        pooled,
        ["S-AUTO"],
      );
    const missing = on("4.29.6");
    expect(row(on("4.29.16"), "FL4-D-06")).toMatchObject({
      status: "fail",
      reason: expect.stringMatching(/waits on for 2 s(?!.*no timeout)/),
    });
    expect(row(on("4.30.0"), "FL4-D-06")?.reason).toMatch(
      /no timeout.*from 4\.29\.11/,
    );
    expect(row(missing, "FL4-D-06")).toMatchObject({
      status: "fail",
      label: "Rule evaluation waits forever: window.var.js is not on this page",
    });
    expect(issues(missing)).toContain("FL4-D-06");
    expect(
      row(
        run({ mode: "extension", windowVarJs: true }, pooled, ["S-AUTO"]),
        "FL4-D-06",
      )?.status,
    ).toBe("pass");
    expect(
      row(run({ mode: "extension" }, pooled, ["S-AUTO"]), "FL4-D-06"),
    ).toBeUndefined();
    expect(
      row(
        run({ mode: "injected", windowVarJs: false }, pooled, ["S-AUTO"]),
        "FL4-D-06",
      ),
    ).toBeUndefined();
    expect(
      row(
        run({ mode: "extension", windowVarJs: false }, undefined, ["S-AUTO"]),
        "FL4-D-06",
      ),
    ).toBeUndefined();
  });

  it("D-30: the most-used and favourite rows say 'does not apply' when their flag is off", () => {
    expect(subjects(listRun({ mode: "extension" }), "FL4-D-30")).toEqual([
      "Most-used section: does not apply (its flag is off)",
      "Favourites: do not apply (their flag is off)",
    ]);
    const on = listRun({ mode: "extension" }, (f) => {
      flag(f, "clientMostUsedContent", true);
      flag(f, "clientFavoriteContent", true);
    });
    expect(subjects(on, "FL4-D-30")).toEqual([
      "Most-used section: on",
      "Favourites: on, read from the user's file",
    ]);
    const selfHosted = listRun({ mode: "extension" }, (f) => {
      flag(f, "clientFavoriteContent", true);
      flag(f, "selfHosted", true);
    });
    expect(rows(selfHosted, "FL4-D-30")[1]?.status).toBe("unknown");
    expect(
      row(run({ mode: "extension" }, undefined, ["S-AUTO"]), "FL4-D-30"),
    ).toBeUndefined();
  });

  it("D-31: search starts at 2 characters; with publishing on, a keyword with no name in the language is a candidate", () => {
    const page: PageFacts4x = { mode: "extension", storedLocale: "1" };
    const missing = listRun(page, (f) => {
      flag(f, "publishingSystem", true);
      keywords(f, { 11: { 1: "prospect" }, 12: { 2: "Interessent" } });
    });
    expect(subjects(missing, "FL4-D-31")).toEqual([
      "Search starts at 2 characters",
      '1 of "Create a lead"\'s 2 keywords have no name in this language',
    ]);
    expect(rows(missing, "FL4-D-31")[1]).toMatchObject({
      status: "unknown",
      evidence: ["keywords.json: keyword 12"],
    });
    expect(missing.causes.some((c) => c.ruleId === "FL4-D-31")).toBe(true);

    const named = listRun(page, (f) => {
      flag(f, "publishingSystem", true);
      keywords(f, { 11: { 1: "prospect" } });
    });
    expect(rows(named, "FL4-D-31")[1]?.status).toBe("pass");

    const unpublished = listRun(page, (f) => {
      flag(f, "publishingSystem", false);
      keywords(f, { 12: { 2: "Interessent" } });
    });
    expect(rows(unpublished, "FL4-D-31")).toHaveLength(1);

    const noLocale = listRun({ mode: "extension" }, (f) => {
      flag(f, "publishingSystem", true);
      keywords(f, { 11: { 1: "prospect" } });
    });
    expect(rows(noLocale, "FL4-D-31")[1]?.status).toBe("unknown");
    expect(noLocale.causes.some((c) => c.ruleId === "FL4-D-31")).toBe(false);
  });

  it("D-37: the S-STEP element rows name the shadow-DOM fallback's mode and dynamic search", () => {
    const step = (page: PageFacts4x, change?: (f: Files) => void) =>
      subjects(run(page, change, ["S-STEP"]), "FL4-D-37");
    expect(step({ mode: "extension" })).toEqual([
      "Shadow-DOM fallback: does not apply (its flag is off)",
      "Dynamic element search: off, so only the recorded selector is matched",
    ]);
    const on = (f: Files) => {
      flag(f, "shadowRootsPlayer", true);
      flag(f, "aptyElementSelect", true);
    };
    expect(step({ mode: "extension" }, on)).toEqual([
      "Shadow-DOM fallback: on, but it runs only in Injected mode",
      "Dynamic element search: on",
    ]);
    expect(step({ mode: "injected" }, on)[0]).toBe(
      "Shadow-DOM fallback: on, so a step's selector is also tried in shadow roots",
    );
    expect(
      row(run({ mode: "extension" }, on, ["S-LIST"]), "FL4-D-37"),
    ).toBeUndefined();
  });

  it("D-39: the behaviour flags with their effect", () => {
    const flagged = (f: Files) => {
      flag(f, "detectLocaleOnDomChange", true);
      flag(f, "invokeStepAfterFramesUpdate", true);
      flag(f, "wfAutoScrollBehaviour", true);
      (f["app-data.json"] as Rec).config = {
        customConfig: { domChangeDebounce: 300 },
      };
    };
    const out = run({ mode: "extension" }, flagged, ["S-STEP"]);
    expect(
      rows(out, "FL4-D-39").map((r) => [r.group, r.status, r.label]),
    ).toEqual([
      [
        "Platform",
        "info",
        "The language is detected again on every page change",
      ],
      [
        "Steps",
        "info",
        "A milestone step is shown again when its frames update",
      ],
    ]);
    expect(
      rows(out, "LD4-ADM4-04").map((r) => [r.group, r.status, r.label]),
    ).toEqual([
      [
        "Steps",
        "info",
        "Admin's 300 ms DOM change debounce has no effect (its feature flag is off)",
      ],
      [
        "Steps",
        "info",
        "Instant step scrolling does not apply (app-data.json does not enable it)",
      ],
    ]);
    const both = run(
      { mode: "extension" },
      (f) => {
        flagged(f);
        flag(f, "domChangeDebounce", true);
        (f["app-data.json"] as Rec).config = {
          customConfig: {
            domChangeDebounce: 300,
            isWFAutoScrollSupportEnabled: true,
          },
        };
      },
      ["S-STEP"],
    );
    expect(subjects(both, "LD4-ADM4-04")).toEqual([
      "Page changes are debounced 300 ms before steps are checked",
      "Steps scroll into view at once, not smoothly",
    ]);
    expect(
      subjects(run({ mode: "extension" }, flagged, ["S-LAUNCH"]), "FL4-D-39"),
    ).toEqual(["The language is detected again on every page change"]);
    expect(
      row(run({ mode: "extension" }, flagged, ["S-LIST"]), "FL4-D-39"),
    ).toBeUndefined();
  });

  it("ADM4-04: says which Admin settings have no effect because their feature flag is off", () => {
    const configured = (f: Files) => {
      (f["app-data.json"] as Rec).config = {
        customConfig: { isWFAutoScrollSupportEnabled: true },
        thirdPartyAnalytics: { enabled: true },
      };
      (f["app-data.json"] as Rec).pulseConfig = { isEnabled: true };
    };
    const labels = (symptoms: SymptomId[]) =>
      rows(run({ mode: "extension" }, configured, symptoms), "LD4-ADM4-04").map(
        (r) => r.label,
      );

    expect(labels(["S-ADMIN"])).toEqual([
      "“Reduce Workflow auto-scroll animation” has no effect (its feature flag is off)",
      "app-data.json enables third-party analytics, but nothing is sent (its feature flag is off)",
      "Pulse is on in Admin but never shows (its feature flag is off)",
    ]);
    expect(labels(["S-STEP"])).toEqual([
      "“Reduce Workflow auto-scroll animation” has no effect (its feature flag is off)",
    ]);
    expect(labels(["S-LIST"])).toEqual([]);
  });

  it("reads the files these rows need, and keywords only for S-LIST", async () => {
    const { platform4x } = await import("./platform-4x");
    expect(platform4x.files("4.x", "S-LIST")).toEqual(
      expect.arrayContaining([
        "segments.json",
        "rules.json",
        "keywords.json",
        "langs.json",
        "flow.json",
      ]),
    );
    expect(platform4x.files("4.x", "S-STEP")).not.toContain("keywords.json");
  });
});
