/**
 * "It doesn't start here" for 4.x (F4-88, the 4.x side of LC5-05): a 4.x
 * flow has no start address. `identifyStepToPlay` (apty-assist
 * `player3.0/src/components/player-ui/body/content/tool-list/flows/flows.effects.ts:280-302`
 * at `bbb4cbc`) starts at the last milestone step whose page (frame) is
 * active, else at step 1, even when step 1 is a milestone whose page is not
 * active; a milestone shows only while its page is active
 * (`onStepStateUpdated`, flows.effects.ts:352-410). The player then waits
 * `workflowWaitTime` (15 s) for the step before "WorkFlow Error". So when
 * the start step's page or element is not here, the Agent says which page
 * the flow starts on, or which step this page belongs to.
 */
import type { RegexOutcomes } from "@apty/agent-core";
import type { Finding } from "./check-group.js";
import { type Presence4x, presence4x } from "./element-frames-4x.js";
import {
  type FrameDecided4x,
  frameActivity4x,
  frameVerdict,
} from "./frames-4x.js";
import { fileOf, type Rec, records, text } from "./pack-kit.js";
import type { PageFacts4x } from "./page-facts-4x.js";
import type { ClientEvidence } from "./types.js";

const STEPS_LISTED = 6;

export interface Start4x {
  /** The start step's place in the steps file (0-based). */
  index: number;
  /** Every page the choice read was decided by the player's own lookups. */
  sure: boolean;
  /** Chosen as the last milestone whose page is active here. */
  byMilestone: boolean;
  /** Step 1 is a milestone whose page is not active here: the run waits for that page. */
  waitsFor?: { label: string; activity: FrameDecided4x };
}

export interface StartInput4x {
  evidence: ClientEvidence;
  page: PageFacts4x;
  outcomes: RegexOutcomes;
}

type Page = "never" | "open" | { label: string; activity: FrameDecided4x };

function pageOf(input: StartInput4x, frames: Rec[], step: Rec): Page {
  const frame = frames.find((f) => String(f.id) === String(step.formId));
  if (!frame || !("open" in frameVerdict(frame))) return "never";
  const activity = frameActivity4x(frame, input.page, input.outcomes);
  if (activity.state === "invalid") return "never";
  if (activity.state === "open") return "open";
  return { label: text(frame.name) ?? `frame ${String(frame.id)}`, activity };
}

const isMilestone = (step: Rec | undefined) =>
  step?.isMilestone === true && step.formId != null;

/** The step `identifyStepToPlay` starts at on this page; undefined while a milestone page it reads is undecided. */
export function startOf4x(
  input: StartInput4x,
  steps: readonly Rec[],
): Start4x | undefined {
  if (steps.length === 0) return undefined;
  const forms = fileOf(input.evidence, "form.json");
  const frames = forms.status === "ok" ? records(forms.json) : undefined;
  let sure = true;
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (!isMilestone(step) || !step) continue;
    if (!frames) return undefined;
    const page = pageOf(input, frames, step);
    if (page === "never") continue;
    if (page === "open") return undefined;
    if (page.activity.state === "active") {
      return { index: i, sure: sure && page.activity.sure, byMilestone: true };
    }
    sure &&= page.activity.sure;
  }
  const first = steps[0];
  if (isMilestone(first) && first && frames) {
    const page = pageOf(input, frames, first);
    if (page === "never" || page === "open") return undefined;
    if (page.activity.state === "inactive") {
      return {
        index: 0,
        sure,
        byMilestone: false,
        waitsFor: { label: page.label, activity: page.activity },
      };
    }
  }
  return { index: 0, sure, byMilestone: false };
}

const listed = (ns: number[]) =>
  ns.length > STEPS_LISTED
    ? `${ns.slice(0, STEPS_LISTED).join(", ")} and ${ns.length - STEPS_LISTED} more`
    : ns.join(", ");

export interface StartPageInput4x extends StartInput4x {
  id: string;
  name: string;
  /** What a required step not found does, as the step rows say it (D-34). */
  ending(would: boolean): string;
}

/** Where each milestone starts the flow, for the evidence: "step 3 on Leads (URI pattern /leads)". */
function entryPoints(input: StartInput4x, steps: readonly Rec[]): string[] {
  const forms = fileOf(input.evidence, "form.json");
  if (forms.status !== "ok") return [];
  const frames = records(forms.json);
  return steps.flatMap((step, i) => {
    if (!isMilestone(step)) return [];
    const page = pageOf(input, frames, step);
    if (typeof page === "string" || page.activity.state !== "inactive") {
      return [];
    }
    const pattern = page.activity.pattern;
    return [
      `entry point: step ${i + 1} on ${page.label}${pattern ? ` (URI pattern ${pattern})` : ""}, not active here`,
    ];
  });
}

function waitingRow(
  input: StartPageInput4x,
  start: Start4x,
  waits: NonNullable<Start4x["waitsFor"]>,
): Finding {
  const { label, activity } = waits;
  const pattern = activity.pattern;
  return {
    ruleId: "FL4-F4-88",
    condition: "F4-88",
    group: "Steps",
    subject: input.id,
    source: "page",
    label: `Starts at step 1, on ${label}, which is not this page`,
    ...(start.sure
      ? { status: "fail" as const }
      : { status: "unknown" as const, candidate: true }),
    reason: `"${input.name}" has no start address: the player starts at the last milestone step whose page is active, else at step 1. No milestone page is active here, so it starts at step 1, which shows only on ${label}, and ${activity.why}. The step never shows here and ${input.ending(!start.sure)}.`,
    fix: pattern
      ? `Open a page whose address matches "${pattern}" and play "${input.name}" there. If it should start on this page, change ${label}'s URI pattern in 4.x Studio (or make a step on this page a milestone), publish and reload.`
      : `Open the page that has ${label}'s anchor elements and play "${input.name}" there. If it should start on this page, fix ${label}'s anchors in 4.x Studio, publish and reload.`,
    evidence: [`step 1 page: ${label}`, ...activity.evidence],
  };
}

const presenceOf = (page: PageFacts4x, step: Rec): Presence4x =>
  step.stepType === "Floating"
    ? { at: "open", sure: false }
    : presence4x(page, step, String(step.id));

/**
 * F4-88: the step the run starts at is not on this page. Names the page it
 * waits for, the steps whose elements are here, or that none are.
 */
export function startPageFinding4x(
  input: StartPageInput4x,
  steps: readonly Rec[],
): Finding | undefined {
  const start = startOf4x(input, steps);
  if (!start) return undefined;
  if (start.waitsFor) return waitingRow(input, start, start.waitsFor);
  const startStep = steps[start.index];
  if (!startStep) return undefined;
  const n = start.index + 1;
  const own = presenceOf(input.page, startStep);
  const base = {
    ruleId: "FL4-F4-88" as const,
    condition: "F4-88",
    group: "Steps" as const,
    subject: input.id,
    source: "page" as const,
  };
  const how = start.byMilestone
    ? " (the last milestone whose page is active here)"
    : steps.some(isMilestone)
      ? " (no milestone page is active here)"
      : "";
  if (own.at === "here") {
    return own.sure && start.sure
      ? {
          ...base,
          label: `Starts at step ${n}, whose element is on this page`,
          status: "pass",
          reason: `"${input.name}" starts at step ${n}${how}.`,
        }
      : undefined;
  }
  if (own.at !== "missing") return undefined;
  const others = steps.flatMap((step, i) =>
    i === start.index || step.stepType === "Floating"
      ? []
      : [{ n: i + 1, presence: presenceOf(input.page, step) }],
  );
  const here = others.filter((s) => s.presence.at === "here").map((s) => s.n);
  const checked = others.filter((s) => s.presence.at !== "open").length;
  const sure = own.sure && start.sure;
  const status = sure
    ? { status: "fail" as const }
    : { status: "unknown" as const, candidate: true };
  const entries = entryPoints(input, steps);
  if (here.length > 0) {
    return {
      ...base,
      ...status,
      label: `Starts at step ${n}, whose element is on another page; this page holds step ${listed(here)}`,
      reason: `"${input.name}" starts at step ${n}${how}, and its element is not on this page, while the element of step ${listed(here)} is: this page is where step ${listed(here)} runs, not where the flow starts. The start step never shows here and ${input.ending(!sure)}.`,
      fix: `Open the page where step ${n}'s element is and play "${input.name}" there. If it should start on this page, in 4.x Studio make step ${here[0]} a milestone on a page that is active here, publish and reload.`,
      evidence: [`steps with their element here: ${listed(here)}`, ...entries],
    };
  }
  const all = checked === others.length;
  return {
    ...base,
    ...status,
    label: all
      ? `No step of "${input.name}" has its element on this page`
      : `Starts at step ${n}, whose element is not on this page`,
    reason: all
      ? `"${input.name}" starts at step ${n}${how}, and no step of it has its element on this page: it is played from a page it does not run on. The start step never shows here and ${input.ending(!sure)}.`
      : `"${input.name}" starts at step ${n}${how}, and its element is not on this page${
          checked > 0
            ? `, nor is that of any of the ${checked} other step(s) the Agent could look for`
            : ""
        }. The start step never shows here and ${input.ending(!sure)}.`,
    fix: `Open the page where step ${n}'s element is and play "${input.name}" there. If that is this page, select step ${n}'s element again in 4.x Studio, publish and reload.`,
    evidence: [
      `${checked} of ${others.length} other step(s) checked; none has its element here`,
      ...entries,
    ],
  };
}
