/**
 * Owner C15 step 4: a feature one Apty version names differently, or does
 * not have. Every entry cites the released players (apty-dap `3f3adba8` =
 * rc-5.2.4, apty-assist `bbb4cbc5`); a feature with no citable equivalent
 * names its closest one as NOT VERIFIED and is never a definite ✗.
 */
import type { AptyVersion } from "../content-source.js";
import type { SymptomId } from "./symptoms.js";

export type VersionFeature =
  | "onboarding"
  | "checklists"
  | "reminders"
  | "recurringAnnouncements";

/** The feature's own words, for transcripts and Copy for support. */
const FEATURE_LABEL: Record<VersionFeature, string> = {
  onboarding: "onboarding",
  checklists: "checklists",
  reminders: "reminders",
  recurringAnnouncements: "recurring announcements",
};

interface Renamed {
  kind: "renamed";
  asked: SymptomId;
  feature: VersionFeature;
  /** The symptom this version runs for it, and that symptom's feature. */
  runs: SymptomId;
  name: VersionFeature;
  evidence: readonly string[];
}

interface Missing {
  kind: "notInVersion";
  asked: SymptomId;
  feature: VersionFeature;
  /** NOT VERIFIED as the same feature. */
  closest: VersionFeature;
  evidence: readonly string[];
}

/** The 4.x and 5.x sides of one feature: data file, item shape, completion. */
const ONBOARDING_4X = [
  "apty-assist:player3.0/src/shared/helpers/cdn-helpers.ts:13@bbb4cbc5 (onboarding.json)",
  "apty-assist:player3.0/src/shared/types/common-models.types.ts:219-229@bbb4cbc5 (OnBoardingTask)",
  "apty-assist:player3.0/src/shared/types/common-models.types.ts:310-319@bbb4cbc5 (ToolsCompletion.Checklists)",
  "apty-assist:player3.0/src/components/app/user-identification/user-identification.effects.ts:236-270@bbb4cbc5 (progress kept as checklists, checklistsProgress)",
];
const CHECKLISTS_5X = [
  "apty-dap:packages/libs/shared/cdn-api/src/application-environment-files.ts:197@3f3adba8 (checklist.json)",
  "apty-dap:packages/libs/shared/contracts/src/dap/checklist/checklist.schemas.ts:20-48@3f3adba8 (items, segmentIds)",
  "apty-dap:packages/apps/player/src/main-content-script/widget/content/user-preference/checklist-user-preference.service.ts:50-56@3f3adba8 (checklistsProgress, checklists)",
];

/** @internal */
export const VERSION_NAMES: Record<
  AptyVersion,
  Partial<Record<SymptomId, Renamed | Missing>>
> = {
  "5.x": {
    "S-ONBOARD": {
      kind: "renamed",
      asked: "S-ONBOARD",
      feature: "onboarding",
      runs: "S-CHECKLIST",
      name: "checklists",
      evidence: [...ONBOARDING_4X, ...CHECKLISTS_5X],
    },
  },
  "4.x": {
    "S-CHECKLIST": {
      kind: "renamed",
      asked: "S-CHECKLIST",
      feature: "checklists",
      runs: "S-ONBOARD",
      name: "onboarding",
      evidence: [...ONBOARDING_4X, ...CHECKLISTS_5X],
    },
    "S-REMIND": {
      kind: "notInVersion",
      asked: "S-REMIND",
      feature: "reminders",
      closest: "recurringAnnouncements",
      evidence: [
        "apty-assist:player3.0/src@bbb4cbc5: no remind, nudge, snooze or follow-up",
        "apty-dap:packages/libs/client/tool-items-schema/src/schemas/user-preference.schema.ts:79-87@3f3adba8 (the 5.x reminder)",
        "apty-assist:player3.0/src/components/tools-ui/announcements/announcements.effects.ts:293-313@bbb4cbc5 (recurring announcements, author-scheduled)",
      ],
    },
  },
};

/** The symptoms some version names differently or lacks. */
export const VERSION_NAMED: ReadonlySet<SymptomId> = new Set(
  Object.values(VERSION_NAMES).flatMap((table) => Object.keys(table)),
) as ReadonlySet<SymptomId>;

export interface VersionNote {
  kind: "renamed" | "notInVersion";
  version: AptyVersion;
  asked: SymptomId;
  feature: VersionFeature;
  /** renamed: this version's name for it. */
  name?: VersionFeature;
  /** notInVersion: the closest feature, NOT VERIFIED as the same. */
  closest?: VersionFeature;
}

/**
 * The symptoms a version runs for the ones asked: a renamed feature runs
 * that version's own symptom, and a missing one runs nothing; each change
 * comes back as a note to show with the version.
 */
export function symptomsForVersion(
  symptoms: readonly SymptomId[],
  version: AptyVersion | "unknown",
): { symptoms: SymptomId[]; notes: VersionNote[] } {
  if (version === "unknown") return { symptoms: [...symptoms], notes: [] };
  const table = VERSION_NAMES[version];
  const out: SymptomId[] = [];
  const notes: VersionNote[] = [];
  for (const symptom of symptoms) {
    const entry = table[symptom];
    if (!entry) {
      out.push(symptom);
      continue;
    }
    if (entry.kind === "renamed") {
      out.push(entry.runs);
      notes.push({
        kind: "renamed",
        version,
        asked: symptom,
        feature: entry.feature,
        name: entry.name,
      });
    } else {
      notes.push({
        kind: "notInVersion",
        version,
        asked: symptom,
        feature: entry.feature,
        closest: entry.closest,
      });
    }
  }
  return { symptoms: [...new Set(out)], notes };
}

/** The note's sentence, as the transcript and Copy for support give it. */
export function versionNoteText(note: VersionNote): string {
  return note.kind === "renamed" && note.name
    ? `In Apty ${note.version} this is called ${FEATURE_LABEL[note.name]}.`
    : `Apty ${note.version} has no ${FEATURE_LABEL[note.feature]}.${
        note.closest
          ? ` The closest ${note.version} feature is ${FEATURE_LABEL[note.closest]} (NOT VERIFIED as the same).`
          : ""
      }`;
}
