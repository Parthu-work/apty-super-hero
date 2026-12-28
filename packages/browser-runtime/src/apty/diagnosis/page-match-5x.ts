/**
 * Whether any environment covers the page, for a question about content: the
 * widget check's own answer (`widget-not-visible.ts`), since where no
 * environment matches, the player starts nothing. 4.x has it in `load-4x.ts`.
 */
import type { SymptomId } from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type GroupInputBase,
} from "./check-group.js";
import type { RuleId } from "./types.js";
import { diagnoseWidgetNotVisible } from "./widget-not-visible.js";
import type { PageFacts5x } from "./workflow-5x.js";

/** The widget check's causes with which no player starts on this address. */
export const NO_PLAYER_HERE: ReadonlySet<RuleId> = new Set([
  "WNV-00",
  "WNV-01",
  "WNV-02",
  "WNV-03",
]);

const CONTENT: ReadonlySet<SymptomId> = new Set([
  "S-LIST",
  "S-AUTO",
  "S-LAUNCH",
  "S-STEP",
  "S-TOOLTIP",
  "S-LAUNCHER",
  "S-VALIDATION",
  "S-ANNOUNCE",
  "S-CHECKLIST",
  "S-KC",
]);

export const pageMatch5x: CheckGroupPack<
  GroupInputBase & { page?: PageFacts5x }
> = {
  id: "page-match-5x",
  version: "5.x",
  groups: ["Load"],
  files: (version, symptom) =>
    version === "5.x" && CONTENT.has(symptom) ? ["app-urls.json"] : [],
  run: ({ evidence, page, symptoms, excess }) =>
    collect(
      "5.x",
      !page?.url || excess || !symptoms.some((s) => CONTENT.has(s))
        ? []
        : diagnoseWidgetNotVisible(evidence, page.url)
            .verdict.causes.filter((c) => NO_PLAYER_HERE.has(c.ruleId))
            .map((cause) => ({
              ruleId: cause.ruleId,
              condition: cause.ruleId === "WNV-01" ? "W5-04" : "W5-03",
              group: "Load",
              label: "An environment covers this page",
              status: "fail",
              reason: cause.summary,
              fix: cause.fix,
              evidence: cause.evidence,
              subject: "page",
              cardPageId: cause.cardPageId,
            })),
    ),
};
