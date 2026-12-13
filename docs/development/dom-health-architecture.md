# Apty DOM Health — frame, state, discovery, and evidence model

This documents the architecture behind `packages/dom-snapshot`'s
`health-*` modules and `packages/browser-runtime/src/apty`'s DOM Health
orchestration, after the frame-aware/evidence-honest rework. It exists so
a future change doesn't have to re-derive these decisions from the code.

## Why this rework happened

A forensic audit found that the previous implementation worked on
single-document, `<a href>`-navigated sites (e.g. a modern marketing/product
site) but produced misleading or degenerate results on enterprise
applications shaped like Infor LN: a menu frame separate from the content
frame, navigation that swaps content in place without changing the URL, and
(worst case) a scoring bug that reported a *healthy* score for a page the
audit had actually failed to see. Four root causes, all fixed here:

- **RC-1 — frame-targeting race.** Every DOM Health message was sent via
  `chrome.tabs.sendMessage(tabId, message)` with no `frameId`, while the
  content script is registered `all_frames: true`. On a multi-frame page,
  every frame's content script received and answered the same message, and
  the caller got back whichever response arrived — not necessarily the
  frame with the real UI.
- **RC-2 — legacy `<frame>`/`<frameset>` blindness.** The collector only
  ever recursed into `<iframe>`, and did so by reaching into
  `iframe.contentDocument` from the parent's own script — blocked by the
  browser's same-origin policy for cross-origin frames, and simply wrong
  for `<frame>` either way.
- **RC-3 — zero evidence scored as healthy.** When zero interactive
  elements were found, every metric's zero-denominator default (100)
  combined into a ~90+ composite score, with only a `LOW` confidence label
  as any hint something was wrong.
- **RC-4/RC-5 — discovery and navigation assumed URL-driven, anchor-only
  routing.** Page discovery only followed literal `<a href>` elements, and
  the application audit's only navigation model was
  `chrome.tabs.update` + `tabs.onUpdated("complete")`. A menu-driven
  application that changes state without a URL change was invisible to
  both.

## Frame model

`packages/browser-runtime/src/apty/frame-tree.ts` enumerates the tab's real
frame tree via `chrome.webNavigation.getAllFrames` — the browser's own
authoritative record of every frame, whether it came from an `<iframe>` or
a legacy `<frame>` (both are separate browsing contexts to the browser; the
DOM tag that hosts them doesn't matter at this layer at all). Every frame
gets an `AuditFrame`: `frameId`, `parentFrameId`, `url`, `origin`, `depth`,
whether the browser itself reported a navigation error, and whether it's a
bare `about:blank` placeholder.

Every message this feature sends is addressed to one explicit `frameId` via
`sendFrameMessage` — never a broadcast. This is a deliberate choice over
reusing the CDP/`chrome.debugger` frame-tree infrastructure that
`automation/iframe-manager.ts` uses elsewhere in this codebase: attaching
the debugger shows a "this page is being debugged" banner and carries a
heavier lifecycle, which would be an unrequested UX change for a feature
meant to run silently from the side panel. `chrome.webNavigation` needs no
attach step and is sufficient because this design never needs to map a
specific `<iframe>`/`<frame>` DOM element back to its `frameId` — each frame
audits only its own document, addressed directly.

The content script itself cannot determine its own `frameId`/`parentFrameId`
/`depth` (`chrome.webNavigation` isn't available inside a content script's
isolated world). The orchestrator, which already knows all of it from
`getFrameTree`, hands it down in the request payload instead of asking the
content script to guess.

### Stable frame identity, URL templates and roles (`frame-identity.ts`)

A `frameId` is per page load, and frame names and URLs carry counters,
GUIDs, tenants and sessions. Before each capture, every frame reports the
frame elements it owns (`collect-dom-health-frame-owners`), and
`collectFrameOwnersByFrameId` joins each frame to its element:

1. `chrome.runtime.getFrameId`, where the content script has it. It is
   absent in the Chromium 141 the end-to-end tests run, which left every
   frame keyed by URL until the steps below were added.
2. The frame's own `window.frameElement`, when its parent is same-origin
   (`describe-dom-health-frame-self`).
3. Its `window.name` against the parent's frame `name`s. A cross-origin
   frame knows its name, and Infor OS Portal names the LN frame
   `LN_44_<GUID>`.
4. Its URL against the parent's resolved `src`s.
5. Document order, only when exactly the unmatched elements and frames of
   one parent are left and their counts agree.

Each step accepts only a single match. A frame with no match keeps a URL
or positional key, and the inventory shows which.

`frameKey` is the first available of:

1. `data-osp-id` (Infor OS Portal: `LN`);
2. the element's `title`;
3. its `name` without counters and GUIDs (`LN_44_<GUID>` becomes `LN`);
4. its `id` (athenaOne: `GlobalNav`, `GlobalWrapper`, `Status`);
5. origin + `urlTemplate`;
6. position, which is reported as unstable.

The key is stamped into every `ElementRef` captured in that frame. The
crawl also records it on every queued click and link and on every
state-graph edge, and resolves it to the frame that carries it now
(`resolveFrameKey`, frame tree plus owners) before each click, in the
main loop and in both replay branches (a recorded control click, and a
recorded link click when loading the URL no longer reproduces the page).
Cross-state replay groups the seed's samples by their key the same way. A
key no frame carries fails with `frame-not-found`, one two frames carry
with `frame-ambiguous`; for sample replay both, and a frame that does not
answer, are counted in `crossStateEvidence.replayErrors` instead of being
swallowed (B4). Before this a frameset's menu frame, given a new
`frameId` by every reload, could not be clicked again after the first
restoration.

`urlTemplate` makes the URL identity rather than a navigation target:

- id-shaped path segments become `:id` (digits, GUIDs, hex tokens), and
  Infor tenant ids become `:tenant`;
- tenant, session and auth parameters are dropped, as are LN's theme,
  locale, time-zone and version parameters, and the remaining parameters
  are sorted;
- a fragment is kept only for hash routes, and is templated like the path.

`frameRole` sorts frames into five roles:

- `shim`: not rendered, a `javascript:` URL or stub, or a `shim` name or
  class (athenaOne's `shimiframe`);
- `placeholder`: an empty about:blank frame;
- `chrome`: `GlobalNav` and `Status`, or a shell document with no form
  controls that holds an application frame (the LN portal's top document,
  athenaOne's top frameset);
- `overlay`: a digital-adoption overlay frame;
- `application`: everything else.

About:blank frames are read rather than skipped, because a page can write
into one. A rendered empty one is looked at again once, after 500 ms, in
case the page navigates it from script. The result lists every frame with
its key, role and reason, URL template and status (`frames`).

## Capture and aggregation

`frame-audit.ts`'s `captureApplicationState` messages every reachable frame
in parallel (`collect-dom-health-frame-bundle`) and returns one
`FrameCaptureResult` per frame — `captured`, `failed`,
`skipped-about-blank`, or `skipped-navigation-error`, never silently
dropped. `aggregateFrameSnapshots` sums every captured frame's counts into
one `DomHealthSnapshot`-shaped result for the existing scoring pipeline,
tagging each element report with the frame it came from.

Because every round explicitly addresses `frame.frameId`, and each frame
runs its own content-script JS realm (so `health-collector.ts`'s
cross-snapshot registry is already scoped per frame), a frame's round-1
snapshot is only ever compared against ITS OWN round-2 snapshot — never a
different frame's. This structurally rules out cross-frame correlation
contamination without needing frame identity baked into the fingerprint
comparison itself.

## Evidence state (never confusing "no data" with "good data")

`dom-health-scoring.ts`'s `EvidenceState` is orthogonal to the score:

| State | Meaning | Score |
|---|---|---|
| `HEALTHY_EVIDENCE` | Real elements analyzed, every frame answered | real number |
| `PARTIAL_EVIDENCE` | Real elements analyzed, but a frame could not be inspected | real number, with a risk noting the gap |
| `NO_EVIDENCE` | Every frame answered, genuinely zero interactive elements | `null` |
| `INACCESSIBLE` | Zero elements found, AND coverage is known incomplete | `null` |
| `FAILED` | Not even one frame responded | `null` |
| `NOT_ASSESSED` | The audit never attempted collection (e.g. unsupported URL) | `null` |

`score: number | null` and `grade` includes `NOT_ASSESSED` specifically so a
consumer (the UI, a tool caller) cannot accidentally treat "we don't know"
as a passing grade. The gate lives in `determineEvidenceState` +
`isScoreMeaningful`, applied identically at the single-page level
(`dom-health-scoring.ts`) and the application level
(`application-scoring.ts`).

## State model (same-URL transitions)

A "state" is not defined by URL alone. Each frame reports a
`FrameStateSignature` (`@apty/dom-snapshot`'s `health-state-signature.ts`):
its URL, a navigation trail (breadcrumb items, then the innermost selected
item of each navigation container), the primary heading (first heading of
the `main` region, else of the document) and a hash of the primary
region's tag/role skeleton. The page title is not read: athenaOne's names
the practice and its id.

`route-key.ts` combines the signatures of one capture into a `RouteKey`
(brief section 4.3):

| Field | From | Notes |
| --- | --- | --- |
| `appFrameKey` | stable keys of the `application` frames | never a `frameId` |
| `urlTemplate` | those frames' URLs through `urlTemplate` | tenant, session, ids and per-user parameters removed; hash routes kept |
| `navTrail` | application and chrome frames, outermost first | LN's selected portal tab is in the top document, a shell |
| `primaryHeading` | first application frame with a heading | identifier runs masked (`Order 47110` → `Order :id`) |
| `structureHash` | application frames' skeletons | no text, attributes or classes |
| `contributingSignals`, `confidence` | which of the above carried signal | see below |

Identity rule: two observations are the same state when `appFrameKey`,
`urlTemplate`, `navTrail` and `primaryHeading` match. The structure joins
the comparison only when neither side has a trail or a heading, and such a
key is `low` confidence (`high` needs a trail or heading in stably keyed
frames; `medium` is a trail or heading in a positionally keyed frame, or a
hash route without either). `state-fingerprint.ts` hashes the identity plus
the frames that could not be read; `compareStateFingerprints` reports
`same`, `different` or `uncertain` (a frame readable at one point and not
the other), the lower confidence of the two, and which field changed —
never the heading or trail text, which can name a person. Each state-graph
node reports its route summary, and `stateGraph.routeConfidence` counts
states per confidence.

The under-trigger bias is kept: a phantom state is worse than a missed one.
Text appears only in the trail and heading, so a clock or counter never
changes a key. Toasts are excluded by ARIA live-region role, but only when
the live region holds no form or landmark, because athenaOne Forge wraps
the whole Patient Registration form in `<div aria-live="polite"
class="fe_c_loader">`. The skeleton skips hidden, `position: fixed` and
live-region content and the Agent's own UI, and represents a run of
same-tag siblings by its first member, so a table's row count does not
change it. Known gap: two records of one screen whose headings are
personal names compare as different screens, because a name has no
identifying shape to mask.

URLs are compared through `urlTemplate` everywhere (defect D-2):
`state-graph.ts`'s `isSameUrl` and `application-audit.ts`'s link dedupe.
`/patients/<id>/chart` is audited once, and `#/orders` and `#/customers`
are two pages, where stripping the hash used to merge them.

Every signal is read in the composed tree (`composed-tree.ts`): through
open and closed shadow roots, with `<slot>`s replaced by what is assigned to
them, and only from rendered elements. Infor LN's heading and tab label sit
inside IDS shadow roots, with their text in the host's light DOM, and
athenaOne's Patient Registration form sits in one shadow root. LN keeps its
theme and locale menus in the DOM while closed, each with a selected item,
so "rendered only" stops those from reading as navigation state.

The same composed reading applies to accessible names: `aria-labelledby`
and `label[for]` are resolved in the element's own root, and text is read
through slots. Hit testing follows each point down through
`shadowRoot.elementFromPoint` and checks containment in the composed tree.

## Privacy boundary

Every result leaves through `redactDomHealthOutput`
(`dom-health-redaction.ts`), at the exit of `runDomHealthAudit` and
`runApplicationDomHealthAudit`. That covers the agent tool, the side panel
and the stored conversation. Page titles are replaced. URLs lose
credentials, secret- and tenant-named parameters, and identifier-shaped
path segments. Sensitive-named attribute values are blanked. Other text goes
through `redactSensitiveText`. The application audit itself navigates and
replays with the unredacted result (`collectDomHealthAudit`), which never
leaves the service worker.

## Capture-time privacy (`health-privacy.ts`, WP-8)

The service worker redacts every result on exit (see "Privacy boundary").
WP-8 adds a first line in the page, so values never leave the frame:

- **Input values.** `value` is never read: both selection profiles (see
  "Selection profile and score model") ignore the `value` attribute, so it
  is never part of a stored path, and nothing reads the property.
- **Script and style bodies.** Captured text (headings, nav trail, link
  and control labels) goes through `composedText`, which skips `script`,
  `style`, `template` and `noscript`.
- **`data-*` values.** In element reports, a token-shaped value (Datadog
  `pub` + 32 hex as in the athenaOne exports, JWT, GUID, long hex, opaque
  base64 key) or a secret-named attribute becomes `<redacted>`. Free text
  (4+ words, or several words over 40 characters) becomes
  `<redacted-text>`. Digit runs of 5 or more become `:id`.
- **Element ids.** `id`, `for` and the `aria-*` id references
  (`labelledby`, `describedby`, `controls`, `owns`) carry record numbers at
  any length (`patient-1234`), so every digit run standing alone becomes
  `:id`, while digits that are part of a word stay (`ctl00_Main`). The
  same rule applies to `duplicateIds.sampleValues`, and the exit redaction
  applies it again to element attributes and element-path ids.
- **Selectors.** `bestSelector` values go through the same rules. `href`,
  `src` and `action` lose secret-named and token-like query parameters,
  and ids in the path are masked.
- **Stored paths.** Both selection profiles ignore secret-shaped attributes
  (including URLs carrying a secret parameter), which also change per
  session. Samples carry a hash of the element fingerprint, never the
  attribute text, and elements in private containers are not sampled.
- **Private containers.** Elements under a session-replay masking marker
  (Datadog `data-dd-privacy="mask"` / `.dd-privacy-mask`, FullStory
  `.fs-mask` / `.fs-exclude`, Hotjar `data-hj-suppress`, Sentry
  `.sentry-mask`) or an explicit `data-pii` / `data-phi` / `data-private` /
  `data-sensitive` report every value and label as redacted. This is
  general knowledge; neither export contains one.

Discovered link URLs are the one exception. The service worker has to load
them as they are, since a session-scoped link needs its token, and
`redactAuditUrl` redacts them before any report.

## Shadow roots attached during a stability wait (N-5)

`waitForDomToStabilize` observes shadow roots that appear after the wait
begins. A mutation that adds elements triggers a re-scan for new roots.
The MAIN-world page hooks wrap `Element.prototype.attachShadow` and
announce each new root (`SHADOW_ATTACHED_EVENT`), which counts as activity
and triggers the same re-scan, because attaching a root to an element
already in the document is not a DOM mutation. The e2e test attaches a
root 200 ms into a wait and fills it over 700 ms. The previous build
settled after 301 ms, and this one waits for the control and captures it.

## History API evidence

`pushState` and `replaceState` are counted in the page's own world.
`page-hooks.ts` is installed by the MAIN-world console bridge and wraps
`History.prototype` at document_start; it also counts `popstate` and
`hashchange`. The frame responder runs in the isolated world, which cannot
see the page's calls. It receives running totals as DOM events and asks
for them once on install, so calls made while it was still loading are
not lost. `tooling/e2e/dom-health-routing.e2e.test.mjs` fails against the
previous isolated-world patch.

## Route probe (developer tool)

**Settings → Troubleshooting → Developer tools** adds a route probe to the
DOM health page, before a check and in its Full breakdown (`route-probe.ts`,
`health-route-probe.ts`). The developer
clicks through the application. After each trusted click, once the page
settles, the probe records for every frame:

- the frame URL;
- `document.title`;
- the owning frame element's `name`, `id`, `title` and `data-osp-id`,
  joined to the frame the same way the audit does
  (`collectFrameOwnersByFrameId`);
- the first API call or frame load after the click (path only, from
  resource timing);
- the first heading and active navigation item, read through shadow roots;
- the `pushState` total.

`analyzeRouteProbe` reports how many clicks changed each signal and hints
URL-first, click-first or undetermined. The probe never clicks. It shows
redacted text, and the saved report keeps page text only as hashes.

## Discovery (anchor-only was the old limit)

`health-links.ts`'s `collectDiscoverableLinks`/`isSafeToDiscover` (unchanged)
still discover literal `<a href>` targets. Alongside them,
`collectSafeNavigationCandidates`/`isSafeNavigationCandidate` do read-only
detection of non-anchor navigation controls — menu items, tabs, tree nodes —
but ONLY inside a narrow container allowlist (`nav`,
`[role=navigation|tablist|menu|menubar|tree]`), never inside a `<form>`,
never a submit-like control. **Finding** a candidate never clicks it.
A control that is, wraps, or sits inside an anchor with a discoverable
`href` is never a candidate: its link is visited by URL (B1). The crawl
drops such pairs again by path nesting against the links it collected
(`skipLinkClicks`, on by default for Audit Application and DOM Config).
A bare `<li>` is a candidate only with an inline `onclick`; one with a
navigation role is one by its role.

The destructive-keyword check (delete, logout, submit, ...) for links and
controls reads the raw composed text inside the frame, not the reported
text, which is `<redacted-text>` inside a privacy-masked container
(`.fs-mask` and the like); a masked "Delete record" used to pass as safe.
Only the `looksDestructive` verdict leaves the frame, never the matched
keyword, so a verdict on masked content says only that it holds some
keyword (B5).

Both discovery functions now run across every frame in the tab
(`page-navigation.ts`'s `collectPageLinks`/`collectSafeNavigationCandidates`),
tagged with the frame they came from — the fix that lets a menu frame
separate from the content frame actually get discovered.

### Click-based discovery is opt-in via an explicit `discoveryMode`

`runApplicationDomHealthAudit`'s `discoveryMode` option (`"page"` |
`"application-safe"` | `"application-deep"`, default `"application-safe"`)
is the only thing that can turn a detected candidate into an actual click —
it replaces an earlier boolean `allowClickDiscovery` flag with an explicit,
named scope so a caller (including the `run_application_dom_health_audit`
agent tool) states its intent rather than the audit silently defaulting to
the deepest option. `"page"` audits only the seed state — no link
discovery, no candidate discovery, no navigation away from it at all.
`"application-safe"` (the default) discovers same-origin links and
DETECTS but never clicks non-anchor candidates. Only `"application-deep"`
allows an actual click. When clicking is off (`"page"`/`"application-safe"`),
every detected candidate is recorded with `status: "not-explored-by-mode"`
and a reason — visible in the inventory (`pagesNotExploredByMode`), never
silently dropped, never autonomously acted on. These rows are not states:
they are not in `pagesDiscovered` and never trip `INCOMPLETE_EVIDENCE`, so
safe mode scores an ordinary site whose nav repeats on every page (B1).
Control rows (`skipped-unsafe`, `not-explored-by-mode`) are capped at
`maxSkipRows` (50) for the whole crawl; candidates are deduplicated per
state by frame, `domPath` and a hash of their text. When `"application-deep"` is set, a click is followed by a
before/after state-fingerprint comparison: `same` → `explored-no-new-state`
("this control didn't produce a new state": explored, not a state, so it is
neither in `pagesDiscovered` nor gating the score; owner decision after the
Infor LN bundle, whose "Open tab menu" clicks opened a dropdown), `uncertain` →
`not-discovered` with that reason, `different` → audited as a real new
state (its own URL is reused since the URL didn't change; the fingerprint
comparison's reasons become the state's `transitionReason`). A `domPath`
is the full nth-of-type chain from the top of the element's root, with no
depth cap and one hop per shadow host (`buildComposedDomPath`); each hop is
anchored explicitly at its document or shadow root, because `:scope >`
does not anchor there. Every candidate and link also carries a `targetId`:
a hash of its tag, role, raw in-frame text, `href` and `aria-label`,
salted with a random value per crawl, so only the hash leaves the frame.
Immediately before clicking (`click-safe-navigation-candidate`,
`click-dom-health-link`), the content script resolves the path with
`querySelectorAll` and requires exactly one anchored match, recomputes the
candidate or link record on that element, and clicks only when it still
verifies as safe and its `targetId` is the one discovery saw; otherwise it
refuses with the reason (B2). A six-level relative path once resolved to
the first of several matches, which could be a "Delete" outside the nav.

This is a deliberately conservative design given the risk of executing
real clicks against a live enterprise application. It is NOT a general
click-discovery engine; it will not explore an application whose
navigation controls fall outside the container allowlist above.

## Same-URL states are a real discovery tree, with backtracking (`state-graph.ts`)

The click-discovery design above was originally a flat FIFO queue: every
safe-navigation candidate found on a state was queued as soon as that
state was audited, then drained strictly first-in-first-out. That broke
for exactly the same-URL, menu-driven shape it exists to explore: clicking
into state B (there is no other way to reach a same-URL state) leaves the
*live* browser tab sitting in B's DOM. A second, later-dequeued click
recorded from state A — e.g. a sibling menu item — would then either match
nothing in B's unrelated markup, or silently match a different element
that happened to share the same recorded path. Sibling branches were lost
or corrupted, not actually explored.

`state-graph.ts`'s `StateGraph` tracks every discovered state as a node
(identified by its `AuditStateFingerprint`, never by URL alone) and every
transition as an edge carrying real evidence: the triggering click or
navigation, the before/after fingerprint, whether the URL stayed the same,
and how many `pushState`/`replaceState`/`popstate`/`hashchange` calls
fired across it. Every non-seed node remembers the edge that first
discovered it, making the graph a spanning tree for restoration purposes
even though later transitions between already-known states are also
recorded as evidence.

Before the crawl (`application-crawl.ts`, shared with DOM Config) acts on a queued click candidate, it checks
whether the live tab is already showing the state that candidate was found
on (`graph.getCurrentStateId() === item.sourceStateId`). If not,
`restoreToState` replays the exact path of transitions from the seed state
back to it — a pure-URL path is restored with one direct navigation (cheap
and always available since a literal URL never needs backtracking at all);
a path containing any click short-circuits to a hard reset (re-navigate to
the seed URL, which reliably reinitializes a real SPA) followed by
replaying each recorded click in order, verifying the resulting fingerprint
against what was originally recorded at every hop. A hop that doesn't
reproduce its recorded fingerprint fails the whole restoration immediately
— the branch is recorded `not-discovered` with the reason, never silently
skipped and never treated as if the state had been reached. A frame that
does not answer right after a load makes the comparison `uncertain`, not
`different`: in that case (and when the capture fails outright) the DOM is
let settle and the state is read once more before the hop, the seed check
or the pre-click capture is judged. Without this, one late frame failed a
restoration that would have succeeded. Every
restoration attempt (success or failure) is returned in
`ApplicationAuditResult.restorations`; the full discovery tree is returned
in `ApplicationAuditResult.stateGraph`.

History-API evidence (`pushState`/`replaceState`/`popstate`/`hashchange`,
counted by the page-world hooks) is recorded on every click edge
(`historyEventDelta`, and `corroboratedBy: ["history"]`), but it never
turns a click whose fingerprint comparison reads `"same"` into a new
state: such a state could never be told apart from its source again, so
restoring or deduplicating it would be guesswork. The click is recorded
`explored-no-new-state`, with the history calls kept as evidence in the
reason. History (with frame URLs and network activity) only breaks a tie
when the comparison is `"uncertain"` (see Corroboration below). It never
affects the DOM Health score. An earlier version of this document said a
nonzero history delta promoted a `"same"` click to a new state; the code
(`application-crawl.ts`) never did, by decision, and a test pins it (B19).

## Traversal strategy: URL-first or click-first (`traversal-strategy.ts`)

Brief sections 4.5 and 4.6. The audit decides from what it observes, never
from which application it is, and reports the decision as
`result.traversal` (`mode`, `reason`, `clicksAllowed`, the `evidence` counts
and the `history` of every change). DOM health's Full breakdown shows the
mode and the reason.

| Rule (strongest first) | Mode | Measured basis |
| --- | --- | --- |
| Loading a recorded URL did not reproduce its RouteKey | click-first | proof: the URL is not the screen |
| ≥ 3 transitions and at least half kept the URL template | click-first | unverified threshold |
| Fewer than 2 distinct link targets at the seed, and more navigation controls than links | click-first | LN top document: 0 links, 2 controls; athenaOne frameset tops: 0 links |
| otherwise | URL-first | |

What the mode changes:

- **Queue order.** Click-first explores navigation controls before links.
- **Restoration.** URL-first restores a URL-only path by loading the
  target's URL once. If that does not reproduce the RouteKey, the failure
  is counted (switching the run to click-first) and the restoration falls
  back to replay: reload the seed, check that the seed state is
  reproduced, then replay the recorded path hop by hop, clicking controls
  and the recorded links (`click-dom-health-link`, re-verified as a safe
  same-origin link by the content script). Click-first always replays.
  Each restoration reports `method` and `fellBackFromDirectUrl`.
- **URL loads that land on a known state** (a redirect, an expired deep
  link) are recorded as `skipped-duplicate` and not audited again.

Clicking still needs `discoveryMode: "application-deep"`. When the evidence
calls for click-first and clicks are off, the reason says so and the
controls stay `not-explored-by-mode`.

Navigation discovery reads the composed tree: links and controls inside
shadow roots are found, and their `domPath` joins one path per shadow hop
with ` >>> ` (`buildComposedDomPath` / `locateDomPath`). Items with a
settings role (`menuitemradio`, `menuitemcheckbox`, `switch`, `checkbox`,
`radio`, `option`) are never proposed: LN's theme and locale menus are
`menuitemradio` items, and clicking one changes the user's settings.
Controls that are not rendered are skipped.

**Corroboration (section 4.6).** Each click transition records what besides
the DOM showed a navigation: history API calls, application or chrome
frames that appeared or changed URL template (shims excluded: athenaOne
opens one per menu), and XHR/fetch URL templates first seen after the
click. Network activity comes only from a capture the user already started
(`peekTabRequests`); capture stays off by default, and the edge then says
`networkObserved: false`. These signals break a tie only when the DOM
comparison is `uncertain` (a frame readable on one side only). A click
whose RouteKey did not change is never a new state, whatever else changed,
because it could never be told apart from its source again.

## Overlays, frame roles in scoring, duplicate ids (WP-7)

**Ignored roots (`ignored-roots.ts`, D-6).** One policy decides what page
content is not the application. It is applied in the collector (counts,
analysis, id counting), the state signature, hit testing and frame
classification. A matcher is an id prefix, a class-token prefix or a tag
name. The defaults carry their evidence:

- `measured`: Pendo, from `<button id="_pendo-badge_…">` in the athenaOne
  export.
- `repository`: the Agent's own `apty-agent-` roots, and `apty-` /
  `apty-widget`, the detection `widget-diagnostics.ts` already uses.
- `unverified`: WalkMe, Whatfix, Appcues, UserGuiding, consent banners and
  chat launchers, from general knowledge.

Datadog adds no page UI, only an inline loader script. Settings →
Troubleshooting adds matchers (`id:`, `class:`, `tag:`), which reach the
content scripts with every request. Each snapshot reports
`excludedRoots: [{ matcher, owner, evidence, roots, elementCount }]`, and
DOM health's Full breakdown lists them. Hit testing looks past an ignored overlay (through
`elementsFromPoint`) instead of calling the control occluded. A frame
element inside an ignored root gets the `overlay` role.

**Scoring by frame role (D-7).** Only captured `application` frames feed
the page score; shell, chrome, shim, placeholder and overlay frames are
listed in `frames` and marked "not scored". Each application frame also
gets its own score. When every application frame failed and only the
frames around it were read, the result has no score, leads with
`application-frame-not-inspected`, and confidence is capped at LOW.

**Duplicate ids (D-8).** Ids are counted per root (a document or a shadow
root). `duplicateIds` reports values duplicated within a root and across
the page. On the real LN export this gives 9 and 15, the measured values,
and the committed LN fixture keeps them. For a value duplicated in its own
root, `id` is ignored when building that root's paths
(`withDuplicateIdsIgnored`, applied through the audit profile's ignore
hook, so the Studio reconstruction is untouched). An id repeated only
across roots keeps working. A `duplicate-ids` finding states the counts.

**Confidence caps (section 4.10).** `confidenceCaps` lists every reason the
confidence was lowered:

- more than half the frames unreadable: LOW;
- no application frame readable: LOW;
- for the application audit, any state identified by structure alone:
  MEDIUM, or LOW when that is most states.

The thresholds read "any" and "most" literally and are unverified.

`confidenceCapDetails` holds the same caps with their level. The
application audit applies its own caps and every completed page's
(`confidenceCapDetails`, B7), one per reason, the strictest level winning:
one page out of three with no readable application frame caps the
application at LOW. Whether an application frame was inspected is judged
per page; the application does not re-judge it from all pages' frames
together, since a page with no frame inventory would then read as
unreadable. Page results stored before B7 have no `confidenceCapDetails`
and contribute no caps.

**Inaccessible elements (B6).** A control inside a closed shadow root
(reached through `chrome.dom.openOrClosedShadowRoot`) resolves through the
engine's `inaccessibleReason` short-circuit as `INACCESSIBLE`, and the
collector counts it in both `selectorAnalysis.inaccessible` and
`elementUniverse.inaccessibleElements`. HIGH confidence requires fewer
than 10% of the page's elements to be inaccessible, so this gate is now
real; before B6 the universe count was always 0.

## Virtualized lists (`health-virtualized.ts`, WP B4)

A virtualized grid or list renders only the rows in view, so an audit sees
a fraction of its controls. Each snapshot reports
`virtualized: { containers, observedItems, declaredTotal, samples }`
(merged across frames; `declaredTotal` is null when any list's total is
unknown). Signals, read through shadow roots:

- `aria-count`: `aria-rowcount`, `aria-colcount` or `aria-setsize` larger
  than what is rendered, or -1;
- `index-gap`: sibling `data-index` / `data-row-index` values that don't
  start at 0 or skip numbers;
- `spacer`: an empty child at least 500 px tall (inline style) next to two
  or more items;
- `scroll-height`: a list-like container whose scroll height is at least
  twice, and 1,000 px more than, its rendered items' height.

A grid and its row wrapper flagged separately count as one list. A page
with virtualized lists gets the `virtualized-list-partial-coverage` risk
and a confidence cap: MEDIUM, or LOW when more than half the declared rows
were not rendered. All thresholds are general knowledge of react-window,
AG Grid and TanStack Virtual, unverified on the two applications. The
route probe shows the same summary per frame. The optional scroll sample
(top, middle, bottom) was not built: the audit never scrolls.

## Coverage is "observed", never "total"

`ApplicationCoverage.coverageLabel` is always `"OBSERVED_COVERAGE"` — this
audit has no way to know how many states/pages an application actually
has, so it never claims total application coverage. `discoveryMethod`
records the effective `discoveryMode` for a given run (`"single-page-only"`
/ `"anchor-links"` / `"anchor-links+navigation-controls"`).
`pagesNotDiscovered` counts candidates a click did not turn into an audited
state, separate from `pagesFailed`/`pagesSkippedUnsafe`;
`pagesNotExploredByMode` counts controls the mode never clicks and stays
out of `pagesDiscovered`. Work still queued when a crawl limit
(`maxPages`, `maxTotalAuditMs`) or a stop ended the run becomes
`not-explored` rows, with the limit as the reason (`pagesNotExplored`);
they are part of `pagesDiscovered`, so coverage drops with them, and they
cap confidence at MEDIUM with a `crawl-limit-reached` risk (B3). Before
B3 a 100-link site audited 15 pages reported 100% coverage. `framesDiscovered`/
`framesInspected`/`framesInaccessible` roll up frame-level coverage across
every audited state.

### Application-level evidence gating (`INCOMPLETE_EVIDENCE`)

Real per-element evidence on the states that WERE audited (clean selector
resolution, high stability) is never enough on its own to call the
**application** well-evidenced — that was the root cause behind a report
like "92/100" on an application that was never actually comprehensively
explored. `application-scoring.ts`'s `determineApplicationEvidenceState`
downgrades an otherwise-healthy per-element evidence state to
`INCOMPLETE_EVIDENCE` — which, like `NO_EVIDENCE`/`FAILED`/`INACCESSIBLE`,
is never scoreable (`isScoreMeaningful` returns `false` for it) — whenever:

- at least one backtracking restoration failed (whatever state lay beyond
  that failure point was never reached, let alone audited), or
- real navigation candidates were clicked without reaching a new state and
  this run never got beyond the seed state (`notDiscovered > 0 &&
  audited < 2`; controls safe mode never clicks do not count), or
- a large, statistically meaningful share (>50% of at least 5 known
  states/candidates) of everything this run knew about was never actually
  explored (`not-discovered` and `not-explored` rows).

When gated, the result still reports a full risk (`id:
"evidence-incomplete-application-coverage"`) naming exactly which signal
tripped it, but `score`/`grade` are `null`/`"NOT_ASSESSED"` — an honest "we
don't know enough" beats a clean-looking number.

### Scoring weights favor resolution/stability over presentation signals

`dom-health-scoring.ts`'s `WEIGHTS` puts more than half the total weight on
`automaticSelection` (0.30) + `selectorStability` (0.30) combined, with
`ambiguityRisk` (0.12, folding in same-snapshot wrong-target candidates)
above the presentation-layer signals (`hitTestTargetability` 0.06, the
share of visible tested elements a click reaches; elements hidden when
sampled, such as closed menus, are left out,
`domVolatility` 0.04, `accessibilitySignal` 0.02). This is deliberate: a
page that resolves every selector perfectly against today's DOM but whose
captured paths mostly fail (or land on the wrong element) when replayed
against other real application states must not be diluted back up to
"excellent" just because everything else about it — hit testing, DOM
volatility, accessible names — happens to be clean.

**DOM volatility across frames (B8).** A round merged from several frames
records `elementCountsByFrame` (application frames that answered, by frame
key). `domVolatility` sums the element-count change of each frame present
in both consecutive rounds, relative to those frames' previous total. A
frame that did not answer in a round is not a DOM change: it is left out
of the delta and listed in `metricDetails.domVolatility.framesMissingInRound`
(`{ round, frameKey }`, rounds counted from 1). When any round lacks
per-frame counts (a single-frame or older snapshot), the page totals are
compared as before.

### Selection profile and score model (B10)

The audit used to capture and replay paths with `AUDIT_DES_CONFIG`, which
ignores generated ids (`mat-input-0`, `react-select-3-input`) and
framework attributes. That measures a customer who configured Apty well,
not one running Apty as shipped. `selectionProfile` now names the choice:

- `apty-default` (the default): Apty 5.x `DEFAULT_DES_CONFIG`
  (`DEFAULT_IGNORE` + `DEFAULT_PRIORITY`), plus the privacy ignore of
  `value` and secret-shaped attributes. `mat-input-0..3` is used as an id.
- `assumed-configured`: `AUDIT_DES_CONFIG`, the previous behaviour.

The profile travels with the capture request (`captureApplicationState`
→ frame message → collector), the selector engine, `ElementRef`
(`selectionProfile` on the ref; `refDesConfig(ref)` replays with the
profile the ref was captured under, and a ref without one is treated as
`assumed-configured`), `selectorConfiguration.selectionProfile` in the
scored result, and the validation bundle summary. Capture and replay
always use the same profile. Duplicate ids are still ignored on top of
either profile. The element fingerprint (identity) uses the audit
configuration for both profiles, so the identity of an element does not
depend on which profile selected it.

Every result carries `scoreModel: "legacy-b10"`; a stored result without
the field is `"legacy"`. Scores from different models are never compared:
`scoresComparable(a, b)` is false and `scoreDelta(a, b)` returns `null`
across models.

Measured shift (scratch fixtures, `npx vitest` on jsdom): on the static
3-round fixtures (Infor portal workspace 85, Infor IDS shadow 79, athena
frameset 94, athena Forge panel 61, mat-inputs 92) the score is unchanged:
the profiles pick different selectors (6 of 14, 1 of 4 and 12 of 15
elements) but every selector still resolves. On a reload where
`react-select-N-input` renumbers, `assumed-configured` scores 94 and
`apty-default` 74 (selector stability 100 → 33).

## Cross-STATE selector-stability validation (the player's lookup, never a regeneration)

The collector keeps, for each logical (fingerprint-correlated) element,
the selection Apty Studio would have stored at the previous state
(`RegistryEntry.selection`): the CSS selector its picker generates
(`captureSelector`, Apty's `match` + `optimize`) and one selector per
shadow host.

On the next state, `verifyStoredSelection` replays that selection the way
the Apty 5.x player looks it up:

1. Open each shadow host with its selector's first match.
2. Query the element's selector.
3. Take the first rendered match, else the first.

It then checks that the element found carries the logical fingerprint
captured with the selection.

The fingerprint (`computeElementFingerprint`) is the tag, the stable
attributes (not `id`), the stable class tokens, the Angular encapsulation
attributes without their build number, a hash of the normalised accessible
name (lower-cased, digit runs collapsed; a field's typed content never
counts) and a hash of the nearest landmark. It carries no position, so two
siblings that swap keep their identities: a stored positional selector
then finds the other sibling and reports `WRONG_TARGET`, and an
attribute-anchored one stays `DIRECT_STABLE`, never new + detached.
Elements that still share a fingerprint in one snapshot form a group and
are told apart by their order (`withOrdinal`). They are tracked and stay in
the stability denominator, but are not sampled for cross-state replay,
where an order-only identity means nothing. Names and landmarks are hashed
inside the frame; samples carry only a hash of the whole fingerprint.

The check never regenerates a selector at the new state to compare it
with the old one. It also does not run DES path recovery: the 5.x player
keeps that fallback off (see `des-engine.md`).

The resulting `StabilityVerdict`:

| Verdict | When |
| --- | --- |
| `DIRECT_STABLE` | The right element was found, with no condition below |
| `RECOVERED_STABLE` | The selector matched several elements, and only Apty's rendered preference picked the right one |
| `POSITIONAL_STABLE` | The selector depends on position, so a reorder breaks it |
| `WRONG_TARGET` | Another element was found; always a failure |
| `NOT_RESOLVED` | Nothing was found |
| `HOST_NOT_RESOLVED` | A shadow host has no open root; folded into `NOT_RESOLVED` in the counts |
| `AMBIGUOUS` | The right element came first among several rendered matches |
| `NEW`, `UNKNOWN` | There is no evidence from an earlier state yet |

Samples stored as `ElementRef` version 1, before selections were
recorded, are still replayed through their DES paths.

### Cross-state replay: absent elements (B9)

The application audit replays the seed state's samples against every
other audited state. A list page does not have the seed page's form, and
counting those samples `NOT_RESOLVED` used to read as broken selectors.
Before replaying in a frame, `replayElementRefs` now computes the presence
key (the fingerprint, which carries no position) of every element in the
frame whose tag a sample targets. A sample whose key no element carries
gets the verdict `ABSENT`: it is counted in `crossStateEvidence.absent` and
left out of `attempted` and of the stability numerator and denominator. A
state where every sample was absent does not count in `statesTested`. A
present element whose stored selector misses it is still `NOT_RESOLVED`.
When the walk hits the element ceiling, nothing is called absent.

Samples are chosen by importance, not document order
(`sampleImportance`): controls in the main region first, then the rest,
then page chrome (header, navigation, footer, aside), 50 per frame. The
frame merge (`aggregateFrameSnapshots`) ranks every frame's samples the
same way before applying its own cap of 50. The fingerprinting pre-pass
runs under the collector budget.

### Shadow DOM: `ElementRef` (`element-ref.ts`)

An `ElementPath` records no root, and `buildElementPath` stops at a shadow
boundary. A shadow element's path is therefore only valid inside its own
shadow root. The frame responder used to replay every sample against
`document` (defect D-1), which cannot find any of them. In the Infor LN
export, 68 of the 74 interactive elements sit inside shadow roots.

Samples now carry an `ElementRef`:

- `hostChain`: one full `ElementPath` per shadow host, document first, each
  resolved in its parent root through the normal `findElement` recovery;
- `path`: the element itself, inside the innermost root;
- `frameKey`;
- a version marker.

`replayElementRefs` walks the host chain, entering each root through
`shadowRootOf` (closed roots included), and verifies the element in the
innermost root. A chain that breaks reports `HOST_NOT_RESOLVED` with the hop
index and that host's selector. The application report counts these
(`crossStateEvidence.hostChainBroken`) and lists a few examples. A sample in
the pre-`ElementRef` shape (a bare `path`) is migrated to a document-rooted
ref and counted as `legacySamples`.

Each element is also graded across its hosts (`resolveInComposedTree`).
The outcome is the weakest of the element's own hop and each host's. So a
control that is unique only inside a one-element shadow root, behind a host
that can be found only by position, is reported `POSITIONAL_ONLY`, not
`DIRECT_SUCCESS`. Its `bestSelector` is the hops joined with ` >>> `, which
is diagnostic text, not one CSS selector. The cross-snapshot fingerprint
(`computeComposedFingerprint`) includes the hosts too (without their
accessible names, which are the text of everything they render), so
controls in sibling shadow roots are told apart by their hosts and their
slotted labels; identical ones form a fingerprint group.

## Performance budget (brief section 4.11)

Every frame's collection runs under `DEFAULT_COLLECTOR_BUDGET` (the
collector options override each limit):

| Limit | Default | What happens past it |
| --- | --- | --- |
| `maxTotalElements` | 50,000 | elements after it are not counted or analyzed |
| `maxShadowRoots` | 2,500 | further roots are not entered |
| `timeBudgetMs` | 6,000 | traversal and analysis stop; the result is returned partial |
| `sliceMs` | 16 | the collector yields to the page |

The LN top document, the largest measured page, has 3,788 elements and 251
roots, so the ceilings only stop a runaway page. The time budget sits below
the service worker's 8 s per-frame message timeout, so a slow frame returns
a labelled partial result instead of nothing. A partial result's reasons
are in `performance.partialReasons` and in `analysisCoverage.capReason`,
which already produces a finding. An element the budget never reached is
not counted as detached.

The clock is read between steps (one element's analysis, one root's query,
the overlay scan), so a slice can overrun `sliceMs` by at most one step.
`performance` reports per collection:

- `timings`: `ignoredRootsMs`, `classifyMs`, `analyzeMs`, `totalMs`;
- `longestSliceMs` and `longestStepMs`;
- `yields`, `limits` and `partialReasons`.

The audit result carries the slowest frame's figures plus `auditMs`, and
each frame inventory entry carries its own.

Measured on a 251-root LN-shaped page (nested 3 deep, a slot and a control
in each root):

- In Chromium 141 (end-to-end test), between runs: 60–99 ms per collection,
  longest slice 16.1–16.4 ms, longest step 3.4–5.8 ms, 3–6 yields. The
  three-round audit took about 2.3 s, most of it the fixed delays between
  rounds.
- In jsdom: a first `getComputedStyle` call costs about 120 ms in one
  step, so the unit test asserts the invariant (slice ≤ `sliceMs` +
  longest step) rather than a fixed number.

## DOM Readiness (DR1)

The DR1 score ([`dom-readiness-design.md`](dom-readiness-design.md)) runs
next to the legacy score, never in place of it. It is gated by the org
policy flag `domReadinessV2` ([`ORG_POLICY.md`](../security/ORG_POLICY.md)),
off by default.

- **Flag.** `runDomHealthAudit` and `runApplicationDomHealthAudit` take
  `domReadinessV2` and `readiness` options; browser-runtime itself reads no
  policy there. The tools (`run_dom_health_audit`,
  `run_application_dom_health_audit`) read `loadOrgPolicy()` and pass the
  options only when the flag is on; the DOM Health page reads it through
  `useDomReadinessV2()` (`apps/browser-extension/src/hooks`). Off: the
  options are not passed, the result has no `readiness` field and the page
  shows nothing of DR1. The legacy fields, and `scoreModel: "legacy-b10"`,
  are the same either way; a DR1 score (`scoreModel: "dr1"`) is never
  compared with a legacy one.
- **Frames.** Three frame messages carry DR1 (`frame-responder.ts`, built
  on `@apty/dom-snapshot`'s `readiness-frame.ts`): `dom-verify-capture`
  (records, the Baseline's and Configured's selections, a self replay,
  closed-shadow targets, navigation facts), `dom-verify-replay` (the stored
  selections replayed after a reload) and `dom-readiness-frame-facts` (hit
  tests, canvases, CSP meta). Element facts leave the frame as salted
  hashes; selections go only to the extension, as element paths already
  do, and the result passes `readinessForOutput` (element keys hashed) and
  `redactDomHealthOutput` before it reaches a model.
- **Run types.** Each state records the run types it was measured with
  (`initial`, `fresh-document`, …). A reload counts as `fresh-document` only
  when the frame's `performance.timeOrigin` changed and the navigation type
  is `navigate` or `reload`; otherwise it is `repeat` and gives no
  persistence evidence. Frames are matched across the reload by `frameKey`,
  never by a stale `frameId`.
- **Quick scan.** Without the SE's permission to reload the tab (the
  page's "Allow reload for a full check", which asks first, or the tools'
  `allowReload`, which goes through the risky-action approval), there is no
  fresh-document run: D1 is not measured and the result is a Quick scan
  with no grade.
- **Baseline and Configured.** Baseline is the 5.x defaults
  (`domConfigSchema()`), or the Baseline chosen in DOM Config (application
  type preset, imported tenant config, or the tenant config over the
  preset), which the readiness options show and can change; the result
  names it (`baselineSource`, `applicationType`);
  Configured is Baseline merged with DOM Config's proposal (the page's
  "Use DOM Config's proposal", shown only when DOM Config holds a report;
  the proposal is the export the SE would make). The page shows
  "Baseline N → Configured M".
- **Gates.** G1 (closed shadow root, read with
  `chrome.dom.openOrClosedShadowRoot`), G2 (unreachable frame; depends on
  the deployment mode, extension or injected), G3 (CSP blocks Apty's
  script, from the response headers and the meta policy), G4
  (canvas-drawn controls) and G5 (wrong-target selectors). A triggered
  gate makes the grade Blocked; the page lists the gates before the
  dimensions.
- **Provisional calibration.** The weights and thresholds are designed or
  fitted on the synthetic corpus (`calibration: { source: "synthetic",
  corpusVersion }` in every result), so the page labels the score
  "Provisional: calibrated on fixtures" until the pilot
  ([`dom-readiness-pilot.md`](dom-readiness-pilot.md)) verifies them.
- **Counters.** Every result carries per-state counters (elements walked,
  selector computations, configs checked) and wall-clock timings, which
  are reported only. `dom-readiness/speed-counters.test.ts` fails when a
  counter on its five-state fixture rises more than 25 % over the
  committed `speed-counters.baseline.json` (regenerate with
  `UPDATE_SPEED_COUNTERS=1`); the wall-clock time is printed, never
  asserted.

## End-to-end coverage

`tooling/e2e/dom-health-apps-suite.mjs` (run by the three
`dom-health-apps-*.e2e.test.mjs` files) runs the real audit through the
side panel and agent loop, with a scripted model, on stand-ins of six
application shapes built from the measured values:

- deep shadow DOM: controls three roots down, resolved with
  `shadowDepth: 3`;
- the 251-root page, inside the budget;
- a legacy frameset with `GlobalNav` / `GlobalWrapper` / `Status` frames:
  navigation and status are chrome, the application frame is scored;
- a cross-origin portal: the app frame is keyed `LN` by `data-osp-id`
  across origins, the shell is chrome, and no tenant id reaches the result;
- a pushState SPA traversed URL-first;
- a click-only application traversed click-first, with every restoration
  by click replay succeeding;
- a page with a Pendo badge and a chat launcher: both are left out and
  counted, along with the Agent's own UI.

`dom-health-apps-readiness.e2e.test.mjs` runs DR1 on the DOM Health page
with `domReadinessV2` set through the E2E policy build, on the corpus's
closed-shadow CRM: a Quick scan without a reload (no grade), a confirmed
reload (fresh document, numeric Baseline, G1, six dimensions), and nothing
of DR1 with the flag off.

`dom-health-routing.e2e.test.mjs` covers:

- page-script `pushState` counting;
- the route probe;
- a shadow root attached 200 ms into a stability wait.

## Known limitations (honest, not hidden)

- **No live tenant has been audited.** The Infor LN and athenaOne evidence
  comes from exported DOMs, redacted into fixtures and measured in jsdom.
  The end-to-end tests run in Chromium on stand-ins of those application
  shapes. Not verified on a real tenant:
  - how Chrome reports a `javascript:` frame's URL;
  - whether athenaOne's selected items use `fe_is-selected` /
    `fe_is-active`;
  - whether Pendo ever renders in a frame;
  - how the route probe reads on LN and athenaOne.

  The developer route probe (Settings → Troubleshooting → Developer tools)
  exists to gather that evidence on the next tenant, and "Export validation
  bundle" packages it (B2); the protocol is
  [`real-tenant-validation.md`](real-tenant-validation.md).
- **Thresholds marked "unverified" in the code** were not tuned against a
  live application:
  - the seed link count for click-first;
  - the same-URL share;
  - the unreadable-frame and structure-only confidence caps;
  - the free-text cut-off for `data-*` values;
  - the collector budget.

  They are listed in one registry,
  `packages/browser-runtime/src/apty/dom-health-thresholds.ts`, each
  flagged unverified or not. Developer tools can override them
  (`domHealthThresholdOverrides`) while bundles are collected; defaults are
  unchanged, out-of-range values are rejected, and every override in effect
  is listed in the result and the bundle.
- **Restoration resets to the seed URL for any click path**, even when only
  the last hop needs replaying. `history.back()` is not used, because a
  same-URL click need not push a history entry.
- **State identity can merge or split screens.** Two screens with the same
  frame, URL template, navigation trail and heading are one state. Two
  records of one screen whose headings are personal names are two states,
  because a name has no identifying shape to mask.
- **`waitForDomStable` watches the top frame and its shadow trees,
  including roots attached during the wait, and child frames only while
  they are still loading**, then for at most three quiet windows. An SPA
  re-render inside an already-loaded child frame is not waited on.
- **Closed shadow DOM is reached through `chrome.dom.openOrClosedShadowRoot`**
  (content scripts only). In the jsdom unit tests only open roots are
  traversed.
- **Frames Chrome never lets extensions script** (`chrome-error://`, the PDF
  viewer, the Web Store) report a per-frame failure, counted in
  `frameAccessibility` and in the confidence caps.
- **Personal data is masked only by shape, and by page-marked private
  containers.** A name in an `aria-label` outside such a container is kept
  in element reports. Exit redaction masks identifier-shaped runs and
  secrets but cannot recognise a name.
- **Not attempted:** Studio configuration import (`desConfig` is the
  adapter boundary), and `checkContainersScore` wiring into per-round
  resolution (see `des-engine.md`).
