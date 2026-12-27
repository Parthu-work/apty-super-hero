/**
 * A file every item leans on that answers an error, or no JSON: both
 * players then go on with an empty one and say nothing, so its rows are
 * missing for as long as it fails. apty-dap @7136bd44
 * `libs/shared/axios-client/src/axios-client.ts:74-144`; apty-assist
 * @bbb4cbc `player3.0/src/api/http.ts:261-275`. One failure can be over
 * before the page loads again, so it is a possible cause, not a stated one.
 */
import {
  type AptyVersion,
  CASE_SYMPTOMS,
  type SymptomId,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
} from "./check-group.js";
import { defaultThemeId, inThemes } from "./load-5x.js";
import { FILE_PROBLEMS, fileOf, notThere } from "./pack-kit.js";
import { DEFAULT_THEMES } from "./theme-5x.js";
import type { ClientEvidence } from "./types.js";

const LOST_5X: Record<string, string> = {
  "theme.json":
    "the application's default theme is not found, and the player starts nothing",
  "rule.json":
    "every rule counts as not published: an item that needs one does not show, and no auto-trigger runs",
  "segment.json":
    "no segment is known, and who sees the widget and its items is not what was published",
};
const LOST_4X: Record<string, string> = {
  "form.json":
    "no page (frame) is known, and no tooltip, launcher, validation or announcement is ever active",
  "rules.json": "no rule is known, and no flow starts by itself",
  "segments.json":
    "no segment is known, and every user gets what was meant for some",
};

const themeIsBuiltIn = (evidence: ClientEvidence): boolean => {
  const id = defaultThemeId(evidence);
  return !id || inThemes(fileOf(evidence, DEFAULT_THEMES), id);
};

function failedFiles(
  { evidence }: GroupInputBase,
  version: AptyVersion,
): Finding[] {
  const lost = version === "5.x" ? LOST_5X : LOST_4X;
  return Object.entries(lost).flatMap(([name, effect]) => {
    const file = fileOf(evidence, name);
    if (
      (file.status !== "http_error" && file.status !== "unparsable") ||
      notThere(file) ||
      (name === "theme.json" && themeIsBuiltIn(evidence))
    ) {
      return [];
    }
    return [
      {
        ruleId: version === "5.x" ? "LD5-05" : "LD4-D-43",
        condition: version === "5.x" ? "LD5-05" : "LD4-D-43",
        group: "Load",
        label: `${name} could not be read`,
        status: "unknown",
        candidate: true,
        reason: `${FILE_PROBLEMS[file.status].text(file)} While it fails the player goes on as if it were empty: ${effect}.`,
        fix: "Reload the page and check again. If the file still fails, publish again; if that does not help, send Apty support the file's address and its status.",
        evidence: [
          `${name}: ${file.httpStatus ? `HTTP ${file.httpStatus}` : "not JSON"}`,
        ],
        subject: name,
      } as Finding,
    ];
  });
}

const pack = (version: "4.x" | "5.x"): CheckGroupPack<GroupInputBase> => ({
  id: `failed-files-${version[0]}x`,
  version,
  groups: ["Load"],
  files: (asked: AptyVersion, symptom: SymptomId) =>
    asked === version && version === "5.x" && CASE_SYMPTOMS.has(symptom)
      ? ["app-data.json"]
      : [],
  run: (input) => collect(version, failedFiles(input, version)),
});

export const failedFiles5x = pack("5.x");
export const failedFiles4x = pack("4.x");
