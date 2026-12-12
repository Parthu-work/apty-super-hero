#!/usr/bin/env node
/**
 * SE flow WP13: writes the rule registry from the pilot's exported
 * precision CSVs (Settings → General → Export rule precision, one file per
 * SE). Marks are summed per rule across the files; a rule with at least 20
 * marks and a precision below 99% is demoted to `candidate`, so its finding
 * shows as a possible cause and never under "Issues found". Every other
 * rule is active. The owner runs it and commits the result.
 *
 *   node tooling/scripts/rule-registry.mjs --csv a.csv --csv b.csv
 *
 * `--out <file>` writes the registry there instead (the demotion E2E builds
 * a test extension from it; agent-core's file is left as it is).
 *
 * The thresholds equal agent-core `DEMOTION` (`apty/coverage/registry.ts`);
 * the unit test checks that they stay equal.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const MIN_MARKS = 20;
export const MIN_PRECISION = 0.99;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
export const REGISTRY_DATA = join(
  ROOT,
  "packages/agent-core/src/apty/coverage/registry-data.ts",
);
const HEADER = ["rule", "marks", "correct"];
const RULE_ID = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/;

/** One CSV's rows as `{ruleId, marks, correct}`; a malformed file throws. */
export function parsePrecisionCsv(text) {
  const [head, ...lines] = text.trim().split(/\r?\n/);
  const columns = (head ?? "").split(",");
  if (HEADER.some((name, at) => columns[at] !== name)) {
    throw new Error(
      `not a rule precision CSV: the header must start ${HEADER.join(",")}`,
    );
  }
  return lines
    .filter((line) => line.trim() !== "")
    .map((line, at) => {
      const [ruleId = "", marks, correct] = line.split(",");
      const m = Number(marks);
      const c = Number(correct);
      if (
        !RULE_ID.test(ruleId) ||
        !Number.isInteger(m) ||
        !Number.isInteger(c) ||
        c < 0 ||
        c > m
      ) {
        throw new Error(`line ${at + 2}: not a rule, marks, correct row`);
      }
      return { ruleId, marks: m, correct: c };
    });
}

/** The rules the summed marks demote, sorted. */
export function demoted(rowsPerFile) {
  const sums = new Map();
  for (const row of rowsPerFile.flat()) {
    const had = sums.get(row.ruleId) ?? { marks: 0, correct: 0 };
    sums.set(row.ruleId, {
      marks: had.marks + row.marks,
      correct: had.correct + row.correct,
    });
  }
  return [...sums]
    .filter(
      ([, s]) => s.marks >= MIN_MARKS && s.correct / s.marks < MIN_PRECISION,
    )
    .map(([ruleId]) => ruleId)
    .sort();
}

/** `registry-data.ts` for `ruleIds`, formatted as Biome formats it. */
export function registrySource(ruleIds) {
  const declaration = "export const DEMOTED_RULE_IDS: readonly string[] =";
  const inline = `${declaration} ${JSON.stringify(ruleIds).replaceAll('","', '", "')};`;
  const list =
    inline.length <= 80
      ? inline
      : `${declaration} [\n${ruleIds.map((id) => `  ${JSON.stringify(id)},`).join("\n")}\n];`;
  return `/** Written by \`tooling/scripts/rule-registry.mjs\` from the pilot's precision CSVs: run it again to change. */\n${list}\n`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = process.argv.slice(2);
  const files = args.flatMap((arg, at, all) =>
    all[at - 1] === "--csv" ? [arg] : [],
  );
  const out = args[args.indexOf("--out") + 1];
  try {
    if (files.length === 0) throw new Error("give at least one --csv file");
    const ruleIds = demoted(
      files.map((file) => parsePrecisionCsv(readFileSync(file, "utf8"))),
    );
    if (args.includes("--out") && !out) throw new Error("give --out a file");
    writeFileSync(
      args.includes("--out") ? out : REGISTRY_DATA,
      registrySource(ruleIds),
    );
    process.stdout.write(
      `${ruleIds.length} rule(s) demoted to candidate${ruleIds.length ? `: ${ruleIds.join(", ")}` : ""}\n`,
    );
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
