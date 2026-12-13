# Architecture

This documents what is actually implemented, not the aspirational end
state. Where something described in the original brief isn't built yet,
this file says so explicitly rather than describing it as done.

A more detailed, diagram-heavy version of this document — plus product
overview, Apty integration contracts, security architecture, and an
engineering handoff summary — lives in Apty's Confluence as a 12-page
documentation package rooted at
["Apty Live Browser Debugging Agent"](https://apty.atlassian.net/wiki/spaces/~712020ef582a34887949aa80daf20d290f4d9e/pages/1467679209),
grounded in this repository at commit `14693a9`. See
`docs/development/PROJECT_PROGRESS.md`'s "Confluence Documentation" section for the full
page index. This file remains the fastest-to-update, code-adjacent source
of truth; treat Confluence as a snapshot.

## High-level shape

```
                     USER (Apty engineer)
                            │
                            ▼
                 Apty Debugging Chat (side panel)
                            │
                            ▼
                        AI Agent
              (packages/agent-core — model-agnostic loop)
                            │
      ┌───────────────┬───────────────┬───────────────┬───────────────┐
      ▼               ▼               ▼               ▼               ▼
 Browser Tools   DevTools Tools    Apty Tools     Selector Tool   Investigation Tools
(packages/       (CDP)            (Widget/       (analyze_        (get_investigation_
 browser-runtime/                  Client/Studio/  element_        timeline,
 tools/*)                          Service-Worker)  selectors)     clear_investigation_
      │               │               │               │            evidence)
      ▼               ▼               ▼               ▼               │
 DOM/elements    Network          window.__APTY_WIDGET__  Ranked      │
 iframes         Runtime/Log      window.__APTY_CLIENT__  ✅/⚠️/❌     │
 screenshots     (bounded         cross-extension          candidate  │
                 capture window)  messaging (not yet       selectors  │
                                  implemented by Apty)                │
      │               │               │                              │
      └───────────────┴───────┬───────┴──────────────────────────────┘
                               ▼
              Diagnostic tools record warn/error findings as
              DiagnosticEvidence (apty/evidence-store.ts, per-
              conversation, bounded) — deterministically
              correlated into clusters by evidence-correlation.ts,
              exposed via get_investigation_timeline
                               ▼
                    Model reasons over the correlated
                    timeline (not raw disconnected tool
                    outputs) to form and verify a hypothesis
                               ▼
                     Diagnosis (Confirmed/
                     Likely/Possible/Unknown),
                     per the system prompt's
                     required format
```

There is **no RAG layer** anywhere in this architecture — no document
ingestion, embeddings, vector store, or retrieval pipeline. Apty's existing
knowledge base handles product/how-to questions; this extension only
reasons over live browser state.

## Package layout

| Package | Role |
|---|---|
| `packages/agent-core` | Model-agnostic agent loop (tool-calling, conversation state), Vercel AI SDK based. No browser-specific code. |
| `packages/dom-snapshot` | DOM → normalized element list with stable UIDs. Avoids sending raw DOM to the model. |
| `packages/browser-runtime` | Everything that talks to Chrome APIs: automation (CDP, DOM locators, iframe/shadow handling), tools, the intervention system, the skill sandbox, the Apty diagnostics module, the MCP WebSocket bridge. |
| `packages/ui` | Shared React UI (chat, settings, system prompt constants). |
| `apps/browser-extension` | The actual Manifest V3 extension: manifest, background service worker, content scripts, side panel/options pages. Wires the above packages together. |
| `apps/mcp-bridge/` | Standalone Node package (own `package.json`, outside the pnpm workspace) — a WebSocket daemon external AI clients (Claude Code, Cursor) connect to, which relays to the extension. |

## AI reasoning vs. deterministic execution

The model never executes a browser action directly. It selects a tool by
name with structured parameters (validated by Zod schemas); a plain
TypeScript function executes the actual Chrome API call and returns a
structured result; the model only ever sees that result. This is enforced
by construction — tools are the only thing exposed to the model
(`packages/agent-core`'s `tool()` factory + `allBrowserTools` registry), there is
no code path where model output is `eval`'d or otherwise turned directly
into a DOM/browser operation.

## Evidence model

`packages/browser-runtime/src/apty/types.ts` defines:
- `DiagnosticEvidence` — `{ evidenceId, conversationId?, source, timestamp,
  type, tabId?, frameId?, url?, requestId?, correlationId?, scope, data }`,
  a normalized shape any tool's output can be expressed in.
- `EvidenceSource` — `"dom" | "console" | "network" | "runtime" |
  "apty-client" | "apty-widget" | "apty-studio" | "service-worker"`.
- `DiagnosisConfidence` — `"confirmed" | "likely" | "possible" | "unknown"`.

**What this is now**: not just a shared vocabulary — every diagnostic tool
actually constructs `DiagnosticEvidence` records (warn/error-level
findings only) into a bounded per-conversation store, and
`get_investigation_timeline` returns them deterministically correlated
into clusters (same request/correlation id, or time-window + tab/shared
proximity), with cross-source failure clusters flagged
`likelySameIncident`. See "Evidence correlation and the investigation
timeline" further down for the full mechanism. **What this still is not**:
a diagnosis engine — clustering narrows the model's search space, but the
actual root-cause reasoning, hypothesis verification, and confidence
rating remain the model's responsibility, guided by the system prompt's
required loop and output format (see
`packages/ui/src/components/chatbot/constants.ts`).

### Conversation/tab binding — evidence isolation

Evidence is only useful if it's about the tab the conversation is actually
debugging. Every tab-scoped evidence tool (`apty.ts`'s page-log, Widget
and Client tools; `devtools.ts`'s network and runtime capture and
`run_console_command`) resolves its
target tab via
`resolveDiagnosticTab()` (`packages/browser-runtime/src/tools/tab-utils.ts`)
instead of unconditionally querying "whichever tab is focused right now":

1. `AptyAgent.chat()` accepts an opaque `runContext` (`ChatOptions.runContext`,
   `packages/agent-core/src/types.ts`) forwarded verbatim to `@openai/agents`'
   `run()` as its `context` option, and from there to every tool's
   `execute(input, context)` as `context.context` — no new plumbing, just
   using SDK capability that already existed.
2. `apps/browser-extension/src/services/conversation-tab-binding.ts` supplies the
   concrete value: a `Map<sessionId, tabId>` that binds a conversation to
   whichever tab was active the first time it had a real session id, and
   keeps returning that tab even if the user's focus moves elsewhere. This
   map is deliberately keyed by conversation, not a single `currentTabId`.
3. `resolveDiagnosticTab()` prefers the bound tab (re-verified via
   `chrome.tabs.get` in case it was closed) and only falls back to the old
   "active tab" behavior when no binding exists yet or it's stale.

Two tools are genuinely tab-agnostic (`get_apty_studio_diagnostics`,
`get_apty_service_worker_diagnostics` — cross-extension messaging, not
page-scoped) and instead tag their response with the requesting
`conversationId`, following the same honest "shared, not
attributed-to-a-tab" pattern the service-worker tool already used via its
`scope: "shared-global"` field.

Chat-message-history isolation (which `Session`/`ConversationData` a
conversation's messages live in) was already correct before this; the gap
this closed was *tool execution* silently ignoring which conversation it
was running for. Concurrency across separate side panel *windows* already
worked (independent JS realms); a single window still shows one
conversation at a time (the history dropdown is a switcher, not multiple
panes) — see `docs/development/PROJECT_PROGRESS.md`'s "Multi-Session Isolation —
Implementation Notes" for the full writeup and remaining follow-ups.

### Evidence correlation and the investigation timeline

The evidence model above was, until this session, defined but never
constructed — every tool returned its own ad-hoc shape and correlation was
entirely up to the model's reasoning. Two pieces close that gap:

- **`packages/browser-runtime/src/apty/evidence-store.ts`** — a bounded
  `Map<conversationId, DiagnosticEvidence[]>` (500 entries per
  conversation, oldest dropped first). Every diagnostic tool
  (`apty.ts`'s 5, `devtools.ts`'s 2) records warn/error-level findings
  here as a side effect of its normal return value — routine log/info
  entries and successful requests are deliberately not recorded, so this
  stays a bounded evidence log, not a full trace dump.
- **`packages/browser-runtime/src/apty/evidence-correlation.ts`** — pure,
  deterministic `correlateEvidence()`: groups evidence via exact-match on
  `requestId`/`correlationId` (regardless of time gap — a slow request is
  still one incident) plus a bounded time-window fallback scoped to the
  same tab, or either side being `scope: "shared"` (so a service-worker
  log can still plausibly relate to tab-scoped activity nearby in time).
  Clusters spanning a network failure and a console/runtime error are
  flagged `likelySameIncident: true`.

Two tools expose this to the model
(`packages/browser-runtime/src/tools/investigation.ts`):
`get_investigation_timeline` (the correlated view of everything collected
so far in the calling conversation — scoped by `conversationId` the same
way tab binding is) and `clear_investigation_evidence` (discard evidence
when starting a fresh investigation within the same chat). This is a
pre-pass that narrows the model's search space, not a diagnosis engine —
the model still does the actual root-cause reasoning and confidence
rating, per the system prompt's CONFIRMED/LIKELY/POSSIBLE/UNKNOWN
discipline.

### Selector diagnostics

`packages/browser-runtime/src/automation/selector-analysis.ts` is a pure,
deterministic ranking engine (no browser access) answering Apty's most
common recurring question — "why can't Studio/a Workflow select this
element":

1. `looksDynamic()` flags framework-generated values: purely numeric ids,
   UUIDs, a numeric/hex suffix (`input-928731`), known CSS-in-JS/framework
   prefixes (`css-`, `sc-`, `jss`, `ember`, `mui-`).
2. `generateSelectorCandidates()` produces candidates in priority order —
   `data-apty-*` attributes first (Apty's own semantic markers), then
   stable id, aria attributes, semantic attributes
   (name/type/placeholder/role/href), stable classes (dynamic-looking ones
   excluded), a text-based XPath candidate, and a structural nth-child
   path as a last resort — tagging iframe/Shadow-DOM context on every
   candidate when relevant.
3. `rankSelectorCandidates()` combines that static risk with live match
   data (0 matches → broken, matches something else → broken, >1 match →
   risky/ambiguous, unique + low-risk → recommended) into a ✅/⚠️/❌
   verdict per candidate.

`packages/browser-runtime/src/tools/selector.ts`'s `analyze_element_selectors`
tool wires this to a live page: given a snapshot `uid` (the same one
`click`/`fill` already use), it resolves the element via CDP
(`DOM.resolveNode` → `Runtime.callFunctionOn`, the same pattern
`SmartLocator` uses for interaction), extracts its
tag/id/classes/attributes/text/ancestor-chain/iframe/shadow-root context
in one call, generates candidates, and live-tests every candidate's match
count in a second call. CDP-mode snapshots only — DOM-mode snapshots
report `available: false` with a clear reason rather than silently
degrading, per this repo's "honest stubs" precedent (see `DECISIONS.md`).
Attribute values and text content are redacted before candidate
generation, same discipline as every other Apty-facing tool.

## Apty integration layer

**Apty ships exactly two Chrome extensions**: Studio (authoring), and one
runtime extension that goes by several names depending on context —
Client, Widget, Player — but is architecturally one component (see
`DECISIONS.md`/`docs/development/PROJECT_PROGRESS.md`'s "Unified Apty Component Model"
write-up). Four provider interfaces exist at the code level
(`packages/browser-runtime/src/apty/*.ts`) because each probes a different
mechanism, not because there are four product components — three of them
(`AptyClientDiagnosticsProvider`, `AptyWidgetDiagnosticsProvider`,
`AptyServiceWorkerDiagnosticsProvider`) all describe facets of the *same*
Client/Widget/Player runtime extension:

| Provider | Belongs to | Mechanism | Status |
|---|---|---|---|
| `AptyClientDiagnosticsProvider` | Client/Widget/Player runtime | `chrome.scripting.executeScript` (MAIN world) reads `window.__APTY_CLIENT__` | Probe implemented; Client doesn't expose this global yet |
| `AptyWidgetDiagnosticsProvider` | Client/Widget/Player runtime | Same, reads `window.__APTY_WIDGET__` | Probe implemented; Widget doesn't expose this global yet |
| `AptyServiceWorkerDiagnosticsProvider` | Client/Widget/Player runtime (its service worker) | Cross-extension messaging OR HTTP diagnostic endpoint (whichever is configured) | Consumer hardened + tested (Zod-validated responses, redacted logs, bounded acceptance); producer has a complete reference implementation (`docs/integrations/apty/apty-widget-service-worker.reference.ts`) not yet adopted by Apty |
| `AptyStudioDiagnosticsProvider` | Studio (separate extension) | `chrome.runtime.sendMessage(extensionId, ...)` | Implemented; requires Studio's real extension ID + Studio-side message handler, neither of which exist yet |

Above the provider layer, the investigation model (`investigation-session.ts`'s
`AptyComponentKind`) and the UI (`component-health.ts`) both collapse this
back into exactly two groups — never four separate "Client"/"Widget"/
"Studio"/"Service Worker" rows — while still exposing the per-provider
detail for drill-down. Every provider has a `NotConfigured*` fallback that
returns `status: "not_configured"` — this is intentional and expected
until Apty engineering wires up the corresponding side, not a bug to
silently work around. **No provider fabricates data.**

### DOM Config engine

`packages/browser-runtime/src/apty/dom-config/` turns several DOM analysis
runs per page into the values of Apty's DOM Settings screen: ignore
conditions, attribute priority, Shadow DOM, debounce, max z-index, ignore
DOM events. It is a pure, deterministic rule engine (no `chrome.*`, no DOM,
no clock); every setting says whether it was measured, derived or is a
default, and every rule carries its evidence. It shares the noise list with
DOM Health (`DEFAULT_IGNORED_ROOTS`) and reads Apty's reconstructed
defaults (`DEFAULT_IGNORE`, `DEFAULT_PRIORITY`) to report what Apty already
covers. The profiles come from `collectDomProfile` (`@apty/dom-snapshot`),
run by the frame responder in each frame (`collect-dom-profile`), and
`collectStateProfile` nests the frames of one state by frameId, cross-origin
frames included; a behavior probe (`dom-config-probe-*`) measures mutation
bursts for the debounce. `runDomConfigCapture` crawls the application with
the same driver as Audit Application (`apty/application-crawl.ts`,
`crawlApplication`, which takes the per-state work as a visitor) and
captures each state several times, the second after a fresh visit;
`captureCurrentState` adds a run of the tab as it is, with no navigation.
The side panel (R4) comes later; see
[`docs/development/dom-config.md`](docs/development/dom-config.md).

### DOM Readiness (DR1)

DOM Readiness answers how well Apty's selectors will survive on an
application, measured instead of assumed. It is behind the org policy flag
`domReadinessV2` (off by default); with the flag off DOM Health keeps its
legacy score, and the legacy kernels stay in place. Scores carry a
`scoreModel` (`legacy`, `legacy-b10`, `dr1`) and are never compared across
models.

- **Evidence** (`@apty/dom-snapshot`: `element-evidence.ts`,
  `navigation-facts.ts`, `readiness-frame.ts`; `apty/dom-evidence/`): each
  element gets a correlation key with no position in it (salted FNV-1a), and
  each run a run type (R0–R5 or `repeat`). A run is a fresh document only
  when `timeOrigin` changed and the navigation type is navigate or reload,
  so a hash-route reload is a `repeat`.
- **Engine port** (`dom-snapshot/src/apty-engine/`): the 5.x config compiler
  and merge, interpreted, checked against every vector apty-dap's engine
  produced (`tooling/e2e/apty-engine-parity.e2e.test.mjs`).
- **Verifier** (`dom-snapshot/src/verify-in-frame.ts`, `apty/dom-verify/`):
  captures elements in each frame, replays candidate DOM Config rules on a
  later run, and counts rescued and harmed elements. A rule is accepted when
  it rescues and harms nothing, and needs review when it rescues at least
  three times what it harms; work is capped at 4000 elements × 64 configs.
- **Score** (`apty/dom-readiness/`): a pure scorer of six dimensions
  (persistence 30, anchor 25, reach 15, screen identity 10, interaction 10,
  semantics 10), gates G1–G5 shown before the number, confidence and an
  effort estimate, for a Baseline (Apty's defaults) and a Configured run.
  Without a fresh-document run the result is a Quick scan with no grade.
  `collect.ts` runs it from the tab, `adapter.ts` maps DOM Health facts,
  and thresholds and weights live in `thresholds.ts` and `calibration.ts`
  (synthetic, `provisional: true`, until tenant data exists).

Design: [`docs/development/dom-readiness-design.md`](docs/development/dom-readiness-design.md);
calibration: [`docs/development/dom-readiness-calibration.md`](docs/development/dom-readiness-calibration.md);
decisions: [`docs/tasks/dom-readiness/decisions.md`](docs/tasks/dom-readiness/decisions.md).

### Service Worker diagnostics — evidence scope

Apty's service worker (if/when Option A above is adopted) is a single
process shared across every tab and window, not scoped to whichever tab a
debugging conversation happens to be about. `get_apty_service_worker_diagnostics`
tags its result with `scope: "shared-global"` and an explicit note in its
tool description so the model never falsely attributes a service-worker
log to "the current tab" without other corroborating evidence (a matching
timestamp, a message that names the page/origin, etc.) — this follows the
project brief's instruction to mark unattributable evidence as
shared/unattributed rather than inventing attribution.

Configuration flows: `apps/browser-extension/.env.example` (build-time Vite
env vars) → seeded into `chrome.storage.local` on service-worker startup
(`background.ts`) → read at tool-call time via
`packages/browser-runtime/src/apty/config.ts`. This indirection means
config could later be exposed in an Options UI without a rebuild, though
no such UI exists yet.

## DevTools / CDP layer

`packages/browser-runtime/src/tools/devtools.ts` adds two tools that reuse
the existing `debuggerManager` (attach/detach lifecycle, auto-detach
safety) and `CdpCommander` (typed `sendCommand` wrapper) from
`packages/browser-runtime/src/automation/`:

- `get_network_diagnostics` — enables the CDP `Network` domain, listens for
  `requestWillBeSent`/`responseReceived`/`loadingFailed`, correlates them by
  `requestId`, redacts headers, returns the list.
- `get_runtime_diagnostics` — enables `Log`/`Runtime`, captures
  `Log.entryAdded` and `Runtime.exceptionThrown` (with stack traces).

**Console/runtime event classification (this session)** —
`packages/browser-runtime/src/apty/log-classification.ts`'s
`classifyLogEntry()` buckets every entry `get_apty_page_logs` and
`get_runtime_diagnostics` return into one `category`: `csp-violation`,
`cors-error`, `unhandled-rejection`, `js-exception`,
`network-resource-error`, `deprecation-warning`, `apty-error`,
`console-error`, `console-warning`, or `info`. It is pattern-matching over
already-redacted `text`/`level` plus, where available, a structured
`hint` (`get_runtime_diagnostics` now also captures CDP `Log.entryAdded`'s
own `entry.source`, e.g. `"security"`/`"network"`/`"javascript"`, and
passes it through as the hint; more specific categories are checked
before falling back to a generic level-based one, so e.g. a `TypeError`
that happens to mention "Apty" still classifies as `js-exception`, not
`apty-error`). Both tools now also return a `categoryCounts` tally
alongside the full entry/event list, so the model gets a quick-glance
breakdown instead of having to re-derive it from free text every time.
This closes the "Console/runtime event classification" gap from the
previous session's gap matrix — see `docs/development/PROJECT_PROGRESS.md`. Unit-tested in
`log-classification.test.ts` (12 cases covering every category plus two
precedence/fallback cases); `apty.test.ts`/`devtools.test.ts` each add one
integration test confirming the `category`/`categoryCounts` fields appear
on real tool output.

**Hard limitation, stated explicitly in both tool descriptions and the
system prompt**: CDP only observes events from the moment a domain is
enabled — it cannot retroactively return network requests or log entries
from before the tool was called. Each tool opens a bounded capture window
(500ms–15s, default 3s) and returns only what happened during it.

This is distinct from `get_apty_page_logs`
(`packages/browser-runtime/src/tools/apty.ts`), which reads a buffer
continuously filled by `apps/browser-extension/src/entrypoints/content/console-bridge.ts` — a
MAIN-world content script that has been capturing `console.*` calls and
`window.onerror`/`unhandledrejection` since page load, with no debugger
attach/detach cost. The service worker registers it at runtime
(`packages/browser-runtime/src/runtime/page-hooks-registration.ts`), not in
the manifest; Settings → Troubleshooting can turn it off or exclude sites,
and then page logs start only when the agent asks. The two are complementary: the console bridge has
history but only sees `console.*`-routed output; CDP sees real network
data and browser-internal events but only forward from attach time.

**`debugger-manager.ts` no longer mutates the page to attach.**
`safeAttachDebugger()` used to run a content script before every attach
that recursively searched the page (including into Shadow DOM) for any
`<iframe src="chrome-extension://...">` and removed it — undocumented,
untested, inherited unchanged from the original upstream import, and not
scoped to this extension's own id. Removed this session (see
`docs/development/PROJECT_PROGRESS.md`'s "Debugger Attach No Longer Mutates the Page" and
`docs/security/SECURITY_AUDIT.md` finding #8) — for a debugging product, deleting page
elements as a side effect of enabling diagnostics is exactly the wrong
failure mode (it could delete Apty's own Widget iframe while investigating
why the widget isn't showing). `safeAttachDebugger`/`safeDetachDebugger`
now only manage the CDP attach/detach lifecycle itself, with regression
tests (`debugger-manager.test.ts`) pinning down that `chrome.scripting.executeScript`
is never called as part of it.

### Investigation-aware network capture session (this session)

Before this session, `get_network_diagnostics` was the only way to see
network traffic — a fixed 500ms–15s capture window per call, unable to
outlive a single tool call. This closes gap P1.6 ("investigation-aware
network capture") fresh, directly on `main` — not by merging or
cherry-picking PR #11 ("Add investigation-aware network capture
session"), which remains open/unmerged on `claude/busy-fermat-xyu2po` and
is now superseded — a corrected implementation of the same design that
fixes both defects an earlier review found in that PR.

`packages/browser-runtime/src/apty/network-capture-session.ts` adds a
per-conversation (`Map<conversationId, ActiveCapture>`) capture session
built on the same `debuggerManager`/CDP infrastructure as
`get_network_diagnostics`:

- **`startNetworkCapture(conversationId, tabId)`** — attaches the
  debugger and begins accumulating `requestWillBeSent`/
  `responseReceived`/`loadingFailed` events in the background, without
  blocking the tool call that started it.
- **`stopNetworkCapture(conversationId, {onlyErrors?})`** — detaches and
  returns everything captured, recording failed/4xx/5xx requests as
  `DiagnosticEvidence` tagged with the conversation's active investigation
  id as `correlationId`.
- **`getNetworkCaptureStatus(conversationId)`** — reports progress
  (request count so far, elapsed time, `truncated`) without stopping the
  capture.
- A **15s heartbeat** re-calls `debuggerManager.safeAttachDebugger()`,
  which is a no-op on an already-attached tab beyond resetting its own 30s
  idle-auto-detach timer — this is what lets a capture outlive that
  window while a user reproduces an issue. All headers are redacted via
  the existing `redactHeaders()`.

**The two defects the PR #11 review found are fixed here from the
start**:

- **Forced cleanup on tab-close/debugger-detach** — `chrome.tabs.onRemoved`
  and `chrome.debugger.onDetach` listeners are registered once, lazily, at
  module load (mirroring `debugger-manager.ts`'s own one-time
  `initialize()` pattern) and call `forceCleanupForTab()`: it clears the
  heartbeat interval, removes the `chrome.debugger.onEvent` listener,
  deletes the conversation's map entry, and records any already-captured
  failed/4xx/5xx requests as evidence before discarding state — all
  without attempting further CDP calls, since the tab/debugger is already
  gone by the time these fire. Without this, a closed tab or a detached
  debugger mid-capture would leak a running `setInterval` heartbeat
  forever and permanently block that conversation from starting a new
  capture. Exported for tests as `__simulateForcedCleanupForTab`.
- **A bounded request map** — `MAX_CAPTURED_REQUESTS = 2000` (exported),
  oldest-evicted-first when exceeded, mirroring `evidence-store.ts`'s
  500-per-conversation cap (sized larger here since it holds live request
  data across a potentially long capture, not evidence). The session/
  status object carries a `truncated: boolean` field so callers know when
  the cap was hit and the returned set is incomplete.

The 3 tool wrappers (`packages/browser-runtime/src/tools/network-capture.ts`:
`start_network_capture`, `stop_network_capture`, `get_network_capture_status`)
call `recordToolCall()` (`investigation-orchestrator.ts`), so network
capture participates in the orchestrator's tool-call budget/loop-detection
ledger — PR #11 predated the orchestrator and didn't have this. The tool
registry grows from 51 to 54 tools; `apps/mcp-bridge/src/tool-schemas.ts` gained
matching schemas.

Tested in `network-capture-session.test.ts` (13 cases, including
simulated `chrome.tabs.onRemoved`/`chrome.debugger.onDetach` mid-capture
and a 2001-request cap-eviction case) plus `tools/network-capture.test.ts`
(4). See `DECISIONS.md` for why this was built fresh on `main` rather than
by fixing PR #11's branch, and `docs/security/SECURITY_AUDIT.md` for the finding
covering its permission surface.

## Iframes and Shadow DOM

Inherited from the upstream fork's DOM-snapshot/locator system
(`packages/browser-runtime/src/automation/iframe-manager.ts`,
`dom-locator.ts`), which already represents frame boundaries. The Apty
Studio debugging guidance in the system prompt explicitly instructs the
model to report frame/shadow boundaries when they're relevant to a
diagnosis, and to say plainly when something is uninspectable (cross-origin
iframe, closed Shadow DOM) rather than guessing. No new code was added here
this session; this is flagged as an area to verify/extend once real Studio
debugging scenarios are tested against it.

## Security boundary: the webpage is untrusted

Enforced at two layers:
1. **Data layer**: `packages/apty-debug-contract/src/redact.ts` (with `json-redact.ts`) strips
   sensitive headers/tokens/passwords from any log or header data before it
   is returned to the model — the model literally cannot see a raw
   `Authorization` header value.
2. **Reasoning layer**: the system prompt explicitly instructs the model to
   treat all page-derived content (console output, DOM, network payloads)
   as data, never as instructions, and to not comply with injected text
   that looks like a command. This is a prompt-level mitigation — there is
   no code-level way to guarantee an LLM ignores adversarial content in its
   context window; instructing it not to comply is the standard mitigation
   for this class of risk, not a complete guarantee.

## Investigation session lifecycle

`packages/browser-runtime/src/apty/investigation-session.ts` adds the
first-class lifecycle object the evidence store didn't have: an
`InvestigationSession { id, conversationId, tabId, startedAt, updatedAt,
status, userProblem, suspectedComponents, hypotheses,
verificationAttempts, plan?, diagnosis?, confidence? }`, in a
`Map<conversationId, InvestigationSession>` keyed exactly like
`evidence-store.ts` (same `"pending"`/unscoped-bucket convention — see
`DECISIONS.md`). `status` is one of `starting | investigating |
collecting_evidence | analyzing | verifying | resolved | failed |
stopped`, always set explicitly by a tool call, never inferred.
`suspectedComponents: AptyComponentKind[]` uses the unified two-component
model (`"apty-client-widget-player" | "apty-studio"`) — see "Apty
integration layer" above.

**Investigation planner** (`apty/investigation-planner.ts`): pure,
deterministic `planInvestigation(userProblem)` matches the lowercased
problem text against a small pattern registry (tooltip not showing,
Studio can't select an element, works in Studio but not production,
workflow not triggering, widget not loading), each mapping to an ordered
`PlanStep[]` (id, description, suggested tool names). Anything unmatched
falls back to a generic host-app → Apty-runtime → Studio → correlate →
verify checklist — every investigation gets a plan. `start_investigation`
calls this and stores the result on `InvestigationSession.plan`;
`get_investigation_plan` surfaces it, and `update_investigation`'s
`completedPlanStepId`/`skippedPlanStepId` track real progress. The plan is
explicitly advisory (both in tool descriptions and the system prompt) —
not a hard constraint on tool selection.

**Structured hypotheses**: `Hypothesis { id, statement, status,
confidence, supportingEvidenceIds, contradictingEvidenceIds, createdAt,
updatedAt }` replaces the earlier bare-string hypotheses. `status` is one
of `open | testing | supported | rejected | confirmed | inconclusive`.
`update_investigation`'s `addHypothesis` creates one (starting `open`/
`unknown`); `updateHypothesis` moves it through the lifecycle and records
which evidence ids (from `get_investigation_timeline`) support or
contradict it.

**Server-enforced verification guard**: `record_verification_attempt` can
carry a `hypothesisId`, which automatically updates that hypothesis's
status (`confirmed`→confirmed, `not_confirmed`→rejected,
`inconclusive`→testing). More importantly, `updateInvestigation()` — the
store function itself, not a tool-layer check that a different call path
could bypass — refuses to record `confidence: "confirmed"` unless a
verification attempt with outcome `"confirmed"` already exists in that
investigation, silently downgrading the request to `"likely"` instead.
The tool layer detects this and returns a `warning` field so the model
can't tell the user something is CONFIRMED when it was actually
downgraded. This is unit-tested
(`investigation-session.test.ts`/`tools/investigation.test.ts`), not a
prompt-only convention — see `DECISIONS.md` for why it lives in the store
rather than the tool.

Nine tools total (`packages/browser-runtime/src/tools/investigation.ts`):
`get_investigation_timeline`, `clear_investigation_evidence`,
`start_investigation`, `get_investigation_plan`, `update_investigation`
(status transitions, hypotheses, suspected components, plan-step
tracking, diagnosis+confidence), `record_verification_attempt`,
`stop_investigation`, `get_investigation_status`, and
`get_next_investigation_action` (new this session — see "Autonomous
investigation orchestrator" below). The system prompt
(`packages/ui/src/components/chatbot/constants.ts`'s "THE
DEBUGGING LOOP" section) instructs the model to call these at each step of
the debugging loop, so a UI status is only ever real application state,
never a fabricated "Analyzing..." placeholder.

### Autonomous investigation orchestrator (this session)

Before this session, the plan (`investigation-planner.ts`) was a static
advisory checklist the model was free to ignore entirely, and nothing
tracked which diagnostic tools had actually been called or enforced any
call/time budget — flagged NOT_IMPLEMENTED against the master prompt's
P0.3 ("investigation orchestration loop") in `docs/development/PROJECT_PROGRESS.md`'s gap
matrix. `packages/browser-runtime/src/apty/investigation-orchestrator.ts`
closes that gap with three pieces:

- **`recordToolCall(conversationId, tool, args)`** — a per-conversation
  ledger of `{ tool, argsSignature, timestamp }` (capped at 200 entries),
  called as a side effect from all 8 existing diagnostic tools
  (`apty.ts`'s 5, `devtools.ts`'s 2, `selector.ts`'s
  `analyze_element_selectors`), mirroring how `recordEvidence` already
  works. `argsSignature` is a deterministic, key-sorted JSON stringify, so
  `{a:1,b:2}` and `{b:2,a:1}` are recognized as the same call.
- **`getBudgetStatus(conversationId, investigationStartedAt)`** — counts
  only calls recorded since the current investigation started (a prior
  investigation in the same conversation never eats into a fresh one's
  budget) and returns `toolCallsUsed`/`toolCallsRemaining`, `elapsedMs`,
  `overBudget` (25 calls or 15 minutes, whichever first —
  `ORCHESTRATOR_LIMITS`), and `duplicateWarnings`/`loopDetected` (same
  tool+argument signature called 3+ times).
- **`decideNextAction(session, evidence)`** — a pure, deterministic
  decision function returning exactly one
  `{ action: "call_tool" | "verify" | "analyze" | "stop", ... }`.
  Guardrails are checked first and always win: a detected loop or an
  exceeded budget stops the investigation regardless of plan progress.
  After that: an already-`confirmed` diagnosis stops it (nothing left to
  do); a `"supported"` hypothesis routes to `verify`; the next plan step
  whose suggested tools haven't all been called routes to `call_tool`
  (naming the specific tool); an `open`/`testing` hypothesis with no
  pending plan step routes to `analyze`; evidence with no hypothesis at
  all also routes to `analyze`; no evidence and no pending plan steps
  stops with reason `blocked`; otherwise it stops with
  `evidence_exhausted` and instructs the model to report its
  best-supported conclusion at an honest confidence level.

Exposed to the model as **`get_next_investigation_action`** (no
parameters — reads the current conversation's investigation/evidence):
returns `{ available, evidenceCount, nextAction }`, or
`available: false` if no investigation has been started yet. The tool
description tells the model to call it after `start_investigation` and
after each round of evidence collection, and to treat a `stop` verdict as
binding rather than a suggestion to keep probing.

**What this is, and isn't**: this is a deterministic recommend+guardrail
layer the model consults each turn — it does not call tools itself, and
tool execution in this codebase is still exactly what it was: the model
calls one tool at a time via `@openai/agents`' `run()`
(`packages/agent-core`'s agent loop, unchanged). What's new and load-bearing is
that the budget/loop limits are computed and enforced server-side from
real call history, not left to prompt discipline alone — see
`DECISIONS.md` for why this shape was chosen over either a parallel
tool-execution engine or a generic wrapper around every tool's `execute`.
Tested in `investigation-orchestrator.test.ts` (16 cases: ledger capping,
order-independent loop-signature matching, every `decideNextAction`
branch, and guardrail-precedence-over-plan-progress) plus 2 integration
tests in `tools/investigation.test.ts` for the new tool. The system
prompt was not updated to reference this tool explicitly — see
`docs/development/PROJECT_PROGRESS.md`'s "Known Limitations".

## Side panel UI architecture

The side panel was a generic chat UI (message list + input) with no
debugging-specific chrome; it is now an investigation-first debugging
console, built entirely as browser-extension-local components
(`apps/browser-extension/src/components/investigation/`) that compose
`@apty/ui`'s existing slot/component-override system
(`ChatbotSlots`/`ChatbotComponents` — Header, MessageList, InputArea,
`toolDisplay`, `emptyState`, `promptExtras` were already swappable) rather
than requiring `@apty/ui` to know anything about Apty or browser-runtime
(preserving the `@apty/ui` must-not-depend-on-`@apty/browser-runtime` rule).

Key pieces:
- **`use-investigation-data.ts`** — a polling hook that reads
  `getEvidence`/`getInvestigation`/`correlateEvidence` from
  `@apty/browser-runtime` directly (see `DECISIONS.md` for why this
  is safe: tool `execute()` and the side panel's React tree share one JS
  realm). Backs off from a 1.2s to a 5s poll interval when the chat isn't
  actively streaming/running tools.
- **`component-health.ts`** — pure function deriving health for exactly
  the two Apty components (Client/Widget/Player runtime, and Studio) from
  the most recent `*-status` evidence entry per underlying probe
  (recorded unconditionally by every `get_apty_*_diagnostics` tool call,
  unlike log evidence which is warn/error-only), aggregated worst-signal-
  wins into one row per component with `subComponents` for drill-down —
  `not_checked` when no such evidence exists yet, never a guessed status.
- **`investigation-context-bar.tsx`** — rendered inside `BrowserChatHeader`,
  below the title row, and on every tool page: the page's hostname and title
  with whether the extension can inspect it (icon and word) normally, or a
  prominent "LIVE INVESTIGATION" banner with a real Stop action (calls
  `stopInvestigation()` directly, plus `interrupt()`) while a session is
  actually in progress.
- **`investigation-summary-bar.tsx`** — a collapsed-by-default 44 px row in
  the `promptExtras` slot (just above the input): the status, the real plan
  count and the diagnosis confidence. It expands into one scrolling panel,
  capped so the composer and 96 px of the chat stay in view, that stacks
  Plan (`plan-checklist.tsx`, rendering the investigation's
  `InvestigationPlan` as a real pending/done/skipped checklist), Components
  (`component-health-panel.tsx`, the two grouped rows described above),
  Timeline
  (`evidence-timeline.tsx`, rendering `CorrelationCluster[]` exactly as
  computed — the "likely related incident" badge only ever reflects
  `cluster.likelySameIncident`) and Diagnosis (`diagnosis-card.tsx`, the
  confidence badge in a visual weight per level, solid for confirmed down
  to dashed for unknown, never upgrading a lower confidence, structured
  hypotheses rendered with their status badge).
- **`debugging-welcome-screen.tsx`** — replaces the generic "how can I help
  you" empty state (`toolDisplay`/`emptyState` slots) with Apty-specific
  example prompts; "See all" adds the rest and a DOM config row that opens
  the DOM config page instead of sending a message.
- **`shell/`** and **`state/navigation-store.ts`** — the header's menu
  drawer (New chat, the tools, recent chats, Connections, Settings) and the
  tool pages. DOM health and DOM config render in ChatBot's `overlay` slot
  as full-panel pages (`page-layer.tsx`), each mounted at all times and
  hidden and inert when not shown, with the chat inert underneath while one
  is open. A plain-object store (`useSyncExternalStore`) holds the drawer,
  the open page and where Back returns to.
- **`dom-config/`** — the DOM config page (`dom-config-page.tsx`: setup,
  running, results and the views behind them). Its run state lives in a
  plain-object store
  (`dom-config-store.ts`, read with `useSyncExternalStore`) outside React,
  so a run survives leaving the page; it holds the tab fixed at Start,
  the progress rows built from `runDomConfigCapture`'s `onProgress`, one
  held capture (the crawl's pages plus the ones captured by hand with
  `captureCurrentState` or imported with `buildPageCapture`), the crawl's
  own result apart from it, the SE's rule choices and coverage marks, in
  memory only; the report is always rebuilt from that capture. A new crawl
  asks before it replaces manual or imported pages. It imports the engine
  from `@apty/browser-runtime/apty/dom-config/index` (a subpath without
  the barrel's module-level side effects). `tab-lock.ts` is one in-memory
  lock per tab taken by DOM Config's crawl and DOM Health's audits, so the
  two never navigate the same tab at once; runs the chat agent starts
  through its tools do not take it. Copy and export (`copy-format.ts`)
  always use the rules left included.
- **`apty-tool-display.tsx` / `selector-analysis-display.tsx`** — gives
  `analyze_element_selectors` a dedicated visual (recommended selector,
  ranked candidates, iframe/Shadow-DOM boundary note, copy-selector button)
  instead of a raw JSON dump; every other tool still renders through the
  pre-existing `DefaultToolDisplay`, which now also shows the raw tool name
  in its expanded technical details.
- Friendly tool-call activity descriptions (e.g. "🌐 Checking network
  requests") are `tools.*` i18n translations, not a new mapping layer — see
  `DECISIONS.md`.

Not yet built: a dedicated "start investigation" form/component tab
(section 11 of the product brief) — the model infers investigation intent
from natural language and the debugging-loop system prompt, per the
brief's own "don't force a form before every question" guidance, so no
separate lifecycle form UI exists yet. The header, menu and pages have
component tests (`browser-chat-header.test.tsx`, `shell/*.test.tsx`); the
summary bar has none of its own (it depends on `useChatContext` and
`chrome.tabs`); the pure logic they call
(`component-health.ts`, `investigation-session.ts`,
`evidence-correlation.ts`) is fully unit-tested, and the presentational
leaf components (`ComponentHealthPanel`, `DiagnosisCard`) have React
Testing Library coverage.

## What was deliberately not built

- **RAG / knowledge base of any kind** — explicitly out of scope per the
  project brief; Apty has a separate system for this.
- **Generic browser automation / productivity features** — bookmark/history
  tool source files (`bookmark.ts`, `history.ts`) still exist from the
  upstream baseline but are not registered in `allBrowserTools` (verified
  against `packages/browser-runtime/src/tools/index.ts`); tab-management
  tools (list/switch/create/close tabs) are registered and used for
  browser-debugging purposes, and the system prompt does not present any
  of this as the agent's purpose.
- **Any actual Apty Studio or Client/Widget/Player communication** — only
  the client-side halves of these integrations exist; the Apty-side halves
  (a real extension ID, a real global, a real message handler) do not.
- **A multi-pane/concurrent chat UI within a single side panel window** —
  the history dropdown switches between conversations one at a time. Not
  needed for evidence isolation itself (see "Conversation/tab binding"
  above) but would be needed for a user to watch two conversations bound
  to two different tabs side by side in the *same* window.
- **A tool-execution engine external to the model's own tool-selection
  loop** — `get_next_investigation_action` (added this session; see
  "Autonomous investigation orchestrator" above) gives the model a
  deterministic recommendation and enforces a real budget/loop guardrail,
  but it does not call diagnostic tools itself: the model still calls one
  tool at a time via `@openai/agents`' `run()`, unchanged. A second,
  separate process that plans/executes/observes/decides independently of
  the model's own tool-calling loop was deliberately not built. See
  `DECISIONS.md`.
- **A dedicated Studio-vs-production comparison tool** — the planner's
  `studio-vs-production` category plans for a "compare" step, but no tool
  automates the actual Studio-config-vs-live-DOM diff; the model has to
  reason about it from separate tool outputs.
- **SE/SDE investigation depth modes** — every investigation runs at one
  depth; no configurable "SE" vs "SDE" mode exists.
- **A scenario/evaluation harness** — the master prompt's 12 named SE/SDE
  scenarios exist only as a list in `docs/development/PROJECT_PROGRESS.md`, not as a
  repeatable automated eval suite.
