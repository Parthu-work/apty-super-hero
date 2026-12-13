import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  mergeRecord,
  PILOT_RECORD_SCHEMA,
  validateRecord,
} from "./dom-readiness-pilot-record.mjs";
import {
  D_DR11,
  evaluatePilot,
  exitCodeOf,
  readRecords,
  renderMarkdown,
} from "./dom-readiness-pilot-report.mjs";

const REPORT = fileURLToPath(
  new URL("./dom-readiness-pilot-report.mjs", import.meta.url),
);
const RECORD = fileURLToPath(
  new URL("./dom-readiness-pilot-record.mjs", import.meta.url),
);

const dirs = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});
function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), "dr-pilot-"));
  dirs.push(dir);
  return dir;
}

const ORDERS = "1a2b3c4d";
const HOME = "5e6f7a8b";

function gates(triggered = []) {
  return ["G1", "G2", "G3", "G4", "G5"].map((id) => ({
    id,
    status: triggered.includes(id) ? "triggered" : "clear",
    evidence: { count: triggered.includes(id) ? 1 : 0 },
    affectedStates: triggered.includes(id) ? 1 : 0,
  }));
}

function readiness({ configured = 86, triggered = [] } = {}) {
  const score = (value) => ({
    score: value,
    grade: "Good",
    quickScan: false,
    evidenceState: "measured",
    analysedElements: 40,
    dimensions: {},
    gates: gates(triggered),
    confidence: "MEDIUM",
    confidenceUnmet: [],
    effort: { hours: 1, residualElements: 3, gatedStates: 0 },
  });
  return {
    available: true,
    scoreModel: "dr1",
    score: configured,
    grade: "Good",
    quickScan: false,
    uplift: 10,
    deploymentMode: "extension",
    baselineSource: "apty-default",
    baseline: score(configured === null ? null : configured - 10),
    configured: score(configured),
    runTypes: [{ "fresh-document": true }],
    thresholds: [
      { id: "gradeGood", value: 75, verified: false, source: "design" },
    ],
    calibration: { source: "synthetic", corpusVersion: "dr1-corpus-1" },
  };
}

const rule = (id, status, states, exported = status === "accepted") => ({
  id,
  kind: id.startsWith("p-") ? "partial-selector" : "rule",
  status,
  exported,
  rescued: 3,
  harmed: status === "accepted" ? 0 : 1,
  states,
});

function domConfig(rules = [rule("r-0a1b2c3d", "accepted", [ORDERS])]) {
  return {
    verification: {
      status: "complete",
      accepted: rules.filter((r) => r.status === "accepted").length,
      review: rules.filter((r) => r.status === "review").length,
      rejected: 0,
      notVerified: 0,
      combinedPasses: 1,
    },
    rules,
  };
}

const brokenButton = {
  tag: "button",
  role: "button",
  selector: "button.save-btn",
  verdict: "NOT_RESOLVED",
};

function drift(breaksByState = {}) {
  const states = [ORDERS, HOME].map((stateKey) => ({
    stateKey,
    status: "checked",
    reason: null,
    checked: 12,
    absent: 0,
    notCheckable: 0,
    breaking: breaksByState[stateKey] ?? [],
  }));
  return {
    breaking: states.reduce((n, s) => n + s.breaking.length, 0),
    states,
  };
}

function record(label, family, overrides = {}) {
  return {
    schema: PILOT_RECORD_SCHEMA,
    application: { label, frameworkFamily: family },
    readiness: readiness(),
    gateConfirmations: [],
    domConfig: domConfig(),
    drift: drift(),
    outcomes: {
      before: { releaseId: "2026.10", stepsPlayed: 200, stepsBroken: 12 },
      after: { releaseId: "2026.11", stepsPlayed: 200, stepsBroken: 4 },
    },
    ...overrides,
  };
}

/** Three applications from two families, every criterion met. */
function passingSet() {
  return [
    record("app-a", "react-mui", {
      readiness: readiness({ triggered: ["G2"] }),
      gateConfirmations: [
        { gate: "G2", verdict: "true-positive", note: "frame is cross-origin" },
      ],
    }),
    record("app-b", "jsf"),
    record("app-c", "jsf", {
      readiness: readiness({ configured: 70 }),
      outcomes: { before: null, after: null },
    }),
  ];
}

function writeRecords(records, extra = {}) {
  const dir = tempDir();
  for (const r of records) {
    writeFileSync(join(dir, `${r.application.label}.json`), JSON.stringify(r));
  }
  for (const [name, text] of Object.entries(extra)) {
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

function evaluate(records, extra) {
  return evaluatePilot(readRecords(writeRecords(records, extra)));
}

function replace(records, label, patch) {
  return records.map((r) =>
    r.application.label === label ? { ...r, ...patch } : r,
  );
}

describe("D-DR11 evaluation", () => {
  it("passes with three applications from two families meeting every criterion, and exits 0", () => {
    const dir = writeRecords(passingSet());
    const result = evaluatePilot(readRecords(dir));
    assert.equal(result.outcome, "pass");
    assert.deepEqual(result.coverage.families, ["jsf", "react-mui"]);
    assert.deepEqual(result.criteria, {
      gates: "pass",
      drift: "pass",
      stability: "pass",
    });
    const run = spawnSync(process.execPath, [REPORT, dir], {
      encoding: "utf8",
    });
    assert.equal(run.status, 0, run.stderr);
    assert.match(run.stdout, /\*\*Outcome: PASS\*\*/);
    assert.match(
      run.stdout,
      /\| app-a \| react-mui \| 86 \| pass \| pass \| 2\.0% \(4\/200\) pass \|/,
    );
    assert.match(
      run.stdout,
      /\| app-c \| jsf \| 70 \| .* \| n\/a \(Configured < 80\) \|/,
    );
  });

  it("fails criterion 1 on a gate the SE marked false positive, naming the application and gate", () => {
    const records = replace(passingSet(), "app-a", {
      gateConfirmations: [
        { gate: "G2", verdict: "false-positive", note: "frame has the script" },
      ],
    });
    const result = evaluate(records);
    assert.equal(result.outcome, "fail");
    assert.equal(result.criteria.gates, "fail");
    assert.equal(exitCodeOf(result), 1);
    assert.match(
      renderMarkdown(result, "pilot"),
      /- app-a: G2 marked false positive: frame has the script/,
    );
  });

  it("fails criterion 2 when an exported accepted rule changed selections in a state where an element broke", () => {
    const records = replace(passingSet(), "app-b", {
      drift: drift({ [ORDERS]: [brokenButton] }),
    });
    const result = evaluate(records);
    assert.equal(result.criteria.drift, "fail");
    assert.equal(exitCodeOf(result), 1);
    assert.match(
      renderMarkdown(result, "pilot"),
      /- app-b: accepted rule `r-0a1b2c3d` changed selections in state `1a2b3c4d`, where 1 element\(s\) broke/,
    );
  });

  it("does not blame a rule for breaks in a state it did not touch, an unticked accepted rule, or a ticked review rule", () => {
    const records = replace(passingSet(), "app-b", {
      domConfig: domConfig([
        rule("r-0a1b2c3d", "accepted", [ORDERS]),
        rule("r-11111111", "accepted", [HOME], false),
        rule("p-22222222", "review", [HOME], true),
      ]),
      drift: drift({ [HOME]: [brokenButton] }),
    });
    assert.equal(evaluate(records).criteria.drift, "pass");
  });

  it("fails criterion 3 above 5% broken steps at Configured ≥ 80, listing the rate; exactly 5% passes", () => {
    const at = (stepsBroken) =>
      evaluate(
        replace(passingSet(), "app-b", {
          outcomes: {
            before: null,
            after: { releaseId: "2026.11", stepsPlayed: 200, stepsBroken },
          },
        }),
      );
    assert.equal(at(10).criteria.stability, "pass");
    const failing = at(11);
    assert.equal(failing.criteria.stability, "fail");
    assert.match(
      renderMarkdown(failing, "pilot"),
      /- app-b: Configured 86, 5\.5% broken \(11 of 200 steps\) in 2026\.11/,
    );
    assert.equal(D_DR11.maxBrokenStepRate, 0.05);
  });

  it("is pending, not passing, while an application at Configured ≥ 80 has no outcomes, a gate is unchecked, or drift is missing", () => {
    const cases = [
      { outcomes: { before: null, after: null } },
      {
        outcomes: {
          before: null,
          after: { releaseId: "2026.11", stepsPlayed: 0, stepsBroken: 0 },
        },
      },
      {
        readiness: readiness({ triggered: ["G4"] }),
        gateConfirmations: [{ gate: "G4", verdict: null, note: "" }],
      },
      { readiness: readiness({ triggered: ["G4"] }), gateConfirmations: [] },
      { drift: null },
      { domConfig: null },
      { readiness: readiness({ configured: null }) },
    ];
    for (const patch of cases) {
      const result = evaluate(replace(passingSet(), "app-b", patch));
      assert.equal(result.outcome, "pending", JSON.stringify(patch));
      assert.equal(exitCodeOf(result), 2);
    }
  });

  it("is insufficient with fewer than 3 applications or a single framework family", () => {
    const two = evaluate(passingSet().slice(0, 2));
    assert.equal(two.coverage.status, "pending");
    assert.equal(exitCodeOf(two), 2);
    const oneFamily = evaluate(
      passingSet().map((r) => ({
        ...r,
        application: { ...r.application, frameworkFamily: "jsf" },
      })),
    );
    assert.equal(oneFamily.outcome, "pending");
    assert.match(
      renderMarkdown(oneFamily, "pilot"),
      /Framework families: 1 \(need 2\): jsf\n- \*\*insufficient\*\*/,
    );
  });

  it("lists an invalid record with its errors and does not pass, but a failure still decides", () => {
    const bad = record("app-d", "ui5", {
      readiness: { ...readiness(), scoreModel: "legacy" },
    });
    const result = evaluate([...passingSet(), bad], { "notes.json": "{" });
    assert.equal(result.outcome, "pending");
    assert.equal(result.applications.length, 3);
    const text = renderMarkdown(result, "pilot");
    assert.match(
      text,
      /- `app-d\.json`\n {2}- readiness\.scoreModel: "legacy", must be "dr1"/,
    );
    assert.match(text, /- `notes\.json`\n {2}- not valid JSON/);

    const failing = evaluate(
      replace([...passingSet(), bad], "app-b", {
        drift: drift({ [ORDERS]: [brokenButton] }),
      }),
    );
    assert.equal(exitCodeOf(failing), 1);
  });

  it("refuses a record carrying an unminimised URL, selector, state name or contact detail", () => {
    const base = record("app-a", "react-mui", {
      readiness: readiness({ triggered: ["G1"] }),
      gateConfirmations: [{ gate: "G1", verdict: "true-positive", note: "" }],
    });
    const errorsOf = (patch) => validateRecord({ ...base, ...patch });
    assert.deepEqual(errorsOf({}), []);
    const withNote = (note) =>
      errorsOf({
        gateConfirmations: [{ gate: "G1", verdict: "true-positive", note }],
      });
    assert.match(
      withNote("seen on https://erp.example.test/orders").join("\n"),
      /gateConfirmations\[0\]\.note: holds a URL/,
    );
    assert.match(
      withNote("ask jane@example.test").join("\n"),
      /an email shape/,
    );
    assert.match(withNote("patient 1234567").join("\n"), /5\+ digits/);

    const withBreak = (selector) =>
      errorsOf({
        drift: drift({ [ORDERS]: [{ ...brokenButton, selector }] }),
      }).join("\n");
    assert.match(
      withBreak('a[href="/orders/12345"]'),
      /drift\.states\[0\]\.breaking\[0\]\.selector: not minimised/,
    );
    assert.match(
      withBreak('input[name="jane.doe@example.test"]'),
      /not minimised/,
    );
    assert.equal(withBreak("#h:1x2y3z:text"), "");
    assert.equal(withBreak(null), "");

    const urlState = drift();
    urlState.states[0].stateKey = "https://erp.example.test/orders/:id";
    assert.match(
      errorsOf({ drift: urlState }).join("\n"),
      /drift\.states\[0\]\.stateKey: holds a URL.*\n.*must be a state hash/,
    );
    assert.match(
      errorsOf({
        domConfig: domConfig([rule("r-0a1b2c3d", "accepted", ["/orders/:id"])]),
      }).join("\n"),
      /domConfig\.rules\[0\]\.states: must be state hashes/,
    );
    assert.match(
      errorsOf({
        application: { label: "Acme Health", frameworkFamily: "react-mui" },
      }).join("\n"),
      /application\.label: a short pseudonymous label/,
    );
  });

  it("checks the record's own consistency: framework family, gates, verdicts and counts", () => {
    const errors = validateRecord(
      record("app-a", "vue", {
        gateConfirmations: [
          { gate: "G3", verdict: "false-positive", note: " " },
          { gate: "G3", verdict: "maybe", note: "" },
        ],
        outcomes: {
          before: null,
          after: { releaseId: "2026.11", stepsPlayed: 3, stepsBroken: 4 },
        },
        drift: { ...drift({ [ORDERS]: [brokenButton] }), breaking: 0 },
      }),
    ).join("\n");
    assert.match(
      errors,
      /frameworkFamily: "vue", must be one of react-mui, angular-material/,
    );
    assert.match(errors, /G3 is not triggered in the readiness result/);
    assert.match(errors, /say why G3 is a false positive/);
    assert.match(errors, /G3 is listed twice/);
    assert.match(errors, /gateConfirmations\[1\]\.verdict/);
    assert.match(errors, /stepsBroken: more than stepsPlayed/);
    assert.match(errors, /drift\.breaking: 0 but the states list 1/);
    assert.match(
      validateRecord(
        record("app-a", "jsf", {
          readiness: { ...readiness(), quickScan: true, configured: null },
        }),
      ).join("\n"),
      /quickScan[\s\S]*readiness\.configured: missing/,
    );
  });
});

describe("pilot record assembly", () => {
  const BUNDLE = {
    schema: "apty-dom-health-validation/1",
    hosts: ["erp.example.test"],
    page: null,
    application: { readiness: readiness({ triggered: ["G1", "G2"] }) },
  };
  const EVIDENCE = {
    schema: "apty-dom-readiness-pilot-evidence/1",
    generatedAt: "2026-11-01T00:00:00.000Z",
    domConfig: domConfig(),
    drift: null,
  };

  it("builds a record from the bundle's readiness and DOM Config's evidence, leaving no host or URL behind", () => {
    const { record: built } = mergeRecord(null, {
      label: "app-a",
      family: "react-mui",
      bundle: BUNDLE,
      evidence: [EVIDENCE],
    });
    assert.deepEqual(validateRecord(built), []);
    assert.deepEqual(built.gateConfirmations, [
      { gate: "G1", verdict: null, note: "" },
      { gate: "G2", verdict: null, note: "" },
    ]);
    assert.deepEqual(built.domConfig, EVIDENCE.domConfig);
    assert.equal(built.drift, null);
    assert.doesNotMatch(JSON.stringify(built), /erp\.example\.test/);
  });

  it("keeps the SE's verdicts and outcomes on a refresh, drops a gate that no longer triggers, and adds drift from later evidence", () => {
    const { record: first } = mergeRecord(null, {
      label: "app-a",
      family: "react-mui",
      bundle: BUNDLE,
      evidence: [EVIDENCE],
    });
    first.gateConfirmations[0] = {
      gate: "G1",
      verdict: "true-positive",
      note: "closed shadow",
    };
    first.outcomes.after = {
      releaseId: "2026.11",
      stepsPlayed: 10,
      stepsBroken: 0,
    };
    const { record: next, dropped } = mergeRecord(first, {
      bundle: {
        ...BUNDLE,
        application: { readiness: readiness({ triggered: ["G1"] }) },
      },
      evidence: [{ ...EVIDENCE, domConfig: null, drift: drift() }],
    });
    assert.deepEqual(dropped, ["G2"]);
    assert.deepEqual(next.gateConfirmations, [
      { gate: "G1", verdict: "true-positive", note: "closed shadow" },
    ]);
    assert.deepEqual(next.domConfig, EVIDENCE.domConfig);
    assert.deepEqual(next.drift, drift());
    assert.equal(next.outcomes.after.stepsPlayed, 10);
  });

  it("refuses a bundle without a DOM Readiness result and a file that is not pilot evidence", () => {
    assert.throws(
      () => mergeRecord(null, { bundle: { ...BUNDLE, application: {} } }),
      /no DOM Readiness result/,
    );
    assert.throws(
      () => mergeRecord(null, { evidence: [{ schema: "something/1" }] }),
      /not DOM Config pilot evidence/,
    );
  });

  it("writes a valid record from the command line and lists what is still missing; refuses to write an invalid one", () => {
    const dir = tempDir();
    const bundle = join(dir, "bundle.json");
    const evidence = join(dir, "evidence.json");
    writeFileSync(bundle, JSON.stringify(BUNDLE));
    writeFileSync(evidence, JSON.stringify(EVIDENCE));
    const out = join(dir, "app-a.json");
    const run = (...args) =>
      spawnSync(process.execPath, [RECORD, out, ...args], { encoding: "utf8" });

    const ok = run(
      "--label",
      "app-a",
      "--family",
      "jsf",
      "--bundle",
      bundle,
      "--evidence",
      evidence,
    );
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, /still to add: the SE's verdict on gate G1/);
    assert.match(
      ok.stdout,
      /still to add: DOM Config pilot evidence after Check for drift/,
    );
    assert.equal(
      JSON.parse(readFileSync(out, "utf8")).application.frameworkFamily,
      "jsf",
    );

    const other = join(dir, "app-b.json");
    const bad = spawnSync(
      process.execPath,
      [
        RECORD,
        other,
        "--label",
        "Acme Health",
        "--family",
        "jsf",
        "--bundle",
        bundle,
      ],
      { encoding: "utf8" },
    );
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /not written:\n {2}- application\.label/);
    assert.equal(existsSync(other), false);
  });
});
