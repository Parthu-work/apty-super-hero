/**
 * Every single fault a healthy golden tenant can have: each published file
 * lost, each field removed, emptied or flipped, each reference left
 * dangling, each date moved, each element gone, each release. A fault is
 * `{ id, files, apply(world) }`; `questionsFor` gives what an SE would ask
 * about it, in two wordings.
 */
import {
  id,
  itemId,
  RULE,
  roleRule,
  SEGMENT,
  STEPS_FILE,
  segment5x,
  workflowId,
  world4x,
  world5x,
} from "./worlds.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-/;
const DATE = /^\d{4}-\d{2}-\d{2}/;
const GONE = "0f0f0f0f-0000-7000-8000-00000000dead";
const YEAR = 365 * 86_400_000;

/** 5.x with a segment and a visibility rule on every item, and an auto-start, so each reference can break. */
export function linked5x() {
  const world = world5x();
  const { files } = world;
  const shownBy = { visibilityRuleId: RULE, visibilityRuleAction: "SHOW" };
  const segment = segment5x("workflowIds", workflowId(1), {
    tooltipIds: [itemId(1)],
    launcherIds: [itemId(2)],
    validationIds: [itemId(3)],
    announcementIds: [itemId(4)],
    checklistIds: [itemId(5)],
    knowledgeContentIds: [itemId(6)],
  });
  for (const [name, list] of Object.entries(files)) {
    if (!Array.isArray(list) || !list[0]?.segmentIds) continue;
    Object.assign(list[0], shownBy, { segmentIds: [SEGMENT] });
    files[name] = list;
  }
  files["rule.json"] = [roleRule("sales")];
  files["segment.json"] = [segment];
  const [step] = files[STEPS_FILE];
  files["workflow.json"][0].stepsAutoTrigger = [
    {
      id: step.id,
      sourceId: step.sourceId,
      stepType: "ATTACHED",
      attachedRule: {
        id: RULE,
        ruleAction: {
          type: "AUTO_TRIGGER",
          metaData: { action: "AUTO_TRIGGER", frequency: "ONCE", delay: 0 },
          toolDetails: {
            toolType: "WORKFLOW",
            toolId: workflowId(1),
            stepId: step.sourceId,
          },
        },
      },
    },
  ];
  return world;
}

/** 4.x with every item in the segment the user matches, and an auto-start. */
export function linked4x() {
  const world = world4x();
  const { files } = world;
  Object.assign(files["segments.json"][0], {
    flows: [1001, 1002],
    tooltips: [5101],
    launchers: [5201],
    validations: [5301],
    announcements: [7001],
  });
  files["app-data.json"].userIdentification = { type: "letznavId" };
  files["rules.json"] = [
    {
      id: 77,
      name: "Sales users",
      rule: {},
      ruleContextPool: {},
      executeOn: "pageLoad",
      attachedTools: [],
    },
  ];
  files["flow.json"][0].stepsAttachedRules = [
    {
      id: 1,
      isDecisionStep: false,
      attachedRule: {
        id: 77,
        ruleAction: {
          type: "AutoTrigger",
          toolDetails: { toolId: 1001, stepId: 1 },
          metaData: { action: "Activate", frequency: "Once" },
        },
      },
    },
  ];
  return world;
}

const isRec = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** The faults of one value: `[operation, replacement]`; `undefined` removes it. */
function changesTo(value) {
  if (value === null || value === undefined) return [];
  const removed = [["removed", undefined]];
  if (typeof value === "boolean") return [...removed, ["flipped", !value]];
  if (typeof value === "number") return [...removed, ["other number", 987_654]];
  if (typeof value === "string") {
    if (UUID.test(value)) return [...removed, ["dangling", GONE]];
    if (DATE.test(value)) {
      const at = (offset) => new Date(Date.now() + offset).toISOString();
      return [...removed, ["future", at(YEAR)], ["long past", at(-YEAR)]];
    }
    return value === "" ? removed : [...removed, ["empty", ""]];
  }
  return Array.isArray(value)
    ? value.length > 0
      ? [...removed, ["emptied", []]]
      : removed
    : removed;
}

function* walk(value, path = []) {
  if (path.length > 0) {
    for (const [operation, next] of changesTo(value)) {
      yield { path, operation, next };
    }
  }
  if (Array.isArray(value)) {
    // One item of a list stands for the rest.
    if (value.length > 0) yield* walk(value[0], [...path, 0]);
  } else if (isRec(value)) {
    for (const key of Object.keys(value)) {
      yield* walk(value[key], [...path, key]);
    }
  }
}

function setAt(root, path, next) {
  const parent = path.slice(0, -1).reduce((at, key) => at[key], root);
  const key = path.at(-1);
  if (next === undefined) {
    if (Array.isArray(parent)) parent.splice(key, 1);
    else delete parent[key];
  } else {
    parent[key] = next;
  }
}

const FILE_FAULTS = [
  ["not published", () => undefined],
  ["emptied", (json) => (Array.isArray(json) ? [] : {})],
  ["not JSON", () => "<html>Sign in</html>"],
  ["server error", () => ({ $status: "http_error", httpStatus: 500 })],
];

const RELEASES = {
  "5.x": ["5.0.0", "5.2.1", "5.2.4", "5.3.0"],
  "4.x": ["4.29.8", "4.29.20"],
};

const PAGE_FAULTS = [
  [
    "page: another site",
    (world) => {
      world.pageUrl = "https://other.example.com/x";
    },
  ],
  [
    "page: another path",
    (world) => {
      world.pageUrl = "https://crm.example.com/reports?id=7#top";
    },
  ],
  [
    "page: other user",
    (world) => {
      if (world.storage) world.storage = { role: "support" };
    },
  ],
  ...["#owner", "#start", "#email", "#new", "#save", "#field"].flatMap(
    (selector) => [
      [
        `element ${selector}: missing`,
        (world) => {
          world.elements = {
            [selector]: { matchCount: 0, renderedCount: 0, chosen: null },
          };
        },
      ],
      [
        `element ${selector}: not drawn`,
        (world) => {
          world.elements = {
            [selector]: {
              renderedCount: 0,
              chosen: { rendered: false, inViewport: false },
            },
          };
        },
      ],
    ],
  ),
];

/** A copy of its own: the worlds share some parts between items. */
const worldOf = (version) =>
  structuredClone(version === "5.x" ? linked5x() : linked4x());

/** Every fault of one version's tenant. */
export function faultsOf(version) {
  const { files } = worldOf(version);
  const inFiles = Object.entries(files).flatMap(([file, json]) => [
    ...FILE_FAULTS.map(([operation, change]) => ({
      id: `${file}: ${operation}`,
      file,
      operation,
      apply: (world) => {
        const next = change(json);
        if (next === undefined) delete world.files[file];
        else world.files[file] = next;
      },
    })),
    ...[...walk(json)].map(({ path, operation, next }) => ({
      id: `${file} ${path.join(".")}: ${operation}`,
      file,
      field: path.filter((key) => typeof key !== "number").join("."),
      operation,
      apply: (world) => setAt(world.files[file], path, next),
    })),
  ]);
  return [
    ...inFiles,
    ...PAGE_FAULTS.filter(
      ([name]) =>
        version === "5.x" || !/#owner|#start|#email|other user/.test(name),
    ).map(([name, apply]) => ({ id: name, operation: name, apply })),
    ...RELEASES[version].map((release) => ({
      id: `release ${release}`,
      operation: `release ${release}`,
      apply: (world) => {
        if (version === "5.x") world.playerRelease = release;
        else {
          world.page4x.snippet = {
            selfHosted: null,
            regExpUrl: null,
            clientVersion: release,
          };
        }
      },
    })),
  ];
}

const ASK = {
  tooltip: [
    'the "Owner help" tooltip is not showing',
    "hi team, users say owner help tooltip doesnt appear on the page",
  ],
  launcher: [
    'the "Start the tour" launcher is not visible',
    "start the tour launcher icon is missing",
  ],
  validation: [
    'the "Email check" validation does not work',
    "email check validation isnt showing any message",
  ],
  announcement: [
    'the "Quarter close" announcement does not show',
    "users never see the quarter close announcement",
  ],
  workflow: [
    'the "Create a lead" workflow is missing from the widget',
    "create a lead workflow isnt in the list",
  ],
  start: [
    'the "Create a lead" workflow does not start by itself',
    "create a lead should auto start but it doesnt",
  ],
  step: [
    'step 1 of the "Create a lead" workflow does not show',
    "create a lead workflow stuck at step 1",
  ],
  checklist: [
    'the "Getting started" checklist is not showing',
    "getting started checklist missing for users",
  ],
  content: [
    'the "Sales playbook" knowledge content is missing',
    "sales playbook article isnt in the widget",
  ],
  widget: [
    "the widget is not showing",
    "customer says the apty widget doesnt come up on their page",
  ],
};

const KINDS = {
  "5.x": Object.keys(ASK),
  "4.x": Object.keys(ASK).filter(
    (kind) => !["checklist", "content"].includes(kind),
  ),
};

const OF_FILE = {
  "tooltip.json": ["tooltip"],
  "launcher.json": ["launcher"],
  "validation.json": ["validation"],
  "announcement.json": ["announcement"],
  "checklist.json": ["checklist"],
  "knowledge-content.json": ["content"],
  "workflow.json": ["workflow", "start"],
  "flow.json": ["workflow", "start"],
  "flow-1001.json": ["step"],
  [STEPS_FILE]: ["step"],
  "form.json": ["tooltip", "step"],
  "onboarding.json": ["widget"],
};

/** The kinds a fault is asked about: its file's own, or all of them for what every item needs. */
export const kindsFor = (version, fault) =>
  (OF_FILE[fault.file] ?? KINDS[version]).filter((kind) =>
    KINDS[version].includes(kind),
  );

export const questionsFor = (kind) => ASK[kind];
export { id, worldOf };
