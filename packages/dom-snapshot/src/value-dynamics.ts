/**
 * One definition of a "dynamic" attribute value, shared by DOM Config and
 * DOM Health (design, section 5.1, row 6).
 *
 * Two different questions live here and must not be mixed up:
 *
 * - `predictedDynamicKind` is this repository's prediction from shape
 *   alone. It never outranks observed evidence: a value seen unchanged in
 *   independent runs stays stable whatever its shape.
 * - `aptyIsValueDynamic` is the 5.x player's own heuristic, kept verbatim
 *   so a simulation of 5.x recovery decides exactly what 5.x decides.
 *
 * Each shape is tagged `counter` (renumbered per render or session, the
 * same within one build) or `build-hash` (the same until the next deploy):
 * two reloads of one build can prove a counter unstable but never a build
 * hash.
 */

export type DynamicShapeTag = "counter" | "build-hash";

export type PredictedDynamicKind =
  | "framework-counter"
  | "build-hash"
  | "record"
  | "session"
  | "version";

/**
 * - `measured`: seen in a real customer export or a redacted fixture
 *   taken from one.
 * - `repository`: how this repository itself already identifies it.
 * - `unverified`: from general knowledge of the framework.
 */
export type ShapeEvidence = "measured" | "repository" | "unverified";

export interface DynamicShape {
  id: string;
  pattern: RegExp;
  /** Angular and Vue put the generated part in the attribute's name, not its value. */
  target: "value" | "name";
  kind: "framework-counter" | "build-hash";
  tag: DynamicShapeTag;
  source: string;
  evidence: ShapeEvidence;
}

function counter(
  id: string,
  pattern: RegExp,
  source: string,
  evidence: ShapeEvidence,
): DynamicShape {
  return {
    id,
    pattern,
    target: "value",
    kind: "framework-counter",
    tag: "counter",
    source,
    evidence,
  };
}

function buildHash(
  id: string,
  pattern: RegExp,
  source: string,
  evidence: ShapeEvidence,
  target: DynamicShape["target"] = "value",
): DynamicShape {
  return {
    id,
    pattern,
    target,
    kind: "build-hash",
    tag: "build-hash",
    source,
    evidence,
  };
}

export const DYNAMIC_SHAPES: readonly DynamicShape[] = [
  counter(
    "jsf-idt",
    /(?:^|:)j_idt\d+(?:$|:)/,
    "JSF / PrimeFaces generated component ids",
    "unverified",
  ),
  counter(
    "angular-material",
    /^mat-[a-z-]+-\d+(?:-[a-z-]+)?$/,
    "Angular Material per-instance ids (mat-input-0, mat-mdc-checkbox-1-input)",
    "unverified",
  ),
  counter("jquery-ui", /^ui-id-\d+$/, "jQuery UI uniqueId()", "unverified"),
  counter("gwt", /^gwt-uid-\d+$/, "GWT DOM.createUniqueId()", "unverified"),
  counter("gxt", /^x-auto-\d+$/, "Sencha GXT auto ids", "unverified"),
  counter(
    "extjs",
    /^ext-gen\d+$/,
    "Ext JS generated element ids",
    "unverified",
  ),
  counter("ember", /^ember\d+$/, "Ember view guids", "unverified"),
  counter(
    "react-use-id",
    /^:[rR][0-9a-zA-Z]+:$/,
    "React 18 useId (`:r1:`, server-rendered `:R2a6:`)",
    "unverified",
  ),
  counter(
    "react-19-use-id",
    /^«[rR][0-9a-zA-Z]+»$/,
    "React 19 useId",
    "unverified",
  ),
  counter(
    "radix",
    /^radix-:[rR][0-9a-zA-Z]+:/,
    "Radix UI ids built on React useId",
    "unverified",
  ),
  counter(
    "headlessui",
    /^headlessui-[a-z-]+-(?::[rR][0-9a-zA-Z]+:|\d+)$/,
    "Headless UI ids (v1 numeric, v2 on React useId)",
    "unverified",
  ),
  counter(
    "react-aria",
    /^react-aria\d+(?:-|$)/,
    "athenaOne export: react-aria6837631407-:r0:",
    "measured",
  ),
  buildHash(
    "emotion",
    /^css-(?=[a-z]*\d)[a-z0-9]{5,}(?:-[A-Za-z0-9_]+)?$/,
    "Emotion class names; a digit is required so a word like css-button is not a hash",
    "unverified",
  ),
  buildHash(
    "emotion-athena",
    /^fe-c-[a-z0-9]+(?:-|$)/,
    "athenaOne Forge export (Emotion key fe-c): fe-c-1mkvw8y",
    "measured",
  ),
  buildHash(
    "styled-components",
    /^sc-(?=[a-z]*[A-Z])(?=[A-Z]*[a-z])[A-Za-z]{5,}$/,
    "styled-components v5 component ids; mixed case required so sc-header is not one",
    "unverified",
  ),
  buildHash("jss", /^jss\d+$/, "JSS generated class names", "unverified"),
  buildHash(
    "mui-make-styles",
    /^makeStyles-[a-zA-Z]+-\d+$/,
    "Material UI v4 makeStyles class names",
    "unverified",
  ),
  buildHash(
    "svelte",
    /^svelte-(?=[a-z]*\d)[a-z0-9]{6,}$/,
    "Svelte scoped-style classes; a digit is required so svelte-select is not one",
    "unverified",
  ),
  buildHash(
    "astro",
    /^astro-(?=[A-Za-z]*\d)[A-Za-z0-9]{6,}$/,
    "Astro scoped-style classes",
    "unverified",
  ),
  buildHash(
    "angular-animation",
    /^ng-tns-c\d+-\d+$/,
    "Infor LN export: ng-tns-c349936244-0",
    "measured",
  ),
  buildHash(
    "angular-emulated-encapsulation",
    /^_ng(?:content|host)-[a-z0-9]+-c\d+$/,
    "Infor portal fixture (fixtures/erp/infor-portal-workspace.html): _ngcontent-ng-c2000688275",
    "measured",
    "name",
  ),
  buildHash(
    "vue-scoped",
    /^data-v-[0-9a-f]{8}$/,
    "Vue scoped-style attributes",
    "unverified",
    "name",
  ),
];

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const HEX_RUN =
  /(?<![0-9a-z])(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{8,}(?![0-9a-z])/gi;
const DIGIT_RUN = /\d+/g;

/**
 * The value's skeleton: UUIDs become `{uuid}`, hex runs of 8+ that mix
 * digits and letters `{hex}`, and digit runs `#`. Values with one skeleton
 * differ only in generated parts.
 */
export function shapeOf(value: string): string {
  return value
    .replace(UUID, "{uuid}")
    .replace(HEX_RUN, "{hex}")
    .replace(DIGIT_RUN, "#");
}

/** The shape-table entry the attribute matches, by its name or, for `class`, by any one token. */
export function matchDynamicShape(
  name: string,
  value: string,
): DynamicShape | null {
  const candidates =
    name === "class" ? value.trim().split(/\s+/).filter(Boolean) : [value];
  for (const shape of DYNAMIC_SHAPES) {
    if (shape.target === "name") {
      if (shape.pattern.test(name)) return shape;
    } else if (candidates.some((candidate) => shape.pattern.test(candidate))) {
      return shape;
    }
  }
  return null;
}

const SESSION_NAME =
  /(?:^|[-_:])(?:nonce|csrf|xsrf|session(?:[-_]?id)?|sid)(?:$|[-_:])/i;
const SESSION_PARAM =
  /[;?&](?:jsessionid|sessionid|session_id|sid|csrf|_csrf|xsrf|token)=/i;
const VERSION_PARAM = /[?&](?:v|ver|version|build|rev)=[\w.-]+/i;
const SEMVER = /(?<![\d.])v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?![\d.])/;
const GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const ISO_TIMESTAMP = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;
const LONG_DIGITS = /\d{5,}/;
const HEX_ID = /(?<![0-9a-z])[0-9a-f]{16,}(?![0-9a-z])/i;
/** A port is configuration, not a record number. */
const URL_PORT = /^([a-z][a-z0-9+.-]*:\/\/[^/:?#]+):\d+/i;

function isRecordShaped(value: string): boolean {
  return (
    GUID.test(value) ||
    ISO_TIMESTAMP.test(value) ||
    LONG_DIGITS.test(value.replace(URL_PORT, "$1")) ||
    HEX_ID.test(value)
  );
}

/**
 * Why the attribute is expected to change, predicted from shape alone:
 * a framework counter or build hash from the shape table, a session
 * token, a version or cache-buster, or a record identifier (GUID, ISO
 * time, 5+ digits, 16+ hex). Null for a value with none of these shapes.
 */
export function predictedDynamicKind(
  name: string,
  value: string,
): PredictedDynamicKind | null {
  const shape = matchDynamicShape(name, value);
  if (shape) return shape.kind;
  if (SESSION_NAME.test(name) || SESSION_PARAM.test(value)) return "session";
  if (VERSION_PARAM.test(value) || SEMVER.test(value)) return "version";
  if (isRecordShaped(value)) return "record";
  return null;
}

const dynamicDigitsCoef = 0.5;

/**
 * 5.x `isValueDynamic` (apty-dap `element-identification/src/strategies.ts:123-139`
 * at 1461e102), verbatim: a bare digit string, any run of three digits, or
 * more than half digits by count. Only for simulating 5.x recovery.
 */
export const aptyIsValueDynamic = (value: string): boolean => {
  if (value.length === 0) {
    return false;
  }

  if (/^\d+$/.test(value) || /\d{3}/.test(value)) {
    return true;
  }

  let numDigits = 0;
  for (const c of value) {
    if (c >= "0" && c <= "9") {
      numDigits++;
    }
  }
  return numDigits / value.length > dynamicDigitsCoef;
};
