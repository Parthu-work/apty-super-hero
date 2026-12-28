/**
 * Breaks a healthy tenant one thing at a time and asks about it, asks every
 * question of a healthy tenant, and asks each problem in many wordings
 * (tooling/golden/fault-answers.mjs):
 *
 *   npm run faults             all of it
 *   npm run faults -- --write  and keep what each fault made the Agent say
 *
 * Exits 1 when a healthy item gets a stated cause, a fault gets another
 * answer than the one reviewed, or a wording starts something else.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  fuzz,
  healthySweep,
  runFaults,
  VERSIONS,
  whyNothing,
} from "../golden/fault-answers.mjs";

const LEDGER = new URL("../golden/fault-answers.json", import.meta.url);
export const reviewed = () => JSON.parse(readFileSync(LEDGER, "utf8"));

/** `{ place: [operation] }` maps as lines, so two runs compare as sets. */
const linesOf = ({ stated, nothing }) =>
  new Set([
    ...Object.entries(stated).flatMap(([rule, places]) =>
      Object.entries(places).flatMap(([place, operations]) =>
        operations.map((o) => `${rule} stated for ${place}: ${o}`),
      ),
    ),
    ...Object.entries(nothing).flatMap(([place, operations]) =>
      operations.map((o) => `nothing said for ${place}: ${o}`),
    ),
  ]);

/** How a run differs from what was reviewed; `part` compares only what the run says. */
export function changes(run, kept, part = false) {
  const now = linesOf(run);
  const before = linesOf(kept);
  return [
    ...[...now].filter((l) => !before.has(l)).map((l) => `new: ${l}`),
    ...(part
      ? []
      : [...before].filter((l) => !now.has(l)).map((l) => `gone: ${l}`)),
  ];
}

export const healthyProblems = async (version) =>
  [...(await healthySweep(version)).values()]
    .flat()
    .filter(({ stated }) => stated.length > 0)
    .map(
      ({ question, stated }) => `${version} healthy: ${question}: ${stated}`,
    );

/** A wording that states a cause, or starts neither its check nor, for a bare name that reads as wording, a question. */
export async function wordingProblems(version, only) {
  const out = [];
  for await (const w of fuzz(version, only)) {
    if (w.stated.length > 0) out.push(`${version} ${w.question}: ${w.stated}`);
    else if (!w.right && !(w.bareAwkward && w.asks))
      out.push(`${version} ${w.question}: not started`);
  }
  return out;
}

async function main(write) {
  const problems = [];
  const ledger = {};
  for (const version of VERSIONS) {
    problems.push(...(await healthyProblems(version)));
    const run = await runFaults(version);
    ledger[version] = run;
    if (!write) problems.push(...changes(run, reviewed()[version]));
    for (const place of Object.keys(run.nothing)) {
      if (!whyNothing(version, place))
        problems.push(`${version} no reason: ${place}`);
    }
    problems.push(...(await wordingProblems(version)));
    const gaps = Object.keys(run.nothing).filter((place) =>
      whyNothing(version, place)?.startsWith("Gap"),
    );
    console.warn(
      `${version}: ${Object.keys(run.stated).length} rules stated; ${Object.keys(run.nothing).length} places where nothing is said, ${gaps.length} of them gaps (${gaps.join(", ")})`,
    );
  }
  if (write) {
    writeFileSync(LEDGER, JSON.stringify(ledger));
    execFileSync("npx", ["biome", "format", "--write", fileURLToPath(LEDGER)], {
      stdio: "ignore",
    });
  }
  for (const problem of problems) console.error(problem);
  console.warn(`${problems.length} to look at`);
  process.exitCode = problems.length > 0 ? 1 : 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href)
  await main(process.argv.includes("--write"));
