import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  type ElementVector,
  type ExpectedMismatch,
  type ParityConfig,
  portMismatches,
  unexplained,
  type VectorsFile,
} from "../__tests__/fixtures/apty-engine/port-run.js";
import { INTERACTIVE_SELECTOR } from "../__tests__/fixtures/apty-engine/walk.js";

// Vectors from apty-dap's own engine (`tooling/scripts/apty-engine-vectors.mjs`,
// run in Chromium). jsdom has no layout, so only the fixtures in which
// nothing is hidden and nothing is framed are checked here; every fixture
// is checked in Chromium by `tooling/e2e/apty-engine-parity.e2e.test.mjs`.

const FIXTURES = join(__dirname, "../__tests__/fixtures/apty-engine");
const readJson = <T>(name: string): T =>
  JSON.parse(readFileSync(join(FIXTURES, name), "utf8")) as T;

const vectors = readJson<VectorsFile>("apty-engine-vectors.json");
const configs = readJson<{ configs: ParityConfig[] }>("configs.json").configs;
const expectedMismatches = readJson<ExpectedMismatch[]>(
  "expected-mismatches.json",
);

/** The fixture as the test document, its head scripts run as a page would run them. */
function loadFixture(name: string): void {
  const html = readFileSync(join(FIXTURES, name), "utf8");
  // Scripts run in jsdom's inner global, where the fixture's own registry is out of the test's reach; this one stands in for it.
  const closedRoots: ShadowRoot[] = [];
  (
    document.defaultView as Window & { __aptyClosedRoots?: ShadowRoot[] }
  ).__aptyClosedRoots = closedRoots;
  const attachShadow = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init: ShadowRootInit) {
    const root = attachShadow.call(this, init);
    if (init.mode === "closed") closedRoots.push(root);
    return root;
  };
  document.documentElement.innerHTML = html
    .replace(/^<!doctype html>\s*/i, "")
    .replace(/^<html[^>]*>|<\/html>\s*$/gi, "");
  // Collected rather than left on the document, where they would also run for the next fixture.
  const onReady: EventListener[] = [];
  const addEventListener = document.addEventListener;
  document.addEventListener = ((type: string, listener: EventListener) => {
    if (type === "DOMContentLoaded") onReady.push(listener);
  }) as typeof document.addEventListener;
  try {
    for (const inert of Array.from(document.querySelectorAll("script"))) {
      const live = document.createElement("script");
      live.textContent = inert.textContent;
      inert.replaceWith(live);
    }
  } finally {
    document.addEventListener = addEventListener;
  }
  try {
    for (const listener of onReady) listener(new Event("DOMContentLoaded"));
  } finally {
    Element.prototype.attachShadow = attachShadow;
  }
}

/** jsdom's selector engine (nwsapi) never matches an escaped `\&` in an attribute value, which Chromium and both engines' escaping produce; those elements are checked in Chromium only. */
function jsdomCanQuery(vector: ElementVector): boolean {
  return ![vector.selector, ...vector.shadowRoots].some((s) =>
    s.includes("\\&"),
  );
}

const layoutFree = Object.entries(vectors.fixtures).filter(
  ([, fixture]) => fixture.layoutFree,
);

describe(`apty-engine parity with apty-dap ${vectors.aptyDapCommit.slice(0, 8)} (layout-free fixtures, jsdom)`, () => {
  it("walks the fixtures with the generator's interactive selector", () => {
    expect(vectors.interactiveSelector).toBe(INTERACTIVE_SELECTOR);
    expect(layoutFree.length).toBeGreaterThanOrEqual(6);
  });

  it.each(
    layoutFree.map(([name]) => name),
  )("%s: the port reproduces every capture and lookup apty-dap produced", (name) => {
    const fixture = vectors.fixtures[name]!;
    const mismatches = configs.flatMap((entry) => {
      loadFixture(name);
      const recorded = fixture.configs[entry.id]!;
      return portMismatches(
        document,
        name,
        entry,
        { ...recorded, elements: recorded.elements.filter(jsdomCanQuery) },
        fixture.tags,
      );
    });
    const { unexpected, stale } = unexplained(
      mismatches,
      expectedMismatches,
      (expected) => expected.fixture === name,
    );
    expect(unexpected).toEqual([]);
    expect(stale).toEqual([]);
  }, 60_000);
});
