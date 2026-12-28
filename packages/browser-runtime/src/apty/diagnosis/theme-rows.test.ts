import { describe, expect, it } from "vitest";
import type { GroupOutput } from "./check-group";
import { evidenceFrom } from "./diagnosis-test-utils";
import { runTheme4x, runTheme5x, theme4x, theme5x } from "./theme-rows";

function run4x(
  css: string | undefined,
  flags = {},
  symptoms = ["S-PAGE"],
): GroupOutput {
  const evidence = evidenceFrom({ "feature-flag.json": flags });
  if (css !== undefined) {
    evidence.files["custom-css.css"] = {
      name: "custom-css.css",
      status: "ok",
      httpStatus: 200,
      text: css,
    };
  }
  return runTheme4x({
    evidence,
    symptoms: symptoms as never,
    page: {},
    now: 0,
  } as never);
}

const row = (out: GroupOutput, ruleId: string) =>
  out.rows.find((r) => r.ruleId === ruleId);

describe("theme, custom CSS and font rows", () => {
  it("run for S-PAGE and S-WIDGET only, each on its version", () => {
    expect(theme4x.files("4.x", "S-PAGE")).toContain("custom-css.css");
    expect(theme4x.files("5.x", "S-PAGE")).toEqual([]);
    expect(theme5x.files("5.x", "S-WIDGET")).toEqual([
      "app-data.json",
      "theme.json",
      "themes/default-themes.json",
    ]);
    expect(run4x(".a { color: red }", {}, ["S-KC"])).toEqual({
      rows: [],
      causes: [],
    });
  });

  it("D-11: no row or cause carries the style sheet's text (A8: read, never shown or sent)", () => {
    const out = run4x(
      '.x::before { content: "<b>Ask jane.doe@example.com tok-zq81</b>"; }',
    );
    expect(row(out, "TH4-D-11")).toBeDefined();
    const shown = JSON.stringify(out);
    expect(shown).not.toContain("jane.doe@example.com");
    expect(shown).not.toContain("tok-zq81");
  });

  it('D-11: custom CSS with a "<" is a candidate for broken rules; without one it applies once per load', () => {
    const broken = run4x(
      '.x::before { content: "<b>"; } .w > span { color: red; }',
    );
    expect(row(broken, "TH4-D-11")?.status).toBe("unknown");
    expect(broken.causes.find((c) => c.ruleId === "TH4-D-11")?.kind).toBe(
      "candidate",
    );
    expect(row(run4x(".w > span { color: red; }"), "TH4-D-11")?.status).toBe(
      "info",
    );
    expect(row(run4x("   "), "TH4-D-11")).toBeUndefined();
    expect(row(run4x(undefined), "TH4-D-11")).toBeUndefined();
  });

  it("D-40: themes come from themes.json with publishing on, else the API", () => {
    expect(
      row(run4x(undefined, { publishingSystem: { status: true } }), "TH4-D-40")
        ?.label,
    ).toContain("themes.json");
    expect(row(run4x(undefined), "TH4-D-40")?.label).toContain("API");
  });

  it("C-21: 5.x fonts are not checked against the page's policy; the closed widget follows the theme", () => {
    const out = runTheme5x({
      evidence: { ...evidenceFrom({}), playerRelease: "5.2.4" },
      symptoms: ["S-WIDGET"],
      page: {},
      now: 0,
    } as never);
    expect(out.rows.map((r) => [r.ruleId, r.status])).toEqual([
      ["TH5-C-21", "unknown"],
      ["TH5-C-21", "info"],
    ]);
    expect(out.causes).toEqual([]);
    expect(out.rows[1]?.label).toContain("follows the theme");
  });

  it("C-21: from 5.2.5 the closed widget is always the Need Help pill", () => {
    const label = (playerRelease?: string) =>
      runTheme5x({
        evidence: { ...evidenceFrom({}), playerRelease },
        symptoms: ["S-WIDGET"],
        page: {},
        now: 0,
      } as never).rows[1]?.label;
    expect(label("5.2.5")).toBe("The closed widget is the Need Help pill");
    expect(label()).toContain("depends on the Client version");
  });
});
