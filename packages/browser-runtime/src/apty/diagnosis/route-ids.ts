/**
 * The fixed routes a problem can take: what the wording vocabulary, the
 * guided picker and the model's classifier all choose from. Each gives the
 * symptoms whose checks run and the pack that answers, so nothing outside
 * this table can start a check.
 */
import type { SymptomId } from "@apty/agent-core";
import type { ContentKind } from "./types.js";

export type RouteSubject = ContentKind | "widget" | "script";

type RoutePack =
  | "content-not-visible"
  | "element-not-found"
  | "widget-not-visible"
  | "logs-and-errors"
  | "page-readiness";

interface RouteSpec {
  /** What it is about: the picker offers the route under each. */
  subjects: readonly RouteSubject[];
  /** Shown on the picker's chip. */
  label: string;
  /** What the classifier reads. */
  description: string;
  symptoms: (kind?: ContentKind) => readonly SymptomId[];
  pack: RoutePack;
  /** List the item's segments and rules with their results. */
  rules?: true;
  /** It is no failure to show: the result is who the rules let see the item. */
  rulesOnly?: true;
  symptom?: "S-AUTO" | "S-LAUNCH";
  /** The complaint is too much of it: only what makes it so is the answer. */
  excess?: "shown" | "often" | "script";
}

const OF_KIND: Record<ContentKind, SymptomId> = {
  workflow: "S-LIST",
  tooltip: "S-TOOLTIP",
  launcher: "S-LAUNCHER",
  announcement: "S-ANNOUNCE",
  validation: "S-VALIDATION",
  checklist: "S-CHECKLIST",
  knowledgeContent: "S-KC",
};
const own = (kind: ContentKind = "workflow"): SymptomId[] => [OF_KIND[kind]];

const ALL: readonly ContentKind[] = Object.keys(OF_KIND) as ContentKind[];
const ON_ELEMENT: readonly ContentKind[] = [
  "tooltip",
  "launcher",
  "validation",
];

export const ROUTES = {
  NOT_SHOWN: {
    subjects: ALL,
    label: "It does not show",
    description: "The item is missing: not visible, not listed, disappeared.",
    symptoms: own,
    pack: "content-not-visible",
  },
  OVER_VISIBLE: {
    subjects: ALL,
    label: "The wrong people see it",
    description:
      "The item shows for users who should not see it, or for everyone.",
    symptoms: own,
    pack: "content-not-visible",
    rules: true,
    rulesOnly: true,
    excess: "shown",
  },
  SOME_PAGES: {
    subjects: ALL,
    label: "It shows on some pages only",
    description: "The item shows on one page or URL but not on another.",
    symptoms: own,
    pack: "content-not-visible",
    rules: true,
  },
  WRONG_LANGUAGE: {
    subjects: ALL,
    label: "It is in the wrong language",
    description: "The item shows in the wrong language or is not translated.",
    symptoms: () => ["S-LOCALE"],
    pack: "content-not-visible",
  },
  NO_AUTO_START: {
    subjects: ["workflow"],
    label: "It does not start by itself",
    description: "A workflow set to start automatically does not start.",
    symptoms: () => ["S-AUTO"],
    pack: "content-not-visible",
    symptom: "S-AUTO",
  },
  NOT_OPENING: {
    subjects: ["workflow", "knowledgeContent"],
    label: "It does not open when launched",
    description:
      "Clicking the item in the widget, a launcher or a link does not open it.",
    symptoms: (kind) =>
      kind === "knowledgeContent" ? own(kind) : ["S-LAUNCH"],
    pack: "content-not-visible",
    symptom: "S-LAUNCH",
  },
  BALLOON_NOT_SHOWN: {
    subjects: ["workflow"],
    label: "It starts but no balloon shows",
    description:
      "The workflow starts, but a step's balloon or highlight never appears.",
    symptoms: () => ["S-LAUNCH", "S-STEP"],
    pack: "element-not-found",
  },
  SKIPS: {
    subjects: ["workflow"],
    label: "It skips steps or takes the wrong branch",
    description:
      "The workflow skips steps, starts at a later step, jumps ahead or follows the wrong branch.",
    symptoms: () => ["S-LAUNCH", "S-STEP"],
    pack: "element-not-found",
  },
  NAVIGATION: {
    subjects: ["workflow"],
    label: "It stops or stays on a step",
    description:
      "The workflow stops, closes or does not advance: after a click, a reload, a page change or a new tab.",
    symptoms: () => ["S-LAUNCH", "S-STEP"],
    pack: "element-not-found",
  },
  NOT_COMPLETED: {
    subjects: ["workflow"],
    label: "It is never marked complete",
    description: "The workflow finishes but is not recorded as complete.",
    symptoms: () => ["S-LAUNCH", "S-STEP"],
    pack: "element-not-found",
  },
  WRONG_ELEMENT: {
    subjects: ["workflow", ...ON_ELEMENT],
    label: "It is on the wrong element, or finds none",
    description:
      "The item or step points at the wrong element, floats, or its element is not found.",
    symptoms: (kind) =>
      kind === undefined || kind === "workflow" ? ["S-STEP"] : own(kind),
    pack: "element-not-found",
  },
  SAVED: {
    subjects: ["workflow"],
    label: "Save for later is wrong",
    description: "A workflow saved for later or a favourite is lost.",
    symptoms: () => ["S-SAVE"],
    pack: "content-not-visible",
  },
  REMINDER: {
    subjects: ["workflow"],
    label: "Its reminder does not come",
    description: "A reminder set on a workflow does not show.",
    symptoms: () => ["S-REMIND"],
    pack: "content-not-visible",
  },
  LINK: {
    subjects: ["workflow", "announcement", "knowledgeContent"],
    label: "Its link does not open it",
    description: "An Apty permalink to the item does not open it.",
    symptoms: () => ["S-LINK"],
    pack: "content-not-visible",
  },
  DOES_NOTHING: {
    subjects: ["launcher"],
    label: "Clicking it does nothing",
    description: "A launcher shows, but a click on it has no effect.",
    symptoms: () => ["S-LAUNCHER"],
    pack: "content-not-visible",
  },
  LATE: {
    subjects: ["tooltip", "launcher", "announcement", "validation"],
    label: "It shows late",
    description: "The item appears, but seconds too late.",
    symptoms: own,
    pack: "content-not-visible",
  },
  REPEATS: {
    subjects: ["announcement"],
    label: "It keeps coming back",
    description:
      "An announcement shows again after it was closed, for everyone or some users.",
    symptoms: () => ["S-ANNOUNCE"],
    pack: "content-not-visible",
  },
  NOT_FIRING: {
    subjects: ["validation"],
    label: "It does not fire or block",
    description:
      "A validation does not run, shows no message, or does not hold its button.",
    symptoms: () => ["S-VALIDATION"],
    pack: "content-not-visible",
  },
  WRONG_RESULT: {
    subjects: ["validation"],
    label: "It passes or fails wrongly",
    description:
      "A validation always passes, or fails a right value, or keeps a button disabled.",
    symptoms: () => ["S-VALIDATION", "S-SCRIPT"],
    pack: "content-not-visible",
  },
  PROGRESS_LOST: {
    subjects: ["checklist"],
    label: "Its progress is wrong or lost",
    description: "A checklist's ticks or progress are missing or reset.",
    symptoms: () => ["S-CHECKLIST"],
    pack: "content-not-visible",
  },
  STARTS_TOO_OFTEN: {
    subjects: ["workflow"],
    label: "It starts by itself too often",
    description:
      "A workflow starts by itself on every visit, or where or when it should not.",
    symptoms: () => ["S-AUTO"],
    pack: "content-not-visible",
    symptom: "S-AUTO",
    excess: "often",
  },
  OLD_CONTENT: {
    subjects: ALL,
    label: "It shows old text or an old version",
    description:
      "The item still shows its old wording, image or steps after a change was published.",
    symptoms: own,
    pack: "content-not-visible",
  },
  COVERED: {
    subjects: ALL,
    label: "It covers a part of the page",
    description: "The item is over a part of the page that is needed.",
    symptoms: own,
    pack: "content-not-visible",
  },
  ITEM_OTHER: {
    subjects: ALL,
    label: "Something else is wrong with it",
    description: "Any other problem with one item of content.",
    symptoms: (kind) =>
      kind === undefined || kind === "workflow"
        ? ["S-LAUNCH", "S-STEP"]
        : own(kind),
    pack: "content-not-visible",
  },
  LOOK: {
    subjects: ["widget", ...ALL],
    label: "Its colours, font or size are wrong",
    description:
      "The theme, colours, fonts, sizes or custom CSS of the widget or the content are wrong or missing.",
    symptoms: () => ["S-LOOK"],
    pack: "logs-and-errors",
  },
  UNDER_PAGE: {
    subjects: ["widget", ...ALL],
    label: "The page covers it",
    description:
      "Something of the page (a dialog, header, menu or overlay) lies over the widget or the content, so it is hidden or cannot be clicked.",
    symptoms: () => ["S-LAYER"],
    pack: "logs-and-errors",
  },
  WIDGET_MISSING: {
    subjects: ["widget"],
    label: "The widget does not show",
    description: "The Apty widget, or Apty as a whole, does not load or show.",
    symptoms: () => ["S-WIDGET"],
    pack: "widget-not-visible",
  },
  WIDGET_SOME_PAGES: {
    subjects: ["widget"],
    label: "It works on some pages only",
    description: "Apty works on one page, URL or environment but not another.",
    symptoms: () => ["S-WIDGET"],
    pack: "widget-not-visible",
  },
  CLIENT_OLD: {
    subjects: ["widget"],
    label: "It is an old version",
    description:
      "Users have an outdated Apty Client, or an injected page loads an old widget.",
    symptoms: () => ["S-WIDGET"],
    pack: "widget-not-visible",
  },
  WRONG_ENVIRONMENT: {
    subjects: ["widget"],
    label: "It shows another environment's content",
    description: "Test pages show Production content, or the reverse.",
    symptoms: () => ["S-WIDGET"],
    pack: "widget-not-visible",
  },
  TWO_WIDGETS: {
    subjects: ["widget"],
    label: "There are two of them",
    description: "Two Apty widgets or players run on one page.",
    symptoms: () => ["S-WIDGET"],
    pack: "widget-not-visible",
  },
  WIDGET_OTHER: {
    subjects: ["widget"],
    label: "Something else is wrong with the widget",
    description:
      "The widget shows, but late, in the wrong place, over a part of the page, or not as it should.",
    symptoms: () => ["S-WIDGET"],
    pack: "widget-not-visible",
  },
  CONSOLE_ERRORS: {
    subjects: ["widget"],
    label: "The console shows errors",
    description:
      "Errors in the console or network from Apty: CSP, CORS, 404, failed requests.",
    symptoms: () => ["S-LOGS"],
    pack: "logs-and-errors",
  },
  PAGE_SELECTION: {
    subjects: ["widget"],
    label: "Nothing on the page can be selected",
    description:
      "Apty finds or selects no element at all on the page, or none inside a frame.",
    symptoms: () => ["S-PAGE"],
    pack: "page-readiness",
  },
  SCRIPT_FAILS: {
    subjects: ["script"],
    label: "A custom script does not work",
    description:
      "A custom, segmentation, application or page-change script fails, never runs or runs on some pages only.",
    symptoms: () => ["S-SCRIPT"],
    pack: "logs-and-errors",
  },
  SCRIPT_REPEATS: {
    subjects: ["script"],
    label: "A custom script runs too often",
    description:
      "A segmentation, application or page-change script runs many times, or again on every page or page change.",
    symptoms: () => ["S-SCRIPT"],
    pack: "logs-and-errors",
    excess: "script",
  },
  VALIDATOR_WRONG: {
    subjects: ["script"],
    label: "A custom validator gives the wrong answer",
    description: "A validation's custom script always passes or always fails.",
    symptoms: () => ["S-SCRIPT", "S-VALIDATION"],
    pack: "logs-and-errors",
  },
  RULE_SCRIPT_WRONG: {
    subjects: ["script"],
    label: "A rule's script is always true or false",
    description: "A rule with a custom script never matches or always matches.",
    symptoms: () => ["S-SCRIPT"],
    pack: "logs-and-errors",
  },
} as const satisfies Record<string, RouteSpec>;

export type RouteId = keyof typeof ROUTES;

export const ROUTE_IDS = Object.keys(ROUTES) as RouteId[];

export const isRouteId = (value: unknown): value is RouteId =>
  typeof value === "string" && Object.hasOwn(ROUTES, value);

export const routeSpec = (id: RouteId): RouteSpec => ROUTES[id];

/** The routes that apply to a subject, in the table's order: the picker's second question. */
export const routesOf = (subject: RouteSubject): RouteId[] =>
  ROUTE_IDS.filter((id) => routeSpec(id).subjects.includes(subject));

/** The kind a route runs for: the one asked for, or its only or first one. */
export function kindOfRoute(
  id: RouteId,
  kind?: ContentKind,
): ContentKind | undefined {
  const { subjects } = routeSpec(id);
  if (kind) return subjects.includes(kind) ? kind : undefined;
  const [first] = subjects;
  return first === "widget" || first === "script" ? undefined : first;
}
