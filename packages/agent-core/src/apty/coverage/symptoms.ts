/**
 * The symptoms an SE reports and the check groups each runs (SE flow WP6),
 * in the canonical group order (AUDIT-CORRECTIONS C6). Every symptom also
 * runs Context and the Platform group's cheap rows, which can block
 * everything and read only what is already fetched.
 */

export type CheckGroup =
  | "Context"
  | "Platform"
  | "Load"
  | "Widget"
  | "Item"
  | "Audience"
  | "Rules"
  | "Auto-trigger"
  | "Launch"
  | "Steps"
  | "Element"
  | "Scripts"
  | "User history"
  | "Knowledge"
  | "Not checked";

export const GROUP_ORDER: readonly CheckGroup[] = [
  "Context",
  "Platform",
  "Load",
  "Widget",
  "Item",
  "Audience",
  "Rules",
  "Auto-trigger",
  "Launch",
  "Steps",
  "Element",
  "Scripts",
  "User history",
  "Knowledge",
  "Not checked",
];

export type SymptomId =
  | "S-WIDGET"
  | "S-LIST"
  | "S-AUTO"
  | "S-LAUNCH"
  | "S-STEP"
  | "S-TOOLTIP"
  | "S-LAUNCHER"
  | "S-VALIDATION"
  | "S-ANNOUNCE"
  | "S-CHECKLIST"
  | "S-KC"
  | "S-LOCALE"
  | "S-ONBOARD"
  | "S-DAPTY"
  | "S-LOGS"
  | "S-PAGE"
  | "S-SCRIPT"
  | "S-LOOK"
  | "S-LAYER"
  | "S-SAVE"
  | "S-REMIND"
  | "S-LINK"
  | "S-ADMIN";

/**
 * WP6's table, in C6's names: "List", the checklist's items, onboarding
 * and item texts are the Item group; "Steps file" and "Step play" are
 * Steps; a launcher's target is Launch; validators are Element; schedule
 * and recurrence are Audience.
 */
const OWN: Record<SymptomId, readonly CheckGroup[]> = {
  "S-WIDGET": ["Load", "Widget"],
  "S-LIST": ["Load", "Widget", "Item", "Audience", "Rules"],
  "S-AUTO": [
    "Load",
    "Item",
    "Audience",
    "Rules",
    "Auto-trigger",
    "User history",
  ],
  "S-LAUNCH": ["Load", "Item", "Audience", "Rules", "Launch", "Steps"],
  "S-STEP": ["Steps", "Element"],
  "S-TOOLTIP": ["Load", "Item", "Audience", "Rules", "Element"],
  "S-LAUNCHER": ["Load", "Item", "Audience", "Rules", "Element", "Launch"],
  "S-VALIDATION": ["Load", "Item", "Audience", "Rules", "Element"],
  "S-ANNOUNCE": ["Load", "Item", "Audience", "Rules", "User history"],
  "S-CHECKLIST": ["Load", "Item", "User history"],
  // Knowledge content shows only in the widget list and opens by launch (Phase 3, KC5 and WL5).
  "S-KC": ["Load", "Widget", "Item", "Audience", "Rules", "Launch"],
  "S-LOCALE": ["Load", "Item"],
  // A 4.x task has its own segments and ticks from the user's record (Phase 3, ON4).
  "S-ONBOARD": ["Load", "Item", "Audience", "User history"],
  "S-DAPTY": ["Knowledge", "Item", "Launch"],
  "S-LOGS": ["Load"],
  "S-PAGE": ["Element"],
  "S-SCRIPT": ["Load", "Scripts"],
  // The theme and custom CSS rows are the Platform group's.
  "S-LOOK": ["Load"],
  // Read from the page; its rows are the Platform group's.
  "S-LAYER": ["Load"],
  "S-SAVE": ["Load", "User history"],
  "S-REMIND": ["Load", "User history"],
  "S-LINK": ["Load", "Item", "Launch"],
  // An Admin configuration audit: the published settings' rows live in these groups.
  "S-ADMIN": ["Load", "Widget", "Steps", "Scripts"],
};

/** The symptoms each phase turns on (ALL-FEATURES §Phase 1–3); after Phase 3, every symptom. */
const PHASE_SYMPTOMS: ReadonlyArray<readonly SymptomId[]> = [
  ["S-WIDGET", "S-LIST", "S-AUTO", "S-LAUNCH", "S-STEP"],
  ["S-TOOLTIP", "S-LAUNCHER", "S-VALIDATION"],
  [
    "S-ANNOUNCE",
    "S-CHECKLIST",
    "S-KC",
    "S-LOCALE",
    "S-ONBOARD",
    "S-LINK",
    "S-SAVE",
    "S-REMIND",
    "S-SCRIPT",
    "S-LOOK",
    "S-LAYER",
    "S-DAPTY",
    "S-LOGS",
    "S-PAGE",
    "S-ADMIN",
  ],
];

/** The symptoms that take the intake and run in full; the rest fall through to the existing checks. */
export const ENABLED_SYMPTOMS: ReadonlySet<SymptomId> = new Set(
  PHASE_SYMPTOMS.flat(),
);

/**
 * The enabled symptoms the case run answers: the widget check answers
 * S-WIDGET on its own. S-SCRIPT, S-DAPTY, S-LOGS and S-PAGE have packs of
 * their own but run as a case too, so every symptom gets the checklist and
 * Ask Dapty (ALL-FEATURES Phase 3 step 2).
 */
export const CASE_SYMPTOMS: ReadonlySet<SymptomId> = new Set(
  [...ENABLED_SYMPTOMS].filter((symptom) => symptom !== "S-WIDGET"),
);

/** The groups a set of symptoms runs: the union, in canonical order, always with Context and Platform. */
export function groupsFor(symptoms: readonly SymptomId[]): CheckGroup[] {
  const wanted = new Set<CheckGroup>(["Context", "Platform"]);
  for (const symptom of symptoms)
    for (const group of OWN[symptom]) wanted.add(group);
  return GROUP_ORDER.filter((g) => wanted.has(g));
}

/** Groups that read the user's own file, so they need the user's ID. */
export const USER_GROUPS: ReadonlySet<CheckGroup> = new Set(["User history"]);

/** 4.x symptoms that also run the Widget group: a hidden widget hides the balloons and stops the page checks (AUDIT-CORRECTIONS D6.2, F4-64, F4-65). */
const WIDGET_TOO_4X: ReadonlySet<SymptomId> = new Set([
  "S-AUTO",
  "S-LAUNCH",
  "S-STEP",
]);

/** `groupsFor`, with the groups one version adds. */
export function groupsForVersion(
  symptoms: readonly SymptomId[],
  version: "4.x" | "5.x" | "unknown",
): CheckGroup[] {
  const groups = new Set(groupsFor(symptoms));
  if (version === "4.x" && symptoms.some((s) => WIDGET_TOO_4X.has(s))) {
    groups.add("Widget");
  }
  return GROUP_ORDER.filter((g) => groups.has(g));
}
