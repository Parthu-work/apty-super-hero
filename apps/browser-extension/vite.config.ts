import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { crx, type ManifestV3Export } from "@crxjs/vite-plugin";
import react from "@vitejs/plugin-react";
import { build, defineConfig, normalizePath, type Plugin } from "vite";
import { viteStaticCopy } from "vite-plugin-static-copy";
import manifest from "./manifest.json";

const CONSOLE_BRIDGE = normalizePath(
  path.resolve(__dirname, "src/entrypoints/content/console-bridge.ts"),
);
/** Must equal `CONSOLE_BRIDGE_FILE` in browser-runtime's `runtime/page-hooks-registration.ts` (checked by validate-manifest.mjs). */
const CONSOLE_BRIDGE_FILE = "content/console-bridge.js";

const REGEX_WORKER = normalizePath(
  path.resolve(
    __dirname,
    "../../packages/browser-runtime/src/apty/regex/regex-worker.ts",
  ),
);
/** Must equal `REGEX_WORKER_FILE` in browser-runtime's `apty/regex/runner.ts` (checked by validate-manifest.mjs). */
const REGEX_WORKER_FILE = "workers/regex-worker.js";

/**
 * Emit a script as one self-contained file at a fixed path, for code that
 * is started by its path rather than imported:
 * - the MAIN-world console bridge. It is not a manifest content script: the
 *   service worker registers it with `chrome.scripting.registerContentScripts`,
 *   so the user can turn it off or exclude sites
 *   (`runtime/page-hooks-registration.ts`, which holds the same path).
 *   Self-contained because it must hook `console` before the page's own
 *   scripts run, with no async loader;
 * - the regex worker (`apty/regex/runner.ts`), a classic worker.
 */
function emittedScript(entry: string, fileName: string): Plugin {
  return {
    name: `apty:emit:${fileName}`,
    apply: "build",
    async generateBundle() {
      const result = await build({
        configFile: false,
        logLevel: "warn",
        build: {
          write: false,
          minify: false,
          lib: { entry, formats: ["iife"], name: "aptyEmitted" },
        },
      });
      const [output] = Array.isArray(result) ? result : [result];
      if (!("output" in output)) throw new Error("Unexpected watcher output");
      this.emitFile({
        type: "asset",
        fileName,
        source: output.output[0].code,
      });
    },
  };
}

/** Ship the licence and the third-party notices at the package root (R4). */
function emittedLicences(): Plugin {
  const files = {
    LICENSE: path.resolve(__dirname, "../../LICENSE"),
    "THIRD_PARTY_NOTICES.txt": path.resolve(
      __dirname,
      "THIRD_PARTY_NOTICES.txt",
    ),
  };
  return {
    name: "apty:licences",
    apply: "build",
    generateBundle() {
      for (const [fileName, source] of Object.entries(files)) {
        this.emitFile({
          type: "asset",
          fileName,
          source: readFileSync(source, "utf8"),
        });
      }
    },
  };
}

/** The commit a build is made from, for evidence bundles; empty outside a git checkout. */
function buildCommit(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 12);
  try {
    return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    return "";
  }
}

// https://vitejs.dev/config/
export default defineConfig(() => ({
  define: {
    "import.meta.env.VITE_APTY_AGENT_COMMIT": JSON.stringify(buildCommit()),
    // "1" only in the E2E policy build (tooling/e2e/policy-build.mjs): a
    // literal either way, so a production build drops the seam's code.
    "import.meta.env.VITE_APTY_E2E_POLICY_SEAM": JSON.stringify(
      process.env.VITE_APTY_E2E_POLICY_SEAM === "1" ? "1" : "",
    ),
    // agent-core's STORE_BUILD (tooling/scripts/build-store-package.mjs).
    __APTY_STORE_BUILD__: JSON.stringify(process.env.APTY_STORE_BUILD === "1"),
  },
  plugins: [
    react(),
    emittedScript(CONSOLE_BRIDGE, CONSOLE_BRIDGE_FILE),
    // Tenant and page regular expressions run only here, where a match that
    // runs too long is stopped (owner decision, 2026-11-28).
    emittedScript(REGEX_WORKER, REGEX_WORKER_FILE),
    emittedLicences(),
    crx({ manifest: manifest as unknown as ManifestV3Export }),
    viteStaticCopy({
      targets: [
        {
          src: "assets/*",
          dest: "assets",
        },
        // manifest.json's storage.managed_schema (KB-RAG K22).
        { src: "managed-schema.json", dest: "." },
      ],
    }),
  ],
  // Optimize dependencies - hooks are now properly isolated
  optimizeDeps: {
    // No longer need to exclude hooks since they're not in the main export path
    include: ["react", "react-dom"],
  },
  resolve: {
    // Dedupe React to ensure single instance across all chunks
    dedupe: ["react", "react-dom", "react/jsx-runtime"],
    alias: [
      // The demotion E2E's build only (tooling/e2e/rule-demotion): the rule
      // registry written by rule-registry.mjs --out from a synthetic CSV.
      ...(process.env.VITE_APTY_E2E_POLICY_SEAM === "1" &&
      process.env.APTY_E2E_RULE_REGISTRY
        ? [
            {
              find: /^\.\/registry-data\.js$/,
              replacement: path.resolve(process.env.APTY_E2E_RULE_REGISTRY),
            },
          ]
        : []),
      { find: "~", replacement: path.resolve(__dirname, "./src") },
      { find: "@", replacement: path.resolve(__dirname, "./") },
      // Point to workspace packages source code directly for better dev experience
      {
        find: "@apty/agent-core",
        replacement: path.resolve(
          __dirname,
          "../../packages/agent-core/src/index.ts",
        ),
      },
      {
        find: /^@apty\/ui\/(.*)$/,
        replacement: path.resolve(__dirname, "../../packages/ui/src/$1"),
      },
      {
        find: "@apty/ui",
        replacement: path.resolve(__dirname, "../../packages/ui/src/index.ts"),
      },
      {
        find: /^@apty\/browser-runtime\/(.*)$/,
        replacement: path.resolve(
          __dirname,
          "../../packages/browser-runtime/src/$1",
        ),
      },
      {
        find: "@apty/browser-runtime",
        replacement: path.resolve(
          __dirname,
          "../../packages/browser-runtime/src/index.ts",
        ),
      },
      {
        find: /^@apty\/dom-snapshot\/(.*)$/,
        replacement: path.resolve(
          __dirname,
          "../../packages/dom-snapshot/src/$1",
        ),
      },
      {
        find: "@apty/dom-snapshot",
        replacement: path.resolve(
          __dirname,
          "../../packages/dom-snapshot/src/index.ts",
        ),
      },
    ],
  },
  css: {
    postcss: "./postcss.config.js", // Use config file instead of inline
    devSourcemap: true, // Enable sourcemaps for debugging
  },
  build: {
    rollupOptions: {
      input: {
        // Note: sidepanel entry is handled by @crxjs/vite-plugin via manifest.json
        // side_panel.default_path -> src/entrypoints/sidepanel/index.html -> ./index.tsx
        options: path.resolve(__dirname, "src/entrypoints/options/index.html"),
      },
    },
    // Ensure CSS is extracted properly
    cssCodeSplit: false,
  },
  server: {
    port: 5173,
    strictPort: true,
    hmr: {
      port: 5173,
      // Improve HMR reliability
      overlay: true,
    },
    // Force watch Tailwind files for better HMR
    watch: {
      ignored: ["!**/node_modules/@tailwindcss/**"],
    },
  },
}));
