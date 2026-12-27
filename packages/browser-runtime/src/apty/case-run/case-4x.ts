/**
 * The 4.x case run (SE flow WP10): the WP9 groups, the flow the SE named
 * resolved from flow.json for its own steps file, the page facts the rows
 * read, and when the case has no data at all.
 */
import type { SymptomId } from "@apty/agent-core";
import { activities4x } from "../diagnosis/activities-4x.js";
import { announcement4x } from "../diagnosis/announcement-4x.js";
import {
  flowStepsFile,
  resolveFlows,
} from "../diagnosis/content-not-visible-4x.js";
import { framePath4x } from "../diagnosis/element-frames-4x.js";
import { failedFiles4x } from "../diagnosis/failed-files.js";
import { flow4x } from "../diagnosis/flow-4x.js";
import { anchorProbes4x } from "../diagnosis/frames-4x.js";
import { hasIgnoreConditions4x } from "../diagnosis/ignore-dom.js";
import { namedItem4x } from "../diagnosis/item-gates-4x.js";
import { kc4x } from "../diagnosis/kc-4x.js";
import { knownDefects4x } from "../diagnosis/known-defects-4x.js";
import { launcher4x } from "../diagnosis/launcher-4x.js";
import { layering4x } from "../diagnosis/layering.js";
import { load4x } from "../diagnosis/load-4x.js";
import { language4x } from "../diagnosis/locale-4x.js";
import { onboarding4x } from "../diagnosis/onboarding-4x.js";
import {
  FILE_PROBLEMS,
  fileOf,
  isRec,
  jsonOf,
  listKnown,
  notThere,
  type Rec,
  records,
  text,
  texts,
} from "../diagnosis/pack-kit.js";
import type { PageFacts4x } from "../diagnosis/page-facts-4x.js";
import { pagePlayers4x } from "../diagnosis/page-players.js";
import { platform4x } from "../diagnosis/platform-4x.js";
import { playerMarks4x } from "../diagnosis/player-marks-4x.js";
import { routeChange4x } from "../diagnosis/route-change.js";
import { ruleProbes4x } from "../diagnosis/rule-inputs-4x.js";
import { keptRows } from "../diagnosis/schema-causes.js";
import { stepButtons4x } from "../diagnosis/step-buttons.js";
import { theme4x } from "../diagnosis/theme-rows.js";
import { tooltip4x } from "../diagnosis/tooltip-4x.js";
import type { ClientEvidence, LoadedFile } from "../diagnosis/types.js";
import { environmentUnpublished4x } from "../diagnosis/unpublished-4x.js";
import { userHistory4x } from "../diagnosis/user-history-4x.js";
import { validation4x } from "../diagnosis/validation-4x.js";
import type { Page4xRead, Page4xRequest } from "../probes/page-4x.js";
import type { ShadowStep4x } from "../probes/shadow-4x.js";
import {
  scriptFrameItems4x,
  scriptLookupRefs,
  scripts4x,
  scriptWorldReadRequest,
} from "../scripts/scripts-group.js";
import type { CaseGroup } from "./orchestrator.js";

export const GROUPS_4X: readonly CaseGroup<PageFacts4x>[] = [
  load4x,
  failedFiles4x,
  flow4x,
  scripts4x,
  platform4x,
  tooltip4x,
  launcher4x,
  validation4x,
  announcement4x,
  kc4x,
  onboarding4x,
  language4x,
  routeChange4x,
  activities4x,
  knownDefects4x,
  theme4x,
  layering4x,
  stepButtons4x,
  userHistory4x,
  pagePlayers4x,
  playerMarks4x,
];

/** The flow's ID when the query names exactly one flow in flow.json. */
export function flowIdOf(
  evidence: ClientEvidence,
  query: string | undefined,
): string | undefined {
  if (!query) return undefined;
  const matches = resolveFlows(records(jsonOf(evidence, "flow.json")), query);
  return matches.length === 1 ? String((matches[0] as Rec).id) : undefined;
}

/** The rules the flow names: its own, its auto-triggers' and its decision points'. */
function rulesOfFlow(
  evidence: ClientEvidence,
  flowId: string,
  steps: Rec[],
): Rec[] {
  const flow = records(jsonOf(evidence, "flow.json")).find(
    (f) => String(f.id) === flowId,
  );
  const ruleIdOf = (r: Rec | undefined) =>
    (r?.attachedRule as Rec | undefined)?.id;
  const ids = new Set(
    [
      ruleIdOf(flow),
      ...records(flow?.stepsAttachedRules).map(ruleIdOf),
      ...steps.map(ruleIdOf),
    ]
      .filter((id) => id != null)
      .map(String),
  );
  return records(jsonOf(evidence, "rules.json")).filter((r) =>
    ids.has(String(r.id)),
  );
}

/** A 4.x selector the page probe runs: CSS (type 3) or XPath (type 4), with the frames it is looked for in. */
function probedSelector(
  rec: Rec,
): Omit<Page4xRequest["steps"][number], "id"> | undefined {
  const type = Number(rec.elementIdentificationType);
  const selector =
    type === 3 ? text(rec.CSS) : type === 4 ? text(rec.XPath) : undefined;
  if (!selector || (type !== 3 && type !== 4)) return undefined;
  const framePath = framePath4x(rec);
  return framePath.length > 0
    ? { type, selector, framePath }
    : { type, selector };
}

/**
 * F4-89/F4-90: a top-page step the shadow read looks up: a picked step that
 * names shadow hosts (its `attachTo` in the root they open), or a CSS step,
 * which the player looks up in the document only.
 */
function shadowStep4x(step: Rec): ShadowStep4x[] {
  if (framePath4x(step).length > 0 || step.stepType === "Floating") return [];
  const type = Number(step.elementIdentificationType);
  const shadowRoots = texts(step.shadowRoots);
  const selector =
    type === 1 && shadowRoots.length > 0
      ? text(step.attachTo)
      : type === 3
        ? text(step.CSS)
        : undefined;
  if (!selector) return [];
  return [
    {
      id: String(step.id),
      selector,
      shadowRoots: type === 1 ? shadowRoots : [],
    },
  ];
}

const TOOL_FILES_4X: Partial<
  Record<SymptomId, ["tooltip" | "launcher" | "validation", string]>
> = {
  "S-TOOLTIP": ["tooltip", "tooltip.json"],
  "S-LAUNCHER": ["launcher", "launcher.json"],
  "S-VALIDATION": ["validation", "validation.json"],
};

/** The named tooltip's, launcher's or validation's element, keyed as `elementKey` reads it (`tooltip-<id>`). */
export function toolElements4x(
  evidence: ClientEvidence,
  symptoms: readonly SymptomId[],
  query: string | undefined,
): Page4xRequest["steps"] {
  return symptoms.flatMap((symptom): Page4xRequest["steps"] => {
    const tool = TOOL_FILES_4X[symptom];
    if (!tool) return [];
    const [noun, file] = tool;
    const item = namedItem4x(keptRows(fileOf(evidence, file)), query);
    const probed = item ? probedSelector(item) : undefined;
    return item && probed
      ? [{ id: `${noun}-${String(item.id)}`, ...probed }]
      : [];
  });
}

export function page4xRequest(
  evidence: ClientEvidence,
  flowId: string | undefined,
  items: Page4xRequest["steps"] = [],
  query?: string,
): Page4xRequest {
  const appData = jsonOf(evidence, "app-data.json");
  const baseTag = text(
    (
      (isRec(appData) ? (appData.config as Rec | undefined) : undefined)
        ?.customConfig as Rec | undefined
    )?.baseTag,
  );
  const steps = flowId ? records(jsonOf(evidence, flowStepsFile(flowId))) : [];
  const lookups = scriptLookupRefs("4.x", evidence, query);
  const worldReads = scriptWorldReadRequest("4.x", evidence, query);
  const shadowSteps = steps.flatMap(shadowStep4x);
  return {
    ...(hasIgnoreConditions4x(evidence) ? { ignoreChain: true as const } : {}),
    ...(shadowSteps.length > 0 ? { shadowSteps } : {}),
    ...(baseTag ? { baseTag } : {}),
    ...(lookups.length > 0 ? { lookups } : {}),
    ...(worldReads.isolated.length + worldReads.main.length > 0
      ? { worldReads }
      : {}),
    steps: steps
      .flatMap((step): Page4xRequest["steps"] => {
        const probed = probedSelector(step);
        return probed ? [{ id: String(step.id), ...probed }] : [];
      })
      .concat(anchorProbes4x(evidence, steps))
      .concat(
        flowId
          ? rulesOfFlow(evidence, flowId, steps).flatMap(ruleProbes4x)
          : [],
      )
      .concat(items)
      // Last, so the 200-item page read never drops a step for them.
      .concat(scriptFrameItems4x(evidence, query)),
  };
}

export function pageFacts4x(
  read: Page4xRead | undefined,
  mode?: PageFacts4x["mode"],
): PageFacts4x {
  if (!read) return mode ? { mode } : {};
  const pageMode = mode ?? read.mode;
  return {
    url: read.url,
    ...(read.routeMoved ? { routeMoved: read.routeMoved } : {}),
    ...(pageMode ? { mode: pageMode } : {}),
    ...(read.htmlLang ? { htmlLang: read.htmlLang } : {}),
    ...(read.browserLanguage ? { browserLanguage: read.browserLanguage } : {}),
    dismissedAnnouncements:
      !read.storageBlocked && read.dismissedAnnouncements
        ? read.dismissedAnnouncements
        : "unknown",
    ...(read.storageBlocked
      ? {}
      : {
          storedLocale: read.storedLocale,
          persistentFractions: read.persistentFractions,
          sessionFractions: read.sessionFractions,
        }),
    ...(read.baseTagPresent !== undefined
      ? { baseTagPresent: read.baseTagPresent }
      : {}),
    elements: read.elements,
    ...(read.chains ? { chains: read.chains } : {}),
    ...(read.frames ? { frames: read.frames } : {}),
    ...(read.shadow ? { shadow: read.shadow } : {}),
    ...(read.playerRoot ? { playerRoot: read.playerRoot } : {}),
    ...(read.windowVarJs !== undefined
      ? { windowVarJs: read.windowVarJs }
      : {}),
    ...(read.cspBlocksEval !== undefined
      ? { cspBlocksEval: read.cspBlocksEval }
      : {}),
    ...(read.cspAllows ? { cspAllows: read.cspAllows } : {}),
    ...(read.csp ? { csp: read.csp } : {}),
    ...(read.segmentData ? { segmentData: read.segmentData } : {}),
    ...(read.lookups ? { lookups: read.lookups } : {}),
    ...(read.worldReads ? { worldReads: read.worldReads } : {}),
    ...(read.firefox ? { firefox: true } : {}),
    ...(read.selfHosted !== undefined ? { selfHosted: read.selfHosted } : {}),
    ...(read.embeddedAppUrls !== undefined
      ? { embeddedAppUrls: read.embeddedAppUrls }
      : {}),
    ...(read.embeddedAppUrlsCut ? { embeddedAppUrlsCut: true } : {}),
    ...(read.frameUrls ? { frameUrls: read.frameUrls } : {}),
    ...(read.markers ? { markers: read.markers } : {}),
    ...(read.players ? { players: read.players } : {}),
    ...(read.snippet ? { snippet: read.snippet } : {}),
    ...(read.configValidTill !== undefined
      ? { configValidTill: read.configValidTill }
      : {}),
  };
}

/** The 4.x file that holds each item symptom's item. */
const OWN_FILE_4X: Partial<Record<SymptomId, string>> = {
  "S-LIST": "flow.json",
  "S-AUTO": "flow.json",
  "S-LAUNCH": "flow.json",
  "S-STEP": "flow.json",
  "S-TOOLTIP": "tooltip.json",
  "S-LAUNCHER": "launcher.json",
  "S-VALIDATION": "validation.json",
  "S-ANNOUNCE": "announcement.json",
  "S-KC": "knowledge-content.json",
  "S-ONBOARD": "onboarding.json",
};

const problemOf = (file: LoadedFile) =>
  file.status === "ok" ? "" : FILE_PROBLEMS[file.status].text(file);

/**
 * No issue can be found when neither app-urls.json nor flow.json was read,
 * or when the file holding the symptom's item was not (owner C14, as 5.x
 * does). An empty list stays the groups' finding.
 */
export function noData4x(
  evidence: ClientEvidence,
  online = true,
  symptoms: readonly SymptomId[] = [],
): string | undefined {
  const flows = fileOf(evidence, "flow.json");
  const urls = fileOf(evidence, "app-urls.json");
  const own = symptoms
    .map((symptom) => OWN_FILE_4X[symptom])
    .find((name) => name !== undefined);
  const file = own ? fileOf(evidence, own) : undefined;
  const environment = environmentUnpublished4x(evidence);
  if (environment) return environment;
  if (!listKnown(flows) && !listKnown(urls)) {
    const asked = [file, flows, urls].find(
      (f) => f && f.status !== "not_observed",
    );
    return online
      ? problemOf(asked ?? flows)
      : "You're offline: the Agent couldn't reach Apty's content host.";
  }
  // A file the case never asked for is no failure of the item's own file.
  if (!file || listKnown(file) || file.status === "not_observed")
    return undefined;
  return online
    ? problemOf(file)
    : "You're offline: the Agent couldn't reach Apty's content host.";
}
