/**
 * What the page draws over Apty's boxes (WP7), read in Chromium: hit tests,
 * z-index and the browser's top layer exist only in a real browser.
 *
 * Needs no build of the extension.
 */
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { chromiumPath, ROOT } from "./harness.mjs";

const TIP = "apty-tip-1-icon-tooltip-icon";
const BOX = "position:fixed;left:100px;top:100px;width:200px;height:90px;";
const OVER = "position:fixed;left:0;top:0;width:600px;height:400px;";

let browser;
let page;
let source;

before(async () => {
  const { outputFiles } = await build({
    stdin: {
      contents:
        'import { layersInPage } from "./layers.ts"; window.__layers = layersInPage;',
      resolveDir: join(ROOT, "packages/browser-runtime/src/apty/probes"),
      loader: "ts",
    },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "chrome120",
    logLevel: "silent",
  });
  source = outputFiles[0].text;
  browser = await chromium.launch({ executablePath: chromiumPath() });
  page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
});
after(() => browser?.close());

const five = (style = "z-index:2147483606;background:#fff;") =>
  `<apty-content-items data-apty-root><template shadowrootmode="open"><button id="${TIP}" style="${BOX}${style}">i</button></template></apty-content-items>`;
const four = (z) =>
  `<letznav-app-player><div id="ln-7-1" class="letznav-dialog" style="${BOX}z-index:${z};background:#fff"><button>Close</button></div></letznav-app-player>`;

async function layers(html, script = () => {}) {
  await page.setContent(`<body>${html}</body>`);
  await page.evaluate(script);
  await page.addScriptTag({ content: source });
  return page.evaluate(() => window.__layers());
}

describe("what the page draws over Apty (WP7)", () => {
  it("5.x: nothing over the icon", async () => {
    const { boxes } = await layers(
      `<main style="${OVER}">page</main>${five()}`,
    );
    assert.deepEqual(boxes, [
      {
        kind: "tooltip",
        itemId: "tip-1",
        zIndex: 2147483606,
        tested: 9,
        covered: 0,
        painted: 0,
      },
    ]);
  });

  it("5.x: a header with a higher z-index, named by the element that holds it", async () => {
    const { boxes } = await layers(
      `${five()}<header class="site-bar" style="${OVER}z-index:2147483647"><p style="width:600px;height:400px;margin:0;background:#eee">menu</p></header>`,
    );
    assert.equal(boxes[0].covered, 9);
    assert.equal(boxes[0].painted, 9);
    assert.deepEqual(boxes[0].by, {
      tag: "header",
      name: ".site-bar",
      zIndex: 2147483647,
    });
  });

  it("the top layer covers any z-index: a modal dialog and a popover", async () => {
    const dialog = await layers(
      `${five("z-index:2147483647;background:#fff;")}<dialog style="${OVER}margin:0;padding:0">Save?</dialog>`,
      () => document.querySelector("dialog").showModal(),
    );
    assert.equal(dialog.boxes[0].covered, 9);
    assert.equal(dialog.boxes[0].painted, 9);
    assert.equal(dialog.boxes[0].by.top, "dialog");
    const beside = await layers(
      `${five()}<dialog style="margin:0;left:600px;top:400px;width:100px">Save?</dialog>`,
      () => document.querySelector("dialog").showModal(),
    );
    assert.equal(beside.boxes[0].covered, 9, "its backdrop takes the clicks");
    assert.equal(beside.boxes[0].painted, 0);
    const popover = await layers(
      `${five()}<div popover id="menu" style="${OVER}">menu</div>`,
      () => document.querySelector("#menu").showPopover(),
    );
    assert.deepEqual(popover.boxes[0].by, {
      tag: "div",
      name: "#menu",
      top: "popover",
    });
  });

  it("a dialog opened with show() is not in the top layer", async () => {
    const { boxes } = await layers(
      `${five()}<dialog style="${OVER}">Save?</dialog>`,
      () => document.querySelector("dialog").show(),
    );
    assert.equal(boxes[0].covered, 0);
  });

  it("an overlay nobody sees is covered but not painted", async () => {
    const { boxes } = await layers(
      `${five()}<div style="${OVER}z-index:2147483647"></div>`,
    );
    assert.equal(boxes[0].covered, 9);
    assert.equal(boxes[0].painted, 0);
  });

  it("leaves out a box that is hidden, and a name that holds a value", async () => {
    const hidden = await layers(five("visibility:hidden;"));
    assert.deepEqual(hidden.boxes, []);
    const { boxes } = await layers(
      `${five()}<div id="row-jane.doe@example.com" class="u-90817" style="${OVER}z-index:2147483647;background:#eee"></div>`,
    );
    assert.deepEqual(boxes[0].by, { tag: "div", zIndex: 2147483647 });
  });

  it("4.x: a part covered, and the page's style rules that match", async () => {
    const { boxes, styles } = await layers(
      `<style>button { color: red; cursor: help } .other { color: blue } * { margin: 0 }</style>
       <style id="letznav-x">button { font-size: 40px }</style>
       ${four(11)}<nav style="position:fixed;left:100px;top:100px;width:200px;height:30px;z-index:12;background:#eee"></nav>`,
    );
    assert.equal(boxes[0].kind, "tooltip");
    assert.equal(boxes[0].itemId, "7");
    assert.equal(boxes[0].zIndex, 11);
    assert.equal(boxes[0].covered, 3);
    assert.deepEqual(boxes[0].by, { tag: "nav", zIndex: 12 });
    assert.deepEqual(styles, { rules: 1, properties: ["color"] });
  });
});
