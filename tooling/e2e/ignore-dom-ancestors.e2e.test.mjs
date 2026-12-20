/**
 * ADM5-03 on the case's target, in Chromium: the frame's read of the
 * target and the elements above it (`testStoredElement` with `ancestors`)
 * and the Agent's match of the tenant's Ignore DOM events conditions on it,
 * on real DOM with long values, many attributes, deep nesting and SVG.
 * The patterns run through a stand-in for the regex worker.
 *
 * Needs no build of the extension.
 */
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { chromiumPath, ROOT } from "./harness.mjs";

async function bundle() {
  const result = await build({
    stdin: {
      contents: `
import { testStoredElement } from "@apty/dom-snapshot";
import { ancestorAsk5x, ancestorMatch5x, ignoreConditions5x } from "./ignore-dom.ts";
window.__ignore = { testStoredElement, ancestorAsk5x, ancestorMatch5x, ignoreConditions5x };
`,
      resolveDir: join(ROOT, "packages/browser-runtime/src/apty/diagnosis"),
      loader: "ts",
    },
    alias: {
      "@apty/agent-core": join(ROOT, "packages/agent-core/src/index.ts"),
      "@apty/dom-snapshot": join(ROOT, "packages/dom-snapshot/src/index.ts"),
    },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "chrome120",
    logLevel: "silent",
  });
  return result.outputFiles[0].text;
}

/** In the page: the frame's read of `#target`, then the match, for one condition. */
function readAndMatch({ html, key, operator, value }) {
  document.body.innerHTML = html;
  const {
    testStoredElement,
    ancestorAsk5x,
    ancestorMatch5x,
    ignoreConditions5x,
  } = window.__ignore;
  const evidence = {
    connection: { ok: true },
    observedNames: [],
    files: {
      "app-data.json": {
        name: "app-data.json",
        status: "ok",
        json: {
          config: {
            domConfig: {
              ignoreDomChangeConditions: {
                type: "condition",
                operator,
                left: { kind: "var", source: "attribute", key },
                right: { kind: "literal", value },
              },
            },
          },
        },
      },
    },
  };
  const conditions = ignoreConditions5x(evidence);
  const test = testStoredElement(document, {
    language: "css",
    selector: "#target",
    shadowRoots: [],
    ancestors: ancestorAsk5x(conditions),
  });
  const runner = {
    test: async (pattern, input) => {
      try {
        return new RegExp(pattern).test(input) ? "match" : "no_match";
      } catch {
        return "invalid";
      }
    },
    close: () => undefined,
  };
  return ancestorMatch5x(
    conditions,
    test.ancestors.map((a) => ({ ...a, keyed: true })),
    runner,
    test.ancestorsCut === true,
  ).then((found) => ({ found, facts: JSON.stringify(test) }));
}

const nest = (depth, inner) =>
  `${'<div class="freeze">'}${"<div>".repeat(depth)}${inner}${"</div>".repeat(depth)}</div>`;

describe("ADM5-03 on the target and the elements above it, in Chromium", () => {
  let browser;
  let page;

  before(async () => {
    browser = await chromium.launch({
      executablePath: chromiumPath(),
      headless: true,
    });
    page = await browser.newPage();
    await page.setContent(
      "<!doctype html><title>ancestors</title><body></body>",
    );
    await page.addScriptTag({ content: await bundle() });
  });

  after(async () => {
    await browser?.close();
  });

  const kind = async (input) =>
    (await page.evaluate(readAndMatch, input)).found.kind;

  it("R2-M11: matches past the old cut-offs: a long class, the 45th attribute, a long value, a $ anchor, 85 levels up", async () => {
    const longClass = `${"x".repeat(230)} is-loading`;
    const attrs = Array.from({ length: 45 }, (_, i) => `data-z${i}="1"`).join(
      " ",
    );
    const longValue = "v".repeat(250);
    const anchored = `${"a".repeat(250)}Z`;
    assert.equal(
      await kind({
        html: `<section class="${longClass}"><b id="target">x</b></section>`,
        key: "class",
        operator: "contains",
        value: "is-loading",
      }),
      "match",
    );
    assert.equal(
      await kind({
        html: `<section ${attrs}><b id="target">x</b></section>`,
        key: "selection",
        operator: "eq",
        value: "data-z44",
      }),
      "match",
    );
    assert.equal(
      await kind({
        html: `<section data-k="${longValue}"><b id="target">x</b></section>`,
        key: "data-k",
        operator: "eq",
        value: longValue,
      }),
      "match",
    );
    assert.equal(
      await kind({
        html: `<section data-k="${anchored}"><b id="target">x</b></section>`,
        key: "data-k",
        operator: "regex",
        value: "Z$",
      }),
      "match",
    );
    assert.equal(
      await kind({
        html: nest(85, '<b id="target">x</b>'),
        key: "class",
        operator: "eq",
        value: "freeze",
      }),
      "match",
    );
  });

  it("R2-M11: says not known when a value or the walk is cut, never clear", async () => {
    assert.equal(
      await kind({
        html: `<section class="${"x".repeat(2500)} is-loading"><b id="target">x</b></section>`,
        key: "class",
        operator: "regex",
        value: "is-loading$",
      }),
      "unchecked",
    );
    assert.equal(
      await kind({
        html: nest(205, '<b id="target">x</b>'),
        key: "class",
        operator: "eq",
        value: "freeze",
      }),
      "unchecked",
    );
  });

  it("R2-M11: sends no attribute value a condition does not name", async () => {
    const { facts } = await page.evaluate(readAndMatch, {
      html: '<form title="private"><input id="target" value="secret" title="t"></form>',
      key: "class",
      operator: "eq",
      value: "x",
    });
    assert.doesNotMatch(facts, /secret|private/);
  });

  it("R2-m21: reads an SVG attribute name in its own case, as getAttribute does", async () => {
    assert.equal(
      await kind({
        html: '<svg viewBox="0 0 10 10"><rect id="target"></rect></svg>',
        key: "viewBox",
        operator: "eq",
        value: "0 0 10 10",
      }),
      "match",
    );
  });
});
