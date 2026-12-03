# Security Audit

Format per finding: Finding / Severity / Affected component / Risk / Current
mitigation / Recommended fix / Status. Findings are listed most-severe
first within each status group. This is a living document — update it
whenever a finding is fixed or a new one is discovered, don't just append.

This file is summarized (not duplicated) on Confluence page
["10. Security Architecture"](https://apty.atlassian.net/wiki/spaces/~712020ef582a34887949aa80daf20d290f4d9e/pages/1467580742),
part of the 12-page documentation package rooted at
["Apty Live Browser Debugging Agent"](https://apty.atlassian.net/wiki/spaces/~712020ef582a34887949aa80daf20d290f4d9e/pages/1467679209).
No findings changed as part of that documentation task — this file remains
the authoritative source; the Confluence page is a navigable summary of it.

## Fixed

### WP14. Reading Apty's published files and the page for a workflow case (SE flow D-2)

- **Severity**: High (was) → Fixed
- **Affected components**: `packages/agent-core/src/apty/content-host.ts`,
  `case-content.ts`, `conversation/storage.ts`;
  `packages/browser-runtime/src/apty/replay/` (`content-source.ts`,
  `case-replay.ts`), `apty/probes/` (`page-readers.ts`, `tab-page.ts`),
  `apty/ask-dapty/client.ts`, `case/case-recorder.ts`,
  `conversation/conversation-storage.ts`.
- **Risk**: a host the page or the SE names could point the Agent at a
  private-network service (A1); a slow or huge body could hold the panel
  (A2); a page getter on the player config or a user-ID path would run
  customer code (O-4); the stored conversation, the agent's history and
  the case record kept segment names, selectors, IDs and item names read
  from the content files (A13).
- **Fix**: one host gate (`checkContentHost`) for every way a host
  arrives, and reads only from a base that passed it; GET, catalogue paths,
  no credentials, no redirects; 10 s for the whole body, 5 MB per file
  (`too_large`), 25 MB per case (`case_too_large`); closing a case aborts
  its reads and Ask Dapty's stream (`aborted`). Page reads take data
  properties only and read Session/LocalStorage in the isolated world. A
  case tool's or Apty evidence tool's result is replaced by a note before
  the conversation or history is written; the case record drops the environment's name and
  strips item names and IDs from the symptom.
- **Verification**: `content-source.test.ts` (every arrival path, the
  limits), `case-replay.test.ts`, `client.test.ts`, `case-recorder.test.ts`,
  `no-page-code.test.ts`, `storage.test.ts`, `conversation-storage.test.ts`;
  E2E `se-flow-5x` "stops a read in flight at once…" and "keeps none of it
  in the extension's storage…".
- **Residual risk**: in the main world a page can still patch
  `Object.getOwnPropertyDescriptor` or hand a Proxy; page reads through
  `chrome.scripting.executeScript` are bounded but not abortable; the
  site's hostname is kept on a stored conversation and a case, as
  PRIVACY.md lists.
- **Status**: Fixed (Phase 1 completion D-2; see `docs/tasks/se-flow/PHASE-1-REVIEW.md`).

### K25. Cases, support bundles and feedback: what may leave the device

- **Severity**: Medium (by design, nothing leaves without the SE)
- **Affected component**: `packages/browser-runtime/src/case/*`,
  `storage/case-store.ts`, the review dialog
- **Risk**: a case or bundle could carry KB card text, customer names, user
  ids, emails or tokens to wherever the SE pastes it.
- **Fix** (D-CASE1, D-CASE2): records hold ids, numbers, codes and the SE's
  own Strict-redacted symptom; bundles pass Strict redaction, the content
  deny list, an email and long-id pass, and a URL pass (origin and path,
  ids as `:id`, a customer's host as `customer-app`); everything is shown in
  full before Copy or Download; the extension sends nothing.
- **Verification**: `support-bundle.test.ts` (planted email, token, user
  id, customer host and a chunk's unique word absent from every format),
  `case-recorder.test.ts`, `feedback-store.test.ts`, and the E2E files
  `support-bundle`, `feedback` (no request while exporting).

### K23. A KB pack proved it was whole, not who built it, and never expired

- **Severity**: High
- **Affected component**: `packages/agent-core/src/kb/pack.ts`,
  `effective-settings.ts` (`isDemoKbPack`), the KB store and index source
- **Risk** (G1 to G4 in `docs/tasks/kb-rag/FIXES-K23.md`): anyone could edit
  a pack and recompute its checksum, so a pack with changed card text (wrong
  settings, or text written to steer the model) imported like the KB
  owner's own; any pack naming a `.invalid` site got the demo exception
  (its text to the model with no policy, D-SEC1, and no redaction floor,
  D-SEC3); a pack was used forever; IT could not say whose packs to trust.
- **Fix** (KB-RAG K25, A7; D-SEC8 to D-SEC11): schema 3 packs carry an
  ECDSA P-256 signature over their checksum and an `expiresAt`. A pack is
  used only when signed by a trusted key (built-in, or the policy's
  `trustedPackKeys`, less `revokedPackKeyIds`) and within its dates
  (`maxPackAgeDays` can shorten them), checked at import and at every read;
  a check that throws counts as a failure. A demo pack is one signed with
  the published demo key on a `.invalid` site. Unsigned packs are used only
  under `allowUnsignedPacks`. `npm run audit:kb-pack` fails on any PEM
  private key in the tree but the demo key.
- **Verification**: `packages/agent-core/src/kb/pack-signature.test.ts`,
  `packages/browser-runtime/src/kb/kb-trust.test.ts`,
  `tooling/scripts/check-no-kb-pack.test.mjs`,
  `tooling/e2e/kb-signing.e2e.test.mjs`.

### 0. Risky-action approval could be granted by the model itself

- **Severity**: Critical
- **Affected component**: `packages/browser-runtime/src/tools/approval.ts`
  and every gated tool (`run_console_command`, `fill_element_by_uid`,
  `fill_form`, `computer` type/key, `upload_file_to_input`, downloads; risky
  clicks and new tabs since finding #18)
- **Risk**: The gate returned `needs_approval` and the action ran when the
  model called the `confirm_risky_action` tool with `userConfirmed: true`.
  Nothing verified that a person had agreed, so a prompt-injected page
  could have the model approve its own action. `run_console_command`
  executes model-supplied JavaScript in the logged-in page through CDP
  `Runtime.evaluate`. A single approval also granted every risky tool on
  that origin permanently, in every conversation.
- **Current mitigation**: The gated call now waits for a click on Allow or
  Deny in the side panel's approval prompt; the decision goes from the UI
  straight to `resolveApproval` and never through the model, and
  `confirm_risky_action` no longer exists. Requests from the service worker
  (MCP bridge) are relayed to the side panel, and decisions are accepted
  only from this extension's own pages, never from content scripts. With
  no UI able to show the request, or after 5 minutes without an answer,
  the call is denied. "Allow on this site" grants are per tool and origin,
  expire after 15 minutes, and are listed and revocable on the options
  page.
- **Status**: Fixed. `approval.test.ts` and `tool-relevance.test.ts` assert
  that no model-callable approval exists and that unanswered, denied and
  forged decisions never run the action.

### 1. `externally_connectable` allowed any localhost webpage to control the extension

- **Severity**: High
- **Affected component**: `apps/browser-extension/manifest.json`
- **Risk**: The manifest allowlisted `"http://localhost:*/*"`. Any web page
  served from `http://localhost` on **any port** — a dev server, a
  Docker container's exposed port, another compromised local tool — could
  call `chrome.runtime.sendMessage(extensionId, {action: "openWithPrompt",
  prompt: "..."})`, forcing the side panel open and injecting a prompt that
  gets auto-submitted to the AI agent (`usePendingPrompt` in
  `apps/browser-extension/src/components/app-root.tsx`). Combined with the
  extension's broad permissions (`debugger`, `<all_urls>`), this is a real
  local-webpage-to-agent-action escalation path.
- **Current mitigation**: `externally_connectable` changed to `{"ids": []}`
  — no web origin and no other extension is allowlisted. The
  `onMessageExternal` handler in `background.ts` is now unreachable by
  design; a comment there explains why and warns against re-adding a
  wildcard.
- **Recommended fix**: Done. If external messaging is needed later (e.g.
  for the Studio integration), allowlist a specific, deliberately-chosen
  extension ID — never a wildcard host/port pattern.
- **Status**: Fixed (prior session, commit `2d94ffd`).

### 1b. No multi-session/multi-tab diagnostic isolation

- **Severity**: Medium (was) → Fixed
- **Affected component**: all tools in `packages/browser-runtime/src/tools/`
  that call `getActiveTab()` (`tab-utils.ts`) — `apty.ts`, `devtools.ts`,
  and others; the agent invocation in `packages/agent-core/src/agent/apty-agent.ts`
- **Risk**: every diagnostic tool operated on "whichever tab is currently
  active in the window," not a tab bound to a specific debugging
  conversation. If a user had two conversations open (different windows,
  or switched tabs mid-conversation), evidence collected for one
  conversation could actually come from the wrong tab/page — a correctness
  and isolation problem, not just an inconvenience: a diagnosis for "Chat
  A" could silently be built from "Chat B"'s page state. A separate,
  related bug found during the fix: restoring a past conversation from the
  history dropdown never rebound the live agent session, so the next
  message could continue a *different* conversation's actual agent memory
  (LLM message history), not just the wrong tab.
- **Current mitigation**: `ChatOptions.runContext` is now threaded through
  `@openai/agents`' `run()` and forwarded to every tool as
  `context.context`. `apps/browser-extension/src/services/conversation-tab-binding.ts`
  binds each conversation to whichever tab was active the first time it
  had a real session id (`Map<sessionId, tabId>`, not a global), and
  `resolveDiagnosticTab()` (`tab-utils.ts`) prefers that bound tab —
  re-verified live via `chrome.tabs.get` in case it was closed — over the
  old unconditional `getActiveTab()` call. Wired into all 5 `apty.ts`
  tools and both `devtools.ts` tools. Separately, `ConversationData.agentSessionId`
  plus `useChat().bindSession()` fixed the agent-memory-contamination bug.
  Fully unit- and integration-tested (see `PROJECT_PROGRESS.md`'s
  "Multi-Session Isolation — Implementation Notes").
- **Recommended fix**: Done. Remaining, lower-severity follow-ups (not
  security-relevant on their own): first-turn tab binding is best-effort
  (falls back to the pre-existing active-tab behavior, no regression);
  `InterventionManager`'s conversation-mode field isn't yet keyed by
  conversation (harmless today since only one conversation is active per
  window at a time); no concurrent multi-pane chat UI exists within one
  window. See `PROJECT_PROGRESS.md` for details.
- **Status**: Fixed.

### 8. `debugger-manager.ts` deleted extension iframes from the customer's live page on every diagnostic attach

- **Severity**: Medium (was) → Fixed
- **Affected component**: `packages/browser-runtime/src/automation/debugger-manager.ts`
- **Risk**: `safeAttachDebugger()` ran a content script before every
  `chrome.debugger.attach()` call that recursively searched the entire
  page — including into every Shadow DOM subtree — for any `<iframe
  src="chrome-extension://...">`, from **any** extension (not scoped to
  this one's own id), and called `.remove()` on each one found. This ran
  on every use of `get_network_diagnostics`, `get_runtime_diagnostics`,
  `analyze_element_selectors`, and any other CDP-based tool. Inherited
  unchanged from the original upstream import, with no comment explaining
  why, no test, and no evidence in this codebase that it was ever actually
  required (nothing here injects such an iframe). For a product whose
  entire value proposition is "trust the live page as evidence," silently
  deleting page elements as a side effect of enabling diagnostics is a
  direct instance of "diagnostics create the problem being diagnosed" —
  concretely, if Apty's own Widget/Client/Player ever renders as an
  overlay iframe, this code could delete it while investigating exactly
  "why isn't the widget showing," manufacturing the symptom under
  investigation.
- **Current mitigation**: Removed entirely — `safeAttachDebugger()` no
  longer touches the page at all, only the CDP attach/detach lifecycle. 5
  new regression tests (`debugger-manager.test.ts`) assert
  `chrome.scripting.executeScript` is never called during attach, detach,
  reuse-of-an-already-attached-tab, a failed attach, or auto-detach.
- **Recommended fix**: Done. See `DECISIONS.md` for why this was removed
  outright rather than replaced with a scoped version.
- **Status**: Fixed.

### 14. MCP daemon token travelled in the connection URL

- **Severity**: Low (was) → Fixed
- **Affected component**: `apps/mcp-bridge/src/daemon-server.ts`, its
  clients, and `packages/browser-runtime/src/ws-bridge/ws-mcp-server.ts`
- **Risk**: every WebSocket connection sent the daemon's secret as
  `?token=`, where any proxy, log line or URL history that records request
  URLs would keep it.
- **Current mitigation**: clients offer the subprotocols `apty-mcp.v1` and
  `apty-token.<token>`; the daemon reads the token from
  `Sec-WebSocket-Protocol`, answers with `apty-mcp.v1` only (never echoing
  the token), and refuses a `?token=` URL. Tested in
  `daemon-server.test.ts` and end to end in `tooling/e2e/mcp.e2e.test.mjs`.
- **Status**: Fixed.

### 15. Skills could load remote code from a CDN

- **Severity**: Medium (was) → Fixed
- **Affected component**: `packages/browser-runtime/src/vm/quickjs-manager.ts`
- **Risk**: a skill's `import` was fetched from `esm.sh` at run time and
  executed in the QuickJS sandbox: unreviewed remote code, and a Chrome Web
  Store policy violation.
- **Current mitigation**: the CDN loader is deleted; a skill may import
  `fs` and the modules bundled with the extension, and any other import is
  refused before the script runs. Because a script can be written by the
  model itself (the skill-creator skill) and runs with QuickJS's own
  `eval`, every run needs a click in the side panel, and its fetch bridge
  never sends cookies or follows redirects.
- **Status**: Fixed.

### 16. An approval answered after an MCP call timed out still ran the action

- **Severity**: Medium (was) → Mitigated
- **Affected component**: `packages/browser-runtime/src/tools/approval.ts`
- **Risk**: an MCP tool call times out after 60 s while its approval prompt
  waited 5 minutes, so a late Allow ran an action the MCP client had
  already been told had failed, and might retry.
- **Current mitigation**: requests from outside a chat expire after 40 s,
  leaving the approved action about 20 s to finish inside the bridge's
  timeout; the prompt shows the requester and the time left. The timeout
  still doesn't cancel an action that is already running, so a slow one
  (a large upload) can finish after the caller hears "timed out".
- **Status**: Mitigated.

### 17. No static analysis or secret scanning in CI

- **Severity**: Medium (was) → Fixed
- **Affected component**: `.github/workflows/`
- **Current mitigation**: CodeQL (`security-extended`) runs on
  JavaScript/TypeScript and the workflows for every push and pull request
  to `main` and weekly; TruffleHog scans the new commits of every push and
  pull request, docs-only ones included (`secret-scan.yml`), skipping test
  files whose fake credentials it would flag; `npm run test:coverage` gates coverage of the approval, sender,
  cross-extension, network-capture and redaction modules. Turn on GitHub's
  own secret scanning and push protection in the repository settings too.
- **Status**: Fixed.

### 19. Apty KB text could reach any AI destination, and no admin could stop it (KB-RAG K22)

- **Severity**: High (was) → Fixed
- **Affected components**: `packages/agent-core/src/config/` (`org-policy.ts`,
  `effective-settings.ts`, `destination.ts`), `packages/agent-core/src/kb/egress.ts`,
  `packages/browser-runtime/src/runtime/` (`org-policy.ts`,
  `effective-settings.ts`, `kb-egress.ts`), `apps/browser-extension/src/services/`
  (`ai-provider.ts`, `kb-egress-log.ts`, `org-policy.ts`),
  `packages/browser-runtime/src/ws-bridge/ws-mcp-server.ts`, the manifest's
  `storage.managed_schema`.
- **Risk**: masking targets secrets and personal data, so internal KB card
  text left unchanged (G1) with any `search_kb` result or KB matches answer
  (G2), to any of 15 providers, any custom host or custom model (G3), with
  redaction possibly Off (G4), to the MCP bridge too (G6), with no admin
  control (G5) and no record of what was sent (G7).
- **Fix**: KB results carry a source tag set where they are made; the first
  outbound filter (also run over the summary request's source) withholds
  their text unless only demo packs are loaded or a managed policy approves
  the destination (D-SEC1), failing closed when the check cannot run or the
  send cannot be recorded. `createAIProvider` refuses, when built, for each
  model id and in `fetch` on every request, a destination off the policy's
  allow-lists (D-SEC4); an invalid policy allows none. The effective
  redaction mode is never weaker than Standard while a non-demo pack is
  loaded, nor than the policy's floor (D-SEC3). Every settings reader goes
  through `loadEffectiveSettings()` (`npm run audit:settings-readers`), so a
  policy-set field cannot be changed in Options or by writing storage
  (D-SEC2). The MCP bridge gets no KB text without `kbToMcp`, and no
  connection with `allowMcpBridge: false` (D-SEC5). Each request that carried
  KB text is recorded on the device, ids only (D-SEC6).
- **Test-only seam**: E2E tests set a policy through
  `chrome.storage.local` only in a build made with
  `VITE_APTY_E2E_POLICY_SEAM=1` (`tooling/e2e/policy-build.mjs`); in a
  production build the branch is dropped, and `npm run build` fails if
  `dist/` holds it (`check-dist-policy.mjs`).
- **Residual risk**: a key pushed by `preset.aiToken` is visible to the user
  in chrome://policy (D-SEC7 prefers a gateway that needs no shared key);
  anyone with the browser profile can read the imported pack and the
  record; a user who can uninstall the extension or edit the machine's
  policy files is outside what an extension can enforce.
- **Status**: Fixed. See [ORG_POLICY.md](ORG_POLICY.md).

### 18. Clicks and new tabs ran without approval

- **Severity**: High (was) → Fixed
- **Affected component**: `packages/browser-runtime/src/tools/element.ts`
  (`click`), `tools/computer.ts` (click and drag actions), `tools/tab.ts`
  (`create_new_tab`), `tools/click-risk.ts`
- **Risk**: a prompt-injected page could steer the model to open
  `https://attacker.example/?d=<data it read>` in a new tab, carrying page
  data out, or to click a destructive or confirming control (Delete, Submit,
  Pay) with no approval. Only typing, filling and console commands were
  gated.
- **Current mitigation**: `create_new_tab` opens a page on the current tab's
  origin at once; another origin needs a click (an "Allow on this site"
  grant for that destination origin skips it); a non-`http(s)` scheme or a
  query plus fragment over 128 characters always asks and never offers to
  remember. `click` inspects the target in the page first
  (`inspectClickTarget`, any frame, open and closed shadow roots) and asks
  when it submits a form, links to another origin, is labelled with a word
  from `RISKY_CLICK_WORDS`, or cannot be found. The `computer` tool's click
  and drag actions map the screenshot point to the element under it and
  apply the same rules; a point on a frame or canvas, or with no screenshot
  to map it, asks. Grants stay per tool and origin, so a click grant never
  opens a tab.
- **Status**: Fixed. `click-risk.test.ts`, `element.test.ts`,
  `computer.test.ts`, `tab.test.ts` and the "approval for clicks and new
  tabs (A1)" suite in `tooling/e2e/agent.e2e.test.mjs` (an "evil" server on
  another origin sees zero requests after Deny).
- **Residual**: the word list is English and heuristic; a destructive
  control with no telling label or form (for example a `div` with a click
  handler named "Go") still runs at once. The DOM Health application audit
  navigates the bound tab to same-origin discovered links itself
  (`apty/page-navigation.ts`), outside the click tool; that path was not
  changed.

## Open — fixable within this repo, not yet done

None currently — the one entry that was here (1b, multi-session/multi-tab
diagnostic isolation) is now Fixed above.

## Open — flagged, not fixed (needs Apty-side input to resolve)

### 2. The agent can act on every site

- **Severity**: Medium
- **Affected component**: `apps/browser-extension/manifest.json`
  (`<all_urls>` host permission, `debugger`)
- **Risk**: the agent's tools can read any site open in the browser,
  including banking or personal email, not just Apty-related applications.
- **Current mitigation**: every state-changing tool waits for the user's
  click in the side panel, and "Allow on this site" grants are per tool and
  origin, expire after 15 minutes and can be revoked in Options. The old
  `host-access-config.json` (`include-all`) was never read by any code and
  has been deleted along with its unused `HostAccessManager`.
- **Recommended fix**: narrow host permissions to Apty's target
  application domains (Salesforce, ServiceNow, Workday, Apty's own
  domains, etc.) once that list is known, moving `<all_urls>` to
  `optional_host_permissions`.
- **Status**: Open. Needs Apty's list of target application domains.

### 3. Console-capture bridge runs on `<all_urls>`

- **Severity**: Medium
- **Affected component**: `apps/browser-extension/src/entrypoints/content/console-bridge.ts`
  (which also installs DOM Health's `pushState`/`attachShadow` hooks),
  registered on `<all_urls>` by the service worker since B5
  (`packages/browser-runtime/src/runtime/page-hooks-registration.ts`)
- **Risk**: This MAIN-world script wraps `console.log/info/warn/error/debug`
  and buffers every call, on every page the user visits — not just Apty
  pages. If the user is debugging on one tab while their banking site's tab
  logs something sensitive to console in the background, that would also be
  buffered (though it is not sent anywhere automatically — only returned
  when `get_apty_page_logs` is explicitly called by the agent against the
  *currently active* tab).
- **Current mitigation**: Sensitive-value redaction (`packages/apty-debug-contract/src/redact.ts`, `json-redact.ts`)
  strips tokens/passwords/headers from anything returned via
  `get_apty_page_logs`, and the tool only reads the active tab's buffer,
  not every tab's. The buffer is in-page memory only — nothing is persisted
  to `chrome.storage` or sent anywhere until explicitly queried. Since B5
  the user can turn the script off, or exclude sites, in Settings →
  Troubleshooting; it is registered with `chrome.scripting.registerContentScripts`
  (`excludeMatches` from that list) instead of a static manifest entry, and
  `get_apty_page_logs` no longer injects it into an excluded page.
- **Recommended fix**: Scope the content script's `matches` to Apty's
  target application domains, same as finding #2, once known (the dynamic
  registration takes such a list directly).
- **Status**: Open, mitigated by the switch. Needs Apty's target domain list.

### 4. Apty Studio/Widget/Client integration mechanisms are unconfirmed designs

- **Severity**: Low (currently — these paths are inert until configured)
- **Affected component**: `packages/browser-runtime/src/apty/{widget,client,studio}-diagnostics.ts`
- **Risk**: The `window.__APTY_WIDGET__`/`window.__APTY_CLIENT__` contracts
  and Studio's cross-extension-messaging message types
  (`apty-debug-agent:get-studio-status`, etc.) are this session's proposed
  design, not confirmed with Apty's Widget/Client/Studio teams. If/when
  those teams implement something, the message payloads they send need the
  same untrusted-input treatment as any other page data (validate shape,
  don't trust free-form fields blindly) before being surfaced to the model.
- **Current mitigation**: All three providers default to `NotConfigured*`
  stubs that return `status: "not_configured"` and empty logs — no live
  data path exists to secure yet. Widget/Client logs already pass through
  `redactLogs` even though no live source exists yet.
- **Recommended fix**: When Apty implements a real handler for
  Widget/Client/Studio, validate its response shape with Zod before
  returning it from the tool — follow the pattern now implemented for
  Service Worker diagnostics (see finding #4a below), which had this exact
  gap and has since been fixed.
- **Status**: Open for Widget/Client/Studio, low priority until a real
  integration exists for any of them.

### 4a. [FIXED THIS SESSION] Service-Worker diagnostic responses were not validated or redacted

- **Severity**: Medium (was) → Fixed
- **Affected component**: `packages/browser-runtime/src/apty/service-worker-diagnostics.ts`
- **Risk**: The original implementation cast an external response directly
  (`response as ServiceWorkerDiagnosticResponse`) with no schema
  validation, and did not redact log messages before returning them —
  unlike the Widget/Client providers, which already redacted. A malformed
  or hostile response (from a misconfigured or compromised extension at
  the configured ID) could have passed through unvalidated, and any
  secrets accidentally logged by a real Apty service worker would have
  reached the model in the clear.
- **Current mitigation**: Both the messaging and HTTP-endpoint paths now
  validate every response against a Zod schema (`statusResponseSchema`,
  `logsResponseSchema`) before use — a malformed response yields
  `status: "error"` (status) or an empty array (logs), never a crash and
  never unvalidated pass-through. Logs are redacted via `redactLogs`
  before being returned. An oversized logs array (>2000 entries) is
  rejected outright as a defensive ceiling against a misbehaving producer,
  independent of whatever bound the producer itself claims to enforce.
  Covered by 16 tests in `service-worker-diagnostics.test.ts`, including
  explicit malformed-response and oversized-array cases.
- **Recommended fix**: Done. Apply the same validate-then-redact pattern
  to Widget/Client/Studio responses once those integrations go live (see
  finding #4).
- **Status**: Fixed.

## Reviewed — no new finding

### 14. KB retrieval: KB packs, `search_kb` and the KB cards in the side panel (KB-RAG, 2026-11-06)

- **Affected components**: `tooling/scripts/kb/build-kb-pack.mjs`,
  `packages/agent-core/src/kb/`, `packages/browser-runtime/src/storage/kb-store.ts`,
  `packages/browser-runtime/src/kb/`, `packages/browser-runtime/src/tools/kb.ts`,
  the Options Knowledge base card, the verdict card's "From the KB card", the
  KB matches card ([`kb-rag.md`](../development/kb-rag.md)).
- **Internal KB text on SE machines**: an imported pack's card text sits in
  the extension origin's IndexedDB (`apty-kb-db`), like conversations: other
  extensions and web pages cannot read it; anyone with the browser profile
  can. **Remove** in Options deletes it.
- **The public repository** (MASTER.md rules 2 and 4): no pack, card text or
  Confluence credential is committed, built in CI or bundled.
  `.gitignore` ignores `*.kbpack.json` and `kb-pack*/`, and
  `npm run audit:kb-pack` fails CI, the release workflow and the release
  dry run on those names or on a file carrying the pack's kind marker, the
  built extension included; it prints paths only. Tests build synthetic
  packs at run time from FIXTURE cards.
- **The pack is untrusted input**: `parseKbPack` checks the size before
  parsing (25 MB), then the kind, the schema version, the shape (zod), the
  limits (5,000 chunks, 1,000 characters a chunk), the internal references,
  card URLs (Confluence page URLs only) and the sha256. A refused file keeps
  the loaded pack. Card text is rendered as React text, never as HTML or
  Markdown, on the Options, verdict and KB matches cards; the model's answer
  quoting it goes through the usual sanitized Markdown renderer, whose links
  ask before opening.
- **Card text to the AI provider**: only through `search_kb` results and the
  KB matches answer kept in the session, both through `applyResultPrivacy`
  and the outbound filters like every tool result (DATA_FLOW.md). The one
  change near the URL policy: a whole value of exactly
  `kb://<digits>#L<1-4>` (the tool's own citation) is kept as it is; it holds
  no page data, and every other value, including `kb:` values of any other
  shape, is masked as before (`result-privacy.test.ts`).
- **The model's reach**: `search_kb` takes a query (at most 300
  characters), `topK` (1 to 5) and layers; it cannot name a pack, a URL or a
  page to fetch, and nothing is fetched. No permission, host or
  `externally_connectable` entry was added.
- **The builder's token**: a read-only service account's classic API token,
  read from `CONFLUENCE_EMAIL` and `CONFLUENCE_TOKEN`, sent only as Basic
  auth to the configured Atlassian site, never written to disk or printed
  (tested); the pack is written outside the repository with mode 600.
- **Conclusion**: no new permission or network path from the extension;
  internal text is kept to the SE's own browser and the provider they chose,
  under the existing masking. Accepted as reviewed, no new finding.

- **K10–K20 (2026-11-09), reviewed, no new finding.** Packs now carry an
  Apty version and are stored one per version (`pack:<version>`,
  `meta:<version>`); the earlier single pack moves to 5.x, its body checked
  against its meta's sha256 before the move. A schema 2 pack is untrusted
  input like schema 1 (size, kind, schema, shape, references, checksum, and
  chunks refused on stub and routing cards); the owner's synonym groups are
  bounded (200 groups, 30 members, 60 characters). Card links are built
  from a site and space key validated against `[a-z0-9.-]` and
  `[A-Za-z0-9~_-]`, falling back to the version's Apty space. Tool results
  name the card's site and space instead of a URL, so the Strict URL policy
  keeps the card's title (it had read `{ url, title }` as a browser tab);
  redaction semantics are unchanged. The grounding check marks text in the
  rendered answer without changing it or injecting markup through Markdown.
  The page capture a check uses keeps whole Apty content bodies (a
  `tenant-…` path only, deny list and redaction applied) in memory, never
  in a tool result, for 15 minutes; Capture and reload runs only on a
  click. The 4.x Client bridge (`docs/integrations/apty/4X-BRIDGE.md`)
  requires the Client to check `sender.id` against the Agent's two IDs and
  apply the same deny list and size caps; it is not in this repository.

### 13. Apty Client extension Service Worker network inspection (this session)

- **Affected component**: `packages/browser-runtime/src/apty/extension-network-inspector.ts`,
  `packages/browser-runtime/src/tools/extension-network.ts`.
- **New capability, no new permission**: this is the first tool that
  attaches the extension's own `debugger` to a *different* extension's
  Service Worker target (`{ targetId }`, resolved via
  `chrome.debugger.getTargets()`) rather than a tab (`{ tabId }`). Both
  `debugger` and `management` were already declared in `manifest.json`
  before this session (used by `get_network_diagnostics` and the
  unregistered `tools/tools/extensions/index.ts` respectively) — no
  manifest change was made. In practice, `chrome.debugger` + `management`
  already allowed attaching to any installed extension's Service Worker;
  this is simply the first code path that exercises it, for the Apty
  Client specifically.
- **What constrains the target**: the extension ID is supplied by the
  model/user (from chat, or the Options panel's configured
  `clientExtensionId`) and validated (`/^[a-p]{32}$/`) before any Chrome
  API call; `chrome.management.get()` must resolve it to a real, enabled
  extension; and the matched target must be that specific extension's
  `service_worker`-type target, not an arbitrary page. There is no
  wildcard/broadcast path — `resolveServiceWorkerTarget()` only ever
  attaches to the single extension id it was given.
- **Response body handling**: `Network.getResponseBody` output is
  redacted with the existing `redactSensitiveText()` before being
  returned to the model or recorded as evidence; binary bodies (by MIME
  type) are reported as binary and never decoded/returned, so an image or
  other binary resource can't be misread as text and leak structured
  binary content past redaction's text-pattern matching.
- **Resource matching stays deterministic**: `matchResources()` is pure
  browser-runtime logic — the model supplies a query string but cannot
  select or fabricate which observed request/response is returned; a
  false-positive match is bounded by the same exact/path/fragment ranking
  used everywhere, not model judgment.
- **Cleanup**: forced-cleanup listeners
  (`chrome.debugger.onDetach`/`chrome.management.onUninstalled`/
  `onDisabled`, registered once lazily, mirroring
  `network-capture-session.ts`) tear down a conversation's session if the
  target Service Worker detaches or the extension is disabled/uninstalled
  outside an explicit `disconnect_apty_client` call, preventing the same
  class of leaked-listener/permanently-busy-slot bug finding #12 fixed.
- **Conclusion**: no new permission, no new sensitive-data exposure path
  beyond what redaction already covers, and the target is fully
  constrained by a validated, explicit extension id — accepted as
  reviewed, no new finding.

### 12. Investigation-aware network capture session (this session)

- **Affected component**: `packages/browser-runtime/src/apty/network-capture-session.ts`,
  `packages/browser-runtime/src/tools/network-capture.ts`
- **Review**: adds no new permission and no new attack surface — it reuses
  exactly the same `debugger`/CDP surface `get_network_diagnostics`
  already has (the `Network` domain via `debuggerManager`/`CdpCommander`),
  and every captured request's headers are redacted through the existing
  `redactHeaders()` before being stored or returned, identically to
  `get_network_diagnostics`. This reimplements what PR #11 attempted
  (reviewed in an earlier session — see `DECISIONS.md` and
  `PROJECT_PROGRESS.md`'s "MCP Bridge Tool-Registry Fix & PR #11 Review")
  but fixes the two defects that made that PR unmergeable, both of which
  are security-relevant in their own right, not just code-quality
  cleanups:
  - **Forced-cleanup listeners** (`chrome.tabs.onRemoved`/
    `chrome.debugger.onDetach` → `forceCleanupForTab()`) prevent a
    resource leak: without them, a tab closing or the debugger detaching
    mid-capture left a heartbeat `setInterval` running forever and
    permanently blocked that conversation from starting a new capture — an
    availability bug a page under investigation (or just an ordinary tab
    close) could trigger.
  - **`MAX_CAPTURED_REQUESTS = 2000`** (oldest-evicted-first) is itself a
    DoS/resource-exhaustion mitigation, not only a size-hygiene nicety: an
    unbounded in-memory request map meant a page generating a long or
    unusually noisy stream of requests during a capture (deliberately, via
    prompt-injected instructions to reproduce excessive traffic, or
    incidentally) could grow the extension's memory without limit. The cap
    bounds that regardless of cause, and the new `truncated` flag makes the
    bound visible to the model/user rather than silently dropping data.
- **Conclusion**: no new sensitive-data exposure or permission; the two
  fixes are themselves mitigations (bounded memory, no leaked long-lived
  timers/listeners), not new risks.
- **Status**: Reviewed, no finding.

### 7. Investigation-first side panel UI (this session)

- **Affected component**: `apps/browser-extension/src/components/investigation/`
- **Review**: the new UI renders `DiagnosticEvidence.data` (evidence
  timeline) and Apty component-status payloads directly, but only ever
  reads them from `evidence-store.ts`/`investigation-session.ts` — the
  same stores every diagnostic tool already writes to *after* redaction
  (`packages/apty-debug-contract/src/redact.ts`, `json-redact.ts`). No new code path reads raw page/network/log content
  before redaction, and no new data leaves the extension (the UI's
  "Verify diagnosis" button sends a chat message through the existing
  agent loop; "Stop Investigation" calls the same in-process
  `stopInvestigation()` function a tool would). The browser context bar
  (`use-current-target.ts`) intentionally exposes only a tab's title and
  hostname, never the full URL/query string. Selector candidates
  (`selector-analysis-display.tsx`) render already-redacted attribute/text
  values (`redactSensitiveText`, applied in `tools/selector.ts` before the
  candidates are ever generated).
- **Conclusion**: no new sensitive-data exposure. Cross-conversation
  isolation is unaffected — the UI reads state keyed by the same
  `sessionId`/`conversationId` the tools themselves use, never a global.
- **Status**: Reviewed, no finding.

### 9. Investigation planner, structured hypotheses, and the verification guard (this session)

- **Affected component**: `packages/browser-runtime/src/apty/investigation-planner.ts`,
  `investigation-session.ts`, `packages/browser-runtime/src/tools/investigation.ts`
- **Review**: `planInvestigation()` is pure string matching against a
  hardcoded template registry — it never executes anything, reads no page
  content, and returns only tool names/descriptions authored in this
  repo, so it cannot be influenced by untrusted page data. `Hypothesis`
  fields (`statement`, `supportingEvidenceIds`, `contradictingEvidenceIds`)
  are set by the model via tool calls and rendered as plain text in the UI
  (`diagnosis-card.tsx`) — no new HTML/script injection surface beyond
  what already existed for `diagnosis`/`userProblem` text (React escapes
  text content by default; no `dangerouslySetInnerHTML` was added).
  `evidenceId` references inside hypotheses are opaque strings the model
  copies from `get_investigation_timeline` output — never dereferenced
  into raw evidence data by this new code, so no redaction bypass is
  possible through this path. The verification guard downgrades
  `confidence`, a plain string field — no new privileged operation is
  gated by it, only what gets displayed as "CONFIRMED" to the user.
- **Conclusion**: no new sensitive-data exposure or injection surface.
- **Status**: Reviewed, no finding.

### 11. Autonomous investigation orchestrator (this session)

- **Affected component**: `packages/browser-runtime/src/apty/investigation-orchestrator.ts`,
  and its call sites in `tools/apty.ts`, `tools/devtools.ts`,
  `tools/selector.ts`
- **Review**: adds no new permission and no new external surface — it
  reads no page/network/log content itself. `recordToolCall()` stores
  only a tool name and a JSON-stringified, order-independent *signature*
  of that call's arguments (e.g. `{tabId, uid}`), never raw evidence
  payloads or tool output, in an in-memory, per-conversation ledger capped
  at 200 entries (`MAX_TRACKED_CALLS`) — bounded the same way
  `evidence-store.ts`'s 500-item cap is, and cleared the same way other
  per-conversation state is (`clearToolCallLog`, alongside
  `clearInvestigation`/`clearEvidence`). `getBudgetStatus()`/
  `decideNextAction()` are pure functions over that ledger plus the
  existing `InvestigationSession`/evidence data — no new data read, no new
  browser API called. The budget/loop limits themselves (25 tool calls,
  15 minutes, duplicate-call detection) are a security-relevant control in
  their own right: a DoS/cost-control bound on how much CDP/debugger
  activity, network capture, scripting-injection, etc. a single
  investigation (and, transitively, a single untrusted page's ability to
  provoke tool calls via prompt injection) can trigger before the model is
  told to stop.
- **Conclusion**: no new sensitive-data exposure, no new permissions; the
  guardrail is itself a mitigation (bounds runaway tool-calling), not a
  new risk.
- **Status**: Reviewed, no finding.

### 10. Console/runtime event classification (this session)

- **Affected component**: `packages/browser-runtime/src/apty/log-classification.ts`,
  `tools/apty.ts` (`get_apty_page_logs`), `tools/devtools.ts`
  (`get_runtime_diagnostics`)
- **Review**: `classifyLogEntry()` is pure regex pattern-matching over a
  `text`/`level`/`hint` triple already produced by the existing
  redaction/capture path — it reads no new data, calls no new browser API,
  and requests no new permission. In both call sites it runs *after*
  `redactSensitiveText()`/`redactLogs()` has already run on the entry, so a
  secret that redaction would have caught is never re-exposed by a
  classification label (the classifier only ever adds a `category` field
  alongside the already-redacted text, never echoes raw input back). The
  CDP `entry.source` hint added to `get_runtime_diagnostics`'s captured
  events is a small enum string (`"javascript"`, `"security"`,
  `"network"`, etc., as defined by the CDP `Log.entryAdded` spec) with no
  free-form content of its own. `summarizeLogCategories()` only counts
  already-classified labels.
- **Conclusion**: no new sensitive-data exposure, no new permissions, no
  redaction-ordering risk.
- **Status**: Reviewed, no finding.

## Reviewed — accepted as inherent to the product category

### 5. `debugger` permission and `<all_urls>` host permissions

- **Severity**: Informational
- **Affected component**: `apps/browser-extension/manifest.json`
- **Risk**: `chrome.debugger` grants full Chrome DevTools Protocol access
  to any attached tab (network, DOM, runtime, ability to inject JS via
  `Runtime.evaluate` if ever used) — broader than what any single tool
  strictly needs at a time. `<all_urls>` host permissions let content
  scripts and `chrome.scripting.executeScript` run on any site.
- **Current mitigation**: `debuggerManager` auto-detaches after 30s of
  inactivity and on tab close (`packages/browser-runtime/src/automation/debugger-manager.ts`);
  `run_console_command` does run model-supplied JavaScript through
  `Runtime.evaluate`, but only after a person clicks Allow for that exact
  expression (finding #0). Other CDP use is `Input.*` (computer-tool
  automation), `DOM.*` for file inputs (also approval-gated), and
  `Network.*`/`Log.*`/`Runtime.enable`+`exceptionThrown` (read-only
  observation). Page response bodies are only fetched when the user
  enables it under Settings → Data handling. The broad permissions
  themselves are structurally necessary for the class of debugging tool
  being built, and — with governance in place at the org/policy level — are
  not something to remove without removing the DevTools-inspection
  functionality that's the point of the extension.
- **Recommended fix**: None from this codebase alone; this is a deployment
  governance question (MDM-forced install policy, restricting who can
  install the extension) more than a code fix. Findings #2/#3 (domain
  scoping) are the practical mitigation available at the code level.
- **Status**: Accepted risk, inherent to the product category.

### 6. API keys stored in `chrome.storage.local` in plaintext

- **Severity**: Informational
- **Affected component**: BYOK settings (`packages/ui/src/components/settings/index.tsx`)
- **Risk**: No OS keychain integration; a user's Anthropic/OpenAI API key
  sits in the browser's local storage unencrypted.
- **Current mitigation**: None beyond what Chrome itself provides
  (`chrome.storage.local` is sandboxed per-extension, not readable by web
  pages or other extensions).
- **Recommended fix**: If centralizing key custody matters, route model
  calls through an Apty-owned backend instead of BYOK (see
  `DECISIONS.md`) — out of scope for this repo alone.
- **Status**: Accepted risk, standard limitation of extension-local BYOK.

## Checklist from the project brief (section 21) — current answers

| Question | Answer |
|---|---|
| Are permissions excessive? | Broad (`debugger`, `<all_urls>`) but consistent with what a browser-debugging tool needs; see findings #2/#3/#5 for the concrete scoping gap. |
| Can arbitrary extensions communicate with this one? | No — `externally_connectable: {"ids": []}` (finding #1, fixed). |
| Is the local WebSocket server (MCP bridge daemon) properly protected? | Yes — binds to `127.0.0.1` by default, rejects every web-page `Origin`, pins `/extension` to one extension id, and requires a per-install token sent in the WebSocket handshake (`apps/mcp-bridge/src/daemon-server.ts`, finding #14). |
| Can arbitrary tools be invoked via MCP? | Only tools in `allBrowserTools`/`toolSchemas` are invocable; there's no dynamic eval-based tool execution path. |
| Are incoming messages validated? | Internal `chrome.runtime.onMessage` handlers switch on a known `request` string and validate payload shape per-branch (see `background.ts`); the (now unreachable) external handler validated `prompt` as a string before use. |
| Are origins validated? | Yes for the WebSocket daemon (see above); N/A for `chrome.runtime.onMessage` (same-extension only) now that `externally_connectable` is locked down. |
| Could logs expose passwords/tokens/cookies/PII? | Mitigated via `packages/apty-debug-contract/src/redact.ts` and `json-redact.ts`, applied to `get_apty_page_logs` and Widget/Client diagnostics logs; unit-tested (`redact.test.ts`). Not yet applied to hypothetical future Studio/Service-Worker log responses (finding #4). |
| Can arbitrary JavaScript be injected/executed? | Yes, by design, through `run_console_command` (`Runtime.evaluate` with a model-supplied expression), and only after a person clicks Allow on a prompt that shows the exact expression (finding #0). The extension itself never calls `eval`/`Function`; skill scripts (off by default) run inside the QuickJS sandbox, which has its own `eval`, and each run needs a click. `chrome.scripting.executeScript` runs statically-defined `func` closures, or the extension's own packaged frame-responder file. |
| Can webpage content manipulate the AI agent (prompt injection)? | It can steer what the model asks for; it cannot approve anything. Every page-writing or code-running tool needs a human click the model has no way to produce (finding #0). The system prompt also tells the model to treat page content as data. |
| Can another local process connect to the debugging bridge? | Only with the daemon's token, which is stored `0600` in the user's home directory; a process running as the same user can read it, which is the accepted boundary for a local developer tool. |
| Are extension IDs trusted/validated? | Cross-extension messaging (Studio/Service-Worker) is currently unreachable in practice (`not_configured` by default); when configured, `chrome.runtime.sendMessage(extensionId, ...)` only talks to the specific configured ID — no wildcard matching. |
| Are diagnostic APIs protected? | They only run in the context of the extension's own privileged code (background/tool execution), not exposed to web pages. |
| Could browser data unintentionally be sent to the LLM? | Redaction covers known-sensitive patterns; anything not matching those patterns (e.g. business data visible in the DOM/console that isn't a credential) is sent as-is, since that's the intended purpose of a debugging agent — the mitigation targets *secrets*, not all page data. Page response bodies are off unless the user enables them, with a host/URL deny-list. Stored conversations and screenshots are deleted after 7 days without use and can be purged from the options page. |
