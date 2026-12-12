/**
 * Capture files for runs taken elsewhere: `new-session` (a second profile
 * or user) and `next-build` (a saved capture re-run after a release). The
 * file is schema-versioned and holds only element records, which are
 * minimised in the frame; a file whose values are not minimised is
 * rejected, so an edited or foreign file cannot bring raw page data in.
 * Errors name the field path, never the input.
 */
import {
  ELEMENT_EVIDENCE_LIMITS,
  type ElementRecord,
  isIdentifierShaped,
} from "@apty/dom-snapshot";
import type { RunType } from "./run-types.js";

export const IMPORTED_RUN_SCHEMA_VERSION = 1;

export const IMPORTED_RUN_LIMITS = {
  maxInputChars: 50_000_000,
  maxStates: 500,
  maxFramesPerState: 64,
} as const;

export type ImportedRunType = Extract<RunType, "new-session" | "next-build">;

export interface ImportedFrame {
  frameKey: string;
  records: ElementRecord[];
}

export interface ImportedState {
  /** `routeIdentity` of the state the frames were captured on. */
  routeKey: string;
  frames: ImportedFrame[];
}

export interface ImportedRun {
  schemaVersion: typeof IMPORTED_RUN_SCHEMA_VERSION;
  runType: ImportedRunType;
  /** ISO 8601. */
  capturedAt: string;
  states: ImportedState[];
}

export type ImportedRunErrorCode =
  | "too-large"
  | "invalid-json"
  | "unsupported-schema"
  | "missing-field"
  | "malformed"
  | "not-minimised"
  | "duplicate-state";

export interface ImportedRunError {
  code: ImportedRunErrorCode;
  message: string;
  /** Where in the file, as field names and indices only. */
  path: string;
}

export type ImportedRunParseResult =
  | { ok: true; value: ImportedRun }
  | { ok: false; error: ImportedRunError };

const IMPORTED_RUN_TYPES: ReadonlySet<string> = new Set([
  "new-session",
  "next-build",
]);
const IMPORTANCE: ReadonlySet<string> = new Set([
  "control",
  "chrome",
  "repeated",
]);
const NAME_QUALITY: ReadonlySet<string> = new Set([
  "good",
  "empty",
  "generic",
  "digits",
]);
const SHADOW: ReadonlySet<string> = new Set(["none", "open"]);
const KEY_PART_FIELDS = [
  "frameKey",
  "tag",
  "role",
  "name",
  "landmark",
  "heading",
  "testAttribute",
] as const;
const SHAPE_TOKEN = /^#h:[0-9a-z]+:(?:digits|hex|guid|url|text|pii)$/;
const ISO_DATE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

type InvalidRun = Error & { importedRunError: ImportedRunError };

function fail(
  code: ImportedRunErrorCode,
  path: string,
  message: string,
): never {
  throw Object.assign(new Error(message), {
    importedRunError: { code, path, message },
  });
}

function isInvalidRun(error: unknown): error is InvalidRun {
  return error instanceof Error && "importedRunError" in error;
}

type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function field(object: Json, name: string, path: string): unknown {
  if (!(name in object)) {
    fail("missing-field", `${path}.${name}`, `Missing field ${path}.${name}.`);
  }
  return object[name];
}

function expectObject(value: unknown, path: string): Json {
  if (!isRecord(value)) fail("malformed", path, `${path} is not an object.`);
  return value;
}

function expectArray(value: unknown, path: string, max?: number): unknown[] {
  if (!Array.isArray(value)) fail("malformed", path, `${path} is not a list.`);
  if (max !== undefined && value.length > max) {
    fail("too-large", path, `${path} has more than ${max} entries.`);
  }
  return value;
}

function expectString(value: unknown, path: string): string {
  if (typeof value !== "string") {
    fail("malformed", path, `${path} is not text.`);
  }
  return value;
}

function expectNullableString(value: unknown, path: string): void {
  if (value !== null) expectString(value, path);
}

function expectBoolean(value: unknown, path: string): void {
  if (typeof value !== "boolean") {
    fail("malformed", path, `${path} is not true or false.`);
  }
}

function expectCount(value: unknown, path: string): void {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    fail("malformed", path, `${path} is not a count.`);
  }
}

function expectOneOf(
  value: unknown,
  allowed: ReadonlySet<string>,
  path: string,
) {
  if (typeof value !== "string" || !allowed.has(value)) {
    fail("malformed", path, `${path} is not one of the known values.`);
  }
}

function expectMinimised(value: string, path: string): void {
  const ok = value
    .split(" ")
    .every(
      (token) =>
        token === "" || isIdentifierShaped(token) || SHAPE_TOKEN.test(token),
    );
  if (!ok) {
    fail(
      "not-minimised",
      path,
      `${path} holds a value that was not minimised in the frame.`,
    );
  }
}

function checkRecord(value: unknown, path: string): void {
  const record = expectObject(value, path);
  const at = (name: string) => field(record, name, path);
  expectString(at("key"), `${path}.key`);
  expectString(at("frameKey"), `${path}.frameKey`);
  for (const [index, key] of expectArray(
    at("hostChainKeys"),
    `${path}.hostChainKeys`,
  ).entries()) {
    expectString(key, `${path}.hostChainKeys[${index}]`);
  }
  const parts = expectObject(at("keyParts"), `${path}.keyParts`);
  for (const name of KEY_PART_FIELDS) {
    expectString(
      field(parts, name, `${path}.keyParts`),
      `${path}.keyParts.${name}`,
    );
  }
  for (const [index, hash] of expectArray(
    field(parts, "hostChain", `${path}.keyParts`),
    `${path}.keyParts.hostChain`,
  ).entries()) {
    expectString(hash, `${path}.keyParts.hostChain[${index}]`);
  }
  expectString(at("tag"), `${path}.tag`);
  expectNullableString(at("type"), `${path}.type`);
  expectNullableString(at("role"), `${path}.role`);

  const attributes = expectArray(
    at("attributes"),
    `${path}.attributes`,
    ELEMENT_EVIDENCE_LIMITS.maxAttributes,
  );
  for (const [index, entry] of attributes.entries()) {
    const attributePath = `${path}.attributes[${index}]`;
    const attribute = expectObject(entry, attributePath);
    expectString(
      field(attribute, "name", attributePath),
      `${attributePath}.name`,
    );
    const attributeValue = expectString(
      field(attribute, "value", attributePath),
      `${attributePath}.value`,
    );
    if (attributeValue.length > ELEMENT_EVIDENCE_LIMITS.maxValueLength) {
      fail(
        "too-large",
        `${attributePath}.value`,
        `${attributePath}.value is too long.`,
      );
    }
    expectMinimised(attributeValue, `${attributePath}.value`);
  }

  const ancestors = expectArray(
    at("ancestors"),
    `${path}.ancestors`,
    ELEMENT_EVIDENCE_LIMITS.maxAncestors,
  );
  for (const [index, entry] of ancestors.entries()) {
    const ancestorPath = `${path}.ancestors[${index}]`;
    const ancestor = expectObject(entry, ancestorPath);
    expectString(field(ancestor, "tag", ancestorPath), `${ancestorPath}.tag`);
    const id = field(ancestor, "id", ancestorPath);
    expectNullableString(id, `${ancestorPath}.id`);
    if (typeof id === "string") expectMinimised(id, `${ancestorPath}.id`);
    expectNullableString(
      field(ancestor, "role", ancestorPath),
      `${ancestorPath}.role`,
    );
    for (const [classIndex, token] of expectArray(
      field(ancestor, "stableClasses", ancestorPath),
      `${ancestorPath}.stableClasses`,
    ).entries()) {
      const tokenPath = `${ancestorPath}.stableClasses[${classIndex}]`;
      expectMinimised(expectString(token, tokenPath), tokenPath);
    }
  }

  const reach = expectObject(at("reach"), `${path}.reach`);
  expectOneOf(
    field(reach, "shadow", `${path}.reach`),
    SHADOW,
    `${path}.reach.shadow`,
  );
  for (const name of ["inert", "ariaHiddenClickable", "inCanvasOverlay"]) {
    expectBoolean(field(reach, name, `${path}.reach`), `${path}.reach.${name}`);
  }
  expectBoolean(at("visible"), `${path}.visible`);
  const hitTest = at("hitTest");
  if (hitTest !== null) {
    const hit = expectObject(hitTest, `${path}.hitTest`);
    expectCount(
      field(hit, "points", `${path}.hitTest`),
      `${path}.hitTest.points`,
    );
    expectCount(
      field(hit, "reached", `${path}.hitTest`),
      `${path}.hitTest.reached`,
    );
  }
  expectOneOf(at("importance"), IMPORTANCE, `${path}.importance`);
  const group = expectObject(at("group"), `${path}.group`);
  expectString(field(group, "id", `${path}.group`), `${path}.group.id`);
  expectCount(field(group, "size", `${path}.group`), `${path}.group.size`);
  expectCount(
    field(group, "ordinal", `${path}.group`),
    `${path}.group.ordinal`,
  );
  const name = expectObject(at("accessibleName"), `${path}.accessibleName`);
  expectOneOf(
    field(name, "quality", `${path}.accessibleName`),
    NAME_QUALITY,
    `${path}.accessibleName.quality`,
  );
  expectString(
    field(name, "hash", `${path}.accessibleName`),
    `${path}.accessibleName.hash`,
  );
}

function checkRun(value: unknown): ImportedRun {
  const run = expectObject(value, "run");
  const version = field(run, "schemaVersion", "run");
  if (version !== IMPORTED_RUN_SCHEMA_VERSION) {
    fail(
      "unsupported-schema",
      "run.schemaVersion",
      `This file uses capture schema ${typeof version === "number" ? version : "(unknown)"}; this version of the Agent reads schema ${IMPORTED_RUN_SCHEMA_VERSION}.`,
    );
  }
  expectOneOf(field(run, "runType", "run"), IMPORTED_RUN_TYPES, "run.runType");
  const capturedAt = expectString(
    field(run, "capturedAt", "run"),
    "run.capturedAt",
  );
  if (!ISO_DATE.test(capturedAt) || Number.isNaN(Date.parse(capturedAt))) {
    fail(
      "malformed",
      "run.capturedAt",
      "run.capturedAt is not an ISO 8601 time.",
    );
  }
  const states = expectArray(
    field(run, "states", "run"),
    "run.states",
    IMPORTED_RUN_LIMITS.maxStates,
  );
  const routeKeys = new Set<string>();
  for (const [stateIndex, entry] of states.entries()) {
    const statePath = `run.states[${stateIndex}]`;
    const state = expectObject(entry, statePath);
    const routeKey = expectString(
      field(state, "routeKey", statePath),
      `${statePath}.routeKey`,
    );
    if (routeKeys.has(routeKey)) {
      fail(
        "duplicate-state",
        `${statePath}.routeKey`,
        `${statePath} repeats an earlier state.`,
      );
    }
    routeKeys.add(routeKey);
    const frames = expectArray(
      field(state, "frames", statePath),
      `${statePath}.frames`,
      IMPORTED_RUN_LIMITS.maxFramesPerState,
    );
    for (const [frameIndex, frameEntry] of frames.entries()) {
      const framePath = `${statePath}.frames[${frameIndex}]`;
      const frame = expectObject(frameEntry, framePath);
      expectString(
        field(frame, "frameKey", framePath),
        `${framePath}.frameKey`,
      );
      const records = expectArray(
        field(frame, "records", framePath),
        `${framePath}.records`,
        ELEMENT_EVIDENCE_LIMITS.maxElements,
      );
      for (const [recordIndex, record] of records.entries()) {
        checkRecord(record, `${framePath}.records[${recordIndex}]`);
      }
    }
  }
  return run as unknown as ImportedRun;
}

/** Validate a capture file, given as its text or as parsed JSON. */
export function parseImportedRun(input: unknown): ImportedRunParseResult {
  let value = input;
  if (typeof input === "string") {
    if (input.length > IMPORTED_RUN_LIMITS.maxInputChars) {
      return {
        ok: false,
        error: {
          code: "too-large",
          path: "run",
          message: "The capture file is too large.",
        },
      };
    }
    try {
      value = JSON.parse(input);
    } catch {
      return {
        ok: false,
        error: {
          code: "invalid-json",
          path: "run",
          message: "The capture file is not valid JSON.",
        },
      };
    }
  }
  try {
    return { ok: true, value: checkRun(value) };
  } catch (error) {
    if (isInvalidRun(error))
      return { ok: false, error: error.importedRunError };
    throw error;
  }
}

export interface ImportedStateMatch {
  matched: Array<{ routeKey: string; state: ImportedState }>;
  /** States in the file that no known state has. */
  unmatched: ImportedState[];
  /** Known states the file does not cover. */
  missing: string[];
}

/** Pair the file's states with the audit's states by route key, in the audit's order. */
export function matchImportedStates(
  imported: ImportedRun,
  knownRouteKeys: readonly string[],
): ImportedStateMatch {
  const byKey = new Map(
    imported.states.map((state) => [state.routeKey, state]),
  );
  const known = new Set(knownRouteKeys);
  const matched: ImportedStateMatch["matched"] = [];
  const missing: string[] = [];
  for (const routeKey of known) {
    const state = byKey.get(routeKey);
    if (state) matched.push({ routeKey, state });
    else missing.push(routeKey);
  }
  return {
    matched,
    unmatched: imported.states.filter((state) => !known.has(state.routeKey)),
    missing,
  };
}
