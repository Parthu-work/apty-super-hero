/**
 * DOM Readiness DR1, Part K1: the calibration corpus checks itself. For each
 * of the eight framework shapes in `fixtures/dom-readiness/` and each
 * release (A, B), every screen is loaded in a fresh document in Chromium and
 * read through the DevTools protocol, which also sees into closed shadow
 * roots and same-origin frames:
 *
 * - every interactive element carries a `data-dr-gt` ground-truth label, each
 *   label is on exactly one element, and the labels on a screen are exactly
 *   the manifest's for that screen and release;
 * - every manifest locator resolves to exactly one element, the one with its
 *   label;
 * - ids the manifest calls per-load differ between two fresh loads;
 * - each A→B change the manifest lists (reorder, added field, build-scoped
 *   ids, CSS hashes, inserted wrapper, translated label) is really there.
 *
 * No extension is loaded: the corpus is input to the calibration, not a
 * feature under test.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { chromium } from "playwright-core";
import {
  CORPUS_DIR,
  screenUrl,
  startCorpusServer,
} from "./fixtures/dom-readiness/serve.mjs";
import { chromiumPath } from "./harness.mjs";

const RELEASES = ["a", "b"];
const GT = "data-dr-gt";
const readJson = (path) => JSON.parse(readFileSync(join(CORPUS_DIR, path)));
const index = readJson("index.json");

/** Roles that make an element a control; composite containers (menu, tablist, grid…) are not. */
const CONTROL_ROLES = new Set([
  "button",
  "checkbox",
  "combobox",
  "link",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "searchbox",
  "slider",
  "spinbutton",
  "switch",
  "tab",
  "textbox",
  "treeitem",
]);
const CONTAINER_ROLES = new Set([
  "dialog",
  "grid",
  "group",
  "listbox",
  "menu",
  "menubar",
  "radiogroup",
  "row",
  "tablist",
  "tabpanel",
  "toolbar",
  "tree",
]);

function attributes(node) {
  const out = {};
  const flat = node.attributes ?? [];
  for (let i = 0; i < flat.length; i += 2) out[flat[i]] = flat[i + 1];
  return out;
}

/** What the corpus counts as interactive; an element a page hides from both focus and the accessibility tree is not. */
function isInteractive(node) {
  const attrs = attributes(node);
  const tag = node.localName;
  if (attrs["aria-hidden"] === "true" && attrs.tabindex === "-1") return false;
  if (tag === "input") return attrs.type !== "hidden";
  if (tag === "button" || tag === "select" || tag === "textarea") return true;
  if (tag === "a" && "href" in attrs) return true;
  if (CONTROL_ROLES.has(attrs.role)) return true;
  if (CONTAINER_ROLES.has(attrs.role)) return false;
  if ("tabindex" in attrs && Number(attrs.tabindex) >= 0) return true;
  return "onclick" in attrs || attrs.contenteditable === "true";
}

function describeNode(node, frame) {
  const attrs = attributes(node);
  const id = attrs.id ? `#${attrs.id}` : "";
  return `${frame ? `${frame}: ` : ""}<${node.localName}${id}>`;
}

let browser;
let server;

before(async () => {
  server = await startCorpusServer();
  browser = await chromium.launch({
    executablePath: chromiumPath(),
    headless: process.env.E2E_HEADED !== "1",
  });
});

after(async () => {
  await browser?.close();
  server?.close();
});

/** One screen in a fresh document, with its whole tree: closed shadow roots and same-origin frames included. */
async function openScreen(manifest, release, screenId) {
  const screen = manifest.screens.find((s) => s.id === screenId);
  assert.ok(screen, `${manifest.framework}: unknown screen ${screenId}`);
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(screenUrl(server, manifest.framework, release, screen.path), {
    waitUntil: "load",
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send("DOM.enable");
  const { root } = await cdp.send("DOM.getDocument", {
    depth: -1,
    pierce: true,
  });
  const byId = new Map();
  const frames = new Map();
  const labelled = new Map();
  const order = [];
  const unlabelled = [];
  const walk = (node, frame) => {
    byId.set(node.nodeId, node);
    if (node.nodeType === 1) {
      const attrs = attributes(node);
      const gt = attrs[GT];
      if (gt !== undefined) {
        order.push(gt);
        labelled.set(gt, [
          ...(labelled.get(gt) ?? []),
          { nodeId: node.nodeId, frame },
        ]);
      } else if (isInteractive(node)) {
        unlabelled.push(describeNode(node, frame));
      }
      if (node.contentDocument) frames.set(attrs.name, node.contentDocument);
    }
    for (const shadow of node.shadowRoots ?? []) walk(shadow, frame);
    for (const child of node.children ?? []) walk(child, frame);
    if (node.contentDocument) {
      walk(node.contentDocument, attributes(node).name);
    }
  };
  walk(root, undefined);
  return {
    label: `${manifest.framework}/${release}/${screenId}`,
    cdp,
    root,
    byId,
    frames,
    labelled,
    order,
    unlabelled,
    errors,
    close: () => context.close(),
  };
}

/** Node ids a manifest locator matches: plain CSS, where ` >>> ` steps into the (open or closed) shadow root of the single host before it. */
async function resolve(shot, locator, frame) {
  let scope = frame ? shot.frames.get(frame) : shot.root;
  assert.ok(scope, `${shot.label}: no frame named ${frame}`);
  const parts = locator.split(" >>> ");
  for (const [i, selector] of parts.entries()) {
    const { nodeIds } = await shot.cdp.send("DOM.querySelectorAll", {
      nodeId: scope.nodeId,
      selector,
    });
    if (i === parts.length - 1) return nodeIds;
    assert.equal(
      nodeIds.length,
      1,
      `${shot.label}: shadow host "${selector}" of "${locator}" matched ${nodeIds.length}`,
    );
    scope = shot.byId.get(nodeIds[0])?.shadowRoots?.[0];
    assert.ok(scope, `${shot.label}: "${selector}" has no shadow root`);
  }
  return [];
}

async function callOn(shot, nodeId, fn, arg) {
  const { object } = await shot.cdp.send("DOM.resolveNode", { nodeId });
  const { result, exceptionDetails } = await shot.cdp.send(
    "Runtime.callFunctionOn",
    {
      objectId: object.objectId,
      functionDeclaration: fn.toString(),
      arguments: arg === undefined ? [] : [{ value: arg }],
      returnByValue: true,
    },
  );
  if (exceptionDetails) throw new Error(exceptionDetails.text);
  return result.value;
}

function visibleLabel() {
  const aria = this.getAttribute("aria-label");
  if (aria) return aria;
  if (this.localName === "input" && /^(button|submit|reset)$/.test(this.type)) {
    return this.value;
  }
  return this.textContent.replace(/\s+/g, " ").trim();
}

function insideWrapper(selector) {
  return this.parentElement?.closest(selector) != null;
}

function only(shot, gt) {
  const found = shot.labelled.get(gt) ?? [];
  assert.equal(
    found.length,
    1,
    `${shot.label}: ${GT}="${gt}" found ${found.length} times`,
  );
  return shot.byId.get(found[0].nodeId);
}

function hashTokens(node, change) {
  const attrs = attributes(node);
  const tokens = change.classPattern
    ? (attrs.class ?? "").split(/\s+/)
    : Object.keys(attrs);
  const pattern = new RegExp(
    change.classPattern ?? change.attributeNamePattern,
  );
  return tokens.filter((t) => pattern.test(t)).join(" ");
}

/** The value a release must show for a change that compares A with B. */
async function observe(shot, change) {
  switch (change.kind) {
    case "build-id":
      return attributes(only(shot, change.gt))[change.attribute];
    case "css-hash":
      return hashTokens(only(shot, change.gt), change);
    case "label":
      return callOn(shot, only(shot, change.gt).nodeId, visibleLabel);
    case "wrapper":
      return callOn(
        shot,
        only(shot, change.gt).nodeId,
        insideWrapper,
        change.wrapper,
      );
    case "added":
      return shot.labelled.has(change.gt);
    case "reorder": {
      const wanted = new Set([...change.a, ...change.b]);
      return shot.order.filter((gt) => wanted.has(gt));
    }
    default:
      throw new Error(`unknown change kind ${change.kind}`);
  }
}

const EXPECTED = {
  "build-id": (change, release) => change[release],
  "css-hash": (change, release) => change[release],
  label: (change, release) => change[release],
  reorder: (change, release) => change[release],
  wrapper: (_change, release) => release === "b",
  added: (_change, release) => release === "b",
};

for (const { manifest: path } of index.frameworks) {
  const manifest = readJson(path);
  const screenIds = manifest.screens.map((s) => s.id);
  const byLabel = new Map(manifest.groundTruth.map((g) => [g.label, g]));
  const changes = manifest.expectedChanges;

  describe(`DOM Readiness corpus: ${manifest.framework}`, () => {
    it("is a well-formed manifest of the current corpus version", () => {
      assert.equal(manifest.corpusVersion, index.corpusVersion);
      assert.equal(
        byLabel.size,
        manifest.groundTruth.length,
        "labels are unique",
      );
      for (const release of RELEASES) {
        const count = manifest.groundTruth.filter(
          (g) => g[release] !== null,
        ).length;
        assert.equal(manifest.elementCount[release], count);
        assert.ok(count >= 15 && count <= 40, `${release}: ${count} elements`);
      }
      for (const entry of manifest.groundTruth) {
        assert.ok(
          entry.screens.every((s) => screenIds.includes(s)),
          entry.label,
        );
        assert.ok(entry.a !== null || entry.b !== null, entry.label);
      }
      for (const change of changes) {
        assert.ok(screenIds.includes(change.screen), JSON.stringify(change));
        if (change.gt)
          assert.ok(byLabel.has(change.gt), JSON.stringify(change));
        if (change.kind === "reorder") {
          assert.notDeepEqual(change.a, change.b);
        } else if (change.a !== undefined) {
          assert.notEqual(change.a, change.b, JSON.stringify(change));
        }
      }
      const kinds = new Set(changes.map((c) => c.kind));
      for (const kind of ["reorder", "added", "wrapper", "label"]) {
        assert.ok(kinds.has(kind), `release B has a ${kind} change`);
      }
      for (const { kind } of manifest.notApplicable) {
        assert.ok(!kinds.has(kind), `${kind} is listed and not applicable`);
      }
    });

    it("labels every interactive element once, and every locator finds exactly its element", async () => {
      for (const release of RELEASES) {
        for (const screen of screenIds) {
          const shot = await openScreen(manifest, release, screen);
          try {
            assert.deepEqual(shot.errors, [], `${shot.label}: page errors`);
            assert.deepEqual(
              shot.unlabelled,
              [],
              `${shot.label}: interactive elements without ${GT}`,
            );
            const expected = manifest.groundTruth.filter(
              (g) => g[release] !== null && g.screens.includes(screen),
            );
            assert.deepEqual(
              [...shot.labelled.keys()].sort(),
              expected.map((g) => g.label).sort(),
              `${shot.label}: ${GT} labels on the screen`,
            );
            for (const entry of expected) {
              const [{ frame }] = shot.labelled.get(entry.label);
              assert.equal(
                frame,
                entry.frame,
                `${shot.label}: ${entry.label} frame`,
              );
              assert.equal(
                shot.labelled.get(entry.label).length,
                1,
                `${shot.label}: ${entry.label} is unique`,
              );
              const nodeIds = await resolve(shot, entry[release], entry.frame);
              assert.equal(
                nodeIds.length,
                1,
                `${shot.label}: "${entry[release]}" matched ${nodeIds.length}`,
              );
              assert.equal(
                attributes(shot.byId.get(nodeIds[0]))[GT],
                entry.label,
                `${shot.label}: "${entry[release]}" found another element`,
              );
            }
          } finally {
            await shot.close();
          }
        }
      }
    });

    const perLoad = changes.filter((c) => c.kind === "per-load");
    it(
      "draws new per-load ids in every fresh document",
      { skip: perLoad.length === 0 && "no per-load ids in this shape" },
      async () => {
        for (const release of RELEASES) {
          for (const screen of new Set(perLoad.map((c) => c.screen))) {
            const first = await openScreen(manifest, release, screen);
            const second = await openScreen(manifest, release, screen);
            try {
              for (const change of perLoad.filter((c) => c.screen === screen)) {
                const values = [first, second].map(
                  (shot) => attributes(only(shot, change.gt))[change.attribute],
                );
                for (const value of values) {
                  assert.match(
                    value,
                    new RegExp(change.pattern),
                    `${first.label}: ${change.gt}`,
                  );
                }
                assert.notEqual(
                  values[0],
                  values[1],
                  `${first.label}: ${change.gt} kept ${values[0]}`,
                );
              }
            } finally {
              await first.close();
              await second.close();
            }
          }
        }
      },
    );

    it("shows each listed A→B change, stable across reloads within a release", async () => {
      const compared = changes.filter((c) => c.kind !== "per-load");
      for (const release of RELEASES) {
        for (const screen of new Set(compared.map((c) => c.screen))) {
          const shots = [
            await openScreen(manifest, release, screen),
            await openScreen(manifest, release, screen),
          ];
          try {
            for (const change of compared.filter((c) => c.screen === screen)) {
              for (const shot of shots) {
                assert.deepEqual(
                  await observe(shot, change),
                  EXPECTED[change.kind](change, release),
                  `${shot.label}: ${change.kind} ${change.gt ?? ""}`,
                );
              }
            }
          } finally {
            for (const shot of shots) await shot.close();
          }
        }
      }
    });
  });
}
