import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  demoted,
  MIN_MARKS,
  MIN_PRECISION,
  parsePrecisionCsv,
  REGISTRY_DATA,
  registrySource,
} from "./rule-registry.mjs";

const csv = (rows) =>
  `rule,marks,correct,precision\n${rows.map((r) => r.join(",")).join("\n")}\n`;

describe("rule-registry (WP13 demotion)", () => {
  it("demotes a rule with at least 20 marks summed across the SEs' files and a precision below 99%", () => {
    const a = parsePrecisionCsv(
      csv([
        ["SEL-07", 12, 12, 1],
        ["ST5-08", 10, 10, 1],
        ["SCR-15", 19, 18, 0.947],
      ]),
    );
    const b = parsePrecisionCsv(
      csv([
        ["SEL-07", 8, 7, 0.875],
        ["ST5-08", 90, 90, 1],
      ]),
    );
    // SEL-07: 19/20 = 95% → demoted; ST5-08: 100/100; SCR-15: 19 marks only.
    assert.deepEqual(demoted([a, b]), ["SEL-07"]);
    assert.deepEqual(
      demoted([parsePrecisionCsv(csv([["W5-01", 100, 99, 0.99]]))]),
      [],
    );
  });

  it("refuses a file that is not a precision export, or a row that does not add up", () => {
    assert.throws(
      () => parsePrecisionCsv("Apty version,cases\n5.x,3\n"),
      /header/,
    );
    assert.throws(
      () => parsePrecisionCsv(csv([["SEL-07", 3, 4, 1]])),
      /line 2/,
    );
    assert.throws(
      () => parsePrecisionCsv(csv([["a name", 3, 3, 1]])),
      /line 2/,
    );
  });

  it("writes the registry data as Biome formats it", () => {
    assert.match(
      registrySource([]),
      /DEMOTED_RULE_IDS: readonly string\[\] = \[\];\n$/,
    );
    assert.match(registrySource(["SEL-07"]), /= \["SEL-07"\];\n$/);
    const many = registrySource([
      "SEL-07",
      "SCR-15",
      "ST5-08",
      "W5-01",
      "W5-02",
      "W5-03",
    ]);
    assert.match(many, /= \[\n {2}"SEL-07",\n[\s\S]*"W5-03",\n\];\n$/);
  });

  it("keeps the thresholds agent-core uses, and the committed data parses as its output", () => {
    const registry = readFileSync(
      REGISTRY_DATA.replace("registry-data.ts", "registry.ts"),
      "utf8",
    );
    assert.match(
      registry,
      new RegExp(`minMarks: ${MIN_MARKS}, minPrecision: ${MIN_PRECISION}`),
    );
    const data = readFileSync(REGISTRY_DATA, "utf8");
    const ids = JSON.parse(
      data
        .slice(data.indexOf("= ") + 2, data.lastIndexOf(";"))
        .replace(/,\s*\]/, "]"),
    );
    assert.equal(data, registrySource(ids));
  });

  it("with --out, writes the registry to that file and leaves agent-core's untouched (the demotion E2E's build)", () => {
    const dir = mkdtempSync(join(tmpdir(), "rule-registry-"));
    const file = join(dir, "precision.csv");
    writeFileSync(
      file,
      csv([
        ["TP5-T5-04", 20, 15],
        ["LN5-L5-05", 25, 25],
      ]),
    );
    const out = join(dir, "registry-data.ts");
    const before = readFileSync(REGISTRY_DATA, "utf8");
    const script = fileURLToPath(
      new URL("./rule-registry.mjs", import.meta.url),
    );
    const stdout = execFileSync("node", [script, "--csv", file, "--out", out], {
      encoding: "utf8",
    });
    assert.match(stdout, /1 rule\(s\) demoted to candidate: TP5-T5-04/);
    assert.equal(readFileSync(out, "utf8"), registrySource(["TP5-T5-04"]));
    assert.equal(readFileSync(REGISTRY_DATA, "utf8"), before);
  });
});
