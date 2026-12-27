/**
 * The theme, custom CSS and font rows (Phase 3) for S-PAGE, S-WIDGET and S-LOOK.
 * What the themes themselves decide is in `theme-4x.ts` and `theme-5x.ts`; here
 * D-11 and D-40 on 4.x (apty-assist `player3.0/src/` at `bbb4cbc`), C-21
 * on 5.x (apty-dap `packages/` at `3f3adba`). Files are read as text only.
 * The inline-style CSP for custom-css.css is the scripts group's (SCR-12).
 */

import {
  type AptyVersion,
  changedIn5x,
  NEW_PANEL_FROM,
  type SymptomId,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "./check-group.js";
import { NAME_FILES_4X, NAME_FILES_5X } from "./named-item.js";
import { fileOf } from "./pack-kit.js";
import { flagsUnread4x, publishing4x } from "./publishing-4x.js";
import { look4x } from "./theme-4x.js";
import { DEFAULT_THEMES, defaultTheme5x, look5x } from "./theme-5x.js";
import type { RuleId } from "./types.js";

const THEME_SYMPTOMS: ReadonlySet<SymptomId> = new Set([
  "S-PAGE",
  "S-WIDGET",
  "S-LOOK",
]);

const runs = (input: GroupInputBase) =>
  input.symptoms.some((s) => THEME_SYMPTOMS.has(s));

const row = (ruleId: string, condition: string, subject: string) => ({
  ruleId: ruleId as RuleId,
  condition,
  group: "Platform" as const,
  subject,
});

/**
 * D-11: custom-css.css goes into one `<style>` through `sanitizeHTML`
 * (DOMPurify, `common-helpers.ts:28-33`), added once and never replaced
 * (`custom-theme.service.ts:27-37`). DOMPurify 3.1.7 (the player's,
 * `player3.0/package.json`) returns text with no `<` unchanged; with a `<`
 * anywhere it parses the file as HTML and escapes `>` and `&`, so the
 * rules after it stop applying: reproduced in Chromium with that version,
 * not run in the player.
 */
function customCssFindings(input: GroupInputBase): Finding[] {
  const css = fileOf(input.evidence, "custom-css.css");
  const text = css.status === "ok" ? (css.text ?? "") : "";
  if (!text.trim()) return [];
  const base = row("TH4-D-11", "D-11", "custom-css");
  if (text.includes("<")) {
    return [
      {
        ...base,
        label: "custom-css.css applies as written",
        status: "unknown",
        candidate: true,
        reason:
          'custom-css.css contains a "<". The 4.x player passes the file through an HTML sanitizer before adding it as a style, and with a "<" the sanitizer rewrites ">" and "&", so the rules after it stop applying (reproduced with the player\'s sanitizer version in Chromium, not in the player).',
        fix: 'In 4.x Admin, remove every "<" from the custom CSS (comments and content strings included), publish and reload.',
        evidence: ['custom-css.css: contains "<"'],
      },
    ];
  }
  return [
    {
      ...base,
      label: "custom-css.css is applied once per page load",
      status: "info",
      reason:
        "The player adds it once and never replaces it, so a republished file shows only after the page reloads.",
    },
  ];
}

/** D-40: themes come from themes.json with publishing on, else the API (`themes-v2.effects.ts:94-100`). */
function themeSourceFinding(input: GroupInputBase): Finding {
  const publishing = publishing4x(input.evidence);
  if (publishing === "unknown") {
    return {
      ...row("TH4-D-40", "D-40", "themes"),
      label: "Where the themes come from: not known",
      status: "unknown",
      reason: flagsUnread4x("themes.json"),
    };
  }
  return {
    ...row("TH4-D-40", "D-40", "themes"),
    label:
      publishing === "on"
        ? "Themes come from the published themes.json"
        : "Themes come from Apty's API (publishing is off)",
    status: "info",
  };
}

/** @internal */
export function runTheme4x(input: GroupInputBase): GroupOutput {
  if (!runs(input)) return { rows: [], causes: [] };
  return collect("4.x", [
    ...look4x(input),
    ...customCssFindings(input),
    themeSourceFinding(input),
  ]);
}

function closedWidget(release: string | undefined): {
  label: string;
  reason: string;
} {
  const pill = `From Client ${NEW_PANEL_FROM} it is always the Need Help pill, whatever the theme's Need Help setting`;
  const byTheme =
    "it is the Need Help pill when the theme turns Need Help on, else the star";
  switch (changedIn5x(release, NEW_PANEL_FROM)) {
    case "after":
      return {
        label: "The closed widget is the Need Help pill",
        reason: `${pill}.`,
      };
    case "before":
      return {
        label: "The closed widget's look follows the theme",
        reason: `On Client ${release}, ${byTheme}.`,
      };
    default:
      return {
        label: "The closed widget's look depends on the Client version",
        reason: `${pill}; before that, ${byTheme}.`,
      };
  }
}

/**
 * C-21: the fonts are an inline `<style>` of `@font-face` rules on the
 * extension's fonts URL (`themes.service.ts:28-39`, `use-fonts.ts:8-30`),
 * so a page CSP that blocks inline styles or that host shows system
 * fonts; the closed widget is the Need Help pill when the theme's
 * `widget.needHelp.enabled` is on, else the star (`ClosedWidget.tsx:21-25`),
 * and from NEW_PANEL_FROM always the pill
 * (rc-5.2.5:packages/apps/player/src/main-content-script/widget/launchers/NeedHelpLauncher.tsx:30-34).
 * @internal
 */
export function runTheme5x(input: GroupInputBase): GroupOutput {
  if (!runs(input)) return { rows: [], causes: [] };
  return collect("5.x", [
    ...defaultTheme5x(input),
    ...look5x(input),
    {
      ...row("TH5-C-21", "C-21", "fonts"),
      label: "Apty's fonts: not checked against this page's security policy",
      status: "unknown",
      reason:
        "The player adds its fonts as an inline style that loads them from Apty's font host; a page policy that blocks inline styles or that host makes the widget use the system fonts. The Agent checks the page's policy against both for the Injected player only, in the Load rows.",
    },
    {
      ...row("TH5-C-21", "C-21", "launcher-style"),
      ...closedWidget(input.evidence.playerRelease),
      status: "info",
    },
  ]);
}

const pack = (
  version: AptyVersion,
  run: (input: GroupInputBase) => GroupOutput,
  files: string[],
  also: Partial<Record<SymptomId, string[]>>,
): CheckGroupPack<GroupInputBase> => ({
  id: `theme-${version === "4.x" ? "4x" : "5x"}`,
  version,
  groups: ["Platform"],
  files: (v: AptyVersion, symptom: SymptomId) =>
    v === version && THEME_SYMPTOMS.has(symptom)
      ? [...files, ...(also[symptom] ?? [])]
      : [],
  run,
});

export const theme4x = pack(
  "4.x",
  runTheme4x,
  ["custom-css.css", "feature-flag.json"],
  { "S-LOOK": ["themes.json", ...NAME_FILES_4X] },
);

const THEMES_5X = ["app-data.json", "theme.json", DEFAULT_THEMES];
export const theme5x = pack("5.x", runTheme5x, [], {
  "S-WIDGET": THEMES_5X,
  "S-LOOK": [...THEMES_5X, ...NAME_FILES_5X],
});
