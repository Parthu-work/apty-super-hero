# Technical decisions

One line per decision, in the order of the archived file. The full text of each,
unchanged, is in [`docs/archive/DECISIONS.md`](docs/archive/DECISIONS.md);
the link on each title goes to its section. Dates are when the decision
entered this file in git (the repository history starts on 2026-09-30, so
earlier ones read "≤ 2026-09-30"). "Record" marks a round summary rather
than a single decision.

Decisions from the hardening round (Phases A–D) are in `REVIEW.md` and the
work-package specs under `docs/tasks/master/`; new decisions go at the end
of this table, with their text in a section of the archive file or in the
document they concern.

| Decision | Date | Status |
|---|---|---|
| [v5 mega-prompt: styling root cause and the first UI/product-shell slice (this round)](docs/archive/DECISIONS.md#v5-mega-prompt-styling-root-cause-and-the-first-uiproduct-shell-slice-this-round) | ≤ 2026-09-30 | Record |
| [v4 mega-prompt: what shipped, by work package (this round)](docs/archive/DECISIONS.md#v4-mega-prompt-what-shipped-by-work-package-this-round) | ≤ 2026-09-30 | Record |
| [Apty debug bridge: what actually shipped in this pass, and what's still open](docs/archive/DECISIONS.md#apty-debug-bridge-what-actually-shipped-in-this-pass-and-whats-still-open) | ≤ 2026-09-30 | Record |
| [Apty debug bridge (service-worker logs + connected-app console logs): WP0 findings and the ADRs they justify](docs/archive/DECISIONS.md#apty-debug-bridge-service-worker-logs--connected-app-console-logs-wp0-findings-and-the-adrs-they-justify) | ≤ 2026-09-30 | Accepted |
| [Apty DOM Health frame-addressing uses `chrome.webNavigation`, not `chrome.debugger`/CDP — and click-based state discovery is opt-in, off by default](docs/archive/DECISIONS.md#apty-dom-health-frame-addressing-uses-chromewebnavigation-not-chromedebuggercdp--and-click-based-state-discovery-is-opt-in-off-by-default) | ≤ 2026-09-30 | Accepted |
| [Apty DOM Health uses two snapshots and a fixed weighted rule engine, not a persistent recorder or an LLM-scored heuristic](docs/archive/DECISIONS.md#apty-dom-health-uses-two-snapshots-and-a-fixed-weighted-rule-engine-not-a-persistent-recorder-or-an-llm-scored-heuristic) | ≤ 2026-09-30 | Accepted |
| [`run_console_command` executes scoped JS via the existing CDP debugger session, not a new execution architecture](docs/archive/DECISIONS.md#run_console_command-executes-scoped-js-via-the-existing-cdp-debugger-session-not-a-new-execution-architecture) | ≤ 2026-09-30 | Accepted |
| [Apty Client resource inspection uses cross-extension messaging, not `chrome.debugger` — verified, not assumed](docs/archive/DECISIONS.md#apty-client-resource-inspection-uses-cross-extension-messaging-not-chromedebugger--verified-not-assumed) | ≤ 2026-09-30 | Accepted |
| [Investigation-aware network capture was reimplemented fresh on `main`, not merged from PR #11](docs/archive/DECISIONS.md#investigation-aware-network-capture-was-reimplemented-fresh-on-main-not-merged-from-pr-11) | ≤ 2026-09-30 | Accepted |
| [The autonomous orchestrator is a recommend+guardrail layer the model consults, not a second execution engine](docs/archive/DECISIONS.md#the-autonomous-orchestrator-is-a-recommendguardrail-layer-the-model-consults-not-a-second-execution-engine) | ≤ 2026-09-30 | Accepted |
| [Unify the Apty component model at the investigation layer, not the evidence layer](docs/archive/DECISIONS.md#unify-the-apty-component-model-at-the-investigation-layer-not-the-evidence-layer) | ≤ 2026-09-30 | Accepted |
| [Removed `debugger-manager.ts`'s extension-iframe deletion outright, no replacement mechanism](docs/archive/DECISIONS.md#removed-debugger-managertss-extension-iframe-deletion-outright-no-replacement-mechanism) | ≤ 2026-09-30 | Accepted |
| [Why no external investigation orchestration loop this session](docs/archive/DECISIONS.md#why-no-external-investigation-orchestration-loop-this-session) | ≤ 2026-09-30 | Record |
| [Investigation planner is a deterministic pattern registry, not a second LLM call](docs/archive/DECISIONS.md#investigation-planner-is-a-deterministic-pattern-registry-not-a-second-llm-call) | ≤ 2026-09-30 | Accepted |
| [The "no unverified confirmed diagnosis" guard lives in the store, not the tool](docs/archive/DECISIONS.md#the-no-unverified-confirmed-diagnosis-guard-lives-in-the-store-not-the-tool) | ≤ 2026-09-30 | Accepted |
| [`InvestigationSession` is a new, separate store — not bolted onto `Session`/`ConversationData`](docs/archive/DECISIONS.md#investigationsession-is-a-new-separate-store--not-bolted-onto-sessionconversationdata) | ≤ 2026-09-30 | Accepted |
| [The side panel UI reads evidence/investigation stores directly, not through a message bus](docs/archive/DECISIONS.md#the-side-panel-ui-reads-evidenceinvestigation-stores-directly-not-through-a-message-bus) | ≤ 2026-09-30 | Accepted |
| [Investigation lifecycle changes go through explicit tools, not implicit inference](docs/archive/DECISIONS.md#investigation-lifecycle-changes-go-through-explicit-tools-not-implicit-inference) | ≤ 2026-09-30 | Accepted |
| [Friendly tool-call names reuse the existing i18n `tools.*` translation layer](docs/archive/DECISIONS.md#friendly-tool-call-names-reuse-the-existing-i18n-tools-translation-layer) | ≤ 2026-09-30 | Accepted |
| [No new UI framework/design system](docs/archive/DECISIONS.md#no-new-ui-frameworkdesign-system) | ≤ 2026-09-30 | Accepted |
| [No RAG layer, ever, in this repo](docs/archive/DECISIONS.md#no-rag-layer-ever-in-this-repo) | ≤ 2026-09-30 | Amended by D-KB1: KB card retrieval for a finding or symptom only |
| [Apty diagnostics are honest stubs, not fake implementations](docs/archive/DECISIONS.md#apty-diagnostics-are-honest-stubs-not-fake-implementations) | ≤ 2026-09-30 | Accepted |
| [Config lives in `chrome.storage.local`, seeded from build-time env, not read directly from `import.meta.env` in browser-runtime](docs/archive/DECISIONS.md#config-lives-in-chromestoragelocal-seeded-from-build-time-env-not-read-directly-from-importmetaenv-in-browser-runtime) | ≤ 2026-09-30 | Accepted |
| [BYOK only, no proxy fallback (carried over from the prior session)](docs/archive/DECISIONS.md#byok-only-no-proxy-fallback-carried-over-from-the-prior-session) | ≤ 2026-09-30 | Accepted |
| [Kept AIPex's generic browser/tab/tool infrastructure; did not rename internal identifiers](docs/archive/DECISIONS.md#kept-aipexs-generic-browsertabtool-infrastructure-did-not-rename-internal-identifiers) | ≤ 2026-09-30 | Accepted |
| [`get_network_diagnostics` / `get_runtime_diagnostics` use a bounded live capture window, not a persistent recorder](docs/archive/DECISIONS.md#get_network_diagnostics--get_runtime_diagnostics-use-a-bounded-live-capture-window-not-a-persistent-recorder) | ≤ 2026-09-30 | Accepted |
| [Redaction is pattern-based, not a full DLP system](docs/archive/DECISIONS.md#redaction-is-pattern-based-not-a-full-dlp-system) | ≤ 2026-09-30 | Accepted |
| [Console/runtime event classification is a fixed regex taxonomy, applied after redaction, not a second LLM call or an ML model](docs/archive/DECISIONS.md#consoleruntime-event-classification-is-a-fixed-regex-taxonomy-applied-after-redaction-not-a-second-llm-call-or-an-ml-model) | ≤ 2026-09-30 | Accepted |
| [WP1.7 (always-on `<all_urls>` MAIN-world console-bridge content script): owner decision — keep all-sites for now](docs/archive/DECISIONS.md#wp17-always-on--main-world-console-bridge-content-script-owner-decision--keep-all-sites-for-now) | 2026-10-01 | Amended by B5: the page script can be turned off or excluded per site |
| [v7 WP1 round: scoped to concrete correctness fixes, not the full peer-client rewrite](docs/archive/DECISIONS.md#v7-wp1-round-scoped-to-concrete-correctness-fixes-not-the-full-peer-client-rewrite) | 2026-10-06 | Accepted |
| [v7 WP4 H2: pnpm.overrides for dependency vulnerabilities](docs/archive/DECISIONS.md#v7-wp4-h2-pnpmoverrides-for-dependency-vulnerabilities) | 2026-10-07 | Accepted |
| [v7 WP4 B5: CI workflow fixes](docs/archive/DECISIONS.md#v7-wp4-b5-ci-workflow-fixes) | 2026-10-07 | Accepted |
| [v7 WP4 B3: skill sandbox — opt-in gate instead of a full rewrite](docs/archive/DECISIONS.md#v7-wp4-b3-skill-sandbox--opt-in-gate-instead-of-a-full-rewrite) | 2026-10-07 | Accepted |
| [v7 WP5: automatic LLM retry/backoff, scoped narrower than "everything recoverable"](docs/archive/DECISIONS.md#v7-wp5-automatic-llm-retrybackoff-scoped-narrower-than-everything-recoverable) | 2026-10-07 | Accepted |
| [v7 WP6: scoped to the 3 items verifiable without live-provider or live-browser testing](docs/archive/DECISIONS.md#v7-wp6-scoped-to-the-3-items-verifiable-without-live-provider-or-live-browser-testing) | 2026-10-07 | Accepted |
| [v7 WP4 follow-up: extending the approval gate to fill_*/computer/downloads](docs/archive/DECISIONS.md#v7-wp4-follow-up-extending-the-approval-gate-to-fill_computerdownloads) | 2026-10-07 | Accepted |
| [v7 M4: ZIP import caps, and a stale type shim that was quietly widening fflate's real types](docs/archive/DECISIONS.md#v7-m4-zip-import-caps-and-a-stale-type-shim-that-was-quietly-widening-fflates-real-types) | 2026-10-07 | Accepted |
| [v7 M5: optional_permissions for bookmarks/history/management, and a dead keyboard shortcut](docs/archive/DECISIONS.md#v7-m5-optional_permissions-for-bookmarkshistorymanagement-and-a-dead-keyboard-shortcut) | 2026-10-07 | Accepted |
| [v7 WP4 dead-code cleanup: a live undisclosed third-party fetch, an unreachable external-message handler, and an incorrectly-scoped "aipex-* identifiers" item](docs/archive/DECISIONS.md#v7-wp4-dead-code-cleanup-a-live-undisclosed-third-party-fetch-an-unreachable-external-message-handler-and-an-incorrectly-scoped-aipex--identifiers-item) | 2026-10-08 | Accepted |
| [v7 WP4: leveled logger — built, not adopted at the 523 existing call sites](docs/archive/DECISIONS.md#v7-wp4-leveled-logger--built-not-adopted-at-the-523-existing-call-sites) | 2026-10-07 | Superseded (logger adopted, below) |
| [Logger adopted; skills lose CDN imports; MCP token moves to the handshake](docs/archive/DECISIONS.md#logger-adopted-skills-lose-cdn-imports-mcp-token-moves-to-the-handshake) | 2026-10-08 | Accepted |
| [Truncated JSON: an unterminated sensitive value is redacted to the end](docs/archive/DECISIONS.md#truncated-json-an-unterminated-sensitive-value-is-redacted-to-the-end) | 2026-10-15 | Accepted |
| [No Agent-side webRequest recorder for the Apty Client's calls](docs/archive/DECISIONS.md#no-agent-side-webrequest-recorder-for-the-apty-clients-calls) | 2026-10-18 | Accepted |
| [DOM Config: a deterministic engine turns DOM analysis runs into Apty DOM settings](docs/development/dom-config.md#decision-record) | 2026-10-23 | Accepted |
| [D-KB1: KB card retrieval supersedes "no RAG" for findings and symptoms only](docs/tasks/kb-rag/decisions.md#d-kb1-card-retrieval-supersedes-no-rag-for-findings-and-symptoms-only) | 2026-11-06 | Accepted |
| [D-KB2: the KB reaches SEs as a local pack they import, never through this public repository](docs/tasks/kb-rag/decisions.md#d-kb2-the-kb-reaches-ses-as-a-local-pack-they-import) | 2026-11-06 | Accepted |
| [D-KB3: KB retrieval is keyword (BM25) first, dense vectors only on a measured gain](docs/tasks/kb-rag/decisions.md#d-kb3-keyword-retrieval-first) | 2026-11-06 | Accepted |
| [D-KB4: KB cards are pages labelled `rag-card` in space JA, 5.x only](docs/tasks/kb-rag/decisions.md#d-kb4-cards-are-pages-labelled-rag-card-in-space-ja) | 2026-11-06 | Amended 2026-11-07: the "RAG Card:" pages under RAG Answer Cards; 2026-11-09 by D-KB6: 4.x and common too |
| [D-KB5: the KB owner builds and distributes packs](docs/tasks/kb-rag/decisions.md#d-kb5-the-kb-owner-builds-and-distributes-packs) | 2026-11-06 | Accepted |
| [D-KB6: 4.x cards are in scope, one pack per Apty version](docs/tasks/kb-rag/decisions.md#d-kb6-4x-cards-are-in-scope) | 2026-11-09 | Accepted; amends D-KB4 |
| [D-KB7: the Agent diagnoses 4.x tenants from 4.x code](docs/tasks/kb-rag/decisions.md#d-kb7-the-agent-diagnoses-4x-tenants) | 2026-11-09 | Accepted |
| [D-KB8: retrieval quality gate per version](docs/tasks/kb-rag/decisions.md#d-kb8-retrieval-quality-gate-per-version) | 2026-11-09 | Accepted |
| [D-KB9: 4.x evidence from page capture and the service-worker HAR; the Client bridge in apty-assist](docs/tasks/kb-rag/decisions.md#d-kb9-how-the-agent-gets-a-4x-tenants-calls) | 2026-11-09 | Accepted |
| [D-SEC1: KB text never reaches a model by default; demo packs excepted](docs/tasks/kb-rag/decisions.md#d-sec1-kb-text-never-reaches-a-model-by-default) | 2026-11-10 | Accepted |
| [D-SEC2: an admin policy in managed storage beats user settings](docs/tasks/kb-rag/decisions.md#d-sec2-admin-policy-beats-user-settings) | 2026-11-10 | Accepted |
| [D-SEC3: redaction never weaker than Standard while an Apty KB pack is loaded](docs/tasks/kb-rag/decisions.md#d-sec3-no-redaction-off-while-an-apty-kb-pack-is-loaded) | 2026-11-10 | Accepted |
| [D-SEC4: approved AI destinations are provider, origin and model allow-lists](docs/tasks/kb-rag/decisions.md#d-sec4-an-approved-destination-is-a-provider-origin-and-model-allow-list) | 2026-11-10 | Accepted |
| [D-SEC5: the MCP bridge gets no KB text unless the policy allows it](docs/tasks/kb-rag/decisions.md#d-sec5-the-mcp-bridge-gets-no-kb-text-unless-the-policy-allows-it) | 2026-11-10 | Accepted |
| [D-SEC6: a local record of every model request that carried KB text](docs/tasks/kb-rag/decisions.md#d-sec6-a-local-record-of-every-request-that-carried-kb-text) | 2026-11-10 | Accepted |
| [D-SEC7: an organization gateway is the preferred AI destination](docs/tasks/kb-rag/decisions.md#d-sec7-an-organization-gateway-is-the-preferred-destination) | 2026-11-10 | Accepted |
| [D-SEC8: a KB pack is used only when a trusted key signed it](docs/tasks/kb-rag/decisions.md#d-sec8-a-kb-pack-is-used-only-when-a-trusted-key-signed-it) | 2026-11-12 | Proposed with K23 |
| [D-SEC9: trusted pack keys are built in or set by policy; a policy can revoke any](docs/tasks/kb-rag/decisions.md#d-sec9-trusted-keys-are-built-in-or-set-by-policy-and-a-policy-can-revoke-any) | 2026-11-12 | Proposed with K23 |
| [D-SEC10: a demo pack is one signed with the demo key on a .invalid site](docs/tasks/kb-rag/decisions.md#d-sec10-a-demo-pack-is-one-signed-with-the-demo-key-on-a-invalid-site) | 2026-11-12 | Proposed with K23 |
| [D-SEC11: every KB pack expires](docs/tasks/kb-rag/decisions.md#d-sec11-every-pack-expires) | 2026-11-12 | Proposed with K23 |
| [D-CASE1: cases, bundles and feedback stay on the device](docs/tasks/kb-rag/decisions.md#d-case1-cases-bundles-and-feedback-stay-on-the-device) | 2026-11-12 | Accepted with K25 |
| [D-CASE2: what a support bundle may and may not contain](docs/tasks/kb-rag/decisions.md#d-case2-what-a-support-bundle-may-and-may-not-contain) | 2026-11-12 | Accepted with K25 |
| [D-DEL1: a managed policy names where each version's pack comes from](docs/tasks/kb-rag/decisions.md#d-del1-a-managed-policy-names-where-each-versions-pack-comes-from) | 2026-11-13 | Proposed with K26 |
| [D-DEL2: packs are fetched with the SE's own session](docs/tasks/kb-rag/decisions.md#d-del2-packs-are-fetched-with-the-ses-own-session) | 2026-11-13 | Proposed with K26 |
| [D-DEL3: scheduled builds sign with a separate CI key](docs/tasks/kb-rag/decisions.md#d-del3-scheduled-builds-sign-with-a-separate-ci-key) | 2026-11-13 | Proposed with K26 |
| [D-DEL4: packs are hosted on an internal HTTPS host behind Apty SSO](docs/tasks/kb-rag/decisions.md#d-del4-packs-are-hosted-on-an-internal-https-host-behind-apty-sso) | 2026-11-13 | Proposed with K26 |
| [D-DEL5: a policy-sourced version is policy-managed](docs/tasks/kb-rag/decisions.md#d-del5-a-policy-sourced-version-is-policy-managed) | 2026-11-13 | Proposed with K26 |
| [D-DEL6: a fetched pack never downgrades the stored one](docs/tasks/kb-rag/decisions.md#d-del6-a-fetched-pack-never-downgrades-the-stored-one) | 2026-11-13 | Proposed with K26 |
| [D-DEL7: when the extension checks for a new pack](docs/tasks/kb-rag/decisions.md#d-del7-when-the-extension-checks-for-a-new-pack) | 2026-11-13 | Proposed with K26 |
| [D-DEL8: what CI must pass before it publishes a pack](docs/tasks/kb-rag/decisions.md#d-del8-what-ci-must-pass-before-it-publishes-a-pack) | 2026-11-13 | Proposed with K26 |
| [D-CHK1: tooltips, launchers and validations get their own check pack](docs/tasks/kb-rag/decisions.md#d-chk1-tooltips-launchers-and-validations-get-their-own-check-pack) | 2026-11-13 | Proposed with K26 |
| [D-CHK2: a rule without a published card cites a draft and is capped](docs/tasks/kb-rag/decisions.md#d-chk2-a-rule-without-a-published-card-cites-a-draft-and-is-capped) | 2026-11-13 | Proposed with K26 |
| [D-CHK3: 4.x element and readiness rules follow player3.0](docs/tasks/kb-rag/decisions.md#d-chk3-4x-element-and-readiness-rules-follow-player30) | 2026-11-13 | Proposed with K26 |
| [D-DOM1: a DOM Config capture may be kept on the device](docs/tasks/kb-rag/decisions.md#d-dom1-a-dom-config-capture-may-be-kept-on-the-device) | 2026-11-13 | Proposed with K26 |
| [D-DR1: no readiness grade without fresh-document persistence](docs/tasks/dom-readiness/decisions.md#d-dr1-no-readiness-grade-without-fresh-document-persistence) | 2026-12-12 | Proposed with DR1 |
| [D-DR2: Baseline is 5.x defaults plus the preset, or the tenant's config](docs/tasks/dom-readiness/decisions.md#d-dr2-baseline-is-5x-defaults-plus-the-preset-or-the-tenants-config) | 2026-12-12 | Proposed with DR1 |
| [D-DR3: dimension weights, unverified until calibrated](docs/tasks/dom-readiness/decisions.md#d-dr3-dimension-weights-unverified-until-calibrated) | 2026-12-12 | Proposed with DR1 |
| [D-DR4: gates G1–G5 cap the grade at Blocked](docs/tasks/dom-readiness/decisions.md#d-dr4-gates-g1g5-cap-the-grade-at-blocked) | 2026-12-12 | Proposed with DR1 |
| [D-DR5: verification is on by default and can be skipped](docs/tasks/dom-readiness/decisions.md#d-dr5-verification-is-on-by-default-and-can-be-skipped) | 2026-12-12 | Proposed with DR1 |
| [D-DR6: `maxZIndex` is never exported](docs/tasks/dom-readiness/decisions.md#d-dr6-maxzindex-is-never-exported) | 2026-12-12 | Proposed with DR1 |
| [D-DR7: Attribute Value rules on `name` go to manual review](docs/tasks/dom-readiness/decisions.md#d-dr7-attribute-value-rules-on-name-go-to-manual-review) | 2026-12-12 | Proposed with DR1 |
| [D-DR8: the kept capture is minimised](docs/tasks/dom-readiness/decisions.md#d-dr8-the-kept-capture-is-minimised) | 2026-12-12 | Proposed with DR1 |
| [D-DR9: DOM Config and DOM Health share one capture](docs/tasks/dom-readiness/decisions.md#d-dr9-dom-config-and-dom-health-share-one-capture) | 2026-12-12 | Proposed with DR1 |
| [D-DR10: rollout behind `domReadinessV2`, with versioned scores](docs/tasks/dom-readiness/decisions.md#d-dr10-rollout-behind-domreadinessv2-with-versioned-scores) | 2026-12-12 | Proposed with DR1 |
| [D-DR11: pilot exit criteria for turning the flag on by default](docs/tasks/dom-readiness/decisions.md#d-dr11-pilot-exit-criteria-for-turning-the-flag-on-by-default) | 2026-12-12 | Proposed with DR1 |
| [D-DR12: q is compared only where both selections find the element](docs/tasks/dom-readiness/decisions.md#d-dr12-q-is-compared-only-where-both-selections-find-the-element) | 2026-12-13 | Proposed with DR1 |
