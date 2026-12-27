/**
 * What the players on the page say about each other and about where they
 * run: a 4.x and a 5.x player side by side (COEXIST), and a 5.x Injected
 * config that only a child frame holds (FRM5). They hold for every item, so
 * they run for each symptom that reads the Load group, and beside the
 * widget check.
 */
import {
  type AptyVersion,
  type CheckGroup,
  groupsForVersion,
  type SymptomId,
} from "@apty/agent-core";
import type { PlayerOnPage } from "../probes/page-players.js";
import { card4x } from "./cards-4x.js";
import { card5x } from "./cards-5x.js";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
} from "./check-group.js";
import { clientBuildFinding5x } from "./client-build-5x.js";
import { frameCoverageFinding } from "./frame-coverage.js";
import { embeddedUrlsFinding, envOrderFinding } from "./load-4x.js";
import { presenceFinding5x } from "./load-5x.js";
import type { PageFacts4x } from "./page-facts-4x.js";
import { widgetPlatformFindings4x } from "./platform-4x.js";
import type { RuleId } from "./types.js";
import { type PageFacts5x, pageCspFindings5x } from "./workflow-5x.js";

/**
 * How each player is taken off the page: 4.x Admin's checkbox
 * (`admin/src/assets/i18n/en.json:1719@bbb4cbc`), 5.x Admin's switch
 * (`EnvironmentStep.tsx:355-374@3f3adba`), or the browser's extension.
 */
const removal = ({ version, mode }: PlayerOnPage): string =>
  mode === "extension"
    ? `the ${version} Apty Client: remove or turn off that extension in the browser (on an SE's own machine, keep only the one for the tenant being checked)`
    : version === "4.x"
      ? "the 4.x Injected player: remove the injected-hook.js script from the site and clear “Inject Apty Client with code snippet.” in 4.x Admin's application settings"
      : "the 5.x Injected player: remove the widget-snippet.js script from the site and turn off “Injected widget” in 5.x Admin's application settings (Configuration → Environments)";

const described = (p: PlayerOnPage) =>
  `${p.version} ${p.mode === "injected" ? "Injected" : "Extension"} (tenant ${p.tenantId})`;

function coexistFinding(
  version: AptyVersion,
  players: readonly PlayerOnPage[],
  group: CheckGroup,
): Finding | undefined {
  const four = players.find((p) => p.version === "4.x");
  const five = players.find((p) => p.version === "5.x" && !p.inFrame);
  if (!four || !five) return undefined;
  const id = version === "4.x" ? "LD4-COEX-01" : "LD5-COEX-01";
  return {
    ruleId: id as RuleId,
    condition: version === "4.x" ? "COEX4-01" : "COEX5-01",
    group,
    subject: "two-players",
    label: "A 4.x and a 5.x Apty player are both on this page",
    status: "unknown",
    candidate: true,
    reason:
      "This page runs both Apty players. Running both during a cutover is not supported: neither looks for the other, so each shows its own content, and an item can appear twice or from the wrong version.",
    fix: `Keep the player this site is meant to use and take the other one off. To remove ${removal(four)}. To remove ${removal(five)}.`,
    evidence: [`player: ${described(four)}`, `player: ${described(five)}`],
  };
}

/**
 * The snippet sets the config in every frame it is in, but loads
 * `widget-script.js` only where `window.top === window.self`
 * (`widget-snippet.service.ts:68-71@3f3adba`); a frame gets
 * `tools-script.js` alone.
 */
function framedFinding(
  players: readonly PlayerOnPage[],
  group: CheckGroup,
): Finding | undefined {
  const framed = players.find((p) => p.version === "5.x" && p.inFrame);
  if (!framed || players.some((p) => p.version === "5.x" && !p.inFrame)) {
    return undefined;
  }
  return {
    ruleId: "LD5-FRM5-01" as RuleId,
    condition: "FRM5-01",
    group,
    subject: "injected-in-frame",
    label: "The 5.x Injected player is set up only in a child frame",
    status: "fail",
    reason:
      "Only a child frame of this page holds the 5.x Injected config. The snippet loads the widget only in the top page, so no widget starts here and items for the top page do not show.",
    fix: "Put the Apty snippet (widget-snippet.js) in the top page's document. Keep it in the frame too when Apty content must show inside it.",
    evidence: [
      `window.__APTY_PLAYER_CONFIG__ (tenant ${framed.tenantId}) is in a child frame, not in the top page`,
    ],
  };
}

const groupOf = (
  symptoms: readonly SymptomId[],
  version: AptyVersion,
): CheckGroup =>
  groupsForVersion(symptoms, version).includes("Load") ? "Load" : "Element";

type Input4x = GroupInputBase & { page: PageFacts4x };
type Input5x = GroupInputBase & { page: PageFacts5x };

const found = (findings: (Finding | undefined)[]) =>
  findings.filter((f): f is Finding => f !== undefined);

const players4x = ({ page, symptoms }: Input4x) =>
  coexistFinding("4.x", page.players ?? [], groupOf(symptoms, "4.x"));

const players5x = ({ page, symptoms }: Input5x) => {
  const group = groupOf(symptoms, "5.x");
  return [
    coexistFinding("5.x", page.players ?? [], group),
    framedFinding(page.players ?? [], group),
  ];
};

export const pagePlayers4x: CheckGroupPack<Input4x> = {
  id: "page-players-4x",
  version: "4.x",
  groups: ["Load", "Element"],
  files: () => [],
  run: (input) => collect("4.x", found([players4x(input)])),
};

export const pagePlayers5x: CheckGroupPack<Input5x> = {
  id: "page-players-5x",
  version: "5.x",
  groups: ["Load", "Element"],
  files: () => [],
  run: (input) => collect("5.x", found(players5x(input))),
};

/** What the widget question and its own check already say, which decides how some of these are put. */
export interface WidgetQuestion {
  /** The question is why the page shows another environment's content. */
  wrongEnvironment?: boolean;
  /** The widget check found why no player can start on this address. */
  notHere?: boolean;
}

/**
 * That two environments match says which one is picked. It is what a
 * question about the wrong environment asks; for a widget that does not
 * show it is only a lead, as either may show one.
 */
function envOrderFor(
  finding: Finding | undefined,
  { wrongEnvironment }: WidgetQuestion,
): Finding | undefined {
  return finding && !wrongEnvironment
    ? { ...finding, status: "unknown", candidate: true }
    : finding;
}

/** A page with a 4.x and a 5.x player is said once, by the row that names both. */
const withoutSecondCount = (
  rows: readonly (Finding | undefined)[],
): (Finding | undefined)[] =>
  rows.some((f) => f?.ruleId === "LD5-COEX-01")
    ? rows.filter((f) => !f?.variant?.startsWith("two"))
    : [...rows];

/**
 * Beside the widget check, which reads no page facts: whether a player runs
 * here at all, which ones, whether the page's policy lets it, whether its
 * build is current, and the environment it picks. The item checks' own rows
 * stay out: the question names no item.
 */
export const widgetPage4x = (
  question: WidgetQuestion,
): CheckGroupPack<Input4x> => ({
  ...pagePlayers4x,
  id: "widget-page-4x",
  files: (version, symptom) =>
    version === "4.x" && symptom === "S-WIDGET"
      ? [
          "app-urls.json",
          "app-data.json",
          "feature-flag.json",
          "tenant-config.json",
        ]
      : [],
  run: (input) =>
    collect(
      "4.x",
      found([
        players4x(input),
        embeddedUrlsFinding(input),
        envOrderFor(envOrderFinding(input), question),
        ...widgetPlatformFindings4x(input),
        frameCoverageFinding({
          version: "4.x",
          evidence: input.evidence,
          mode: input.page.mode,
          frameUrls: input.page.frameUrls,
          symptoms: input.symptoms,
        }),
      ]).map((f) => ({ ...f, cardPageId: f.cardPageId ?? card4x(f.ruleId) })),
    ),
});

export const widgetPage5x = ({
  notHere = false,
}: WidgetQuestion): CheckGroupPack<Input5x> => ({
  ...pagePlayers5x,
  id: "widget-page-5x",
  files: (version, symptom) =>
    version === "5.x" && symptom === "S-WIDGET"
      ? ["app-urls.json", "app-data.json"]
      : [],
  run: (input) =>
    collect(
      "5.x",
      found(
        withoutSecondCount([
          presenceFinding5x(input.evidence, notHere),
          ...players5x(input),
          ...pageCspFindings5x(input),
          ...(input.page.mode === "injected"
            ? []
            : [clientBuildFinding5x(input.evidence, input.symptoms)]),
          frameCoverageFinding({
            version: "5.x",
            evidence: input.evidence,
            mode: input.page.mode,
            frameUrls: input.page.frameUrls,
            symptoms: input.symptoms,
          }),
        ]),
      ).map((f) => ({ ...f, cardPageId: f.cardPageId ?? card5x(f.ruleId) })),
    ),
});
