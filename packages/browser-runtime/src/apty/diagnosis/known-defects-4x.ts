/**
 * Defects of older 4.x Clients, each with the release that fixed it
 * (agent-core `apty/releases-4x.ts` cites both sides). The files show that
 * an item meets the defect; whether the page then triggers it is the
 * page's, so every row is possible, never stated. A release that was not
 * read says nothing.
 */
import {
  BAD_STORAGE_VALUE_SKIPPED_FROM,
  changedIn4x,
  FRAME_SCROLL_NOT_ADDED_FROM,
  FRAMES_FILLED_AT_START_FROM,
  RELAUNCH_KEEPS_STEP_FROM,
  SHADOW_CHANGES_READ_FROM,
  STEP_EVENTS_KEEP_STEP_FROM,
  type SymptomId,
} from "@apty/agent-core";
import {
  type CheckGroupPack,
  collect,
  type Finding,
  type GroupInputBase,
} from "./check-group.js";
import { resolveFlows } from "./content-not-visible-4x.js";
import { elementWhere4x, framePath4x } from "./element-frames-4x.js";
import { namedItem4x } from "./item-gates-4x.js";
import { isRec, jsonOf, type Rec, records, text, texts } from "./pack-kit.js";
import { clientVersionOf4x, type PageFacts4x } from "./page-facts-4x.js";

interface Input extends GroupInputBase {
  page: PageFacts4x;
}

interface Owner {
  name: string;
  /** The page probe's id for its element. */
  probe: string;
  of: Rec;
}

const POSSIBLE = { status: "unknown", candidate: true } as const;

const update = (from: string) =>
  `Update the Apty Client to ${from} or newer: it has the fix.`;

function olderThan({ evidence, page }: Input, from: string) {
  const release = clientVersionOf4x(evidence, page);
  return changedIn4x(release, from) === "before" ? release : undefined;
}

const TOOL: Partial<Record<SymptomId, string>> = {
  "S-TOOLTIP": "tooltip",
  "S-LAUNCHER": "launcher",
  "S-VALIDATION": "validation",
};

function flowAsked({ evidence, query }: Input): Rec | undefined {
  if (!query) return undefined;
  const found = resolveFlows(records(jsonOf(evidence, "flow.json")), query);
  return found.length === 1 ? found[0] : undefined;
}

const stepsOf = ({ evidence }: Input, flow: Rec | undefined): Rec[] =>
  flow ? records(jsonOf(evidence, `flow-${String(flow.id)}.json`)) : [];

/** What the message is about that has a place on the page: an item, or a workflow's attached steps. */
function owners(input: Input): Owner[] {
  const { evidence, symptoms, query, step } = input;
  const tools = symptoms.flatMap((s) => {
    const kind = TOOL[s];
    const item =
      kind && namedItem4x(records(jsonOf(evidence, `${kind}.json`)), query);
    return item
      ? [
          {
            name: `"${text(item.name) ?? String(item.id)}"`,
            probe: `${kind}-${String(item.id)}`,
            of: item,
          },
        ]
      : [];
  });
  const steps = symptoms.includes("S-STEP")
    ? stepsOf(input, flowAsked(input)).flatMap((of, i) =>
        of.stepType === "Floating" || (step !== undefined && step !== i + 1)
          ? []
          : [{ name: `Step ${i + 1}`, probe: String(of.id), of }],
      )
    : [];
  return [...tools, ...steps];
}

const namesOf = (list: readonly Owner[]) =>
  list
    .slice(0, 3)
    .map((o) => o.name)
    .join(", ") + (list.length > 3 ? " and more" : "");

function relaunched(input: Input): Finding[] {
  if (input.reported !== "relaunched") return [];
  const release = olderThan(input, RELAUNCH_KEEPS_STEP_FROM);
  if (!release) return [];
  const { evidence, symptoms, query } = input;
  const launchers = records(jsonOf(evidence, "launcher.json")).filter(
    (l) => Number(l.launcherType) === 0 && l.flowId != null && l.stepId != null,
  );
  const named = symptoms.includes("S-LAUNCHER")
    ? namedItem4x(launchers, query)
    : undefined;
  const flow = flowAsked(input);
  const launcher =
    named ??
    launchers.find((l) => flow && String(l.flowId) === String(flow.id));
  if (!launcher) return [];
  const floating = stepsOf(input, { id: launcher.flowId }).some(
    (s) =>
      String(s.id) === String(launcher.stepId) && s.stepType === "Floating",
  );
  return [
    {
      ...POSSIBLE,
      ruleId: "REL4-01",
      condition: "REL4-01/4x",
      group: "Launch",
      subject: String(launcher.id),
      label: "Clicking the launcher again takes its step away",
      reason: `The launcher "${text(launcher.name) ?? String(launcher.id)}" starts one step. When that step is already on the page, Client ${release} hides it, then shows "WorkFlow Error".${floating ? " This step floats, so it does not come back." : ""}`,
      fix: `${update(RELAUNCH_KEEPS_STEP_FROM)} Until then, click the launcher once, and reload the page to start again.`,
      evidence: [`Client release ${release}`, "launcher.json: starts a step"],
    },
  ];
}

const FROM_STORAGE = new Set([
  "LOCAL_STORAGE",
  "SESSION_STORAGE",
  "WINDOW_VARIABLE",
]);
/** A key with a part below the stored value, which the player reads as JSON on the way. */
const NESTED_KEY = /(?:WINDOW_VARIABLE|LOCAL_STORAGE|SESSION_STORAGE)\.[^.]+\./;

/** One stored value that is not JSON stops every segment, and with none active the player filters nothing. */
function segmentsStop(input: Input): Finding[] {
  if (!input.excess || input.excess === "script") return [];
  const release = olderThan(input, BAD_STORAGE_VALUE_SKIPPED_FROM);
  if (!release) return [];
  const nested = records(jsonOf(input.evidence, "segments.json")).filter(
    (segment) =>
      (Array.isArray(segment.conditions) ? segment.conditions : [])
        .flatMap(records)
        .some(
          (c) =>
            FROM_STORAGE.has(String(c.category)) &&
            NESTED_KEY.test(text(c.key) ?? ""),
        ),
  );
  const [first] = nested;
  if (!first) return [];
  return [
    {
      ...POSSIBLE,
      ruleId: "REL4-02",
      condition: "REL4-02/4x",
      group: "Audience",
      subject: "segment-keys",
      label: "One stored value can switch every segment off",
      reason: `Segment "${text(first.name) ?? String(first.id)}" reads a value inside a stored object. When that stored value is not valid JSON for a user, Client ${release} stops checking all segments, and everyone then gets every item.`,
      fix: `${update(BAD_STORAGE_VALUE_SKIPPED_FROM)} To confirm, look in the page's console for "Cannot Detect Active Segments!".`,
      evidence: [`Client release ${release}`, "segments.json: a nested key"],
    },
  ];
}

const isMissing = (input: Input) => !input.reported && !input.excess;

function shadowChanges(input: Input): Finding[] {
  if (!isMissing(input)) return [];
  const release = olderThan(input, SHADOW_CHANGES_READ_FROM);
  const data = jsonOf(input.evidence, "app-data.json");
  const config = isRec(data) && isRec(data.config) ? data.config : {};
  const custom = isRec(config.customConfig) ? config.customConfig : {};
  const inShadow = owners(input).filter(
    ({ of }) => texts(of.shadowRoots).length > 0,
  );
  if (
    !release ||
    custom.isShadowDOMSupportEnabled !== true ||
    inShadow.length === 0
  )
    return [];
  return [
    {
      ...POSSIBLE,
      ruleId: "REL4-03",
      condition: "REL4-03/4x",
      group: "Element",
      subject: "shadow-changes",
      label: `${namesOf(inShadow)}: a change inside the shadow root is not noticed`,
      reason: `${namesOf(inShadow)} sits in a shadow root. Client ${release} does not look again when only that part of the page changes, so the item can stay away until you scroll or reload.`,
      fix: `${update(SHADOW_CHANGES_READ_FROM)} To confirm, scroll the page: the item appears if this is the cause.`,
      evidence: [`Client release ${release}`],
    },
  ];
}

function framesNotFilled(input: Input): Finding[] {
  if (!isMissing(input) || input.page.mode !== "injected") return [];
  const release = olderThan(input, FRAMES_FILLED_AT_START_FROM);
  if (!release) return [];
  const inFrame = owners(input).filter(({ probe, of }) => {
    const path = framePath4x(of);
    if (path.length === 0) return false;
    const where = elementWhere4x(input.page, probe, path);
    return (
      where.kind === "unprobed" ||
      (where.kind === "frame" && where.reach.reach === "reachable")
    );
  });
  if (inFrame.length === 0) return [];
  return [
    {
      ...POSSIBLE,
      ruleId: "REL4-04",
      condition: "REL4-04/4x",
      group: "Element",
      subject: "frames-not-filled",
      label: `${namesOf(inFrame)}: the frame may have no player yet`,
      reason: `${namesOf(inFrame)} is in a frame. Injected Client ${release} enters a frame only after the main page changes, so a frame that loads while the page stands still is left out.`,
      fix: `${update(FRAMES_FILLED_AT_START_FROM)} To confirm, make the main page change, for example open a menu: the item appears if this is the cause.`,
      evidence: [`Client release ${release}`, "Injected mode"],
    },
  ];
}

function stepPassedOver(input: Input): Finding[] {
  if (input.reported !== "skips") return [];
  const release = olderThan(input, STEP_EVENTS_KEEP_STEP_FROM);
  if (!release) return [];
  const inFrame = stepsOf(input, flowAsked(input)).flatMap((of, i) =>
    framePath4x(of).length > 0 && texts(of.multipleAdvanceOn).length > 1
      ? [{ name: `Step ${i + 1}`, probe: String(of.id), of }]
      : [],
  );
  if (inFrame.length === 0) return [];
  return [
    {
      ...POSSIBLE,
      ruleId: "REL4-05",
      condition: "REL4-05/4x",
      group: "Steps",
      subject: "step-passed-over",
      label: `${namesOf(inFrame)}: one action can move two steps on`,
      reason: `${namesOf(inFrame)} is in a frame and moves on by more than one action. In a frame from another site, Client ${release} counts the second one, such as leaving the field after typing, for the next step too and passes over it.`,
      fix: `${update(STEP_EVENTS_KEEP_STEP_FROM)} Until then, in Studio, leave one action that moves the step on, and publish.`,
      evidence: [
        `Client release ${release}`,
        "more than one entry in multipleAdvanceOn",
      ],
    },
  ];
}

function sideways(input: Input): Finding[] {
  if (input.reported !== "away" && input.reported !== "misplaced") return [];
  const release = olderThan(input, FRAME_SCROLL_NOT_ADDED_FROM);
  if (!release) return [];
  const inFrame = owners(input).filter(({ probe, of }) => {
    const path = framePath4x(of);
    if (path.length === 0) return false;
    const where = elementWhere4x(input.page, probe, path);
    return where.kind !== "frame" || !where.place.sameOriginAsTop;
  });
  if (inFrame.length === 0) return [];
  return [
    {
      ...POSSIBLE,
      ruleId: "REL4-06",
      condition: "REL4-06/4x",
      group: "Element",
      subject: "frame-scroll",
      label: `${namesOf(inFrame)}: drawn too far right when its frame is scrolled sideways`,
      reason: `${namesOf(inFrame)} is in a frame. In a frame from another site, Client ${release} adds the frame's sideways scroll to the position.`,
      fix: `${update(FRAME_SCROLL_NOT_ADDED_FROM)} To confirm, scroll the frame all the way left: the item moves to its element if this is the cause.`,
      evidence: [`Client release ${release}`],
    },
  ];
}

export const knownDefects4x: CheckGroupPack<Input> = {
  id: "known-defects-4x",
  version: "4.x",
  groups: ["Audience", "Launch", "Steps", "Element"],
  files: () => [],
  run: (input) =>
    collect("4.x", [
      ...relaunched(input),
      ...segmentsStop(input),
      ...shadowChanges(input),
      ...framesNotFilled(input),
      ...stepPassedOver(input),
      ...sideways(input),
    ]),
};
