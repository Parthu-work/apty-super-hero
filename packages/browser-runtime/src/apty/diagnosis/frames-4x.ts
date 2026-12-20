/**
 * The 4.x Frames rows (SE flow WP9, rule prefix FR4): the pages (frames)
 * in `form.json` that a flow's milestone steps need. The player decides a
 * frame's activity in its `FrameService` (`frame.enroll.ts:25`, bundled in
 * react-components/workflows/static-4.24.3/workflows.js). The Agent
 * decides what the file settles (R4-02: never active, or not in the file),
 * a URI frame by its pattern on this page's address, and an anchor frame
 * whose anchors are CSS or XPath by the page's lookups; the rest is "?"
 * with the frame's inputs (AUDIT-CORRECTIONS D6.4, O-3). Paths are under
 * apty-assist `player3.0/src/` at `bbb4cbc`.
 */
import type { RegexOutcomes } from "@apty/agent-core";
import type { FrameStep4x } from "../probes/frame-elements-4x.js";
import type { Finding, GroupInputBase } from "./check-group.js";
import { type Presence4x, presence4x } from "./element-frames-4x.js";
import { fileOf, isRec, type Rec, records, text } from "./pack-kit.js";
import type { PageFacts4x } from "./page-facts-4x.js";

/** `FrameIdentificationType` (editor-ui `api-models.types.ts:1005-1011`; the player's comes from extension-core). */
const FRAME_TYPES: Record<number, string> = {
  1: "element selection",
  2: "custom script",
  3: "URI",
  4: "label comparison",
  5: "automatic",
};

export type FrameVerdict =
  | { never: string }
  | { open: string; type: string }
  | { missing: true };

/**
 * `resetAnchorsState` (`frames.reducer.ts:31-45`) and `isAllElementsPresent`
 * (`element-helpers.ts:31-34`): an unknown type leaves no state and an
 * empty identification list leaves `[]`, and neither is ever active.
 */
export function frameVerdict(frame: Rec | undefined): FrameVerdict {
  if (!frame) return { missing: true };
  const type = Number(frame.frameIdentificationType);
  const name = FRAME_TYPES[type];
  if (!name) {
    return {
      never: `its identification type ${String(frame.frameIdentificationType)} is unknown to the player`,
    };
  }
  const count = (v: unknown) => (Array.isArray(v) ? v.length : 0);
  if ((type === 1 || type === 5) && count(frame.formIdentification) === 0) {
    return { never: `it has no ${name} elements to identify it` };
  }
  if (type === 4 && count(frame.labelComparisonConditions) === 0) {
    return { never: "it has no label comparison conditions" };
  }
  // The URI check is NotPresent for an empty pattern (FrameService, workflows.js).
  if (type === 3 && !uriPattern4x(frame)) {
    return { never: "it has no URI pattern" };
  }
  return {
    open: `whether it is active here is decided by the player's frame service (${name})`,
    type: name,
  };
}

/**
 * A URI frame's pattern as the player runs it: `String(URI).trim()` (FrameService URI check, workflows.js).
 * @internal
 */
export function uriPattern4x(frame: Rec): string | undefined {
  if (Number(frame.frameIdentificationType) !== 3 || !frame.URI)
    return undefined;
  return String(frame.URI).trim() || undefined;
}

/** Every URI page's pattern in form.json, for the regex worker: the player checks them all (`getFramesData`, frames.effects.ts:101-115). */
export function uriPatterns4x(evidence: GroupInputBase["evidence"]): string[] {
  return records(fileOf(evidence, "form.json").json).flatMap(
    (frame) => uriPattern4x(frame) ?? [],
  );
}

/**
 * Whether the top window's frame check runs at all. `updateFrameStates`
 * filters every frame through its check with no per-frame catch, and
 * `checkFrames` emits only after it (FrameService, workflows.js): one URI
 * pattern `new RegExp` throws on stops every page checked in the top
 * window from being reported.
 */
export type UriCheck4x =
  | { state: "ok" }
  | { state: "broken" | "open"; label: string; pattern: string };

export function uriCheck4x(
  frames: readonly Rec[],
  outcomes: RegexOutcomes,
  url: string | undefined,
): UriCheck4x {
  let open: UriCheck4x | undefined;
  for (const frame of frames) {
    const pattern = uriPattern4x(frame);
    if (!pattern) continue;
    const label = text(frame.name) ?? `frame ${String(frame.id)}`;
    const outcome = url ? outcomes(pattern) : undefined;
    if (outcome === "invalid") return { state: "broken", label, pattern };
    if (outcome !== "match" && outcome !== "no_match") {
      open ??= { state: "open", label, pattern };
    }
  }
  return open ?? { state: "ok" };
}

/** The anchor frame check looks for each anchor in the frame its `frames` lead to (`getElementIFramePath`, workflows.js). */
const framesOfAnchor = (anchor: Rec | undefined) =>
  records(anchor?.frames).flatMap((f) => text(f.attachIn) ?? []);

/** URI and custom-script pages, and anchors naming no frame, are checked in the top window (`initFrameStates`, workflows.js). */
function checkedInTop(frame: Rec): boolean {
  const type = Number(frame.frameIdentificationType);
  if (type === 2 || type === 3) return true;
  const anchors =
    type === 4
      ? records(frame.labelComparisonConditions).map((c) =>
          isRec(c.element) ? c.element : undefined,
        )
      : anchorsOf(frame);
  return anchors.some((anchor) => framesOfAnchor(anchor).length === 0);
}

/** The player's milestone test: `step.isMilestone` truthy (flows.effects.ts:289-296, :376-379). */
export const isMilestone4x = (step: Rec | undefined): boolean =>
  Boolean(step?.isMilestone);

/**
 * A milestone step with no page: `activeFrames.includes(undefined)` never holds.
 * @internal
 */
export const NO_FRAME = "";

const anchorKey = (formId: string, index: number) => `form-${formId}-${index}`;

const anchorsOf = (frame: Rec | undefined): Rec[] => {
  const type = Number(frame?.frameIdentificationType);
  return type === 1 || type === 5 ? records(frame?.formIdentification) : [];
};

/** The CSS and XPath anchors of the steps' milestone frames, for the page probe. */
export function anchorProbes4x(
  evidence: GroupInputBase["evidence"],
  steps: readonly Rec[],
): FrameStep4x[] {
  const frames = records(fileOf(evidence, "form.json").json);
  return [...milestoneFrames(steps).keys()].flatMap((formId) =>
    anchorsOf(frames.find((f) => String(f.id) === formId)).flatMap(
      (anchor, i): FrameStep4x[] => {
        const type = Number(anchor.elementIdentificationType);
        const selector =
          type === 3
            ? text(anchor.CSS)
            : type === 4
              ? text(anchor.XPath)
              : undefined;
        if (!selector || (type !== 3 && type !== 4)) return [];
        const framePath = framesOfAnchor(anchor);
        return [
          {
            id: anchorKey(formId, i),
            type,
            selector,
            ...(framePath.length > 0 ? { framePath } : {}),
          },
        ];
      },
    ),
  );
}

export interface FrameDecided4x {
  state: "active" | "inactive";
  /** Decided by the player's own lookup (a URI pattern or XPath anchors), not by a CSS lookup. */
  sure: boolean;
  why: string;
  evidence: string[];
  pattern?: string;
}

export type FrameActivity4x =
  | FrameDecided4x
  | { state: "stalled"; label: string; pattern: string; own: boolean }
  | { state: "open"; why?: string };

const anchorText = (anchor: Rec) =>
  Number(anchor.elementIdentificationType) === 4
    ? `XPath ${text(anchor.XPath)}`
    : `CSS ${text(anchor.CSS)}`;

/**
 * Whether a frame `frameVerdict` leaves open is active on this page. URI:
 * `new RegExp(URI.trim()).test(top.location.href)`, unanchored and
 * case-sensitive. Anchors: active only when every one is Present or
 * NotVisible (`isAllElementsPresent`, element-helpers.ts:31-34). A page
 * checked in the top window is never active while any URI pattern throws
 * (`uriCheck4x`).
 */
export function frameActivity4x(
  frame: Rec,
  page: PageFacts4x,
  outcomes: RegexOutcomes,
  uri: UriCheck4x,
): FrameActivity4x {
  const pattern = uriPattern4x(frame);
  const url = page.url;
  const outcome = pattern && url ? outcomes(pattern) : undefined;
  if (pattern && outcome === "invalid") {
    return {
      state: "stalled",
      label: text(frame.name) ?? `frame ${String(frame.id)}`,
      pattern,
      own: true,
    };
  }
  if (checkedInTop(frame) && uri.state === "broken") {
    return { ...uri, state: "stalled", own: false };
  }
  if (pattern) {
    const evidence = [
      `URI pattern: ${pattern}`,
      ...(url ? [`page: ${url}`] : []),
    ];
    if (outcome !== "match" && outcome !== "no_match") {
      return {
        state: "open",
        why: url
          ? `its URI pattern "${pattern}" could not be run on this page's address`
          : "this page's address was not read",
      };
    }
    if (uri.state === "open") return topOpen(uri);
    const matches = outcome === "match";
    return {
      state: matches ? "active" : "inactive",
      sure: true,
      why: `its URI pattern "${pattern}" ${matches ? "matches" : "does not match"} this page's address`,
      evidence,
      pattern,
    };
  }
  if (checkedInTop(frame) && uri.state === "open") return topOpen(uri);
  const anchors = anchorsOf(frame);
  const seen = anchors.map((anchor, i): [Rec, Presence4x] => [
    anchor,
    presence4x(
      page,
      anchor,
      anchorKey(String(frame.id), i),
      framesOfAnchor(anchor),
    ),
  ]);
  const missing = seen.filter(([, p]) => p.at === "missing");
  if (missing.length > 0) {
    return {
      state: "inactive",
      sure: missing.some(([, p]) => p.sure),
      why: `${missing.length} of its ${anchors.length} anchor elements ${missing.length === 1 ? "is" : "are"} not on this page`,
      evidence: missing
        .slice(0, 3)
        .map(([anchor]) => `anchor not on this page: ${anchorText(anchor)}`),
    };
  }
  if (seen.length > 0 && seen.every(([, p]) => p.at === "here")) {
    return {
      state: "active",
      sure: seen.every(([, p]) => p.sure),
      why: `all ${seen.length} of its anchor elements are on this page`,
      evidence: seen
        .slice(0, 3)
        .map(([anchor]) => `anchor on this page: ${anchorText(anchor)}`),
    };
  }
  return { state: "open" };
}

const topOpen = (uri: { label: string; pattern: string }): FrameActivity4x => ({
  state: "open",
  why: `the URI pattern "${uri.pattern}" of ${uri.label} could not be run on this page's address, and one the player's RegExp throws on stops it deciding every page in the top window`,
});

export interface FrameDecider4x {
  page: PageFacts4x;
  outcomes: RegexOutcomes;
}

function neverRow(
  formId: string,
  step: string,
  label: string,
  never: string,
  fix = "In 4.x Studio, fix the frame's identification, publish and reload.",
): Finding {
  return {
    ruleId: "FR4-R4-02",
    condition: "R4-02",
    group: "Steps",
    label: `${label} can never be active`,
    status: "fail",
    reason: `${step} needs ${label}, but ${never}, so the frame is never active and the step never shows.`,
    fix,
    evidence: [`form.json: frame ${formId}`],
    subject: formId,
  };
}

/** R4-01 for a frame the file leaves open: decided here when its URI pattern or anchors can be. */
function activityRow(
  formId: string,
  step: string,
  label: string,
  type: string,
  open: string,
  activity: FrameActivity4x | undefined,
): Finding {
  const base = {
    ruleId: "FR4-R4-01" as const,
    condition: "R4-01",
    group: "Steps" as const,
    subject: formId,
    source: "page" as const,
  };
  const fileLine = `form.json: frame ${formId}, ${type}`;
  if (activity?.state === "active") {
    return {
      ...base,
      label: `${label} is ${activity.sure ? "" : "likely "}active on this page`,
      status: activity.sure ? "pass" : "unknown",
      reason: `${step} needs ${label} to be active, and ${activity.why}.`,
      evidence: [fileLine, ...activity.evidence],
    };
  }
  if (activity?.state === "inactive") {
    // A later milestone's page is often another page of the flow: a candidate, not an issue.
    return {
      ...base,
      label: `${label} is ${activity.sure ? "not" : "likely not"} active on this page`,
      status: "unknown",
      candidate: true,
      reason: `${step} is a milestone and shows only while ${label} is active, and ${activity.why}: if ${step} is the step that does not show, it is waiting for that page.`,
      fix: `Play the flow on the page ${label} identifies; if this is that page, fix ${label}'s identification in 4.x Studio, publish and reload.`,
      evidence: [fileLine, ...activity.evidence],
    };
  }
  return {
    ...base,
    label: `${label}: ${open}`,
    status: "unknown",
    reason: `${step} needs ${label} to be active: every one of its identifications must be present (or present but hidden) on the page.${activity?.state === "open" && activity.why ? ` Not decided here: ${activity.why}.` : ""}`,
    evidence: [fileLine],
  };
}

export function frameFindings(
  evidence: GroupInputBase["evidence"],
  formIds: ReadonlyMap<string, string>,
  decider?: FrameDecider4x,
): Finding[] {
  if (formIds.size === 0) return [];
  const forms = fileOf(evidence, "form.json");
  if (forms.status !== "ok") {
    return [
      {
        ruleId: "FR4-R4-01",
        condition: "R4-01",
        group: "Steps",
        label: "Frames (form.json): not read",
        status: "unknown",
        reason: `form.json was not read (${forms.status}), so the frames milestone steps need are not checked.`,
        subject: "form.json",
      },
    ];
  }
  const frames = records(forms.json);
  const uri = decider
    ? uriCheck4x(frames, decider.outcomes, decider.page.url)
    : undefined;
  const out: Finding[] = [];
  for (const [formId, step] of formIds) {
    if (formId === NO_FRAME) {
      out.push({
        ruleId: "FR4-R4-02",
        condition: "R4-02",
        group: "Steps",
        label: `${step} is a milestone attached to no page`,
        status: "fail",
        reason: `${step} is a milestone but names no frame (page), so its page is never active and the step never shows.`,
        fix: "In 4.x Studio, attach the step to its page (frame), publish and reload.",
        evidence: ["steps file: isMilestone with no formId"],
        subject: step,
      });
      continue;
    }
    const frame = frames.find((f) => String(f.id) === formId);
    const verdict = frameVerdict(frame);
    const label = text(frame?.name) ?? `frame ${formId}`;
    if ("missing" in verdict) {
      out.push({
        ruleId: "FR4-R4-02",
        condition: "R4-02",
        group: "Steps",
        label: `${step} needs ${label}, which form.json does not hold`,
        status: "fail",
        reason: `${step} is a milestone on frame ${formId}, which is not in form.json, so it is never active and the step never shows.`,
        fix: "In 4.x Studio, publish the frame (page) the step is attached to, or re-attach the step, then reload.",
        evidence: [`form.json: no frame ${formId}`],
        subject: formId,
      });
      continue;
    }
    if ("never" in verdict) {
      out.push(neverRow(formId, step, label, verdict.never));
      continue;
    }
    const activity =
      frame && decider && uri
        ? frameActivity4x(frame, decider.page, decider.outcomes, uri)
        : undefined;
    out.push(
      activity?.state === "stalled"
        ? neverRow(
            formId,
            step,
            label,
            activity.own
              ? `its URI pattern "${activity.pattern}" is not a valid regular expression: the player's frame check throws on it, which stops it deciding every page in the top window`
              : `the URI pattern "${activity.pattern}" of ${activity.label} is not a valid regular expression: the player's frame check throws on it, which stops it deciding every page in the top window, this one included`,
            `In 4.x Studio, correct ${activity.label}'s URI pattern, publish and reload.`,
          )
        : activityRow(
            formId,
            step,
            label,
            verdict.type,
            verdict.open,
            activity,
          ),
    );
  }
  return out;
}

/** The frames a flow's milestone steps need (F4-29, F4-73): formId → "Step n". */
export function milestoneFrames(steps: readonly Rec[]): Map<string, string> {
  const out = new Map<string, string>();
  steps.forEach((step, index) => {
    if (isMilestone4x(step)) {
      const id = step.formId == null ? NO_FRAME : String(step.formId);
      if (!out.has(id)) out.set(id, `Step ${index + 1}`);
    }
  });
  return out;
}
