/**
 * Every place in the extension that opens a network connection is listed
 * here with where it goes, and docs/security/DATA_FLOW.md has a row for each
 * one that leaves the browser. A new call site, or one that starts sending
 * cookies to Apty, fails.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { globSync } from "tinyglobby";
import ts from "typescript";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

/** `leaves`: the row of DATA_FLOW.md's table; `stays`: why nothing leaves the browser. */
const TARGETS = {
  "apps/browser-extension/src/services/ai-provider.ts": {
    leaves: "AI provider",
  },
  "apps/browser-extension/src/services/model-list.ts": {
    leaves: "AI provider",
  },
  "packages/browser-runtime/src/apty/ask-dapty/client.ts": {
    leaves: "Ask Dapty",
    apty: "POST",
  },
  "packages/browser-runtime/src/apty/replay/content-source.ts": {
    leaves: "Apty's content host",
    apty: "GET",
  },
  "packages/browser-runtime/src/apty/probes/client-update.ts": {
    leaves: "The Apty Client's update file",
    apty: "GET",
  },
  "packages/browser-runtime/src/apty/service-worker-diagnostics.ts": {
    leaves: "Diagnostic endpoint",
  },
  "packages/browser-runtime/src/vm/skill-api.ts": { leaves: "Skill scripts" },
  "packages/agent-core/src/tools/http-fetch.ts": {
    stays: "exported for other hosts; the extension does not register it",
  },
  "packages/browser-runtime/src/ws-bridge/ws-mcp-server.ts": {
    stays: "the MCP daemon on this computer",
  },
  "packages/browser-runtime/src/ws-bridge/ws-transport.ts": {
    stays: "the MCP daemon on this computer",
  },
  "packages/browser-runtime/src/apty/probes/page-readers.ts": {
    stays: "a chrome-extension:// file",
  },
  "packages/browser-runtime/src/tools/screenshot.ts": {
    stays: "a data: URL",
  },
  "packages/ui/src/components/ai-elements/prompt-input.tsx": {
    stays: "a blob: URL",
  },
};

const CALLS = new Set(["fetch", "fetchImpl", "importScripts", "sendBeacon"]);
const MADE = new Set(["XMLHttpRequest", "WebSocket", "EventSource", "Worker"]);

const nameOf = (node) =>
  ts.isIdentifier(node)
    ? node.text
    : ts.isPropertyAccessExpression(node)
      ? node.name.text
      : ts.isParenthesizedExpression(node)
        ? nameOf(node.expression)
        : ts.isBinaryExpression(node)
          ? nameOf(node.right)
          : "";

/** The network calls in a source file, by name; a `new Worker` counts only with a remote address. */
function networkCalls(source, name = "a.tsx") {
  const file = ts.createSourceFile(
    name,
    source,
    ts.ScriptTarget.Latest,
    true,
    name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found = [];
  const visit = (node) => {
    if (ts.isCallExpression(node) && CALLS.has(nameOf(node.expression))) {
      found.push(nameOf(node.expression));
    }
    if (ts.isNewExpression(node) && MADE.has(nameOf(node.expression))) {
      const made = nameOf(node.expression);
      if (made !== "Worker" || /https?:/.test(node.getText())) found.push(made);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

const read = (path) => readFileSync(`${ROOT}${path}`, "utf8");

const calling = globSync(
  ["packages/*/src/**/*.{ts,tsx}", "apps/browser-extension/src/**/*.{ts,tsx}"],
  { cwd: ROOT, ignore: ["**/*.test.*", "**/*test-utils*", "**/dist/**"] },
)
  .filter((path) => networkCalls(read(path), path).length > 0)
  .sort();

describe("where the extension sends requests", () => {
  it("finds each kind of network call", () => {
    assert.deepEqual(
      networkCalls(
        'fetch(a); globalThis.fetch(b); (base ?? globalThis.fetch)(c); new WebSocket(d); navigator.sendBeacon(e); new Worker("local.js"); prefetch(f); // fetch(g)',
      ),
      ["fetch", "fetch", "fetch", "WebSocket", "sendBeacon"],
    );
  });

  it("is only the call sites listed here", () => {
    assert.deepEqual(calling, Object.keys(TARGETS).sort());
  });

  it("has a row in DATA_FLOW.md for each one that leaves the browser", () => {
    const table =
      read("docs/security/DATA_FLOW.md")
        .split("## Data that leaves the browser")[1]
        ?.split("\n## ")[0] ?? "";
    const missing = Object.entries(TARGETS).filter(
      ([path, target]) =>
        target.leaves &&
        !table
          .split("\n")
          .some((row) => row.includes(target.leaves) && row.includes(path)),
    );
    assert.deepEqual(missing, []);
  });

  it("sends no cookie to Apty, follows no redirect, and only Ask Dapty posts", () => {
    for (const [path, { apty }] of Object.entries(TARGETS)) {
      if (!apty) continue;
      const source = read(path);
      const methods = [...source.matchAll(/method: "(\w+)"/g)].map((m) => m[1]);
      assert.deepEqual([...new Set(methods)], [apty], path);
      assert.equal(
        [...source.matchAll(/credentials: "(\w[\w-]*)"/g)].every(
          (m) => m[1] === "omit",
        ) && source.includes('credentials: "omit"'),
        true,
        path,
      );
      assert.match(source, /redirect: "error"/, path);
    }
  });
});
