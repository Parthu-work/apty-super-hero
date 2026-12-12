/**
 * Per-frame element evidence for DOM Readiness (design, section 3): one
 * record per interactive element, identified by a correlation key built
 * from what the user sees (accessible name, landmark, heading, test
 * attribute), never from position or generated ids, so the same control
 * correlates across reloads, records and sessions.
 *
 * Raw text is read in the frame only. Names, headings and test attribute
 * values enter the key as salted hashes, and attribute values leave the
 * frame verbatim only when identifier-shaped; everything else becomes a
 * shape token (`#h:<hash>:<shape>`).
 */
import { DEFAULT_COLLECTOR_BUDGET } from "./collector-budget.js";
import {
  closestComposed,
  composedParentElement,
  composedText,
  isRenderedInComposedTree,
  walkComposedTree,
} from "./composed-tree.js";
import { stableClassTokens } from "./health-audit-profile.js";
import { isInPrivateContainer, isPrivateAttribute } from "./health-privacy.js";
import {
  type IgnoredRootMatcher,
  ignoredRootPolicy,
  matchIgnoredRoot,
} from "./ignored-roots.js";
import { piiShapeOf } from "./value-shapes.js";

export type CorrelationKey = string;

export interface CorrelationKeyParts {
  frameKey: string;
  /** Salted hash of each shadow host's key, outermost first. */
  hostChain: string[];
  /** Tag, plus `:type` for inputs. */
  tag: string;
  role: string;
  /** Salted hash of the normalised accessible name; empty when there is none. */
  name: string;
  /** Nearest landmark as `role:nameHash`; empty when there is none. */
  landmark: string;
  /** Salted hash of the nearest preceding heading; empty when there is none. */
  heading: string;
  /** `attribute:valueHash` of a test attribute; empty when there is none. */
  testAttribute: string;
}

export interface ElementAttribute {
  name: string;
  value: string;
}

export interface AncestorSummary {
  tag: string;
  id: string | null;
  stableClasses: string[];
  role: string | null;
}

export interface ReachFacts {
  shadow: "none" | "open";
  inert: boolean;
  ariaHiddenClickable: boolean;
  inCanvasOverlay: boolean;
}

export type NameQuality = "good" | "empty" | "generic" | "digits";

export interface AccessibleNameFacts {
  quality: NameQuality;
  /** Salted hash of the normalised name; empty when there is none. */
  hash: string;
}

export type ElementImportance = "control" | "chrome" | "repeated";

export interface ElementGroup {
  id: CorrelationKey;
  size: number;
  /** Document order within the group: a tie-break only, never identity. */
  ordinal: number;
}

export interface ElementRecord {
  key: CorrelationKey;
  keyParts: CorrelationKeyParts;
  frameKey: string;
  /** One correlation key per open shadow host, outermost first. */
  hostChainKeys: CorrelationKey[];
  tag: string;
  type: string | null;
  role: string | null;
  attributes: ElementAttribute[];
  ancestors: AncestorSummary[];
  reach: ReachFacts;
  visible: boolean;
  hitTest: { points: number; reached: number } | null;
  importance: ElementImportance;
  group: ElementGroup;
  accessibleName: AccessibleNameFacts;
}

export type ClickListenerProbe = (element: Element) => boolean;

export interface CollectElementRecordsOptions {
  /** Per-capture salt for every hash; the same salt must be used for all runs that are compared. */
  salt: string;
  frameKey: string;
  /** Interactive elements recorded before the result is partial. */
  maxElements?: number;
  /** Elements walked before the result is partial. */
  maxWalk?: number;
  clickListenerProbe?: ClickListenerProbe;
  /** Settings → Troubleshooting entries, on top of the default ignored roots. */
  ignoredRoots?: readonly string[];
}

export interface ElementRecordsResult {
  records: ElementRecord[];
  /** True when an element budget stopped the walk before the tree was exhausted. */
  partial: boolean;
  walked: number;
  /** Custom elements without an open shadow root: a closed root cannot be seen from here. */
  closedShadowSuspects: number;
}

export const ELEMENT_EVIDENCE_LIMITS = {
  maxElements: 4000,
  maxWalk: DEFAULT_COLLECTOR_BUDGET.maxTotalElements,
  maxAttributes: 24,
  maxValueLength: 200,
  maxNameLength: 200,
  maxAncestors: 3,
  maxStableClasses: 8,
} as const;

const INTERACTIVE_TAGS = new Set(["button", "select", "textarea", "summary"]);

const WIDGET_ROLES = new Set([
  "button",
  "link",
  "checkbox",
  "radio",
  "switch",
  "tab",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "combobox",
  "textbox",
  "searchbox",
  "slider",
  "spinbutton",
  "treeitem",
  "gridcell",
]);

const LANDMARK_ROLES = new Set([
  "banner",
  "navigation",
  "main",
  "complementary",
  "contentinfo",
  "region",
  "search",
  "form",
]);

const CHROME_LANDMARKS = new Set([
  "banner",
  "navigation",
  "contentinfo",
  "complementary",
]);

/** A `header` or `footer` inside one of these is not the page's banner or content info. */
const SECTIONING_TAGS = new Set(["article", "aside", "main", "nav", "section"]);

const HEADING_TAGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

const TEST_ATTRIBUTES = [
  "data-testid",
  "data-test",
  "data-qa",
  "data-cy",
  "data-automation-id",
];

const GENERIC_NAMES = new Set(["button", "click here", "icon"]);

const NAMED_INPUT_VALUE_TYPES = new Set(["submit", "button", "reset"]);
const PLACEHOLDER_TAGS = new Set(["input", "textarea"]);
const FORM_FIELD_TAGS = new Set(["input", "select", "textarea"]);

const SKIPPED_ATTRIBUTES = new Set(["style", "value", "srcdoc"]);
const TOKEN_LIST_ATTRIBUTES = new Set([
  "class",
  "rel",
  "headers",
  "aria-labelledby",
  "aria-describedby",
  "aria-controls",
  "aria-owns",
]);

/** Human-readable text: one word of it can still be a name, so it is only ever kept as a hash. */
const TEXT_BEARING_ATTRIBUTES = new Set([
  "title",
  "alt",
  "placeholder",
  "aria-label",
  "aria-valuetext",
  "aria-placeholder",
  "aria-roledescription",
  "label",
]);

const IDENTIFIER = /^[A-Za-z0-9_:.\-[\]]{1,120}$/;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LONG_HEX = /^[0-9a-f]{16,}$/i;
const DIGITS_ONLY = /^[\d\s.,:#/+()-]+$/;
const URL_LIKE = /^(?:[a-z][a-z0-9+.-]*:|\/|\.\.?\/|#|\?)/i;

/** FNV-1a 32-bit over `salt` and `value`, in base 36. Stable and cheap, never cryptographically strong. */
export function hashWithSalt(salt: string, value: string): string {
  const input = `${salt}\u0000${value}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export type ValueShapeClass =
  | "digits"
  | "hex"
  | "guid"
  | "url"
  | "text"
  | "pii";

export function valueShapeClass(value: string): ValueShapeClass {
  const trimmed = value.trim();
  if (GUID.test(trimmed)) return "guid";
  if (LONG_HEX.test(trimmed)) return "hex";
  if (URL_LIKE.test(trimmed) || trimmed.includes("://")) return "url";
  const pii = piiShapeOf(trimmed);
  if (pii === "email" || pii === "phone") return "pii";
  if (DIGITS_ONLY.test(trimmed)) return "digits";
  return pii === "digits" ? "pii" : "text";
}

/** Identifier-shaped and free of personal or record data: may leave the frame verbatim. */
export function isIdentifierShaped(value: string): boolean {
  return (
    IDENTIFIER.test(value) &&
    !URL_LIKE.test(value) &&
    piiShapeOf(value) === null &&
    !GUID.test(value) &&
    !LONG_HEX.test(value)
  );
}

export function shapeToken(value: string, salt: string): string {
  return `#h:${hashWithSalt(salt, value)}:${valueShapeClass(value)}`;
}

export function minimiseValue(value: string, salt: string): string {
  if (value === "") return value;
  return isIdentifierShaped(value) ? value : shapeToken(value, salt);
}

/** Trimmed, whitespace collapsed, case-folded, digit runs masked: "Order 123" and "order 456" compare equal. */
export function normaliseName(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase().replace(/\d+/g, "#");
}

function roleOf(element: Element): string | null {
  const role = element.getAttribute("role")?.trim().toLowerCase();
  return role ? (role.split(/\s+/)[0] ?? null) : null;
}

function inputTypeOf(element: Element): string | null {
  if (element.localName !== "input") return null;
  return (
    (element.getAttribute("type") ?? "text").trim().toLowerCase() || "text"
  );
}

export function isInteractiveElement(
  element: Element,
  clickListenerProbe?: ClickListenerProbe,
): boolean {
  const tag = element.localName;
  if (INTERACTIVE_TAGS.has(tag)) return true;
  if (tag === "a" && element.hasAttribute("href")) return true;
  if (tag === "input") return inputTypeOf(element) !== "hidden";
  const editable = element.getAttribute("contenteditable");
  if (editable !== null && /^(?:|true)$/i.test(editable.trim())) return true;
  const role = roleOf(element);
  if (role !== null && WIDGET_ROLES.has(role)) return true;
  const tabindex = element.getAttribute("tabindex");
  if (tabindex !== null && Number.parseInt(tabindex, 10) >= 0) return true;
  return clickListenerProbe?.(element) ?? false;
}

type IdRoot = Node & { getElementById(id: string): Element | null };

function idRootOf(element: Element): IdRoot | null {
  const root = element.getRootNode() as Partial<IdRoot>;
  return typeof root.getElementById === "function" ? (root as IdRoot) : null;
}

function labelledByText(element: Element): string {
  const ids = element.getAttribute("aria-labelledby")?.trim();
  const root = idRootOf(element);
  if (!ids || !root) return "";
  return ids
    .split(/\s+/)
    .map((id) => {
      const target = root.getElementById(id);
      return target
        ? composedText(target, ELEMENT_EVIDENCE_LIMITS.maxNameLength)
        : "";
    })
    .join(" ")
    .trim();
}

function labelsText(element: Element): string {
  const labels = (element as Partial<HTMLInputElement>).labels;
  if (!labels) return "";
  return Array.from(labels)
    .map((label) => composedText(label, ELEMENT_EVIDENCE_LIMITS.maxNameLength))
    .join(" ")
    .trim();
}

/**
 * The accessible name, read in the frame only. `withContent` false leaves
 * out labels and text content: a shadow host's text is the whole
 * component it renders, which changes with the data.
 */
function accessibleNameOf(element: Element, withContent: boolean): string {
  const attribute = (name: string) => element.getAttribute(name)?.trim() ?? "";
  const tag = element.localName;
  const candidates: Array<() => string> = [
    () => labelledByText(element),
    () => attribute("aria-label"),
  ];
  if (withContent) {
    candidates.push(() => labelsText(element));
    if (tag === "input" && NAMED_INPUT_VALUE_TYPES.has(inputTypeOf(element)!)) {
      candidates.push(() => attribute("value"));
    }
  }
  candidates.push(() => attribute("alt"));
  if (withContent && PLACEHOLDER_TAGS.has(tag)) {
    candidates.push(() => attribute("placeholder"));
  }
  candidates.push(() => attribute("title"));
  if (withContent && !FORM_FIELD_TAGS.has(tag)) {
    candidates.push(() =>
      composedText(element, ELEMENT_EVIDENCE_LIMITS.maxNameLength),
    );
  }
  for (const candidate of candidates) {
    const name = candidate();
    if (name) return name.slice(0, ELEMENT_EVIDENCE_LIMITS.maxNameLength);
  }
  return "";
}

function nameQualityOf(raw: string, normalised: string): NameQuality {
  if (!normalised) return "empty";
  if (GENERIC_NAMES.has(normalised)) return "generic";
  if (/\d/.test(raw) && !/\p{L}/u.test(raw)) return "digits";
  return "good";
}

function composedAncestors(element: Element): Element[] {
  const ancestors: Element[] = [];
  for (
    let current = composedParentElement(element);
    current;
    current = composedParentElement(current)
  ) {
    if (current.localName !== "slot") ancestors.push(current);
  }
  return ancestors;
}

function landmarkRoleOf(
  ancestors: readonly Element[],
  index: number,
): string | null {
  const element = ancestors[index]!;
  const explicit = roleOf(element);
  if (explicit !== null) return LANDMARK_ROLES.has(explicit) ? explicit : null;
  const named =
    element.hasAttribute("aria-label") ||
    element.hasAttribute("aria-labelledby");
  switch (element.localName) {
    case "nav":
      return "navigation";
    case "main":
      return "main";
    case "aside":
      return "complementary";
    case "header":
    case "footer":
      return ancestors
        .slice(index + 1)
        .some((a) => SECTIONING_TAGS.has(a.localName))
        ? null
        : element.localName === "header"
          ? "banner"
          : "contentinfo";
    case "section":
      return named ? "region" : null;
    case "form":
      return named ? "form" : null;
    default:
      return null;
  }
}

interface LandmarkFacts {
  nearest: string;
  inChrome: boolean;
}

function landmarkFactsOf(
  ancestors: readonly Element[],
  salt: string,
): LandmarkFacts {
  let nearest = "";
  let inChrome = false;
  ancestors.forEach((ancestor, index) => {
    const role = landmarkRoleOf(ancestors, index);
    if (role === null) return;
    if (CHROME_LANDMARKS.has(role)) inChrome = true;
    if (!nearest) {
      const name = normaliseName(accessibleNameOf(ancestor, false));
      nearest = `${role}:${name ? hashWithSalt(salt, name) : ""}`;
    }
  });
  return { nearest, inChrome };
}

function testAttributeOf(element: Element, salt: string): string {
  for (const name of TEST_ATTRIBUTES) {
    const value = element.getAttribute(name)?.trim();
    if (value) return `${name}:${hashWithSalt(salt, normaliseName(value))}`;
  }
  return "";
}

function joinKey(parts: CorrelationKeyParts): CorrelationKey {
  return [
    parts.frameKey,
    parts.hostChain.join(">"),
    parts.tag,
    parts.role,
    `n:${parts.name}`,
    `l:${parts.landmark}`,
    `h:${parts.heading}`,
    `t:${parts.testAttribute}`,
  ].join("|");
}

function minimiseAttribute(
  name: string,
  value: string,
  salt: string,
  forceShape: boolean,
): string {
  if (
    forceShape ||
    TEXT_BEARING_ATTRIBUTES.has(name) ||
    isPrivateAttribute(name, value)
  ) {
    return value === "" ? value : shapeToken(value, salt);
  }
  if (!TOKEN_LIST_ATTRIBUTES.has(name)) return minimiseValue(value, salt);
  let kept = "";
  for (const token of value.split(/\s+/).filter(Boolean)) {
    const next = kept
      ? `${kept} ${minimiseValue(token, salt)}`
      : minimiseValue(token, salt);
    if (next.length > ELEMENT_EVIDENCE_LIMITS.maxValueLength) break;
    kept = next;
  }
  return kept;
}

function boundedAttributes(
  element: Element,
  salt: string,
  isPrivate: boolean,
): ElementAttribute[] {
  const attributes: ElementAttribute[] = [];
  for (const attribute of Array.from(element.attributes)) {
    if (attributes.length >= ELEMENT_EVIDENCE_LIMITS.maxAttributes) break;
    const name = attribute.name.toLowerCase();
    if (SKIPPED_ATTRIBUTES.has(name) || name.startsWith("on")) continue;
    attributes.push({
      name,
      value: minimiseAttribute(name, attribute.value, salt, isPrivate),
    });
  }
  return attributes;
}

function ancestorSummaries(
  ancestors: readonly Element[],
  salt: string,
): AncestorSummary[] {
  return ancestors
    .slice(0, ELEMENT_EVIDENCE_LIMITS.maxAncestors)
    .map((ancestor) => {
      const id = ancestor.getAttribute("id");
      return {
        tag: ancestor.localName,
        id: id ? minimiseValue(id, salt) : null,
        stableClasses: stableClassTokens(ancestor.getAttribute("class") ?? "")
          .slice(0, ELEMENT_EVIDENCE_LIMITS.maxStableClasses)
          .map((token) => minimiseValue(token, salt)),
        role: roleOf(ancestor),
      };
    });
}

interface KeyContext {
  salt: string;
  frameKey: string;
  hostChainKeys: CorrelationKey[];
  heading: string;
}

interface KeyedElement {
  key: CorrelationKey;
  parts: CorrelationKeyParts;
  ancestors: Element[];
  inChrome: boolean;
  rawName: string;
  normalisedName: string;
}

function keyElement(
  element: Element,
  context: KeyContext,
  withContent: boolean,
): KeyedElement {
  const { salt } = context;
  const ancestors = composedAncestors(element);
  const landmark = landmarkFactsOf(ancestors, salt);
  const rawName = accessibleNameOf(element, withContent);
  const normalisedName = normaliseName(rawName);
  const type = inputTypeOf(element);
  const parts: CorrelationKeyParts = {
    frameKey: context.frameKey,
    hostChain: context.hostChainKeys.map((key) => hashWithSalt(salt, key)),
    tag: type ? `${element.localName}:${type}` : element.localName,
    role: roleOf(element) ?? "",
    name: normalisedName ? hashWithSalt(salt, normalisedName) : "",
    landmark: landmark.nearest,
    heading: context.heading,
    testAttribute: testAttributeOf(element, salt),
  };
  return {
    key: joinKey(parts),
    parts,
    ancestors,
    inChrome: landmark.inChrome,
    rawName,
    normalisedName,
  };
}

function isHeading(element: Element): boolean {
  return HEADING_TAGS.has(element.localName) || roleOf(element) === "heading";
}

type PendingRecord = Omit<ElementRecord, "importance" | "group"> & {
  inChrome: boolean;
};

function assignGroups(pending: readonly PendingRecord[]): ElementRecord[] {
  const members = new Map<CorrelationKey, number>();
  for (const record of pending) {
    members.set(record.key, (members.get(record.key) ?? 0) + 1);
  }
  const seen = new Map<CorrelationKey, number>();
  return pending.map(({ inChrome, ...record }) => {
    const size = members.get(record.key)!;
    const ordinal = seen.get(record.key) ?? 0;
    seen.set(record.key, ordinal + 1);
    const importance: ElementImportance =
      size > 1 ? "repeated" : inChrome ? "chrome" : "control";
    return { ...record, importance, group: { id: record.key, size, ordinal } };
  });
}

/**
 * Walk `root`'s composed tree (open shadow roots only: a closed root's
 * content is not the page's to read) and record every interactive
 * element. Element budgets, never time, decide whether the result is
 * partial, so two runs over the same DOM give the same records.
 */
export function collectElementRecords(
  root: Document | ShadowRoot,
  options: CollectElementRecordsOptions,
): ElementRecordsResult {
  const { salt, frameKey } = options;
  const maxElements =
    options.maxElements ?? ELEMENT_EVIDENCE_LIMITS.maxElements;
  const policy: IgnoredRootMatcher[] = ignoredRootPolicy(options.ignoredRoots);
  const excluded = new Set<Element>();
  const hostChains = new Map<Node, CorrelationKey[]>();
  const pending: PendingRecord[] = [];
  let heading = "";
  let closedShadowSuspects = 0;
  let overBudget = false;

  const walk = walkComposedTree(
    root,
    (element, owner) => {
      const parent = composedParentElement(element);
      if (
        (parent && excluded.has(parent)) ||
        matchIgnoredRoot(element, policy)
      ) {
        excluded.add(element);
        return true;
      }
      const hostChainKeys = hostChains.get(owner) ?? [];
      const context: KeyContext = { salt, frameKey, hostChainKeys, heading };

      if (element.shadowRoot) {
        const host = keyElement(element, context, false);
        hostChains.set(element.shadowRoot, [...hostChainKeys, host.key]);
      } else if (element.localName.includes("-")) {
        closedShadowSuspects++;
      }

      if (isHeading(element)) {
        const text = normaliseName(
          composedText(element, ELEMENT_EVIDENCE_LIMITS.maxNameLength),
        );
        if (text) heading = hashWithSalt(salt, text);
      }

      if (!isInteractiveElement(element, options.clickListenerProbe)) {
        return true;
      }
      if (pending.length >= maxElements) {
        overBudget = true;
        return false;
      }
      const keyed = keyElement(element, context, true);
      const isPrivate = isInPrivateContainer(element);
      pending.push({
        key: keyed.key,
        keyParts: keyed.parts,
        frameKey,
        hostChainKeys,
        tag: element.localName,
        type: inputTypeOf(element),
        role: roleOf(element),
        attributes: boundedAttributes(element, salt, isPrivate),
        ancestors: ancestorSummaries(keyed.ancestors, salt),
        reach: {
          shadow: owner === element.ownerDocument ? "none" : "open",
          inert: closestComposed(element, "[inert]") !== null,
          ariaHiddenClickable:
            closestComposed(element, '[aria-hidden="true"]') !== null,
          inCanvasOverlay: false,
        },
        visible: isRenderedInComposedTree(element),
        hitTest: null,
        accessibleName: {
          quality: nameQualityOf(keyed.rawName, keyed.normalisedName),
          hash: keyed.parts.name,
        },
        inChrome: keyed.inChrome,
      });
      return true;
    },
    {
      maxElements: options.maxWalk ?? ELEMENT_EVIDENCE_LIMITS.maxWalk,
      skipShadowOf: (host) => excluded.has(host) || !host.shadowRoot,
    },
  );

  return {
    records: assignGroups(pending),
    partial: overBudget || walk.truncated,
    walked: walk.elementsVisited,
    closedShadowSuspects,
  };
}

/** How many records carry each key in one run. */
export function presenceIndex(
  records: readonly ElementRecord[],
): ReadonlyMap<CorrelationKey, number> {
  const index = new Map<CorrelationKey, number>();
  for (const record of records) {
    index.set(record.key, (index.get(record.key) ?? 0) + 1);
  }
  return index;
}

/** A replay verdict is computed only when the target run holds the key; otherwise the element is ABSENT. */
export function isPresent(
  key: CorrelationKey,
  index: ReadonlyMap<CorrelationKey, number>,
): boolean {
  return (index.get(key) ?? 0) > 0;
}
