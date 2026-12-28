/**
 * How 5.x content looks (S-LOOK), decided from the published themes
 * (apty-dap at rc-5.2.5; the manifest's TH5 rows hold the lines).
 *
 * The player puts `themes/default-themes.json` before the application's
 * `theme.json` and takes the first match. An item whose theme is in neither
 * gets the application's default theme, without a message. The widget and
 * its checklist always use the default theme.
 */
import { BUTTONS_PRIMARY_FROM, changedIn5x } from "@apty/agent-core";
import type { Finding, GroupInputBase, Look } from "./check-group.js";
import {
  fileOf,
  isRead,
  isRec,
  jsonOf,
  labelOf,
  type Rec,
  records,
  text,
} from "./pack-kit.js";
import {
  blended,
  contrast,
  isLightColour,
  readableOn,
} from "./theme-colours.js";
import { saidOf, type Themed, themedItems, uses } from "./themed-items.js";
import type { ContentKind, RuleId } from "./types.js";

export const DEFAULT_THEMES = "themes/default-themes.json";
const THEMED: readonly ContentKind[] = [
  "tooltip",
  "launcher",
  "validation",
  "announcement",
  "workflow",
  "checklist",
  "knowledgeContent",
];
/** The theme a migration from 4.x, and a new application, start on. */
const APTY_LIGHT = "019c90db-c1e8-718d-b98c-7da5f77ac837";
/** `font-family.mapper.ts`: any other name is drawn in the browser's sans-serif. */
const FONTS = [
  "DM Sans",
  "Inter",
  "Montserrat",
  "Noto Sans",
  "Noto Serif",
  "Nunito",
  "Roboto",
];
const READABLE = 4.5;
const MOST_THEMES = 3;

const row = (ruleId: RuleId, subject: string) => ({
  ruleId,
  condition: `${ruleId}/5x`,
  group: "Platform" as const,
  subject,
});
const POSSIBLE = { status: "unknown", candidate: true } as const;
const FAILS = { status: "fail" } as const;

/** The rows of a themes file, `[]` when it is not published (the player's own fallback). */
function themesIn(input: GroupInputBase, name: string): Rec[] | undefined {
  const file = fileOf(input.evidence, name);
  if (isRead(file)) return records(file.json);
  return file.status === "http_error" && file.httpStatus === 404
    ? []
    : undefined;
}

/** @internal */
export function defaultThemeIdOf(appData: unknown): string | undefined {
  return isRec(appData) ? text(appData.defaultThemeId) : undefined;
}

interface Used {
  theme: Rec;
  /** The items drawn in it; none for the widget. */
  by: Themed["items"];
}

interface Themes {
  builtIn: Rec[];
  own: Rec[];
  standard: Rec;
}

const section = (theme: Rec, name: string): Rec =>
  isRec(theme[name]) ? (theme[name] as Rec) : {};
const isBuiltIn = (theme: Rec, themes: Themes) => !themes.own.includes(theme);

function themeOf(item: Rec, themes: Themes): Rec | undefined {
  const id = text(item.themeId);
  if (!id) return themes.standard;
  return [...themes.builtIn, ...themes.own].find((t) => t.id === id);
}

function missingTheme(asked: Themed, themes: Themes): Finding[] {
  const lost = asked.items.filter((i) => !themeOf(i.of, themes));
  if (lost.length === 0) return [];
  const all = asked.named || lost.length === asked.items.length;
  return [
    {
      ...row("TH5-01", "theme"),
      label: "The theme of the content is published",
      ...(all ? FAILS : POSSIBLE),
      reason: `${saidOf(lost, asked)} ${uses(lost)} a theme that is in neither theme.json nor Apty's built-in themes. The player draws the application's default theme "${labelOf(themes.standard)}" in its place and says nothing.`,
      fix: "In Studio, choose a theme that exists for the item, publish it, and reload the page.",
      evidence: lost
        .slice(0, MOST_THEMES)
        .map((i) => `${i.name}: theme ${text(i.of.themeId) ?? ""}`),
    },
  ];
}

/** Content in Apty's built-in theme, or in another theme than the one that was changed. */
function otherTheme(
  { theme, by }: Used,
  asked: Themed,
  themes: Themes,
  input: GroupInputBase,
): Finding[] {
  const look = input.look as Look;
  const builtIn = isBuiltIn(theme, themes);
  const standard = theme === themes.standard;
  if (!builtIn && (standard || !look.changed)) return [];
  const name = `"${labelOf(theme)}"`;
  const own = `"${labelOf(themes.standard)}"`;
  const what = by.length > 0 ? saidOf(by, asked) : "The widget";
  const verb = by.length > 0 ? uses(by) : "uses";
  const moved =
    input.migrated && theme.id === APTY_LIGHT
      ? " A move from 4.x puts every tooltip, launcher, announcement, validation and workflow on this theme, and brings no 4.x theme or custom CSS along."
      : "";
  return [
    {
      ...row("TH5-02", String(theme.id)),
      label: "The content uses a theme of yours",
      ...POSSIBLE,
      reason: standard
        ? `${what} ${verb} the application's default theme, which is Apty's built-in ${name}. It holds Apty's colours and fonts, so yours cannot show.${moved}`
        : `${what} ${verb} ${builtIn ? "Apty's built-in theme" : "the theme"} ${name}, not the application's default theme ${own}. A change to ${own} shows on the widget and on content set to the default theme, and not here.${moved}`,
      fix: standard
        ? "In Admin, make your own theme the application's default theme, or choose it for the item in Studio. Then publish and reload the page."
        : `In Studio, choose ${builtIn && !isBuiltIn(themes.standard, themes) ? own : "the theme you want"} for the item and publish it, or change ${name} itself.`,
      evidence: [
        `default theme: ${own}`,
        `theme in use: ${name}${builtIn ? " (built in)" : ""}`,
      ],
    },
  ];
}

/** The colours and the font as stored, for the SE to compare with what they expect. */
function storedLook({ theme, by }: Used, asked: Themed): Finding {
  const palette = section(theme, "palette");
  const type = section(theme, "typography");
  const stored = [
    ["primary", palette.primary],
    ["secondary", palette.secondary],
    ["background", section(theme, "dialog").backgroundColor],
    ["text", type.textPrimaryColor],
    ["font", type.fontFamily],
  ].flatMap(([what, value]) => (text(value) ? [`${what} ${value}`] : []));
  return {
    ...row("TH5-03", String(theme.id)),
    label: `${by.length > 0 ? saidOf(by, asked) : "The widget"}: theme "${labelOf(theme)}"`,
    status: "info",
    reason:
      stored.length > 0
        ? `Published as: ${stored.join(", ")}. Compare it with the look you expect.`
        : "Its colours are not in the published file.",
  };
}

function fontNotDrawn({ theme }: Used, about: Look["about"]): Finding[] {
  const font = text(section(theme, "typography").fontFamily);
  if (!font || FONTS.includes(font) || (about && about !== "font")) return [];
  return [
    {
      ...row("TH5-04", String(theme.id)),
      label: "The theme's font is one the player has",
      ...(about ? FAILS : POSSIBLE),
      reason: `The theme "${labelOf(theme)}" asks for the font "${font}". The player has ${FONTS.join(", ")}; any other name is drawn in the browser's own sans-serif font.`,
      fix: "In Admin, choose one of these fonts in the theme, publish and reload the page.",
      evidence: [`theme "${labelOf(theme)}": font ${font}`],
    },
  ];
}

/** 5.x custom CSS is a field of a theme; it reaches the content drawn in that theme and nothing else. */
function customCss(used: readonly Used[], asked: Themed): Finding[] {
  const without = used.filter((u) => !text(u.theme.customCSS)?.trim());
  const reach =
    "It is added inside Apty's own shadow root: it styles only what is drawn in that theme, it cannot style the page, and the page's CSS cannot style Apty.";
  const [first] = without;
  if (!first) {
    return [
      {
        ...row("TH5-05", "custom-css"),
        label: "The theme in use has custom CSS",
        status: "pass",
        reason: reach,
      },
    ];
  }
  const what = first.by.length > 0 ? saidOf(first.by, asked) : "The widget";
  const verb = first.by.length > 0 ? uses(first.by) : "uses";
  return [
    {
      ...row("TH5-05", "custom-css"),
      label: "The theme in use has custom CSS",
      ...(without.length === used.length ? FAILS : POSSIBLE),
      reason: `${what} ${verb} the theme "${labelOf(first.theme)}", which has no custom CSS published. On 5.x custom CSS belongs to a theme and reaches only the content that uses it.`,
      fix: `In Admin, add the CSS to the theme "${labelOf(first.theme)}"${first.by.length > 0 ? ", or choose the theme that has it for the item in Studio" : ""}. Then publish and reload the page.`,
      evidence: without.map(
        (u) => `theme "${labelOf(u.theme)}": customCSS is empty`,
      ),
    },
  ];
}

/** `deriveSurfaceColor` and `backgroundPaper`: a background that does not fit the theme's mode is shifted by 90%. */
function surfaceOf(theme: Rec) {
  const stored = text(section(theme, "dialog").backgroundColor);
  if (!stored) return undefined;
  const dark = theme.mode === "DARK";
  const light = isLightColour(stored);
  if (light === undefined) return undefined;
  const shifted = light === dark;
  const base = shifted
    ? blended(stored, dark ? "black" : "white", 0.9)
    : stored;
  const drawn =
    base && blended(base, dark ? "white" : "black", dark ? 0.06 : 0.02);
  return drawn ? { stored, shifted, base, drawn, dark } : undefined;
}

function coloursReplaced({ theme }: Used, about: Look["about"]): Finding[] {
  // A theme with a dark look follows the device, so which colours apply is not in the file.
  const surface = isRec(theme.dark) ? undefined : surfaceOf(theme);
  if (!surface) return [];
  const name = `"${labelOf(theme)}"`;
  const mode = surface.dark ? "dark" : "light";
  const wanted = text(section(theme, "typography").textPrimaryColor);
  const ratio = wanted && contrast(wanted, surface.drawn);
  const found: Finding[] = [];
  if (surface.shifted && about !== "text" && about !== "button") {
    found.push({
      ...row("TH5-06", `${String(theme.id)}:background`),
      label: "The theme's background is drawn as stored",
      ...POSSIBLE,
      reason: `The theme ${name} is a ${mode} theme with a ${surface.dark ? "light" : "dark"} background (${surface.stored}). The player moves such a background 90% towards ${surface.dark ? "black" : "white"}, so it is drawn as about ${surface.base}.`,
      fix: `In Admin, set the theme's mode to ${surface.dark ? "light" : "dark"}, or choose a ${mode} background. Then publish and reload the page.`,
      evidence: [`theme ${name}: mode ${mode}, background ${surface.stored}`],
    });
  }
  if (ratio && ratio < READABLE && about !== "button") {
    found.push({
      ...row("TH5-06", `${String(theme.id)}:text`),
      label: "The theme's text colour is drawn as stored",
      ...(about === "text" ? FAILS : POSSIBLE),
      reason: `In the theme ${name} the text colour ${wanted} is too close to the background (contrast ${ratio.toFixed(1)}, the player needs ${READABLE}). The player draws the text ${readableOn(surface.drawn)} in its place.`,
      fix: "In Admin, choose a text colour that stands out more from the background. Then publish and reload the page.",
      evidence: [`theme ${name}: text ${wanted}, background ${surface.stored}`],
    });
  }
  return found;
}

/** The buttons of content take the secondary colour before BUTTONS_PRIMARY_FROM, and the primary from it. */
function buttonColour({ theme }: Used, input: GroupInputBase): Finding[] {
  const { primary, secondary } = section(theme, "palette");
  const release = input.evidence.playerRelease;
  if (!text(primary) || !text(secondary) || primary === secondary) return [];
  const older = changedIn5x(release, BUTTONS_PRIMARY_FROM);
  const drawn =
    older === "before"
      ? `Client ${release} paints them in the secondary colour (${secondary}). From ${BUTTONS_PRIMARY_FROM} they take the primary colour (${primary}).`
      : older === "after"
        ? `Client ${release} paints them in the primary colour (${primary}). Before ${BUTTONS_PRIMARY_FROM} they took the secondary colour (${secondary}), so an update of the Client changes them.`
        : `They take the secondary colour (${secondary}) before Client ${BUTTONS_PRIMARY_FROM}, and the primary colour (${primary}) from it.`;
  return [
    {
      ...row("TH5-07", String(theme.id)),
      label: "Which theme colour the buttons take",
      ...POSSIBLE,
      reason: `In the theme "${labelOf(theme)}" the two colours of a button differ by Client. ${drawn}`,
      fix: "In Admin, set the colour your Client uses to the one you want for buttons, publish and reload the page.",
      evidence: [
        `theme "${labelOf(theme)}": primary ${primary}, secondary ${secondary}`,
        `Client release ${release ?? "not read"}`,
      ],
    },
  ];
}

/** The player stops at a default theme it does not have (`mapThemes`), so nothing of Apty shows. */
export function defaultTheme5x(input: GroupInputBase): Finding[] {
  const id = defaultThemeIdOf(jsonOf(input.evidence, "app-data.json"));
  const builtIn = themesIn(input, DEFAULT_THEMES);
  const own = themesIn(input, "theme.json");
  if (!id || !builtIn || !own) return [];
  const base = {
    ruleId: "LD5-02" as const,
    condition: "G5-06",
    group: "Load" as const,
    subject: "default-theme",
    label: "The application's default theme is published",
  };
  if ([...builtIn, ...own].some((t) => t.id === id)) {
    return [{ ...base, status: "pass" }];
  }
  return [
    {
      ...base,
      ...FAILS,
      reason:
        "The application's default theme is in neither theme.json nor Apty's built-in themes, so the player stops (“No Default Theme available”) and shows nothing.",
      fix: "In Admin, set the application's default theme to an existing theme and publish.",
      evidence: [
        `app-data.json: defaultThemeId ${id}`,
        `theme.json: ${own.length} themes, not this one`,
        `${DEFAULT_THEMES}: ${builtIn.length} themes, not this one`,
      ],
    },
  ];
}

const NOT_READ = "The themes were not read, so how Apty looks is not checked.";

export function look5x(input: GroupInputBase): Finding[] {
  const { look } = input;
  if (!look) return [];
  if (look.about === "page-css") {
    return [
      {
        ...row("TH5-05", "page-css"),
        label: "The page's CSS cannot change how Apty looks",
        status: "pass",
        reason:
          "The 5.x player draws its content inside its own shadow root, which the page's style sheets do not reach.",
      },
    ];
  }
  if (look.about === "page") {
    return [
      {
        ...row("TH5-05", "page"),
        label: "Apty's theme and custom CSS cannot change the page",
        status: "pass",
        reason:
          "The 5.x player adds them inside its own shadow root, which the page's elements are not in. What can change the page is an application script.",
      },
    ];
  }
  const builtIn = themesIn(input, DEFAULT_THEMES);
  const own = themesIn(input, "theme.json");
  const defaultId = defaultThemeIdOf(jsonOf(input.evidence, "app-data.json"));
  if (!builtIn || !own || !defaultId) {
    return [
      {
        ...row("TH5-03", "themes"),
        label: "The published themes",
        ...POSSIBLE,
        reason: NOT_READ,
        fix: "Open the page with the 5.x Client running and check again. If it stays, collect theme.json and app-data.json from the Network tab.",
      },
    ];
  }
  const standard = [...builtIn, ...own].find((t) => t.id === defaultId);
  // `defaultTheme5x` says so: the player does not start.
  if (!standard) return [];
  const themes: Themes = { builtIn, own, standard };
  const asked = themedItems(input, "5.x", THEMED);
  const used = usedThemes(asked, themes);
  if (look.about === "css") {
    return [...missingTheme(asked, themes), ...customCss(used, asked)];
  }
  return [
    ...missingTheme(asked, themes),
    ...used
      .slice(0, MOST_THEMES)
      .flatMap((u) => [
        ...(look.about === "button" ? buttonColour(u, input) : []),
        ...otherTheme(u, asked, themes, input),
        ...fontNotDrawn(u, look.about),
        ...(look.about === "font" || look.about === "icon"
          ? []
          : coloursReplaced(u, look.about)),
        storedLook(u, asked),
      ]),
  ];
}

/** The themes the asked content is drawn in, most used first; the default theme when nothing is asked for. */
function usedThemes(asked: Themed, themes: Themes): Used[] {
  const byTheme = new Map<Rec, Themed["items"]>();
  for (const item of asked.items) {
    const theme = themeOf(item.of, themes) ?? themes.standard;
    byTheme.set(theme, [...(byTheme.get(theme) ?? []), item]);
  }
  if (byTheme.size === 0) return [{ theme: themes.standard, by: [] }];
  return [...byTheme]
    .map(([theme, by]) => ({ theme, by }))
    .sort((a, b) => b.by.length - a.by.length);
}
