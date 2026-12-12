/**
 * The port's side of the engine parity check: the same captures and
 * lookups the vector generator ran on apty-dap's engine, run on
 * `apty-selector.ts` with the config compiled by `apty-engine/`. Shared by
 * the Vitest parity test (jsdom) and the Chromium parity check
 * (`tooling/e2e/apty-engine-parity.e2e.test.mjs`, which bundles it).
 */
import { compileDomConfig } from "../../../apty-engine/config-compiler.js";
import type { DomConfigSchema } from "../../../apty-engine/dom-config-schema.js";
import { mergeDomConfig } from "../../../apty-engine/merge.js";
import {
  captureSelection,
  captureSelector,
  playSelection,
} from "../../../apty-selector.js";
import { resetDesPerformanceCaches } from "../../../des-engine.js";
import { composedElements, isFrameElement } from "./walk.js";

export interface ParityConfig {
  id: string;
  preset?: DomConfigSchema;
  config: DomConfigSchema;
}

export interface ElementVector {
  index: number;
  tag: string;
  selector: string;
  shadowRoots: string[];
  found: number | null;
}

export interface FrameVector {
  index: number;
  frameSelector: string;
}

export interface ConfigVectors {
  elements: ElementVector[];
  frames: FrameVector[];
}

export interface FixtureVectors {
  elementCount: number;
  tags: string[];
  layoutFree: boolean;
  configs: Record<string, ConfigVectors>;
}

export interface VectorsFile {
  aptyDapCommit: string;
  interactiveSelector: string;
  fixtures: Record<string, FixtureVectors>;
}

export type MismatchKind =
  | "walk"
  | "selector"
  | "shadowRoots"
  | "lookup"
  | "frameSelector";

export interface Mismatch {
  fixture: string;
  config: string;
  index: number;
  kind: MismatchKind;
  expected: unknown;
  actual: unknown;
}

export interface ExpectedMismatch {
  fixture: string;
  config: string;
  index: number;
  kind: MismatchKind;
  reason: string;
}

/** Captures every vector's element and looks up every vector's stored 5.x selection with the port, listing each difference. */
export function portMismatches(
  doc: Document,
  fixture: string,
  entry: ParityConfig,
  expected: ConfigVectors,
  tags: readonly string[],
): Mismatch[] {
  resetDesPerformanceCaches();
  const schema = entry.preset
    ? mergeDomConfig(entry.preset, entry.config)
    : entry.config;
  const { desConfig, frameSelectorTagOnly } = compileDomConfig(schema);
  const all = composedElements(doc);
  const mismatches: Mismatch[] = [];
  const mismatch = (
    index: number,
    kind: MismatchKind,
    want: unknown,
    got: unknown,
  ) => {
    mismatches.push({
      fixture,
      config: entry.id,
      index,
      kind,
      expected: want,
      actual: got,
    });
  };
  const walked = all.map((element) => element.tagName.toLowerCase());
  if (walked.join() !== tags.join()) {
    mismatch(-1, "walk", tags.length, walked.length);
    return mismatches;
  }
  for (const vector of expected.elements) {
    const element = all[vector.index]!;
    const selection = captureSelection(element, desConfig);
    if (selection.selector !== vector.selector) {
      mismatch(vector.index, "selector", vector.selector, selection.selector);
    }
    if (selection.shadowRoots.join("\n") !== vector.shadowRoots.join("\n")) {
      mismatch(
        vector.index,
        "shadowRoots",
        vector.shadowRoots,
        selection.shadowRoots,
      );
    }
    const played = playSelection(
      { selector: vector.selector, shadowRoots: vector.shadowRoots },
      element.ownerDocument,
    ).element;
    const found = played ? all.indexOf(played) : null;
    if (found !== vector.found) {
      mismatch(vector.index, "lookup", vector.found, found);
    }
  }
  for (const vector of expected.frames) {
    const frame = all[vector.index]!;
    const selector = frameSelectorTagOnly
      ? frame.tagName.toLowerCase()
      : captureSelector(frame, desConfig, { strict: true }).selector;
    if (!isFrameElement(frame) || selector !== vector.frameSelector) {
      mismatch(vector.index, "frameSelector", vector.frameSelector, selector);
    }
  }
  return mismatches;
}

/** The mismatches no `expected-mismatches.json` entry accounts for, and the entries that no longer happen. */
export function unexplained(
  mismatches: readonly Mismatch[],
  expectedMismatches: readonly ExpectedMismatch[],
  covers: (expected: ExpectedMismatch) => boolean = () => true,
): { unexpected: Mismatch[]; stale: ExpectedMismatch[] } {
  const key = (m: {
    fixture: string;
    config: string;
    index: number;
    kind: string;
  }) => `${m.fixture}|${m.config}|${m.index}|${m.kind}`;
  const seen = new Set(mismatches.map(key));
  const known = new Set(expectedMismatches.map(key));
  return {
    unexpected: mismatches.filter((m) => !known.has(key(m))),
    stale: expectedMismatches.filter((e) => covers(e) && !seen.has(key(e))),
  };
}
