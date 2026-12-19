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

| Rule | Compares | Source | Feeds |
|---|---|---|---|
| ADM-01 | An open Admin tab is for the case's tenant and application | Path 1 | Gate for path 2 |
| ADM-02 | Environment URLs authored vs published `app-urls.json` vs page URL | Passive or borrowed | WNV-02/03, STU-04 |
| ADM-03 | Restriction patterns authored vs published | Passive or borrowed | WNV-10, LD4-P4-14 |
| ADM-04 | Segments: active, linked content, published state (CS-3165, CS-2990) | **Borrowed GET only** | CNV, WNV-06 |
| ADM-05 | Rules authored vs `rule.json` (operator saved wrong, APTY-5942; ignore-DOM OR lost, CS-2698) | **Borrowed GET only** | LC5-01, CNV-12 |
| ADM-06 | Application scripts: version authored vs published | **Borrowed GET only** | SCR |
| ADM-07 | Locales: enabled, default, aliases vs `application-locales.json` | Passive or borrowed | LNG, LO5 |
| ADM-08 | Shadow flag, max z-index, `widgetDisplayConfig` present (APTY-6061, CS-2887) | Passive or borrowed | SHD-01, WNV-07 |
| ADM-09 | `workflowWaitTime`, `domDebounceTime`, ignore-DOM conditions | Passive or borrowed | PRF-01, PRF-08 |
| ADM-10 | Audit trail: who changed or published what, when, from Studio, Admin or API | Passive or borrowed | "Worked yesterday" questions |
| ADM-11 | 4.x feature flags read from the right tenant's `feature-flag.json` (CS-2057, CS-2912) | Path 1 | C4X |
| ADM-12 | Cross-origin frame URLs per environment. 4.x: `prodIFrameUrls` and `preProdIFrameUrls` on the application (`server/src/applications/types/applications.types.ts:9-10`) vs the frame origins on the page; another tenant's URLs in the list (CS-2868). 5.x: whether an equivalent list exists is to verify | 4.x Admin page (debugger, consent) | FRM-06 (CS-2815, CS-1825, CS-2626) |
| ADM-13 | Apty's own CSP blocks Admin or Studio pages: violations on the Admin or `editor-ui` tab (APTY-1853) | Response headers via `webRequest`, violations via the console | Route to Apty ops |
| ADM-14 | Admin or workflow load slowness: request timings of the slow call (CS-2781, CS-2565, CS-3020) | Passive capture | Route to Apty with the endpoint and duration; never a cause |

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

```mermaid
sequenceDiagram
  actor SE
  participant AG as Agent
  participant CT as Customer tab
  participant AT as Admin tab
  participant CDN
  SE->>AG: case on the customer page
  AG->>CT: Apty context: tenant, app, env
  AG->>AG: find an Admin tab for the same tenant and app (ADM-01)
  AG->>SE: "Capture Admin's own requests while you open Application settings, Languages and Audit trail?"
  SE-->>AG: yes
  AG->>AT: attach debugger; record allowlisted GET responses; drop auth and cookie headers
  AT-->>AG: application (environments, restriction, DOM config, flags), locales, audit
  opt SE also allows GETs for Studio-authored data
    AG->>AT: borrowed GET segments, rules, application scripts (ADM-04..06)
  end
  AG->>AT: detach
  AG->>CDN: published counterparts (already loaded by the case)
  AG->>AG: authored vs published vs page (ADM-02..ADM-12, MIG)
  AG->>AG: add an "authored" column to rows that use these fields
  AG-->>SE: page rows, each with authored and published values when they differ
```

## 9. Coverage

| Ticket pattern | Example tickets | Signal | Rule | Path | Status |
|---|---|---|---|---|---|
| Studio not connecting to the tab | CS-2897, CS-3004, CS-2848 | Tab URL vs environments | STU-03, STU-04, CAP5-09 | 1, 2 | planned |
| Studio outdated or missing in Admin | CS-3079, CS-2506 | Admin localStorage, version check | STU-01, STU-02 | 1 | planned |
| Studio holds a stale environment or tenant | CS-2057, CS-3128, APTY-6089 | Studio status vs page | STU-12, ADM-11 | 1, 3 | needs Studio |
| Picker fails in frames | CS-3010, CS-3131, CS-3121, CS-2244 | Frame tree, Studio frame reach, handshake | STU-05, CAP5-02, CAP5-12 | 1 | planned |
| about:blank and `iframe[src]` frames (4.x) | CS-1603 | Frame scheme, target tag | STU-05, CAP4-01 | 1 | planned |
| Unstable or `nth-child` selectors | CS-2988, CS-2987, CS-2985, CS-2836, CS-1950 | Generator config vs attributes | STU-07, CAP4-11, CAP5-10 | 1, 2 | planned |
| Hidden duplicate chosen | CS-2986, CS-2984, CS-2989 | Total vs rendered matches | CAP5-06 | 1 | planned |
| SVG unpickable (4.x) | CS-2560 | `ignoreSVG: true` | CAP4-02 | 1 | planned |
| "Not visible", highlight behind dropdown, overlay hidden | CS-3027, CS-2999, CS-3059, CS-3155, CS-2930 | Visibility checks, z-index | CAP5-07, STU-10 | 1 | planned |
| Hover menus close on pick | CS-1603, CS-3118 | Pointer events | CAP4-03 | 1 | planned (advice) |
| Picker clicks do nothing until reload (5.x) | (latent, from code) | Lint, `Press claimant threw` | CAP5-01 | 1 | planned |
| Custom config silently dropped (4.x) | CS-2988, CS-3022 | Deserialize lint | CAP4-07 | 1, 2 | planned |
| Shadow DOM capture | APTY-5270, APTY-4579, CS-3062, CS-2135, CS-1722 | Shadow-map, flag, XPath | CAP5-03, CAP5-04, CAP4-08, CAP4-09 | 1 | planned |
| Studio green, player fails | CS-2881, CS-1848, CS-2618, CS-2570 | Both engines per frame | CAP4-04, CAP4-05, CAP5-05, CAP5-13 | 1 | planned |
| Slow selection, host lag during capture | CS-3046, CS-3014, CS-2826 | Capture-multiple hold | CAP5-08 | 1, 3 | planned (inferred) |
| Freezes with no logs | CS-3089, CS-2942, CS-3127 | Studio logs | contract | 3 | needs Studio |
| XPath required, XPath reverts | CS-2911, CS-2924, CS-2833 | Shadow XPath, re-pick | CAP4-10, CAP4-06 | 1, 2 | planned |
| Save or publish failure | CS-3088, CS-2659, CS-3085 | Operation status, skip reason | PUB-03, STU-11 | 2, 3 | planned |
| Not republished, field missing on CDN | APTY-6061, CS-3140, CS-3130 | Authored vs published | ADM-08, PUB-04 | 1, 2 | planned |
| 4.x form not connected in published data | CS-3108 | `formId` vs `form.json` | PUB-4X-02 | 1 | planned |
| Inactive segment written back | CS-3165 | Segment state authored vs published | ADM-04 | 2 (borrowed) | planned |
| Rule saved with the wrong operator | APTY-5942, CS-2698 | Rule authored vs `rule.json` | ADM-05 | 2 (borrowed) | planned |
| Stale timestamp, CDN cache | (pattern in publish code) | content-config vs publish time | PUB-05, PUB-06 | 1 | planned |
| Translations blank or not published | CS-2635, APTY-5939, APTY-6039, APTY-5854, CS-2198 | Locale text per item | PUB-09 | 1, 2 | planned |
| Wrong tenant's feature flags | CS-2057, CS-2912 | Flag file of the case's tenant | ADM-11 | 1 | planned |
| Cross-origin frame URLs missing or another tenant's | CS-2815, CS-2868, CS-1825 | Configured list vs frame origins | ADM-12 | 2 | planned (4.x); 5.x to verify |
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
| A | 2 | `capture-replay.ts`, `dom-config-lint.ts`: CAP5-01..07, CAP5-10, CAP4-01, CAP4-02, CAP4-04, CAP4-05, CAP4-07, CAP4-09..11 | Nothing |
| A | 3 | PUB-04 to PUB-09, PUB-4X-02 from the CDN alone; MIG-01..04 | Nothing |
| A | 4 | ANL-01 (info), ANL-02, ANL-05, ANL-4X-01, ANL-4X-03, ANL-4X-04 | Nothing |
| B | 5 | Consent UI for every debugger attach; STU-08, ANL-04 (injected), ANL-4X-02, ADM-13 | Security rule 6 |
| B | 6 | Log-level raise with marker and restore; ANL-03 | D-SA5, `playerLogLevelRaise` |
| B | 7 | `admin-tab.ts`, `studio-admin-channel.ts` (three verbs, test), STU-02, ADM-01 | D-SA2 |
| B | 8 | `admin-capture.ts`: passive capture with the GET allowlist, header redaction | D-SA1, `adminSessionRead: passive` |
| B | 9 | ADM-02, 03, 07..10, 12, 14 and the "authored" column; STU-04, STU-07 with authored data; ANL-06 | Step 8 |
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
