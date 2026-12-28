# Real-browser tests

`npm run test:e2e` runs the built extension in headless Chromium. Build
first (`npm run build`, which also builds the MCP bridge daemon).

| File | Covers |
|---|---|
| `agent.e2e.test.mjs` | The real side panel and agent loop against a scripted OpenAI-compatible model: the approval prompt (Allow, Deny, "Allow on this site", revoke), response-body opt-in and deny-list, a clean console, and DOM Health on a tab whose content scripts were orphaned by an extension restart. |
| `apty-client.e2e.test.mjs` | Fake Apty Client extensions (working, not allow-listed, bridge missing): the Options handshake and its messages, the agent reading a 206-item body and a 403 body, with the full-response viewer, and a bare "get segments.json" answered with no model request (the deny list included) whose evidence the model pages on a follow-up. |
| `four-x-evidence.e2e.test.mjs` | A 4.x tenant with no Apty Client (K15): an Injected-mode page (`fixtures/fake-4x-client/`) checked through "Get the evidence" (a capture and reload), and a HAR saved from the 4.x Client's service worker (no page entry) checked against the tab's page once confirmed; 4.x verdicts citing 4.x cards only, no model request. |
| `get-evidence.e2e.test.mjs` | KB-RAG K27, E8: one "Get the evidence" button picks the route the Client's mode calls for, by keyboard, axe in light and dark: a capture and reload for the fake 4.x player in Injected mode; a HAR from the service worker for the fake 5.x Client in Extension mode (a copy of `fixtures/fake-5x-client/` let onto `localhost`), checked when dropped; the route remembered for the site; no model request. |
| `se-flow-two-clients.e2e.test.mjs` | Two fake 5.x Clients (`fixtures/fake-5x-client/` copies on `localhost`) for two tenants on two content hosts: the case checks the Client whose application matches the page, with the intake asking for neither version nor tenant, and reads only content-config.json and app-urls.json from the other host. |
| `visibility-check.e2e.test.mjs` | A fake Apty Client serving synthetic 5.x content files: "not visible in the widget" answered with the check card and no model request (no Client saved, a hidden workflow, the scan of every workflow, a segment that is turned off in dark mode), axe on the card, a follow-up reaching the model with the check in its history, the widget check against the page in the tab (a pattern too specific for it, and a covered page), the logs check reading the Client's logs and a page that logs a message the KB cards name, and the selector and page checks on a page built to break each fixture selector (two matches, only in a frame, behind a shadow root, a workflow step with a generated id) and DOM Health's audit of it. |
| `dapty-capture.e2e.test.mjs` | The Ask Dapty capture layer: an injected widget's chat call on the tab's network (passively, then both bodies while recording), the same call from another extension's service worker seen by neither source, and the widget's chat panel read from its open shadow root. |
| `dapty-cdn.e2e.test.mjs` | The checks with an Apty Client that reports nothing (like 5.x, it takes every external message and answers none; no Client ID saved). The widget check reads its files from the content CDN in under 6 s. The Ask Dapty check: the Agent finds the Client from the script it injects, reads its web-accessible `player-config.json`, then the content files and the user's stored chat from a local content CDN, and shows each suggestion's outcome by id with no model request, no URL, the email masked and no credentials sent. |
| `dapty-check.e2e.test.mjs` | The Ask Dapty check: an injected widget's chat read from the page (the question passively, the answer after "Record the next Ask Dapty chat") with no model request; a fake Apty Client that recorded the widget's chat call and stored chat (Extension mode) answers "Dapty suggested a workflow but nothing opens" with the card and no model request (a suggestion not published here, one behind a visibility rule, the user's email masked, axe clean, no URL), a follow-up reaching the model with the check and no URL; and a customer's HAR from Injected mode where the chat call failed, naming the origin ai-service's CORS check rejects. |
| `har-check.e2e.test.mjs` | Menu › Check a HAR file with no Client: a synthetic HAR of the fixture files checked for a workflow and the widget with no model request (axe clean, no URL on the card), and "Ask about this result" handing the check to a new chat, sent only on Send, with no file name or URL in the request. |
| `request-limits.e2e.test.mjs` | Settings → AI → Request size against the mock provider: the answer length cap sent as `max_tokens` and followed without a reload, and the request budget shortening an earlier turn to fit, then stopping a message that cannot fit before it is sent. |
| `core-tools.e2e.test.mjs` | Everyday tools through the real agent: find and click an element, page metadata, scroll, highlight, screenshot, page console output, network and runtime diagnostics. |
| `frames.e2e.test.mjs` | DOM Health in same-origin, cross-origin, `data:` and frameset frames, open and closed shadow roots, top-frame-only UI, responder injection, element capture in the top frame and in an iframe. |
| `dom-health-routing.e2e.test.mjs` | The page's own `pushState` calls (including those made while it loads) counted through the MAIN-world hooks, and the developer route probe recording a real click: a new heading inside a shadow root, the first request path, the `pushState`. |
| `dom-config-collector.e2e.test.mjs` | DOM Config's collector and behavior probe: every frame profiled by its own responder, cross-origin included, the console script's JSON shape, noise left out, mutation bursts. |
| `dom-config-crawl.e2e.test.mjs` | DOM Config's crawl on a four-page fixture application: two runs per page, rules from what changed, Apty's defaults, z-index and iframes, the menu state left alone in safe mode and captured in deep mode, the same Markdown from the same capture. |
| `dom-config-verify.e2e.test.mjs` | DOM Config v2 (DR1 V2-V4) on the E2E policy build with `domReadinessV2` on: the React + MUI corpus app crawled, the verify sweep run, the exports holding only accepted or ticked review rules, no `maxZIndex` and an `effectiveConfig`; then release B served at the same URL and "Check for drift" listing every kept class-anchored selection. |
| `dom-config-verify-click.e2e.test.mjs` | DOM Config v2's verify sweep on the crawl fixture's menu state, which only a click reaches: verified by loading /home fresh and replaying the recorded click on both visits; after a release that gives the menu item a destructive-looking class, the click is refused (the application sees none) and the state is not verified (`click-path-failed`). |
| `ui.e2e.test.mjs` | The side panel's Connections page (model, Apty Client, page), the setup badge and the composer's "Set up AI provider" chip landing on the AI provider settings, a refused API key explained in the chat with "Open AI provider settings" landing there too, and Options tabs kept in the URL across Back and reload. |
| `a11y-<surface>-<theme>.e2e.test.mjs` | axe-core on the side panel, the tool pages and Options, one surface in one theme per file; the tests and the shared setup are in `a11y-suite.mjs`, which `node --test` does not pick up as a test file. |
| `dom-health-apps-<part>.e2e.test.mjs` | DOM Health on six application shapes (deep shadow DOM, frameset, cross-origin portal, pushState SPA, click-only, third-party overlay), "Ask about this result" and the validation bundle export, in three files; the pages and the shared setup are in `dom-health-apps-suite.mjs`. |
| `dom-health-apps-readiness.e2e.test.mjs` | DOM Readiness (DR1) on the DOM Health page, with `domReadinessV2` turned on through the E2E policy build (`policy-build.mjs`), on the corpus's closed-shadow CRM: a Quick scan without a reload shows "Quick scan" and no grade; with the reload the SE confirms, the run is a fresh document, the Baseline is a number, G1 is listed and the six dimensions are present; with the flag off there is no DOM Readiness section. |
| `dom-readiness-corpus.e2e.test.mjs` | The DOM Readiness calibration corpus (`fixtures/dom-readiness/`, DR1 K1) checks itself, with no extension loaded: eight framework shapes in a release A and B, every interactive element labelled once and found by its manifest locator (closed shadow roots and frames included), per-load ids changing between fresh loads, and each listed A→B change present. |
| `dom-readiness-calibration.e2e.test.mjs` | The DOM Readiness calibration (DR1 K2) is reproducible: `tooling/scripts/dom-readiness-calibrate.mjs --check` reruns the capture on release A, the fresh-document and release B replays and the leave-one-framework-out fit, and must reproduce the committed JSON, results block and `calibration.ts` exactly; the reported AUC and ECE values are finite and in [0, 1], and the fitted weights are `source: "synthetic"` and sum to 100. |
| `apty-engine-parity.e2e.test.mjs` | Engine parity (DR1 F4): the 5.x selector port, with configs compiled by `apty-engine/config-compiler.ts`, finds the same element as apty-dap's own engine for every committed vector (`tooling/scripts/apty-engine-vectors.mjs`), hidden-row and frame fixtures included because 5.x prefers rendered matches. Needs no build and no apty-dap checkout. |
| `layers.e2e.test.mjs` | What the page draws over Apty: a header with a higher z-index, a modal dialog and a popover in the top layer, an overlay nobody sees, a hidden box, and on 4.x the page's style rules that match Apty's boxes. |
| `resilience.e2e.test.mjs` | A check on a bad day, 5.x: a file that never arrives, a host that fails every file, a file over the size limit, 80 frames and 80 closed shadow roots, a page that navigates, a tab that closes and a service worker that stops while the check reads. Each still ends in an answer that states nothing false. |
| `keyboard.e2e.test.mjs` | Every flow by keyboard alone (open the menu and a tool, start and stop a DOM config capture, check a page and ask about the result, delete a chat through its confirmation, the Options tabs by arrow keys), and the names of the panel's and Options' main controls. |
| `mcp.e2e.test.mjs` | The real MCP daemon: the Options page Connect button, the daemon's dangerous-tool block, and the approval prompt relayed from the service worker to the side panel. |

Run one file, the SE-flow set, or all of them (build first):

```bash
node --test --test-timeout=180000 tooling/e2e/visibility-check.e2e.test.mjs
```

```bash
node --test --test-timeout=180000 --test-concurrency=1 tooling/e2e/visibility-check.e2e.test.mjs tooling/e2e/ask-dapty.e2e.test.mjs tooling/e2e/ask-ai.e2e.test.mjs tooling/e2e/har-check.e2e.test.mjs tooling/e2e/apty-client.e2e.test.mjs tooling/e2e/four-x-evidence.e2e.test.mjs
```

```bash
npm run test:e2e
```

To debug a failing test, run its file with the browser shown, or record a
Playwright trace of each browser it launches and open it in the trace
viewer:

```bash
E2E_HEADED=1 node --test --test-timeout=180000 tooling/e2e/visibility-check.e2e.test.mjs
```

```bash
E2E_TRACE=/tmp/apty-e2e-traces node --test --test-timeout=180000 tooling/e2e/visibility-check.e2e.test.mjs
```

```bash
npx playwright-core show-trace /tmp/apty-e2e-traces/<trace-file>.zip
```

`fixtures/fake-4x-client/` holds a synthetic 4.x player in Injected mode
(see its README); `fixtures/fake-5x-client/` the 5.x Client extension.

`E2E_EXTENSION_DIR` runs the suite against another build, e.g. `main`'s, to
compare behaviour before and after a change.

`harness.mjs` holds the shared pieces: browser launch, page servers, the
mock model (`startMockModel`, `callToolThenReport`), side panel helpers
(`openSidePanel`, `chatAndWait`) and the fixture extensions.

Chromium is taken from `E2E_CHROMIUM_PATH`, else `/opt/pw-browsers/chromium`,
else Puppeteer's Chrome for Testing (what CI installs). Branded Chrome
ignores `--load-extension` and cannot run these tests.

## In Microsoft Edge (KB-RAG K27, R6)

The case, feedback, support-bundle, policy, first-run and scrolling suites
also run in installed Edge. `E2E_BROWSER=msedge` makes
`launchBrowser` use Playwright's `msedge` channel instead of Chromium:

```bash
npm run build
```

```bash
npm run test:e2e:edge
```

Edge must be installed where Playwright looks for it (on Windows and
macOS, the normal install; on Linux, the `microsoft-edge-stable`
package). Surfaces added since K22 run axe in light and dark in these
suites (`axeInBothThemes` in `harness.mjs`): "Why this answer", Cases,
Feedback, the support-bundle dialog and the first-run checklist. The KB
pack suites went with the local KB packs (owner U-3).
