#!/usr/bin/env node
/**
 * Builds the Chrome Web Store package into <out-dir>: the extension built
 * with APTY_STORE_BUILD=1 (agent-core's STORE_BUILD), so it holds no tool
 * that runs code from outside the package, and its manifest without the
 * `key` the store rejects. Fails if either tool is still in the store build,
 * or if the regular build in apps/browser-extension/dist no longer shows
 * them (the check would then prove nothing).
 *
 * Usage: node tooling/scripts/build-store-package.mjs <out-dir>
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const EXTENSION = join(ROOT, "apps/browser-extension");

/** Tools that run code from outside the package: a model-written page expression, an imported skill's script. */
export const CODE_RUNNING_TOOLS = [
  "run_console_command",
  "execute_skill_script",
];

function scripts(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return scripts(path);
    return path.endsWith(".js") ? [path] : [];
  });
}

/** The code-running tools a build defines (a tool's `name:` property in its scripts). */
export function codeRunningToolsIn(dir) {
  const text = scripts(dir).map((path) => readFileSync(path, "utf8"));
  return CODE_RUNNING_TOOLS.filter((tool) => {
    const definition = new RegExp(`\\bname\\s*:\\s*["'\`]${tool}["'\`]`);
    return text.some((script) => definition.test(script));
  });
}

/** The manifest the store accepts: the same, without `key`. */
export function storeManifest(manifest) {
  const { key: _key, ...rest } = manifest;
  return rest;
}

function run(command, args, options = {}) {
  execFileSync(command, args, { stdio: "inherit", ...options });
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const outArg = process.argv[2];
  if (!outArg) {
    console.error(
      "Usage: node tooling/scripts/build-store-package.mjs <out-dir>",
    );
    process.exit(2);
  }
  const out = resolve(outArg);
  const regular = join(EXTENSION, "dist");
  if (!existsSync(join(regular, "manifest.json"))) {
    console.error(`✗ ${regular} has no build; run npm run build first`);
    process.exit(1);
  }

  run("npx", ["vite", "build", "--outDir", out, "--emptyOutDir"], {
    cwd: EXTENSION,
    env: { ...process.env, APTY_STORE_BUILD: "1" },
  });
  const manifestPath = join(out, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  writeFileSync(
    manifestPath,
    `${JSON.stringify(storeManifest(manifest), null, 2)}\n`,
  );

  const left = codeRunningToolsIn(out);
  if (left.length > 0) {
    console.error(
      `✗ The store build at ${out} still defines ${left.join(", ")}`,
    );
    process.exit(1);
  }
  const shown = codeRunningToolsIn(regular);
  if (shown.length !== CODE_RUNNING_TOOLS.length) {
    console.error(
      `✗ The regular build defines ${shown.join(", ") || "none"} of ${CODE_RUNNING_TOOLS.join(", ")}: the check no longer finds them`,
    );
    process.exit(1);
  }
  run("node", [join(ROOT, "tooling/scripts/check-dist-licences.mjs"), out]);
  run("node", [join(ROOT, "tooling/scripts/check-dist-policy.mjs"), out]);
  run("node", [
    join(ROOT, "tooling/scripts/check-extension-id.mjs"),
    "--store",
    manifestPath,
  ]);
  console.log(
    `✓ Store package at ${out}: no ${CODE_RUNNING_TOOLS.join(" or ")}, no "key"`,
  );
}
