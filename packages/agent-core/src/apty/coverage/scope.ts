/**
 * What the Agent can and cannot check, for the panel in Options: generated
 * from the symptoms its router enables and from the topics it hands to
 * someone else, so the panel cannot promise more than the code does.
 */
import type { AptyVersion } from "../content-source.js";
import { ENABLED_SYMPTOMS, type SymptomId } from "./symptoms.js";
import { symptomsForVersion } from "./version-names.js";

const VERSIONS: readonly AptyVersion[] = ["4.x", "5.x"];

export interface CheckedTopic {
  symptom: SymptomId;
  /** The Apty versions that have the feature under this name. */
  versions: AptyVersion[];
}

export const checkedTopics = (): CheckedTopic[] =>
  [...ENABLED_SYMPTOMS].map((symptom) => ({
    symptom,
    versions: VERSIONS.filter((version) =>
      symptomsForVersion([symptom], version).symptoms.includes(symptom),
    ),
  }));

/** The topics outside a page and its published files, by hand-off id. */
export const HANDOFF_IDS = [
  "MOBILE",
  "DESKTOP_WIDGET",
  "DESKTOP_STUDIO",
  "ADMIN_ACCESS",
  "STUDIO_SESSION",
  "SSO",
  "POLICY_ROLLOUT",
  "PERF",
  "PDF_EXPORT",
  "ONPREM_INFRA",
  "MEDIA_UPLOAD",
  "ANALYTICS_BACKEND",
  "PUBLISH_ERRORS",
  "MIGRATION_SKIPS",
  "AUDIT_TRAIL",
] as const;

export type HandoffId = (typeof HANDOFF_IDS)[number];

export interface HandoffTopic {
  id: HandoffId;
  /** False while the chat has no answer for the topic: the panel then says so. */
  ready: boolean;
}

/**
 * The seam for the hand-off table (`diagnosis/handoffs.ts`): pass the ids it
 * answers. Until it exists none is ready.
 */
export const handoffTopics = (
  answered: ReadonlySet<string> = new Set(),
): HandoffTopic[] =>
  HANDOFF_IDS.map((id) => ({ id, ready: answered.has(id) }));
