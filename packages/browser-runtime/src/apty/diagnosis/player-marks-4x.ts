/**
 * DV4-01: the attributes the 4.x player puts on each element it has found,
 * a tooltip's, launcher's or validation's only while it is visible (`tooltips.service.ts:128-134,150-151`,
 * `launchers.service.ts:125-133`, `validations.service.ts:275-283`,
 * `play-flow.service.ts:247,293@rc-4.29.20`; 4.x prints nothing to the
 * Console by default, so this is what the player says without its logs).
 * Only the top page is read. A step's mark stays until the next step.
 */
import type { AptyVersion, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type GroupInputBase,
} from "./check-group.js";
import { flowStepsFile, resolveFlows } from "./content-not-visible-4x.js";
import { namedItem4x } from "./item-gates-4x.js";
import { fileOf, jsonOf, type Rec, records, text } from "./pack-kit.js";
import type { PageFacts4x } from "./page-facts-4x.js";
import { keptRows } from "./schema-causes.js";
import type { RuleId } from "./types.js";

const V: AptyVersion = "4.x";
const NOUNS: Partial<Record<SymptomId, string>> = {
  "S-TOOLTIP": "tooltip",
  "S-LAUNCHER": "launcher",
  "S-VALIDATION": "validation",
  "S-STEP": "step",
};

export type Marks4xInput = GroupInputBase & {
  page: Pick<PageFacts4x, "markers">;
};

function itemsOf(input: Marks4xInput, noun: string): Rec[] {
  if (noun !== "step") {
    const all = keptRows(fileOf(input.evidence, `${noun}.json`));
    if (!input.query) return all;
    const item = namedItem4x(all, input.query);
    return item ? [item] : [];
  }
  const [flow, ...others] = input.query
    ? resolveFlows(records(jsonOf(input.evidence, "flow.json")), input.query)
    : [];
  return flow && others.length === 0
    ? records(jsonOf(input.evidence, flowStepsFile(String(flow.id))))
    : [];
}

const nameOf = (r: Rec) => text(r.name) ?? text(r.title) ?? String(r.id);

/** @internal */
export function runMarks4x(input: Marks4xInput) {
  const { markers } = input.page;
  const noun = input.symptoms.map((s) => NOUNS[s]).find((n) => n !== undefined);
  if (!markers || !noun) return { rows: [], causes: [] };
  const items = itemsOf(input, noun);
  if (items.length === 0) return { rows: [], causes: [] };
  const marked = items.filter((r) => markers.includes(`${noun}-${r.id}`));
  return collect(V, [
    {
      ruleId: "DV4-01" as RuleId,
      condition: "DV4-01",
      group: "Element",
      subject: `marked-${noun}s`,
      source: "page",
      status: marked.length > 0 ? "pass" : "info",
      label:
        marked.length > 0
          ? `The 4.x player says it is on the element of: ${marked.slice(0, 5).map(nameOf).join(", ")}`
          : `The 4.x player has marked no element of ${items.length === 1 ? `"${nameOf(items[0] as Rec)}"` : `these ${noun}s`} in the top page`,
      reason:
        marked.length > 0
          ? noun === "step"
            ? "The player marks the running step's element once it has found it."
            : "The player marks an element only once it has found it and sees it on the page."
          : "The player marks each element it finds. With no mark, it has not found the element, or has not looked for it because another gate comes first. An element inside a frame is not read here.",
      evidence: marked
        .slice(0, 10)
        .map((r) =>
          noun === "step"
            ? `data-apty-workflow-step-id = ${r.id}`
            : `data-apty-${noun}-${r.id}`,
        ),
    },
  ]);
}

export const playerMarks4x: CheckGroupPack<Marks4xInput> = {
  id: "player-marks-4x",
  version: V,
  groups: ["Element"],
  files: () => [],
  run: runMarks4x,
};
