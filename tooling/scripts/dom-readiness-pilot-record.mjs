#!/usr/bin/env node
/**
 * The DOM Readiness pilot record (DR1 K4, D-DR11): one JSON file per pilot
 * application, assembled from what the extension exports plus what only
 * the SE can say.
 *
 *   readiness          the validation bundle's `readiness` (DOM Health →
 *                      Export validation bundle), copied as exported
 *   domConfig, drift   DOM Config → "Download pilot evidence", after the
 *                      verify sweep and again after "Check for drift"
 *   application        a pseudonymous label and the framework family
 *   gateConfirmations  the SE's check of every triggered gate
 *   outcomes           K3 counts for the releases before and after the import
 *
 * Shape (schema `apty-dom-readiness-pilot-record/1`):
 *
 *   {
 *     schema, application: { label, frameworkFamily },
 *     readiness: { available: true, scoreModel: "dr1", quickScan: false,
 *                  baseline: { score, grade, gates }, configured: {...}, ... },
 *     gateConfirmations: [{ gate: "G1", verdict: "true-positive" |
 *                           "false-positive" | null, note }],
 *     domConfig: { verification, rules: [{ id, kind, status, exported,
 *                  rescued, harmed, states }] } | null,
 *     drift: { breaking, states: [{ stateKey, status, reason, checked,
 *              absent, notCheckable, breaking: [{ tag, role, selector,
 *              verdict }] }] } | null,
 *     outcomes: { before: Outcome | null, after: Outcome | null }
 *   }
 *   Outcome = { releaseId, stepsPlayed, stepsBroken }: distinct guide steps
 *   played at least once in the release, and those of them with at least
 *   one STEP_BROKEN or element-not-found event.
 *
 * No raw page data: state keys are hashes, drift selectors must be
 * identifier-shaped (the rule `driftBaseline` keeps them by), and a record
 * holding a URL, an email or a phone number anywhere is refused.
 *
 * Usage:
 *   node tooling/scripts/dom-readiness-pilot-record.mjs <record.json>
 *     [--label <app-label>] [--family <framework>]
 *     [--bundle <validation-bundle.json>] [--evidence <pilot-evidence.json>]...
 *
 * Creates the record, or refreshes an existing one: the bundle replaces
 * `readiness`, each evidence file replaces the halves it carries, and what
 * the SE wrote (gate verdicts, notes, outcomes) is kept.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

export const PILOT_RECORD_SCHEMA = "apty-dom-readiness-pilot-record/1";
export const PILOT_EVIDENCE_SCHEMA = "apty-dom-readiness-pilot-evidence/1";
export const VALIDATION_BUNDLE_SCHEMA = "apty-dom-health-validation/1";

const CORPUS_INDEX = new URL(
  "../e2e/fixtures/dom-readiness/index.json",
  import.meta.url,
);

/** The framework families of the calibration corpus: one row each in dom-readiness-calibration.md. */
export const FRAMEWORK_FAMILIES = JSON.parse(
  readFileSync(CORPUS_INDEX, "utf8"),
).frameworks.map((entry) => entry.framework);

const GATES = ["G1", "G2", "G3", "G4", "G5"];
const GATE_STATUSES = ["triggered", "clear", "unverified"];
const GATE_VERDICTS = ["true-positive", "false-positive", null];
const RULE_KINDS = ["rule", "partial-selector"];
const RULE_STATUSES = ["accepted", "review", "rejected", "not-verified"];
const DRIFT_STATUSES = ["checked", "not-checkable", "failed"];
// Mirrors pilot-evidence.ts: drift's own codes, the sweep's reach codes, or "error".
const DRIFT_REASONS = [
  "url",
  "selectors",
  "frame-not-found",
  "no-path",
  "needs-se-steps",
  "click-path-failed",
  "state-not-confirmed",
  "path-needs-typing",
  "path-unsafe-step",
  "path-start-unknown",
  "error",
  null,
];
const BREAK_VERDICTS = [
  "AMBIGUOUS",
  "WRONG_TARGET",
  "NOT_RESOLVED",
  "HOST_NOT_RESOLVED",
];

const LABEL = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RELEASE_ID = /^[A-Za-z0-9._-]{1,40}$/;
/** `fnv1a` in hex: what `pilotStateHash` and the rule ids are built from. */
const HASH = /^[0-9a-f]{1,8}$/;
const RULE_ID = /^[rp]-[0-9a-f]{1,8}$/;
const SHAPE_TOKEN = /^#h:[0-9a-z]+:[a-z]+$/;

// Mirrors @apty/dom-snapshot `isIdentifierShaped` and `piiShapeOf`, and
// dom-verify `selectorValues`: this script runs before the packages are built.
const IDENTIFIER = /^[A-Za-z0-9_:.\-[\]]{1,120}$/;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LONG_HEX = /^[0-9a-f]{16,}$/i;
const URL_START = /^(?:[a-z][a-z0-9+.-]*:|\/|\.\.?\/|#|\?)/i;
const EMAIL_SHAPE = /[^\s@<>"'`]@[^\s@<>"'`]+\.[a-z]{2,}/i;
const PHONE_SHAPE =
  /(?<!\d)(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]\d{4}(?!\d)/;
const LONG_DIGIT_RUN = /\d{5,}/;
const QUOTED = /"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g;
const ID_OR_CLASS = /[#.]((?:[^\s#.[\]:>+~,()"'\\]|\\.)+)/g;
/** A URL anywhere in a string: a scheme with `//`, a `www.` host, or an inline-content scheme. */
const URL_ANYWHERE =
  /[a-z][a-z0-9+.-]*:\/\/|\bwww\.|\b(?:mailto|javascript|data|file):/i;

function piiShapeOf(value) {
  if (value.includes("@") && EMAIL_SHAPE.test(value)) return "email";
  if (PHONE_SHAPE.test(value)) return "phone";
  if (LONG_DIGIT_RUN.test(value)) return "digits";
  return null;
}

export function isIdentifierShaped(value) {
  return (
    IDENTIFIER.test(value) &&
    !URL_START.test(value) &&
    piiShapeOf(value) === null &&
    !GUID.test(value) &&
    !LONG_HEX.test(value)
  );
}

function selectorValues(selector) {
  const values = [];
  const cssUnescape = (value) => value.replace(/\\(.)/g, "$1");
  const unquoted = selector.replace(QUOTED, (_match, double, single) => {
    values.push(cssUnescape(double ?? single ?? ""));
    return '""';
  });
  for (const match of unquoted.matchAll(ID_OR_CLASS)) {
    values.push(cssUnescape(match[1]));
  }
  return values.filter((value) => value !== "");
}

/** A drift selector as `driftBaseline` keeps it: every value identifier-shaped, or a shape token. */
export function isMinimisedSelector(selector) {
  return (
    SHAPE_TOKEN.test(selector) ||
    selectorValues(selector).every(isIdentifierShaped)
  );
}

/** Where a string carries page data a pilot record must not: a URL, an email or a phone number. */
export function rawDataIn(value) {
  if (URL_ANYWHERE.test(value)) return "a URL";
  const pii = piiShapeOf(value);
  return pii === "email" || pii === "phone" ? `an ${pii} shape` : null;
}

function* strings(value, path) {
  if (typeof value === "string") yield [path, value];
  else if (Array.isArray(value)) {
    for (const [i, child] of value.entries()) {
      yield* strings(child, `${path}[${i}]`);
    }
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      yield* strings(child, path ? `${path}.${key}` : key);
    }
  }
}

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const isCount = (value) => Number.isInteger(value) && value >= 0;
const show = (value) => JSON.stringify(value);

/** The gates DOM Health shows as triggered: the Configured result's, else the Baseline's. */
export function triggeredGates(readiness) {
  const shown = readiness?.configured ?? readiness?.baseline;
  return (shown?.gates ?? [])
    .filter((gate) => gate.status === "triggered")
    .map((gate) => gate.id);
}

function checkReadiness(readiness, errors) {
  if (!isObject(readiness)) {
    errors.push("readiness: missing; add the validation bundle (--bundle)");
    return;
  }
  if (readiness.available !== true) {
    errors.push("readiness.available: DOM Readiness did not run on this page");
  }
  if (readiness.scoreModel !== "dr1") {
    errors.push(
      `readiness.scoreModel: ${show(readiness.scoreModel)}, must be "dr1" (turn domReadinessV2 on for the pilot org)`,
    );
  }
  if (readiness.quickScan !== false) {
    errors.push(
      "readiness.quickScan: a Quick scan has no grade; run DOM Health with the reload",
    );
  }
  for (const side of ["baseline", "configured"]) {
    const score = readiness[side];
    if (!isObject(score)) {
      errors.push(
        side === "configured"
          ? `readiness.configured: missing; run DOM Health with "Use DOM Config's proposal" after the verify sweep`
          : "readiness.baseline: missing",
      );
      continue;
    }
    if (score.score !== null && typeof score.score !== "number") {
      errors.push(`readiness.${side}.score: must be a number or null`);
    }
    if (!Array.isArray(score.gates)) {
      errors.push(`readiness.${side}.gates: must be a list`);
      continue;
    }
    for (const [i, gate] of score.gates.entries()) {
      if (!GATES.includes(gate?.id) || !GATE_STATUSES.includes(gate?.status)) {
        errors.push(
          `readiness.${side}.gates[${i}]: needs an id G1–G5 and a status (${GATE_STATUSES.join(", ")})`,
        );
      }
    }
  }
}

function checkGateConfirmations(record, errors) {
  const confirmations = record.gateConfirmations;
  if (!Array.isArray(confirmations)) {
    errors.push(
      "gateConfirmations: must be a list (empty when no gate triggered)",
    );
    return;
  }
  const triggered = triggeredGates(record.readiness);
  const seen = new Set();
  for (const [i, entry] of confirmations.entries()) {
    const at = `gateConfirmations[${i}]`;
    if (!GATES.includes(entry?.gate)) {
      errors.push(`${at}.gate: must be one of ${GATES.join(", ")}`);
      continue;
    }
    if (seen.has(entry.gate))
      errors.push(`${at}: ${entry.gate} is listed twice`);
    seen.add(entry.gate);
    if (!triggered.includes(entry.gate)) {
      errors.push(
        `${at}: ${entry.gate} is not triggered in the readiness result`,
      );
    }
    if (!GATE_VERDICTS.includes(entry.verdict)) {
      errors.push(
        `${at}.verdict: must be "true-positive", "false-positive", or null while not checked`,
      );
    }
    if (typeof entry.note !== "string") {
      errors.push(`${at}.note: must be a string`);
    } else if (entry.verdict === "false-positive" && !entry.note.trim()) {
      errors.push(`${at}.note: say why ${entry.gate} is a false positive`);
    }
    if (typeof entry.note === "string" && LONG_DIGIT_RUN.test(entry.note)) {
      errors.push(`${at}.note: holds a run of 5+ digits (a record number?)`);
    }
  }
}

function checkDomConfig(domConfig, errors) {
  if (domConfig === null) return;
  if (!isObject(domConfig) || !isObject(domConfig.verification)) {
    errors.push(
      "domConfig: must be the domConfig of DOM Config's pilot evidence, or null",
    );
    return;
  }
  if (!Array.isArray(domConfig.rules)) {
    errors.push("domConfig.rules: must be a list");
    return;
  }
  for (const [i, rule] of domConfig.rules.entries()) {
    const at = `domConfig.rules[${i}]`;
    if (!RULE_ID.test(rule?.id ?? ""))
      errors.push(`${at}.id: not a DOM Config rule id`);
    if (!RULE_KINDS.includes(rule?.kind)) errors.push(`${at}.kind: unknown`);
    if (!RULE_STATUSES.includes(rule?.status))
      errors.push(`${at}.status: unknown`);
    if (typeof rule?.exported !== "boolean") {
      errors.push(`${at}.exported: must be true or false`);
    }
    if (!isCount(rule?.rescued) || !isCount(rule?.harmed)) {
      errors.push(`${at}: rescued and harmed must be counts`);
    }
    if (
      !Array.isArray(rule?.states) ||
      !rule.states.every((s) => HASH.test(s))
    ) {
      errors.push(
        `${at}.states: must be state hashes, not state names or URLs`,
      );
    }
  }
}

function checkDrift(drift, errors) {
  if (drift === null) return;
  if (!isObject(drift) || !Array.isArray(drift.states)) {
    errors.push(
      "drift: must be the drift of DOM Config's pilot evidence, or null",
    );
    return;
  }
  let breaks = 0;
  for (const [i, state] of drift.states.entries()) {
    const at = `drift.states[${i}]`;
    if (!HASH.test(state?.stateKey ?? "")) {
      errors.push(
        `${at}.stateKey: must be a state hash, not a state name or URL`,
      );
    }
    if (!DRIFT_STATUSES.includes(state?.status))
      errors.push(`${at}.status: unknown`);
    if (!DRIFT_REASONS.includes(state?.reason ?? null)) {
      errors.push(`${at}.reason: unknown`);
    }
    if (![state?.checked, state?.absent, state?.notCheckable].every(isCount)) {
      errors.push(`${at}: checked, absent and notCheckable must be counts`);
    }
    if (!Array.isArray(state?.breaking)) {
      errors.push(`${at}.breaking: must be a list`);
      continue;
    }
    breaks += state.breaking.length;
    for (const [j, item] of state.breaking.entries()) {
      const where = `${at}.breaking[${j}]`;
      if (!BREAK_VERDICTS.includes(item?.verdict)) {
        errors.push(`${where}.verdict: unknown`);
      }
      for (const field of ["tag", "role"]) {
        const value = item?.[field];
        if (
          typeof value !== "string" ||
          (value && !isIdentifierShaped(value))
        ) {
          errors.push(`${where}.${field}: must be identifier-shaped`);
        }
      }
      const selector = item?.selector;
      if (
        selector !== null &&
        (typeof selector !== "string" || !isMinimisedSelector(selector))
      ) {
        errors.push(
          `${where}.selector: not minimised (a value in it is not identifier-shaped); use the selector DOM Config exported`,
        );
      }
    }
  }
  if (drift.breaking !== breaks) {
    errors.push(
      `drift.breaking: ${show(drift.breaking)} but the states list ${breaks}`,
    );
  }
}

function checkOutcomes(outcomes, errors) {
  if (!isObject(outcomes)) {
    errors.push(
      'outcomes: must be { "before": ..., "after": ... } (null until known)',
    );
    return;
  }
  for (const side of ["before", "after"]) {
    const outcome = outcomes[side];
    if (outcome === null || outcome === undefined) continue;
    const at = `outcomes.${side}`;
    if (!isObject(outcome)) {
      errors.push(`${at}: must be an object or null`);
      continue;
    }
    if (!RELEASE_ID.test(outcome.releaseId ?? "")) {
      errors.push(
        `${at}.releaseId: a release name or date, letters, digits, . _ - only`,
      );
    }
    if (!isCount(outcome.stepsPlayed) || !isCount(outcome.stepsBroken)) {
      errors.push(`${at}: stepsPlayed and stepsBroken must be counts`);
    } else if (outcome.stepsBroken > outcome.stepsPlayed) {
      errors.push(`${at}.stepsBroken: more than stepsPlayed`);
    }
  }
}

/** Every problem with a record, each naming the field; empty when it is valid. */
export function validateRecord(record) {
  if (!isObject(record)) return ["not a JSON object"];
  if (record.schema !== PILOT_RECORD_SCHEMA) {
    return [
      `schema: ${show(record.schema)}, expected "${PILOT_RECORD_SCHEMA}"`,
    ];
  }
  const errors = [];
  for (const [path, value] of strings(record, "")) {
    const found = rawDataIn(value);
    if (found)
      errors.push(`${path}: holds ${found}; a pilot record keeps no page data`);
  }
  const app = record.application;
  if (!isObject(app)) {
    errors.push("application: missing");
  } else {
    if (
      typeof app.label !== "string" ||
      !LABEL.test(app.label) ||
      app.label.length > 40
    ) {
      errors.push(
        "application.label: a short pseudonymous label (lowercase letters, digits, dashes), not the client's name",
      );
    }
    if (!FRAMEWORK_FAMILIES.includes(app.frameworkFamily)) {
      errors.push(
        `application.frameworkFamily: ${show(app.frameworkFamily)}, must be one of ${FRAMEWORK_FAMILIES.join(", ")}`,
      );
    }
  }
  checkReadiness(record.readiness, errors);
  checkGateConfirmations(record, errors);
  checkDomConfig(record.domConfig, errors);
  checkDrift(record.drift, errors);
  checkOutcomes(record.outcomes, errors);
  return errors;
}

/** The readiness a validation bundle carries: the application crawl's when there is one, else the page's. */
export function readinessOfBundle(bundle) {
  if (!isObject(bundle) || bundle.schema !== VALIDATION_BUNDLE_SCHEMA) {
    throw new Error(
      `not a validation bundle (schema "${VALIDATION_BUNDLE_SCHEMA}")`,
    );
  }
  const readiness = bundle.application?.readiness ?? bundle.page?.readiness;
  if (!readiness) {
    throw new Error(
      "the bundle has no DOM Readiness result: run DOM Health with domReadinessV2 on",
    );
  }
  return readiness;
}

/**
 * The record with the inputs applied. The SE's gate verdicts are kept for
 * gates still triggered; a newly triggered gate gets an unchecked entry.
 */
export function mergeRecord(
  existing,
  { label, family, bundle, evidence = [] },
) {
  const record = existing ?? {
    schema: PILOT_RECORD_SCHEMA,
    application: { label: null, frameworkFamily: null },
    readiness: null,
    gateConfirmations: [],
    domConfig: null,
    drift: null,
    outcomes: { before: null, after: null },
  };
  const next = structuredClone(record);
  if (label) next.application.label = label;
  if (family) next.application.frameworkFamily = family;
  const dropped = [];
  if (bundle) {
    next.readiness = readinessOfBundle(bundle);
    const triggered = triggeredGates(next.readiness);
    const kept = new Map(
      (next.gateConfirmations ?? []).map((entry) => [entry.gate, entry]),
    );
    for (const gate of kept.keys()) {
      if (!triggered.includes(gate)) dropped.push(gate);
    }
    next.gateConfirmations = triggered.map(
      (gate) => kept.get(gate) ?? { gate, verdict: null, note: "" },
    );
  }
  for (const file of evidence) {
    if (!isObject(file) || file.schema !== PILOT_EVIDENCE_SCHEMA) {
      throw new Error(
        `not DOM Config pilot evidence (schema "${PILOT_EVIDENCE_SCHEMA}")`,
      );
    }
    if (file.domConfig) next.domConfig = file.domConfig;
    if (file.drift) next.drift = file.drift;
  }
  return { record: next, dropped };
}

/** What the record still lacks before D-DR11 can be decided for it. */
export function missingParts(record) {
  const missing = record.gateConfirmations
    .filter((entry) => entry.verdict === null)
    .map((entry) => `the SE's verdict on gate ${entry.gate}`);
  if (!record.domConfig)
    missing.push("DOM Config pilot evidence after the verify sweep");
  if (!record.drift)
    missing.push("DOM Config pilot evidence after Check for drift");
  if (!record.outcomes.after)
    missing.push("outcomes.after (K3 counts for the next release)");
  return missing;
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      label: { type: "string" },
      family: { type: "string" },
      bundle: { type: "string" },
      evidence: { type: "string", multiple: true },
    },
  });
  const out = positionals[0];
  if (!out) {
    console.error(
      "usage: dom-readiness-pilot-record.mjs <record.json> [--label <app>] [--family <framework>] [--bundle <bundle.json>] [--evidence <pilot-evidence.json>]...",
    );
    process.exit(2);
  }
  let merged;
  try {
    merged = mergeRecord(existsSync(out) ? readJson(out) : null, {
      label: values.label,
      family: values.family,
      bundle: values.bundle ? readJson(values.bundle) : null,
      evidence: (values.evidence ?? []).map(readJson),
    });
  } catch (error) {
    console.error(`✗ ${error.message}`);
    process.exit(1);
  }
  const errors = validateRecord(merged.record);
  if (errors.length) {
    console.error(`✗ ${out} not written:`);
    for (const error of errors) console.error(`  - ${error}`);
    process.exit(1);
  }
  writeFileSync(out, `${JSON.stringify(merged.record, null, 2)}\n`);
  console.log(`✓ ${out}`);
  for (const gate of merged.dropped) {
    console.log(`  ${gate} no longer triggers; its confirmation was removed`);
  }
  for (const part of missingParts(merged.record))
    console.log(`  still to add: ${part}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
