/**
 * ADM5-03 / ADM4-03: Admin's "Ignore DOM events" conditions, read from the
 * published app-data.json.
 *
 * 5.x (apty-dap `rule-node-to-dom-ignore.helpers.ts:31-102`,
 * `utilities/src/dom/dom-change.service.ts:91-123, 234-324`): the rule tree
 * is flattened into five lists, so an AND group acts as OR, a negative
 * operator acts as its positive, any other operator, a non-attribute
 * source or a condition with no literal value is dropped, and a
 * `className` key never matches (`getAttribute("className")`). A tag is
 * compared lower-cased, exactly or as a plain substring; an attribute value
 * as a RegExp, and an empty value in a list matches every element that has
 * the attribute, or, for a tag, every tag. A change is
 * ignored when its target or any ancestor matches, so a condition matching
 * `<html>` or `<body>` hides almost every change, and the end of every animation
 * under it (`dom-change.service.ts:158-161`), leaving scroll and resize.
 *
 * 4.x (apty-assist `services/dom-tracking.service.ts:37-79, 130-152`):
 * only each change's own target is tested, lower-cased for a tag, and the
 * first ignored change ends the whole batch.
 */
import {
  changedIn4x,
  IGNORE_DOM_FROM,
  IGNORE_PER_CHANGE_FROM,
  type RegexOutcome,
} from "@apty/agent-core";
import type { IgnoreChain4x } from "../probes/frame-elements-4x.js";
import type { PageAttributes } from "../probes/page-readers.js";
import { type RegexRunner, regexRunner } from "../regex/runner.js";
import type { Finding } from "./check-group.js";
import { isRec, jsonOf, type Rec } from "./pack-kit.js";
import {
  asksClient,
  type PageFacts4x,
  unknownRelease4x,
} from "./page-facts-4x.js";
import type { ClientEvidence, RuleId } from "./types.js";

const EXACT = new Set(["eq", "neq", "in", "notIn"]);
const PARTIAL = new Set(["contains", "notContains", "regex"]);
const NEGATIVE: Record<string, string> = {
  neq: "eq",
  notIn: "in",
  notContains: "contains",
};
const PAGE_TAGS = ["html", "body"];

export interface Condition5x {
  key: string;
  source: string;
  operator: string;
  values: string[] | null;
  inAnd: boolean;
}

function conditionsOf(node: unknown, inAnd = false): Condition5x[] {
  if (!isRec(node)) return [];
  if (node.type === "group") {
    const children = Array.isArray(node.children) ? node.children : [];
    const and =
      String(node.operator ?? "").toUpperCase() === "AND" &&
      children.length > 1;
    return children.flatMap((child) => conditionsOf(child, inAnd || and));
  }
  if (node.type !== "condition") return [];
  const left = isRec(node.left) ? node.left : {};
  const right = isRec(node.right) ? node.right : {};
  const literal = right.kind === "literal" ? right.value : undefined;
  // A lone "" is dropped (`if (!value)`), but a list keeps its empty entries.
  const values =
    typeof literal === "string"
      ? literal
        ? [literal]
        : null
      : Array.isArray(literal) && literal.every((v) => typeof v === "string")
        ? (literal as string[])
        : null;
  return [
    {
      key: String(left.key ?? ""),
      source: String(left.source ?? ""),
      operator: String(node.operator ?? ""),
      values: values && values.length > 0 ? values : null,
      inAnd,
    },
  ];
}

const describe5x = (c: Condition5x) =>
  `${c.key} ${c.operator} ${c.values ? c.values.map((v) => `"${v.slice(0, 40)}"`).join(", ") : "(no value)"}`;

/** An element as the 5.x player tests it: its lower-case tag and attributes. */
export interface ElementAttributes {
  tag: string;
  attributes: [string, string][];
  /** Every attribute's name, when read apart from the values. */
  names?: string[];
  /** Read with `getAttribute` by the name a condition gives, so looked up by that exact name. */
  keyed?: true;
  /** A value or the names were cut by the read: a miss is not known. */
  cut?: true;
}

/** The value of attribute `name`, as the player's `getAttribute` gives it. */
function attributeOf(
  element: ElementAttributes,
  name: string,
): string | undefined {
  const wanted = element.keyed ? name : name.toLowerCase();
  return element.attributes.find(([n]) => n === wanted)?.[1];
}

const namesOf5x = (element: ElementAttributes) =>
  element.names ?? element.attributes.map(([name]) => name);

/** A regular expression's outcome on a value, run beforehand in the regex worker. */
type Tested = (pattern: string, value: string) => RegexOutcome | undefined;

const regexKey = (pattern: string, value: string) => `${pattern}\u0000${value}`;

const testedBy =
  (outcomes: Record<string, RegexOutcome> | undefined): Tested =>
  (pattern, value) =>
    outcomes?.[regexKey(pattern, value)];

/**
 * As the player: `new RegExp(pattern).test(value)`, and a pattern that does
 * not compile is compared as plain text (`dom-change.service.ts:248-288`).
 * Undefined when the worker did not run it.
 */
function patternMatches(
  tested: Tested,
  pattern: string,
  value: string,
): boolean | undefined {
  const outcome = tested(pattern, value);
  if (outcome === "match") return true;
  if (outcome === "no_match") return false;
  if (outcome === "invalid") return value.includes(pattern);
  return undefined;
}

/** True if any is, else undefined if any is not known, else false. */
const anyOf = (results: (boolean | undefined)[]) =>
  results.includes(true)
    ? true
    : results.includes(undefined)
      ? undefined
      : false;

const appliesAtAll = (c: Condition5x) =>
  c.source === "attribute" &&
  c.values !== null &&
  (EXACT.has(c.operator) || PARTIAL.has(c.operator));

/** Whether the 5.x player ignores this element for this condition (`dom-change.service.ts:234-324`); undefined when a regex was not run. */
function matches5x(
  c: Condition5x,
  element: ElementAttributes,
  tested: Tested,
): boolean | undefined {
  if (!appliesAtAll(c) || !c.values) return false;
  const exact = EXACT.has(c.operator);
  const { tag } = element;
  const result = anyOf(
    c.values.map((v) => {
      if (c.key === "tag") return exact ? v === tag : tag.includes(v);
      if (c.key === "selection") {
        return exact
          ? attributeOf(element, v) !== undefined
          : anyOf(
              namesOf5x(element).map((name) => patternMatches(tested, v, name)),
            );
      }
      const value = attributeOf(element, c.key);
      if (value === undefined) return false;
      return exact ? v === "" || value === v : patternMatches(tested, v, value);
    }),
  );
  return element.cut && result !== true && c.key !== "tag" ? undefined : result;
}

/** What to read on the case's target and the elements above it: the attributes the conditions name, and the names when one matches names. */
export function ancestorAsk5x(conditions: readonly Condition5x[]): {
  attributes: string[];
  names?: true;
} {
  const attributes = new Set<string>();
  let names = false;
  for (const c of conditions) {
    if (!appliesAtAll(c) || c.key === "tag") continue;
    if (c.key !== "selection") attributes.add(c.key);
    else if (EXACT.has(c.operator)) {
      for (const v of c.values ?? []) if (v) attributes.add(v);
    } else names = true;
  }
  return {
    attributes: [...attributes].slice(0, 50),
    ...(names ? { names: true } : {}),
  };
}

/** The pattern and value pairs the regex worker must run for these elements. */
function regexJobs5x(
  conditions: readonly Condition5x[],
  elements: readonly ElementAttributes[],
): [string, string][] {
  const jobs = new Map<string, [string, string]>();
  for (const c of conditions) {
    if (!appliesAtAll(c) || !PARTIAL.has(c.operator) || c.key === "tag") {
      continue;
    }
    for (const pattern of c.values ?? []) {
      for (const element of elements) {
        const own = attributeOf(element, c.key);
        const values =
          c.key === "selection"
            ? namesOf5x(element)
            : own === undefined
              ? []
              : [own];
        for (const value of values) {
          jobs.set(regexKey(pattern, value), [pattern, value]);
        }
      }
    }
  }
  return [...jobs.values()];
}

const MAX_REGEX_JOBS = 200;
/** As the restriction and validator patterns (`regex-outcomes.ts`). */
const REGEX_BUDGET_MS = 3_000;

/** Runs the pairs in the regex worker; past the cap or the time budget they count as not run. */
async function runRegexJobs(
  jobs: readonly [string, string][],
  runner: RegexRunner,
  now: () => number = Date.now,
): Promise<Record<string, RegexOutcome>> {
  const outcomes: Record<string, RegexOutcome> = {};
  const started = now();
  for (const [pattern, value] of jobs.slice(0, MAX_REGEX_JOBS)) {
    if (now() - started > REGEX_BUDGET_MS) break;
    outcomes[regexKey(pattern, value)] = await runner.test(pattern, value);
  }
  return outcomes;
}

/** The 5.x Ignore DOM events conditions as the player flattens them; empty when there are none. */
export function ignoreConditions5x(
  evidence: ClientEvidence,
): readonly Condition5x[] {
  return conditions5xOf(evidence);
}

const conditions5xOf = (evidence: ClientEvidence): Condition5x[] => {
  const appData = jsonOf(evidence, "app-data.json");
  const domConfig = isRec(appData)
    ? ((appData.config as Rec | undefined)?.domConfig as Rec | undefined)
    : undefined;
  return conditionsOf(domConfig?.ignoreDomChangeConditions);
};

const pageElements = (page: PageAttributes): ElementAttributes[] =>
  PAGE_TAGS.map((tag) => ({
    tag,
    attributes: tag === "html" ? page.html : page.body,
    ...(page.cut?.includes(tag as "html" | "body")
      ? { cut: true as const }
      : {}),
  }));

/** Runs the conditions' regular expressions on the page's `<html>` and `<body>` in the regex worker, before the check. */
export async function withIgnoreDomRegex(
  evidence: ClientEvidence,
  runner: RegexRunner = regexRunner(),
  now: () => number = Date.now,
): Promise<ClientEvidence> {
  const page = evidence.presence?.pageAttributes;
  if (!page) return evidence;
  const jobs = regexJobs5x(conditions5xOf(evidence), pageElements(page));
  if (jobs.length === 0) return evidence;
  return {
    ...evidence,
    ignoreDomRegex: await runRegexJobs(jobs, runner, now),
  };
}

/** `<tag#id.class>`, for evidence. */
export function describeElement(element: ElementAttributes): string {
  const attribute = (name: string) =>
    element.attributes.find(([n]) => n === name)?.[1];
  const id = attribute("id");
  const classes = (attribute("class") ?? "").split(/\s+/).filter(Boolean);
  return `<${element.tag}${id ? `#${id.slice(0, 40)}` : ""}${classes
    .slice(0, 3)
    .map((c) => `.${c.slice(0, 40)}`)
    .join("")}>`;
}

export type AncestorMatch =
  | {
      kind: "match";
      element: ElementAttributes;
      /** 0 for the target itself, 1 for its parent, and so on. */
      depth: number;
      condition: string;
    }
  | { kind: "clear" }
  | {
      kind: "unchecked";
      conditions: string[];
      /** `read`: a value, the names or the walk were cut; `worker`: a pattern was not run. */
      why: "read" | "worker";
    };

/**
 * ADM5-03 on the case's target: the first element from the target up to
 * `<html>` that a condition matches; patterns run in the regex worker. A
 * match on `<body>` or `<html>` is a match too, never clear: the page row
 * says what it hides.
 */
export async function ancestorMatch5x(
  conditions: readonly Condition5x[],
  ancestors: readonly ElementAttributes[],
  runner: RegexRunner,
  walkCut = false,
): Promise<AncestorMatch> {
  const tested = testedBy(
    await runRegexJobs(regexJobs5x(conditions, ancestors), runner),
  );
  for (const [depth, element] of ancestors.entries()) {
    const condition = conditions.find(
      (c) => matches5x(c, element, tested) === true,
    );
    if (condition) {
      return {
        kind: "match",
        element,
        depth,
        condition: describe5x(condition),
      };
    }
  }
  // A walk that stopped short of the top leaves the elements above it unread.
  const unchecked = conditions.filter(
    (c) =>
      (walkCut && appliesAtAll(c)) ||
      ancestors.some((element) => matches5x(c, element, tested) === undefined),
  );
  const cutRead = walkCut || ancestors.some((element) => element.cut);
  return unchecked.length > 0
    ? {
        kind: "unchecked",
        conditions: unchecked.map(describe5x),
        why: cutRead ? "read" : "worker",
      }
    : { kind: "clear" };
}

type PageMatch =
  | { tag: string; condition: Condition5x }
  | { unchecked: Condition5x[]; read: boolean };

/** The `<html>` or `<body>` a 5.x condition matches; attribute conditions need the page's attributes and the worker's answers. */
function pageMatch5x(
  conditions: Condition5x[],
  page: PageAttributes | undefined,
  tested: Tested,
): PageMatch | undefined {
  const elements = page
    ? pageElements(page)
    : PAGE_TAGS.map((tag) => ({ tag, attributes: [] }));
  for (const element of elements) {
    const condition = conditions.find(
      (c) => (page || c.key === "tag") && matches5x(c, element, tested),
    );
    if (condition) return { tag: element.tag, condition };
  }
  const unchecked = conditions.filter((c) =>
    page
      ? elements.some((element) => matches5x(c, element, tested) === undefined)
      : c.key !== "tag" && c.key !== "className" && appliesAtAll(c),
  );
  return unchecked.length > 0
    ? { unchecked, read: page !== undefined }
    : undefined;
}

/** How the 5.x player reads a condition, when that is not what it says. */
function lossOf(c: Condition5x): string | undefined {
  if (c.source !== "attribute")
    return "dropped: the player reads only attribute conditions";
  if (!EXACT.has(c.operator) && !PARTIAL.has(c.operator)) {
    return `dropped: the player does not apply "${c.operator}"`;
  }
  if (!c.values) return "dropped: it has no value";
  if (c.key === "className") {
    return 'never matches: the player reads the attribute "className", which no element has (use "class")';
  }
  if (NEGATIVE[c.operator]) {
    return `applied as "${NEGATIVE[c.operator]}": the player drops the negation, so it ignores the elements it was meant to keep`;
  }
  if (c.key === "tag" && c.values.some((v) => v !== v.toLowerCase())) {
    return "never matches an upper-case value: the player compares tags in lower case";
  }
  if (c.inAnd)
    return "applied on its own: the player treats an AND group as OR";
  return undefined;
}

const FIX_5X =
  "In Admin, Application settings → Configuration → DOM analysis → Ignore DOM events, narrow or remove the condition. The player applies every condition on its own, as a positive match, to an element and all its ancestors. Saving republishes app-data.json. If the condition is not in the application's list there, it comes from the application type's preset, which the published settings combine with the application's own and Admin does not show: ask Apty.";

const namesOf = (page: PageAttributes | undefined, tag: string) =>
  ((tag === "html" ? page?.html : page?.body) ?? [])
    .map(([name]) => name)
    .join(", ") || "none";

export function ignoreDomFindings5x(evidence: ClientEvidence): Finding[] {
  const pageAttributes = evidence.presence?.pageAttributes;
  const conditions = conditions5xOf(evidence);
  if (conditions.length === 0) return [];
  const base = {
    ruleId: "ST5-ADM5-03" as RuleId,
    condition: "ADM5-03",
    group: "Steps" as const,
  };
  const out: Finding[] = [];
  const match = pageMatch5x(
    conditions,
    pageAttributes,
    testedBy(evidence.ignoreDomRegex),
  );
  if (match && "tag" in match) {
    const { tag, condition: page } = match;
    out.push({
      ...base,
      subject: "page-tag",
      label: `An Ignore DOM events condition matches <${tag}>, so the player ignores almost every page change`,
      status: "fail",
      reason: `The 5.x player ignores a change when its element or any element above it matches a condition. "${describe5x(page)}" matches <${tag}>${page.key === "tag" ? "" : " on this page"}, which is above every element, and the end of an animation under it is ignored too. Only a change made directly in a shadow root${tag === "body" ? ", or in <head> or <html> itself," : ""} still counts. A step is still tried once a second for the Workflow wait time; after that, and for tooltips, the element is looked for again only on scroll or resize, so one that appears later is not found until then.`,
      fix: FIX_5X,
      evidence: [
        `app-data.json: config.domConfig.ignoreDomChangeConditions has ${describe5x(page)}`,
        ...(page.key === "tag"
          ? []
          : [
              `The page's <${tag}> has the attributes ${namesOf(pageAttributes, tag)}`,
            ]),
      ],
    });
  } else if (match) {
    out.push({
      ...base,
      subject: "page-attributes",
      label:
        "Whether an Ignore DOM events attribute condition matches <html> or <body>: not checked",
      status: "unknown",
      reason: `${match.read ? "The regex worker did not run these conditions' regular expressions on the page's <html> and <body> attributes" : "The page's own <html> and <body> attributes were not read"}, so the Agent cannot tell whether these conditions match them. If one does, the player ignores almost every page change.`,
      fix: FIX_5X,
      evidence: match.unchecked.slice(0, 8).map(describe5x),
    });
  }
  const lossy = conditions.flatMap((c) => {
    const loss = lossOf(c);
    return loss ? [`${describe5x(c)}: ${loss}`] : [];
  });
  if (lossy.length > 0) {
    out.push({
      ...base,
      subject: "lossy",
      label: `${lossy.length} Ignore DOM events condition(s) mean something else to the player`,
      status: "info",
      reason:
        "The 5.x player flattens the conditions into simple lists before it uses them, so these do not do what Admin shows.",
      fix: FIX_5X,
      evidence: lossy.slice(0, 8),
    });
  }
  return out;
}

interface Condition4x {
  key: string;
  relation: string;
  values: string[];
}

const SHORT_CONTAINS = 2;

/**
 * Two release facts of 4.x Ignore DOM events. Before IGNORE_DOM_FROM the
 * top page's player subscribes to the settings after they have gone by, so
 * the conditions may never apply there; before IGNORE_PER_CHANGE_FROM one
 * ignored change drops the rest of its batch.
 */
export interface IgnoreRelease4x {
  release: string | undefined;
  mode: PageFacts4x["mode"];
}

const NOT_APPLIED = `before Client ${IGNORE_DOM_FROM} the player in the top page starts listening for these settings after they were sent, so the conditions likely do nothing there`;

function ignoreRelease({ release, mode }: IgnoreRelease4x) {
  const applied = changedIn4x(release, IGNORE_DOM_FROM);
  const perChange = changedIn4x(release, IGNORE_PER_CHANGE_FROM);
  return {
    batch:
      perChange === "after"
        ? ""
        : perChange === "before"
          ? ", and the first such change drops the rest of its batch"
          : `, and before Client ${IGNORE_PER_CHANGE_FROM} the first such change drops the rest of its batch`,
    later:
      perChange === "after"
        ? ""
        : ", unless a skipped change comes first in their batch",
    applied:
      applied === "after"
        ? ""
        : applied === "before"
          ? ` But ${NOT_APPLIED} (this page runs ${release}).`
          : ` This depends on the Client version${unknownRelease4x(release)}: ${NOT_APPLIED}.`,
    row: asksClient(applied, release, mode),
  };
}

export function ignoreDomFindings4x(
  evidence: ClientEvidence,
  client: IgnoreRelease4x,
): Finding[] {
  const appData = jsonOf(evidence, "app-data.json");
  const custom = isRec(appData)
    ? ((appData.config as Rec | undefined)?.customConfig as Rec | undefined)
    : undefined;
  const raw = Array.isArray(custom?.ignoreDOMConditions)
    ? custom.ignoreDOMConditions
    : [];
  // A contains list keeps an empty value, which matches every tag (array.helpers.ts:14-25).
  const conditions: Condition4x[] = raw.filter(isRec).map((c) => ({
    key: String(c.key ?? ""),
    relation: String(c.relation ?? ""),
    values: Array.isArray(c.value)
      ? c.value.filter(
          (v): v is string =>
            typeof v === "string" && (v !== "" || c.relation === "contains"),
        )
      : [],
  }));
  if (conditions.length === 0) return [];
  const by = ignoreRelease(client);
  const base = {
    ruleId: "LD4-ADM4-03" as RuleId,
    condition: "ADM4-03",
    group: "Steps" as const,
    ...by.row,
  };
  const fix =
    "In 4.x Admin, Manage Application → General Settings → Customize → Advanced Options → Ignore DOM events, narrow or remove the condition, publish and reload.";
  const describe = (c: Condition4x, v: string) =>
    `${c.key} ${c.relation} "${v.slice(0, 40)}"`;
  const out: Finding[] = [];
  for (const c of conditions) {
    if (c.key !== "tag") continue;
    const hit = c.values.find((v) =>
      PAGE_TAGS.some((tag) =>
        c.relation === "contains" ? tag.includes(v) : tag === v,
      ),
    );
    if (hit !== undefined) {
      out.push({
        ...base,
        subject: "page-tag",
        label: "An Ignore DOM events condition matches <body> or <html>",
        status: "unknown",
        candidate: true,
        reason: `"${describe(c, hit)}" matches the page's own <body> or <html>. The 4.x player then skips every change made directly in it, such as a dialog or overlay added to the page${by.batch}, so a step whose element arrives that way may not show.${by.applied}`,
        fix,
        evidence: [
          `app-data.json: config.customConfig.ignoreDOMConditions has ${describe(c, hit)}`,
        ],
      });
      break;
    }
  }
  const notes = conditions.flatMap((c) =>
    c.values.flatMap((v) => {
      if (c.key === "tag" && v !== v.toLowerCase()) {
        return [
          `${describe(c, v)}: never matches, the player compares tags in lower case`,
        ];
      }
      if (c.relation === "contains" && v.length <= SHORT_CONTAINS) {
        return [
          `${describe(c, v)}: matches any ${c.key} containing these characters`,
        ];
      }
      return [];
    }),
  );
  if (notes.length > 0) {
    out.push({
      ...base,
      subject: "notes",
      label: `${notes.length} Ignore DOM events value(s) match more or less than they seem`,
      status: "info",
      fix,
      evidence: notes.slice(0, 8),
    });
  }
  return out;
}

/** A 4.x condition as `updateIgnoreSelectorValues` keeps it: a string value is spread into characters, an empty one kept. */
function conditions4xRaw(evidence: ClientEvidence): Condition4x[] {
  const appData = jsonOf(evidence, "app-data.json");
  const custom = isRec(appData)
    ? ((appData.config as Rec | undefined)?.customConfig as Rec | undefined)
    : undefined;
  const raw = Array.isArray(custom?.ignoreDOMConditions)
    ? custom.ignoreDOMConditions
    : [];
  return raw.filter(isRec).map((c) => ({
    key: String(c.key ?? ""),
    relation: String(c.relation ?? ""),
    values: Array.isArray(c.value)
      ? c.value.filter((v): v is string => typeof v === "string")
      : typeof c.value === "string"
        ? [...c.value]
        : [],
  }));
}

/** Whether there are 4.x Ignore DOM events conditions, so the page read asks for the step elements' chains. */
export const hasIgnoreConditions4x = (evidence: ClientEvidence) =>
  conditions4xRaw(evidence).some((c) => c.values.length > 0);

type Element4x = IgnoreChain4x["elements"][number];

/**
 * Whether the 4.x player skips a change whose target is `el`
 * (dom-tracking.service.ts:55-71, 230-269; array.helpers.ts:12-25): the
 * class split on single spaces, each token in the list exactly or holding
 * a contains value; the id and the lower-case tag the same way.
 */
function matches4x(c: Condition4x, el: Element4x): boolean {
  const exact = c.relation === "is_in_list";
  if (!exact && c.relation !== "contains") return false;
  const partial = (value: string) =>
    value !== "" && c.values.some((v) => value.includes(v));
  const test = (value: string) =>
    exact ? c.values.includes(value) : partial(value);
  if (c.key === "class") {
    return el.className !== "" && el.className.split(" ").some(test);
  }
  if (c.key === "id") return el.id !== "" && test(el.id);
  if (c.key === "tag") return el.tag !== "" && test(el.tag);
  return false;
}

const describe4x = (c: Condition4x) =>
  `${c.key} ${c.relation} ${c.values.map((v) => `"${v.slice(0, 40)}"`).join(", ")}`;

const element4x = (el: Element4x) =>
  `<${el.tag}${el.id ? `#${el.id.slice(0, 40)}` : ""}${el.className
    .split(" ")
    .filter(Boolean)
    .slice(0, 3)
    .map((c) => `.${c.slice(0, 40)}`)
    .join("")}>`;

/**
 * ADM4-03 on the case's step element. The 4.x player tests only each
 * change's own target: a condition on the element skips changes to its attributes and
 * children; one on the element above it skips the element being added or
 * removed; one further up skips only changes made directly there.
 */
export function ignoreTargetFinding4x(
  evidence: ClientEvidence,
  chain: IgnoreChain4x | undefined,
  label: string,
  subject: string,
  client: IgnoreRelease4x,
): Finding | undefined {
  const conditions = conditions4xRaw(evidence).filter(
    (c) => c.values.length > 0,
  );
  if (!chain || conditions.length === 0) return undefined;
  const by = ignoreRelease(client);
  const base = {
    ruleId: "LD4-ADM4-03" as RuleId,
    condition: "ADM4-03",
    group: "Element" as const,
    subject: `target:${subject}`,
    fix: "In 4.x Admin, Manage Application → General Settings → Customize → Advanced Options → Ignore DOM events, narrow or remove the condition, publish and reload.",
  };
  const hit = chain.elements
    .map((el, depth) => ({
      el,
      depth,
      condition: conditions.find((c) => matches4x(c, el)),
    }))
    .find((h) => h.condition);
  const evidenceOf = (h: NonNullable<typeof hit>) => [
    `app-data.json: config.customConfig.ignoreDOMConditions has ${describe4x(h.condition as Condition4x)}`,
    `${label}: ${h.depth === 0 ? "the element itself" : `${h.depth} level(s) up`} is ${element4x(h.el)}`,
  ];
  if (hit && hit.depth <= 1) {
    const what = describe4x(hit.condition as Condition4x);
    return {
      ...base,
      ...by.row,
      label:
        hit.depth === 0
          ? `${label}: an Ignore DOM events condition matches the element itself`
          : `${label}: an Ignore DOM events condition matches the element above it`,
      status: "unknown",
      candidate: true,
      reason:
        hit.depth === 0
          ? `The 4.x player tests each change's own target. ${what} matches ${element4x(hit.el)}, the step's element, so a change to its attributes or children is skipped${by.batch}: the player may not look at the step again until another change.${by.applied}`
          : `Adding or removing the step's element is a change to ${element4x(hit.el)}, which ${what} matches, so the 4.x player skips it${by.batch}: a step whose element appears there may not show until another change.${by.applied}`,
      evidence: evidenceOf(hit),
    };
  }
  if (chain.cut) {
    return {
      ...base,
      label: `${label}: whether an Ignore DOM events condition hides its changes is not known`,
      status: "unknown",
      reason:
        "A class or id was too long to read in full, or the page is nested deeper than the Agent reads.",
    };
  }
  if (hit) {
    return {
      ...base,
      label: `${label}: an Ignore DOM events condition matches an element ${hit.depth} levels above it`,
      status: "info",
      reason: `The 4.x player tests only each change's own target, so ${describe4x(hit.condition as Condition4x)} skips only changes made directly in ${element4x(hit.el)}; the step element's own changes still count${by.later}.${by.applied}`,
      evidence: evidenceOf(hit),
    };
  }
  return {
    ...base,
    label: `${label}: no Ignore DOM events condition matches it or the element above it`,
    status: "pass",
  };
}
