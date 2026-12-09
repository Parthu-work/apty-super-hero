# RCA: "No content host" on a live 4.x page, plus an end-to-end 4.x / 5.x audit

Status: open. Written 2026-12-08 as a handoff to the session that fixes it.
Sources read: apty-super-hero `9956adf`, apty-assist `149cfc0` (the 4.x player
is unchanged since the pinned `bbb4cbc`), apty-dap `42f03ec6` (a shallow clone
that does not hold the pinned `3f3adba`).
Every `path:line` below was read at those commits. Repos are written as
`hero:`, `assist:` and `dap:`.

---

## 1. What happened

The SE was on `https://mingle-portal.inforcloudsuite.com` (Infor CloudSuite),
asked "Why isn't my Apty Widget showing?", and saw:

1. **Turn 1:** the intake card "Before the checks run" with the chip
   **"Apty version unknown"**. It said "Open the page where it fails, then ask
   again, or give the IDs below". The SE was already on that page.
2. **Turn 2:** the SE picked **4.x** and entered the tenant, application and
   environment, then pressed **Run checks**. The card came back with:
   > No content host: the page has no Apty config and the organization policy names none.

The 4.x player **was** running on that tab. DevTools showed it reading
content:

```
GET https://client.app.apty.io/tenant-<TENANT_KEY>/app-904/env-2/flow.json?timestamp=1791448739425&token=
aptycustomheaderkey: AptyCustomHeaderValue
x-referer: https://mingle-portal.inforcloudsuite.com
cookie: apty_enablement_token=…; apty_assist_token=…   (values removed: they are session tokens)
```

That one request answers every question the Agent asked: version 4.x
(`*.apty.io`), tenant key, application `904`, environment `2`, and content
host `https://client.app.apty.io`.

## 2. Root cause

Two defects stacked up. Fixing either one alone would have unblocked this case.

### RC-1: the case cannot be given a content host, and nothing supplies a default (blocker, 4.x and 5.x)

The resolver takes the host from three places. In this case all three were
empty:

| Source | Code | In this case |
|---|---|---|
| A host the SE names | `hero:packages/browser-runtime/src/apty/case-run/case-intake.ts:156-166` calls `resolveContext(contentIds)` with no `contentURL`. `IntakeIds` has no host field (`hero:packages/agent-core/src/apty/coverage/intake.ts:29-35`), and neither does the card (`hero:packages/ui/src/components/case-run/intake-card.tsx:31-36,176`) | Not possible |
| The page's player config | `hero:packages/browser-runtime/src/apty/replay/content-source.ts:844-848` (`config?.contentURL`) | Empty: the probe found nothing (RC-2) |
| The org policy's only `aptyContentOrigins` entry | `content-source.ts:573-584` | Empty policy |

All three are empty, so `content-source.ts:586-593` returns `failure: "host_not_allowed"`
with the message above. There is no per-version default host
(`https://client.app.apty.io` for 4.x US) anywhere in the code.

The host the SE would have typed passes the gate. `checkContentHost` accepts
any `https://*.apty.io` host for 4.x and any `https://*.apty.ai` host for 5.x
(`hero:packages/agent-core/src/apty/content-host.ts:69-75`). The block is
only that there is nowhere to put the host.

Three things make this worse:

- **The intake parser throws the host away.** `idsFromMessage` reads `tenant-…`, `app-904`
  and `env-2` from a pasted content URL, but never its origin
  (`hero:.../case-run/intake.ts:31-75`, `givenIdsOf` at `:270-283`).
- **The model is told it can't pass the host.** The `contentOrigin` description
  says the host "must be an origin the organization policy allows"
  (`hero:packages/browser-runtime/src/tools/apty-content.ts:84-90`, also the
  header at `:7-9`). The `contentURL` comment says the host is "used only if
  the organization policy names it" (`hero:packages/agent-core/src/apty/content-source.ts:56`).
  Both are wrong, so the model tells the SE to ask IT.
- **A pinned host is dropped on Run checks.** The card sends pinned values
  back as `given` (`intake-card.tsx:88`, `intake.ts:275`), and `caseIntake`
  resolves again without `pinned.contentURL` (`case-intake.ts:163-166`). So
  even when the model pins a host through `contentOrigin`, the next Run checks
  fails again.

### RC-2: the probe can't see a 4.x Client that is running (blocker)

The probe finds 4.x Extension mode **only** through
`chrome-extension://<id>/window.var.js`, in resource-timing entries or
`script[src]` (`hero:packages/browser-runtime/src/apty/probes/page-readers.ts:118-132,197-202`).
Only after that does it fetch the Client's `config.json` to get
`contentURL` and `tenantKey`.

The player adds `window.var.js` late, after a chain of awaited content
requests, and in many paths never adds it
(`assist:player3.0/src/main.bootstrap.ts`):

- after config, the tenant content-config, properties, the app match
  (`:158-170`; with no match it returns early), tenant-config and SSO
  (`:186-197`; if SSO fails it returns early). Only then comes
  `createCustomScript('window.var.js')` at `:203-206`.
- the self-hosted test-extension check returns before it (`:126-128`).
- any thrown error skips it (`catch` near `:247`).

Isolation does **not** explain this. `isIsolationEnabled` is fixed at build
time and is `false` for the Chrome, Edge and Firefox Client builds
(`assist:player3.0/config/webpack/chrome/chrome.common.js:8`,
`assist:player3.0/src/shared/helpers/isolation.helpers.ts:88-92`).

Frames don't explain it either:

- 4.x bootstraps only in the top frame (`main.bootstrap.ts:104-107`).
- The request's `x-referer` is `window.location.origin` of the requesting
  frame (`assist:player3.0/src/api/http.ts:250-261`), and here it was the
  portal origin.
- So `window.var.js` **should** have been in the top document. The probe
  (`hero:.../probes/tab-page.ts:321`, `frameIds: [0]`) missed it for one of
  three reasons: the probe ran before bootstrap reached `:203` (it reads once,
  with no retry, `tab-page.ts:339-354`), the page removed the `<script>`, or
  the cross-extension `config.json` fetch failed. That last case is reported
  as a bare `no-config` (see A-3).

**To confirm on the next live repro:** in the portal's top-frame console,
before asking the Agent, run
`[...document.scripts].map(s => s.src).filter(s => s.startsWith('chrome-extension://'))`
and note whether `window.var.js` is listed.

The 4.x content requests are not visible to the Agent at all. They go
`chrome.runtime.sendMessage` → the Client's service worker → `fetch`
(`assist:player3.0/src/api/http.ts:250-267`,
`assist:player3.0/src/background-scripts/send-request.ts:77-79`). They are
not in the page's network log, and the 4.x Client has no
`onMessageExternal`/`externally_connectable`
(`assist:player3.0/src/background-scripts/background.browser.ts:20-51`).

### Why the chip said "Apty version unknown"

- The chip reads only KB host memory (`hero:.../diagnosis/responder.ts:907-925,937-957`).
- That memory is filled from `listObservedResources`, which only the 5.x
  Client answers (`responder.ts:894-897`).
- The intake answer calls `tabVersionOf(pageUrl)` (`responder.ts:1150`) and
  ignores the version the SE chose.

So the chip is "unknown" on **every** 4.x tab, even after the SE picks 4.x.

---

## 3. End-to-end audit: everything to fix together

IDs: **A** = detection or intake, **C** = content and diagnosis. Severity:
B = blocker, H = high, M = medium, L = low. Each item gives the evidence, then
the fix.

### 3.1 Intake and case flow (both versions)

| ID | Sev | Issue and evidence | Fix |
|---|---|---|---|
| A-1 | B | **No content host input and no default.** See RC-1 | Add `contentURL` to `IntakeIds` and a "Content host" field on the card, shown when the page has no config. Prefill it from the policy's only entry when there is one, otherwise from the version's default (`https://client.app.apty.io` for 4.x; the 5.x default needs the owner to confirm it). Pass it through `givenIdsOf` → `resolveContext` |
| A-2 | H | **Run checks drops a pinned host.** See RC-1 (`intake-card.tsx:88`, `case-intake.ts:163-166`). Ask-first mode makes this happen every time | Pass `pinned.contentURL` through when version and tenant match the pinned context |
| A-3 | H | **Pasted content URL loses its host.** `intake.ts:31-75` drops the origin. Passed as `contentOrigin`, a URL with a query is refused (`content-host.ts:53-58`). Without a query, the path is kept in the base (`:60`), so requests go to `…/flow.json/tenant-…` and every read is `not_published` | Parse any `…/tenant-X[/app-Y[/env-Z]]/file` URL into origin (the part before `/tenant-`) + IDs + version (`apty.io` = 4.x, `apty.ai` = 5.x). In `checkContentHost`, or before it, cut the path at `/tenant-` and drop the query |
| A-4 | H | **Tool description and comment contradict the code.** `apty-content.ts:7-9,84-90`; `agent-core/src/apty/content-source.ts:56` | Reword: "an `https://*.apty.io` (4.x) or `https://*.apty.ai` (5.x) origin, or one the policy lists" |
| A-5 | H | **Policy with 2 or more origins dead-ends.** It returns "Several content hosts are allowed: name the one to use." as `ids_missing` (`content-source.ts:586-591`), and the card has nowhere to name one. `content-source.test.ts:262-273` asserts this as correct | Show a host picker built from the policy list. Update the test |
| A-6 | M | **A single policy origin is used for either version.** `content-host.ts:67` allows a policy origin before any version check. A 5.x on-prem host gets used for a 4.x case, and the 404s read as `not_published` | When the only policy origin is clearly the other version's domain, don't use it. Ask instead |
| A-7 | M | **4.x Application ID is optional, but 4.x environment numbers are per application** (`intake.ts:220`). `env-2` exists in most apps, so the environment-only path (`content-source.ts:895-912`) usually ends with "Several applications have that environment" after an extra `app-urls.json` fetch | Require `applicationId` for 4.x when there is no page URL to match |
| A-8 | M | **The ID parser disagrees with the shape rule.** `KEY_4X` needs a digit, a letter and at least 6 characters (`intake.ts:28-29`), while `idShapeIssue` accepts `[A-Za-z0-9_-]{1,64}` (`hero:.../agent-core/src/apty/ids.ts:19`). "tenant-id X" and "tenant_key: X" don't parse | Use the shape rule when a label is present, and accept `tenant[-_ ]?(id\|key)` |
| A-9 | M | **Failures give no way forward.** The raw English `problem` is rendered without i18n (`intake-card.tsx:127-131`), and Run checks stays enabled (`:264`), so pressing it repeats the failure. A missing host is labelled `host_not_allowed`, which surfaces as "isn't allowed by your organization's policy (IT adds it…)" (`diagnosis/apty-files.ts:172-175`). That is wrong for both a missing host and a valid `*.apty.io` host | Add a separate `host_missing` failure. Return field-tied codes like `IntakeIssue` and add en.json strings that say what to do ("Enter the content host, e.g. https://client.app.apty.io, or paste a content-file URL"). Disable Run checks until a field changes |
| A-10 | M | **`no-apty` stops the case from asking for IDs** (`intake.ts:147-150`), even though a 4.x Client whose app doesn't match injects nothing. This is the widget-not-showing case itself (`tab-page.ts:10-13`). `no-config` and `no-apty` both show "this page doesn't show Apty" (`apty-files.ts:165-171`), and "Open the page where it fails" is shown to an SE who is already on it (`intake.ts:262`, en.json `intake.openPage`) | Carry the probe reason into `Intake` and word the hint for each reason. For a widget-not-showing symptom, ask for the IDs and host even on `no-apty` |
| A-11 | L-M | **Version chip ignores the SE's choice and the probe.** See "Why the chip said…" above | Use `intakeVersionOf(intake)`. When a probe succeeds, call `rememberKbVersion(host, version, "page")`. Treat a 4.x-shaped key, an `apty.io` host or `&token=` in the message as 4.x |
| A-12 | M | **The page's version overrides the IDs' version.** On a page with one player, `content-source.ts:610` returns that player before checking `versionFromIds`. If the SE gives 4.x IDs on a 5.x page, the answer is "In Apty 5.x, the tenant ID is a UUID". If both sets are UUIDs, the page's host is used for another tenant | When `versionFromIds(input)` is defined and differs from the only player's version, use no page config |

### 3.2 4.x detection (`apty-assist`)

| ID | Sev | Issue and evidence | Fix |
|---|---|---|---|
| A-13 | B | **Detection hangs on `window.var.js`.** See RC-2 | Find the Client without it: with the optional `management` permission (already declared, `hero:apps/browser-extension/manifest.json:88`), use `chrome.management.getAll()` to find enabled extensions named "Apty Client" or with host permission `https://*.apty.io/*` (`assist:player3.0/src/manifests/manifest.json:12`). Then fetch `chrome-extension://<id>/config.json` from the tab's isolated world. It is web-accessible to `<all_urls>` with no `use_dynamic_url` (`manifest.json:17-21`), so it is readable at any bootstrap stage. It is **not** readable from Hero's service worker. Also accept known Client IDs from the policy, re-probe after a short delay when nothing is found, and treat `#apty-player-root` / `letznav-app-player` (`assist:player3.0/src/index.tsx:169,179`) as a presence signal |
| A-14 | H | **"Client found, config unreadable" collapses to a bare `no-config`.** Any fetch error, 3 s timeout or bad JSON gives `four:{id}` with no config (`page-readers.ts:133-156`). `tab-page.ts:168-189,207` then drops the ID and the version | Return `{version:"4.x", mode:"extension", clientExtensionId}` with the reason, and report "4.x Client <id> found; config.json unreadable (<reason>)" |
| A-15 | M | **Evidence-route mode detection knows only 5.x signs** (`hero:.../evidence-route.ts:88-107`). A 4.x Extension page gets mode `undefined` → the "capture" route instead of "har". In 4.x Injected mode, content calls run in the `about:blank` frame `#letznav-frame-script` (`assist:player3.0/src/inject/elements.ts:31-53`), so the top frame's resource timings show about 0 calls | Also detect `#letznav-script`, `window.var.js` and `iframe#letznav-frame-script` |
| A-16 | M | **Resource timing is unreliable for `chrome-extension://` URLs.** Fetch's timing reporting skips URLs that are not HTTP(S) (not yet confirmed in Chrome), which leaves `script[src]` as the only source. The page can remove it, or clear or resize the buffer. Chrome's default buffer is 250 | Use timing entries only as a hint. A-13 is the reliable path |
| A-17 | M | **Injected-mode fallbacks unused.** `localStorage.apty_config` (legacy key `letznav_config`) holds `tenantKey`, `contentURL`, `appUrls` and `isSelfHosted`, and is used for up to 1 h in place of the snippet (`assist:player3.0/src/inject/config.ts:96-121`, `app.helper.ts:24-30`). Hero reads only `validTill` (`hero:.../page-4x.ts:170-181`). `<contentURL>/tenant-<key>/injected-hook.js` appears before `#letznav-script` does | Fall back to these when the snippet is missing, and flag when the snippet and the cache disagree |
| A-18 | L | `isSelfHosted` is read with `=== true` (`page-readers.ts:232`, `tab-page.ts:182`), but the player tests truthiness (`main.bootstrap.ts:139`). `appUrlsOf` caps at 200 apps and 50 environments (`page-readers.ts:169,182`), which can change the match | Test truthiness. Raise the caps, or flag when they cut the list |
| A-19 | L | Only the first 4.x Client is read (`.find(Boolean)`, `page-readers.ts:126-132`). A prod Client and a test Client can both inject | Collect every ID and fill in `players` |
| A-20 | L | The `letznav-isolated-player` class check can never be true (`page-4x.ts:278-282` vs `assist:.../index.tsx:174,178`) | Detect isolation through `iframe#letznav-frame-script` |
| A-21 | L | Firefox Client is MV2 with `moz-extension://`, so the `chrome-extension://[a-p]{32}` patterns miss it | Document that Firefox is out of scope, or widen the patterns |

### 3.3 5.x detection (`apty-dap`)

The same kind of blind spot exists for 5.x.

| ID | Sev | Issue and evidence | Fix |
|---|---|---|---|
| A-22 | B | **Injected mode sets `__APTY_PLAYER_CONFIG__` only after a URL match.** The snippet fetches `app-urls.json` and calls `injectWidget` only `if (version)`, otherwise `console.error('[Apty] No matching version…')` (`dap:packages/apps/core-service/src/dap/injected-snippet/widget-snippet.service.ts:28,58,74-81`). Hero reads only that global (`page-readers.ts:42-47`), so a no-match page reads as no Apty | Also read the contentURL and tenant from `script[src*="/tenant-"][src*="widget-snippet.js"]` and from the `/tenant-<uuid>/app-urls.json` resource entry. Report "5.x injected: snippet present, no environment matched". `evidence-route.ts:103-120` already sees these calls |
| A-23 | B/H | **A tenant's 5.x Client runs only on the hosts in its build.** `content_scripts.matches` is set from the environment URLs at build time (`dap:.../asset-downloads/asset-downloads.service.ts:301-303,336,350-378`). Changing an app only marks the build dirty (`tenant-extension-dirty.subscriber.ts:59-66`). On an unlisted host there is no `window-script.js`, so no detection | When `window-script.js` is absent, use the configured `clientExtensionId` (`hero:.../apty/config.ts:30`) or `management` to fetch `player-config.json` (web-accessible to `<all_urls>`, `dap:packages/apps/player/wxt.config.ts:87-96`). Report "Client installed, but its build's site list lacks this host: republish". LD5-C-8 (`load-5x.ts:229-231`) never fires here, because it needs `evidence.fromCdn` |
| A-24 | H | **The snippet's own matching isn't modelled.** It returns the **first** match in array order, ignoring `order`, and stops if that environment's `clientVersion` is null (`widget-snippet.service.ts:32-42`; nullable at `application.schema.ts:90`). Hero models only the player's `order`-sorted match (`hero:.../agent-core/src/apty/versions/v5.ts:84-112`) | For Injected mode, add a snippet step before the player match |
| A-25 | M | **Self-hosted or on-prem 5.x hosts are off `apty.ai`** (`dap:.../extension-config.builder.ts:39-49`; host permissions at `asset-downloads.service.ts:308-311`). C-7 (`hero:.../diagnosis/platform-5x.ts:13-17,104-125`) then wrongly fails with "cannot reach without CORS", and `contentBase` gives `host_not_allowed` | When `isSelfHosted`, pass C-7, and say "self-hosted host: add it to aptyContentOrigins" |
| A-26 | M | **Frames:** the snippet loads the widget only in the top window (`widget-snippet.service.ts:68-71`), but sets the config in every frame. Hero probes only `frameIds:[0]` (`tab-page.ts:321`, also `world-reads.ts:158`, `page-4x.ts:330`, `script-lookups.ts:88`). In a portal that frames the app, the widget never loads, and Hero says "no Apty" | Probe all frames for the config and snippet markers. Report "snippet in a frame: the 5.x widget loads only at top level" |
| A-27 | M | **Timing:** the 5.x main content script runs at `document_idle` (`wxt.config.ts:74-78`), and Injected mode sets its config only after a network round trip. Hero probes once | While `readyState !== "complete"` or soon after load, retry or return "loading" instead of `no-apty` |
| A-28 | L | A self-hosted injected page has no `/assets/x.y.z/` in `JAVASCRIPT_URL` (`widget-snippet.service.ts:55-57`), so `player-release.ts:27-52` finds no release | Fall back to the matched environment's `clientVersion` |

### 3.4 Content reading and diagnosis (both versions)

| ID | Sev | Issue and evidence | Fix |
|---|---|---|---|
| C-1 | H* | **Widget-SSO Lambda@Edge vs `credentials:"omit"`.** `assist:widget-authentication-lambda/src/services/tenant-config-service.ts:173-181` enforces a JWT for **every** tenant (the per-tenant check is commented out). It covers every file except `content-config`, `feature-flag`, `properties`, `app-urls`, `app-data` and `tenant-config` (`lambda/handler.ts:52-59`), and checks the cookie `apty_client_token` (`utils/env.ts:6`). Hero sends no cookies (`content-source.ts:199`), so on a distribution with this Lambda, `flow.json`, `tooltip.json` and similar files return 401. D-26 (`hero:.../diagnosis/platform-4x.ts:366-383`) then reports **fail** unless `ssoGated`, but `ssoGated` needs flags the Lambda doesn't check. (*Neither repo shows which distributions have the Lambda attached. The captured prod request had no `apty_client_token`, which suggests prod doesn't enforce it today) | Report a 401 as "unknown: the Agent sends no cookies (`apty_client_token`)", whatever the flags say. Ask ops which distributions have the Lambda |
| C-2 | M | **4.x `app-data.json` timestamp.** The player uses only the tenant content-config (`assist:.../main.bootstrap.ts:311`, called at `:159` with `tenantContentConfig`). Hero uses the merged config (`hero:.../versions/v4.ts:147-156`). A different `?timestamp` is a different CDN cache key, so Hero can read a different `app-data.json` and get `enablePlayer`, `restrictURLs` and `customConfig` wrong | For `app-data.json`, use `fileTimestamp4x(configs.tenant, file, now, applicationId)` |
| C-3 | M | **4.x `most-used-content.json` is not in `FILES_4X`** (`hero:.../replay/catalogue.ts:124-179`; there is only the 5.x entry at `:91`). The player reads it at environment scope (`assist:.../api/backend.ts:373-377`). `kc-4x.ts:207-219,464` then gets `rank -1` and states "X is not in it" as fact | Add `env4("most-used-content.json", …)`. Optionally add `content-aggregation/*.json` (`backend.ts:445-453`) |
| C-4 | M-L | **4.x self-hosted second match is missing.** When the first match fails, the player continues on the default host and matches again with `featureFlags.regExpUrl` (`main.bootstrap.ts:138-149,296-303`). Hero stops with `noMatch` (`content-source.ts:712`) | Replay the fallback match on the original host |
| C-5 | L | **5.x content-config merge.** The player does a lodash `merge(payload, rest)`, deep with top-level keys winning (`dap:.../cdn.service.ts:150-153`). Hero does a shallow `{...rest, ...payload}` (`v5.ts:27-31`) | Deep merge with `rest` winning |
| C-6 | L | **4.x `http://*.apty.io` is allowed by the player** (`assist:.../manifests/manifest.json:11`) but refused by `content-host.ts:73` | Allow http for 4.x `*.apty.io`, or document that it isn't supported |
| C-7 | L | **Throwing pattern in `appDataEnvironment`.** The player treats a throw as "player off" (`assist:.../app.helper.ts:101-108`); Hero skips the pattern (`widget-not-visible-4x.ts:219-233`) | Treat it as off |
| C-8 | L | **Private S3 answers a missing key with 403** → `http_403`, not unpublished | In 4.x findings, say a 403 may also mean not published |
| C-9 | L | **5.x Desktop Widget URL short-circuit** (`dap:.../cdn.service.ts:124-126`) isn't mirrored | Mirror it, or note that it doesn't apply in Chrome |
| C-10 | info | **No server check on `AptyCustomHeaderKey` / `x-referer` was found.** The header only opens CORS on the 4.x API server (`assist:server/src/middlewares/cors.ts:20`). 5.x CloudFront forwards no headers or cookies (`dap:infra/iac/modules/cloudfront/main.tf:30-36`). The 4.x CloudFront/WAF config is in neither repo | Optional: send `AptyCustomHeaderKey: AptyCustomHeaderValue` on 4.x reads so they match the player exactly |

### 3.5 Pinned line refs that moved in apty-dap (comments only)

The 4.x pins all still hold: `git log bbb4cbc..149cfc0 -- player3.0` is empty.

| Cited in Hero | Cites | Now |
|---|---|---|
| `agent-core/src/apty/versions/v5.ts:8` | `cdn.service.ts:147` | `:148` |
| `v5.ts:11`, `diagnosis/pack-kit.ts:218`, `widget-not-visible.test.ts:529` | `cdn.service.ts:933/937-939` | `:955-957` |
| `replay/content-source.ts:299` | `cdn.service.ts:336-343` | `:337-344` |
| `diagnosis/platform-5x.ts:11` | `cdn.service.ts:192-205` | `:193-206` |
| `player-release.ts:6` | `widget-snippet.service.ts:52-70` | `:52-72` |
| `diagnosis/load-5x.ts:181` | `wxt.config.ts:46-52` | content scripts `:59-84` |
| `agent-core/src/apty/ids.ts:5-8` | `application.schema.ts:256`, `:279-282` | Still correct at apty-dap 42f03ec6 (this row first said they had moved; they had not). Added `api.schema.ts:88-90` (`EntityIdSchema`) |
| `active-application.helpers.ts:21-45` | — | `:20-31` / `:40-45` |
| `tab-page.ts:11-12` | lists only `main.bootstrap.ts:162-170` | add SSO `:186-197`, test extension `:126-128` and errors |

These were checked and are correct (don't change them): the 4.x and 5.x path
builders and `?timestamp…&token=` suffixes, 4.x environment string-sort,
wildcard escaping, the 5.x `order` match with the regex flags off
(`feature-flags.ts:25-37`), the `{status:404}` not-found body for both
versions, 5.x file names, `versionFromIds` on a key like this one
(→ 4.x), region hosts `client.{app,eu1,au,demo}.apty.io` and
`client.{app,staging,demo,development}.apty.ai` passing `checkContentHost`,
and 4.x top-frame-only bootstrap.

---

## 4. Suggested order of work

1. **Unblock the SE now:** A-1, A-2, A-3, A-4, A-9 (content host input,
   pasted-URL parsing, tool wording, failures that say what to do). This
   alone fixes the case above.
2. **Detection that doesn't rely on a late marker:** A-13 and A-14 (4.x),
   A-22 and A-23 (5.x), plus A-27 (retry). This turns "version unknown" into
   a real answer on the failing page.
3. **Intake correctness:** A-5, A-6, A-7, A-8, A-10, A-11, A-12.
4. **Diagnosis parity:** C-1 to C-4, A-24 to A-26, then the low items and
   the comment refs.

## 5. Tests to add

Existing tests cover none of the failing paths: `tooling/e2e/intake.e2e.test.mjs`
always injects `__APTY_PLAYER_CONFIG__` (`:94`) and a policy origin (`:121`).

- `case-intake.test.ts`: `no-apty` probe + empty policy + 4.x IDs + host
  `https://client.app.apty.io` → ready, and the pinned context has that
  `contentURL`. The `problem` branch (`:167-169`) is untested today. Also:
  pinned host + Run checks with the same IDs → ready (A-2).
- `intake.test.ts`: a pasted `https://client.app.apty.io/tenant-<key>/app-904/env-2/flow.json?timestamp=…&token=`
  → `{version:"4.x", contentURL:"https://client.app.apty.io", tenant, app:"904", env:"2"}`,
  and the same for a 5.x `*.apty.ai` URL with UUIDs. Also an all-letter
  key, "tenant-id X", "tenant_key: X" and "env 2".
- `content-host.test.ts`: a URL with `/tenant-…` and a query → origin only.
- `content-source.test.ts`: change `:262-273` (several origins → picker),
  add a single foreign-version policy origin, a 4.x environment-only lookup
  → asks for the application, and 4.x IDs on a 5.x page (A-12).
- `tab-page`/`page-readers` tests: a 4.x Client found by ID with no
  `window.var.js` → config read. Config fetch fails → a partial 4.x result
  with `clientExtensionId`. A 5.x snippet `<script>` with no global → 5.x
  injected, no match.
- `responder` test: a 4.x intake → `decision.version === "4.x"`.
- e2e: a page with no Apty global, policy `{}`, and the SE typing 4.x IDs +
  host → the checks run against the fake CDN. The same for a policy with
  two origins → a picker is shown.
- `catalogue`/`kc-4x`: `most-used-content.json` resolves for 4.x.

Run `npm run preflight` before submitting (repo CLAUDE.md).

---

## 6. Overlap with the open fix branch `claude/pensive-cray-pebjia`

Checked at `e13bfb5`, 3 commits on `9a28e838`, not yet merged; its PR to
`main` is pending E2E. Rebase onto it, or onto `main` after it merges,
before you touch the files marked "overlaps".

| Audit items | Files | Status on that branch |
|---|---|---|
| A-3, A-4 | `tools/apty-content.ts` | **Overlaps.** Adds the `id_not_given` guard (`idsNotGiven`) and `noteSeen`. The `contentOrigin` wording (A-4) is unchanged |
| A-9, A-10 | `ui/.../intake-card.tsx`, `en.json` | **Overlaps** (small). The card no longer posts again with an ID it flagged, and new strings were added. No host field |
| A-11 | `diagnosis/responder.ts` | **Overlaps.** Adds `noteSaid` and typed item names. The chip still uses `tabVersionOf` |
| A-23 | `diagnosis/load-5x.ts` | **Overlaps.** Adds `environmentUnpublished5x` (LD5-04). LD5-C-8 is unchanged |
| A-8 | new `case-run/said-ids.ts`, `tools/tool-relevance.ts` | **New code to align with.** See A-29 |
| A-1, A-2, A-5 to A-7, A-12 to A-22, A-24 to A-28, C-1 to C-10 | `case-run/intake.ts`, `case-intake.ts`, `replay/content-source.ts`, `content-host.ts`, `probes/*`, `versions/*`, `catalogue.ts`, `kc-4x.ts`, `widget-not-visible-4x.ts`, `platform-5x.ts`, `evidence-route.ts`, `apty-files.ts` | **Not touched.** Free to start |

### A-29 (H, introduced on that branch): the new ID guard refuses IDs taken from a pasted content URL

`said-ids.ts` splits what the SE says into tokens with `/[\w-]{1,128}/g`, and
`-` is part of a token. A pasted
`https://client.app.apty.io/tenant-<key>/app-904/env-2/flow.json?…` is
therefore recorded as `tenant-<key>`, `app-904` and `env-2`, never as
`<key>`, `904` or `2`. When the model then calls `resolve_apty_context`
with the bare IDs, `idsNotGiven` (`tools/apty-content.ts`) refuses them as
`id_not_given`, and the model asks the SE again for IDs they already gave.
This is the exact path the SE took in section 1. The intake card is not
affected: the values typed into it are recorded as typed.

Fix: in `noteSaid`, also add the part after `tenant-`, `app-` and `env-`
for tokens with those prefixes. Or do it as part of A-3: record the IDs
parsed from a pasted content URL. Test: a pasted content URL, then
`resolve_apty_context` with the bare tenant, application and environment
IDs, is not refused.
