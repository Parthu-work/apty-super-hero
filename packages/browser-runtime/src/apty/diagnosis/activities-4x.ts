/**
 * The 4.x activity rows (Phase 3, AC4) for S-SCRIPT. Activities record a
 * business process from page events; the user sees nothing, so every row
 * is info. Their augmentation scripts are inventoried, parsed and checked
 * against the page CSP by the scripts group (SCR-12). Paths are under
 * apty-assist `player3.0/src/` at `bbb4cbc`.
 */
import type { AptyVersion, SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupOutput,
} from "./check-group.js";
import type { Tool4xInput } from "./item-gates-4x.js";
import { jsonOf, type Rec, records, text } from "./pack-kit.js";
import type { RuleId } from "./types.js";
import { flagOn } from "./widget-not-visible-4x.js";

const V: AptyVersion = "4.x";

/** @internal */
export type Activities4xInput = Tool4xInput;

const row = (subject: string) => ({
  ruleId: "AC4-D-36" as RuleId,
  condition: "D-36",
  group: "Scripts" as const,
  subject,
});

const nameOf = (a: Rec) => text(a.name) ?? String(a.id);
const unbound = (list: unknown) =>
  records(list).filter((x) => Array.isArray(x.events) && x.events.length === 0);

/** One activity's behaviour (`activities.effects.ts:110-187`; `activities.helper.ts:124-157`). */
function activityFinding(activity: Rec): Finding {
  const events = records(activity.events);
  const start = events.some((e) => e.isStartEvent === true);
  const scripts = records(activity.augmentationScript);
  const rules = records(activity.rules);
  const exitOnly =
    unbound(activity.augmentationScript).length +
    unbound(activity.rules).length;
  const notes = [
    `${events.length} event(s), ${rules.length} rule(s), ${scripts.length} augmentation script(s)`,
    start
      ? "events before its start event are ignored until it starts"
      : undefined,
    exitOnly > 0
      ? `${exitOnly} rule(s) or script(s) with no event run only at an exit point`
      : undefined,
  ].filter(Boolean);
  return {
    ...row(String(activity.id)),
    label: `Activity "${nameOf(activity)}": ${notes.join("; ")}`,
    status: "info",
  };
}

/** @internal */
export function runActivities4x(input: Activities4xInput): GroupOutput {
  if (!input.symptoms.includes("S-SCRIPT")) return { rows: [], causes: [] };
  const flags = jsonOf(input.evidence, "feature-flag.json");
  // D-36: off without enhancedActivities, and when self-hosted (`activities.effects.ts:112-117`).
  const activities = records(jsonOf(input.evidence, "activities.json"));
  if (!flagOn(flags, "enhancedActivities") || flagOn(flags, "selfHosted")) {
    return collect(V, [
      {
        ...row("activities"),
        label: flagOn(flags, "selfHosted")
          ? "Activities: off (self-hosted), so their rules and scripts never run"
          : "Activities: off (their flag is off), so their rules and scripts never run",
        ...(activities.length > 0
          ? {
              status: "unknown" as const,
              candidate: true,
              reason: `activities.json holds ${activities.length} activity(ies), and none of them starts here.`,
              fix: "If the script belongs to an activity, that is why it does not run: move it to a page or a workflow, or ask Apty Support about activities for this tenant.",
            }
          : { status: "info" as const }),
      },
    ]);
  }
  const q = input.query?.trim().toLowerCase();
  const named = q
    ? activities.filter(
        (a) => String(a.id) === q || nameOf(a).toLowerCase() === q,
      )
    : [];
  return collect(V, [
    {
      ...row("activities"),
      label: `Activities: on, ${activities.length} published`,
      status: "info",
      reason:
        "An activity's progress is kept in the browser's localStorage until an exit point completes it; a rule or script runs only when its event is captured on the page.",
    },
    ...named.slice(0, 1).map(activityFinding),
  ]);
}

export const activities4x: CheckGroupPack<Activities4xInput> = {
  id: "activities-4x",
  version: V,
  groups: ["Scripts"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "4.x" && symptom === "S-SCRIPT"
      ? ["activities.json", "feature-flag.json"]
      : [],
  run: runActivities4x,
};
