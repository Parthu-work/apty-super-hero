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
import type { PageAttributes } from "../probes/page-readers.js";
import type { Finding } from "./check-group.js";
import { isRec, jsonOf, type Rec } from "./pack-kit.js";
import type { ClientEvidence, RuleId } from "./types.js";

const EXACT = new Set(["eq", "neq", "in", "notIn"]);
const PARTIAL = new Set(["contains", "notContains", "regex"]);
const NEGATIVE: Record<string, string> = {
  neq: "eq",
  notIn: "in",
  notContains: "contains",
};
const PAGE_TAGS = ["html", "body"];

interface Condition5x {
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

const matchesPattern = (value: string, pattern: string) => {
  try {
    return new RegExp(pattern).test(value);
  } catch {
    return value.includes(pattern);
  }
};

/** Whether the 5.x player ignores `<tag>` with these attributes for this condition (`dom-change.service.ts:234-324`). */
function matches5x(
  c: Condition5x,
  tag: string,
  attributes: [string, string][],
): boolean {
  if (c.source !== "attribute" || !c.values) return false;
  const exact = EXACT.has(c.operator);
  if (!exact && !PARTIAL.has(c.operator)) return false;
  const attribute = (name: string) =>
    attributes.find(([n]) => n === name.toLowerCase())?.[1];
  return c.values.some((v) => {
    if (c.key === "tag") return exact ? v === tag : tag.includes(v);
    if (c.key === "selection") {
      return exact
        ? attribute(v) !== undefined
        : attributes.some(([name]) => matchesPattern(name, v));
    }
    const value = attribute(c.key);
    if (value === undefined) return false;
    return exact ? v === "" || value === v : matchesPattern(value, v);
  });
}

type PageMatch =
  | { tag: string; condition: Condition5x }
  | { unchecked: Condition5x[] };

/** The `<html>` or `<body>` a 5.x condition matches; attribute conditions need the page's attributes. */
function pageMatch5x(
  conditions: Condition5x[],
  page: PageAttributes | undefined,
): PageMatch | undefined {
  for (const tag of PAGE_TAGS) {
    const attributes = page?.[tag as keyof PageAttributes] ?? [];
    const condition = conditions.find(
      (c) => (page || c.key === "tag") && matches5x(c, tag, attributes),
    );
    if (condition) return { tag, condition };
  }
  const unchecked = page
    ? []
    : conditions.filter(
        (c) =>
          c.key !== "tag" &&
          c.key !== "className" &&
          c.source === "attribute" &&
          c.values &&
          (EXACT.has(c.operator) || PARTIAL.has(c.operator)),
      );
  return unchecked.length > 0 ? { unchecked } : undefined;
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
  "In Admin, Application settings → Configuration → DOM analysis → Ignore DOM events, narrow or remove the condition. The player applies every condition on its own, as a positive match, to an element and all its ancestors. Saving republishes app-data.json.";

const namesOf = (page: PageAttributes | undefined, tag: string) =>
  (page?.[tag as keyof PageAttributes] ?? [])
    .map(([name]) => name)
    .join(", ") || "none";

export function ignoreDomFindings5x(evidence: ClientEvidence): Finding[] {
  const pageAttributes = evidence.presence?.pageAttributes;
  const appData = jsonOf(evidence, "app-data.json");
  const domConfig = isRec(appData)
    ? ((appData.config as Rec | undefined)?.domConfig as Rec | undefined)
    : undefined;
  const conditions = conditionsOf(domConfig?.ignoreDomChangeConditions);
  if (conditions.length === 0) return [];
  const base = {
    ruleId: "ST5-ADM5-03" as RuleId,
    condition: "ADM5-03",
    group: "Steps" as const,
  };
  const out: Finding[] = [];
  const match = pageMatch5x(conditions, pageAttributes);
  if (match && "tag" in match) {
    const { tag, condition: page } = match;
    out.push({
      ...base,
      subject: "page-tag",
      label: `An Ignore DOM events condition matches <${tag}>, so the player ignores almost every page change`,
      status: "fail",
      reason: `The 5.x player ignores a change when its element or any element above it matches a condition. "${describe5x(page)}" matches <${tag}>${page.key === "tag" ? "" : " on this page"}, which is above every element, and the end of an animation under it is ignored too. Only a change made directly in a shadow root${tag === "body" ? ", or in <head> or <html> itself," : ""} still counts, so steps and tooltips are otherwise re-checked only on scroll or resize: an element that appears later is not found until then.`,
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
      status: "info",
      reason:
        "The page's own <html> and <body> attributes were not read, so the Agent cannot tell whether these conditions match them. If one does, the player ignores almost every page change.",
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

export function ignoreDomFindings4x(evidence: ClientEvidence): Finding[] {
  const appData = jsonOf(evidence, "app-data.json");
  const custom = isRec(appData)
    ? ((appData.config as Rec | undefined)?.customConfig as Rec | undefined)
    : undefined;
  const raw = Array.isArray(custom?.ignoreDOMConditions)
    ? custom.ignoreDOMConditions
    : [];
  const conditions: Condition4x[] = raw.filter(isRec).map((c) => ({
    key: String(c.key ?? ""),
    relation: String(c.relation ?? ""),
    values: Array.isArray(c.value)
      ? c.value.filter((v): v is string => typeof v === "string" && v !== "")
      : [],
  }));
  if (conditions.length === 0) return [];
  const base = {
    ruleId: "LD4-ADM4-03" as RuleId,
    condition: "ADM4-03",
    group: "Steps" as const,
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
    if (hit) {
      out.push({
        ...base,
        subject: "page-tag",
        label: "An Ignore DOM events condition matches <body> or <html>",
        status: "unknown",
        candidate: true,
        reason: `"${describe(c, hit)}" matches the page's own <body> or <html>. The 4.x player then skips every change made directly in it, such as a dialog or overlay added to the page, and the first such change drops the rest of its batch, so a step whose element arrives that way may not show.`,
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
