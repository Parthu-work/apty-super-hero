import assert from "node:assert/strict";
import test from "node:test";
import { budgetTable, overLimits, parseBudgets } from "./se-flow-budgets.mjs";

const line = (extra = {}) => ({
  suite: "se-flow-phase2-5x.e2e.test.mjs",
  version: "5.x",
  message: "My tooltip 'Lead source help' isn't showing",
  title: "Why it may not be visible",
  requests: 10,
  bytes: 11_082,
  largestFile: 3_067,
  peakConcurrent: 1,
  firstRowMs: 160,
  resultMs: 466,
  ...extra,
});

test("a case is judged against each §3.2 limit, and only those", () => {
  assert.deepEqual(overLimits(line()), []);
  assert.deepEqual(overLimits(line({ requests: 40, peakConcurrent: 6 })), []);
  assert.deepEqual(
    overLimits(line({ requests: 41, largestFile: 5_000_001, resultMs: 1e9 })),
    ["requests", "largestFile"],
  );
});

test("the table has a row per case, keeps a | in a message inside its cell, and sums up the worst", () => {
  const text = [
    JSON.stringify(line({ version: "5.x" })),
    "",
    JSON.stringify(
      line({ version: "4.x", message: "a | b", requests: 41, resultMs: 900 }),
    ),
  ].join("\n");
  const table = budgetTable(parseBudgets(text));
  const rows = table
    .split("\n")
    .filter((r) => r.startsWith("| 4.x") || r.startsWith("| 5.x"));
  assert.equal(rows.length, 2);
  assert.ok(rows[0].startsWith("| 4.x"), "4.x sorts first");
  assert.match(rows[0], /a \\\| b/);
  assert.match(rows[0], /\| requests \|$/);
  assert.match(rows[1], /\| within \|$/);
  assert.match(table, /2 cases\. Most: 41 requests .*slowest result 900 ms/);
});
