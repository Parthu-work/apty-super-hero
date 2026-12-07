#!/usr/bin/env node
/**
 * Phase 4 step 3: the SE flow's per-case budget table. Run the SE-flow E2E
 * files with SE_FLOW_BUDGETS=<file> (the kit appends one JSON line per
 * case), then `node tooling/scripts/se-flow-budgets.mjs <file>` prints one
 * row per case against IMPLEMENTATION-PROMPT §3.2 and exits 1 when a case
 * went over a request, byte or concurrency limit. Times are printed, never
 * judged here: the kit asserts them loosely.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const LIMITS = {
  requests: 40,
  bytes: 25_000_000,
  largestFile: 5_000_000,
  peakConcurrent: 6,
};

export function parseBudgets(text) {
  return text
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
}

/** Each line's limits it went over, by name. */
export function overLimits(line) {
  return Object.entries(LIMITS)
    .filter(([key, limit]) => (line[key] ?? 0) > limit)
    .map(([key]) => key);
}

const kb = (bytes) => (bytes / 1024).toFixed(1);
const cell = (text) => String(text ?? "").replaceAll("|", "\\|");

export function budgetTable(lines) {
  const sorted = [...lines].sort(
    (a, b) =>
      (a.version ?? "").localeCompare(b.version ?? "") ||
      a.suite.localeCompare(b.suite),
  );
  const rows = sorted.map((l) =>
    [
      l.version,
      l.suite.replace(/\.e2e\.test\.mjs$/, ""),
      cell(l.message),
      l.requests,
      kb(l.bytes),
      kb(l.largestFile),
      l.peakConcurrent,
      l.intakeMs ?? "",
      l.firstRowMs,
      l.resultMs,
      overLimits(l).join(", ") || "within",
    ].join(" | "),
  );
  const max = (key) => Math.max(0, ...lines.map((l) => l[key] ?? 0));
  return [
    "| Version | Suite | Message | Requests | KB | Largest KB | Peak at once | Intake ms | First row ms | Result ms | §3.2 |",
    "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
    ...rows.map((r) => `| ${r} |`),
    "",
    `${lines.length} cases. Most: ${max("requests")} requests (limit ${LIMITS.requests}), ` +
      `${kb(max("bytes"))} KB (limit ${kb(LIMITS.bytes)}), ` +
      `${max("peakConcurrent")} at once (limit ${LIMITS.peakConcurrent}); ` +
      `slowest first row ${max("firstRowMs")} ms, slowest result ${max("resultMs")} ms.`,
  ].join("\n");
}

function main() {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: se-flow-budgets.mjs <budgets.jsonl>");
    process.exit(2);
  }
  const lines = parseBudgets(readFileSync(file, "utf8"));
  console.log(budgetTable(lines));
  const over = lines.filter((l) => overLimits(l).length > 0);
  if (over.length > 0) {
    console.error(`✗ ${over.length} case(s) over a §3.2 limit`);
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
