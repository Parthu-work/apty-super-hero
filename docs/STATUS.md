# Status

What works today, what is still open, and where to look. History of how it
got here is in [`CHANGELOG.md`](../CHANGELOG.md) and
[`docs/development/STATUS_HISTORY.md`](development/STATUS_HISTORY.md).

## Working, with real-browser tests

`npm run test:e2e` runs each of these in Chromium against the built
extension (see [`tooling/e2e/README.md`](../tooling/e2e/README.md)).

- Chat with your own AI provider; the Connections page (Menu › Connections,
  or the "N to set up" badge) shows the model, the Apty Client and Studio
  connections and whether the page can be inspected.
- Risky actions wait for a click in the side panel and are refused if the
  tab moved to another site meanwhile; "Allow on this site for 15 min" is
  per tool and origin and can be revoked. Since A1 this covers clicks on
  submit controls, destructive or confirming labels and cross-origin links
  (`click` and `computer`), and `create_new_tab` to another origin; a URL
  with a long query or a non-web scheme always asks.
- DOM Health in same-origin, cross-origin, `data:` and frameset frames,
  open and closed shadow roots, and tabs opened before an extension update. Virtualized lists (B4) are reported
  as partial coverage with the rendered and declared row counts.
- DOM Health explains each element in Apty DES terms: which step finds it
  (checkInitialPath, Partial Selector, checkSimplifyDynamic,
  checkContainers, checkSimplifyNth/checkDirectElement) or why none does,
  the attributes left out as dynamic, the hit-test reason and a fix; each
  result counts elements per step and hit-test failures per reason.
- DOM Health validation bundle (B2): "Export validation bundle" in the DOM
  health page's header builds an allow-listed, strictly redacted JSON (frame tree,
  counts, overlays, thresholds, timings, route probe hashes, versions) and
  shows it for review before Download or Copy. Exported on all six
  application shapes in Chromium. Developer tools can override the
  unverified thresholds; every override is listed. Not yet run on a real
  tenant: the protocol is
  [`real-tenant-validation.md`](development/real-tenant-validation.md).
- Page console output (including during page load), network capture with
  opt-in response bodies, runtime diagnostics, screenshots, clicks and
  scrolling. The page-world script behind console capture and routing
  evidence can be turned off or excluded per site (B5), registered by the
  service worker.
- Apty Client logs and resource bodies, with named connection failures and
  a full-response viewer. The Data-handling deny list covers Client bodies
  too (A2): a listed resource returns `body_denied` with its metadata and
  the Client is never asked for the body. A JSON body comes with a structural summary
  (B3): item count, the union of item keys with their types, and how many
  whole items the preview holds, under 1,500 characters.
- Settings → AI (C1): "Fetch models" reads the provider's
  live model list (OpenAI-compatible, Anthropic and Gemini endpoints),
  with named errors and manual entry as the fallback; Test Connection also
  probes tool calling and flags a model that does not call tools. Presets
  audited: the Anthropic host now reaches the API, unverifiable model
  names were removed, Replicate and Perplexity are marked experimental.
  Tested against a mock provider, not real ones.
- Preflight (C2): Options → Connection → Preflight (`#preflight`)
  runs every demo dependency check with its exact fix and a copy button,
  exports redacted JSON and resets demo data; `pnpm demo:check` runs it
  end to end. Demo script: [`docs/demo/DEMO.md`](demo/DEMO.md).
- The MCP bridge: the extension never sends the token; the daemon proves
  it holds it first (HMAC challenge), every call is signed, and only
  published tools are forwarded (S6).
- Redaction mode (A3): Strict, Standard or Off (development only) in
  Settings → Data handling, with a Preview; Off needs a confirmation and
  shows a side-panel banner. Every caller goes through
  `runtime/redaction-mode.ts`, and a unit test fails on a direct call.

- Accessibility (C3, UI redesign): axe-core runs on every side panel
  surface (Home, the menu and its recent chats, Connections, every
  conversation state, the investigation summary, DOM health, DOM config, a
  page it can't inspect, boot) and every Options tab at 1280 and 375 px, in
  light and dark themes, and fails on serious or critical violations; none
  remain. Every flow also runs by keyboard alone
  ([`accessibility.md`](development/accessibility.md)).
- Every package has a coverage gate (C5): package-wide ratchets one point
  below the measured value, plus the stricter groups for approvals, sender
  checks, cross-extension messaging, capture and redaction; thresholds only
  go up ([`coverage.md`](development/coverage.md)). No test is skipped, and
  CI fails on a skip without a `// skip-reason:` (C4).
- DOM Config gaps closed (KB-RAG K26 Part C,
  [`FIXES-K26.md`](tasks/kb-rag/FIXES-K26.md)): the held capture is kept on
  the device (D-DOM1) and offered for Resume or Discard when the page opens,
  deleted after the policy's `domConfigRetentionDays` (30 by default) or on
  Clear results, and an E2E relaunches Chromium on the same profile to
  prove it survives a restart; a deep crawl visits nav links by URL instead
  of clicking them, so no `[state-N]` duplicate comes from a navigation it
  did not wait for; a run held while a case is open goes into the case, and
  its support bundle carries the counts, with the exported settings file
  only when the SE ticks it.
- Automatic KB pack delivery (KB-RAG K26 Part D, tested in Chromium,
  [`FIXES-K26.md`](tasks/kb-rag/FIXES-K26.md)): the organization policy can
  name where each version's pack comes from (`kbPackSources`,
  `kbPackCheckHours`, `allowManualPackImport`); the fetcher checks each
  source, stores a newer trusted pack through the import path and never
  downgrades; the background runs it at start-up, on its alarm and on Check
  now. Options, Preflight ("KB packs up to date") and the chat's KB line
  show where a delivered pack comes from and why its last update failed.
  A nightly job (`kb-packs.yml`, passing actionlint) builds, gates, signs
  and publishes the packs; its gate reads the last published pack and the
  customer-name list into memory, never to a file. Its first real run waits
  on IT (see Open).
- What the first real packs asked for, and cases (KB-RAG K25,
  [`FIXES-K25.md`](tasks/kb-rag/FIXES-K25.md)): Anthropic works with every
  tool offered; every KB decision is visible (a line above the reply, "Why
  this answer"); `kb:eval --self-check`, honest "not covered" reasons, a
  builder with progress, `other_format` and timeouts; "not in this version"
  cards; a case per debugging session with a support bundle and wrong-card
  feedback, all on the device. Partial: the real packs' self-check totals
  are the KB owner's to run.
- Only signed, current KB packs are used (KB-RAG K23, implemented in K25
  A7, [`FIXES-K23.md`](tasks/kb-rag/FIXES-K23.md)): schema 3 packs carry an
  ECDSA P-256 signature and an expiry; trust comes from the built-in keys
  and the policy, and is checked at import and at every use. The KB owner's
  built-in key is empty until they run `pnpm kb:keygen`; until then SEs can
  use demo packs, packs a policy's `trustedPackKeys` covers, or unsigned
  packs under `allowUnsignedPacks`.
- Application names and page places do not lower KB coverage (KB-RAG
  K24, [`FIXES-K24.md`](tasks/kb-rag/FIXES-K24.md)): a context word (a
  customer application or a place on the page, `CONTEXT_WORDS`) counts only
  when the top card holds it, once the card already matches the question's
  own topic; off-topic words keep their full weight. Both demo packs pass
  every question, including the new `names` category; the real-card
  evaluation is still the KB owner's.
- KB text leaves only to an approved destination (KB-RAG K22,
  [`FIXES-K22.md`](tasks/kb-rag/FIXES-K22.md)): an organization policy in
  Chrome's managed storage ([`ORG_POLICY.md`](security/ORG_POLICY.md)) is
  read, validated and applied to every settings reader; KB card text stays
  in the panel unless only demo packs are loaded or the policy approves the
  destination; a request to a provider, origin or model off the policy's
  lists is not sent; redaction is never weaker than Standard while an Apty
  KB pack is loaded; the MCP bridge gets no KB text without `kbToMcp`; each
  request that carried KB text is recorded (ids only). Tested in Chromium
  through an E2E-only policy build (`tooling/e2e/policy-build.mjs`); not yet
  run with a real Chrome policy file (FIXES-K22 "How to test").
- KB retrieval (KB-RAG, K0 to K6, K8, K10 to K20): Options → Settings →
  General → Knowledge base imports one KB pack per Apty version (4.x, 5.x,
  common) that the KB owner builds with `pnpm kb:pack` (never in this
  public repository: `npm run audit:kb-pack`); `pnpm kb:demo-pack` builds
  synthetic demo packs to try it. A check-pack cause shows its card's text,
  any message no check pack claims gets a KB matches card (or a "not yet
  written" stub), both with no model request and no AI key; `search_kb`
  grounds answers with citations to each card's own page, a grounding note
  marks setting names the cited cards lack. Coverage, not a score
  threshold, decides "not covered"; a setting no card holds is named. The
  tab's version comes from a check's files or the user's choice. The
  widget and flow checks run on 4.x tenants (checked against apty-assist
  `player3.0` at `bbb4cbc` (player 4.30.0), not runtime-verified), reading a 4.x tenant's files from the page's network
  capture ("Capture and reload") or a HAR saved from the 4.x Client's
  service worker. Synthetic set: every question passes for both versions.
  Tested in Chromium with synthetic cards and a mock model, not a real pack
  or provider ([`kb-rag.md`](development/kb-rag.md)).
- The dependency check (`knip --strict`) blocks CI; exports kept only for
  tests are tagged `@internal`, which it skips.
- Data stored under the AIPex names is no longer migrated: a developer
  machine that holds only old-named data starts empty.

- Release rehearsal (D3): the Release workflow has a `dry_run` dispatch
  that builds, tests and packages without publishing, and checks the
  packaged key yields the pinned ID; `npm run release:dry-run` does the
  same locally. Branded Chrome and Edge are checked by hand
  ([`SMOKE_TEST.md`](release/SMOKE_TEST.md)).

- Widget network calls (Settings → Connection → Apty Client): the
  Client's own network calls, listed, filtered, downloaded and read body by
  body, with no AI model involved and only on click. URLs get the chat
  tools' URL policy and bodies the deny list and redaction; every failure
  names its fix. Tested against the e2e fake Client in Chromium, including
  a filtered download that records its filter text, status class and
  "shown N of M"; the real Client does not answer these messages yet
  (below). Covered by unit tests only, not in a real browser: a relative
  Client URL is masked under the current redaction mode (an unparsable one
  shows empty); a Client list of up to 5,000 calls is read and the newest
  1,000 kept; an older body answer never replaces a newer one. The
  reference `observedFetch` returns the Widget's Response before reading
  the body, and a response body over 1,000,000 characters is not served (the
  Agent hears `found: false`); a contract test with a mocked `chrome` checks
  this, not the real Widget.
- Visibility check (partial): "my workflow 'X' is not visible in the
  widget" (and the same for tooltips, launchers, announcements,
  validations, checklists and knowledge content) is answered in the chat
  with no AI model call. The agent reads the Client's 5.x content files
  through the deny list and redaction, runs the KB card's gates
  (published in this environment, hidden, nameless, segments, the
  widget's audience, the visibility rule) and shows a card with each
  cause, its evidence, fix and KB card, or the next check when the files
  show no blocker. With no name it lists every item with a blocker. 4.x
  content is named as out of scope. Follow-up questions go to the model
  with the check in the chat's history; the model can also run it as
  `run_diagnosis`. Tested against the e2e fake Client in Chromium (both
  themes, axe-clean, no model request); not yet run against the real
  Client, which does not answer these messages yet (below).
- Ask Dapty check (partial): a message about the widget's AI assistant
  ("Dapty suggested a workflow but nothing opens", "the AI assistant is not
  answering") is answered with no model call. The check reads the chat from
  the page's own calls (Injected mode; the answer while the tab is recorded
  from the card), the Widget's conversations and recorded calls the Client
  reports (Extension mode), the widget's chat panel, or a HAR (the HAR
  page's "The Ask Dapty chat"), then names a chat turned off for the application, a
  failed chat call or HTTP error, in Injected mode a page origin
  ai-service's CORS check rejects, Dapty's give-up reply, and what each
  suggestion does on a click (opens, needs its visibility rule, not
  published here). Rules are read from apty-dap's widget and ai-service
  code, not runtime-verified. Tested in Chromium against a fake Client and a
  synthetic HAR, and with the capture layer on a fake injected widget (axe
  clean, no model request, no URL on the card); the real Client does not
  report the chat yet (below). See
  [`docs/development/ask-dapty.md`](development/ask-dapty.md).
- Request size (Settings → AI): with a request budget set, older tool
  results become stubs, long earlier messages are shortened and the oldest
  turns are left out (the first message sent says how many) until the
  request fits; a message that still cannot fit stops with a named error
  and is never sent. The answer length cap goes to the provider as
  `max_tokens` and applies from the next message. Both are off unless set.
  Tested in Chromium against the mock provider; sizes are estimates
  (characters / 4), not a provider's token count.
- Widget check (partial): "the Apty widget is not appearing", "works in
  Test but not in Production" or "only works on some pages" runs a widget
  pack with no model call. It matches the page in the conversation's tab
  against `app-urls.json`'s patterns as the KB cards describe them (by
  order, `*` a wildcard, anywhere in the URL) and names a page no
  environment covers, a pattern too specific for it, or a lower-order
  environment that wins; it reads the widget's audience from
  `app-data.json` (selected segments, the option for other users). The
  card shows no URL or pattern. A message that names a language also
  checks the item's name in it. Preflight warns when a deny-list entry
  hides the files the checks read. `evidenceFromHar` reads a HAR file the
  same way, deny list and redaction included; on the real 5.x capture it
  agrees with the earlier count (12 of 15 workflows hidden). Tested
  against the e2e fake Client in Chromium; not yet on a real tenant with
  a known failing case.
- HAR file check (partial): Menu › Check a HAR file runs the visibility
  and widget checks on a customer's HAR with no Client connected: the
  file is read in the panel only, never stored or sent, summarized by file
  names and counts, and checked with the same packs and card. "Ask about
  this result" hands the check's transcript, not the file, to a new chat.
  Tested in Chromium with a synthetic HAR (axe clean, no model request
  until Send, no file name or URL in the request); not yet with a
  customer's own export.
- Logs check (partial): a message that quotes a Console text the KB cards
  name, or asks about CSP, CORS, Apty's 404s or the errors in the logs, is
  answered with no model call from the Client's service-worker logs, its
  own calls and the console the page-world bridge buffered in the tab:
  "No active application found", "Error fetching data" or "Error parsing
  response", "[Apty] No matching version found", a failed content request,
  a CSP block or a failed load from a host the Client uses, and whether any
  of the Client's calls returned 404. Each source it cannot read is named.
  It cannot see what Apty logs in the page in Extension mode or CORS
  blocks, and says so. Tested against the e2e fake Client and a page that
  logs one of those texts, in Chromium.
- Selector and page checks (partial): "the Save tooltip is on the wrong
  element", "Apty cannot find the element for …", "step 3 fails" or "the
  selector stopped working" for a tooltip, launcher, validation or workflow
  reads the item's stored element from its file and runs the active
  selector in every frame of the tab the way the 5.x player does. It names
  an empty active field, no match, several matches, a hidden or off-screen
  match, a match only inside a frame or a shadow root the stored lookup
  does not reach, and a generated-looking value, each with its KB card;
  jQuery and custom-script selectors are not run. A workflow's steps come
  from its own file once the Client has loaded it (name and shape not
  verified on a real capture). "Apty cannot select any elements on this
  page" maps DOM Health's audit of the tab to the KB cards. The card shows
  counts, no selector or URL. Tested against the e2e fake Client and a page
  built to break each selector, in Chromium; not yet on a real tenant.
- A bare file request ("get segments.json") is answered the same way,
  through the `inspect_extension_network` tool and the full-response
  viewer with no model request; a follow-up pages that evidence through the
  model. Tested against the e2e fake Client in Chromium, the deny list
  included.

## Open

| Item | Needs |
|---|---|
| Narrow `<all_urls>` to Apty's target domains | Kept for 0.1.0, because customers run their applications on their own domains (same position as [`WEB_STORE_LISTING.md`](store/WEB_STORE_LISTING.md)); narrowing needs Apty's list of customer application domains |
| Agent bridge module in the Apty Client | The Client team ships [`docs/integrations/apty`](integrations/apty/README.md)'s module |
| Studio integration | The Agent side is done (D2: Settings row, handshake, `get_apty_studio_service_worker_diagnostics`, fixture e2e); Studio must allow-list the Agent and answer two messages ([`STUDIO.md`](integrations/apty/STUDIO.md)) |
| Validate DOM Health on a real athenaOne and Infor LN tenant, then tune thresholds | Both bundles returned. athenaOne works; LN's bundle led to four owner-approved rule changes (no-change clicks explored, placeholder frames, duplicate-id risk in the application view, hidden elements out of hit testing). Re-run LN with this build; thresholds stay untuned ([`real-tenant-validation.md`](development/real-tenant-validation.md)) |
| Remove the remaining explicit `any` | 588 in `tooling/scripts/any-baseline.json`; the rule warns and the baseline only goes down (D4) |
| LLM request safety and size | Phase A (O1-O5) is on `main`. Phase B: P4, the context budget, is built as the request budget (Settings → AI → Request size), with an answer length cap; P2 is built: a 1,258-token core sent on every call, plus each section of guidance only with its tools (a 10-turn investigation now fits an 8,000 budget); P1 is built: a short follow-up keeps the tools of the chat's last 3 tool-using turns; P3 is built: Anthropic requests mark the system prompt and the newest message for caching (not measured against a real provider); P5 is built, off by default: Settings → AI → Request size → Summarize earlier turns has the model summarize a long chat's earlier turns, through the same masking and budget as every request. Phase C is built: a request-size gate (`tooling/e2e/request-budgets.json`), a masking proof in Chromium that found and fixed three Strict leaks, and DATA_FLOW and REQUEST_ANATOMY docs ([`docs/tasks/llm/`](tasks/llm/00-rules.md)) |
| Production readiness | Still open: R6's icons (owner artwork, D6) and R9's human-only items. D1-D7 are unanswered and all defaults are applied provisionally ([`docs/tasks/prod/`](tasks/prod/00-rules.md)) |
| Widget network calls from the real Apty Client (partial) | The Widget team adopts the reference handlers and `observedFetch` ([`docs/integrations/apty`](integrations/apty/README.md)) and lists both Agent IDs. Open question: which Widget context makes calls such as `segments.json`; a content script would need a relay. Until then the panel names the Client's failure instead of listing calls |
| Visibility, selector and page checks on a real tenant (partial) | The real Client answering the network messages (above), then a run on a real 5.x tenant whose cause is known; membership and runtime rules stay open checks until the Client reports them. The selector check also needs a capture with a played workflow, to confirm the steps file's name and shape |
| Ask Dapty check on live chats (partial) | Extension mode: the Client adopts the reference module's `recordWidgetChatTurn` and routes `sendWidgetChatMessage` and `getWidgetChatData` through `observedFetch` ([`docs/integrations/apty`](integrations/apty/README.md)); until then SEs can test the record path with the test-only recorder build (W7). Then the live-tenant run, in both modes, with a known failing chat, sending the evidence bundle (W1), HARs and content files: those become the live fixtures (W2), and any check they break is fixed there. The chat panel reader is untested against the real widget's DOM |
| Ask Dapty production readiness (W1-W9) | See the table below: W2's captures wait on the SE's evidence, W8's Web Store ID on the first store upload |
| GitHub secret scanning and push protection | A repository admin turns them on in Settings → Code security |
| Organization policy on a real deployment (KB-RAG K22, partial) | Apty IT writes the policy (the recommended one is in [`ORG_POLICY.md`](security/ORG_POLICY.md)), deploys it to SE machines, and someone runs FIXES-K22's manual steps with a real Chrome policy file. The organization gateway (D-SEC7) is Apty IT's to build |
| Automatic KB pack delivery, first real run (KB-RAG K26 Part D, partial) | IT chooses the pack host, creates the CI key, the publish token, the secrets and variables, adds `kbPackSources` and the CI key to the managed policy, and runs the workflow by hand once ([`KB_PACK_DELIVERY.md`](release/KB_PACK_DELIVERY.md)); then one SE's Preflight shows "KB packs up to date" |
| DOM Config open questions and real-tenant run (KB-RAG K26 C3, C5, partial) | The max z-index ceiling, the unconfirmed noise entries and Apty's persistence across restarts need apty-dap at 4c406d5 ([`dom-config.md`](development/dom-config.md#open-questions)); the SE pilot runs [`dom-config-runbook.md`](development/dom-config-runbook.md) on one real 5.x tenant and records it in [`real-tenant-validation.md`](development/real-tenant-validation.md) |
| KB-RAG K26 owner decisions | D-DEL1 to D-DEL8, D-CHK1 to D-CHK3 and D-DOM1 are Proposed; the owner confirms or changes each ([`decisions.md`](tasks/kb-rag/decisions.md)) |
| Tooltip, launcher and validation checks (KB-RAG K26 Part T) | Built by the SE flow, Phase 2, on both versions from the pinned checkouts (apty-dap `3f3adba`, apty-assist `bbb4cbc`): TP5, LN5, VD5 and TP4, LN4, VD4 (see "SE debugging flow, Phases 2 to 4" below). [`item-display-rules.md`](development/item-display-rules.md) was written before read access; its list is not re-walked item by item here |
| 4.x element and page-readiness checks (KB-RAG K26 Part E) | Built by the SE flow (Phase 2 element rows; S-PAGE on both versions) from apty-assist `bbb4cbc`. [`4x-element-rules.md`](development/4x-element-rules.md) was written before read access; its list is not re-walked item by item here |
| KB retrieval (KB-RAG) (partial) | Built and tested on synthetic cards (see Working above; [`FIXES.md`](tasks/kb-rag/FIXES.md#status)). Still open: the KB owner builds the real 4.x (A4PKH, root 1509720081) and 5.x (A5PKH, root 1496711169) packs, writes 60-question sets per version and runs `pnpm kb:eval --calibrate --by-category`; the D-KB8 numbers (ids only) go on the handbook page F15. The 4.x check packs' apty-assist citations are to be confirmed against a checkout, and the KB owner confirms the card each 4.x rule cites (`CARD_4X` in `cards-4x.ts`, K21 F3); the 4.x Client bridge ships in apty-assist ([`4X-BRIDGE.md`](integrations/apty/4X-BRIDGE.md)). K7 (dense vectors) waits on the real sets ([`kb-rag.md`](development/kb-rag.md)) |


### Ask Dapty production readiness

| Item | State | PR |
|---|---|---|
| W1 Evidence bundle: "Export evidence" on the Ask Dapty card (Developer tools on), and `dapty-bundle-to-fixture.mjs` | Merged | [#87](https://github.com/Parthu-work/apty-super-hero/pull/87) |
| W2 Live-tenant fixtures: `fixtures/dapty-live/` and `dapty-live-fixtures.test.ts` | Merged; **blocked**: the real captures, and any check they break, wait on the SE's evidence | [#83](https://github.com/Parthu-work/apty-super-hero/pull/83) |
| W3 Settings → Apty Integration → "Apty Client: content CDN" (C5, on by default) | Merged | [#82](https://github.com/Parthu-work/apty-super-hero/pull/82) |
| W4 Default model: Anthropic `claude-sonnet-5-5`, summaries `claude-haiku-5-5` (C6) | Merged | [#86](https://github.com/Parthu-work/apty-super-hero/pull/86) |
| W5 WNV-08 only for 4.x or an unknown player | Merged | [#80](https://github.com/Parthu-work/apty-super-hero/pull/80) |
| W6 The mcp-bridge daemon-cli test leaving its daemon running | Merged | [#79](https://github.com/Parthu-work/apty-super-hero/pull/79) |
| W7 A reproducible, test-only 5.x Client recorder build | Merged | [#84](https://github.com/Parthu-work/apty-super-hero/pull/84) |
| W8 One source of truth for the Agent's IDs, and the Ask Dapty release checklist | Merged; **blocked**: the Web Store ID, set in one commit when the store assigns it, then the Client team adds it to `externally_connectable` | [#85](https://github.com/Parthu-work/apty-super-hero/pull/85) |
| W9 Audit items 10 (Chinese card), N5 (rejected selectors), 14 (language codes) | Merged | [#81](https://github.com/Parthu-work/apty-super-hero/pull/81) |
| Follow-up: the flaky DOM Config crawl and DOM Health click-only E2E tests, which read a frame before its responder had loaded; the Agent now waits up to 2 s for it | Merged | [#89](https://github.com/Parthu-work/apty-super-hero/pull/89) |

### SE debugging flow, Phase 1 (workflows, 4.x and 5.x)

Scope: [`PHASE-1-WORKFLOWS.md`](tasks/se-flow/PHASE-1-WORKFLOWS.md), with
[`IMPLEMENTATION-PROMPT.md`](tasks/se-flow/IMPLEMENTATION-PROMPT.md), the
binding [`AUDIT-CORRECTIONS.md`](tasks/se-flow/AUDIT-CORRECTIONS.md) and the
completion plan [`PHASE-1-COMPLETION.md`](tasks/se-flow/PHASE-1-COMPLETION.md).
Branch `phase1-4x` (sessions A and B merged into it); no pull request.
Running record and hand-off:
[`PHASE-1-REVIEW.md`](tasks/se-flow/PHASE-1-REVIEW.md).

Owner decisions: every default in master §5 and audit §E (2026-11-28), with
D-RELEASES = player 5.2.4 for the per-environment widget display (§F1); the
release containing `a2d73e67` (step wait time, §F2) is unknown, so those
rows stay `candidate` and show both values. D-KB-DEFAULT (A-9), and owner
U-2 (2026-12-05): the Agent asks only Apty's built-in KB; the policy's
`askDapty` and `askDaptyWhen` were removed. Ask AI anyway is text-only for
Phase 1. 2026-12-03: 4.x A-10 may make two requests; no `app-urls.json`
when all three IDs are given; A-5 for 4.x before WP14.

**Coverage:** 218 Phase 1 conditions, every cited range hash-matched
(`npm run audit:apty-coverage`). All 218 have `ruleIds` (Block B-4
part 2 added D-04, D-06, D-09, D-30, D-31, D-37, D-39).

| WP | State | Commit | Missing |
|---|---|---|---|
| WP0 Baseline | Done | `5f8fdaa` | — |
| A1 + A2 Host gate on every path; fetch time and byte limits, abort (audit A15: first) | Done | `bd40106`, completed in WP14 (`2d4ef33`) | — |
| WP1 Drift (WNV-07, version-gated) and coverage manifest | Done | `fe59fa4`, `6687141` | — (218/218 conditions have `ruleIds` since Block B; `audit:apty-coverage` checks it) |
| WP2 Version adapters, probes, player-version reader (WP17 C-1) | Done | `7364feb`, `88d2bf3`, `7eb4589`, `5a727fe` | The 5.x release in Extension mode is asked through `resolve_apty_context playerVersion` when the widget check needs it; the dev-mode User Id is read before the SE is asked (C-16). Probes read the top frame only (A12 "every frame") |
| WP3 Remove the Client dependency | Done | `90aee68` | No code path contacts the Apty Client unless the policy's `aptyClientRecord` is `optional` |
| WP4 Schema-drop mirrors (workflow files) | Done | `a9cf994` | Inner shapes (a step's element, CTAs, screenshot) are not mirrored (PHASE-1-REVIEW §7) |
| WP5 Rule and segment evaluation, world parity | Done | `29f23c6`, `fbd9737`; A-3 `9957859`, A-4 `55cc994`; A-3/A-4 for 4.x (each rule's inputs decided) | 4.x rule truth is the closed `ruleEvaluator`'s (AUDIT D6.7), so the visibility, auto-trigger and decision rule rows stay "?" and name each input: constant custom scripts and top-frame XPath elements decided, CSS elements likely (D6.3), framed and picked elements, window variables (D6.8, SCR-09) and inactivity timers open. A 4.x rule has no URL input (`rules-engine.types.ts:93-100@bbb4cbc`) |
| WP6 Symptom router and intake (workflow symptoms) | Done | `975dcd9`, `ba15953`, `1b0b619`; A-1 `e5733df`, A-1b `a79c4bc`, A-2 `5b6c1c7`; A-1 send gate (union fallback, no key needed) | — (the dev-mode User ID read is C-16, done in Block B `5f0c392`) |
| WP7 Live checklist | Done | `5f7c010`, `9089f78` | — (the case's abort reaches every fetch and Ask Dapty since WP14) |
| WP8 5.x workflow check groups | Done | `841c49a`, `dbda972`, `64da9aa`, `a52f986`, `be59857`, `cfe28d8`, `d605d57`, `8cc1199`, `5283a23`, `5853aad`; A-5 `49a3747`; Block C (ST5-07 container score ✓, ST5-08 constant screen token) | The constant screen-token decision (ST5-08, SEL-14) is not reached in the browser: the loader's redaction blanks `screenToken` and `screenTokenFunction` in every mode (PHASE-1-REVIEW §7) |
| WP9 4.x flow check groups | Done | `5467d0a`; A-5 4.x `e7e3170` | — (D-04, D-06, D-09, D-30, D-31, D-37, D-39 and the feature-flag rows came with Block B-4 part 2 `9b3c813`). The Frames rows run inside `flow-4x.ts` (the separate `frames4x` pack was removed as unreached in WP14) |
| WP10 Case run | Done | `4233bdc`, `4158e07`, `2b17295` (copy for support); A-6 `99ad86a`, A-10 `fd56fe8`, A-10b `77ad8b5`; A-6 for 4.x (next check from the open rows) | — |
| WP11 Ask Dapty and the cards gate | Done | `4e71d01`, `ef96442`, `8e6c4a9`, `0f6ac47`, `bdee0b5`, `5baeadd`; A-7 `751e5be`, A-9 `0ccb5dc` | — |
| WP12 Ask AI anyway | Done | `73aaa2b`, `5eaded6` (security fixes), `b029283`, `a16384e` (text-only) | — |
| WP13 Accuracy and measurement (Phase 1 rules) | Done | `a41696d` (smoke test), A-8 `2a2986d` (5.x real-tenant results); D-1 part 2 `91a1d95` (4.x smoke-test mode, fake host only); D-1 part 1 (the "Was this right?" mark per issue, precision and resolution exports, the rule registry and demotion) | A 4.x real-tenant run waits for a 4.x tenant; the 5.x item-file and timestamp checks wait for a tenant with published workflows; no rule is demoted until the pilot's marks are exported and the owner runs `rule-registry.mjs` |
| WP14 Production readiness (Phase 1 code) | Done | `2d4ef33`, `cd10760`, `4746f5c` | Residuals listed in PHASE-1-REVIEW "D-2 (WP14)": a page Proxy or patched built-ins in the main world; page reads bounded, not abortable; hostnames kept as PRIVACY.md lists |
| WP15 End-to-end matrix (workflow symptoms) | Done | `1522fe4` (5.x), `ae368f6` (4.x), `169c697` (all three IDs) | — (Block E: the full suite at `1134c2c`, 395 of 398 with the MCP bridge built; `perf-budgets`, `panel-layout` and one `dapty-check` test fail as before, PHASE-1-REVIEW §2 "Block E") |
| WP16 Customer scripts (workflow kinds) | Done | `c02da84`, `a4f7f74`, `aa01b5e`, `642fbce` (D-01 / SCR-13 candidate), `6167193` (SCR-12), `f062916` (SCR-10); Block B-1 `0693814` (SCR-13/4x, SCR-06/4x, SCR-14/5x, SCR-11/4x); Block B-2a `17e3d64` (SCR-07/5x, SCR-15/5x, SCR-16/4x, SCR-17/4x, SCR-20/4x, SCR-21/4x); Block B-2b `56c229d`, `e5ae5a5`, `c0c58d1` (SCR-08/4x, SCR-08/5x, SCR-09/4x, SCR-09/5x, SCR-22/5x); Block B-4 `34f6058`, `9b3c813` (D-02, D-03, D-05, D-07 to D-10, D-13, D-14, D-38 mapped onto its rules) | Waits for the owner: SCR-03/5x, SCR-14/4x and D-03 (SCR-09/4x) report an inferred effect as ✗, not as a candidate (Question 5); the SCR-15 fix for a redacted screen-token function (Question 1). Partial by design: D-08 and D-10 each leave one detail without a row (PHASE-1-REVIEW §9) |
| WP17 Platform rows (workflow scope) | Done | `2b2a7f0`, `1319e6d`, `c0f02b7`; Block B launch group (C-14, C-15, D-32, D-33) `bcbbffe`; C-10, C-16, C-17 `5f0c392`; Block B-3 `1ebebad` (C-6, C-7, C-18); Block B-4 part 1 `34f6058` (D-17 to D-27); Block B-4 part 2 `9b3c813` (D-04, D-06, D-30, D-31, D-37, D-39) | Waits for the owner: D-18 (Firefox) and D-22 (injected-mode CSP) report an inferred effect as ✗, not as a candidate (Question 5) |

**Phase 1 completion (2026-12-03, owner's plan):** Block A done (A-1 to
A-10, A-1b, A-10b, A-5 for 4.x); D-3 (WP15) parts 1 to 3 done; D-2 (WP14)
done. Block A partials closed (A-1, A-6, A-3/A-4 for 4.x). Block B done
(218/218). Block C done (ST5-07, ST5-08); its SCR-15 finding (a redacted
screen-token function reads as not parsing) waits for the owner. D-1 (WP13) done:
part 2 (the 4.x smoke-test mode, not run) and part 1 (the mark, precision,
registry and demotion). Block E done: PHASE-1-REVIEW §1–§10, including
every §5.1 condition with its rule ID or why it is partial (§9) and the
full E2E run (§2). What waits for the owner is listed in its last
hand-off: the SCR-15 fix, the screen-token redaction, a 4.x tenant, the
pilot's marks, five inferred rows, and one dapty-check follow-up.

WP0 baseline at `f6b682e`: `npm run preflight` green (unit tests:
agent-core 724, browser-runtime 2,277, ui 535, browser-extension 790,
dom-snapshot 468, apty-debug-contract 151, mcp-bridge 72, scripts 305);
`npm run build` green; `replay-source.e2e.test.mjs` 3 of 3; every master
§1.4 audit green except `lint:dependencies`, which reports nine exports of
the replay slice used only by its tests (`catalogue.ts`, `content-source.ts`,
`tools/apty-content.ts`); it passes on `main`. Fixed with A1 + A2.
`policy:check` passes on each file in
`tooling/scripts/policy/fixtures/expected/`. Running record:
[`PHASE-1-REVIEW.md`](tasks/se-flow/PHASE-1-REVIEW.md).

### SE debugging flow, Phases 2 to 4 (every feature, 4.x and 5.x)

Scope: [`ALL-FEATURES.md`](tasks/se-flow/ALL-FEATURES.md) and the finish
plan [`FINISH-ALL.md`](tasks/se-flow/FINISH-ALL.md). Branch `phase1-4x`; no
pull request. Running record and hand-off:
[`ALL-FEATURES-REVIEW.md`](tasks/se-flow/ALL-FEATURES-REVIEW.md) (§1 lists
every commit).

| Phase | State | Commits | Missing |
| --- | --- | --- | --- |
| 2: tooltips, launchers, validations (TP, LN, VD on both versions), the element rows | Done | `6793fde` (complete) | — |
| 3: announcements, checklists, knowledge content, locale, links, Save for later, reminders, onboarding tasks (4.x), scripts, Ask Dapty, logs, page | Done | `0ee5ec5` … `b42c8a79`; Checkpoint 3 `e026bfc1` | The 4.x page's user is not read (the SE names it); D-41 cannot see `widgetSessionTracker` behind the redaction; C-9 has no E2E page (unit-covered) |
| 4 step 1: security review | Done | `ff95af58`, `f7bc05f7`, `9dd0593c` | — |
| 4 step 2: every uncited Apty file examined | Done | `c1aaad15` | — (90 files, each with a verdict and a hash) |
| 4 step 5: drift guard (W5-51, A5-06), D-10, `offscreen` trade-off | Done | `5da42fe0` | `offscreen`: not added (owner, 2026-12-05) |
| 4 steps 3, 4, 6–10 | In progress | — | See the review's hand-off |

**Coverage:** 331 conditions in phases 1, 2 and 3, every hashed range
matching the pins; 329 have `ruleIds`, the other two are recorded as
deciding nothing visible (`npm run audit:apty-coverage`, phases 1, 2, 3).
Release `rc-5.2.4` matches every range; the commits found on `development`
only are watched (`watch` in the manifest).

## Known limitations

- None open from K25 and K26: the network-capture body preview and URLs in
  free text were closed in K27 R1 (see below).

## Where to look

- Problems: [`docs/TROUBLESHOOTING.md`](TROUBLESHOOTING.md)
- Privacy: [`PRIVACY.md`](../PRIVACY.md)
- Security findings: [`docs/security/SECURITY_AUDIT.md`](security/SECURITY_AUDIT.md)
- Releasing and the Web Store: [`docs/development/RELEASING.md`](development/RELEASING.md),
  [`docs/store/WEB_STORE_LISTING.md`](store/WEB_STORE_LISTING.md)
