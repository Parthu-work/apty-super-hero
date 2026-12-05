/**
 * The 5.x widget list's groups and search (Phase 3, WL5), for S-KC and
 * S-LIST. Paths are under apty-dap `packages/` at `3f3adba`.
 */
import type { AptyVersion, CheckGroup, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
  type GroupOutput,
} from "./check-group.js";
import { isRec, labelOf, text } from "./pack-kit.js";
import { namedItem } from "./tooltip-5x.js";
import type { RuleId } from "./types.js";

const V: AptyVersion = "5.x";

const row = (
  ruleId: string,
  condition: string,
  group: CheckGroup,
  subject: string,
) => ({ ruleId: ruleId as RuleId, condition, group, subject });

/**
 * K5-09: a favourite is the item's id in the user's
 * `favorites.workflows` or `favorites.knowledgeCenter`
 * (`tool-items-schema/src/mappers/widget.mapper.ts:21-27`); the star saves
 * the whole file (`user-help-preference.controller.ts:14-40`), which fails
 * silently (C-3).
 */
function favouriteFinding(input: GroupInputBase): Finding | undefined {
  const kc = input.symptoms.includes("S-KC");
  const { item } = namedItem(
    input,
    kc ? "knowledge-content.json" : "workflow.json",
  );
  const user = Object.values(input.evidence.files).find((f) =>
    /^users\/[^/]+\.json$/.test(f.name),
  );
  if (!item || user?.status !== "ok" || !isRec(user.json)) return undefined;
  const favorites = isRec(user.json.favorites) ? user.json.favorites : {};
  const ids = kc ? favorites.knowledgeCenter : favorites.workflows;
  const id = text(item.sourceId);
  const starred = Array.isArray(ids) && id !== undefined && ids.includes(id);
  return {
    ...row("WL5-K5-09", "K5-09", "Widget", id ?? labelOf(item)),
    label: starred
      ? "A favourite in the user's record: listed under Favorites at the top"
      : "Not a favourite in the user's record",
    status: "info",
    evidence: [
      `users/{userId}.json: favorites.${kc ? "knowledgeCenter" : "workflows"}`,
    ],
  };
}

/** @internal */
export function runWidgetList5x(input: GroupInputBase): GroupOutput {
  const kc = input.symptoms.includes("S-KC");
  if (!kc && !input.symptoms.includes("S-LIST")) {
    return { rows: [], causes: [] };
  }
  const out: Finding[] = [
    {
      // K5-08: `widget.mapper.ts:59` reads most-used workflows only.
      ...row("WL5-K5-08", "K5-08", "Widget", "most-used"),
      label: kc
        ? "Frequently Used lists workflows only, never knowledge content"
        : "Frequently Used lists the workflows most-used-content.json names",
      status: "info",
    },
    {
      // K5-10: `search-filter.controller.ts:54-67`.
      ...row("WL5-K5-10", "K5-10", "Widget", "search"),
      label:
        "Search starts at 2 characters and matches names and keywords, not tags",
      status: "info",
    },
    {
      // K5-11: `application-environment-files.ts:180` lists it; the player never asks for it.
      ...row("WL5-K5-11", "K5-11", "Widget", "process-groups"),
      label: "Process groups change nothing in the 5.x widget",
      status: "info",
    },
    {
      // C-22: `use-widget-position.controller.ts:22-39`; `local-storage.service.ts:84-88,125-128`.
      ...row("WL5-C-22", "C-22", "Widget", "position"),
      label:
        "Where the widget sits is kept in the extension's storage per application and environment, not per user",
      status: "info",
    },
  ];
  if (kc) {
    out.push({
      // K5-07: `widget.mapper.ts:12-19` groups workflows only; the knowledge-content line is commented out.
      ...row("WL5-K5-07", "K5-07", "Widget", "labels"),
      label:
        "Labels group workflows only: knowledge content stays in the main list even when a label names it",
      status: "info",
    });
  }
  const favourite = favouriteFinding(input);
  if (favourite) out.push(favourite);
  return collect(V, out);
}

export const widgetList5x: CheckGroupPack<GroupInputBase> = {
  id: "widget-list-5x",
  version: V,
  groups: ["Widget"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "5.x" && (symptom === "S-KC" || symptom === "S-LIST")
      ? ["most-used-content.json"]
      : [],
  run: runWidgetList5x,
};
