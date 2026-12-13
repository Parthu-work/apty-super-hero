// @vitest-environment jsdom
/**
 * DR1 S7 speed gate: deterministic cost counters on a synthetic 5-state
 * fixture of about 5,000 elements (1,000 per state, 100 of them controls),
 * checked against the committed baseline. A rise of more than 25% in any
 * counter fails; wall-clock time is printed, never asserted.
 * Regenerate the baseline with `UPDATE_SPEED_COUNTERS=1` after a deliberate
 * change, and say why in the commit.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  captureSelections,
  collectElementRecords,
  compileDomConfig,
  domConfigSchema,
  mergeDomConfig,
  type RuleNode,
  type VerifyConfig,
} from "@apty/dom-snapshot";
import { describe, expect, it } from "vitest";

const BASELINE_FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  "speed-counters.baseline.json",
);
const MAX_RISE = 0.25;
const STATES = 5;
const ELEMENTS_PER_STATE = 1000;

interface Counters {
  elementsWalked: number;
  selectorComputations: number;
  configsChecked: number;
}

const IGNORE_INPUT_IDS: RuleNode = {
  type: "condition",
  operator: "regex",
  left: { kind: "var", source: "attribute", key: "id" },
  right: { kind: "literal", value: "^input-\\d+$" },
};

function configs(): VerifyConfig[] {
  const baseline = domConfigSchema();
  return [
    { id: "baseline", config: compileDomConfig(baseline).desConfig },
    {
      id: "ignore-ids",
      config: compileDomConfig(
        mergeDomConfig(
          baseline,
          domConfigSchema({
            ignoreElementSelectionConditions: IGNORE_INPUT_IDS,
          }),
        ),
      ).desConfig,
    },
    {
      id: "priority",
      config: compileDomConfig(
        mergeDomConfig(
          baseline,
          domConfigSchema({ attributePriority: ["data-qa", "name"] }),
        ),
      ).desConfig,
    },
  ];
}

/** 1,000 elements: 25 sections of 40, each a heading, a form row of controls, a repeated list and filler. */
function renderState(state: number): void {
  const sections: string[] = [];
  for (let s = 0; s < 25; s++) {
    const id = `${state}-${s}`;
    const fields = [
      `<label>Field ${id}<input id="input-${state * 100 + s}" name="f${id}"></label>`,
      `<select aria-label="Choice ${id}"><option>a</option><option>b</option></select>`,
      `<button type="button" data-qa="save-${id}">Save ${id}</button>`,
      `<a href="/s${state}/r${s}">Open ${id}</a>`,
    ].join("");
    const rows = Array.from(
      { length: 3 },
      (_, r) => `<li class="row"><span>Row ${r}</span><b>Item</b></li>`,
    ).join("");
    const filler = Array.from(
      { length: 7 },
      (_, f) => `<div class="cell c${f}"><span>${f}</span><em>x</em></div>`,
    ).join("");
    sections.push(
      `<section aria-label="Section ${id}"><h2>Section ${id}</h2><form>${fields}</form><ul>${rows}</ul>${filler}<p>End</p></section>`,
    );
  }
  document.body.innerHTML = `<main>${sections.join("")}</main>`;
}

function measureState(state: number, verify: VerifyConfig[]): Counters {
  renderState(state);
  const options = { salt: "speed", frameKey: "top" };
  const collected = collectElementRecords(document, options);
  const captured = captureSelections(
    document,
    verify,
    collected.records,
    options,
  );
  return {
    elementsWalked: collected.walked,
    selectorComputations: captured.computations,
    configsChecked: captured.selections.reduce(
      (sum, s) => sum + Object.keys(s.byConfig).length,
      0,
    ),
  };
}

describe("DOM Readiness speed counters (S7)", () => {
  it("keeps every per-state counter within 25% of the committed baseline", () => {
    const verify = configs();
    const started = performance.now();
    const measured: Record<string, Counters> = {};
    for (let state = 0; state < STATES; state++) {
      measured[`state-${state}`] = measureState(state, verify);
    }
    const elements = document.body.querySelectorAll("*").length;
    console.info(
      `[speed-counters] ${STATES} states × ~${ELEMENTS_PER_STATE} elements in ${Math.round(performance.now() - started)} ms (reported, not gated)`,
    );
    expect(elements).toBeGreaterThanOrEqual(ELEMENTS_PER_STATE * 0.9);

    if (process.env.UPDATE_SPEED_COUNTERS === "1") {
      writeFileSync(BASELINE_FILE, `${JSON.stringify(measured, null, 2)}\n`);
    }
    const baseline = JSON.parse(readFileSync(BASELINE_FILE, "utf8")) as Record<
      string,
      Counters
    >;
    const rises: string[] = [];
    for (const [state, counters] of Object.entries(measured)) {
      for (const [name, value] of Object.entries(counters)) {
        const allowed = baseline[state]?.[name as keyof Counters] ?? Number.NaN;
        if (!(value <= allowed * (1 + MAX_RISE))) {
          rises.push(`${state}.${name}: ${value} (baseline ${allowed})`);
        }
      }
    }
    expect(rises).toEqual([]);
  });
});
