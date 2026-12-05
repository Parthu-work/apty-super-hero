/**
 * A-10: several applications match the page. Both players pick the first
 * application in app-urls.json with an environment whose URL matches, and
 * never look at the others (5.x: apty-dap @3f3adba
 * `tool-items-schema/src/helpers/active-application.helpers.ts:3-45`;
 * 4.x: apty-assist @bbb4cbc `player3.0/src/shared/helpers/injected.helpers.ts:18-49`).
 * The case says which one the player uses and, when the named workflow,
 * tool item, announcement, checklist, knowledge content or onboarding task
 * is in the second application's list but not the first's, says that is why.
 */
import {
  type AptyVersion,
  adapterFor,
  CASE_SYMPTOMS,
  type SymptomId,
  wildcardMatches,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
} from "./check-group.js";
import { resolveFlows } from "./content-not-visible-4x.js";
import { namedItem4x } from "./item-gates-4x.js";
import { namedKc4x } from "./kc-4x.js";
import { textOrder } from "./load-4x.js";
import { namedTask4x } from "./onboarding-4x.js";
import {
  fileOf,
  isRec,
  jsonOf,
  type Rec,
  records,
  resolveItems,
  short,
  text,
} from "./pack-kit.js";
import { regexOutcomeOf } from "./regex-outcomes.js";
import type { ClientEvidence, OtherApplications } from "./types.js";
import { flagOn } from "./widget-not-visible-4x.js";

const WORKFLOW_LIST: Record<AptyVersion, string> = {
  "5.x": "workflow.json",
  "4.x": "flow.json",
};

const ITEM_LIST: Partial<Record<SymptomId, string>> = {
  "S-TOOLTIP": "tooltip.json",
  "S-LAUNCHER": "launcher.json",
  "S-VALIDATION": "validation.json",
  "S-ANNOUNCE": "announcement.json",
  "S-KC": "knowledge-content.json",
};

/** Items one version has only: 5.x checklists, 4.x onboarding tasks. */
const VERSION_ITEM_LIST: Record<
  AptyVersion,
  Partial<Record<SymptomId, string>>
> = {
  "5.x": { "S-CHECKLIST": "checklist.json" },
  "4.x": { "S-ONBOARD": "onboarding.json" },
};

/** Symptoms about a workflow: a saved one, its reminder or its link included. */
const WORKFLOW_SYMPTOMS: ReadonlySet<SymptomId> = new Set([
  "S-LIST",
  "S-AUTO",
  "S-LAUNCH",
  "S-STEP",
  "S-SAVE",
  "S-REMIND",
  "S-LINK",
]);

/** The list a symptom's item is published in, for each version; none for a symptom with no item. */
function listFileOf(
  version: AptyVersion,
  symptom: SymptomId,
): string | undefined {
  if (!CASE_SYMPTOMS.has(symptom)) return undefined;
  return (
    ITEM_LIST[symptom] ??
    VERSION_ITEM_LIST[version][symptom] ??
    (WORKFLOW_SYMPTOMS.has(symptom) ? WORKFLOW_LIST[version] : undefined)
  );
}

const NOUN: Record<string, string> = {
  "tooltip.json": "tooltip",
  "launcher.json": "launcher",
  "validation.json": "validation",
  "announcement.json": "announcement",
  "checklist.json": "checklist",
  "knowledge-content.json": "knowledge content",
  "onboarding.json": "onboarding task",
};
const nounOf = (file: string) => NOUN[file] ?? "workflow";

export interface AppMatch {
  applicationId: string;
  environmentId: string;
}

/**
 * Every application with an environment matching the page, in the player's
 * order (the first is the one it uses). 4.x with the regex URL flag on reads
 * a pattern as a RegExp only where the worker ran it; `undefined` when a
 * pattern's outcome is not known, so the order cannot be told.
 * @internal
 */
export function matchingApplications(
  version: AptyVersion,
  evidence: ClientEvidence,
  pageUrl: string,
): AppMatch[] | undefined {
  const apps = records(jsonOf(evidence, "app-urls.json"));
  const found: AppMatch[] = [];
  if (version === "5.x") {
    for (const app of apps) {
      const match = adapterFor("5.x").matchEnvironment([app], pageUrl, false);
      if (match.ok) {
        found.push({
          applicationId: match.applicationId,
          environmentId: match.environmentId,
        });
      }
    }
    return found;
  }
  const regexFlag = flagOn(jsonOf(evidence, "feature-flag.json"), "regExpUrl");
  for (const app of apps) {
    const envs = isRec(app.environments) ? app.environments : {};
    for (const id of textOrder(Object.keys(envs))) {
      const pattern = text((envs[id] as Rec | undefined)?.url);
      if (!pattern) continue;
      if (regexFlag) {
        const outcome = regexOutcomeOf(evidence, pattern, pageUrl);
        if (outcome === "match") {
          found.push({ applicationId: String(app.id), environmentId: id });
          break;
        }
        if (outcome !== "no_match") return undefined;
      }
      if (wildcardMatches(pattern, pageUrl)) {
        found.push({ applicationId: String(app.id), environmentId: id });
        break;
      }
    }
  }
  return found;
}

const bareEnv = (envId: string | undefined) => envId?.replace(/^env-/, "");

function namedIn(
  version: AptyVersion,
  file: string,
  list: unknown,
  query: string,
): boolean {
  const items = records(list);
  if (version === "5.x") return resolveItems(items, query).length > 0;
  if (file === WORKFLOW_LIST["4.x"])
    return resolveFlows(items, query).length > 0;
  if (file === "knowledge-content.json")
    return namedKc4x(items, query) !== undefined;
  if (file === "onboarding.json")
    return namedTask4x(items, query) !== undefined;
  return namedItem4x(items, query) !== undefined;
}

/**
 * Adds what the group reads: the matching applications and, only when the
 * named workflow is not in the first application's list, the second
 * application's list (one extra request, A-10).
 */
export async function withOtherApplications(
  evidence: ClientEvidence,
  {
    version,
    pageUrl,
    query,
    symptoms = [],
    readList,
  }: {
    version: AptyVersion;
    pageUrl: string | undefined;
    query: string | undefined;
    /** The case's symptoms: the first item kind's list is the one looked in. */
    symptoms?: readonly SymptomId[];
    readList?: (
      applicationId: string,
      environmentId: string,
      file: string,
    ) => Promise<unknown>;
  },
): Promise<ClientEvidence> {
  if (!pageUrl) return evidence;
  const matching = matchingApplications(version, evidence, pageUrl);
  if (!matching || matching.length < 2) return evidence;
  const [first, second] = matching as [AppMatch, AppMatch];
  const other: OtherApplications = { pageUrl, matching };
  const file =
    symptoms
      .map((symptom) => listFileOf(version, symptom))
      .find((f) => f !== undefined) ?? WORKFLOW_LIST[version];
  const listed = fileOf(evidence, file);
  const loadedFirst = bareEnv(evidence.envId) === first.environmentId;
  if (
    query &&
    loadedFirst &&
    listed.status === "ok" &&
    !namedIn(version, file, listed.json, query)
  ) {
    const list = await readList?.(
      second.applicationId,
      second.environmentId,
      file,
    ).catch(() => undefined);
    other.second =
      list === undefined
        ? { file, read: false }
        : { file, read: true, named: namedIn(version, file, list, query) };
  }
  return { ...evidence, otherApplications: other };
}

const appLabel = (id: string) => `application ${short(id)}`;

/**
 * WP15 (owner decision, 2026-12-03): with all three IDs given, app-urls.json
 * is not read, so neither the environment the page's address picks nor
 * the other applications it matches are checked.
 */
function idsGivenRow(version: AptyVersion): Finding {
  return {
    ruleId: version === "5.x" ? "CTX5-IDS" : "CTX4-IDS",
    condition: version === "5.x" ? "W5-03" : "P4-06",
    group: "Context",
    label: "Page address matching, because you gave the IDs",
    status: "unknown",
    reason:
      "You gave the tenant, application and environment, so the checks use them and do not read app-urls.json: which application and environment the player picks for this page's address is not checked.",
    evidence: ["app-urls.json: not read (IDs given)"],
    subject: "ids-given",
  };
}

function findings(
  version: AptyVersion,
  evidence: ClientEvidence,
  query: string | undefined,
): Finding[] {
  if (evidence.idsGiven) return [idsGivenRow(version)];
  const other = evidence.otherApplications;
  if (!other) return [];
  const [first, second] = other.matching as [AppMatch, AppMatch];
  const names = other.matching.map((m) => appLabel(m.applicationId));
  const list =
    names.length === 2
      ? `${names[0]} and ${names[1]}`
      : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const ruleId = version === "5.x" ? "CTX5-W5-03" : "CTX4-P4-06";
  const condition = version === "5.x" ? "W5-03" : "P4-06";
  const evidenceLines = other.matching.map(
    (m, i) =>
      `app-urls.json #${i + 1} matching: ${appLabel(m.applicationId)}, environment ${short(m.environmentId)}`,
  );
  const rows: Finding[] = [
    {
      ruleId,
      condition,
      group: "Context",
      label: `This page matches ${list}; the player uses ${names[0]} (first in the list)`,
      status: "info",
      reason: `More than one application has an environment whose URL matches this page. The ${version} player takes the first one in app-urls.json and loads only its content.`,
      evidence: evidenceLines,
      subject: "applications",
    },
  ];
  const found = other.second;
  if (query && found?.read && found.named) {
    const noun = nounOf(found.file);
    rows.push({
      ruleId,
      condition,
      group: "Context",
      label: `“${query}” is in ${appLabel(second.applicationId)}, not in ${appLabel(first.applicationId)}`,
      status: "fail",
      reason: `“${query}” is in ${appLabel(second.applicationId)}'s ${found.file} but not in ${appLabel(first.applicationId)}'s. This page matches both, and the player uses ${appLabel(first.applicationId)}, the first in app-urls.json, so the ${noun} is never loaded here.`,
      fix: `Publish the ${noun} in ${appLabel(first.applicationId)}, or change the environments' URL patterns so this page matches only the application that holds it, then reload.`,
      evidence: [
        ...evidenceLines,
        `${appLabel(second.applicationId)} ${found.file}: lists “${query}”`,
      ],
      subject: "named-elsewhere",
    });
  }
  return rows;
}

function pack(version: AptyVersion): CheckGroupPack<GroupInputBase> {
  return {
    id: `other-applications-${version}`,
    version,
    groups: ["Context"],
    files: (v, symptom) =>
      v === version && listFileOf(version, symptom)
        ? ["app-urls.json", listFileOf(version, symptom) as string]
        : [],
    run: (input) =>
      collect(version, findings(version, input.evidence, input.query)),
  };
}

export const otherApplications5x = pack("5.x");
export const otherApplications4x = pack("4.x");
