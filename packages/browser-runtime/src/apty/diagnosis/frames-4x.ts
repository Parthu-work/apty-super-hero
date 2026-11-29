/**
 * The 4.x Frames rows (SE flow WP9, rule prefix FR4): the pages (frames)
 * in `form.json` that a flow's milestone steps need. The player decides a
 * frame's activity in its closed `FrameService` (`frame.enroll.ts:25`), so
 * the Agent decides only what the file alone settles: a frame that can
 * never be active (R4-02), or one the file does not hold. The rest is "?"
 * with the frame's inputs (AUDIT-CORRECTIONS D6.4, O-3). Paths are under
 * apty-assist `player3.0/src/` at `bbb4cbc`.
 */
import type { AptyVersion, SymptomId } from "@apty/agent-core";
import type { CheckGroupPack, Finding, GroupInputBase } from "./check-group.js";
import { collect } from "./check-group.js";
import { fileOf, isRec, type Rec, records, text } from "./pack-kit.js";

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
  return {
    open: `whether it is active here is decided by the player's frame service (${name})`,
    type: name,
  };
}

export function frameFindings(
  evidence: GroupInputBase["evidence"],
  formIds: ReadonlyMap<string, string>,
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
  const out: Finding[] = [];
  for (const [formId, step] of formIds) {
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
    } else if ("never" in verdict) {
      out.push({
        ruleId: "FR4-R4-02",
        condition: "R4-02",
        group: "Steps",
        label: `${label} can never be active`,
        status: "fail",
        reason: `${step} needs ${label}, but ${verdict.never}, so the frame is never active and the step never shows.`,
        fix: "In 4.x Studio, fix the frame's identification, publish and reload.",
        evidence: [`form.json: frame ${formId}`],
        subject: formId,
      });
    } else {
      out.push({
        ruleId: "FR4-R4-01",
        condition: "R4-01",
        group: "Steps",
        label: `${label}: ${verdict.open}`,
        status: "unknown",
        reason: `${step} needs ${label} to be active: every one of its identifications must be present (or present but hidden) on the page.`,
        evidence: [`form.json: frame ${formId}, ${verdict.type}`],
        subject: formId,
      });
    }
  }
  return out;
}

export interface Frames4xInput extends GroupInputBase {
  /** formId → the step that needs it, as the row names it. */
  formIds: ReadonlyMap<string, string>;
}

export const frames4x: CheckGroupPack<Frames4xInput> = {
  id: "frames-4x",
  version: "4.x",
  groups: ["Steps"],
  files: (version: AptyVersion, symptom: SymptomId) =>
    version === "4.x" && (symptom === "S-STEP" || symptom === "S-LAUNCH")
      ? ["form.json"]
      : [],
  run: (input) => collect("4.x", frameFindings(input.evidence, input.formIds)),
};

/** The frames a flow's milestone steps need (F4-29, F4-73): formId → "Step n". */
export function milestoneFrames(steps: readonly Rec[]): Map<string, string> {
  const out = new Map<string, string>();
  steps.forEach((step, index) => {
    if (step.isMilestone && step.formId != null && isRec(step)) {
      const id = String(step.formId);
      if (!out.has(id)) out.set(id, `Step ${index + 1}`);
    }
  });
  return out;
}
