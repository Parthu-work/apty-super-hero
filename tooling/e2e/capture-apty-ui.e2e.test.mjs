/**
 * Studio's pick on real DOM in Chromium (CAP-03, R2-M8): Studio drops a
 * click when any node of its composed path carries Apty's ignored class,
 * and the Agent's read of where clicks on an element land must do the same
 * with real shadow roots and real hit testing.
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
import { captureFacts, toDomConfigSchema } from "@apty/dom-snapshot";
window.__reach = (selector) =>
  captureFacts(document.querySelector(selector), {
    schema: toDomConfigSchema({}),
  }).reach;
`,
      resolveDir: ROOT,
      loader: "ts",
    },
    alias: {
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

const SAVE = `<button id="save" style="position:absolute;left:40px;top:40px;width:120px;height:40px">Save</button>`;

/** A host over the Save button; its open shadow root holds `inner`. */
const cover = (tag, hostClass, inner) => `
${SAVE}
<${tag} id="cover" class="${hostClass}" style="position:absolute;left:0;top:0;width:400px;height:200px;display:block"></${tag}>
<script>
  document.getElementById("cover").attachShadow({ mode: "open" }).innerHTML = ${JSON.stringify(inner)};
</script>`;

describe("Studio's pick and Apty's own UI, in Chromium (R2-M8)", () => {
  let browser;
  let page;
  let script;

  before(async () => {
    browser = await chromium.launch({
      executablePath: chromiumPath(),
      headless: true,
    });
    page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    script = await bundle();
  });

  after(async () => {
    await browser?.close();
  });

  const reach = async (html) => {
    await page.setContent(
      `<!doctype html><body style="margin:0">${html}</body>`,
    );
    await page.addScriptTag({ content: script });
    return page.evaluate(() => window.__reach("#save"));
  };

  it("drops clicks on a player tooltip whose ignored wrapper sits in its open shadow root", async () => {
    const r = await reach(
      cover(
        "apty-content-items",
        "",
        '<div class="apty-player-ignored-element" style="width:400px;height:200px">Hint</div>',
      ),
    );
    assert.equal(r.droppedPoints, 9);
    assert.equal(r.droppedOn, "apty-content-items");
    assert.equal(r.pickPoints, 0);
    assert.equal(r.pickedInstead, null);
  });

  it("drops clicks on Studio's panel, whose host carries the class", async () => {
    const r = await reach(
      cover(
        "apty-studio-extension",
        "apty-player-ignored-element",
        '<div style="width:400px;height:200px">Studio</div>',
      ),
    );
    assert.equal(r.droppedPoints, 9);
    assert.equal(r.droppedOn, "apty-studio-extension");
  });

  it("does not drop clicks on an element with an Apty tag but no ignored class: Studio tests the class only", async () => {
    const r = await reach(
      cover("apty-widget", "", '<div style="width:400px;height:200px">x</div>'),
    );
    assert.equal(r.droppedPoints, 0);
    assert.equal(r.pickedInstead?.tag, "div");
  });

  it("picks the element itself when nothing covers it", async () => {
    const r = await reach(SAVE);
    assert.equal(r.pickPoints, 9);
    assert.equal(r.droppedPoints, 0);
  });
});
