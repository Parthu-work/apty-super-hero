#!/usr/bin/env node
/**
 * Decides the DOM Readiness pilot (DR1 K4) from its records: reads every
 * `*.json` pilot record in a directory (see dom-readiness-pilot-record.mjs),
 * validates each, and evaluates D-DR11 exactly as recorded in
 * docs/tasks/dom-readiness/decisions.md.
 *
 * Exit code: 0 when coverage and all three criteria pass; 1 when any
 * criterion fails; 2 when the evidence is insufficient (too few
 * applications or families, an invalid record, or a criterion pending).
 *
 * Criterion 2 attributes a drift break to the exported accepted rules that
 * changed a selection in the same state: the verify sweep does not keep
 * which rule shaped which element, so the check errs towards failing.
 *
 * Usage: node tooling/scripts/dom-readiness-pilot-report.mjs <records-dir> [--json]
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import {
  triggeredGates,
  validateRecord,
} from "./dom-readiness-pilot-record.mjs";

/** D-DR11 (docs/tasks/dom-readiness/decisions.md), status Proposed. The only place these values live. */
export const D_DR11 = Object.freeze({
  minApplications: 3,
  minFrameworkFamilies: 2,
  /** Criterion 3 applies to applications whose Configured score is at least this. */
  stableConfiguredScore: 80,
  /** Criterion 3: broken steps / steps played in the release after the import, at most. */
  maxBrokenStepRate: 0.05,
});

const PASS = "pass";
const FAIL = "fail";
const PENDING = "pending";

function worst(statuses) {
  if (statuses.includes(FAIL)) return FAIL;
  if (statuses.includes(PENDING)) return PENDING;
  return PASS;
}

function gateCriterion(record) {
  const confirmations = new Map(
    record.gateConfirmations.map((entry) => [entry.gate, entry]),
  );
  const findings = triggeredGates(record.readiness).map((gate) => {
    const entry = confirmations.get(gate);
    if (entry?.verdict === "false-positive") {
      return { status: FAIL, gate, note: entry.note };
    }
    if (entry?.verdict === "true-positive") return { status: PASS, gate };
    return { status: PENDING, gate, note: "not checked by the SE yet" };
  });
  return { status: worst(findings.map((f) => f.status)), findings };
}

function driftCriterion(record) {
  if (!record.drift) {
    return {
      status: PENDING,
      reason: "no drift check after the next release yet",
      findings: [],
    };
  }
  if (!record.domConfig) {
    return {
      status: PENDING,
      reason: "no DOM Config evidence to name the accepted rules",
      findings: [],
    };
  }
  if (!record.drift.states.some((state) => state.status === "checked")) {
    return {
      status: PENDING,
      reason: "the drift check checked no state",
      findings: [],
    };
  }
  const accepted = record.domConfig.rules.filter(
    (rule) => rule.status === "accepted" && rule.exported,
  );
  const findings = record.drift.states.flatMap((state) =>
    state.breaking.length === 0
      ? []
      : accepted
          .filter((rule) => rule.states.includes(state.stateKey))
          .map((rule) => ({
            status: FAIL,
            rule: rule.id,
            state: state.stateKey,
            breaks: state.breaking.length,
          })),
  );
  const unchecked = record.drift.states.filter(
    (s) => s.status === "failed",
  ).length;
  return {
    status: findings.length ? FAIL : PASS,
    findings,
    ...(unchecked
      ? { reason: `${unchecked} state(s) failed to load in the drift check` }
      : {}),
  };
}

function stabilityCriterion(record) {
  const configured = record.readiness.configured.score;
  if (configured === null) {
    return {
      status: PENDING,
      configured,
      reason: "Configured score not assessed",
    };
  }
  if (configured < D_DR11.stableConfiguredScore) {
    return { status: PASS, configured, applies: false };
  }
  const after = record.outcomes.after;
  if (!after || after.stepsPlayed === 0) {
    return {
      status: PENDING,
      configured,
      applies: true,
      reason: after
        ? "no step played in the next release"
        : "no outcomes for the next release yet",
    };
  }
  const rate = after.stepsBroken / after.stepsPlayed;
  return {
    status: rate <= D_DR11.maxBrokenStepRate ? PASS : FAIL,
    configured,
    applies: true,
    releaseId: after.releaseId,
    stepsPlayed: after.stepsPlayed,
    stepsBroken: after.stepsBroken,
    rate,
  };
}

/** Reads and validates every `*.json` in `dir`, in name order. */
export function readRecords(dir) {
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort();
  const valid = [];
  const invalid = [];
  const labels = new Map();
  for (const file of files) {
    let record;
    try {
      record = JSON.parse(readFileSync(join(dir, file), "utf8"));
    } catch (error) {
      invalid.push({ file, errors: [`not valid JSON: ${error.message}`] });
      continue;
    }
    const errors = validateRecord(record);
    const label = record?.application?.label;
    if (!errors.length && labels.has(label)) {
      errors.push(
        `application.label: "${label}" is also used by ${labels.get(label)}`,
      );
    }
    if (errors.length) {
      invalid.push({ file, errors });
      continue;
    }
    labels.set(label, file);
    valid.push({ file, record });
  }
  return { valid, invalid };
}

/** D-DR11 over the valid records; invalid ones only make the outcome insufficient. */
export function evaluatePilot({ valid, invalid }) {
  const applications = valid.map(({ file, record }) => {
    const criteria = {
      gates: gateCriterion(record),
      drift: driftCriterion(record),
      stability: stabilityCriterion(record),
    };
    return {
      file,
      label: record.application.label,
      family: record.application.frameworkFamily,
      configured: record.readiness.configured.score,
      criteria,
    };
  });
  const families = [...new Set(applications.map((app) => app.family))].sort();
  const coverage = {
    applications: applications.length,
    families,
    status:
      applications.length >= D_DR11.minApplications &&
      families.length >= D_DR11.minFrameworkFamilies
        ? PASS
        : PENDING,
  };
  const criteria = Object.fromEntries(
    ["gates", "drift", "stability"].map((id) => [
      id,
      worst(applications.map((app) => app.criteria[id].status)),
    ]),
  );
  const criteriaStatus = worst(Object.values(criteria));
  const outcome =
    criteriaStatus === FAIL
      ? FAIL
      : criteriaStatus === PENDING || coverage.status !== PASS || invalid.length
        ? PENDING
        : PASS;
  return {
    decision: "D-DR11",
    thresholds: D_DR11,
    outcome,
    coverage,
    criteria,
    applications,
    invalid,
  };
}

export function exitCodeOf(result) {
  return { [PASS]: 0, [FAIL]: 1, [PENDING]: 2 }[result.outcome];
}

const percent = (rate) => `${(rate * 100).toFixed(1)}%`;
const cell = (text) =>
  String(text)
    .replace(/\|/g, "\\|")
    .replace(/[\r\n]+/g, " ");
const STATUS_LABEL = {
  [PASS]: "pass",
  [FAIL]: "**FAIL**",
  [PENDING]: "pending",
};

function stabilityCell(stability) {
  if (stability.status === PENDING) return `pending: ${stability.reason}`;
  if (!stability.applies)
    return `n/a (Configured < ${D_DR11.stableConfiguredScore})`;
  return `${percent(stability.rate)} (${stability.stepsBroken}/${stability.stepsPlayed}) ${STATUS_LABEL[stability.status]}`;
}

export function renderMarkdown(result, dir) {
  const t = result.thresholds;
  const lines = [
    "# DOM Readiness pilot report (D-DR11)",
    "",
    `Records in \`${dir}\`: ${result.applications.length} valid, ${result.invalid.length} invalid.`,
    `D-DR11 (Proposed): at least ${t.minApplications} applications from at least ${t.minFrameworkFamilies} framework families; ` +
      `no gate false positive; no exported accepted rule in a drift break; ` +
      `Configured ≥ ${t.stableConfiguredScore} means at most ${percent(t.maxBrokenStepRate)} broken steps in the next release.`,
    "",
    `**Outcome: ${{ [PASS]: "PASS", [FAIL]: "FAIL", [PENDING]: "PENDING" }[result.outcome]}**`,
    "",
    "## Coverage",
    "",
    `- Applications: ${result.coverage.applications} (need ${t.minApplications})`,
    `- Framework families: ${result.coverage.families.length} (need ${t.minFrameworkFamilies})${
      result.coverage.families.length
        ? `: ${result.coverage.families.join(", ")}`
        : ""
    }`,
    `- ${result.coverage.status === PASS ? "pass" : "**insufficient**"}`,
    "",
    "## Applications",
    "",
  ];
  if (result.applications.length) {
    lines.push(
      "| Application | Family | Configured | 1. Gates | 2. Drift | 3. Broken steps |",
      "| --- | --- | ---: | --- | --- | --- |",
      ...result.applications.map(
        (app) =>
          `| ${[
            app.label,
            app.family,
            app.configured ?? "–",
            STATUS_LABEL[app.criteria.gates.status],
            STATUS_LABEL[app.criteria.drift.status],
            stabilityCell(app.criteria.stability),
          ]
            .map(cell)
            .join(" | ")} |`,
      ),
      "",
    );
  } else {
    lines.push("No valid record.", "");
  }

  const section = (title, id, describe) => {
    lines.push(`### ${title}: ${STATUS_LABEL[result.criteria[id]]}`, "");
    const items = result.applications.flatMap((app) => describe(app));
    lines.push(...(items.length ? items : ["- Nothing to report."]), "");
  };
  section("1. No gate false positives", "gates", (app) =>
    app.criteria.gates.findings
      .filter((f) => f.status !== PASS)
      .map((f) =>
        f.status === FAIL
          ? `- ${app.label}: ${f.gate} marked false positive: ${cell(f.note)}`
          : `- ${app.label}: ${f.gate} ${f.note}`,
      ),
  );
  section("2. No harmful default-on rule", "drift", (app) => {
    const drift = app.criteria.drift;
    return [
      ...drift.findings.map(
        (f) =>
          `- ${app.label}: accepted rule \`${f.rule}\` changed selections in state \`${f.state}\`, where ${f.breaks} element(s) broke`,
      ),
      ...(drift.reason ? [`- ${app.label}: ${drift.reason}`] : []),
    ];
  });
  section(
    `3. Configured ≥ ${t.stableConfiguredScore} means stable`,
    "stability",
    (app) => {
      const s = app.criteria.stability;
      if (s.status === PENDING) return [`- ${app.label}: ${s.reason}`];
      if (s.status === FAIL) {
        return [
          `- ${app.label}: Configured ${s.configured}, ${percent(s.rate)} broken (${s.stepsBroken} of ${s.stepsPlayed} steps) in ${s.releaseId}`,
        ];
      }
      return [];
    },
  );

  if (result.invalid.length) {
    lines.push("## Invalid records", "");
    for (const { file, errors } of result.invalid) {
      lines.push(
        `- \`${file}\``,
        ...errors.map((error) => `  - ${cell(error)}`),
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { json: { type: "boolean", default: false } },
  });
  const dir = positionals[0];
  if (!dir) {
    console.error(
      "usage: dom-readiness-pilot-report.mjs <records-dir> [--json]",
    );
    process.exit(2);
  }
  const result = evaluatePilot(readRecords(dir));
  console.log(
    values.json ? JSON.stringify(result, null, 2) : renderMarkdown(result, dir),
  );
  process.exit(exitCodeOf(result));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
