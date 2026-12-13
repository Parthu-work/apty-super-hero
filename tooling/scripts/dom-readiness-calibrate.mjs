#!/usr/bin/env node
/**
 * DOM Readiness calibration on the synthetic corpus (DR1 K2; design,
 * section 6). For every interactive element of the eight framework shapes
 * in `tooling/e2e/fixtures/dom-readiness/`:
 *
 * 1. release A is loaded in Chromium, the `data-dr-gt*` ground-truth
 *    attributes are moved into an in-page map and removed (so no selector,
 *    record or feature can depend on them), the element records are
 *    collected and the 5.x selection under the Baseline config (5.x
 *    defaults; the corpus has no application-type preset) is captured;
 * 2. A is loaded again in a fresh document and every selection replayed:
 *    the fresh-document verdict behind D1;
 * 3. release B is loaded and every selection replayed with the 5.x lookup;
 *    the element `survived` when the match carries its ground-truth label,
 *    otherwise it `broke`. Elements absent from B (manifest `b: null`) are
 *    excluded. Controls inside closed shadow roots cannot be reached by
 *    page code (nor by 5.x playback): they count as reach 0 and broke.
 *
 * The per-element features behind D1, D2, D3 and D6 feed a logistic model
 * evaluated leave-one-framework-out; the designed score (the design weights
 * restricted to those dimensions) is ranked on the same outcomes. Every
 * load seeds `Math.random` from its framework, release, screen and load
 * number, and nothing reads the clock, so two runs give the same numbers.
 *
 *   node tooling/scripts/dom-readiness-calibrate.mjs [--date YYYY-MM-DD]
 *   node tooling/scripts/dom-readiness-calibrate.mjs --check
 *
 * Writes `tooling/scripts/dom-readiness-calibration.json`, the results
 * block of `docs/development/dom-readiness-calibration.md` and
 * `packages/browser-runtime/src/apty/dom-readiness/calibration.ts`.
 * `--check` writes nothing and exits 1 when any of the three differs from
 * a fresh run.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import {
  CORPUS_DIR,
  screenUrl,
  startCorpusServer,
} from "../e2e/fixtures/dom-readiness/serve.mjs";
import { chromiumPath } from "../e2e/harness.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const DOM_SNAPSHOT_SRC = join(ROOT, "packages/dom-snapshot/src");
const READINESS_SRC = join(
  ROOT,
  "packages/browser-runtime/src/apty/dom-readiness",
);
export const OUTPUT_JSON = join(
  ROOT,
  "tooling/scripts/dom-readiness-calibration.json",
);
export const OUTPUT_DOC = join(
  ROOT,
  "docs/development/dom-readiness-calibration.md",
);
export const OUTPUT_TS = join(READINESS_SRC, "calibration.ts");
const DOC_START = "<!-- calibrate:results:start -->";
const DOC_END = "<!-- calibrate:results:end -->";

const SALT = "dr1-calibration";
const VIEWPORT = { width: 1280, height: 800 };
const L2 = 1;
const NEWTON_ITERATIONS = 100;
const ECE_BINS = 10;
const DECIMALS = 4;

/** The dimensions a per-element feature represents; D4 (per state) and D5 (hit tests, timing) have none here. */
const DIMENSIONS = [
  {
    id: "D1",
    name: "Persistence",
    threshold: "weightPersistence",
    designed: 30,
  },
  {
    id: "D2",
    name: "Anchor quality",
    threshold: "weightAnchorQuality",
    designed: 25,
  },
  {
    id: "D3",
    name: "Reachability",
    threshold: "weightReachability",
    designed: 15,
  },
  {
    id: "D6",
    name: "Semantics and locale",
    threshold: "weightSemantics",
    designed: 10,
  },
];

const IN_PAGE_ENTRY = `
import { compileDomConfig } from "./apty-engine/config-compiler.js";
import { domConfigSchema } from "./apty-engine/dom-config-schema.js";
import { captureSelector, playSelection } from "./apty-selector.js";
import { collectElementRecordsWithElements, liveElementIndex } from "./element-evidence-live.js";
import { shadowHostChain } from "./element-ref.js";
import { captureSelections, classifyPlayback, replaySelections, selectionShape } from "./verify-in-frame.js";

const SALT = ${JSON.stringify(SALT)};
const GT = "data-dr-gt";
const TEST_ATTRIBUTES = ["data-testid", "data-test", "data-qa", "data-cy", "data-automation-id"];
// The MAIN-world hooks record click listeners; the corpus declares its own as onclick attributes.
const clickListenerProbe = (element) => element.hasAttribute("onclick");
const baseline = () => compileDomConfig(domConfigSchema()).desConfig;

const labels = new Map();
const byLabel = new Map();

function stripGroundTruth(root) {
  for (const element of root.querySelectorAll("*")) {
    for (const { name, value } of [...element.attributes]) {
      if (!name.startsWith(GT)) continue;
      if (name === GT) {
        labels.set(element, value);
        byLabel.set(value, element);
      }
      element.removeAttribute(name);
    }
    if (element.shadowRoot) stripGroundTruth(element.shadowRoot);
  }
}

function identifiers(element) {
  const test = TEST_ATTRIBUTES.find((name) => element.hasAttribute(name));
  return {
    test: test ? [test, element.getAttribute(test)] : null,
    id: element.getAttribute("id"),
    name: element.getAttribute("name"),
  };
}

function liveRecords(frameKey) {
  return collectElementRecordsWithElements(document, { salt: SALT, frameKey, clickListenerProbe });
}

function play(selection) {
  return playSelection({ selector: selection.selector, shadowRoots: selection.hostChain ?? [] }, document);
}

window.__drCalibration = {
  capture(frameKey) {
    stripGroundTruth(document);
    const config = baseline();
    const live = liveRecords(frameKey);
    const captured = captureSelections(
      document,
      [{ id: "baseline", config }],
      live.live.map(({ record }) => record),
      { salt: SALT, frameKey },
    );
    const index = liveElementIndex(live.live);
    const recordOf = new Map(live.live.map(({ record, element }) => [element, record]));
    const storedOf = new Map();
    for (const stored of captured.selections) {
      const element = index.get(stored.key)?.[stored.ordinal];
      if (element) storedOf.set(element, stored);
    }
    return [...labels].map(([element, label]) => {
      const stored = storedOf.get(element) ?? null;
      let selection = stored?.byConfig.baseline;
      if (!selection) {
        const own = captureSelector(element, config);
        const hostChain = shadowHostChain(element).map((host) => captureSelector(host, config).selector);
        selection = {
          selector: own.selector,
          ...(hostChain.length ? { hostChain } : {}),
          shape: selectionShape(own, config),
        };
      }
      const playback = play(selection);
      const record = recordOf.get(element);
      return {
        label,
        recorded: stored !== null,
        stored,
        selection,
        resolved: playback.element === element,
        ambiguous: playback.renderedCount >= 2,
        nameGood: record?.accessibleName.quality === "good",
        identifiers: identifiers(element),
      };
    });
  },
  replay(frameKey, entries) {
    stripGroundTruth(document);
    const live = liveRecords(frameKey);
    const keyed = entries.filter((entry) => entry.stored);
    const { replays } = replaySelections(document, keyed.map((entry) => entry.stored), {
      salt: SALT,
      frameKey,
      live,
    });
    const keyVerdicts = new Map(keyed.map((entry, i) => [entry.label, replays[i].byConfig.baseline.verdict]));
    return {
      present: [...labels.values()],
      replays: entries.map(({ label, selection }) => {
        const playback = play(selection);
        const right = byLabel.get(label) ?? null;
        return {
          label,
          matched: playback.element ? (labels.get(playback.element) ?? null) : null,
          verdict: right ? classifyPlayback(playback, right, selection.shape.hasNth) : "ABSENT",
          keyVerdict: keyVerdicts.get(label) ?? null,
          identifiers: right ? identifiers(right) : null,
        };
      }),
    };
  },
};
`;

const NODE_ENTRY = `
export { anchorQuality, verdictCredit } from ${JSON.stringify(join(READINESS_SRC, "metrics.ts"))};
export { predictedDynamicKind } from ${JSON.stringify(join(DOM_SNAPSHOT_SRC, "value-dynamics.ts"))};
`;

async function bundle(contents, resolveDir, platform) {
  const result = await build({
    stdin: { contents, resolveDir, loader: "ts" },
    bundle: true,
    write: false,
    format: platform === "browser" ? "iife" : "esm",
    platform,
    target: platform === "browser" ? "chrome120" : "node20",
    logLevel: "silent",
  });
  return result.outputFiles[0].text;
}

async function loadScorer() {
  const code = await bundle(NODE_ENTRY, ROOT, "node");
  return import(
    `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
  );
}

const readCorpus = (path) =>
  JSON.parse(readFileSync(join(CORPUS_DIR, path), "utf8"));

/** FNV-1a: the per-load seed of the page's `Math.random`. */
function seedOf(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/** mulberry32 in the page, before any of its scripts run (frames included). */
function seededRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One screen in a fresh document; `run(frame, frameKey)` in every frame, top first, then by name. */
async function withScreen(ctx, framework, release, screen, load, run) {
  const context = await ctx.browser.newContext({ viewport: VIEWPORT });
  try {
    await context.addInitScript(
      seededRandom,
      seedOf(`${framework}|${release}|${screen.id}|${load}`),
    );
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(screenUrl(ctx.server, framework, release, screen.path), {
      waitUntil: "load",
    });
    for (const frame of page.frames()) await frame.waitForLoadState("load");
    if (errors.length)
      throw new Error(
        `${framework}/${release}/${screen.id}: ${errors.join("; ")}`,
      );
    const frames = [...page.frames()].sort((a, b) =>
      a === page.mainFrame()
        ? -1
        : b === page.mainFrame()
          ? 1
          : a.name().localeCompare(b.name()),
    );
    const out = new Map();
    for (const frame of frames) {
      const frameKey = frame === page.mainFrame() ? "" : frame.name();
      await frame.evaluate(ctx.script);
      out.set(frameKey, await run(frame, frameKey));
    }
    return out;
  } finally {
    await context.close();
  }
}

const VERDICT_SURVIVED = new Set([
  "DIRECT_STABLE",
  "RECOVERED_STABLE",
  "POSITIONAL_STABLE",
  "AMBIGUOUS",
]);
const TEXT_ANCHOR = /\[(?:aria-label|title|placeholder|alt|value)[~|^$*]?=/;

function sameValue(a, b) {
  return a !== null && b !== null && a === b;
}

/** k(e): a test attribute, or an id/name that is not build-hash shaped, unchanged across the fresh-document reload. */
function verifiedStableIdentifier(first, second, scorer) {
  if (!first || !second) return false;
  if (
    first.test &&
    second.test &&
    first.test[0] === second.test[0] &&
    first.test[1] === second.test[1]
  ) {
    return true;
  }
  return ["id", "name"].some(
    (attribute) =>
      sameValue(first[attribute], second[attribute]) &&
      scorer.predictedDynamicKind(attribute, first[attribute]) !== "build-hash",
  );
}

async function measureFramework(ctx, entry, scorer) {
  const manifest = readCorpus(entry.manifest);
  const { framework } = manifest;
  const evaluated = manifest.groundTruth.filter(
    (g) => g.a !== null && g.b !== null,
  );
  const rows = [];
  for (const screen of manifest.screens) {
    const wanted = evaluated
      .filter((g) => g.screens[0] === screen.id)
      .map((g) => g.label);
    if (!wanted.length) continue;
    const capture = await withScreen(
      ctx,
      framework,
      "a",
      screen,
      1,
      (frame, frameKey) =>
        frame.evaluate((key) => window.__drCalibration.capture(key), frameKey),
    );
    const stored = new Map();
    for (const [frameKey, elements] of capture) {
      for (const element of elements)
        stored.set(element.label, { frameKey, ...element });
    }
    const replay = (release, load) =>
      withScreen(ctx, framework, release, screen, load, (frame, frameKey) => {
        const entries = [...stored.values()]
          .filter((element) => element.frameKey === frameKey)
          .map(({ label, selection, stored: keyed }) => ({
            label,
            selection,
            stored: keyed,
          }));
        return frame.evaluate(
          ([key, list]) => window.__drCalibration.replay(key, list),
          [frameKey, entries],
        );
      });
    const fresh = await replay("a", 2);
    const next = await replay("b", 1);
    const replayOf = (runs, label) => {
      for (const run of runs.values()) {
        const found = run.replays.find((r) => r.label === label);
        if (found) return found;
      }
      return null;
    };
    for (const label of [...wanted].sort()) {
      const captured = stored.get(label);
      if (!captured) {
        rows.push({
          framework,
          screen: screen.id,
          label,
          frame: null,
          reachable: false,
          recorded: false,
          selector: null,
          hostChain: null,
          freshVerdict: "NOT_RESOLVED",
          keyVerdict: null,
          nextVerdict: "NOT_RESOLVED",
          q: 0,
          nameGood: false,
          stableIdentifier: false,
          textDerived: true,
          outcome: "broke",
        });
        continue;
      }
      const freshReplay = replayOf(fresh, label);
      const nextReplay = replayOf(next, label);
      const shape = {
        ...captured.selection.shape,
        resolved: captured.resolved,
        ambiguous: captured.ambiguous,
        inaccessible: false,
      };
      const selectors = [
        captured.selection.selector,
        ...(captured.selection.hostChain ?? []),
      ];
      rows.push({
        framework,
        screen: screen.id,
        label,
        frame: captured.frameKey || null,
        reachable: true,
        recorded: captured.recorded,
        selector: captured.selection.selector,
        hostChain: captured.selection.hostChain ?? null,
        freshVerdict: freshReplay?.verdict ?? "ABSENT",
        keyVerdict: freshReplay?.keyVerdict ?? null,
        nextVerdict: nextReplay?.verdict ?? "ABSENT",
        q: scorer.anchorQuality(shape),
        nameGood: captured.nameGood,
        stableIdentifier: verifiedStableIdentifier(
          captured.identifiers,
          freshReplay?.identifiers ?? null,
          scorer,
        ),
        textDerived: selectors.some((s) => TEXT_ANCHOR.test(s)),
        outcome: nextReplay?.matched === label ? "survived" : "broke",
      });
    }
  }
  return rows;
}

// ---- features, model and metrics -------------------------------------------------------------

function round(value) {
  if (value === null || !Number.isFinite(value)) return value;
  const factor = 10 ** DECIMALS;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function featuresOf(row, scorer) {
  const credit = (verdict) =>
    verdict === "ABSENT" ? 0 : scorer.verdictCredit(verdict);
  const semantics =
    0.4 * Number(row.nameGood) +
    0.4 * Number(row.stableIdentifier) +
    0.2 * (1 - Number(row.textDerived));
  return [credit(row.freshVerdict), row.q, Number(row.reachable), semantics];
}

function designedScore(x) {
  const total = DIMENSIONS.reduce((sum, d) => sum + d.designed, 0);
  return DIMENSIONS.reduce((sum, d, i) => sum + d.designed * x[i], 0) / total;
}

const sigmoid = (z) => 1 / (1 + Math.exp(-z));

/** Solves `A x = b` by Gaussian elimination with partial pivoting. */
function solve(matrix, vector) {
  const n = vector.length;
  const a = matrix.map((row, i) => [...row, vector[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++)
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    for (let r = col + 1; r < n; r++) {
      const f = a[r][col] / a[col][col];
      for (let c = col; c <= n; c++) a[r][c] -= f * a[col][c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = a[r][n];
    for (let c = r + 1; c < n; c++) s -= a[r][c] * x[c];
    x[r] = s / a[r][r];
  }
  return x;
}

/** L2-penalised logistic regression (intercept unpenalised) by Newton–Raphson, fixed iterations. */
export function fitLogistic(xs, ys) {
  const d = xs[0].length + 1;
  const rows = xs.map((x) => [1, ...x]);
  let beta = new Array(d).fill(0);
  for (let iter = 0; iter < NEWTON_ITERATIONS; iter++) {
    const grad = beta.map((b, j) => (j === 0 ? 0 : L2 * b));
    const hess = Array.from({ length: d }, (_, i) =>
      Array.from({ length: d }, (_, j) =>
        i === j ? (i === 0 ? 1e-9 : L2) : 0,
      ),
    );
    rows.forEach((row, n) => {
      const p = sigmoid(row.reduce((s, v, j) => s + v * beta[j], 0));
      const w = p * (1 - p);
      for (let i = 0; i < d; i++) {
        grad[i] += (p - ys[n]) * row[i];
        for (let j = 0; j < d; j++) hess[i][j] += w * row[i] * row[j];
      }
    });
    const step = solve(hess, grad);
    beta = beta.map((b, j) => b - step[j]);
  }
  return beta;
}

const predict = (beta, x) =>
  sigmoid(beta[0] + x.reduce((s, v, j) => s + v * beta[j + 1], 0));

/** Mann–Whitney AUC with average ranks for ties; null without both classes. */
export function auc(scores, labels) {
  const positives = labels.filter(Boolean).length;
  const negatives = labels.length - positives;
  if (!positives || !negatives) return null;
  const order = scores
    .map((s, i) => [s, i])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const ranks = new Array(scores.length);
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    for (let k = i; k <= j; k++) ranks[order[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  const rankSum = labels.reduce((s, y, i) => s + (y ? ranks[i] : 0), 0);
  return (
    (rankSum - (positives * (positives + 1)) / 2) / (positives * negatives)
  );
}

/** Expected calibration error over equal-width bins of the predicted probability. */
export function ece(probabilities, labels, bins = ECE_BINS) {
  const sums = Array.from({ length: bins }, () => ({ n: 0, p: 0, y: 0 }));
  probabilities.forEach((p, i) => {
    const bin = sums[Math.min(bins - 1, Math.floor(p * bins))];
    bin.n++;
    bin.p += p;
    bin.y += labels[i];
  });
  return sums.reduce(
    (s, b) =>
      s +
      (b.n
        ? (b.n / probabilities.length) * Math.abs(b.y / b.n - b.p / b.n)
        : 0),
    0,
  );
}

/** Non-negative coefficients as integer weights summing to 100 (largest remainder, ties by dimension order). */
export function normalisedWeights(coefficients) {
  const positive = coefficients.map((c) => Math.max(0, c));
  const total = positive.reduce((s, c) => s + c, 0);
  if (total <= 0) return null;
  const exact = positive.map((c) => (100 * c) / total);
  const floors = exact.map(Math.floor);
  let left = 100 - floors.reduce((s, v) => s + v, 0);
  const order = exact
    .map((v, i) => [v - floors[i], i])
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left-- <= 0) break;
    floors[i]++;
  }
  return floors;
}

function analyse(rows, frameworks, scorer) {
  const xs = rows.map((row) => featuresOf(row, scorer));
  const ys = rows.map((row) => (row.outcome === "survived" ? 1 : 0));
  const designed = xs.map(designedScore);
  const outOfFold = new Array(rows.length);
  const perFramework = frameworks.map((framework) => {
    const held = rows
      .map((row, i) => (row.framework === framework ? i : -1))
      .filter((i) => i >= 0);
    const train = rows
      .map((row, i) => (row.framework === framework ? -1 : i))
      .filter((i) => i >= 0);
    const beta = fitLogistic(
      train.map((i) => xs[i]),
      train.map((i) => ys[i]),
    );
    for (const i of held) outOfFold[i] = predict(beta, xs[i]);
    const heldYs = held.map((i) => ys[i]);
    const subset = rows.filter((row) => row.framework === framework);
    const broke = heldYs.filter((y) => !y).length;
    return {
      framework,
      elements: held.length,
      broke,
      survived: held.length - broke,
      breakRate: round(broke / held.length),
      unreachable: subset.filter((row) => !row.reachable).length,
      freshDocumentBroken: subset.filter(
        (row) => !VERDICT_SURVIVED.has(row.freshVerdict),
      ).length,
      aucDesigned: round(
        auc(
          held.map((i) => designed[i]),
          heldYs,
        ),
      ),
      aucFitted: round(
        auc(
          held.map((i) => outOfFold[i]),
          heldYs,
        ),
      ),
    };
  });
  const full = fitLogistic(xs, ys);
  const broke = ys.filter((y) => !y).length;
  const keyed = rows.filter((row) => row.keyVerdict !== null);
  return {
    perFramework,
    overall: {
      elements: rows.length,
      broke,
      survived: rows.length - broke,
      breakRate: round(broke / rows.length),
      aucDesigned: round(auc(designed, ys)),
      aucFittedLeaveOneFrameworkOut: round(auc(outOfFold, ys)),
      eceFittedLeaveOneFrameworkOut: round(ece(outOfFold, ys)),
      eceDesignedAsProbability: round(ece(designed, ys)),
    },
    coefficients: {
      intercept: round(full[0]),
      ...Object.fromEntries(
        DIMENSIONS.map((d, i) => [d.id, round(full[i + 1])]),
      ),
    },
    fittedWeights: normalisedWeights(full.slice(1)),
    keyReplay: {
      compared: keyed.length,
      agreeing: keyed.filter((row) => row.keyVerdict === row.freshVerdict)
        .length,
    },
  };
}

// ---- outputs ---------------------------------------------------------------------------------

function biomeFormat(path, text) {
  return execFileSync(
    join(ROOT, "node_modules/.bin/biome"),
    ["format", `--stdin-file-path=${path}`],
    {
      input: text,
      encoding: "utf8",
      cwd: ROOT,
    },
  );
}

function weightsTable(result) {
  const designedTotal = DIMENSIONS.reduce((s, d) => s + d.designed, 0);
  return DIMENSIONS.map((d, i) => ({
    id: d.id,
    name: d.name,
    threshold: d.threshold,
    designed: d.designed,
    designedRestricted: round((100 * d.designed) / designedTotal),
    fitted: result.fittedWeights ? result.fittedWeights[i] : null,
    coefficient: result.coefficients[d.id],
  }));
}

function buildJson(corpusVersion, date, rows, result) {
  return {
    generator: "tooling/scripts/dom-readiness-calibrate.mjs",
    source: "synthetic",
    corpusVersion,
    ...(date ? { date } : {}),
    config: "Baseline: 5.x defaults, no application-type preset",
    model: {
      kind: "logistic regression, Newton-Raphson",
      outcome: "survived (1) or broke (0) on release B",
      features: DIMENSIONS.map((d) => d.id),
      l2: L2,
      iterations: NEWTON_ITERATIONS,
      eceBins: ECE_BINS,
      evaluation: "leave one framework out",
    },
    frameworks: result.perFramework,
    overall: result.overall,
    weights: weightsTable(result),
    coefficients: result.coefficients,
    keyReplay: result.keyReplay,
    elements: rows,
  };
}

const fmt = (value) => (value === null ? "n/a" : value.toFixed(2));
const pct = (value) => `${Math.round(value * 100)}%`;

function buildDocBlock(json) {
  const { overall } = json;
  const lines = [
    `Corpus \`${json.corpusVersion}\`${json.date ? `, run ${json.date}` : ""}. Config: ${json.config}.`,
    "Machine-readable copy: [`dom-readiness-calibration.json`](../../tooling/scripts/dom-readiness-calibration.json).",
    "",
    "### Outcomes per framework",
    "",
    "An element is counted once, on the first screen it appears on. `Unreachable` elements sit in",
    "closed shadow roots: page code cannot read them and 5.x playback cannot open them, so they",
    "count as broke. `Fresh-doc broken` is the number whose A→A′ replay was not a stable verdict.",
    "",
    "| Framework | n | Broke | Break rate | Unreachable | Fresh-doc broken | AUC designed | AUC fitted (held out) |",
    "|---|---|---|---|---|---|---|---|",
    ...json.frameworks.map(
      (f) =>
        `| ${f.framework} | ${f.elements} | ${f.broke} | ${pct(f.breakRate)} | ${f.unreachable} | ${f.freshDocumentBroken} | ${fmt(f.aucDesigned)} | ${fmt(f.aucFitted)} |`,
    ),
    `| **All** | ${overall.elements} | ${overall.broke} | ${pct(overall.breakRate)} | ${json.frameworks.reduce((s, f) => s + f.unreachable, 0)} | ${json.frameworks.reduce((s, f) => s + f.freshDocumentBroken, 0)} | ${fmt(overall.aucDesigned)} | ${fmt(overall.aucFittedLeaveOneFrameworkOut)} |`,
    "",
    "`n/a`: the held-out framework has only one outcome class, so AUC is undefined for it.",
    "",
    "### Ranking and calibration",
    "",
    "| Measure | Designed score | Fitted model |",
    "|---|---|---|",
    `| AUC, all elements | ${fmt(overall.aucDesigned)} | ${fmt(overall.aucFittedLeaveOneFrameworkOut)} (out of fold) |`,
    `| ECE, ${json.model.eceBins} bins | ${fmt(overall.eceDesignedAsProbability)} (score read as a probability) | ${fmt(overall.eceFittedLeaveOneFrameworkOut)} (out of fold) |`,
    "",
    "The designed score is `Σ weight_d × D_d / Σ weight_d` over the dimensions with a per-element",
    "value: D1 the fresh-document credit, D2 `q(e)`, D3 `reach(e)`, D6 `0.4·n + 0.4·k + 0.2·(1 − λ)`.",
    "D4 (per state) and D5 (hit tests and timing) have no per-element value in this corpus.",
    "",
    "### Weights",
    "",
    "| Dimension | Designed | Designed, restricted to D1–D3, D6 | Fitted (synthetic) | Coefficient |",
    "|---|---|---|---|---|",
    ...json.weights.map(
      (w) =>
        `| ${w.id} ${w.name} | ${w.designed} | ${w.designedRestricted} | ${w.fitted ?? "n/a"} | ${w.coefficient} |`,
    ),
    "",
    `Fitted weights are the full-corpus coefficients (L2 ${json.model.l2}, intercept ${json.coefficients.intercept}), negative ones set to 0, normalised to sum`,
    "to 100. They are recorded in `calibration.ts` as `SYNTHETIC_CALIBRATION` with",
    '`source: "synthetic"`; `thresholds.ts` keeps the designed defaults until the owner accepts',
    "fitted values (D-DR3).",
    "",
    `Correlation-key replay (the product path) agreed with the ground-truth fresh-document verdict for ${json.keyReplay.agreeing} of ${json.keyReplay.compared} recorded elements.`,
    "",
    ...readingNotes(json),
    "### Limits",
    "",
    "- The corpus is synthetic: eight small hand-written applications, not tenant pages. The",
    "  release B changes are the ones the corpus chose, so break rates say what those changes do,",
    "  not how often real releases break selectors.",
    `- n is small (${overall.elements} elements, ${json.frameworks.length} held-out folds of about 20–35), so AUC and ECE move by`,
    "  several points with a handful of elements; per-framework values more so.",
    "- Closed-shadow controls are broke by construction and have reach 0, which makes D3 a",
    "  near-perfect separator here; its fitted weight reflects the corpus mix.",
    "- One capture per screen, one fresh-document replay, Baseline config only (no verified",
    "  proposal), elements equally weighted (no `w(e)`).",
    "- The fit ranks dimensions; it does not move a weight on its own (D-DR3).",
  ];
  return lines.join("\n");
}

/** Plain-language notes that apply only when the numbers call for them. */
function readingNotes(json) {
  const notes = [];
  const negative = json.weights.filter((w) => w.coefficient < 0);
  if (negative.some((w) => w.id === "D2")) {
    notes.push(
      "- The fitted D2 coefficient is negative: here, higher-`q` selectors broke more often. D2 is",
      "  structural only, so a single-level selector anchored on a build-hashed class (`css-<hash>`,",
      "  an `lwc-` scoping class) scores `q` 0.85, and only a next-build run (D1, not measured by a",
      "  fresh-document reload) sees the class change.",
    );
  }
  const backwards = json.frameworks.filter(
    (f) => f.aucFitted !== null && f.aucFitted < 0.5,
  );
  if (backwards.length) {
    notes.push(
      `- The model fitted on the other seven frameworks ranks ${backwards.map((f) => f.framework).join(", ")} backwards (held-out`,
      "  AUC below 0.5): the frameworks differ in which dimension varies, so a fit on seven does",
      "  not transfer to the eighth.",
    );
  }
  return notes.length ? ["### Reading the numbers", "", ...notes, ""] : [];
}

function buildDoc(current, block) {
  const start = current.indexOf(DOC_START);
  const end = current.indexOf(DOC_END);
  if (start < 0 || end < start)
    throw new Error(`${OUTPUT_DOC} has no results markers`);
  return `${current.slice(0, start + DOC_START.length)}\n${block}\n${current.slice(end)}`;
}

function buildTs(json) {
  const weights = Object.fromEntries(
    json.weights.map((w) => [w.threshold, w.fitted]),
  );
  const value = {
    source: "synthetic",
    corpusVersion: json.corpusVersion,
    dimensions: json.weights.map((w) => w.id),
    weights,
    elements: json.overall.elements,
    breakRate: json.overall.breakRate,
    auc: {
      designed: json.overall.aucDesigned,
      fittedLeaveOneFrameworkOut: json.overall.aucFittedLeaveOneFrameworkOut,
    },
    ece: json.overall.eceFittedLeaveOneFrameworkOut,
  };
  return `// Generated by tooling/scripts/dom-readiness-calibrate.mjs from dom-readiness-calibration.json; do not edit.
import type { ReadinessThresholdValues, ThresholdSource } from "./thresholds.js";

export interface SyntheticCalibration {
  source: ThresholdSource;
  corpusVersion: string;
  dimensions: readonly string[];
  /** Fitted weights of the dimensions with a per-element feature, summing to 100. */
  weights: Readonly<Partial<ReadinessThresholdValues>>;
  elements: number;
  breakRate: number;
  auc: { designed: number | null; fittedLeaveOneFrameworkOut: number | null };
  ece: number | null;
}

/** Fitted on the synthetic corpus; recorded only, the registry keeps the designed defaults (D-DR3). */
export const SYNTHETIC_CALIBRATION: SyntheticCalibration = ${JSON.stringify(value, null, 2)};
`;
}

function parseArgs(argv) {
  const args = { check: false, date: null };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--check") args.check = true;
    else if (argv[i] === "--date") args.date = argv[++i];
    else if (argv[i].startsWith("--date=")) args.date = argv[i].slice(7);
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  if (args.date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(args.date ?? "")) {
    throw new Error("--date takes YYYY-MM-DD");
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const index = readCorpus("index.json");
  const scorer = await loadScorer();
  const script = await bundle(IN_PAGE_ENTRY, DOM_SNAPSHOT_SRC, "browser");
  const server = await startCorpusServer();
  const browser = await chromium.launch({ executablePath: chromiumPath() });
  const rows = [];
  try {
    const ctx = { browser, server, script };
    for (const entry of index.frameworks) {
      rows.push(...(await measureFramework(ctx, entry, scorer)));
    }
  } finally {
    await browser.close();
    server.close();
  }
  const frameworks = index.frameworks.map((f) => f.framework);
  const result = analyse(rows, frameworks, scorer);
  let date = args.date;
  if (args.check && date === null) {
    date = JSON.parse(readFileSync(OUTPUT_JSON, "utf8")).date ?? null;
  }
  const json = buildJson(index.corpusVersion, date, rows, result);
  const outputs = [
    [
      OUTPUT_JSON,
      biomeFormat(OUTPUT_JSON, `${JSON.stringify(json, null, 2)}\n`),
    ],
    [
      OUTPUT_DOC,
      buildDoc(readFileSync(OUTPUT_DOC, "utf8"), buildDocBlock(json)),
    ],
    [OUTPUT_TS, biomeFormat(OUTPUT_TS, buildTs(json))],
  ];
  if (args.check) {
    const stale = outputs.filter(([path, text]) => {
      try {
        return readFileSync(path, "utf8") !== text;
      } catch {
        return true;
      }
    });
    for (const [path] of stale) console.error(`stale: ${relative(ROOT, path)}`);
    if (stale.length) {
      console.error("rerun: node tooling/scripts/dom-readiness-calibrate.mjs");
      process.exit(1);
    }
    console.log("dom-readiness calibration outputs are up to date");
    return;
  }
  for (const [path, text] of outputs) writeFileSync(path, text);
  for (const f of json.frameworks) {
    console.log(
      `${f.framework}: n=${f.elements} broke=${f.broke} AUC designed=${fmt(f.aucDesigned)} fitted=${fmt(f.aucFitted)}`,
    );
  }
  console.log(
    `all: n=${json.overall.elements} break rate=${pct(json.overall.breakRate)} AUC designed=${fmt(json.overall.aucDesigned)} fitted=${fmt(json.overall.aucFittedLeaveOneFrameworkOut)} ECE=${fmt(json.overall.eceFittedLeaveOneFrameworkOut)}`,
  );
  console.log(
    `weights: ${json.weights.map((w) => `${w.id} ${w.fitted ?? "n/a"}`).join(", ")}`,
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
