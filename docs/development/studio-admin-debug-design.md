# Studio and Admin debugging: target design

Status: **Proposed** (18 Dec 2026). The implementation prompt is
[`docs/tasks/deep-debug/IMPLEMENTATION-PROMPT.md`](../tasks/deep-debug/IMPLEMENTATION-PROMPT.md).
Companion of [`deep-debug-design.md`](deep-debug-design.md), which covers
the customer page. This document covers what happens before the page:
Studio capturing an element, saving and publishing, the Admin
configuration the player reads, and the analytics path back to Insights.

It proposes one change to a confirmed principle of
[`se-flow-design.md`](se-flow-design.md#2-principles): "no admin, Studio or
authenticated API is called". Path 2 below reads the Admin API with the
user's own, already open Admin session, GET only. It is off until the owner
accepts decision D-SA1 (§12) and IT sets `adminSessionRead` (§10); without
it, paths 1 and 3 still work. The proposed revision is recorded in
[`se-flow-design.md` §12](se-flow-design.md#12-decisions).

**Depends on PR #152** for the rows it marks "PR #152"; this design PR
merges after it.

Version names follow this repository: **5.x** is apty-dap, **4.x** is
apty-assist. Both are read only. Apty claims cite `repo:path:line` at
apty-dap `719b998a` (paths under `packages/`) and apty-assist `149cfc0`
(paths from the repo root). The 4.x selector engine lives in
`@apty/extension-core`, which is not in the repo (decision O-3); claims
about it are marked **[port]** when they come from the 5.x port. Agent
paths are at `009ff8b`; `BR` = `packages/browser-runtime/src/apty`.

## 1. Why

Of the about 360 relevant tickets in the Jira sweep (CS and APTY, Jun 2023
to Dec 2026), **66 are about Studio and 85 about Admin**. A further dozen
publish and "not republished" tickets sit in the restricted-page and widget
categories.

| Pattern | Tickets | Count | What engineers did | Could a browser decide it? |
|---|---|---|---|---|
| Picker fails in framesets, iframes, cross-origin frames until refresh | CS-3010, CS-3131, CS-3121, CS-2244 | 4 | Frame tree, content-script presence, rebuild | Yes |
| Selector generator picks `nth-child` despite ids; dynamic ids; wrong active tab | CS-2988, CS-2987, CS-2985, CS-2986, CS-2984, CS-2989, CS-2836 | 7 | Compare generator config with element attributes | Yes |
| Element unpickable, "not visible", highlight behind dropdown, slow selection | CS-2560, CS-3022, CS-3059, CS-3027, CS-2999, CS-3046, CS-3118, CS-3123, CS-3155, CS-3030, CS-2974 | 11 | Visibility and z-index by hand | Yes |
| Studio disconnects or freezes, no logs | CS-3089, CS-2942, CS-2941, CS-2943 (feature requests CS-3127, APTY-5681) | 4 | Nothing available | Only with Studio's help |
| Crashes and hangs | CS-3014, CS-2826, CS-2808 and 11 more | 14 | Console and memory | Partly |
| Save or publish fails, XPath reverts | CS-3088, CS-2924, CS-2911, CS-2659, CS-2833 and 8 more | 13 | Save payload and response | Yes with the right access |
| Wrong default URL, wrong tenant flags, tenant switch, Admin close blocks Studio | CS-2897, CS-2057, CS-2848, CS-2506, CS-3079, CS-3128, APTY-6089 and 3 more | 10 | Studio storage, flags | Partly |
| Host CSS overrides the toolbar; focus traps | CS-2930, CS-2786, CS-2800, CS-3069 | 4 | Computed styles | Yes |
| Published but not shown: field missing in `app-data.json`, not republished, inactive segment written back | APTY-6061, CS-3140, CS-3130, CS-3165, APTY-3690 | 5+ | Compare CDN JSON with Admin | Yes |
| Migration gaps 4.x → 5.x | CS-3166, CS-3146, CS-2887, CS-2886 and 6 more | 10 | Export vs DB vs CDN | Partly |
| Feature flags; another tenant's URLs | CS-2912, CS-2907, CS-2868, CS-2702 | 4 | `feature-flag.json`, app config | Yes |
| Translation editors and publish | CS-2635, APTY-5939, APTY-6039, APTY-5854, CS-2198 and 4 more | 9 | Locale JSON per item | Partly |
| Publish page blank, slow loads, locked keys | CS-3020, CS-2788, CS-2565, CS-2781 and 2 more | 6 | Network timings, server | Timings only |
| Analytics delays and gaps | CS-3110, CS-3100, CS-3053 and 15 more | 18 | Server queries | Mostly no |
| Tenants, users, RBAC, SSO, import and export | CS-3144, CS-3163, CS-3164 and 26 more | 29 | Keycloak, IdP, server logs | No |

Two conclusions:

1. **About half of the Studio and Admin tickets have deciding evidence a
   browser can read**: the frame tree, the element, the generator
   configuration, the CDN files, and Admin's own GET responses. The Agent
   reads none of them for Studio or Admin today
   (`BR/studio-diagnostics.ts:1-22`: "not implemented, requires Apty-side
   integration"; `BR/probes/apty-clients.ts:27` skips any extension named
   *studio*).
2. **The other half is server-side** (analytics storage, identity, imports,
   query performance). The Agent must say so plainly and route it, never
   guess.

## 2. What the SE experiences

- **On the customer page with Studio open:** "Studio is not bound to this
  tab: the tab URL (`acme.my.salesforce.com/lightning/o/Case/:id`) matches
  no environment URL of application 'Service Cloud'. The environments are
  `*.lightning.force.com/*` (Production) and `*.sandbox.my.salesforce.com/*`
  (UAT)."
- **Picking an element (5.x):** "The element is inside frame 2, a `blob:`
  frame. Studio's frame script does not run in `blob:` frames, so it cannot
  be picked there."
- **Picker highlights but clicks do nothing (5.x):** "The page console has
  `Press claimant threw`. The application's `ignoreSelectorIdFunction`
  throws on this page (`TypeError: id.match is not a function`), and after
  one throw the picker ignores every press until the page is reloaded. Fix
  the function in DOM configuration, then reload."
- **Studio green, player fails (4.x):** "Step 4 is selected by CSS
  (type 3). Studio checks it with the first jQuery match, which is the
  visible button in frame 2. The player scores candidates and routes by
  `iFramePath` `iframe#main`, where the same selector matches a hidden
  copy. Use a selector unique in `iframe#main`."
- **Published but not showing:** a hop-by-hop row list from draft to the
  page, ending at the first hop that failed: "Published to UAT at 10:42. The
  CDN `workflow.json` for UAT has version 7, but `content-config.json` still
  stamps 10:05, so the player keeps the cached file. Republish, or ask Apty
  to check the content-config update (server)."
- **Analytics not showing (5.x):** "The player sent 4 workflow events from
  this tab and the ingest answered 200 with 0 failed records. Storage and
  Insights are server-side from here (ANL-07)." The Admin flags
  `disable*AnalyticsReporting` are shown as info only: player 5.x at
  `719b998a` ignores them (§7.4).
- **Config audit:** with an Admin tab open, the page diagnosis gains an
  "authored" column: "The restriction pattern `/login` was added in Admin
  at 09:12 by a Studio user and published at 09:15."

## 3. What the Agent can and cannot observe

Chrome MV3 puts walls between extensions. The design never tries to climb
them.

| Wall | Effect | Source |
|---|---|---|
| `chrome.debugger.attach` to another extension's `chrome-extension://` page fails | The 5.x Studio popup (`studio-popup.html`) cannot be inspected; its console ("Failed to start picker:") is unreadable | `BR/external-messaging.ts:6-13`; `BR/extension-network-inspector.ts:13-24` |
| One extension cannot read another's `chrome.storage` | Studio's token, context, connected tab and last selection (`libs/shared/ipc-protocols/src/storage-keys.ts:6-13`) are unreadable | Chrome |
| Other extensions' service-worker and page requests are hidden from `webRequest` | 5.x Studio save and publish calls, and the 5.x player's CDN and analytics calls in extension mode, are invisible | Chrome |
| Cross-extension messages need the receiver's allowlist | 5.x Studio's `externally_connectable` lists web `matches` only, no `ids` (`apps/studio-extension/wxt.config.ts:142-144`); 4.x `editor-extension/src/manifest.json` likewise | Chrome |
| Another extension's console | Only lines its content scripts print into the page reach the Agent | Chrome |

What the Agent **can** see:

| Signal | 5.x | 4.x | Permission |
|---|---|---|---|
| Studio installed, enabled, version | `chrome.management` (name "Apty Studio") | editor-extension | optional `management` |
| Studio popup window open | `chrome.tabs.query` for `chrome-extension://<id>/studio-popup.html` | `editor-ui` popup at `studioURL`, a normal web page | `tabs` |
| Studio active on the page | `<apty-studio-extension>` with an open shadow root (`main-content-script/define-main-content-script.tsx:22-30`) | `letznav-app-editor` | content script |
| Studio content-script logs | Printed to the host page console by the shared logger (`Pick failed`, `Press claimant threw`) | `letzConsole`, development builds only | debugger on the customer tab, with consent |
| Studio id and version as Admin sees them | Admin origin `localStorage`: `apty_studio_extension_id`, `apty_studio_ext:<id>` (`apps/studio-extension/src/external-content-script/index.ts:17-18`) | `STUDIO_EXTENSION_ID_KEY` on `studio.<env>.apty.io` | content script on Admin |
| Studio's bound tab and version check | Admin page's own channel: `ping`, `getVersion`, `getConnectedTabId` only (`libs/shared/ipc-protocols/src/studio-ipc-protocol.ts:653,657,695`) | — | MAIN world on Admin |
| 4.x Studio API traffic and console | — | `editor-ui` is an https page: debugger attach works | debugger, with consent |
| Admin's own API responses | Network domain on the Admin tab | same | debugger, with consent |
| Published files | CDN, unauthenticated | CDN | host permission |

## 4. Three access paths

### 4.1 Path 1: page-side signals (no credentials)

Everything in §3 that needs no token: the management list, tabs, DOM
markers, page console lines, Admin's `localStorage` keys, the published CDN
files (already read by the replay, `BR/replay/catalogue.ts`), and Admin's
`env.json`, which is public (`apps/admin/src/services/config.service.ts:7-30`)
and gives the content, core and analytics hosts, including on-prem ones.
This path is always on.

### 4.2 Path 2: the user's open Admin session (GET only)

The core API accepts only a Keycloak user token on configuration routes.
The route auth modes are defined in
`libs/shared/contracts/src/access-control/route-access-rule.ts:78-88`; only
asset downloads opt into `KEYCLOAK_OR_OPEN_API`
(`libs/shared/contracts/src/dap/asset-downloads/asset-downloads.contract.ts:21`)
and SCIM into `OPEN_API` (`libs/shared/contracts/src/scim/scim.contract.ts:29`).
There are two ways to read with the user's session, both tied to an
**already open Admin tab**.

**What each way can supply.** 5.x Admin has no page for web workflows,
segments, rules, application scripts or publish state: those are authored
and published in the Studio popup (`apps/admin/src/routes.ts:5-90` lists
dashboard, overview, insights, mobile studio, settings, application
settings, application management and user management). Passive capture
therefore sees only what Admin's own pages load.

| Data | Endpoint (core `…/api/v1/dap`) | Admin page that loads it | Source |
|---|---|---|---|
| Application, environments and URL patterns, restriction patterns, `elementSelectionOptions`, widget and DOM config, shadow flag, `workflowWaitTime`, analytics flags | `GET /tenant/:t/application/:a` | Application settings | Passive, or borrowed GET |
| Locales | `GET …/application-locale` | Application settings › Languages | Passive, or borrowed GET |
| Audit trail | `GET /tenant/:t/audit-event` (`libs/shared/contracts/src/dap/audit/audit.contract.ts:17-55`) | Settings › Audit trail | Passive, or borrowed GET |
| Insights | analytics-service GET routes | Insights | Passive, or borrowed GET |
| Workflow draft and version history | `GET …/workflow/:sourceId`, versions | none (Studio) | **Borrowed GET only** |
| Publish state per environment | `GET …/publish/content` (`libs/shared/contracts/src/dap/publish/publish.schema.ts:154-191`) | none (Studio) | **Borrowed GET only** |
| Segments | `GET …/segment` (`dap/segment/segment.contract.ts:16-90`) | none (Studio) | **Borrowed GET only** |
| Rules | `GET …/rule` (`dap/rule/rule.contract.ts:15-80`) | none (Studio) | **Borrowed GET only** |
| Application scripts and versions | `GET …/application-script/:executeOn`, `/versions` (`dap/application-script/application-script.contract.ts:35-101`) | none (Studio) | **Borrowed GET only** |

1. **Passive capture.** With the SE's consent the Agent attaches the
   debugger to the Admin tab and records the responses Admin itself
   requests, for an allowlist of GET paths, while the SE opens the
   relevant Admin pages. Nothing is replayed. `Authorization`, `Cookie` and
   `Set-Cookie` headers are dropped before anything is stored. The Agent
   reuses its capture session (`BR/network-capture-session.ts`,
   `packages/browser-runtime/src/automation/debugger-manager.ts`). Cost:
   Chrome shows its "is debugging this browser" bar while attached.
2. **Borrowed token.** The Agent runs a GET from the Admin tab's MAIN
   world, so the request has Admin's origin and token. Each call is one
   entry of a fixed allowlist (the table above), with the case's tenant and
   application filled in. It runs after the SE's consent for that case and
   is the only way to read Studio-authored entities.
   - **5.x token.** Read `access_token` only, from Admin's live
     `AUTH_STORE` (`apps/admin/src/state/app.store.ts:109-128`); fall back
     to the `access_token` field of the `oidc-client-ts` user entry in
     `sessionStorage` (`oidc.user:<authority>:apty-dap`; the storage is the
     library default, to verify in a browser,
     `apps/admin/src/auth/oidc-config.ts:18-40`). That entry also holds
     `refresh_token` and `id_token`: the injected function parses the entry
     inside the page and returns nothing but the request's parsed result;
     neither the entry nor any other field is copied, kept or returned.
   - **4.x token.** `localStorage` `apty_assist_token_token`, read the same
     way.
   - The token is re-read for every request and never leaves the Admin
     tab's MAIN world: the request runs there and only the parsed,
     summarised body comes back.

Reusing Admin's token is the same Keycloak session (same `sid`), which the
single-session check accepts. **Starting a new login is never done**: with
`AUTH_SINGLE_SESSION_ENABLED`, the newest `auth_time` wins and the user's
Admin and Studio are signed out (`libs/server/core/src/auth/user-session.service.ts:39-80`).

Without an open Admin tab, path 2 is unavailable and the row says "Open
Admin for application X in this window to let the Agent read its settings".

### 4.3 Path 3: the Studio debug contract

Studio's own state (the popup's errors, its bound tab, the last pick, the
last save and publish result) is only reachable if Studio answers. The
contract extends [`STUDIO.md`](../integrations/apty/STUDIO.md):

1. Studio adds the Agent's ids to `externally_connectable.ids`, keeping its
   web `matches`.
2. Studio answers, from its service worker, only `apty-debug-agent:*`
   messages from an allowlisted `sender.id`:

| Message | Answer (all redacted by Studio) |
|---|---|
| `get-service-worker-status`, `get-service-worker-logs` | As in STUDIO.md today |
| `get-studio-status` | `{ version, popupOpen, connectedTabId, tenantId, applicationId, environmentId, environmentMatched: boolean }` |
| `get-last-pick` | `{ at, result: "ok" \| "failed", error?, identificationType, selector: { css, xpath, jquery, customScript? }, iframesPath[], shadowRootSelectors[], screenToken?, framePathAtPick, pickedHost: boolean }` |
| `get-last-operations` | Last 20 save and publish calls: `{ at, kind, contentId, environmentId?, status, skipReasons[], validationErrors[] }`, no bodies |
| `get-popup-errors` | Ring buffer of popup errors ("Failed to start picker:", preview errors), at most 200 |
| `get-picker-state` | `{ active, pressInFlight: boolean, captureMultiple, lastPressError? }` |

3. Studio never answers with the token, the context's `accessToken`, user
   names or content bodies. State-changing verbs on Studio's existing
   channel (`updateAccessToken`, `signOut`, `openHostApplicationWithContext`,
   `closePopup`) stay unreachable by the Agent.

The 4.x Studio needs no contract for its API: `editor-ui` is a web page the
debugger can read. The same contract is welcome for its extension's picker
state.

## 5. Security rules

These are hard rules. A build step that breaks one fails review.

1. **Never start a Keycloak login, silent renew, token refresh or token
   exchange.** Single-session enforcement would sign the user out. Use only
   the token of an open Admin tab, or passive capture.
2. **GET only.** The Agent sends no POST, PUT, PATCH or DELETE to core,
   analytics or 4.x `/assist/api`. Allowlisted paths are in code, with a
   test that every entry is a GET. Any write would also appear in the
   audit trail as source API
   (`libs/server/core/src/entity-audit/audit-context.interceptor.ts:16-38`).
3. **Studio verbs: three, in code.** From Admin's MAIN world the Agent
   speaks to Studio as Admin. Only `ping`, `getVersion` and
   `getConnectedTabId` may be sent; the list is a frozen constant, and a
   test asserts that no other verb name appears in any message the Agent
   builds for Studio.
4. **Tokens in memory only, `access_token` only.** Read inside the Admin
   tab for each request, never persisted, never in logs, rows, case
   exports, prompts, `chrome.storage` or the model. `refresh_token` and
   `id_token` are never read out of the page. Redaction covers
   `Authorization`, `Cookie`, `Set-Cookie`, `oidc.user:*`, `apty.oidc.*`
   and any `*token*` key in storage dumps and captures
   (`packages/browser-runtime/src/runtime/redaction-mode.ts`). Tests
   assert that no row, log or export contains a token-shaped value.
5. **Tenant-scoped.** Requests use only the tenant and application of the
   case (from the customer page's Apty context). If the Admin tab shows
   another tenant, the Agent refuses. No enumeration of tenants, even for
   platform users.
6. **Consent for every debugger attach and every borrowed GET.** Attaching
   to the Admin tab, the 4.x `editor-ui` page **or the customer tab** (for
   Studio console lines, STU-08, or the ingest request, ANL-04) each needs
   the SE's click in that case, and the debugger is detached when the case
   ends.
7. **Leave the customer page as found.** Raising the player's log level
   (D-SA5) writes `apty_player_log_level` to the customer page's
   `localStorage`. It needs consent; the Agent first records a marker (tab,
   origin, previous value) in its own session storage, restores the value
   at case end, on the tab's `pagehide`, and at the next Agent start if a
   marker remains; and it skips the raise when the page's mutation rate is
   high (above 200/s, PRF-03), because per-mutation DEBUG logging can freeze
   the page (CS-2934, CS-3138).
8. **PII summarised.** User lists, analytics rows and `users/<id>.json` are
   reduced to counts, ids hashed, before rows or the model see them. URLs
   are masked as in [`deep-debug-design.md` §4.3](deep-debug-design.md#43-data-the-probes-add-and-what-is-kept).
9. **No CORS bypass.** The 4.x custom-header bypass
   (`server/src/middlewares/cors.ts:17-23`) is never used.
10. **Hosts from configuration.** Hosts come from Admin's `env.json` or the
    page's Apty config, never hard-coded `*.apty.ai`, so on-prem works and
    nothing else is contacted.
11. **Stop on 401.** The row says "Admin session ended; reload Admin". The
    Agent does not retry.
12. **No Client dependency by default.** Rows that need the Apty Client's
    contract (ANL-04 in extension mode) run only when `aptyClientRecord`
    is `optional`, per [`se-flow-design.md` §2](se-flow-design.md#2-principles).

## 6. Architecture

```
@apty/agent-core      pure
  apty/studio                 Studio state model, environment URL matcher, pick verdicts (new)
  apty/capture                Studio-vs-player engine comparison, DOM-config lint (new)
  apty/admin                  allowlisted GET paths with source (passive/borrowed), response schemas, authored-vs-published diff (new)
  apty/publish                hop model and verdicts for the publish pipeline (new)
  apty/analytics              flags, event kinds, ingest verdicts, per version (new)
  apty/migration              4.x export vs 5.x published field map (new)

@apty/browser-runtime  Chrome
  apty/studio/
    studio-presence.ts        management + tabs + DOM markers (new)
    studio-frames.ts          frames Studio's scripts cannot enter, per version (new)
    studio-peer.ts            contract client (extends peers.ts, studio-diagnostics.ts)
    studio-admin-channel.ts   ping / getVersion / getConnectedTabId only (new)
  apty/capture/
    capture-replay.ts         runs Studio's check and the player's lookup for one stored step, per frame (new)
    dom-config-lint.ts        deserialises tenant selector functions in a sandbox (new)
  apty/admin/
    admin-tab.ts              finds an open Admin tab for the case's tenant/app (new)
    admin-capture.ts          passive capture of allowlisted GETs (new)
    admin-read.ts             borrowed-token GET from the Admin tab's MAIN world (new)
  apty/diagnosis/
    studio-*.ts               STU-* rows (new)
    capture-*.ts              CAP5-*, CAP4-* rows (new)
    publish-pipeline.ts       PUB-* rows (new; LD5-C-5 stays)
    analytics-path.ts         ANL-* rows (new)
    admin-audit.ts            ADM-*, MIG-* rows (new)
```

```mermaid
flowchart LR
  subgraph Browser["SE's browser"]
    CT[Customer tab<br/>player, Studio overlay]
    AT[Admin tab<br/>user's session]
    SP[Studio popup<br/>extension origin]
    AG[Agent<br/>side panel + SW]
  end
  CDN[(CDN<br/>published files)]
  API[(Core / analytics API)]

  AG -- probes, frames, console (consent) --> CT
  AG -- localStorage, 3 Studio verbs,<br/>allowlisted GET, passive capture --> AT
  AG -. contract, only if Studio allowlists .-> SP
  AG -- GET, no cookies --> CDN
  AT -- user's own requests --> API
  SP -. invisible to the Agent .-> API
```

## 7. Components and rules

### 7.1 Studio (STU)

| Rule | Decides | Signal | Path |
|---|---|---|---|
| STU-01 | Studio installed, enabled, version | `chrome.management` | 1 |
| STU-02 | Admin sees Studio as missing or below 5.2.0 | Admin `localStorage`, `getVersion` (`apps/admin/src/launch-studio-extension/studio-extension-version.ts:3-14`) | 1 |
| STU-03 | Studio is bound to this tab, or to another | Popup window, `getConnectedTabId`, overlay present | 1 (3 for certainty) |
| STU-04 | Tab URL matches an environment URL of the selected application (`apps/studio-extension/src/studio-popup/api-service/application.service.ts:57-80`) | Environments from Admin (path 2), else published `app-urls.json` (path 1, published environments only) | 1, 2 |
| STU-05 | Studio's scripts can enter the frame holding the element. 5.x: not `blob:`, `data:`, `javascript:` or `filesystem:` (no `match_origin_as_fallback`, `wxt.config.ts:108-141`), not `<object>`/`<embed>`, not in a closed shadow root. 4.x: not about:blank or src-less (no `match_about_blank`, `editor-extension/src/manifest.json:35`; only the whole iframe can be picked), not an `apty-ignore-element` frame | Agent frame tree | 1 |
| STU-06 | The captured selection re-resolves here (css, xpath, jquery, custom script, frame path, shadow roots, screen token; `apps/studio-extension/src/common/element-identification/picked-element.helper.ts:43-89`) | Last pick (3), or the stored step from the CDN or borrowed GET | 1, 2, 3 |
| STU-07 | Generator configuration explains the selector: attribute priority, ignore functions, `frameSelectorTagOnly`, container threshold 75, ids with 2+ digits ignored (CS-2988, CS-2987, CS-2985) | Application `elementSelectionOptions` vs element attributes | 1 (published), 2 |
| STU-08 | Known Studio lines in the page console: 5.x `Pick failed`, `Press claimant threw`, `Held press work failed`, `Failed injecting the studio window script:`, `Failed to capture screenshot:`; debug-level `Failed to read the picker state from the top frame` and `Cannot start studio extension main content script: not an active application` | Console of the customer tab | 1 (debugger, consent) |
| STU-10 | Host CSS or z-index hides Studio's overlay (CS-3155, CS-2930) | Computed styles of `<apty-studio-extension>` / `letznav-app-editor` | 1 |
| STU-11 | 4.x Studio save or publish error, with status and message (CS-3088, CS-2659) | `editor-ui` network | 2 (debugger, consent) |
| STU-12 | Studio holds a stale environment, tenant or flag file (CS-2897, CS-2057, CS-2848) | `get-studio-status` vs the page's context | 3 |

STU-09 of the earlier draft is replaced by the CAP families below.

### 7.2 Element capture (CAP)

Capture is where most "Studio says green, the player fails" tickets start.
Each rule compares what Studio did at capture (or checks now) with what the
player does at playback. `capture-replay.ts` runs, for one stored step and
in every frame, both Studio's check and the player's lookup, and reports
the first difference. The research is in the capture notes for 5.x
(`apps/studio-extension/src/services/picker.service.ts`,
`libs/client/element-identification/src`) and 4.x
(`editor-extension/src/app/services/picker.service.ts`).
What is built so far, and how the ticket catalogue maps onto it, is in
§7.7.

**5.x (CAP5).**

| Rule | Decides | Evidence | Tickets | Class |
|---|---|---|---|---|
| CAP5-01 | Picker locked: a tenant selector function (`ignoreSelector*Function`, `partialSelectorsFunction`) or a rule-tree `contains`/`regex` value throws inside `selectElement`; the throw escapes `claimPress` after `pressInFlight` is set (`picker.service.ts:188-200`), so every later press is ignored until reload | `Press claimant threw` (`libs/client/utilities/src/dom/press-hold.service.ts:193`), not `Pick failed`; DOM-config lint reproduces the throw | — (latent, from code) | Decided with the lint and the log; inferred with one |
| CAP5-02 | Pick made before the parent pushed frame metadata, so `iframesPath` is `[]` and the step plays only in the top page (`apps/studio-extension/src/common/messaging/iframe-handle-registry.ts:34-38`) | Stored `iframesPath` empty; element exists only in a frame | CS-3131 | Decided |
| CAP5-03 | Shadow element stored by XPath (XPath is `''` inside shadow DOM), or XPath mode dropped `shadowRoots` and `screenToken`, or CSS mode dropped `screenToken` | Identification type and fields | APTY-5270, APTY-4579 | Decided |
| CAP5-04 | Element inside a closed shadow root: only the host can be captured; SEL-16 on the page | shadow-map | — | Decided |
| CAP5-05 | jQuery "Text Selection" is text-only `:contains`, and the page language differs from the capture | Selector, page language (LNG-03) | CS-2618 (4.x analogue) | Decided |
| CAP5-06 | Accepted as unique because only one match was rendered; at playback the hidden copy wins (overflow menus, window width) | Total vs rendered matches, under scope root and document | CS-2986 | Decided |
| CAP5-07 | Studio's "Not visible" is not the player's rule: which check failed (CSS `checkVisibility`, opacity, off-viewport, `pointer-events:none`, occlusion and the occluder); the player uses `isElementRendered`, which ignores opacity | Element checks | CS-3027, CS-2999, CS-3059 | Decided |
| CAP5-08 | Capture-multiple holds the host click for the Studio ack, up to the 10 s IPC timeout | Host lag during capture, popup open, capture-multiple on (contract) | CS-3014, CS-3046 | Inferred; decided with `get-picker-state` |
| CAP5-09 | Studio's top frame stopped retrying after about 2.5 s on a slow SPA, so the picker never started (needs a navigation or popup event) | Popup open, `<apty-studio-extension>` absent, URL reached the application after load | CS-3004 | Inferred |
| CAP5-10 | Frame selector drift: `iframesPath[i]` no longer matches exactly one rendered frame (session ids in `id` or `src`); suggest `frameSelectorTagOnly` or partial selectors | Frame matches per level | CS-2921, CS-2881 | Decided |
| CAP5-11 | `screenTokenFunction` now returns a different token from the stored one, or was removed after capture | Evaluate the function in the sandbox of deep-debug §6.5 | — | Decided when the function is pure |
| CAP5-12 | Cross-origin frame not handshaken with Studio: Studio's highlight never enters it until refresh | Frame cross-origin, loaded, no Studio overlay events | CS-3121, CS-3010 | Inferred |
| CAP5-13 | Custom-script identification: stored with `iframePath: []` and broadcast to every frame; the first frame that finds an element wins in Studio, the player may differ | Script dry run per frame (deep-debug SCR-27) | APTY-4581 | Decided with consent |

**4.x (CAP4).**

| Rule | Decides | Evidence | Tickets | Class |
|---|---|---|---|---|
| CAP4-01 | Frame Studio cannot enter: about:blank or src-less frame (no `match_about_blank`), so only the whole `<iframe>` is picked; `iframe[src]` itself, canvas, `object` and `head` are never pickable (`editor-extension/src/app/services/selector.ts:22-23,154-193`) | Frame tree, target tag | CS-1603 | Decided |
| CAP4-02 | SVG is never pickable: `ignoreSVG: true` is hard-set (`editor-extension/src/app/services/selector.service.ts:26`), so the nearest non-SVG ancestor is picked | Target inside `<svg>` | CS-2560 | Decided |
| CAP4-03 | Element vanishes on mousedown or blur (hover menus, auto-closing dropdowns): the picker cancels mousedown; use **Ctrl+Q** to pick the hovered element (`editor-extension/src/app/services/picker.service.ts:461-470`) | Element removed or hidden on pointer events (event-trace) | CS-3155 (5.x analogue), CS-1603 | Advice, info |
| CAP4-04 | Type 3 (CSS): Studio checks `$(CSS)[0]` (`editor-extension/src/app/helpers/additional-control.helpers.ts:89-91`) and routes by any frame that matched; the player scores candidates with `getIdentifiedElement` and routes by the stored `iFramePath`. Different element or frame | Both run per frame; match counts | CS-2881, CS-1848 | Decided for the Studio side and the routing; the player's scoring is inferred until O-3 |
| CAP4-05 | `iFramePath` is comma-joined then split on `,`: an `attachIn` containing a comma breaks routing; the value is the last frame's reply and goes stale when no frame matched at edit time | Stored value; frames that match now | CS-2881 | Decided |
| CAP4-06 | Re-picking overwrote manual CSS and XPath (`editor-ui/src/app/components/step-view/step-view.component.ts:341-342`) | Version history (borrowed GET) shows CSS changed at a re-pick | CS-2833 | Decided with path 2; else info |
| CAP4-07 | `customConfig` selector functions fail to deserialize, so **all** custom config is dropped silently (`editor-extension/src/app/helpers/selector-options.helpers.ts:29-31`; the log is `letzConsole`, development builds only) | DOM-config lint re-runs the deserialize | CS-2988, CS-3022 | Decided |
| CAP4-08 | Static shadow DOM: shadow hosts were hooked before config arrived and no later mutation re-hooked them, so the host is picked instead (`picker.service.ts:81`) | Open shadow hosts without `apty-observer-added` while the flag is on | CS-3062 | Inferred |
| CAP4-09 | `isShadowDOMSupportEnabled` off and the element is in an open shadow root: the host is picked | Flag, shadow-map | CS-2135, CS-1722 | Decided |
| CAP4-10 | XPath is empty for shadow elements, so the new workflow experience blocks the save with "XPath Required for N Step(s)" | Step type, `shadowRoots` | CS-2911, CS-2924 | Decided |
| CAP4-11 | Frame `attachIn` uses `nth-child` or a dynamic id/`src` | Frame selector parts | CS-1950 | Decided |

### 7.3 Publish pipeline (PUB)

| Rule | Hop | Decides | Source |
|---|---|---|---|
| PUB-01 | Draft | Draft exists, updated, by whom (`GET /workflow/:sourceId`, version history) | Borrowed GET |
| PUB-02 | Publish state | Per environment `PUBLISH` / `NOT_PUBLISH` / `OUT_OF_SYNC`, version and time (`GET /publish/content`) | Borrowed GET |
| PUB-03 | Publish request | Last publish skipped the item, with the reason (`ATTACHED_TO_LAUNCHER`, `NOT_THE_DRAFT`, `DEPENDENCIES_NOT_PUBLISHED`, `NO_STEPS` and the others, `publish.schema.ts:72-83`) | Studio contract (`get-last-operations`); the audit trail shows the publish but not skips |
| PUB-04 | S3 file | The CDN file for the environment holds the item at the published version | Path 1 |
| PUB-05 | Timestamp | `content-config.json` stamp for that file ≥ publish time; an older stamp means the update was lost (errors are logged and swallowed, `libs/server/core/src/content-config/content-config.service.ts:57,80`) | Path 1; publish time from PUB-02 or the audit trail |
| PUB-06 | CDN freshness | The file at the stamped URL equals the file at `?timestamp=now` | Path 1 |
| PUB-07 | Player | The page resolved the same application and environment the item was published to | Path 1 |
| PUB-08 | Drops | The player drops the item or the whole file (existing SCH-* and schema-mirror rows) | Path 1 |
| PUB-09 | Translations | Each enabled locale's text in the published item: blank, filled with English, or missing (CS-2635, APTY-5854, CS-2198, APTY-6039); a locale field that fails the client schema drops the item (APTY-5939 ZodError on republish) | Path 1; authored text by borrowed GET |
| PUB-4X-01 | 4.x lock | "Someone is editing tools currently" in the publish response (`server/src/helpers/publishing.helpers.ts:207`) | Debugger on Admin, consent |
| PUB-4X-02 | 4.x form | A step's `formId` is missing from the published `form.json` for the environment, so the form is not connected (CS-3108) | Path 1 |

LD5-C-5 ("published after the page loaded") stays and is the last hop.

### 7.4 Analytics (ANL)

**5.x.** The application schema has `disableAssistAnalyticsReporting`,
`disablePulseAnalyticsReporting` and `disableSessionTrackerAnalyticsReporting`
(`libs/client/tool-items-schema/src/schemas/application.schema.ts:8-10`),
and the player reads two of them
(`apps/player/src/main-content-script/analytics/analytics.service.ts:86`,
`session-tracker/session-tracker-config.service.ts:60`). But the client
mapper **hard-codes all three to `false`**
(`libs/client/tool-items-schema/src/mappers/application.mapper.ts:40-44`),
so no Admin value reaches the player at `719b998a`.

| Rule | Decides | Path | Class |
|---|---|---|---|
| ANL-01 | Admin value of the three `disable*AnalyticsReporting` flags, with the note that player releases up to the pinned one ignore it | 1, 2 | Info. Version-gated in `AC/apty/releases.ts`: becomes decided only for a release whose mapper passes the real values |
| ANL-02 | Self-hosted player never reports (`analytics.service.ts:123-124`) | 1 | Decided |
| ANL-03 | Player said "Analytics Event Reported", "Invalid analytics event" or "disabled in feature flags" (log level raised under security rule 7) | 1 | Decided when seen |
| ANL-04 | Ingest request status and failed-record count. Injected mode: debugger on the customer tab, with consent. Extension mode: sent by the player's service worker; only with the Client contract, when `aptyClientRecord` is `optional` | 1 | Decided when observed |
| ANL-05 | Ingest CORS: the page origin is not a registered application URL (`dap-analytics-service/src/ingestion/ingest-cors.route.ts:1-20`) | 1 | Decided in injected mode |
| ANL-06 | Insights returns rows for this tenant, application and range | 2 | Decided for "the API has rows" only |
| ANL-07 | Unknown event names dropped silently; ClickHouse lag | — | Unknowable: "?" with owner |

**4.x.** The player posts to `<eventGatewayUrl>/events` with the tenant
key, through `@apty/apty-analytics-ingestor`
(`player3.0/src/shared/helpers/event-gateway.helpers.ts:27-49`). In injected
mode the URL comes from the script attribute `data-events-api-url`
(`player3.0/src/shared/helpers/injected.helpers.ts:371`). Pulse (page and
user-action events) runs only when `isPulseEnabled`, and it identifies a
page by its title.

| Rule | Decides | Path | Class |
|---|---|---|---|
| ANL-4X-01 | Injected loader has no `data-events-api-url`, or it points at a host the page's `connect-src` blocks (CSP-02) | 1 | Decided |
| ANL-4X-02 | Event-gateway request status (injected: debugger with consent; extension: background, "?") | 1 | Decided when observed |
| ANL-4X-03 | `isPulseEnabled` off in `app-data.json`, so no page events (CS-2766) | 1 | Decided |
| ANL-4X-04 | Pulse merges distinct routes because the title does not change (deep-debug NAV-07; CS-2971, CS-2766) | 1 | Decided from the nav timeline |

### 7.5 Admin configuration audit (ADM)

Most of what Admin sets is published at once: a 5.x Admin save republishes
`app-data.json` and `app-urls.json`, and a 4.x save does so when the
publishing-system flag is on. So path 1 (the published files and the page)
decides most of this audit; path 2 adds an "authored" value only where
authored can differ from published: a failed publish, the 4.x publishing
flag off, preset drift, and the data Studio authors (segments, rules,
scripts).

| Rule | Compares | Source | Built from the files and the page (PR #152) |
|---|---|---|---|
| ADM-01 | An open Admin tab is for the case's tenant and application | Path 1 | Gate for path 2 |
| ADM-02 | Environment URLs authored vs published `app-urls.json` vs page URL | Path 1; passive or borrowed for authored | WNV-01 (a file the player rejects whole, naming the environment and field), WNV-02/03 (near misses by letter case or scheme, the migration's placeholder URL), WNV-04 (info: the order decides), W4X-02, **ADM4-02** (the page's own 4.x app-urls list vs the file) |
| ADM-03 | Restriction patterns authored vs published | Path 1 | WNV-10, AT5-04 (a pattern that matches every environment URL, an invalid one, a blank one skipped), LD4-P4-14 (first match decides; an empty entry first restricts nothing; wildcard-looking entries) |
| ADM-04 | Segments: active, linked content, published state (CS-3165, CS-2990) | **Borrowed GET only** for authored; path 1 for published | WNV-06/07, W4X-05, CNV-11 (now the widget check's version-aware audience) |
| ADM-05 | Rules authored vs `rule.json` (operator saved wrong, APTY-5942) | **Borrowed GET only** | — |
| ADM-06 | Application scripts: version authored vs published | **Borrowed GET only** | — |
| ADM-07 | Locales: enabled, default, aliases vs `application-locales.json` | Path 1 | LD5-03, LO5, LD4-G4-04 |
| ADM-08 | Shadow flag, max z-index, `widgetDisplayConfig` present (APTY-6061, CS-2887) | Path 1 | SEL-17, FL4-F4-90/91, WNV-07, **ADM4-05** (4.x Max Z-Index: negative fails, within 7 of the browser's cap is a candidate); 5.x `maxZIndex` is not read (ST5-C-18 info) |
| ADM-09 | `workflowWaitTime`, `domDebounceTime`, advance-on event, ignore-DOM conditions | Path 1 | ST5-03 (under 2 s), ST5-04 (read where the player reads it), FL4-F4-92, **ADM5-03**, **ADM4-03**, CAP-02 (Ignore Selector conditions that do not compile: a 5.x Scripts row beside SCR-15 when CAP-02 is not already reported, as in `S-ADMIN` or when the element check stops before it) |
| ADM-10 | Audit trail: who changed or published what, when, from Studio, Admin or API | Passive or borrowed | "Worked yesterday" questions |
| ADM-11 | 4.x feature flags read from the right tenant's `feature-flag.json` (CS-2057, CS-2912), and Admin settings their flag gates | Path 1 | LD4-P4-10, **ADM4-04** (debounce, auto-scroll, third-party analytics, Pulse with the flag off), LD4-P4-05 (SelfHosted moves content only for a self-hosted Client build). 5.x has no tenant flags file |
| ADM-12 | The sites and frames the installed Apty Client is built to run in, and whether it is the latest build | Path 1 (frames from `webNavigation`) | **ADM4-01** (4.x: environment and cross-origin iframe URLs; RegExpURL uses Admin's Manifest URLs instead), **ADM5-01** (5.x: no separate list; each Client-mode environment URL's host), **ADM5-04** (5.x: an environment URL whose built pattern Chrome refuses), **ADM5-02** (5.x: the installed Client against its update file). The other-tenant URLs case is CS-2702 |
| ADM-13 | Apty's own CSP blocks Admin or Studio pages: violations on the Admin or `editor-ui` tab (APTY-1853) | Response headers via `webRequest`, violations via the console | Route to Apty ops |
| ADM-14 | Admin or workflow load slowness: request timings of the slow call (CS-2781, CS-2565, CS-3020) | Passive capture | Route to Apty with the endpoint and duration; never a cause |

`ADMx-nn` (ADM4-01, ADM5-03 and so on) are condition IDs, as in the
coverage manifest; the rows carry the registered rule IDs `LD4-ADM4-01` to
`LD4-ADM4-05`, `LD5-ADM5-01`, `LD5-ADM5-02`, `LD5-ADM5-04` and
`ST5-ADM5-03`.

How the new rows decide:

- **ADM4-01 / ADM5-01.** The page read lists the tab's cross-origin frames
  (origin and path only; Apty, extension and non-web frames left out). A
  frame no built URL covers is noted, with the add-and-rebuild fix; on a
  4.x step's frame path it is a candidate, never a fail. The files do not
  hold everything the Client is built from (4.x: root and pre-production
  URLs, disabled environments, other applications' iframe lists; 5.x:
  mobile applications), nor which applications are Injected-mode, and the
  installed Client may be older than the published lists; the row says so.
  A frame covered only by another application's URL is noted, and "?"
  on a step's frame path, never a pass: the build leaves Injected-mode
  applications out and the files do not say which those are. With
  `app-urls.json` unread the row is "?", never a pass. A port in a pattern
  must match. Injected mode notes that each frame needs its own snippet.
- **ADM4-02.** The 4.x player matches the page against the app-urls the
  page's config carries before `app-urls.json`; an empty list falls back to
  the file. The row compares the environment each copy picks, not the
  lists, so environments only the file carries (disabled ones) add no
  noise. A copy that matches nothing here, or another environment, fails
  with the Rebuild fix for the mode; so does a pattern that is not a valid
  regular expression, which stops the player's search.
- **ADM5-03.** The 5.x player flattens the rule tree: an AND group acts as
  OR, a negation is dropped, other operators, non-attribute sources and
  valueless conditions are dropped, and a `className` key never matches.
  A tag is compared in lower case. A lone empty value is dropped, but an
  empty value in a list stays and, as a substring, matches every tag. A
  change, or an animation's end, is ignored when its element or any
  ancestor matches, so a condition matching `<html>` or `<body>` fails: a
  tag exactly or as a substring such as `d`, or an attribute condition the
  page's own `<html>` or `<body>` attributes meet (read with the player's
  presence; when they were not read, or a value was cut, the row is "?").
  The player
  then ignores almost every change: only a change made directly in a shadow
  root (and, for `<body>`, in `<head>` or `<html>` itself), a scroll or a
  resize still re-checks steps once a step's once-a-second tries for the
  Workflow wait time are over. With a case target, the selector check
  also reads the element the player takes and every element above it,
  `<body>` and `<html>` included, through shadow hosts as the player
  walks; a condition matching one of them is a candidate (a change
  elsewhere, a scroll or a resize still re-checks), and a match on
  `<body>` or `<html>` points to the Steps row above. Each element's
  attributes are read only by the names the conditions ask for; a value
  cut at 2,000 characters, a walk cut at 200 elements, or a pattern the
  worker did not run makes that row "?" (it says "not known", the page row
  "not checked"), never a pass. Attribute patterns run in the regex worker,
  never in the Agent, within a 3 s budget; one that does not compile is
  compared as plain text, as the player's catch does. The published value
  is the application type's preset combined with the application's own
  (`mergeDomConfig`), while Admin's DOM analysis tab shows only the
  application's own, so the fix names both.
- **ADM5-04.** The Client build writes `<scheme>://<host>/*` for every
  environment URL of the tenant's Client-mode applications, with no check
  of Chrome's match-pattern grammar. A `*` inside a host
  (`https://acme-*.example.com/*`, `*crm.example.com*`) or a broken `[`
  host gives a pattern Chrome refuses, and Chrome then refuses the whole
  extension: checked in Chromium, one such pattern among valid ones stops
  it loading (spaces, Unicode and upper case are accepted). The Agent
  works out the pattern as the build does, with Node's URL rules (which
  keep a `*` that Chrome's own parser escapes to `%2A`), and judges it
  with the grammar Chromium's loader applies (checked by loading each kind
  of pattern in Chromium); a shape not yet seen gives "?". It fails only
  for the case's own application's URL; another application's URL is a
  candidate, since the build leaves out Injected-mode applications and
  `app-urls.json` does not say which those are. It runs except in
  Injected mode, which has no Client build.
- **ADM5-02.** `chrome.management` does not list a Client's content-script
  hosts (checked in Chromium), so the built URLs cannot be read. Instead
  the Agent reads the installed Client's version and update URL, and GETs
  that `update.xml` (https Apty hosts only, no credentials), which GPO
  publish writes with the latest build's version. Unlike the other rows,
  it reads `chrome.management` and makes a GET outside the content files,
  and it needs the optional `management` permission (with none, no row);
  it runs except in Injected mode. An older install is a candidate; the
  latest build is info, never a pass, because Admin may have marked it
  "Package needs rebuilding", which no published file shows. An update
  file that cannot be read, does not list the Client, or sits under
  another tenant than the page's content files gives "?", as does a
  version that is not a dotted number. A Client with no update URL, or
  one whose update URL is off Apty's hosts (the Agent does not read update
  files elsewhere), is info.
- **ADM4-03.** The 4.x player tests only each change's own target and ends
  the batch at the first ignored change, so a tag condition matching
  `<body>` or `<html>` is a candidate; upper-case tag values (never match)
  and one- or two-character "contains" values are noted. On a case's step
  element, read in the frame where the player looks for it, a condition
  matching the element skips changes to it and inside it, and one matching
  the element above it skips the element being added or removed: both are
  candidates. One further up skips only changes made directly there
  (info); a class or id too long to read, or a page nested deeper than the
  Agent reads, gives "?".
- **ADM4-04.** Only the pairs the player's code gates are judged. 4.x Admin
  hides each of these settings while its flag is off, so the fix asks Apty
  for the flag. The error-insights setting is left out: the pinned 4.x
  player never passes it on, whatever the flag. The third-party analytics
  and Pulse pairs show only in an Admin audit.

The `S-ADMIN` symptom ("check the admin config", "audit the application
settings", "is the widget configured right", "config issue on this page")
runs a case over the Load, Widget, Steps and Scripts groups, which hold
these rows. Every phrase but "config issue" must name what is configured
(the app, widget, tenant, Apty or Admin), so "the tooltip settings", "is
the SSO configured correctly" and "a misconfigured segment" keep their own
route; Admin's own pages ("the admin settings page is blank"), "check the
setup", how-to questions and a config error in the logs do not route
here. A combined ask ("the widget is missing, check the admin settings")
also runs the reported symptom.

Not built, and why:

- A noisy page with no ignore conditions or debounce: needs a mutation-rate
  page fact.
- The 4.x Ignore DOM events check on the target's ancestors was listed
  here; it is now built (ADM4-03 above), at the owner's request.
- Whether Admin marked the installed build for a rebuild (ADM5-02's open
  half): the rebuild flag is tenant data no published file holds; it needs
  path 2.

Single-setting questions ("what is the restriction pattern", "what's the
workflow wait time set to", "show me the environment URLs") are lookups:
answered from the files with no check run, one row per published value,
with Admin's screen and field and the file path. The settings covered are
the workflow wait time (4.x and 5.x), DOM change debounce (4.x and 5.x),
Ignore DOM events (4.x and 5.x), environment URLs (4.x and 5.x),
restriction patterns (4.x Player Restriction Patterns and 5.x), Ignore
Selector conditions (5.x) and Max Z-Index (4.x). For a version a setting is not listed for, the answer is
"the Agent does not read it", not that the setting does not exist. An
unset setting names the player's default where its code gives one, and
an unread file is said so. Other settings, and "where" and "how"
questions, stay with the model. This replaces the
"setting table view" earlier drafts named: it is the same table, asked for
one setting.

A difference between authored and published is itself the answer to most
"not republished" tickets (APTY-6061, CS-3140, CS-3130).

### 7.6 Migration 4.x → 5.x (MIG)

`AC/apty/migration` maps 4.x published fields to their 5.x counterparts,
so a migrated tenant's 5.x files can be checked for what the migration is
known to lose. The 4.x side is the 4.x CDN files when the tenant still has
them, or a 4.x export the SE provides; nothing is read from a 4.x server.

| Rule | Decides | Tickets |
|---|---|---|
| MIG-01 | Page-condition URL of a 4.x form (URI) has no 5.x entry rule or page condition on the matching step | CS-2886, CS-2884 |
| MIG-02 | Application flags not carried: shadow support, max z-index (CS-2887) | CS-2887 |
| MIG-03 | Content present in 4.x and absent from the 5.x published files of the same environment | CS-3166, CS-3146, CS-3124, CS-3111 |
| MIG-04 | Migrated content never republished to the CDN | CS-3130, CS-3140 |

### 7.7 Studio element capture

**Built in PR #152** as rows CAP-01 to CAP-07 of the selector check
(`BR/diagnosis/studio-capture.ts`), not as a separate pack. §7.2 above is
the wider plan; this section is what runs today and how the rest of the
catalogue maps onto it.

**Goal.** When an SE says Studio cannot pick an element, picks the wrong
one, or stores a selector that later breaks, the Agent says which of five
things it is, with a rule ID, evidence and a fix:

- **A.** the picker cannot reach the element;
- **B.** the selector Studio generates is weak under this tenant's DOM settings;
- **C.** the stored identification has a shape that cannot play;
- **D.** Studio and the player disagree;
- **E.** the problem is in Studio itself.

It decides A to D from the page with no help from Studio. E needs the
Studio debug contract (§4.3).

**Why the page is enough.** 5.x Studio captures with a pure library
(`libs/client/element-identification`) under options built from the
application's `domConfig` (`apps/studio-extension/src/common/element-identification/element-identification.service.ts:137-153`,
`libs/client/tool-items-schema/src/mappers/application.mapper.ts:10-34`).
The player builds the same options before every lookup
(`libs/client/tool-items-content-script/src/common/element-identification/element-identification.service.ts:42-46`).
The Agent's `@apty/dom-snapshot` port of that library is parity-tested,
so in the element's own frame it can compute what Studio would store,
and run the stored selector as the player does.

#### Catalogue

H is 8 or more tickets, M 3 to 7, L 1 or 2. "Rule" is the row that
decides it now; "deferred" rows are in §7.2 or the table at the end of
this section.

**A. The picker cannot reach the element**

| ID | Symptom | Cause (5.x unless marked) | Tickets | Freq | Rule |
|---|---|---|---|---|---|
| CF-01 | Only the component highlights | Closed shadow root: only the host is reached | APTY-5270, APTY-4579, CS-2103 | M | SEL-15 |
| CF-02 | Nothing inside a web component picks (4.x) | `isShadowDOMSupportEnabled` off, or hosts hooked before the config arrived | CS-3062, CS-1722, CS-2135 | M | deferred (CAP4-08/09) |
| CF-03 | Only the whole frame highlights | No `match_origin_as_fallback`, so no `blob:`/`data:` frame (`apps/studio-extension/wxt.config.ts:108-135`); 4.x has no `match_about_blank` | CS-1903, CS-2256, CS-1603 | M | **CAP-03** (5.x); 4.x deferred |
| CF-04 | Embedded app picks only after refresh | Cross-origin frame waits for its handshake | CS-3121 | L | needs Studio (CAP-07) |
| CF-05 | Picker dead after navigating with Capture Multiple | Late frames never joined the picker before 5.2.5 | CS-3131 | L | deferred (Studio version) |
| CF-07 | Cannot select the icon | `<svg>`/`<canvas>` picked with no text or label; 4.x never picks SVG | CS-2560, CS-2223 | M | **CAP-03** info |
| CF-08 | Cannot capture the button | 4.x picks the parent; 5.x picks a disabled control like any other (the pick starts on `pointerdown`) | APTY-3817 | L | not a 5.x cause |
| CF-09 | Selects the container; "Not visible" in Studio | Fewer than 6 of 9 points are free (`libs/client/utilities/src/dom/element-visibility.service.ts:1-88`); or the topmost element under the pointer is a child, an overlay, or the parent of an element that takes no clicks | CS-3071, CS-2999, CS-3027, CS-3158 | M | **CAP-03** |
| CF-10 | Dropdown closes when I click to capture | Transient popups; the Agent cannot send trusted events | CS-3118, APTY-3743, CS-1603 | M | routed; advice only |
| CF-11 | Validation picker will not take the element | An input-only pick moves to the closest input field above the click (`apps/studio-extension/src/services/picker-input.helper.ts:3-10`) | APTY-4159, APTY-5693 | L | **CAP-03** |
| CF-12 | Cannot select Apty's own launcher | Apty UI is ignored (`apps/studio-extension/src/services/picker.service.ts:210-226`) | CS-2974 | L | **CAP-03** |
| CF-13 | Highlight is behind the dropdown | Highlight at z-index 2147483616 (`libs/shared/core/src/types/tools.ts:115-126`) | CS-3155, APTY-4400, CS-3073 | M | **CAP-04** |
| CF-14 | Ignore condition not applied; clicks do nothing until reload | Ignore conditions that do not compile are revived with no try (`libs/client/utilities/src/sval-interpreter.ts:55-67`) | APTY-4575, CS-3056, CS-1221 | M | **CAP-02** (5.x), naming the condition |
| CF-15 | Studio will not start on this page | Tab URL matches no application environment | CS-3030, CS-3046 | L | page check (environment match) |
| CF-16 | Clicks dead after Studio crashed | Stale press-exclusive attribute on `<html>` | CS-2244, CS-2257 | L | deferred |

**B. The selector Studio generates is weak**

| ID | Symptom | Cause | Tickets | Freq | Rule |
|---|---|---|---|---|---|
| CF-20 | Studio generates `nth-child` | No attribute makes the element unique | CS-2984, CS-2985, CS-2989, CS-1950 and about 11 more | **H** | **CAP-01** |
| CF-21 | Ignore rule removed the id | An Ignore Selector condition takes away the anchoring attribute | CS-2988, APTY-4575, CS-3056, CS-3022 | M | **CAP-02** candidate |
| CF-22 | The id is unique but Studio ignores it | Ids with two or more digits in a row are skipped (`libs/client/element-identification/src/options.ts:66-75`) | CS-1338, CS-2988 | M | **CAP-01** |
| CF-23 | The id is on the icon | Stable id sits on an SVG descendant | CS-2560 | L | deferred |
| CF-24 | Selector is `i[title]` | A bare attribute part when the name alone is unique | CS-2989, CS-3059 | M | **CAP-01** |
| CF-25 | Works in English, not in German | Text or localized attribute in the selector | CS-2988, CS-2618 | M | SEL-18 |
| CF-26 | Selector changes after refresh | Host-generated values | CS-2987, CS-2836, CS-2921 | M | SEL-11 |
| CF-27 | Balloon goes to the hidden copy | Unique only because other copies were not rendered | CS-2986, CS-2099 | M | SEL-08 |
| CF-28 | Migrated selectors pick nothing | Stored under another config or DOM | CS-2640, APTY-4593, CS-3022 | M | **CAP-06** |
| CF-29 | Long selectors inside a web component | Shortening cannot see into shadow roots | — | L | deferred |
| CF-30 | Frame step breaks after reload | Frame selector positional or dynamic | CS-2921, CS-1950 | M | DOM-07 |

**C. The stored identification cannot play**

| ID | Symptom | Cause | Tickets | Freq | Rule |
|---|---|---|---|---|---|
| CF-40 | Picked in a frame, played in the page | Empty frame path stored | CS-3121 (adjacent) | L | SEL-05 |
| CF-41 | XPath empty or "XPath Required" | XPath is empty in shadow DOM; XPath keeps no shadow roots | CS-2924, CS-2911 | M | SEL-06 |
| CF-42 | Step shows on the wrong screen | CSS and XPath keep no screen token (`libs/client/tool-items-schema/src/mappers/element-identification.mapper.ts:8-50`) | APTY-5207 (adjacent) | L | **CAP-05** info |
| CF-43 | Custom script works in the console only | Stored with no frame path, run in every frame | CS-2219, CS-2111 | M | SCR-08 |
| CF-44 | Frame step plays in the wrong frame (4.x) | `iFramePath` split on commas | CS-2881, CS-1848 | M | deferred (CAP4-05) |
| CF-45 | Step hidden everywhere after a config change | Stored token differs from the function's | APTY-5207 | L | SEL-14 (constant function) |
| CF-46 | Re-pick overwrote my XPath | Studio form state | CS-2833, CS-3068 | M | needs Studio (CAP-07) |

**D. Green in Studio, broken in the player**

| ID | Symptom | Cause | Tickets | Freq | Rule |
|---|---|---|---|---|---|
| CF-50 | Connected in Studio, balloon never shows (4.x CSS) | Studio's `$(CSS)[0]` in any frame against the player's scored lookup and stored frame path | CS-2881, CS-1848 | M | deferred (CAP4-04) |
| CF-51 | Not visible in Studio but it plays, or the reverse | Different visibility tests, or state at authoring | CS-2999, CS-3027, CS-2974 | M | **CAP-03** with SEL-09 |
| CF-52 | Works in Studio, not for end users (injected) | Injected player cannot enter cross-origin frames | CS-1543, CS-1825 | L | frame checks (deep-debug §6.8) |

**E. Studio-side only**

| ID | Symptom | Tickets | Freq | Rule |
|---|---|---|---|---|
| CF-60 | Selection method or screenshot reverts; pick goes to the wrong item | APTY-4044, APTY-3918, CS-3002, CS-3021 | **H** | **CAP-07** hand-over |
| CF-61 | Freeze or "page unresponsive" while picking | CS-2563, CS-2926, CS-3046, CS-3014 | M | **CAP-07** hand-over |
| CF-62 | "Studio disconnected" loops | CS-3089, CS-2109, CS-2942 | M | **CAP-07** hand-over, only when the ask also has capture wording and names an item (disconnect wording alone does not route) |

#### Rules

| Rule | Decides | Class | Next check |
|---|---|---|---|
| CAP-01 | The selector Studio would capture now, under the published DOM settings, relies on position, checks only that an attribute is there, or skips a unique digit id; not worked out when the settings hold a function the Agent cannot run | Info | — |
| CAP-02 | Ignore Selector conditions that do not compile, naming the first condition that breaks the code (every 5.x element check, with or without a capture question; with a capture question it is then the only capture row); a condition that takes away the attribute making the element unique | Cause; candidate when the attribute looks steady, info when it looks generated | Reload and retest |
| CAP-03 | Whether a pick reaches the element: `blob:`/`data:` frame, a click Studio drops because it lands on Apty's ignored UI, no input field for a validation (these stop the selector rows); hidden by style or fewer than 6 of 9 points free, which Studio and the player both treat as Not visible (for a step shown outside the viewport the player skips that test, so it is Studio's only); a cover in a fixed or sticky layer, which may clear once the element is scrolled into view; what a click picks when, in view, it never lands on the element itself, reaching into shadow roots | Cause; candidate (a click that lands elsewhere, a fixed cover); info (a skipped hit test, a drawing) | — |
| CAP-04 | The element sits in a layer at or above the picker's highlight, or in the top layer | Info | — |
| CAP-05 | CSS or XPath identification keeps no screen token, when the application has a screen-token function | Info | — |
| CAP-06 | The stored picker selector differs from the one Studio would capture now | Info | — |
| CAP-07 | Nothing on the page stops the pick, a click on the element in view lands on it, and the selector is steady: what is left is Studio's own state. An element out of view gives "?" ("not in view") instead | Unknown (inferred) | Studio's debug log |

CAP-03 also reads, for each of the 9 points, whether Studio would drop
the click because it lands on Apty's own UI (a player tooltip, launcher
or Studio's panel, found through open shadow roots): at all 9 points it
fails, at some it is a candidate, with the fix to close or move that UI.

A frame, Apty-UI or input-field stop (CAP-03) skips CAP-01, CAP-02 and
CAP-06: a pick that never lands makes the selector rows moot. CAP-07 is
shown only when no row anywhere in the check has a cause or a candidate,
no capture row is open ("?"), every element read for capture has a steady
selector, a click on it picks it at one point or more (`pickPoints > 0`),
and it is neither covered nor hidden by style, even where those rows are
only info because a step skips the hit test.

The router sends capture wording here only with Studio or the picker in
view, apart from capture jargon (nth-child, XPath empty, ignore rules,
Capture Multiple). Freeze words ("hangs", "freezes", "is slow") count only
with a pick, capture or record verb in the same clause; selecting in
Studio's own lists ("select step 3 in the list") is not a pick, and
disconnect wording alone does not route here. Preview wording ("in Studio
preview the workflow doesn't highlight the button") keeps its route
unless the message also asks to capture or pick. A date, colour, time,
file or emoji picker is Studio's or the page's own control and keeps its
route, unless it is what is being captured ("Studio can't pick the date
picker input"). Taking a screenshot keeps its route, but a capture ask
that mentions an attached screenshot is still a capture ask.

Capture routing runs the selector check, so it needs a content kind word
("workflow", "tooltip") or a step number, not a named item: the check
then asks for the item's name, and CF-61 and CF-62 reach the CAP-07
hand-over only once one is named. "Cannot pick anything" goes to the page
check wherever it is said; with neither a kind nor a step, "cannot select
the element" on a page goes there too, and other capture wording stays
with the model.

Ignore Selector conditions that do not compile are decided without the
element: the 5.x Scripts group always works out the same CAP-02 verdict
beside SCR-15, and the case keeps it only when no other group reported
CAP-02. So it shows in a run with no element check, such as `S-ADMIN`,
and when the element check stops before CAP-02 because the item or step
is not found.

The admin research's "SCR-15 (extend)" for Ignore Selector conditions that
do not compile is this CAP-02, not a second rule.

Mapping from the research IDs: CAP-01 is the synthesis's CAP-01; CAP-02 is
its CAP-02; CAP-03 is its CAP-04 with the visibility parity of CAP-10;
CAP-04 is CAP-09 plus the top layer; CAP-05 is the ungated part of CAP-05;
CAP-06 is CAP-07; CAP-07 is CAP-16.

#### Flow

```mermaid
sequenceDiagram
  autonumber
  actor SE
  participant RT as Router
  participant EC as Selector check (element-not-found)
  participant F as Published files (app-data, item)
  participant PR as element-probe (every frame)
  participant CS as Frame responder (content script)
  SE->>RT: "Studio picks nth-child for the Save button on step 4"
  RT->>RT: capture wording, before the Studio-UI and not-a-symptom rules
  RT->>EC: element-not-found {kind, query, step 4, capture}
  EC->>F: step 4 identification, app-data config.domConfig
  F-->>EC: selector, frame path, shadow roots; DOM settings
  EC->>EC: compile the DOM settings: Ignore Selector conditions that do not compile (CAP-02)
  EC->>PR: run the stored selector, with the capture ask (settings, input-only, stored selector)
  PR->>CS: test the stored element in every frame
  CS->>CS: player lookup: counts, rendered, in view
  CS->>CS: capture facts on the element the player takes: reach, 9-point test, layers, simulated capture, ignore effect
  CS-->>PR: per-frame answer, frame scheme
  PR-->>EC: frames
  alt no element on the path
    EC-->>SE: lookup rows (SEL-*) and "capture not read"
  else element found
    EC->>EC: CAP-03 reach, then CAP-04 and CAP-05 notes
    EC->>EC: if reachable: CAP-01, CAP-02, CAP-06
    opt nothing found on the page side
      EC->>EC: CAP-07: hand over to Studio's debug log
    end
    EC-->>SE: rows with rule IDs, evidence and fixes
  end
```

#### Not built, and why

| Item | Why |
|---|---|
| A separate `studio-capture` pack | The capture rows need the stored element, its frame and the player's lookup, which the selector check already has; a second pack would repeat them |
| Uniqueness only among rendered copies (synthesis CAP-03) | SEL-08 covers ambiguity; an info row on one rendered match would fire on every tabbed application |
| Frame selectors (synthesis CAP-06), language (CAP-08), closed roots | DOM-07, SEL-18 and SEL-15 already decide them |
| 4.x parity (CF-02, CF-03 for 4.x, CF-44, CF-50) | Needs the 4.x selector engine, not in the repo (O-3) |
| Stability across a reload (synthesis CAP-11) | Needs a consented reload; SEL-11 gives the inferred half |
| Studio version from `chrome.management` (CF-05, CF-10) | Needs the `management` permission; asked with STU-01 |
| CF-04, CF-46, CF-60 to CF-62 | Studio's state; the contract in §4.3 decides them |

## 8. Flows

### 8.1 Studio won't connect or can't capture an element

```mermaid
sequenceDiagram
  actor SE
  participant AG as Agent
  participant CT as Customer tab
  participant AT as Admin tab
  participant ST as Studio (contract)
  SE->>AG: "Studio won't capture the Save button"
  AG->>AG: management: Studio installed, version (STU-01)
  AG->>AT: localStorage studio id and version; getVersion (STU-02)
  AG->>AG: tabs: popup open? (STU-03)
  opt Studio allowlists the Agent
    AG->>ST: get-studio-status, get-last-pick, get-picker-state
    ST-->>AG: bound tab, environment, last pick, press in flight
  end
  AG->>AT: environments (passive, or borrowed GET) or app-urls.json (path 1)
  AG->>AG: tab URL vs environment URLs (STU-04)
  AG->>CT: frame tree with scheme, about:blank, shadow-root placement
  AG->>AG: frame Studio cannot enter (STU-05, CAP4-01)
  AG->>CT: shadow chain and target tag at the element the SE points to
  AG->>AG: closed root, SVG, shadow flag (CAP5-04, CAP4-02, CAP4-09)
  AG->>AG: DOM-config lint: deserialise selector functions in the sandbox (CAP5-01, CAP4-07)
  opt SE allows console capture on the customer tab
    AG->>CT: Studio lines (STU-08): "Press claimant threw", "Pick failed"
  end
  AG-->>SE: first failing check with the fix
```

Order of verdicts: not installed → outdated → not bound to this tab → URL
matches no environment → frame Studio cannot enter → closed shadow root or
SVG → picker locked by a throwing function → generator configuration →
console errors. The first decided failure is the answer; later checks are
shown for context.

### 8.2 Capture vs playback

```mermaid
sequenceDiagram
  actor SE
  participant AG as Agent
  participant CDN
  participant CT as Customer tab
  SE->>AG: "Studio shows the element as found, the player does not"
  AG->>CDN: the published step (type, selectors, frame path, shadow roots, screen token)
  AG->>CT: per frame: Studio's check (5.x getIdentifiedElement with Studio options; 4.x type 3 $(CSS)[0], type 4 evaluate)
  CT-->>AG: frame, element, match counts, Studio visibility
  AG->>CT: per frame: the player's lookup (frame routing, shadow walk with fallback, rendered-first, visibility)
  CT-->>AG: frame, element or none, player visibility
  AG->>AG: first difference: frame routing (CAP4-04/05, CAP5-02, CAP5-10), shadow (CAP5-03/04), uniqueness (CAP5-06), visibility definition (CAP5-07), screen token (CAP5-11), language (CAP5-05)
  AG-->>SE: "Studio finds X in frame 2; the player looks in frame 1 because ...", with the selector to change
```

### 8.3 Published but not showing

```mermaid
sequenceDiagram
  actor SE
  participant AG as Agent
  participant AT as Admin tab
  participant ST as Studio (contract)
  participant CDN
  participant CT as Customer tab
  SE->>AG: "Published workflow X to UAT, users don't see it"
  opt adminSessionRead allows GETs, SE consents
    AG->>AT: borrowed GET workflow X and version history (PUB-01)
    AG->>AT: borrowed GET publish/content (PUB-02)
    alt OUT_OF_SYNC or NOT_PUBLISH
      AG-->>SE: draft newer than published, or not published to UAT
    end
  end
  opt Studio allowlists the Agent
    AG->>ST: get-last-operations
    ST-->>AG: last publish, skip reasons (PUB-03)
  end
  AG->>CDN: workflow.json and workflow-X.json for UAT (PUB-04)
  AG->>CDN: content-config.json (PUB-05)
  AG->>CDN: stamped URL vs ?timestamp=now (PUB-06)
  AG->>AG: locale text per enabled locale (PUB-09)
  AG->>CT: app and environment the page resolves (PUB-07)
  AG->>AG: schema drops, audience, page checks (PUB-08, deep-debug checklist 6-15)
  AG-->>SE: the first hop that failed, with its evidence
```

Without path 2, PUB-01 and PUB-02 are "?" and the flow starts at PUB-04,
which is what the Agent does today; the publish time for PUB-05 then comes
from a passively captured audit trail when the SE opens it.

### 8.4 Analytics not showing

```mermaid
sequenceDiagram
  actor SE
  participant AG as Agent
  participant CT as Customer tab
  participant AT as Admin tab
  SE->>AG: "Insights shows no runs for workflow X"
  AG->>AG: version and mode; self-hosted (ANL-02); flags as info (ANL-01); 4.x Pulse and gateway URL (ANL-4X-01, -03)
  opt SE consents and the page is not mutation-heavy
    AG->>CT: record marker, raise player log level, SE replays the action
    CT-->>AG: "Analytics Event Reported" / "Invalid analytics event" (ANL-03)
    AG->>CT: restore the log level
  end
  alt injected mode, SE consents to the debugger on this tab
    AG->>CT: ingest or gateway request status and failed records (ANL-04, ANL-05, ANL-4X-02)
  else extension mode
    AG-->>SE: sent by the player's service worker: "?" unless aptyClientRecord and the Client contract
  end
  AG->>AT: Insights query (passive, or borrowed GET) for tenant, app, range (ANL-06)
  AG-->>SE: client-side cause, or "events left the browser; storage is server-side (ANL-07)"
```

### 8.5 Admin configuration audit feeding the page diagnosis

Path 1 first; the Admin tab only when authored may differ from published.

```mermaid
sequenceDiagram
  actor SE
  participant AG as Agent
  participant CT as Customer tab
  participant CDN
  participant AT as Admin tab (optional)
  SE->>AG: "audit the admin config" (S-ADMIN), or a symptom case
  AG->>CT: Apty context: tenant, app, env, mode, the page's own app-urls, cross-origin frames
  AG->>CDN: published files the case loads (app-urls, app-data, feature-flag, tenant-config, locales)
  AG->>AG: path 1 rows: WNV/W4X, LD, ST5-03/04, CAP-02, ADM4-01..05, ADM5-01..04
  AG-->>SE: rows with the Admin screen, the published value, the page, the verdict and the fix
  opt authored may differ (failed publish, 4.x publishing flag off, preset drift, segments, rules, scripts)
    AG->>AG: find an Admin tab for the same tenant and app (ADM-01)
    AG->>SE: consent to capture Admin's own GETs
    AG->>AT: record allowlisted GET responses; drop auth and cookie headers; detach
    AG-->>SE: the same rows with an "authored" value where it differs (ADM-02..07, ADM-10)
  end
```

## 9. Coverage

| Ticket pattern | Example tickets | Signal | Rule | Path | Status |
|---|---|---|---|---|---|
| Studio not connecting to the tab | CS-2897, CS-3004, CS-2848 | Tab URL vs environments | STU-03, STU-04, CAP5-09 | 1, 2 | planned |
| Studio outdated or missing in Admin | CS-3079, CS-2506 | Admin localStorage, version check | STU-01, STU-02 | 1 | planned |
| Studio holds a stale environment or tenant | CS-2057, CS-3128, APTY-6089 | Studio status vs page | STU-12, ADM-11 | 1, 3 | needs Studio |
| Picker fails in frames | CS-3010, CS-3131, CS-3121, CS-2244 | Frame tree, Studio frame reach, handshake | STU-05, CAP5-02, CAP5-12; CAP-03 for `blob:`/`data:` frames | 1 | CAP-03 built (PR #152); rest planned |
| about:blank and `iframe[src]` frames (4.x) | CS-1603 | Frame scheme, target tag | STU-05, CAP4-01 | 1 | planned |
| Unstable or `nth-child` selectors | CS-2988, CS-2987, CS-2985, CS-2836, CS-1950 | Simulated capture under the tenant's DOM settings | CAP-01, CAP-02, CAP-06; STU-07, CAP4-11, CAP5-10 | 1, 2 | CAP-01/02/06 built (PR #152); rest planned |
| Hidden duplicate chosen | CS-2986, CS-2984, CS-2989 | Total vs rendered matches | SEL-08 (CAP5-06) | 1 | built |
| SVG unpickable (4.x) | CS-2560 | `ignoreSVG: true` | CAP4-02 | 1 | planned |
| "Not visible", highlight behind dropdown, overlay hidden | CS-3027, CS-2999, CS-3059, CS-3155, CS-2930 | 9-point test, style, layers above the highlight | CAP-03, CAP-04; STU-10 | 1 | CAP-03/04 built (PR #152); STU-10 planned |
| Hover menus close on pick | CS-1603, CS-3118 | Pointer events | CAP4-03 | 1 | planned (advice) |
| Picker clicks do nothing until reload (5.x) | APTY-4575, CS-3056, CS-1221 | Ignore Selector conditions that do not compile | CAP-02; CAP5-01 for the lock-up | 1 | CAP-02 built (PR #152); lock-up planned (inferred) |
| Custom config silently dropped (4.x) | CS-2988, CS-3022 | Deserialize lint | CAP4-07 | 1, 2 | planned |
| Shadow DOM capture | APTY-5270, APTY-4579, CS-3062, CS-2135, CS-1722 | Shadow-map, flag, XPath | CAP5-03, CAP5-04, CAP4-08, CAP4-09 | 1 | planned |
| Studio green, player fails | CS-2881, CS-1848, CS-2618, CS-2570 | Both engines per frame; stored vs simulated selector | CAP-06, SEL-18; CAP4-04, CAP4-05, CAP5-13 | 1 | CAP-06 built (PR #152); 4.x planned |
| Validation picker will not take the element | APTY-4159, APTY-5693 | Input field at or above the element | CAP-03 | 1 | built (PR #152) |
| Cannot pick Apty's own launcher or panel | CS-2974 | Apty UI ancestor | CAP-03 | 1 | built (PR #152) |
| Icon or drawing picked with no label | CS-2560, CS-2223 | `<svg>`/`<canvas>` target | CAP-03 (info); CAP4-02 for 4.x | 1 | 5.x built (PR #152) |
| Unique id ignored by Studio | CS-1338, CS-2988 | Two or more digits in a row in the id | CAP-01 | 1 | built (PR #152) |
| Step on the wrong screen (CSS or XPath) | APTY-5207 | Identification type keeps no screen token | CAP-05 | 1 | built (PR #152) |
| Slow selection, host lag during capture | CS-3046, CS-3014, CS-2826 | Capture-multiple hold | CAP5-08 | 1, 3 | planned (inferred) |
| Freezes with no logs | CS-3089, CS-2942, CS-3127 | Studio logs | CAP-07 hands over; contract decides | 3 | hand-over built (PR #152) once the ask names a content kind or step and the item is named; needs Studio |
| XPath required, XPath reverts | CS-2911, CS-2924, CS-2833 | Shadow XPath, re-pick | CAP4-10, CAP4-06 | 1, 2 | planned |
| Save or publish failure | CS-3088, CS-2659, CS-3085 | Operation status, skip reason | PUB-03, STU-11 | 2, 3 | planned |
| Not republished, field missing on CDN | APTY-6061, CS-3140, CS-3130 | Authored vs published | ADM-08, PUB-04 | 1, 2 | planned |
| 4.x form not connected in published data | CS-3108 | `formId` vs `form.json` | PUB-4X-02 | 1 | planned |
| Inactive segment written back | CS-3165 | Segment state authored vs published | ADM-04 | 2 (borrowed) | planned |
| Rule saved with the wrong operator | APTY-5942, CS-2698 | Rule authored vs `rule.json` | ADM-05 | 2 (borrowed) | planned |
| Stale timestamp, CDN cache | (pattern in publish code) | content-config vs publish time | PUB-05, PUB-06 | 1 | planned |
| Translations blank or not published | CS-2635, APTY-5939, APTY-6039, APTY-5854, CS-2198 | Locale text per item | PUB-09 | 1, 2 | planned |
| Wrong tenant's feature flags | CS-2057, CS-2912 | Flag file of the case's tenant | ADM-11 | 1 | planned |
| Cross-origin frame missing or mistyped | CS-1601, CS-1825, CS-2063, CS-1608, CS-2641, CS-2161, CS-2815 | Frames on the page vs the URLs the Client is built for | ADM4-01, ADM5-01 | 1 | built (PR #152) |
| Another tenant's URLs in the iframe list | CS-2702 | Configured list | ADM-12 | 1 | planned |
| Stale embedded app-urls in the Client or injected hook | CS-2871, CS-2907, CS-3063 | The page's own list vs `app-urls.json` | ADM4-02 | 1 | built (PR #152) |
| Installed Client older than the latest build | CS-2641, CS-2624, CS-2699 | Installed version vs its `update.xml` | ADM5-02 | 1 | built (PR #152); rebuild flag needs path 2 |
| An environment URL that stops the Client loading | (code path; Chromium-checked) | Built match patterns | ADM5-04 | 1 | built (PR #152) |
| Ignore-DOM conditions too broad or read differently | CS-2698, CS-3062 | Conditions as each player applies them; `<html>`/`<body>` and the target's ancestors | ADM5-03, ADM4-03 | 1 | built (PR #152), 4.x target ancestors included |
| An Admin setting its 4.x flag gates | CS-2183, CS-1830, CS-2311 | Setting vs feature flag; Client build | ADM4-04, LD4-P4-05 | 1 | built (PR #152) |
| Max z-index | CS-2759, CS-2689, CS-2774, CS-1663 | Published value | ADM4-05 | 1 | file part built (PR #152); page compare planned |
| Advance on mouse press | CS-1980 | Advance-on event | ST5-04 | 1 | built (PR #152) |
| Widget display per environment | APTY-6061, CS-2990 | Environment's display setting by player version | WNV-07, CNV-11 | 1 | built (PR #152) |
| Migration gaps | CS-2886, CS-2887, CS-3166, CS-3146 | 4.x vs 5.x published fields | MIG-01..04 | 1 | planned |
| Apty's own CSP on Admin and Studio | APTY-1853 | Headers, violations | ADM-13 | 1 | planned (routed) |
| Admin and workflow load slowness | CS-2781, CS-2565, CS-3020 | Request timings | ADM-14 | 2 (passive) | planned (routed) |
| Analytics flags | (code path; no ticket isolated it) | App flags, mapper | ANL-01 | 1, 2 | planned (info) |
| 4.x analytics path, Pulse page identity | CS-2766, CS-2971 | Gateway URL, Pulse, titles | ANL-4X-01..04 | 1 | planned |
| Analytics delays or gaps | CS-3110, CS-3100, CS-3053 | Server-side | ANL-07 | — | unknowable, routed |
| Tenants, RBAC, SSO, imports | CS-3144, CS-3163, CS-3164 | Server, IdP | none | — | out of scope |

## 10. Configuration

New org policy keys, added to
[`se-flow-design.md` §9](se-flow-design.md#9-configuration-org-policy-set-once-by-it):

| Key | Holds | If absent | Used by |
|---|---|---|---|
| `adminSessionRead` | `off`, `passive` (debugger capture of Admin's own requests), or `passiveAndGet` (also the borrowed-token GET allowlist) | `off`: path 2 is unavailable; ADM, PUB-01/02 and ANL-06 stay "?" | §4.2, D-SA1, D-SA3 |
| `playerLogLevelRaise` | `off` or `consent` | `off`: ANL-03 uses only WARN-level lines | §5 rule 7, D-SA5 |

`aptyClientRecord` (existing) gates ANL-04 in extension mode.

## 11. Build plan

One PR per step; each with tests beside the code, rule labels, manifest
conditions and `npm run preflight`.

| Phase | Step | Content | Needs |
|---|---|---|---|
| A | 1 | `studio-presence.ts`, `studio-frames.ts`: STU-01, STU-03, STU-05, STU-10 (stop skipping Studio in `apty-clients.ts` for this purpose only) | Nothing |
| A | 2 | Done in PR #152: `studio-capture.ts` and `DS/capture-facts.ts`, CAP-01..07 (§7.7). Left: `capture-replay.ts`, `dom-config-lint.ts` for CAP5-01 (lock-up), CAP5-02, CAP5-07 (player's rendered test), CAP5-10, CAP4-01, CAP4-02, CAP4-04, CAP4-05, CAP4-07, CAP4-09..11 | Nothing |
| A | 3 | PUB-04 to PUB-09, PUB-4X-02 from the CDN alone; MIG-01..04 | Nothing |
| A | 4 | ANL-01 (info), ANL-02, ANL-05, ANL-4X-01, ANL-4X-03, ANL-4X-04 | Nothing |
| A | 4a | Done in PR #152: the Admin audit from the files and the page (§7.5), `S-ADMIN` routing, ADM4-01..05, ADM5-01, ADM5-03 and the corrected WNV, W4X, ST5, CNV rows. Section E then built 5.x ignore-DOM matches on the target's ancestors, ADM5-02 (the installed Client against its update file), ADM5-04 (the `*`-in-host environment URL) and single-setting questions (§7.5); after review 2, the 4.x ignore-DOM check on the step element and the elements above it (ADM4-03), at the owner's request. Left: the rebuild flag (path 2), a mutation-rate page fact | Nothing |
| B | 5 | Consent UI for every debugger attach; STU-08, ANL-04 (injected), ANL-4X-02, ADM-13 | Security rule 6 |
| B | 6 | Log-level raise with marker and restore; ANL-03 | D-SA5, `playerLogLevelRaise` |
| B | 7 | `admin-tab.ts`, `studio-admin-channel.ts` (three verbs, test), STU-02, ADM-01 | D-SA2 |
| B | 8 | `admin-capture.ts`: passive capture with the GET allowlist, header redaction | D-SA1, `adminSessionRead: passive` |
| B | 9 | The "authored" column for ADM-02, 03, 07..10 and ADM-14; STU-04, STU-07 with authored data; ANL-06 | Step 8 |
| B | 10 | `admin-read.ts`: borrowed-token GET (`access_token` only, re-read per call); PUB-01, PUB-02, ADM-04..06, CAP4-06 | D-SA1, `adminSessionRead: passiveAndGet` |
| C | 11 | Studio contract client: `get-studio-status`, `get-last-pick`, `get-last-operations`, `get-popup-errors`, `get-picker-state`; STU-06, STU-12, PUB-03, CAP5-08, CAP5-09, CAP5-12 decided | Studio release |
| C | 12 | 4.x `editor-ui` capture: STU-11, PUB-4X-01 | D-SA1 |
| C | 13 | CAP5-11, CAP5-13 with the deep-debug sandbox | deep-debug D-DD2 |

Phase A ships with no new access. Phase B ships behind the policy keys of
§10 (all off by default). Phase C ships when Studio releases the contract;
the Agent shows the STUDIO.md fix until then.

## 12. Risks and decisions

| Risk | Mitigation |
|---|---|
| A borrowed token, or the refresh token beside it, leaks into a log or export | `access_token` only, read inside the Admin tab per request, never returned; tests assert no row, log or export contains a token-shaped value |
| The SE is signed out | No login, renew or refresh, ever; 401 stops the path |
| The Agent impersonates Admin to Studio | Three verbs in a frozen constant, with a test |
| The customer page is left with DEBUG logging | Marker and restore at case end, `pagehide` and next start; skipped on mutation-heavy pages |
| The debugger bar worries users | Capture only on the SE's click, detached when the case ends |
| Admin API shapes change | Response schemas in `AC/apty/admin` with manifest hashes, as for the CDN files |
| On-prem hosts differ | Hosts from `env.json` and the page config only |

**Decisions this design proposes.**

| ID | Question | Proposed default |
|---|---|---|
| D-SA1 | Read the Admin API through the user's open Admin session, GET only. **Revises the se-flow principle** "no admin, Studio or authenticated API is called" | Yes, behind `adminSessionRead`, off by default |
| D-SA2 | Read Admin's `localStorage` and send Studio's three read verbs on an open Admin tab | Yes |
| D-SA3 | Passive capture for what Admin's own pages load; borrowed-token GETs from the fixed allowlist for Studio-authored entities (workflow, publish state, segments, rules, scripts), each after the SE's consent in the case | Yes |
| D-SA4 | Ask the Studio team for the extended contract in §4.3 | Yes; add it to [`STUDIO.md`](../integrations/apty/STUDIO.md) when agreed |
| D-SA5 | Raise the player's log level on the customer tab during an analytics case | Only with `playerLogLevelRaise: consent` and the SE's click; restored as in §5 rule 7 |
| D-SA6 | New rule families STU, CAP5, CAP4, PUB, ANL, ANL-4X, ADM, MIG | Yes |
