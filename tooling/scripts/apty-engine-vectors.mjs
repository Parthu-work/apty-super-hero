#!/usr/bin/env node
/**
 * Engine parity vectors (DR1 F4): runs apty-dap's own selector capture and
 * lookup over the parity fixtures and records what 5.x produces, so the
 * port in `packages/dom-snapshot` can be checked against it without
 * apty-dap in CI.
 *
 *   node tooling/scripts/apty-engine-vectors.mjs <path-to-apty-dap>
 *
 * apty-dap's module files are bundled with esbuild, never its
 * `lib-client-utilities` barrel (that pulls socket.io and Sval and binds
 * `window.fetch`). The few bare imports they make are replaced:
 * `lib-client-utilities` by its QA attribute constants and a
 * `deserializeFunction` that revives function source natively (Sval is not
 * installed here; the functions involved are plain predicates),
 * `lib-shared-logger` by a silent logger, `lib-shared-core` by the
 * `AppRootTag` enum, `jquery` by nothing (it is only a fallback for
 * selectors Chromium rejects), `lodash-es` by `lodash`. The bundle runs in
 * the pre-installed Chromium through Playwright, because 5.x prefers
 * rendered matches and that needs real layout.
 *
 * For every fixture, under every config in `configs.json`, the path 5.x
 * Studio takes: `mergeDomConfig` (when the config has a preset),
 * `ApplicationPropertiesMapper`, `toSelectorCustomConfig`,
 * `createSelectorOptions` and `initOptions` with the element's document as
 * root, then `createSelector` for every interactive element and its shadow
 * hosts, `getIdentifiedElement` for the stored selection, and the frame
 * selector for every frame.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const FIXTURES = join(
  ROOT,
  "packages/dom-snapshot/src/__tests__/fixtures/apty-engine",
);
const OUTPUT = join(FIXTURES, "apty-engine-vectors.json");
const FIXTURE_ORIGIN = "http://apty-engine.fixtures.test";

export function chromiumExecutable() {
  if (process.env.E2E_CHROMIUM_PATH) return process.env.E2E_CHROMIUM_PATH;
  return existsSync("/opt/pw-browsers/chromium")
    ? "/opt/pw-browsers/chromium"
    : undefined;
}

/** The commit checked out at `repo`, read from `.git` so no git binary is needed. */
function headCommit(repo) {
  let gitDir = join(repo, ".git");
  if (!existsSync(join(gitDir, "HEAD"))) {
    const pointer = readFileSync(gitDir, "utf8").match(/^gitdir: (.+)$/m);
    if (!pointer) throw new Error(`${repo} is not a git checkout`);
    gitDir = resolve(repo, pointer[1].trim());
  }
  const head = readFileSync(join(gitDir, "HEAD"), "utf8").trim();
  const ref = head.match(/^ref: (.+)$/)?.[1];
  if (!ref) return head;
  const commonDir = existsSync(join(gitDir, "commondir"))
    ? resolve(gitDir, readFileSync(join(gitDir, "commondir"), "utf8").trim())
    : gitDir;
  for (const dir of [gitDir, commonDir]) {
    const loose = join(dir, ref);
    if (existsSync(loose)) return readFileSync(loose, "utf8").trim();
    const packed = join(dir, "packed-refs");
    if (existsSync(packed)) {
      const line = readFileSync(packed, "utf8")
        .split("\n")
        .find((l) => l.endsWith(` ${ref}`));
      if (line) return line.split(" ")[0];
    }
  }
  throw new Error(`cannot resolve ${ref} in ${repo}`);
}

/** A package from this workspace's pnpm store (apty-dap has no node_modules of its own here). */
function storePackage(name) {
  const store = join(ROOT, "node_modules/.pnpm");
  const dir = readdirSync(store)
    .filter((entry) => entry.startsWith(`${name}@`))
    .sort()
    .at(-1);
  if (!dir) throw new Error(`${name} is not in the pnpm store`);
  return join(store, dir, "node_modules", name);
}

function replacements(dap) {
  const qa = join(
    dap,
    "packages/libs/client/utilities/src/dev-tools/host-application-qa-attributes.ts",
  );
  const lodash = storePackage("lodash");
  const virtual = {
    "lib-client-utilities": [
      `export { HOST_APPLICATION_QA_ID_ATTRIBUTE, HOST_APPLICATION_QA_STATE_ATTRIBUTE } from ${JSON.stringify(qa)};`,
      "export const SvalInterpreter = {",
      '  deserializeFunction: (source) => (source ? new Function("return " + source)() : null),',
      "};",
    ].join("\n"),
    "lib-shared-logger":
      "export class Logger { warn() {} info() {} error() {} debug() {} }",
    "lib-shared-core":
      'export const AppRootTag = { BODY: "body", HTML: "html" };',
    jquery: "export default undefined;",
  };
  return {
    name: "apty-dap-externals",
    setup(builder) {
      builder.onResolve(
        {
          filter:
            /^(lib-client-utilities|lib-shared-logger|lib-shared-core|jquery)$/,
        },
        (args) => ({ path: args.path, namespace: "apty-stub" }),
      );
      builder.onLoad({ filter: /.*/, namespace: "apty-stub" }, (args) => ({
        contents: virtual[args.path],
        loader: "js",
        resolveDir: ROOT,
      }));
      builder.onResolve({ filter: /^lodash-es(\/.*)?$/ }, (args) => ({
        path: join(
          lodash,
          args.path === "lodash-es" ? "lodash.js" : `${args.path.slice(10)}.js`,
        ),
      }));
      builder.onResolve({ filter: /^zod$/ }, () => ({
        path: join(storePackage("zod"), "index.cjs"),
      }));
    },
  };
}

async function bundleDap(dap) {
  const lib = (path) => JSON.stringify(join(dap, "packages/libs", path));
  const entry = `
import { createSelector } from ${lib("client/element-identification/src/selector.ts")};
import { getIdentifiedElement } from ${lib("client/element-identification/src/element-identification.ts")};
import { createSelectorOptions, initOptions } from ${lib("client/element-identification/src/options.ts")};
import { toSelectorCustomConfig } from ${lib("client/tool-items-content-script/src/common/element-identification/selector-config.ts")};
import { ApplicationPropertiesMapper } from ${lib("client/tool-items-schema/src/mappers/application.mapper.ts")};
import { mergeDomConfig } from ${lib("shared/contracts/src/accounts/application-config/dom-config.merge.ts")};
import { compilePartialSelectorConditions } from ${lib("shared/contracts/src/accounts/application-config/partial-selector-conditions.ts")};
import { composedElements, INTERACTIVE_SELECTOR, isFrameElement, isLayoutFree, shadowHostPath } from ${JSON.stringify(join(FIXTURES, "walk.ts"))};

window.__aptyDapVectors = (entry) => {
  const domConfig = entry.preset ? mergeDomConfig(entry.preset, entry.config) : entry.config;
  const rows = domConfig.partialSelectorsConditions;
  if (rows.length && domConfig.partialSelectorsFunction !== compilePartialSelectorConditions(rows).partialSelectorsFunction) {
    throw new Error(entry.id + ": partialSelectorsFunction is not what its rows compile to");
  }
  const properties = ApplicationPropertiesMapper({
    id: "app",
    code: "app",
    defaultThemeId: null,
    config: {
      domConfig,
      widgetConfig: { workflow: { workflowAdvanceOnClickEventType: "click", enableFocusLock: false, workflowWaitTime: null } },
    },
  });
  const selectionOptions = properties.config.elementSelectionOptions;
  // element-identification.service.ts:148-153 and :137-146
  const base = createSelectorOptions(toSelectorCustomConfig(selectionOptions));
  const capture = (element, overrides = {}) =>
    createSelector(element, { ...initOptions({ root: element.ownerDocument, ...base, ...overrides }), format: "css", useTextOnly: false });
  const all = composedElements(document);
  const indexOf = (element) => (element ? all.indexOf(element) : null);
  const elements = [];
  const frames = [];
  all.forEach((element, index) => {
    if (element.matches(INTERACTIVE_SELECTOR)) {
      const selector = capture(element);
      const shadowRoots = shadowHostPath(element).map((host) => capture(host));
      // element-identification.service.ts:44-70
      const found = getIdentifiedElement(
        { selector, shadowRoots, containers: [], screenToken: null },
        { ...initOptions({ root: element.ownerDocument, ...base }), format: "css" },
        { containerThreshold: 0.75, dynamic: false, dynamicTest: false },
      );
      elements.push({ index, tag: element.tagName.toLowerCase(), selector, shadowRoots, found: indexOf(found) });
    }
    if (isFrameElement(element)) {
      // element-identification.service.ts:126-135
      const frameSelector = selectionOptions.frameSelectorTagOnly
        ? element.tagName.toLowerCase()
        : capture(element, { strictUniqueness: true });
      frames.push({ index, frameSelector });
    }
  });
  return {
    interactiveSelector: INTERACTIVE_SELECTOR,
    elementCount: all.length,
    tags: all.map((element) => element.tagName.toLowerCase()),
    layoutFree: isLayoutFree(document),
    elements,
    frames,
  };
};
`;
  const result = await build({
    stdin: { contents: entry, resolveDir: ROOT, loader: "ts" },
    bundle: true,
    write: false,
    format: "iife",
    platform: "browser",
    target: "chrome120",
    tsconfigRaw: {},
    logLevel: "silent",
    plugins: [replacements(dap)],
  });
  return result.outputFiles[0].text;
}

export function fixtureNames() {
  return readdirSync(FIXTURES)
    .filter((name) => name.endsWith(".html"))
    .sort();
}

export function readConfigs() {
  return JSON.parse(readFileSync(join(FIXTURES, "configs.json"), "utf8"))
    .configs;
}

/** A page that serves the fixtures from one origin, so srcdoc frames are same-origin and reachable. */
export async function openFixturePage(browser) {
  const page = await browser.newPage();
  await page.route(`${FIXTURE_ORIGIN}/**`, (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    const path = join(FIXTURES, name);
    return name.endsWith(".html") && existsSync(path)
      ? route.fulfill({
          contentType: "text/html",
          body: readFileSync(path, "utf8"),
        })
      : route.fulfill({ status: 404, body: "" });
  });
  return page;
}

export async function loadFixture(page, name, script) {
  await page.goto(`${FIXTURE_ORIGIN}/${name}`, { waitUntil: "load" });
  const tag = await page.addScriptTag({ content: script });
  // The harness's own script must not count among the fixture's elements.
  await tag.evaluate((element) => element.remove());
}

async function main() {
  const dapArg = process.argv[2];
  if (!dapArg) {
    console.error(
      "usage: node tooling/scripts/apty-engine-vectors.mjs <path-to-apty-dap>",
    );
    process.exit(2);
  }
  const dap = resolve(dapArg);
  const commit = headCommit(dap);
  const script = await bundleDap(dap);
  const configs = readConfigs();
  const browser = await chromium.launch({
    executablePath: chromiumExecutable(),
  });
  const fixtures = {};
  let interactiveSelector;
  try {
    const page = await openFixturePage(browser);
    for (const name of fixtureNames()) {
      const runs = {};
      let layout;
      for (const entry of configs) {
        await loadFixture(page, name, script);
        const run = await page.evaluate(
          (e) => window.__aptyDapVectors(e),
          entry,
        );
        interactiveSelector = run.interactiveSelector;
        layout ??= {
          elementCount: run.elementCount,
          tags: run.tags,
          layoutFree: run.layoutFree,
        };
        runs[entry.id] = { elements: run.elements, frames: run.frames };
      }
      fixtures[name] = { ...layout, configs: runs };
      const count = Object.values(runs).reduce(
        (sum, run) => sum + run.elements.length + run.frames.length,
        0,
      );
      console.log(`${name}: ${layout.elementCount} elements, ${count} vectors`);
    }
  } finally {
    await browser.close();
  }
  const output = {
    generator: "tooling/scripts/apty-engine-vectors.mjs",
    aptyDapCommit: commit,
    interactiveSelector,
    fixtures,
  };
  writeFileSync(OUTPUT, `${JSON.stringify(output, null, 1)}\n`);
  execFileSync(
    join(ROOT, "node_modules/.bin/biome"),
    ["format", "--write", OUTPUT],
    {
      stdio: "ignore",
    },
  );
  console.log(`wrote ${OUTPUT} (apty-dap ${commit})`);
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main();
}
