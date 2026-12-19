/**
 * "It doesn't start here" for 4.x (F4-88, the 4.x side of LC5-05): a 4.x
 * flow has no start address. `identifyStepToPlay` (apty-assist
 * `player3.0/src/components/player-ui/body/content/tool-list/flows/flows.effects.ts:280-302`
 * at `bbb4cbc`) starts at the last milestone step whose page (frame) is
 * active, else at step 1, even when step 1 is a milestone whose page is not
 * active; a milestone shows only while its page is active
 * (`onStepStateUpdated`, flows.effects.ts:352-410). The player then waits
 * `workflowWaitTime` (15 s) for the step before "WorkFlow Error"; an
 * optional step whose element is missing is skipped to the next. So when
 * the step the run shows first is not here, the Agent says which page the
 * flow starts on, or which step this page belongs to.
 */
import type { RegexOutcomes } from "@apty/agent-core";
import type { Finding } from "./check-group.js";
import { type Presence4x, presence4x } from "./element-frames-4x.js";
import {
  type FrameDecided4x,
  frameActivity4x,
  frameVerdict,
  isMilestone4x,
  type UriCheck4x,
  uriCheck4x,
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

interface Frames4x {
  frames: Rec[];
  uri: UriCheck4x;
}

function framesOf(input: StartInput4x): Frames4x | undefined {
  const forms = fileOf(input.evidence, "form.json");
  if (forms.status !== "ok") return undefined;
  const frames = records(forms.json);
  return { frames, uri: uriCheck4x(frames, input.outcomes, input.page.url) };
}

function pageOf(input: StartInput4x, read: Frames4x, step: Rec): Page {
  if (step.formId == null) return "never";
  const frame = read.frames.find((f) => String(f.id) === String(step.formId));
  if (!frame || !("open" in frameVerdict(frame))) return "never";
  const activity = frameActivity4x(frame, input.page, input.outcomes, read.uri);
  if (activity.state === "stalled") return "never";
  if (activity.state === "open") return "open";
  return { label: text(frame.name) ?? `frame ${String(frame.id)}`, activity };
}

/** The step `identifyStepToPlay` starts at on this page; undefined while a milestone page it reads is undecided. */
export function startOf4x(
  input: StartInput4x,
  steps: readonly Rec[],
): Start4x | undefined {
  if (steps.length === 0) return undefined;
  const read = framesOf(input);
  let sure = true;
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (!step || !isMilestone4x(step) || step.formId == null) continue;
    if (!read) return undefined;
    const page = pageOf(input, read, step);
    if (page === "never") continue;
    if (page === "open") return undefined;
    if (page.activity.state === "active") {
      return { index: i, sure: sure && page.activity.sure, byMilestone: true };
    }
    sure &&= page.activity.sure;
  }
  const first = steps[0];
  if (first && isMilestone4x(first)) {
    if (!read) return undefined;
    const page = pageOf(input, read, first);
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
  const read = framesOf(input);
  if (!read) return [];
  return steps.flatMap((step, i) => {
    if (!isMilestone4x(step)) return [];
    const page = pageOf(input, read, step);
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

interface Played4x {
  /** The step the run shows first (0-based). */
  index: number;
  /** The optional steps skipped before it (1-based). */
  skipped: number[];
  sure: boolean;
}

/**
 * An optional step whose element is NotPresent is skipped to the next
 * (`onStepStateUpdated`, flows.effects.ts:385-396); past the last step the
 * flow ends (`handleNextStepUtil`, play-flow.effects.ts:375-383). Undefined
 * when a skip is not decidable, the flow ends, or it lands on a milestone
 * whose page is not decided active.
 */
function playedFrom(
  input: StartInput4x,
  steps: readonly Rec[],
  start: Start4x,
): Played4x | undefined {
  const skipped: number[] = [];
  let sure = true;
  for (let i = start.index; i < steps.length; i++) {
    const step = steps[i];
    if (!step) return undefined;
    const presence = step.optional ? presenceOf(input.page, step) : undefined;
    if (presence?.at === "open") return undefined;
    if (presence?.at === "missing") {
      skipped.push(i + 1);
      sure &&= presence.sure;
      continue;
    }
    if (i > start.index && isMilestone4x(step)) {
      const read = framesOf(input);
      const page = read ? pageOf(input, read, step) : "open";
      if (typeof page === "string" || page.activity.state !== "active") {
        return undefined;
      }
      sure &&= page.activity.sure;
    }
    return { index: i, skipped, sure };
  }
  return undefined;
}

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
  const played = playedFrom(input, steps, start);
  if (!played) return undefined;
  if (start.waitsFor && played.index === start.index) {
    return waitingRow(input, start, start.waitsFor);
  }
  const startStep = steps[played.index];
  if (!startStep) return undefined;
  const n = played.index + 1;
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
    : steps.some(isMilestone4x)
      ? " (no milestone page is active here)"
      : "";
  const skips = played.skipped;
  const lead =
    skips.length > 0
      ? `Plays from step ${n} after skipping optional step ${listed(skips)}`
      : `Starts at step ${n}`;
  const starts = `"${input.name}" starts at step ${start.index + 1}${how}${
    skips.length > 0
      ? `; step ${listed(skips)} ${skips.length === 1 ? "is" : "are"} optional with no element on this page, so the player skips to step ${n}`
      : ""
  }`;
  const its = skips.length > 0 ? `step ${n}'s element` : "its element";
  const sure = own.sure && start.sure && played.sure;
  if (own.at === "here") {
    return sure
      ? {
          ...base,
          label: `${lead}, whose element is on this page`,
          status: "pass",
          reason: `${starts}.`,
        }
      : undefined;
  }
  if (own.at !== "missing") return undefined;
  const others = steps.flatMap((step, i) =>
    i === played.index || step.stepType === "Floating"
      ? []
      : [{ n: i + 1, presence: presenceOf(input.page, step) }],
  );
  const here = others.filter((s) => s.presence.at === "here").map((s) => s.n);
  const checked = others.filter((s) => s.presence.at !== "open").length;
  const status = sure
    ? { status: "fail" as const }
    : { status: "unknown" as const, candidate: true };
  const entries = entryPoints(input, steps);
  if (here.length > 0) {
    return {
      ...base,
      ...status,
      label: `${lead}, whose element is on another page; this page holds step ${listed(here)}`,
      reason: `${starts}, and ${its} is not on this page, while the element of step ${listed(here)} is: this page is where step ${listed(here)} runs, not where the flow starts. Step ${n} never shows here and ${input.ending(!sure)}.`,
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
      : `${lead}, whose element is not on this page`,
    reason: all
      ? `${starts}, and no step of it has its element on this page: it is played from a page it does not run on. Step ${n} never shows here and ${input.ending(!sure)}.`
      : `${starts}, and ${its} is not on this page${
          checked > 0
            ? `, nor is that of any of the ${checked} other step(s) the Agent could look for`
            : ""
        }. Step ${n} never shows here and ${input.ending(!sure)}.`,
    fix: `Open the page where step ${n}'s element is and play "${input.name}" there. If that is this page, select step ${n}'s element again in 4.x Studio, publish and reload.`,
    evidence: [
      `${checked} of ${others.length} other step(s) checked; none has its element here`,
      ...entries,
    ],
  };
}
