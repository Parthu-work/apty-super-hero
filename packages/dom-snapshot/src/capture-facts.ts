/**
 * What 5.x Studio's picker makes of one element, read in the element's own
 * frame: the selector it would capture under the tenant's DOM settings, the
 * Ignore Selector condition that takes away an attribute it would otherwise
 * use, and whether a click can reach the element at all. Only booleans,
 * counts, tag names and attribute names leave the page; no value, text or
 * selector does.
 */
import { compileDomConfig } from "./apty-engine/config-compiler.js";
import type { DomConfigSchema } from "./apty-engine/dom-config-schema.js";
import { captureSelector } from "./apty-selector.js";
import { composedParentElement } from "./composed-tree.js";
import type { ElementPath } from "./des-engine.js";
import { isValueDynamic } from "./health-attribute-classification.js";

export interface CaptureRequest {
  /** The application's DOM config as the player reads it. */
  schema: DomConfigSchema;
  /** A validation's own element: Studio picks the input field at or above the click. */
  inputOnly?: boolean;
  /** The stored picked selector, to tell whether Studio would capture the same now. */
  stored?: string;
}

export interface CaptureReach {
  drawing: "svg" | "canvas" | null;
  /** Inside an element with Apty's ignored class: the picker skips a click whose path holds one. */
  aptyUi: boolean;
  /** An input-only pick finds no input field at or above the element, so it selects nothing. */
  noInputField: boolean;
  /** `checkVisibility` with opacity and visibility fails. */
  cssHidden: boolean;
  /** Of 9 points, those Studio's and the player's hit test count as the element's; null out of view or without hit testing. */
  hitPoints: number | null;
  /** The tag most of the other points land on. */
  coveredBy: string | null;
  /** Every cover is in a fixed or sticky layer, which moves with the viewport: it may not cover the element once the player scrolls it into view (R1-m9). */
  coverFixed: boolean;
  /** Of the same 9 points, those where the topmost element is the element itself: where a click picks it. */
  pickPoints: number | null;
  /** What most clicks on the element pick when they do not pick it. */
  pickedInstead: { tag: string; relation: "inside" | "over" | "parent" } | null;
  /** Of the same 9 points, those where the click lands on Apty's own UI, which Studio drops; null without hit testing. */
  droppedPoints: number | null;
  /** The Apty element most dropped clicks land on: the shadow host holding the ignored class, or the element carrying it. */
  droppedOn: string | null;
  /** The z-index the element paints at in the page's root stacking context, when at or above the picker's highlight. */
  aboveHighlight: number | null;
  /** In a modal dialog, an open popover or a fullscreen element, which paint above any z-index. */
  topLayer: boolean;
}

export interface CaptureFacts {
  positional: boolean;
  /** A `[name]` condition with no value, which matches any element with the attribute. */
  bareAttribute: boolean;
  levels: number;
  /** null when no stored selector was given. */
  sameAsStored: boolean | null;
  /** The element's id is unique but has two or more digits in a row, which Studio skips. */
  digitIdSkipped: boolean;
  /** An Ignore Selector condition takes away the attribute Studio would otherwise anchor the element on. */
  ignoreRemoves: { attribute: string; dynamic: boolean } | null;
  reach: CaptureReach;
}

/** `MAX_Z_INDEX - 31`, the picker highlight's z-index (apty-dap `libs/shared/core/src/types/tools.ts:115,126`). */
export const PICKER_HIGHLIGHT_Z_INDEX = 2147483616;

const APTY_UI_CLASS = "apty-player-ignored-element";
const VISIBILITY_IGNORED_CLASS = "apty-visibility-ignore-element";
/** Hosts the hit test looks through (apty-dap `element-visibility.service.ts:12-13`). */
const APTY_HOSTS = new Set([
  "APTY-STUDIO-EXTENSION",
  "APTY-CONTENT-ITEMS",
  "APTY-WIDGET",
]);
/** `WEB_INPUT_SELECTOR` (apty-dap `picker-input.helper.ts:3-4`). */
const INPUT_FIELD =
  'input:not([type="button"], [type="submit"], [type="reset"]), textarea, select, [contenteditable]:not([contenteditable="false"])';
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const ATTRIBUTE_NAME = /^[A-Za-z_:][-\w:.]{0,60}$/;

function hasBareAttribute(path: ElementPath): boolean {
  return path.some(
    (level) =>
      level.attributes.some((a) => a.value === undefined) ||
      (level.descendants ?? []).some(hasBareAttribute),
  );
}

function matchesSafely(element: Element, selector: string): boolean {
  try {
    return element.matches(selector);
  } catch {
    return false;
  }
}

function composedAncestors(element: Element): Element[] {
  const out: Element[] = [];
  for (let at: Element | null = element; at; at = composedParentElement(at)) {
    out.push(at);
  }
  return out;
}

function uniqueId(element: Element): boolean {
  const root = element.getRootNode() as Document | ShadowRoot;
  const quoted = element.id.replace(/["\\]/g, "\\$&");
  try {
    return root.querySelectorAll(`[id="${quoted}"]`).length === 1;
  } catch {
    return false;
  }
}

function ignoreRemoves(
  element: Element,
  schema: DomConfigSchema,
  withRules: ReturnType<typeof captureSelector>,
): CaptureFacts["ignoreRemoves"] {
  if (schema.ignoreElementSelectionConditions === null) return null;
  const without = captureSelector(
    element,
    compileDomConfig({ ...schema, ignoreElementSelectionConditions: null })
      .desConfig,
  );
  const worse =
    (withRules.facts.positional && !without.facts.positional) ||
    withRules.facts.levels > without.facts.levels;
  if (!worse) return null;
  const attribute = without.facts.leafAttributes.find(
    (name) =>
      name !== "class" && !withRules.facts.leafAttributes.includes(name),
  );
  if (!attribute) return null;
  return {
    attribute: ATTRIBUTE_NAME.test(attribute) ? attribute : "an attribute",
    dynamic: isValueDynamic(element.getAttribute(attribute) ?? ""),
  };
}

function visibilityIgnored(top: Element): boolean {
  const descendant = `[class*="${VISIBILITY_IGNORED_CLASS}"]`;
  return (
    top.classList.contains(VISIBILITY_IGNORED_CLASS) ||
    top.querySelector(descendant) !== null ||
    (top.shadowRoot?.querySelector(descendant) ?? null) !== null
  );
}

/** `ancestor` holds `node`, through shadow roots to their hosts. */
function composedContains(ancestor: Node, node: Node): boolean {
  for (let at: Node | null = node, depth = 0; at && depth < 256; depth++) {
    if (at === ancestor) return true;
    at =
      at.parentNode instanceof ShadowRoot ? at.parentNode.host : at.parentNode;
  }
  return false;
}

function relationTo(
  element: Element,
  top: Element,
): "inside" | "over" | "parent" {
  if (composedContains(element, top)) return "inside";
  if (composedContains(top, element)) return "parent";
  return "over";
}

function mostCommon<T>(counts: Map<string, { n: number; value: T }>): T | null {
  return [...counts.values()].sort((a, b) => b.n - a.n)[0]?.value ?? null;
}

type HitFacts = Pick<
  CaptureReach,
  | "hitPoints"
  | "coveredBy"
  | "coverFixed"
  | "pickPoints"
  | "pickedInstead"
  | "droppedPoints"
  | "droppedOn"
>;

/**
 * What Studio picks at a point: `composedPath()[0]`, the deepest node,
 * through open shadow roots (apty-dap `picker.service.ts:211`).
 */
function pickedAt(top: Element | null, x: number, y: number): Element | null {
  let at = top;
  for (let depth = 0; at?.shadowRoot && depth < 16; depth++) {
    const inner = at.shadowRoot.elementsFromPoint?.(x, y)[0];
    if (!inner || inner === at) break;
    at = inner;
  }
  return at;
}

/**
 * A click Studio drops: some node of its composed path is in Apty's
 * ignored class (`isExtensionUiClickFromPath`: `path.some((node) =>
 * node.closest(selector))`, picker.service.ts:222-225). The class, not the
 * tag: Studio tests no tag.
 */
const aptyUiOf = (element: Element): Element | undefined =>
  composedAncestors(element).find((at) => at.classList.contains(APTY_UI_CLASS));

/** The Apty element a dropped click lands on, as a tag: the shadow host holding the class, or the element itself. */
function droppedTag(classed: Element): string {
  const root = classed.getRootNode();
  const host = root instanceof ShadowRoot ? root.host : classed;
  return host.tagName.toLowerCase();
}

/**
 * The element or a box above it is position fixed or sticky and shorter
 * than the viewport: a header or footer bar that scrolling the element into
 * view may move it out from under. A full-height backdrop stays over it.
 */
function inFixedLayer(element: Element, view: Window): boolean {
  let at: Element | null = element;
  for (let depth = 0; at && depth < 64; depth++) {
    const position = view.getComputedStyle(at).position;
    if (position === "fixed" || position === "sticky") {
      return at.getBoundingClientRect().height < view.innerHeight;
    }
    at = at.parentElement;
  }
  return false;
}

/**
 * Studio's and the player's visibility test (apty-dap
 * `element-visibility.service.ts:22-58,91-97`): 3×3 points, where Apty's
 * UI and the parent's subtree count as the element. Separately, where a
 * click goes: Studio picks the topmost element under the pointer.
 */
function hitTest(element: Element): HitFacts {
  const none: HitFacts = {
    hitPoints: null,
    coveredBy: null,
    coverFixed: false,
    pickPoints: null,
    pickedInstead: null,
    droppedPoints: null,
    droppedOn: null,
  };
  const root = element.getRootNode() as Document | ShadowRoot;
  const view = element.ownerDocument.defaultView;
  if (!view || typeof root.elementsFromPoint !== "function") return none;
  const rect = element.getBoundingClientRect();
  if (
    rect.right < 0 ||
    rect.bottom < 0 ||
    rect.left > view.innerWidth ||
    rect.top > view.innerHeight
  ) {
    return none;
  }
  let hits = 0;
  let picks = 0;
  let fixedCovers = 0;
  let dropped = 0;
  const droppedHosts = new Map<string, { n: number; value: string }>();
  const covers = new Map<string, { n: number; value: string }>();
  const instead = new Map<
    string,
    { n: number; value: NonNullable<CaptureReach["pickedInstead"]> }
  >();
  for (let i = 0; i < 9; i++) {
    const x = rect.left + (rect.width * ((i % 3) + 0.5)) / 3;
    const y = rect.top + (rect.height * (Math.floor(i / 3) + 0.5)) / 3;
    const stack = root.elementsFromPoint(x, y);
    const top = stack.find((e) => !APTY_HOSTS.has(e.tagName)) ?? null;
    if (
      top === null ||
      visibilityIgnored(top) ||
      top === element ||
      element.contains(top) ||
      element.parentNode?.contains(top)
    ) {
      hits++;
    } else {
      const tag = top.tagName.toLowerCase();
      covers.set(tag, { n: (covers.get(tag)?.n ?? 0) + 1, value: tag });
      if (inFixedLayer(top, view)) fixedCovers++;
    }
    const first = pickedAt(stack[0] ?? null, x, y);
    const classed = first === null ? undefined : aptyUiOf(first);
    if (classed) {
      // Studio drops a click on its own UI: nothing is picked there (R2-M8).
      dropped++;
      const tag = droppedTag(classed);
      droppedHosts.set(tag, {
        n: (droppedHosts.get(tag)?.n ?? 0) + 1,
        value: tag,
      });
    } else if (first === element) {
      picks++;
    } else if (first !== null) {
      const tag = first.tagName.toLowerCase();
      const relation = relationTo(element, first);
      const key = `${relation} ${tag}`;
      instead.set(key, {
        n: (instead.get(key)?.n ?? 0) + 1,
        value: { tag, relation },
      });
    }
  }
  return {
    hitPoints: hits,
    coveredBy: mostCommon(covers),
    coverFixed: hits < 9 && fixedCovers === 9 - hits,
    pickPoints: picks,
    pickedInstead: picks > 0 ? null : mostCommon(instead),
    droppedPoints: dropped,
    droppedOn: mostCommon(droppedHosts),
  };
}

function createsStackingContext(
  style: CSSStyleDeclaration,
  parent: Element | null,
): boolean {
  const view = parent?.ownerDocument.defaultView;
  const parentDisplay =
    parent && view ? view.getComputedStyle(parent).display : "";
  const zSet = style.zIndex !== "" && style.zIndex !== "auto";
  const set = (value: string | undefined, none: string) =>
    value !== undefined && value !== "" && value !== none;
  return (
    (style.position !== "" && style.position !== "static" && zSet) ||
    style.position === "fixed" ||
    style.position === "sticky" ||
    (/flex|grid/.test(parentDisplay) && zSet) ||
    Number.parseFloat(style.opacity) < 1 ||
    (style.transform !== "" && style.transform !== "none") ||
    (style.filter !== "" && style.filter !== "none") ||
    style.isolation === "isolate" ||
    set(style.clipPath, "none") ||
    set(style.mask, "none") ||
    set(style.mixBlendMode, "normal") ||
    set(style.backdropFilter, "none") ||
    /\b(?:layout|paint|strict|content)\b/.test(style.contain ?? "") ||
    /\b(?:z-index|opacity|transform|filter|isolation|clip-path|mask)\b/.test(
      style.willChange ?? "",
    )
  );
}

/** The z-index the element's outermost stacking context has in the root one, where the picker's highlight paints. */
function rootZIndex(element: Element): number | null {
  const view = element.ownerDocument.defaultView;
  if (!view) return null;
  let z: number | null = null;
  for (const at of composedAncestors(element)) {
    if (at === element.ownerDocument.documentElement) break;
    const style = view.getComputedStyle(at);
    if (!createsStackingContext(style, composedParentElement(at))) continue;
    z = Number.parseInt(style.zIndex, 10) || 0;
  }
  return z;
}

function inTopLayer(element: Element): boolean {
  const doc = element.ownerDocument;
  const full = doc.fullscreenElement;
  if (full && full !== doc.documentElement && full.contains(element))
    return true;
  return composedAncestors(element).some(
    (at) =>
      (at.tagName === "DIALOG" && matchesSafely(at, ":modal")) ||
      matchesSafely(at, ":popover-open"),
  );
}

function reachOf(element: Element, request: CaptureRequest): CaptureReach {
  const ancestors = composedAncestors(element);
  const withCheck = element as Element & {
    checkVisibility?: (options: object) => boolean;
  };
  const z = rootZIndex(element);
  return {
    drawing:
      element.namespaceURI === SVG_NAMESPACE
        ? "svg"
        : element.tagName === "CANVAS"
          ? "canvas"
          : null,
    aptyUi: ancestors.some((at) => at.classList.contains(APTY_UI_CLASS)),
    noInputField:
      request.inputOnly === true && element.closest(INPUT_FIELD) === null,
    cssHidden:
      typeof withCheck.checkVisibility === "function" &&
      !withCheck.checkVisibility({
        checkOpacity: true,
        checkVisibilityCSS: true,
      }),
    ...hitTest(element),
    aboveHighlight: z !== null && z >= PICKER_HIGHLIGHT_Z_INDEX ? z : null,
    topLayer: inTopLayer(element),
  };
}

export function captureFacts(
  element: Element,
  request: CaptureRequest,
): CaptureFacts {
  const config = compileDomConfig(request.schema).desConfig;
  const captured = captureSelector(element, config);
  return {
    positional: captured.facts.positional,
    bareAttribute: hasBareAttribute(captured.path),
    levels: captured.facts.levels,
    sameAsStored:
      request.stored === undefined
        ? null
        : request.stored === captured.selector,
    digitIdSkipped:
      element.id !== "" &&
      /\d{2,}/.test(element.id) &&
      !captured.facts.leafAttributes.includes("id") &&
      uniqueId(element),
    ignoreRemoves: ignoreRemoves(element, request.schema, captured),
    reach: reachOf(element, request),
  };
}
