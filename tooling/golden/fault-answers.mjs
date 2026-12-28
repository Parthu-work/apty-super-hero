/**
 * What the Agent says about each single fault (`faults.mjs`): the causes it
 * states, and the faults it says nothing about, each with why that is right
 * or what is missing. `fault-injection.mjs` compares a run with
 * `fault-answers.json`, so a cause stated for a new fault is looked at.
 */
import { ask } from "./engine.mjs";
import { faultsOf, kindsFor, questionsFor, worldOf } from "./faults.mjs";
import { AWKWARD_NAMES, PROBLEMS, WAYS } from "./phrasings.mjs";

export const VERSIONS = ["5.x", "4.x"];

const stated = (answer) =>
  Object.entries(answer.rules)
    .filter(([, statuses]) => statuses.includes("issue"))
    .map(([rule]) => rule)
    .sort();

const differs = (rules, healthy) =>
  [...new Set([...Object.keys(rules), ...Object.keys(healthy)])].some(
    (rule) => String(rules[rule] ?? "") !== String(healthy[rule] ?? ""),
  );

/** Every question about a tenant with nothing wrong: `{ question, stated }`. */
export async function healthySweep(version) {
  const kinds = [
    ...new Set(faultsOf(version).flatMap((f) => kindsFor(version, f))),
  ];
  const out = new Map();
  for (const kind of kinds) {
    const asked = [];
    for (const question of questionsFor(kind)) {
      const answer = await ask(question, worldOf(version), { guided: true });
      asked.push({ question, rules: answer.rules, stated: stated(answer) });
    }
    out.set(kind, asked);
  }
  return out;
}

/** A fault's own line in the ledger, without the ids of the tenant's items. */
const placeOf = (fault) =>
  [fault.file?.replace(/-0c0{6}-.*\.json$/, "-<id>.json"), fault.field]
    .filter(Boolean)
    .join(" ") || "page and release";

/** `{ stated: { rule: { place: [operation] } }, nothing: { place: [operation] } }`. */
export async function runFaults(version, only = () => true) {
  const healthy = await healthySweep(version);
  const answers = new Map();
  for (const fault of faultsOf(version).filter(only)) {
    const key = `${placeOf(fault)}\t${fault.operation}`;
    const entry = answers.get(key) ?? { stated: new Set(), said: false };
    for (const kind of kindsFor(version, fault)) {
      for (const [i, question] of questionsFor(kind).entries()) {
        const world = worldOf(version);
        fault.apply(world);
        const answer = await ask(question, world, { guided: true });
        for (const rule of stated(answer)) entry.stated.add(rule);
        entry.said ||=
          answer.result?.verdict?.status === "no_data" ||
          differs(answer.rules, healthy.get(kind)[i].rules);
      }
    }
    answers.set(key, entry);
  }
  const result = { stated: {}, nothing: {} };
  const add = (into, place, operation) => {
    into[place] ??= [];
    into[place].push(operation);
  };
  for (const [key, entry] of answers) {
    const [place, operation] = key.split("\t");
    for (const rule of entry.stated) {
      result.stated[rule] ??= {};
      add(result.stated[rule], place, operation);
    }
    if (!entry.said) add(result.nothing, place, operation);
  }
  return result;
}

/**
 * Why nothing is said, by where the fault is; the first match counts. "Gap"
 * marks what the player does differently and the Agent does not say yet.
 */
export const WHY_NOTHING = [
  [
    "Gap: an application id that app-data.json does not hold leaves the player with no environment.",
    /^5\.x app-urls\.json id$/,
  ],
  [
    "Gap: a start step that is gone changes where or whether the click or the auto-start opens it, not whether the item shows.",
    /(?:launcherAction|toolDetails)\.stepId$|^4\.x launcher\.json stepId$/,
  ],
  ["Gap: an announcement without an id.", /^4\.x announcement\.json id$/],
  [
    "Gap: a step with no text shows an empty balloon.",
    /^5\.x workflow-<id>\.json locales(?:\.contentHTML)?$/,
  ],
  [
    "Record keeping: dates, authors, versions and row ids decide nothing the user sees.",
    /(?:createdAt|updatedAt|createdBy|updatedBy|ersionNumber|\bid|\.id|sourceId|workflowId|formId|isAiRecommended|screenshotConfig\S*|isSystem|isOTB|applicationId|processIds|tagIds|summary|attachedTools)$/,
  ],
  [
    "The look: colours, fonts, sizes and places change how it looks, not whether it shows.",
    /^\S+ (?:themes?\.json|themes\/)|(?:osition|distance|highlight\w+|ppearance|focusLock|scrollToElement|showWhenOutsideViewPort|showUntouchedIcon|isRTL|contentJSON\.\w+|showButton|buttonLabelMessage)$/,
  ],
  [
    "Another way to find the element, or a hint about it: the way it is stored still finds it.",
    / element\.|formIdentification$/,
  ],
  [
    "Names and texts: another language, the language file or the default text takes its place, or only Admin shows it.",
    /(?:name|title|locales|locale|contentHTML|description|Message|additionalDescription|code|isDefault|hoverMessage\.\d+)$/,
  ],
  [
    "Read while or after it plays, not to decide whether it shows.",
    /(?:AutoPilot|autoPilotDelay|enablePreviousButton|enableVoiceOver|enableSuccess\w*|enableOptional|enableEntryPoint|advanceOn|frequency|delay|metaData\S*|isDecisionStep|triggers|priority|isAlert|validators\.id)$/,
  ],
  [
    "Neither player reads it when it decides whether the item shows (from the code read for the rules; not checked field by field).",
    /^\S+ (?:app-urls|app-data|feature-flag|langs)\.json|segmentIds$|stepType$|type$|hideInWidget$|scheduleEnabled$|Validator\w*$/,
  ],
  [
    "The segment script or the rule engine decides these on the page, and its row stays open with or without them.",
    /^\S+ (?:segments|rules)\.json/,
  ],
  [
    "Not what was asked about: the item, the element or the release the fault changes is another one's.",
    /^\S+ (?:onboarding\.json|knowledge-content\.json|page and release|flow-1001\.json|form\.json)/,
  ],
];

export const whyNothing = (version, place) =>
  WHY_NOTHING.find(([, pattern]) => pattern.test(`${version} ${place}`))?.[0];

const NAME = {
  tooltip: "Owner help",
  launcher: "Start the tour",
  validation: "Email check",
  announcement: "Quarter close",
  workflow: "Create a lead",
};
const FILE = {
  tooltip: "tooltip.json",
  launcher: "launcher.json",
  validation: "validation.json",
  announcement: "announcement.json",
};
/** The ways an awkward name is said; without quotes such a name may be read as wording, and is then asked about. */
const AWKWARD_WAYS = ["quoted", "lower case", "no quotes", "polite opening"];

function renamed(world, kind, name) {
  if (world.version === "4.x") {
    if (kind === "workflow") world.files["flow.json"][0].name = { 1: name };
    else world.files[FILE[kind]][0].name = name;
    return world;
  }
  const [item] = world.files[FILE[kind] ?? "workflow.json"];
  if ("name" in item) item.name = name;
  for (const locale of item.locales) if ("name" in locale) locale.name = name;
  return world;
}

/** Each problem in each way of saying it: `{ version, question, right, asks, stated, awkward }`. */
export async function* fuzz(version, only = () => true) {
  let n = 0;
  for (const [kind, sentence, symptom] of PROBLEMS) {
    for (const name of [NAME[kind], ...AWKWARD_NAMES]) {
      const awkward = name !== NAME[kind];
      for (const [way, say] of Object.entries(WAYS)) {
        if (awkward && !AWKWARD_WAYS.includes(way)) continue;
        if (!only(n++)) continue;
        const question = say(sentence, name);
        const answer = await ask(
          question,
          renamed(worldOf(version), kind, name),
          { guided: true },
        );
        yield {
          version,
          question,
          bareAwkward: awkward && /^(?:lower case|no quotes)$/.test(way),
          right:
            answer.kind === kind &&
            answer.symptoms?.includes(symptom) &&
            answer.item?.toLowerCase() === name.toLowerCase(),
          asks:
            answer.route === "case_intake" ||
            answer.result?.whichItem !== undefined,
          stated: stated(answer),
        };
      }
    }
  }
}
