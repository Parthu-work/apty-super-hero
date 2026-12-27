/**
 * How 4.x content looks (S-LOOK), decided from the published themes and
 * custom CSS (apty-assist `player3.0/src/` at bbb4cbc; the manifest's TH4
 * rows hold the lines).
 *
 * An item with no theme, or -1, takes the theme marked as default. An item
 * whose theme is not in themes.json gets that theme's class name and no
 * style: 4.x does not fall back. Apty is drawn in the page's own document,
 * so CSS reaches both ways.
 */
import {
  changedIn4x,
  THEME_CSS_ON_VALIDATION_ICON_FROM,
} from "@apty/agent-core";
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
import { clientVersionOf4x, type PageFacts4x } from "./page-facts-4x.js";
import { publishing4x } from "./publishing-4x.js";
import { saidOf, type Themed, themedItems, uses } from "./themed-items.js";
import type { ContentKind, RuleId } from "./types.js";

const THEMED: readonly ContentKind[] = [
  "tooltip",
  "launcher",
  "validation",
  "announcement",
  "workflow",
];
const MOST_THEMES = 3;

const row = (ruleId: RuleId, subject: string) => ({
  ruleId,
  condition: `${ruleId}/4x`,
  group: "Platform" as const,
  subject,
});
const POSSIBLE = { status: "unknown", candidate: true } as const;
const FAILS = { status: "fail" } as const;

interface Themes {
  all: Rec[];
  standard: Rec;
}

type Input = GroupInputBase & { page?: PageFacts4x };

const isDefaultId = (id: unknown) => !id || Number(id) === -1;

const themeOf = (item: Rec, { all, standard }: Themes): Rec | undefined =>
  isDefaultId(item.themeId)
    ? standard
    : all.find((t) => String(t.id) === String(item.themeId));

const at = (value: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>((v, key) => (isRec(v) ? v[key] : undefined), value);

function missingTheme(asked: Themed, themes: Themes): Finding[] {
  const lost = asked.items.filter((i) => !themeOf(i.of, themes));
  if (lost.length === 0) return [];
  const all = asked.named || lost.length === asked.items.length;
  const iconed = lost.some(
    (i) => i.kind === "tooltip" || i.kind === "launcher",
  );
  return [
    {
      ...row("TH4-01", "theme"),
      label: "The theme of the content is published",
      ...(all ? FAILS : POSSIBLE),
      reason: `${saidOf(lost, asked)} ${uses(lost)} a theme that is not in themes.json. The 4.x player has no other theme for it, so it is drawn without colours and fonts${iconed ? ", and the icon is empty" : ""}.`,
      fix: "In 4.x Studio, choose a theme that exists for the item, publish it, and reload the page.",
      evidence: lost
        .slice(0, MOST_THEMES)
        .map((i) => `${i.name}: theme ${String(i.of.themeId)}`),
    },
  ];
}

interface Used {
  theme: Rec;
  by: Themed["items"];
}

function usedThemes(asked: Themed, themes: Themes): Used[] {
  const byTheme = new Map<Rec, Themed["items"]>();
  for (const item of asked.items) {
    const theme = themeOf(item.of, themes);
    if (theme) byTheme.set(theme, [...(byTheme.get(theme) ?? []), item]);
  }
  if (asked.items.length === 0) return [{ theme: themes.standard, by: [] }];
  return [...byTheme]
    .map(([theme, by]) => ({ theme, by }))
    .sort((a, b) => b.by.length - a.by.length);
}

const subjectOf = ({ by }: Used, asked: Themed) =>
  by.length > 0 ? `${saidOf(by, asked)} ${uses(by)}` : "The widget uses";

function otherTheme(
  used: Used,
  asked: Themed,
  themes: Themes,
  look: Look,
): Finding[] {
  const { theme, by } = used;
  const builtIn = theme.isOTB === true;
  const standard = theme === themes.standard;
  if (!builtIn && (standard || !look.changed)) return [];
  const name = `"${labelOf(theme)}"`;
  const own = `"${labelOf(themes.standard)}"`;
  return [
    {
      ...row("TH4-02", String(theme.id)),
      label: "The content uses a theme of yours",
      ...POSSIBLE,
      reason: standard
        ? `${subjectOf(used, asked)} the application's default theme, ${name}, which came with Apty. Another theme you made does not show here.`
        : `${subjectOf(used, asked)} the theme ${name}, not the application's default theme ${own}. A change to ${own} shows on the widget and on content set to the default theme, and not here.`,
      fix: `In 4.x ${by.length > 0 ? "Studio, choose the theme you want for the item" : "Admin, make the theme you want the default"}, publish it, and reload the page.`,
      evidence: [`default theme: ${own}`, `theme in use: ${name}`],
    },
  ];
}

function storedLook(used: Used, asked: Themed): Finding {
  const { theme } = used;
  const stored = [
    ["buttons", at(theme, "options", "buttons", "primary", "fillColor")],
    ["background", at(theme, "options", "dialogs", "dialogShape", "fillColor")],
    ["text", at(theme, "options", "typography", "body", "fontColor")],
    ["font", at(theme, "options", "typography", "body", "fontFamily")],
  ].flatMap(([what, value]) =>
    text(value) ? [`${String(what)} ${String(value)}`] : [],
  );
  return {
    ...row("TH4-03", String(theme.id)),
    label: `${subjectOf(used, asked)} the theme "${labelOf(theme)}"`,
    status: "info",
    reason:
      stored.length > 0
        ? `Published as: ${stored.join(", ")}. Compare it with the look you expect.`
        : "Its colours are not in the published file.",
  };
}

const cssOf = (input: GroupInputBase): string | undefined => {
  const file = fileOf(input.evidence, "custom-css.css");
  if (file.status === "ok") return file.text ?? "";
  return file.status === "empty" ||
    (file.status === "http_error" && file.httpStatus === 404)
    ? ""
    : undefined;
};

/** 4.x custom CSS is custom-css.css for the environment, or a field of a theme. */
function customCss(
  input: Input,
  used: readonly Used[],
  asked: Themed,
): Finding[] {
  const shared = cssOf(input);
  const base = {
    ...row("TH4-04", "custom-css"),
    label: "Custom CSS is published for this environment or its theme",
  };
  if (shared === undefined) {
    return [
      {
        ...base,
        status: "unknown",
        reason:
          "custom-css.css was not read, so whether it has rules is not known.",
      },
    ];
  }
  const own = used.filter((u) => text(u.theme.customCSS)?.trim());
  if (!shared.trim() && own.length === 0) {
    const names = used.map((u) => `"${labelOf(u.theme)}"`).join(", ");
    return [
      {
        ...base,
        ...FAILS,
        reason: `There is no custom CSS published: custom-css.css is empty for this environment, and so is the custom CSS of the theme in use (${names}).`,
        fix: "In 4.x Admin, add the custom CSS for this environment or this theme, publish, and reload the page.",
        evidence: [
          "custom-css.css: empty",
          `theme ${names}: customCSS is empty`,
        ],
      },
    ];
  }
  return [
    {
      ...base,
      status: "pass",
      reason:
        "It is added once per page load, so a change shows only after the page is reloaded.",
    },
    ...validationIcon(input, own, asked),
  ];
}

/** Before THEME_CSS_ON_VALIDATION_ICON_FROM a theme's own CSS reaches the validation's message, not its icon. */
function validationIcon(
  input: Input,
  own: readonly Used[],
  asked: Themed,
): Finding[] {
  const release = clientVersionOf4x(input.evidence, input.page ?? {});
  const used = own.find((u) => u.by.some((i) => i.kind === "validation"));
  if (
    !used ||
    changedIn4x(release, THEME_CSS_ON_VALIDATION_ICON_FROM) !== "before"
  ) {
    return [];
  }
  const by = used.by.filter((i) => i.kind === "validation");
  return [
    {
      ...row("TH4-05", "validation-icon"),
      label: "The theme's custom CSS reaches the validation icon",
      ...(input.look?.kind === "validation" ? FAILS : POSSIBLE),
      reason: `Client ${release} does not apply the custom CSS of a theme to the icon of a validation (${saidOf(by, asked)}).`,
      fix: `Update the Apty Client to ${THEME_CSS_ON_VALIDATION_ICON_FROM} or newer: it has the fix. Until then, put the rule for the icon in the environment's custom CSS.`,
      evidence: [
        `Client release ${release}`,
        `theme "${labelOf(used.theme)}" has custom CSS`,
      ],
    },
  ];
}

const APTY_SELECTOR = /letznav|apty|#ln-|\bln-/i;

/** Element names that may be shown; custom-css.css text itself never leaves this file (A8). */
const PLAIN_TAGS: ReadonlySet<string> = new Set(
  "a body button div footer form header html iframe img input label li main nav p section select span svg table td textarea th tr ul".split(
    " ",
  ),
);

/** How many selectors of a style sheet name nothing of Apty's, and the plain element names in them. @internal */
export function pageRules(css: string): { count: number; tags: string[] } {
  const rules = css
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/"[^"]*"|'[^']*'/g, (quoted) => quoted.replace(/[{}@;,]/g, " "));
  const loose = [...rules.matchAll(/(@[^{};]*|[^{}@;]+)\{/g)]
    .flatMap(([, list = ""]) => (list.startsWith("@") ? [] : list.split(",")))
    .map((s) => s.trim())
    .filter(
      (s) => s && !APTY_SELECTOR.test(s) && !/^(?:from|to|\d+%)$/.test(s),
    );
  const names = loose.flatMap((s) =>
    s
      .replace(/\[[^\]]*\]|"[^"]*"|'[^']*'|[.#:][\w-]+/g, " ")
      .toLowerCase()
      .split(/[^a-z\d]+/),
  );
  return {
    count: new Set(loose).size,
    tags: [...new Set(names.filter((n) => PLAIN_TAGS.has(n)))].sort(),
  };
}

/** custom-css.css goes into the page's `<head>` as written, so its rules apply to the page too. */
function cssOnPage(input: GroupInputBase): Finding[] {
  const css = cssOf(input);
  const base = {
    ...row("TH4-06", "custom-css"),
    label: "Apty's custom CSS names only Apty's own elements",
  };
  if (css === undefined) {
    return [
      {
        ...base,
        ...POSSIBLE,
        reason:
          "custom-css.css was not read. The 4.x player adds it to the page, so a rule in it can change the page.",
        fix: "Open custom-css.css in the Network tab and look for rules that do not start with an Apty class (letznav-…).",
      },
    ];
  }
  const { count, tags } = pageRules(css);
  if (count === 0) return [{ ...base, status: "pass" }];
  const named = tags.length > 0 ? ` (${tags.join(", ")})` : "";
  return [
    {
      ...base,
      ...POSSIBLE,
      reason: `custom-css.css has ${count === 1 ? "a rule" : `${count} rules`} for elements that are not Apty's${named}. The 4.x player adds this file to the page's own document, so they change the page too.`,
      fix: "In 4.x Admin, open the custom CSS and put an Apty class (letznav-…) before each selector that has none, publish, and reload the page. To confirm, turn the Apty extension off and reload: the page looks right again.",
      evidence: [`custom-css.css: ${count} selector(s) without an Apty class`],
    },
  ];
}

/** The 4.x player draws in the page's document, without a shadow root (`index.tsx:167-206`). */
function pageCss(look: Look): Finding {
  const base = {
    ...row("TH4-08", "page-css"),
    label: "The page's CSS leaves Apty's content alone",
  };
  const styles = look.layers?.styles;
  const seen = styles && look.layers && look.layers.boxes.length > 0;
  if (seen && styles.rules === 0) {
    return {
      ...base,
      status: "pass",
      reason:
        "No readable style rule of the page matches the Apty content now drawn on it.",
    };
  }
  return {
    ...base,
    ...POSSIBLE,
    reason: `The 4.x player draws its balloons, icons and announcements in the page's own document, so the page's style sheets apply to them too.${
      seen
        ? ` ${styles.rules === 1 ? "One style rule" : `${styles.rules} style rules`} of the page match what Apty now draws and set ${styles.properties.join(", ")}.`
        : ""
    }`,
    fix: "Inspect the balloon in DevTools and look under Styles for a rule that is not Apty's. Then set that property again in 4.x Admin's custom CSS, under the class letznav-dialog, and publish.",
  };
}

const NOT_READ = "The themes were not read, so how Apty looks is not checked.";

export function look4x(input: Input): Finding[] {
  const { look } = input;
  if (!look) return [];
  if (look.about === "page") return cssOnPage(input);
  if (look.about === "page-css") return [pageCss(look)];
  const file = fileOf(input.evidence, "themes.json");
  const publishing = publishing4x(input.evidence);
  const base = {
    ...row("TH4-03", "themes"),
    label: "The published themes",
    ...POSSIBLE,
  };
  if (publishing === "off") {
    return [
      {
        ...base,
        reason:
          "Publishing is off for this tenant, so the player takes the themes from the Assist server, which the Agent does not read. How Apty looks is not checked.",
        fix: "In 4.x Admin, compare the theme of the item with the look you expect.",
      },
    ];
  }
  if (!isRead(file)) {
    const gone = file.status === "http_error" && file.httpStatus === 404;
    return [
      gone && publishing === "on"
        ? {
            ...row("TH4-07", "themes"),
            label: "The themes are published",
            status: "fail",
            reason:
              "themes.json is not published for this application, so the player has no theme: content is drawn without colours and fonts, and the icons are empty.",
            fix: "In 4.x Admin, open the themes, save the default one, and publish.",
            evidence: ["themes.json: HTTP 404"],
          }
        : {
            ...base,
            reason: NOT_READ,
            fix: "Open the page with the 4.x Client running and check again. If it stays, collect themes.json from the Network tab.",
          },
    ];
  }
  const all = records(at(jsonOf(input.evidence, "themes.json"), "themes"));
  const standard = all.filter((t) => t.isDefault === true).at(-1);
  if (!standard) {
    return [
      {
        ...row("TH4-07", "default"),
        label: "One of the themes is the default",
        status: "fail",
        reason:
          "No theme in themes.json is marked as the default. The widget, and all content without a theme of its own, has no theme to use.",
        fix: "In 4.x Admin, make a theme the default, and publish.",
        evidence: [`themes.json: ${all.length} themes, none is the default`],
      },
    ];
  }
  const themes: Themes = { all, standard };
  const asked = themedItems(input, "4.x", THEMED);
  const used = usedThemes(asked, themes);
  if (look.about === "css") {
    return [...missingTheme(asked, themes), ...customCss(input, used, asked)];
  }
  return [
    ...missingTheme(asked, themes),
    ...used
      .slice(0, MOST_THEMES)
      .flatMap((u) => [
        ...otherTheme(u, asked, themes, look),
        storedLook(u, asked),
      ]),
  ];
}
