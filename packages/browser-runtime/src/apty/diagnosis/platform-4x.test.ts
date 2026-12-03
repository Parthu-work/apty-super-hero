import type { SymptomId } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { capture, evidenceFrom, withTestRegex } from "./diagnosis-test-utils";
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

    const firefox = run({ mode: "extension", firefox: true });
    expect(row(firefox, "LD4-D-18")?.status).toBe("fail");
    expect(row(firefox, "LD4-D-18")?.reason).toMatch(/NOT VERIFIED/);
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
    const outside = run({ mode: "extension", selfHosted: true }, (f) =>
      environment(f, {
        hostedContentUrl: "http://content.example.org:8080/apty",
      }),
    );
    expect(row(outside, "LD4-D-20")).toMatchObject({
      status: "fail",
      label:
        "The Client needs CORS from the self-hosted content host content.example.org:8080 over HTTP",
    });
    expect(issues(outside)).toContain("LD4-D-20");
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
    expect(row(blocked, "LD4-D-22")?.status).toBe("fail");
    expect(issues(blocked)).toContain("LD4-D-22");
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
      status: "info",
      label: "With widget SSO the player may appear minutes later",
    });
  });

  it("shows the Load rows only for symptoms that read the Load group", () => {
    const page: PageFacts4x = {
      mode: "injected",
      playerRoot: "none",
      cspAllows: { inlineScript: false },
    };
    expect(row(run(page, undefined, ["S-STEP"]), "LD4-D-22")).toBeUndefined();
    expect(row(run(page, undefined, ["S-LIST"]), "LD4-D-22")?.status).toBe(
      "fail",
    );
  });
});
