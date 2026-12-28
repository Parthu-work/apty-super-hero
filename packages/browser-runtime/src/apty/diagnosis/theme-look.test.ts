import type { AptyVersion } from "@apty/agent-core";
import { describe, expect, it } from "vitest";
import type { Look } from "./check-group.js";
import { evidenceFrom } from "./diagnosis-test-utils.js";
import { pageRules } from "./theme-4x.js";
import { blended, contrast, isLightColour } from "./theme-colours.js";
import { runTheme4x, runTheme5x } from "./theme-rows.js";

const DEFAULT = "th-default";
const theme = (id: string, name: string, more = {}) => ({
  id,
  name,
  mode: "LIGHT",
  dialog: { backgroundColor: "#ffffff" },
  palette: { primary: "#0000ff", secondary: "#0000ff" },
  typography: { fontFamily: "Inter", textPrimaryColor: "#111111" },
  customCSS: null,
  ...more,
});
const tip = (id: string, name: string, themeId: string | number | null) => ({
  id,
  sourceId: id,
  name,
  themeId,
});

function run(
  version: AptyVersion,
  look: Omit<Look, "message"> & { message?: string },
  files: Record<string, unknown>,
  more = {},
) {
  const input = {
    evidence: { ...evidenceFrom(files), ...more },
    symptoms: ["S-LOOK"],
    look: { message: "the look is wrong", ...look },
    now: 0,
    page: {},
  } as never;
  const out = version === "4.x" ? runTheme4x(input) : runTheme5x(input);
  return out.causes.map((c) => ({ id: c.ruleId, kind: c.kind, of: c.summary }));
}

const on5x = (
  look: Parameters<typeof run>[1],
  own: object[],
  tooltips: object[] = [],
  more = {},
) =>
  run(
    "5.x",
    look,
    {
      "app-data.json": { defaultThemeId: DEFAULT },
      "theme.json": own,
      "themes/default-themes.json": [],
      "tooltip.json": tooltips,
    },
    more,
  );

const on4x = (
  look: Parameters<typeof run>[1],
  files: Record<string, unknown>,
  publishing = true,
) =>
  run("4.x", look, {
    "feature-flag.json": {
      publishingSystem: { key: "PublishingSystem", status: publishing },
    },
    ...files,
  });

describe("5.x: a theme that is not published", () => {
  const gone = tip("t1", "Owner help", "th-gone");
  const fine = tip("t2", "Stage help", DEFAULT);
  const own = [theme(DEFAULT, "Acme")];

  it("is the cause for the item named, and only possible when some other items have it", () => {
    const named = on5x(
      {
        kind: "tooltip",
        message: 'the "Owner help" tooltip is the wrong colour',
      },
      own,
      [gone, fine],
    );
    expect(named).toMatchObject([{ id: "TH5-01", kind: "issue" }]);
    expect(on5x({}, own, [gone, fine])).toMatchObject([
      { id: "TH5-01", kind: "candidate" },
    ]);
  });

  it("says nothing of an item the message does not name", () => {
    const other = on5x(
      {
        kind: "tooltip",
        message: 'the "Stage help" tooltip is the wrong colour',
      },
      own,
      [gone, fine],
    );
    expect(other).toEqual([]);
  });
});

it("5.x: themes that were not read are never called fine", () => {
  const out = run("5.x", {}, { "app-data.json": { defaultThemeId: DEFAULT } });
  expect(out).toMatchObject([{ id: "TH5-03", kind: "candidate" }]);
  expect(out[0]?.of).toContain("not checked");
});

describe("5.x: colours the player does not draw as stored", () => {
  const grey = (more = {}) =>
    theme(DEFAULT, "Acme", {
      typography: { fontFamily: "Inter", textPrimaryColor: "#cccccc" },
      ...more,
    });

  it("states a text colour it replaces only when the text is what is wrong", () => {
    expect(on5x({ about: "text" }, [grey()])[0]?.kind).toBe("issue");
    expect(on5x({ about: "colour" }, [grey()])[0]?.kind).toBe("candidate");
    expect(on5x({ about: "button" }, [grey()])).toEqual([]);
  });

  it("does not judge a theme that follows the device's dark mode", () => {
    expect(on5x({ about: "text" }, [grey({ dark: {} })])).toEqual([]);
  });
});

it("5.x: a font is a stated cause only for a question about fonts", () => {
  const own = [theme(DEFAULT, "Acme", { typography: { fontFamily: "Brand" } })];
  expect(on5x({ about: "font" }, own)[0]?.kind).toBe("issue");
  expect(on5x({}, own)[0]?.kind).toBe("candidate");
  expect(on5x({ about: "colour" }, own)).toEqual([]);
});

it("5.x: which colour a button takes follows the Client's release", () => {
  const own = [
    theme(DEFAULT, "Acme", {
      palette: { primary: "#0000ff", secondary: "#ff0000" },
    }),
  ];
  const drawn = (playerRelease: string) =>
    on5x({ about: "button" }, own, [], { playerRelease })[0]?.of;
  expect(drawn("5.2.4")).toContain("in the secondary colour (#ff0000)");
  expect(drawn("5.2.5")).toContain("in the primary colour (#0000ff)");
});

describe("4.x themes", () => {
  const themes = (list: object[]) => ({ "themes.json": { themes: list } });
  const acme = { id: 7, name: "Acme", isDefault: true };

  it("have no fallback for a theme that is not published; none and -1 are the default", () => {
    const asked = (themeId: number | null) =>
      on4x(
        { kind: "tooltip", message: "the Owner help tooltip is unstyled" },
        {
          ...themes([acme]),
          "tooltip.json": [tip("t1", "Owner help", themeId)],
        },
      );
    expect(asked(9)).toMatchObject([{ id: "TH4-01", kind: "issue" }]);
    expect(asked(-1)).toEqual([]);
    expect(asked(null)).toEqual([]);
    expect(asked(7)).toEqual([]);
  });

  it("are not judged from the file when publishing is off", () => {
    const out = on4x({}, themes([]), false);
    expect(out).toMatchObject([{ id: "TH4-03", kind: "candidate" }]);
  });
});

it("custom CSS selectors for the page are told from Apty's own", () => {
  const css = `
    /* .hidden-in-comment { } */
    .letznav-dialog button, #ln-5-1 { color: red }
    @media (max-width: 600px) { header .nav, .apty-x { top: 0 } }
    @keyframes spin { from { top: 0 } 50% { top: 1px } to { top: 0 } }`;
  expect(pageRules(css)).toEqual({ count: 1, tags: ["header"] });
});

it("A8: no text of custom-css.css is in the answer about it", () => {
  const css = `button[title="jane.doe@example.com"], .tok-zq81 td { color: red }`;
  const evidence = evidenceFrom({ "feature-flag.json": {} });
  evidence.files["custom-css.css"] = {
    name: "custom-css.css",
    status: "ok",
    httpStatus: 200,
    text: css,
  };
  const out = runTheme4x({
    evidence,
    symptoms: ["S-LOOK"],
    look: { message: "our page looks broken", about: "page" },
    now: 0,
    page: {},
  } as never);
  expect(out.causes[0]?.summary).toContain("2 rules");
  expect(out.causes[0]?.summary).toContain("(button, td)");
  expect(JSON.stringify(out)).not.toMatch(/jane\.doe|tok-zq81/);
});

describe("theme colours", () => {
  it("read hex colours of every length and nothing else", () => {
    expect(isLightColour("#fff")).toBe(true);
    expect(isLightColour("#101828ff")).toBe(false);
    expect(isLightColour("rgb(1,2,3)")).toBeUndefined();
    expect(isLightColour("#12345")).toBeUndefined();
  });

  it("blend and compare as the player does", () => {
    expect(blended("#000000", "white", 0.9)).toBe("#e6e6e6");
    expect(blended("#ffffff", "black", 0.02)).toBe("#fafafa");
    expect(contrast("#000", "#fff")).toBeCloseTo(21, 5);
  });
});
