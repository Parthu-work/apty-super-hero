/**
 * Shared helpers for the real-browser tests: launches Chromium with the
 * built extension (plus optional fixture extensions), serves test pages,
 * fakes an OpenAI-compatible model so the real agent loop can be driven
 * deterministically, and opens the real side panel UI.
 */

import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

export const ROOT = fileURLToPath(new URL("../..", import.meta.url));
/** The built extension under test; E2E_EXTENSION_DIR points at another build (e.g. main's) for comparison. */
export const EXTENSION_DIR =
  process.env.E2E_EXTENSION_DIR ?? join(ROOT, "apps/browser-extension/dist");

export function chromiumPath() {
  if (process.env.E2E_CHROMIUM_PATH) return process.env.E2E_CHROMIUM_PATH;
  if (existsSync("/opt/pw-browsers/chromium"))
    return "/opt/pw-browsers/chromium";
  const require = createRequire(
    join(ROOT, "packages/browser-runtime/package.json"),
  );
  return require("puppeteer").executablePath();
}

/**
 * A new temporary directory, by its real path: Chrome derives an unpacked
 * extension's ID from the real path, and macOS's temp directory is a symlink
 * (/var → /private/var), so `unpackedExtensionId` would otherwise be wrong.
 */
export function tempDir(prefix) {
  return realpathSync(mkdtempSync(join(tmpdir(), prefix)));
}

/** HTTP server on a random loopback port; `handler(req, res, body)`. */
export async function startServer(handler) {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => {
      body += d;
    });
    req.on("end", () => handler(req, res, body));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  server.origin = `http://127.0.0.1:${server.address().port}`;
  return server;
}

/** Serves fixed pages by path. */
export function startPageServer(pages) {
  return startServer((req, res) => {
    const page = pages[new URL(req.url, "http://x").pathname];
    if (page === undefined) {
      res.writeHead(404).end();
      return;
    }
    const isJson = req.url.endsWith(".json");
    res.writeHead(200, {
      "content-type": isJson ? "application/json" : "text/html",
    });
    res.end(typeof page === "function" ? page() : page);
  });
}

/**
 * Launch Chromium with the built Agent extension (or `extensionDir`, such
 * as the E2E policy build from policy-build.mjs) and any `extraExtensions`
 * (directories). Resolves the Agent's extension id from its service worker.
 * `profileDir` reuses a browser profile, as a browser restart does, and is
 * left in place on close for the next launch; the caller removes it.
 */
export async function launchBrowser({
  extraExtensions = [],
  extraArgs = [],
  extensionDir = EXTENSION_DIR,
  profileDir,
} = {}) {
  if (!existsSync(join(extensionDir, "manifest.json"))) {
    throw new Error("Build the extension first (npm run build).");
  }
  const userDataDir = profileDir ?? tempDir("apty-e2e-profile-");
  const all = [extensionDir, ...extraExtensions].join(",");
  // E2E_BROWSER=msedge runs the suite in installed Microsoft Edge
  // (KB-RAG K27, R6); otherwise Chromium.
  const edge = process.env.E2E_BROWSER === "msedge";
  const context = await chromium.launchPersistentContext(userDataDir, {
    ...(edge ? { channel: "msedge" } : { executablePath: chromiumPath() }),
    // E2E_HEADED=1 shows the browser while debugging a test.
    headless: process.env.E2E_HEADED !== "1",
    acceptDownloads: true,
    args: [
      `--disable-extensions-except=${all}`,
      `--load-extension=${all}`,
      ...extraArgs,
    ],
  });
  const builtInAskDapty = await routeBuiltInAskDapty(context);
  const agentWorker = await waitForWorker(context, (url) =>
    url.endsWith("/service-worker-loader.js"),
  );
  const extensionId = new URL(agentWorker.url()).host;
  await closeInstallOptionsTab(context, extensionId);
  // E2E_TRACE=<dir> records a Playwright trace of each browser into <dir>.
  const traceDir = process.env.E2E_TRACE;
  if (traceDir) {
    await context.tracing.start({ screenshots: true, snapshots: true });
  }
  return {
    context,
    extensionId,
    agentWorker,
    builtInAskDapty,
    async close() {
      if (traceDir) {
        mkdirSync(traceDir, { recursive: true });
        await context.tracing.stop({
          path: join(traceDir, `trace-${Date.now()}.zip`),
        });
      }
      await context.close();
      if (!profileDir) rmSync(userDataDir, { recursive: true, force: true });
    },
  };
}

/** The KB host the Agent asks when no policy sets `askDapty` (D-KB-DEFAULT). */
export const BUILT_IN_ASK_DAPTY_ORIGIN = "https://api.app.apty.ai";

/**
 * Ask Dapty is on by default (D-KB-DEFAULT), so every workflow case would
 * call the real ai-service. Answer it here with a give-up instead, and keep
 * what was asked so a test can check the built-in KB was used.
 */
async function routeBuiltInAskDapty(context) {
  const asked = [];
  await context.route(`${BUILT_IN_ASK_DAPTY_ORIGIN}/**`, (route) => {
    const request = route.request();
    asked.push({
      method: request.method(),
      url: request.url(),
      body: request.postData() ?? "",
    });
    return route.fulfill({
      status: 200,
      headers: { "content-type": "text/event-stream" },
      body: `data: ${JSON.stringify({
        type: "done",
        reply:
          "I couldn't find information about that in the available documentation. Could you rephrase, or check with your team?",
        suggestions: [],
      })}\n\n`,
    });
  });
  return asked;
}

/**
 * The extension opens its Options page on install. Close that tab first, or
 * a test opening Options at the same moment gets its navigation interrupted
 * when Chrome reuses the tab.
 */
async function closeInstallOptionsTab(context, extensionId) {
  const isOptions = (page) =>
    page.url().startsWith(`chrome-extension://${extensionId}/`) &&
    page.url().includes("/options/");
  const page =
    context.pages().find(isOptions) ??
    (await context
      .waitForEvent("page", { predicate: isOptions, timeout: 5000 })
      .catch(() => undefined));
  await page?.close();
}

export async function waitForWorker(context, predicate, timeout = 20_000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const found = context.serviceWorkers().find((w) => predicate(w.url()));
    if (found) return found;
    await context
      .waitForEvent("serviceworker", { timeout: 1000 })
      .catch(() => undefined);
  }
  throw new Error("Service worker did not start");
}

/** An extension page of the Agent, for calling chrome.* APIs. */
export async function extensionPage(
  browser,
  path = "src/entrypoints/options/index.html",
) {
  const page = await browser.context.newPage();
  await page.goto(`chrome-extension://${browser.extensionId}/${path}`);
  return page;
}

// ---------------------------------------------------------------------------
// Mock model
// ---------------------------------------------------------------------------

function sse(res, chunks) {
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const c of chunks) res.write(`data: ${JSON.stringify(c)}\n\n`);
  res.end("data: [DONE]\n\n");
}

function chunk(delta, finish = null) {
  return {
    id: "mock",
    object: "chat.completion.chunk",
    created: 1,
    model: "mock",
    choices: [{ index: 0, delta, finish_reason: finish }],
  };
}

/**
 * OpenAI-compatible chat-completions endpoint driven by `respond(request)`,
 * which returns (or resolves to) `{ tool: name, args }` to make a tool call,
 * `{ text }` to answer, or `{ error: { status, message } }` to refuse.
 * Streaming requests get SSE, others a JSON completion; a streamed `{ text,
 * hold }` sends the text and ends the stream only once the `hold` promise
 * settles. Every request body is kept in
 * `requests`. `GET /v1/models` answers `models` (set with `serveModels`);
 * its requests' Authorization headers are kept in `modelListAuth`.
 */
export async function startMockModel() {
  let respond = () => ({ text: "No script set." });
  let models = { status: 200, body: { object: "list", data: [] } };
  let callCount = 0;
  const requests = [];
  const modelListAuth = [];
  const server = await startServer(async (req, res, body) => {
    if (req.method === "GET" && req.url.endsWith("/models")) {
      modelListAuth.push(req.headers.authorization ?? null);
      res.writeHead(models.status, { "content-type": "application/json" });
      res.end(JSON.stringify(models.body));
      return;
    }
    if (!req.url.endsWith("/chat/completions")) {
      res.writeHead(404).end();
      return;
    }
    const request = JSON.parse(body);
    requests.push(request);
    const reply = await respond(request, requests.length);
    if (reply.error) {
      res.writeHead(reply.error.status, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          error: {
            message: reply.error.message,
            type: "invalid_request_error",
          },
        }),
      );
      return;
    }
    if (!request.stream) {
      callCount += 1;
      const message = reply.tool
        ? {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: `call_${callCount}`,
                type: "function",
                function: {
                  name: reply.tool,
                  arguments: JSON.stringify(reply.args ?? {}),
                },
              },
            ],
          }
        : { role: "assistant", content: reply.text };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          id: "mock",
          object: "chat.completion",
          created: 1,
          model: request.model,
          choices: [
            {
              index: 0,
              message,
              finish_reason: reply.tool ? "tool_calls" : "stop",
            },
          ],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        }),
      );
      return;
    }
    if (reply.tool) {
      callCount += 1;
      sse(res, [
        chunk({
          role: "assistant",
          tool_calls: [
            {
              index: 0,
              id: `call_${callCount}`,
              type: "function",
              function: {
                name: reply.tool,
                arguments: JSON.stringify(reply.args ?? {}),
              },
            },
          ],
        }),
        chunk({}, "tool_calls"),
      ]);
      return;
    }
    if (reply.hold) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write(
        `data: ${JSON.stringify(chunk({ role: "assistant", content: reply.text }))}\n\n`,
      );
      await reply.hold;
      res.end(`data: ${JSON.stringify(chunk({}, "stop"))}\n\ndata: [DONE]\n\n`);
      return;
    }
    sse(res, [
      chunk({ role: "assistant", content: reply.text }),
      chunk({}, "stop"),
    ]);
  });
  return {
    server,
    requests,
    baseUrl: `${server.origin}/v1`,
    script(fn) {
      respond = fn;
      requests.length = 0;
    },
    serveModels(status, body) {
      models = { status, body };
      modelListAuth.length = 0;
    },
    modelListAuth,
    close: () => server.close(),
  };
}

/**
 * Tool results from the current turn (after the last user message), newest
 * last, parsed when JSON. Earlier turns of the same chat are ignored.
 */
export function toolResults(request) {
  const messages = request.messages ?? [];
  const lastUser = messages.findLastIndex((m) => m.role === "user");
  return messages
    .slice(lastUser + 1)
    .filter((m) => m.role === "tool")
    .map((m) => {
      const text =
        typeof m.content === "string" ? m.content : JSON.stringify(m.content);
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    });
}

/**
 * The common two-step script: call one tool, then answer with
 * `RESULT:` + the tool result so the test can read it in the UI too.
 */
export function callToolThenReport(tool, args) {
  return (request) => {
    const results = toolResults(request);
    if (results.length === 0) return { tool, args };
    return { text: `RESULT: ${JSON.stringify(results.at(-1)).slice(0, 400)}` };
  };
}

// ---------------------------------------------------------------------------
// Side panel
// ---------------------------------------------------------------------------

/**
 * Open the real side panel UI in a background tab of the same window as
 * `targetPage`, configured to use `model`, with `targetPage` active so the
 * conversation binds to it exactly as the docked side panel would.
 */
export async function openSidePanel(browser, model, targetPage, settings = {}) {
  const panel = await extensionPage(
    browser,
    "src/entrypoints/sidepanel/index.html",
  );
  panel.consoleErrors = [];
  panel.on("console", (m) => {
    if (m.type() === "error") panel.consoleErrors.push(m.text());
  });
  await panel.evaluate(
    async ({ baseUrl, settings }) => {
      await chrome.storage.local.set({
        apty_settings: {
          aiProvider: "custom",
          aiHost: baseUrl,
          aiToken: "e2e-key",
          aiModel: "mock-model",
          providerEnabled: true,
          ...settings,
        },
      });
    },
    { baseUrl: model.baseUrl, settings },
  );
  await panel.reload();
  await panel.locator("textarea").first().waitFor();
  await targetPage.bringToFront();
  return panel;
}

/**
 * Stores `conversation` (a `ConversationData`) where the panel keeps its
 * chats, as the most recent one, then opens it from the menu's recent
 * chats.
 */
export async function openStoredConversation(panel, conversation) {
  await panel.evaluate(
    (conversation) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("apty-conversations-db", 1);
        open.onupgradeneeded = () => {
          open.result
            .createObjectStore("conversations", { keyPath: "id" })
            .createIndex("updatedAt", "updatedAt", { unique: false });
        };
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction("conversations", "readwrite");
          // Just used, so the five-chat limit keeps it over earlier tests' chats.
          const now = Date.now();
          tx.objectStore("conversations").put({
            ...conversation,
            createdAt: now,
            updatedAt: now,
          });
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
    conversation,
  );
  await panel.getByRole("button", { name: "Menu", exact: true }).click();
  const menu = panel.getByRole("dialog", { name: "Menu" });
  await menu
    .getByRole("button", {
      name: new RegExp(`^${escapeRegExp(conversation.title)}`),
    })
    .click();
  await menu.waitFor({ state: "hidden" });
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Opens a tool page (DOM health, DOM config, Connections) from the side panel's menu. */
export async function openToolPage(panel, name) {
  await panel.getByRole("button", { name: "Menu", exact: true }).click();
  // A row's name ends with its status badge, if it has one.
  await panel
    .getByRole("dialog", { name: "Menu" })
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .click();
  await panel.getByRole("region", { name, exact: true }).waitFor();
}

/** The case chip in the side panel's header (KB-RAG K29, L1). */
export function caseChip(panel) {
  return panel.getByTestId("case-chip").filter({ visible: true });
}

/** The full id of the case the header's chip shows, once it shows one. */
export async function shownCaseId(panel, timeout = 30_000) {
  const chip = caseChip(panel);
  await chip.waitFor({ timeout });
  return chip.getAttribute("data-case-id");
}

/** Opens the case chip's menu (Copy case id, New case, Close case…, Open in Cases). */
export async function openCaseMenu(panel) {
  await caseChip(panel).click();
  const menu = panel.getByRole("menu");
  await menu.waitFor();
  return menu;
}

export async function sendChat(panel, text) {
  const box = panel.locator("textarea").first();
  await box.fill(text);
  await box.press("Enter");
}

/**
 * Send `text` and resolve once a new reply matching `pattern` appears
 * (earlier replies in the same chat do not count). `whileWaiting` runs
 * after sending, e.g. to answer an approval prompt.
 */
export async function chatAndWait(
  panel,
  text,
  { pattern = /^RESULT:/, timeout = 60_000, whileWaiting } = {},
) {
  const replies = panel.getByText(pattern);
  const before = await replies.count();
  await sendChat(panel, text);
  await whileWaiting?.();
  const deadline = Date.now() + timeout;
  while ((await replies.count()) <= before) {
    if (Date.now() > deadline) {
      throw new Error(`No new reply matching ${pattern} to "${text}"`);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return replies.last().innerText();
}

// ---------------------------------------------------------------------------
// Fake Apty Client extensions
// ---------------------------------------------------------------------------

const CLIENT_BACKGROUND = `
const MODE = __MODE__;
const AGENT_ID = __AGENT_ID__;
const SEGMENTS = Array.from({ length: 206 }, (_, i) => ({
  id: 4000 + i,
  name: "segment-" + i,
  description: "Segment number " + i + " ".repeat(400),
}));
const RESOURCES = [
  { requestId: "r1", url: "https://cdn.apty.example/config/segment.json", method: "GET", status: 200, mimeType: "application/json", timestamp: Date.now() },
  { requestId: "r2", url: "https://cdn.apty.example/config/themes.json", method: "GET", status: 403, mimeType: "application/json", timestamp: Date.now() },
  { requestId: "r3", url: "https://cdn.apty.example/users/4815162342.json", method: "GET", status: 200, mimeType: "application/json", timestamp: Date.now() },
  { requestId: "r4", url: "https://cdn.apty.example/config/missing.json", method: "GET", status: 404, mimeType: "application/json", timestamp: Date.now() },
  { requestId: "r5", url: "https://cdn.apty.example/config/flows.json", method: "POST", failed: true, errorText: "net::ERR_CONNECTION_RESET", timestamp: Date.now() },
];
// Which bodies the Agent asked for, read by tests through the worker.
globalThis.bodyRequests = [];
const BODIES = {
  r1: JSON.stringify(SEGMENTS),
  r2: JSON.stringify({ error: "Forbidden", reason: "token expired" }),
  r3: JSON.stringify({ userId: 4815162342, theme: "dark", language: "en-GB" }),
  r4: JSON.stringify({ error: "Not Found", path: "/config/missing.json" }),
};
chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  if (sender.id !== AGENT_ID || MODE === "bridge-missing") return false;
  switch (message?.type) {
    case "apty-debug-agent:get-service-worker-status":
      sendResponse({ running: true, lastActivity: Date.now() });
      return true;
    case "apty-debug-agent:get-service-worker-logs":
      sendResponse({ logs: [
        { level: "error", message: "Failed to load themes.json: 403", timestamp: Date.now() },
        { level: "log", message: "widget initialised", timestamp: Date.now() },
      ] });
      return true;
    case "apty-debug-agent:list-observed-resources":
      sendResponse({ resources: RESOURCES });
      return true;
    case "apty-debug-agent:get-resource-body":
      globalThis.bodyRequests.push(message.requestId);
      sendResponse(BODIES[message.requestId]
        ? { found: true, body: BODIES[message.requestId], base64Encoded: false }
        : { found: false });
      return true;
    default:
      return false;
  }
});
`;

/**
 * Write a fake Apty Client extension. `mode`: "working" answers the whole
 * contract; "bridge-missing" lists the Agent but answers nothing;
 * "not-allowlisted" allow-lists a different extension only. (With no
 * `externally_connectable` key at all, Chrome lets every extension in.)
 */
export function writeFakeClient(dir, mode, agentId, product = "Client") {
  mkdirSync(dir, { recursive: true });
  const manifest = {
    manifest_version: 3,
    name: `Apty ${product} E2E (${mode})`,
    version: "1.0.0",
    background: { service_worker: "background.js" },
    externally_connectable: {
      ids: [mode === "not-allowlisted" ? "a".repeat(32) : agentId],
    },
  };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  writeFileSync(
    join(dir, "background.js"),
    CLIENT_BACKGROUND.replace("__MODE__", JSON.stringify(mode)).replace(
      "__AGENT_ID__",
      JSON.stringify(agentId),
    ),
  );
  return dir;
}

/**
 * A fake Apty Client that reports `files` (name to JSON text) as the content
 * files of one 5.x environment and serves their bodies, the way the real
 * Client's service worker would once it answers the Agent's requests.
 */
export function writeContentClient(dir, agentId, files, { logs = [] } = {}) {
  mkdirSync(dir, { recursive: true });
  const base =
    "https://client.apty.example/tenant-0f000000-0000-7000-8000-000000000000/app-0a000000-0000-7000-8000-000000000001/env-0e000000-0000-7000-8000-000000000002";
  const names = Object.keys(files);
  const resources = names.map((name, i) => ({
    requestId: `c${i + 1}`,
    url: `${base}/${name}?timestamp=${i + 1}`,
    method: "GET",
    status: 200,
    mimeType: "application/json",
    timestamp: i + 1,
    hasBody: true,
  }));
  const bodies = Object.fromEntries(
    names.map((name, i) => [`c${i + 1}`, files[name]]),
  );
  writeFileSync(
    join(dir, "manifest.json"),
    JSON.stringify(
      {
        manifest_version: 3,
        name: "Apty Client E2E (content)",
        version: "1.0.0",
        background: { service_worker: "background.js" },
        externally_connectable: { ids: [agentId] },
      },
      null,
      2,
    ),
  );
  writeFileSync(
    join(dir, "background.js"),
    `const AGENT_ID = ${JSON.stringify(agentId)};
const RESOURCES = ${JSON.stringify(resources)};
const BODIES = ${JSON.stringify(bodies)};
chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  if (sender.id !== AGENT_ID) return false;
  switch (message?.type) {
    case "apty-debug-agent:get-service-worker-status":
      sendResponse({ running: true, lastActivity: Date.now() });
      return true;
    case "apty-debug-agent:get-service-worker-logs":
      sendResponse({ logs: ${JSON.stringify(logs)} });
      return true;
    case "apty-debug-agent:list-observed-resources":
      sendResponse({ resources: RESOURCES });
      return true;
    case "apty-debug-agent:get-resource-body":
      sendResponse(BODIES[message.requestId]
        ? { found: true, body: BODIES[message.requestId], base64Encoded: false }
        : { found: false });
      return true;
    default:
      return false;
  }
});
`,
  );
  return dir;
}

/**
 * A helper extension with the `management` permission. Disabling and
 * re-enabling the Agent through it orphans the Agent's content scripts in
 * already-open tabs, exactly like an extension update does; Chrome does not
 * re-inject declared content scripts into those tabs.
 * (`chrome.runtime.reload()` leaves a --load-extension extension unloaded
 * in headless Chromium, so it can't be used for this.)
 */
export function writeRestartHelper(dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "manifest.json"),
    JSON.stringify({
      manifest_version: 3,
      name: "Apty E2E restart helper",
      version: "1.0.0",
      permissions: ["management"],
      background: { service_worker: "background.js" },
    }),
  );
  writeFileSync(
    join(dir, "background.js"),
    "self.restartExtension = async (id) => { await chrome.management.setEnabled(id, false); await chrome.management.setEnabled(id, true); };",
  );
  return dir;
}

/** Disable and re-enable the Agent via the helper from `writeRestartHelper`. */
export async function restartAgent(browser, helperDir) {
  const helperId = unpackedExtensionId(helperDir);
  const helper = await waitForWorker(browser.context, (url) =>
    url.includes(helperId),
  );
  await helper.evaluate((id) => self.restartExtension(id), browser.extensionId);
  await new Promise((r) => setTimeout(r, 1500));
}

/**
 * The Apty peer ID saved in this profile. A peer row shows Connect until its
 * saved ID has loaded, so tests decide whether to disconnect from this, not
 * from what the row shows at that moment.
 */
export function savedPeerId(page, peer) {
  return page.evaluate(async (peer) => {
    const { "apty-integration-config": config = {} } =
      await chrome.storage.local.get("apty-integration-config");
    return peer === "client"
      ? config.clientExtensionId
      : (config.peers?.studio?.extensionId ?? config.studioExtensionId);
  }, peer);
}

/** Chrome's id for an unpacked extension without a `key`: derived from its absolute path. */
export function unpackedExtensionId(dir) {
  return [...createHash("sha256").update(dir).digest("hex").slice(0, 32)]
    .map((c) => String.fromCharCode(97 + Number.parseInt(c, 16)))
    .join("");
}

/**
 * The ID of the unpacked/enterprise package, pinned by the manifest `key`.
 * The Web Store package has no `key` and gets the store's ID (D2; see
 * docs/integrations/apty/README.md#extension-ids).
 */
export const AGENT_EXTENSION_ID = "bpiondflhhdplemamgggcdajclmoeple";

// ---------------------------------------------------------------------------
// Accessibility
// ---------------------------------------------------------------------------

let axeSource;

/**
 * Run axe-core on `page` (an extension page or a web page) and return the
 * violations of impact `serious` or `critical`, each with its rule, help
 * text and the selectors of the offending nodes. axe is evaluated through
 * the DevTools protocol, so extension-page CSP does not block it.
 */
export async function runAxe(page, { disableRules = [] } = {}) {
  axeSource ??= readFileSync(
    createRequire(import.meta.url).resolve("axe-core"),
    "utf8",
  );
  if (!(await page.evaluate(() => typeof window.axe === "object"))) {
    await page.evaluate(axeSource);
  }
  // Contrast is only meaningful once CSS transitions have settled (a
  // button switching variants animates through intermediate colours). They
  // are finished, not awaited: in headless Chrome a theme switch with a
  // menu open can leave every transition pending for minutes, frames or not.
  await page.evaluate(() => {
    for (const animation of document.getAnimations()) {
      if (animation.effect?.getTiming().iterations !== Infinity) {
        animation.finish();
      }
    }
  });
  const violations = await page.evaluate(async (disabled) => {
    const result = await window.axe.run(document, {
      resultTypes: ["violations"],
      rules: Object.fromEntries(disabled.map((id) => [id, { enabled: false }])),
    });
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.map((n) => ({
        target: n.target.join(" "),
        html: n.html.slice(0, 300),
        summary: n.failureSummary,
      })),
    }));
  }, disableRules);
  return violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
}

/** Each serious or critical violation with its nodes' markup and axe's reason, for assertion messages. */
/**
 * Axe on `page` in the light and the dark theme (KB-RAG K27, R6): an empty
 * list, or the violations of each theme that has any.
 */
export async function axeInBothThemes(page) {
  const found = [];
  for (const theme of ["light", "dark"]) {
    await page.evaluate(
      (t) => chrome.storage.local.set({ apty_theme: t }),
      theme,
    );
    await page.waitForFunction(
      (dark) => document.documentElement.classList.contains("dark") === dark,
      theme === "dark",
    );
    for (const violation of await runAxe(page)) {
      found.push({ ...violation, help: `${theme}: ${violation.help}` });
    }
  }
  return found;
}

export function describeViolations(violations) {
  return violations
    .map(
      (v) =>
        `${v.impact} ${v.id} (${v.help}):\n${v.nodes
          .map(
            (n) =>
              `  ${n.target}\n    ${n.html.replace(/\s+/g, " ")}\n    ${(n.summary ?? "").replace(/\s+/g, " ")}`,
          )
          .join("\n")}`,
    )
    .join("\n");
}

/**
 * Opens the Details of every verdict in `region` by clicking its summary,
 * as an SE does (KB-RAG K29, D4: the checks, the causes' evidence and the
 * files read fold under Details). A region with no verdict is left as is.
 */
export async function openVerdictDetails(region) {
  const details = region.getByTestId("verdict-details");
  for (const one of await details.all()) {
    if (!(await one.evaluate((el) => el.open))) {
      await one.locator(":scope > summary").click();
    }
  }
}
