# Data flow

Where data leaves the extension, and which code stands between the page and
each destination. [PRIVACY.md](../../PRIVACY.md) is the user-facing version of
the same rules; this page names the code that enforces them.

## Data that leaves the browser

Every place in the extension's code that opens a connection out of the
browser. `tooling/scripts/fetch-targets.test.mjs` fails on a call site that
is not in this table, and when a request to Apty sends cookies, follows a
redirect or, Ask Dapty apart, is not a GET.

| To | What is sent | When | Turned off by | Code |
| --- | --- | --- | --- | --- |
| AI provider: the one the SE or the policy sets | The chat and tool results, masked; the list-models request carries only the key | While chatting; **Fetch models** | No key; `allowPersonalKeys: false` without `preset.aiToken`; `allowedProviders`, `allowedOrigins`, `allowedModels` | `apps/browser-extension/src/services/ai-provider.ts`, `apps/browser-extension/src/services/model-list.ts` |
| Ask Dapty: `https://api.app.apty.ai` | The question, masked, and the KB tenant's own ids. No cookie | Once per case question | An invalid policy only | `packages/browser-runtime/src/apty/ask-dapty/client.ts` |
| Apty's content host: `*.apty.ai`, `*.apty.io`, `aptyContentOrigins` | A GET for a published file; the path holds tenant, application, environment and, for one user's history, the user's ID. No cookie | While a check runs | Settings → Apty Integration → content CDN | `packages/browser-runtime/src/apty/replay/content-source.ts` |
| The Apty Client's update file: `*.apty.ai` | A GET for the installed Client's `update.xml`; the path holds the tenant. No cookie | A 5.x case, only with the optional `management` permission | Not granting `management` | `packages/browser-runtime/src/apty/probes/client-update.ts` |
| Diagnostic endpoint: the address a build sets; none by default | A GET | A Client investigation, only in such a build | The default build | `packages/browser-runtime/src/apty/service-worker-diagnostics.ts` |
| Skill scripts: a public host the script names | What the script sends; no cookie, no private address | Skill execution is on (off by default, absent from the store build) and the run was allowed | Leaving it off; the store build | `packages/browser-runtime/src/vm/skill-api.ts` |

Not in the table, because they stay on the computer: the MCP bridge
(`localhost`), the Apty Client and Studio (extension messages), and
downloads, which are always built on the device.

Verdict feedback, the counters, the check pause and the "What I can and
cannot check" panel make no request.

## To the AI provider

With `allowPersonalKeys: false` a key the SE typed is blanked when the
settings are read (`effectiveSettings`,
`packages/agent-core/src/config/effective-settings.ts`), for every custom
model too, and is not stored when Options saves: no caller can build a
request with it.

Every request to the model is built by `AptyAgent` (`packages/agent-core`)
and passes the same steps, in this order, before it leaves the browser:

1. **Tool results** are masked when the tool returns them:
   `applyResultPrivacy` with the current value policy, wrapped around every
   tool in `packages/browser-runtime/src/tools/index.ts` (URLs and page titles),
   and the page readers' own value policy (`prepareNodeForPolicy` in
   `packages/dom-snapshot/src/value-policy.ts`: form fields, editable regions,
   the page's name).
2. **A check answered without the model** (`createDiagnosisResponder`,
   `packages/browser-runtime/src/apty/diagnosis/responder.ts`) gets the same
   `applyResultPrivacy` before it is kept in the session, and a failed call's
   error text is redacted where it is read (`quotedErrorText`). Nothing is
   sent for the answer itself; it goes with the next model request.
3. **Ask Dapty's answer** is the only KB text the Agent holds: the local KB
   packs were removed (owner U-3, 2026-12-05). It is masked with
   `applyResultPrivacy` and shown in the panel as guidance, for the SE
   only: it never enters the chat model's transcript
   (`packages/browser-runtime/src/apty/diagnosis/responder.ts`), and Ask
   AI anyway (`packages/browser-runtime/src/answer/ask-ai.ts`) never adds
   it: its prompt carries the case's checks only. No policy changes this:
   `kbToModel` was removed (decision C11-1, [ORG_POLICY.md](ORG_POLICY.md)).
   No Ask Dapty or KB text reaches a model. A check rule
   names its KB card by id and links to its Confluence page; no card text
   is in any request.
4. **Attached contexts** (page, tab, HAR or DOM Health chips) are worded under
   the URL and title policy (`formatContextsPrivately`,
   `apps/browser-extension/src/hooks/outbound-filters.ts`).
5. **The outbound filters** (`createOutboundFilters`, same file) run on the
   whole request on every model call:
   1. `createOutboundSanitizer`: tool results redacted in the effective
      mode, user messages' structural secrets masked in Strict and Standard.
      The effective mode is never weaker than an organization policy's
      `redactionFloor` (D-SEC3; `effectiveSettings`,
      `packages/agent-core/src/config/effective-settings.ts`).
   2. `createRequestBudgetFilter`: a result over 2,000 tokens is cut, and
      results older than the newest 4 become stubs.
   3. `createContextBudgetFilter`: the request budget from Settings, if set.
   4. `createRequestReportFilter`: counts only, kept in
      `chrome.storage.session` for the Data handling card.
6. **The provider wrapper** (`apps/browser-extension/src/services/ai-provider.ts`)
   refuses a destination an organization policy does not allow, before any
   request: `createAIProvider` checks the provider, origin and model when it
   is built and for each model id, and its `fetch` checks every request
   again against the policy as read then (D-SEC4). An invalid policy allows
   no destination. The wrapper also adds `store: false` for OpenAI and cache
   breakpoints for Anthropic.

**The route classifier** (`packages/browser-runtime/src/apty/diagnosis/route-classifier.ts`)
is the one request that is not a chat turn or Ask AI anyway. It is sent only
with an AI key, only for a problem no wording rule recognised, and once per
message: the message and up to 50 item names, both through
`applyResultPrivacy`, the fixed list of routes, and each item's kind. The
Agent adds no file, page content or address to it; an address the SE typed
is masked with the rest of the message. `classifierSendsNames: false`
([ORG_POLICY.md](ORG_POLICY.md)) leaves the names out. It goes through the
same provider wrapper as step 6. The reply can only pick a route and an item
from those lists; anything else is dropped, and the SE gets the picker.

The summary request of **Summarize earlier turns** (off by default) runs the
same outbound filters inside `ConversationCompressor`
(`packages/agent-core/src/conversation/compressor.ts`). It carries the
earlier user and assistant messages and the results of checks answered
without the model, never other tool results. It goes to the same provider with the
same key; only its model id can differ (`summaryModel`, by default
`claude-haiku-5-5` on Anthropic).

Screenshots follow **Settings → Data handling → Screenshots** (ask by
default); a denied screenshot sends no image.

## To an MCP client

The local bridge (`apps/mcp-bridge`) receives tool results after the same
masking, in the same redaction mode, as PRIVACY.md states. It never
receives chat messages (`resultForMcp` in
`packages/browser-runtime/src/ws-bridge/ws-mcp-server.ts`). With
`allowMcpBridge: false` the extension opens no connection to the bridge
(D-SEC5).

## To the Apty Client and Studio

`chrome.runtime.sendMessage` to the extension IDs saved in Options, for
their logs, status and observed resources
(`packages/browser-runtime/src/apty/service-worker-diagnostics.ts`). With
no ID saved, the checks use the Apty Client ID the page shows (the
`window-script.js` it injects) once that Client answers a status ping
(`diagnosis/apty-files.ts`). They take no ID from a tool call
(`tools/diagnosis.ts`).

## To Apty's content CDN

When the Apty Client does not answer, the checks `GET` the same public
content files the Client reads (and, for Ask Dapty, the user's stored chat
when the page holds the user's ID) from the content URL in the Client's
`player-config.json` or the page's `window.__APTY_PLAYER_CONFIG__`, with
`credentials: "omit"` (`apty/apty-cdn-source.ts`). Nothing is sent but the
path. Bodies go through the body deny list and redaction like the Client's
record. **Settings → Apty Integration → Apty Client: content CDN** turns it
off: then the page is not probed for the Client's config and no CDN request
is made.

One exception stays on the device: a picked element's `screenToken` and
the application's `screenTokenFunction`, which the secret pass blanks in
every mode, are read from the body before redaction and kept beside the
redacted JSON (`LoadedFile.localOnly`, agent-core `apty/local-only.ts`),
in memory for the open case. Only the screen checks (ST5-08, SEL-14)
compare them; rows say only whether a token exists or matches. The JSON
every other reader gets, the card, the case record, Copy for support, Ask
Dapty, Ask AI anyway and the model's `fetch_apty_file` among them, stays
redacted (owner decision Q2, 2026-12-04;
`diagnosis/screen-token-local.test.ts`).

The same holds for one 4.x flag, `widgetSessionTracker`, a top-level key
of `feature-flag.json` that the redaction masks by its name: it is kept
whole beside the redacted JSON, and only D-41 reads it, to say whether it
was published without a status. Rows name the flag, never its value
(owner decision A3, 2026-12-05; `diagnosis/session-tracker-local.test.ts`).

From the 5.x Client's `player-config.json` the probe also keeps the origins
(never a path or query) of `storageURL` and `aiBackendURL`, so a case can
say when the Client's background needs CORS to reach them (C-7). Those
hosts are never contacted, and the card names the host only.

For a 4.x page the isolated-world reader also keeps the injected snippet's
`data-self-hosted`, `data-reg-exp-url` and `data-client-version`
attributes (64 characters at most), the `validTill` time stamp of
`localStorage.apty_config` (the cached flags and paths in it are parsed
in the page and never returned), and whether the browser is Firefox
(D-18, D-23 to D-25). None of it leaves the case.

## Never sent

- A HAR file picked on **Check a HAR file**: read in the panel, kept in
  memory while the page is open (`har-check-page.tsx`). Its result can be
  handed to a new chat as a chip; the file and its name are not.
- The DOM Health validation bundle and other exports: saved or copied only
  when you click.
- The **page network capture a check uses** (K15): a capture of the tab
  keeps the whole redacted body of each Apty content call (a `tenant-…`
  path), through the body deny list, in the service worker's memory only,
  for 15 minutes after it stops. A check reads its files from it; the
  bodies are never part of a tool result. **Capture and reload** on the
  verdict card starts such a capture only when clicked.
- A HAR saved from the **4.x Client's service worker** (K15): it holds that
  extension's own content calls and their bodies; it is read in the panel
  like any HAR, through the same deny list and redaction, and never stored.
  The tab's page is used for it only after the user ticks "Use the page
  open in this tab", and only matched locally.
- Ask Dapty's answer (step 3). The extension holds no KB card text: at start-up it deletes the IndexedDB
  databases the removed KB packs used (`apty-kb-db`, `apty-kb-egress-db`).

## Kept on the device

See [PRIVACY.md, What is stored on your device](../../PRIVACY.md#what-is-stored-on-your-device).
The session keeps raw tool results, before masking; masking happens on the
way out, every time.

## Tested by

- `tooling/e2e/masking-proof.e2e.test.mjs`: one page with PHI-like strings in
  every place Strict masks, read by every reading tool; none reach the model.
- `tooling/e2e/phi-fixture.e2e.test.mjs`: a page's URL and title, to the model
  and to an MCP client.
- `tooling/e2e/llm-outbound.e2e.test.mjs`: secrets in tool results and typed
  messages, typed values, screenshots and the request reports.
- `tooling/e2e/request-limits.e2e.test.mjs`: the summary request is masked.
- `tooling/e2e/org-policy.e2e.test.mjs` (the E2E-only policy build): locked
  fields, a refused AI host gets no request, and the MCP bridge kept off.

## Cases, support bundles and feedback (KB-RAG K25)

The decision record of each turn (route, version, outcome: ids, numbers
and codes) is a `turn_decision` event the side panel keeps with the
turn; it is not a session item, so no model request carries it. Cases and
feedback are written to IndexedDB `apty-cases-db` (stores `cases` and
`feedback`) by the side panel only. A support bundle and the tracking-sheet CSV
are built from those stores on the device,
pass Strict redaction and the content deny list, and are shown in the review
dialog; only Copy or Download moves them, and the extension makes no network
request for any of them (tested in `support-bundle.e2e.test.mjs` and
`feedback.e2e.test.mjs`). Tool schemas sent to Anthropic and Groq are
rewritten to what those providers accept (`provider-schema.ts`); the tools
still validate their input with their own schemas.

**Was this verdict right?** under a diagnosis answer adds one to a counter in
`chrome.storage.local` (`apty_verdict_counts`). A counter's key is a rule id
from the Agent's own list (or a hand-off id, or `NONE`), a status, the Apty
major version, and the Client's and the Agent's version numbers; its value is
two counts and a day. Each part is checked against a closed list or a number
pattern when written and again when read, so no text can enter
(`packages/agent-core/src/apty/coverage/verdict-counts.ts`, with a fuzz
test). Counters go after `caseRetentionDays`, or with Feedback's Clear. They
leave the device only when someone pastes a copied report.

SE flow WP13 adds two things to the case record: the SE's "Was this
right?" mark on an issue, kept as `{ruleId, seMark}` only, and each
check's symptom IDs. Options → Feedback builds two more CSVs from them on
the device: rule precision (`rule,marks,correct,precision`) and symptom
resolution (`symptom,cases,resolved`). Both hold IDs and numbers only and
go through the same review dialog. Nothing is sent. The owner runs
`tooling/scripts/rule-registry.mjs` on the exported precision CSVs to
demote rules.
