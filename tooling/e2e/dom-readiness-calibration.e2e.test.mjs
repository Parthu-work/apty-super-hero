/**
 * DOM Readiness DR1, Part K2: the calibration is reproducible. A fresh run
 * of `tooling/scripts/dom-readiness-calibrate.mjs --check` (capture on
 * release A, fresh-document and release B replays, leave-one-framework-out
 * fit) must give exactly the committed JSON, results block and
 * `calibration.ts`. The numbers are only checked for shape: the corpus is
 * synthetic and small, so no AUC level is asserted.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { OUTPUT_JSON } from "../scripts/dom-readiness-calibrate.mjs";

const SCRIPT = fileURLToPath(
  new URL("../scripts/dom-readiness-calibrate.mjs", import.meta.url),
);

function assertUnit(value, what) {
  assert.ok(
    Number.isFinite(value) && value >= 0 && value <= 1,
    `${what} is ${value}`,
  );
}

describe("DOM Readiness calibration", () => {
  it("reproduces the committed outputs exactly", () => {
    const run = spawnSync(process.execPath, [SCRIPT, "--check"], {
      encoding: "utf8",
    });
    assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
  });

  it("reports finite AUC and ECE in [0, 1] and synthetic weights summing to 100", () => {
    const json = JSON.parse(readFileSync(OUTPUT_JSON, "utf8"));
    assert.equal(json.source, "synthetic");
    assert.match(json.corpusVersion, /^dr1-corpus-\d+$/);
    const { overall } = json;
    assertUnit(overall.aucDesigned, "overall designed AUC");
    assertUnit(overall.aucFittedLeaveOneFrameworkOut, "overall fitted AUC");
    assertUnit(overall.eceFittedLeaveOneFrameworkOut, "fitted ECE");
    assertUnit(overall.eceDesignedAsProbability, "designed ECE");
    assert.equal(json.frameworks.length, 8);
    for (const f of json.frameworks) {
      assert.equal(f.broke + f.survived, f.elements, f.framework);
      for (const key of ["aucDesigned", "aucFitted"]) {
        if (f[key] !== null) assertUnit(f[key], `${f.framework} ${key}`);
      }
    }
    assert.equal(
      json.frameworks.reduce((sum, f) => sum + f.elements, 0),
      overall.elements,
    );
    assert.equal(
      json.weights.reduce((sum, w) => sum + w.fitted, 0),
      100,
    );
  });
});
