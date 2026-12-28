/**
 * Runs the golden set (tooling/golden): every wording of every case through
 * the Agent's answer path, and prints a table of right, safe miss and
 * confidently wrong by Apty version and problem family.
 *
 *   npm run golden              all cases
 *   npm run golden -- --fast    only the known traps
 *   npm run golden -- --only 5x-hidden-item
 *
 * Exits 1 when any case is confidently wrong, a known trap is not right, or
 * fewer than 90% are right.
 */
import { pathToFileURL } from "node:url";
import { CASES } from "../golden/cases.mjs";
import { ask } from "../golden/engine.mjs";
import { scoreAnswer, summarize, worstOf } from "../golden/score.mjs";
import { world4x, world5x } from "../golden/worlds.mjs";

export const worldOf = (golden) => {
  const world = golden.version === "4.x" ? world4x() : world5x();
  golden.world?.(world);
  return world;
};

async function runCase(golden) {
  if (golden.needs) {
    return { ...golden, outcome: "not yet run", why: `needs ${golden.needs}` };
  }
  const scores = [];
  for (const wording of golden.wordings) {
    const score = scoreAnswer(
      golden.expect,
      await ask(wording, worldOf(golden), { guided: true }),
    );
    scores.push({
      ...score,
      ...(score.why ? { why: `"${wording}": ${score.why}` } : {}),
    });
  }
  return { ...golden, ...worstOf(scores) };
}

export async function runGolden(cases) {
  const rows = [];
  for (const golden of cases) rows.push(await runCase(golden));
  return rows;
}

const COLUMNS = ["right", "safe miss", "confidently wrong", "not yet run"];

/** A text table: one line per version and family, then the totals. */
export function tableOf(rows) {
  const keys = [
    ...new Set(rows.map((r) => `${r.version}\t${r.family}`)),
  ].sort();
  const lines = keys.map((key) => {
    const of = rows.filter((r) => `${r.version}\t${r.family}` === key);
    return [
      ...key.split("\t"),
      ...COLUMNS.map((c) => String(of.filter((r) => r.outcome === c).length)),
    ];
  });
  const head = ["Apty", "Family", ...COLUMNS];
  const widths = head.map((h, i) =>
    Math.max(h.length, ...lines.map((l) => l[i].length)),
  );
  return [head, widths.map((w) => "-".repeat(w)), ...lines]
    .map((l) =>
      l
        .map((cell, i) => cell.padEnd(widths[i]))
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const args = process.argv.slice(2);
  const only = args.includes("--only")
    ? args[args.indexOf("--only") + 1]
    : undefined;
  const cases = CASES.filter(
    (c) =>
      (!args.includes("--fast") || c.trap) &&
      (only === undefined || c.id === only),
  );
  if (cases.length === 0) {
    console.error(`golden: no case matches ${only ?? "the filter"}.`);
    process.exit(1);
  }
  const rows = await runGolden(cases);
  const total = summarize(rows);
  console.log(tableOf(rows));
  for (const outcome of COLUMNS.slice(1)) {
    const of = rows.filter((r) => r.outcome === outcome);
    if (of.length > 0) console.log(`\n${outcome}:`);
    for (const r of of) console.log(`- ${r.id}: ${r.why}`);
  }
  console.log(
    `\ngolden: ${total.right}/${total.ran} right (${(total.rate * 100).toFixed(1)}%), ${total.safeMiss} safe miss, ${total.wrong} confidently wrong; ${total.notRun} not yet run.`,
  );
  if (total.trapsMissed > 0) {
    console.log(`golden: ${total.trapsMissed} known trap(s) not right.`);
  }
  process.exit(total.ok ? 0 : 1);
}
