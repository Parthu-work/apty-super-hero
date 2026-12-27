/**
 * The two-click picker: what the problem is about, then what is wrong. Its
 * choices are the fixed routes and hand-offs, so a press always starts a
 * known check, and one of them leaves the question to the AI model.
 */
import type { ItemKind } from "@apty/agent-core";
import { HANDOFFS } from "./handoffs.js";
import type { NamedItem } from "./named-item.js";
import {
  type RouteId,
  type RouteSubject,
  routeSpec,
  routesOf,
} from "./route-ids.js";
import type { ContentKind } from "./types.js";

export const GUIDE_TOOL = "guided_picker";
/** `runCheck.packId`: show the picker, start a picked route, a hand-off, or leave it to the model. */
export const GUIDE_PACK = "guide";
export const ROUTE_PACK = "route";
export const HANDOFF_PACK = "handoff";
export const OWN_WORDS_PACK = "own-words";
/** A hand-off's "Check it anyway": the question is routed as if it were no hand-off. */
export const CHECK_ANYWAY_PACK = "check-anyway";
export const HANDOFF_TOOL = "not_checked_here";

const MAX_ITEMS = 5;

export interface GuideProblem {
  id: string;
  label: string;
}

export interface GuideSubject {
  id: string;
  label: string;
  group: "item" | "kind" | "other";
  kind?: ItemKind;
  item?: { name: string; id?: string };
  problems: GuideProblem[];
}

export interface GuideOutput {
  guide: {
    subjects: GuideSubject[];
    suggested?: { subject?: string; problem?: string };
  };
}

const KIND_LABEL: Record<ContentKind, string> = {
  workflow: "A workflow",
  tooltip: "A tooltip",
  launcher: "A launcher",
  announcement: "An announcement",
  validation: "A validation",
  checklist: "A checklist",
  knowledgeContent: "Knowledge content",
};
const KIND_NOUN: Record<ContentKind, string> = {
  workflow: "workflow",
  tooltip: "tooltip",
  launcher: "launcher",
  announcement: "announcement",
  validation: "validation",
  checklist: "checklist",
  knowledgeContent: "knowledge content",
};

const problemsOf = (subject: RouteSubject): GuideProblem[] =>
  routesOf(subject).map((id) => ({ id, label: routeSpec(id).label }));

const WIDGET = "widget";
const SCRIPT = "script";
const ELSE = "else";

function subjectsFor(items: readonly NamedItem[]): GuideSubject[] {
  return [
    ...items.slice(0, MAX_ITEMS).map(
      (item, index): GuideSubject => ({
        id: `item-${index}`,
        label: `${item.name} (${KIND_NOUN[item.kind]})`,
        group: "item",
        kind: item.kind,
        item: { name: item.name, ...(item.id ? { id: item.id } : {}) },
        problems: problemsOf(item.kind),
      }),
    ),
    ...(Object.keys(KIND_LABEL) as ContentKind[]).map(
      (kind): GuideSubject => ({
        id: kind,
        label: KIND_LABEL[kind],
        group: "kind",
        kind,
        problems: problemsOf(kind),
      }),
    ),
    {
      id: WIDGET,
      label: "The whole widget",
      group: "other",
      problems: problemsOf("widget"),
    },
    {
      id: SCRIPT,
      label: "A script or validation script",
      group: "other",
      problems: problemsOf("script"),
    },
    {
      id: ELSE,
      label: "Something else (Admin, Studio, mobile, desktop)",
      group: "other",
      problems: HANDOFFS.map((h) => ({ id: h.id, label: h.title })),
    },
  ];
}

export interface GuideSuggestion {
  routeId?: RouteId;
  handoffId?: string;
  item?: NamedItem;
}

/** The picker's content, with what the words or the model already suggest chosen. */
export function guideOutput(
  items: readonly NamedItem[],
  suggestion: GuideSuggestion = {},
): GuideOutput {
  const first = suggestion.item;
  const shown = first
    ? [
        first,
        ...items.filter((i) => i.id !== first.id || i.kind !== first.kind),
      ]
    : items;
  const subjects = subjectsFor(shown);
  const problem = suggestion.handoffId ?? suggestion.routeId;
  const only = suggestion.routeId ? routeSpec(suggestion.routeId).subjects : [];
  const subject = suggestion.handoffId
    ? ELSE
    : first
      ? "item-0"
      : only.length === 1
        ? only[0]
        : undefined;
  return {
    guide: {
      subjects,
      ...(problem || subject
        ? {
            suggested: {
              ...(subject ? { subject } : {}),
              ...(problem ? { problem } : {}),
            },
          }
        : {}),
    },
  };
}
