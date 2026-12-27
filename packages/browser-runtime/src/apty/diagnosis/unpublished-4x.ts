import { fileOf, notThere } from "./pack-kit.js";
import type { ClientEvidence } from "./types.js";

/** What the 4.x player reads for each environment, whatever the item. */
const ENVIRONMENT_FILES_4X = [
  "flow.json",
  "tooltip.json",
  "launcher.json",
  "validation.json",
  "announcement.json",
  "onboarding.json",
  "knowledge-content.json",
  "segments.json",
  "rules.json",
  "form.json",
];

/** With every file of the environment missing, it is the environment to check, not one kind of item. */
export const NOTHING_PUBLISHED_4X =
  "Nothing is published for the environment this check read";

export function environmentUnpublished4x(
  evidence: ClientEvidence,
): string | undefined {
  const asked = ENVIRONMENT_FILES_4X.map((name) =>
    fileOf(evidence, name),
  ).filter((file) => file.status !== "not_observed");
  return asked.length > 1 && asked.every(notThere)
    ? `${NOTHING_PUBLISHED_4X}: ${asked.map((file) => file.name).join(", ")} all answer 404. The environment ID may belong to another application, or nothing was ever published to it.`
    : undefined;
}
