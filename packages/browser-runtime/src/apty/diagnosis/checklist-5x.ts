/**
 * The 5.x checklist rows (Phase 3, CL5). Publish, segments and the
 * visibility rule are the content check's (CNV); the schema drop is SCH-01.
 * Paths are under apty-dap `packages/` at `3f3adba`.
 */
import {
  type AptyVersion,
  type CheckGroup,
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
import { fileOf, isRec, labelOf, type Rec, records, text } from "./pack-kit.js";
import { keptRows } from "./schema-causes.js";
import { namedItem } from "./tooltip-5x.js";
import type { RuleId } from "./types.js";

/** @internal */
export interface ChecklistPage5x {
  /** The reader's language, as the SE named it. */
  language?: string;
}

/** @internal */
export interface ChecklistGroupInput extends GroupInputBase {
  page: ChecklistPage5x;
}

const V: AptyVersion = "5.x";
const DEFAULT_LOCALE = "en";

const row = (
  ruleId: string,
  condition: string,
  group: CheckGroup,
  subject: string,
) => ({ ruleId: ruleId as RuleId, condition, group, subject });

const blank = (v: unknown) => typeof v !== "string" || v.trim() === "";

/** C5-04: the name in the reader's language, else English (`tool-items-schema/src/mappers/checklist.mapper.ts:30-33`). */
function nameOf(item: Rec, language: string): string | undefined {
  const rows = records(item.locales);
  const own = rows.find((r) => r.locale === language)?.name;
  if (!blank(own)) return own as string;
  const en = rows.find((r) => r.locale === DEFAULT_LOCALE)?.name;
  return blank(en) ? undefined : (en as string);
}

function nameFinding(
  item: Rec,
  page: ChecklistPage5x,
  subject: string,
): Finding {
  const base = row("CL5-C5-04", "C5-04", "Item", subject);
  const label = "The checklist has a name in the reader's language or English";
  const codes = records(item.locales).flatMap((l) => text(l.locale) ?? []);
  const evidence = [`languages: ${codes.join(", ") || "(none)"}`];
  const language = page.language ?? DEFAULT_LOCALE;
  if (nameOf(item, language))
    return { ...base, label, status: "pass", evidence };
  return {
    ...base,
    label,
    status: page.language ? "fail" : "unknown",
    ...(page.language ? {} : { candidate: true }),
    reason: `The checklist has no ${language} or English name, so the player drops it${page.language ? "" : " for a reader whose language has no name"}.`,
    fix: "In Studio, give the checklist an English name (or one in the reader's language) and publish again.",
    evidence,
  };
}

/**
 * The widget's tool list holds published workflows and knowledge content
 * (`cdn/cdn.service.ts:405-408`); a checklist item whose target is not in it
 * is dropped (`checklist.mapper.ts:39-45`).
 */
function targets(input: GroupInputBase): Map<string, Rec> {
  const out = new Map<string, Rec>();
  for (const name of ["workflow.json", "knowledge-content.json"]) {
    const file = input.evidence.files[name];
    if (!file) continue;
    for (const r of keptRows(file)) {
      const id = text(r.sourceId) ?? text(r.id);
      if (id) out.set(id, r);
    }
  }
  return out;
}

const targetIds = (item: Rec) =>
  records(item.items).flatMap((i) => text(i.targetId) ?? []);

/** W5-72 for the checklist: missing targets are dropped, a checklist with none is dropped (`cdn.service.ts:501-503`). */
function targetFindings(
  input: GroupInputBase,
  item: Rec,
  listed: Map<string, Rec>,
  subject: string,
): Finding[] {
  const ids = targetIds(item);
  const missing = ids.filter((id) => !listed.has(id));
  const base = row("CL5-W5-72", "W5-72", "Item", subject);
  const label =
    "Each checklist item opens a published workflow or knowledge content";
  const loaded = ["workflow.json", "knowledge-content.json"].every((name) =>
    ["ok", "empty"].includes(fileOf(input.evidence, name).status),
  );
  if (missing.length === 0) {
    return [
      { ...base, label, status: "pass" },
      {
        ...row("CL5-W5-72", "W5-72", "Item", `${subject}:audience`),
        label:
          "An item shows only while its workflow or knowledge content is visible to the user (its own segments and rule)",
        status: "info",
      },
    ];
  }
  const all = missing.length === ids.length;
  return [
    {
      ...base,
      label,
      status: loaded ? "fail" : "unknown",
      reason: all
        ? "None of the checklist's items opens a published workflow or knowledge content, so the player drops the whole checklist."
        : `${missing.length} of ${ids.length} items open nothing published here, and the player leaves them out of the checklist.`,
      fix: "Publish the items' workflows and knowledge content to this environment, or remove them from the checklist in Studio and publish.",
      evidence: missing.slice(0, 5).map((id) => `items: ${id}`),
    },
  ];
}

/** C5-05: ticked iff the target is in the user's flows[] or customContents[] (`checklist.mapper.ts:10-15,43`). */
function tickFinding(
  input: GroupInputBase,
  item: Rec,
  listed: Map<string, Rec>,
  subject: string,
): Finding {
  const base = row("CL5-C5-05", "C5-05", "User history", subject);
  const user = Object.values(input.evidence.files).find((f) =>
    /^users\/[^/]+\.json$/.test(f.name),
  );
  const json =
    user?.status === "ok" && isRec(user.json) ? user.json : undefined;
  if (!json) {
    return {
      ...base,
      label:
        "An item is ticked when the user's record holds its workflow or content",
      status: "unknown",
      reason:
        "The user's file was not read, so which items are ticked is not known.",
    };
  }
  const progress = isRec(json.toolsCompletionProgress)
    ? json.toolsCompletionProgress
    : {};
  const done = new Set(
    [...records(progress.flows), ...records(progress.customContents)].flatMap(
      (r) => text(r.id) ?? [],
    ),
  );
  const shown = targetIds(item).filter((id) => listed.has(id));
  const ticked = shown.filter((id) => done.has(id));
  const open = shown.filter((id) => !done.has(id));
  return {
    ...base,
    label: `${ticked.length} of ${shown.length} items are ticked from the user's record`,
    status: "info",
    ...(open.length
      ? {
          evidence: open
            .slice(0, 5)
            .map(
              (id) =>
                `not in the user's record: ${labelOf(listed.get(id) ?? {})}`,
            ),
        }
      : {}),
  };
}

/**
 * C-13: before NEW_PANEL_FROM the checklist tab shows only with a visible
 * checklist item (`WidgetTabBar.tsx:47-54`); from it the tab is always
 * there and its page opens on an empty state (`ChecklistsPage.tsx:61-72`
 * and `use-checklist-content.ts:37-38` in rc-5.2.5).
 */
function tabFinding(
  input: GroupInputBase,
  listed: Map<string, Rec>,
  page: ChecklistPage5x,
): Finding {
  const base = row("CL5-C-13", "C-13", "Item", "tab");
  const change = changedIn5x(input.evidence.playerRelease, NEW_PANEL_FROM);
  const label =
    change === "after"
      ? "The widget's Checklists page has a checklist to list"
      : "The widget's checklist tab shows: a checklist has an item";
  const lists = keptRows(fileOf(input.evidence, "checklist.json"));
  const usable = lists.filter(
    (c) =>
      nameOf(c, page.language ?? DEFAULT_LOCALE) &&
      targetIds(c).some((id) => listed.has(id)),
  );
  if (usable.length > 0) {
    return {
      ...base,
      label,
      status: "pass",
      ...(change === "after"
        ? {
            reason:
              "A checklist whose items are all done is under the page's Completed tab.",
          }
        : {}),
    };
  }
  const effect = {
    before: "so the widget shows no checklist tab",
    after:
      "so the Checklists page is there but says there is nothing to complete",
    unknown: `so the widget shows no checklist tab, or from player ${NEW_PANEL_FROM} an empty Checklists page`,
  }[change];
  return {
    ...base,
    label,
    status: "fail",
    reason: `No published checklist has a name and an item that opens something published, ${effect}.`,
    fix: "Publish a checklist with at least one published workflow or knowledge content.",
  };
}

/** @internal */
export function runChecklist5x(input: ChecklistGroupInput): GroupOutput {
  if (!input.symptoms.includes("S-CHECKLIST")) return { rows: [], causes: [] };
  const listed = targets(input);
  const out: Finding[] = [tabFinding(input, listed, input.page)];
  const { item } = namedItem(input, "checklist.json");
  if (item) {
    const subject = text(item.sourceId) ?? labelOf(item);
    out.push(
      nameFinding(item, input.page, subject),
      ...targetFindings(input, item, listed, subject),
      tickFinding(input, item, listed, subject),
    );
  }
  return collect(V, out);
}

export const checklist5x: CheckGroupPack<ChecklistGroupInput> = {
  id: "checklist-5x",
  version: V,
  groups: ["Item", "User history"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "5.x" && symptom === "S-CHECKLIST"
      ? [
          "app-data.json",
          "checklist.json",
          "workflow.json",
          "knowledge-content.json",
          "segment.json",
        ]
      : [],
  run: runChecklist5x,
};
