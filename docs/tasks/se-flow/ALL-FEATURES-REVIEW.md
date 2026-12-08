# All features review: every SE-flow feature, 4.x and 5.x

Running record for the owner's review of the work under
[`ALL-FEATURES.md`](ALL-FEATURES.md) (the master prompt of 2026-12-04).
It continues [`PHASE-1-REVIEW.md`](PHASE-1-REVIEW.md), whose sections,
decisions and condition map stand. It is filled in as each item lands,
and the final hand-over completes every section.

Branch `phase1-4x`, from `0692d69` (Phase 1 accepted by the owner on
2026-12-04).

## 1. Commits per item

| Item | Commit | Summary |
|---|---|---|
| Start | `2e351b7` | `ALL-FEATURES.md` (the prompt, verbatim) and this review |
| P1c Q1 | `8f0db93` | SCR-15 / SCR-02: a script the redaction cut is "?", never a parse fault (owner Q1) |
| P1c Q2 | `d649b8f` | `screenToken` / `screenTokenFunction` kept beside the redacted JSON for ST5-08 and SEL-14 only; redacted on every path out (owner Q2) |
| P1c Q5 | `e5e33ca` | Inferred → candidate in one place (agent-core `apty/coverage/inferred.ts`); D-03, D-18, D-22, SCR-03/5x and SCR-14/4x are candidates (owner Q5) |
| P1c Q6 | `e6aee97` | `dapty-check` E2E: the follow-up asks what the card means, so it reaches the model; the routing is unchanged (owner Q6) |
| P1c perf | `7a288fd` | KB index build in the panel: median 348 → 225 ms against the 300 ms budget, with identical results (step 1, `perf-budgets`) |
| P1c layout | `1131796` | E2E `runAxe` finishes CSS transitions instead of waiting on them; `panel-layout` no longer hangs (step 1) |
| P1c D-08/D-10 | `5dfd894` | D-08: the F4-74 "?" row says a framed step's custom-script condition runs in the top page only; D-10 stays partial, with the reason (step 3) |
| P1c partials | `4d8f893` | The 4.x local-midnight stamp tested with explicit zones; WNV-07 and the MCP bridge's regex worker recorded (step 4) |
| P1c drift | `9f105ec` | Drift against the Apty branches' heads: the release branch matches every pin; `development` changes one rule (W5-51), recorded (step 5); 5.x smoke not run (step 6) |
| P2 inventory | `1a3fc57` | Phase 2 condition list: 50 new conditions (5.x 28, 4.x 22) with hashed citations at the pins, and 11 Phase 1 conditions reused, under `phases["2"]` (step 1) |
| P2 schema mirrors | `99863a5` | Why the player drops a tooltip, launcher, validation, disable group or popup (5.x, from the read schemas), and the 4.x tooltip, validation and launcher faults that change what the player shows (step 2) |
| P2 TP5 | `2d63f28` | 5.x tooltip rows (`tooltip-5x.ts`): TI5-01, T5-02, T5-04/T5-06, T5-05, T5-07; T5-01 through the schema cause, T5-03 through the content check; the synthetic tooltip fixture given the read-schema fields (step 3) |
| P2 LN5 | `65e3712` | 5.x launcher rows (`launcher-5x.ts`): TI5-01, L5-02 (target published, its name, its own audience), L5-03, L5-04, L5-05; L5-01 and L5-06 through the content check and the schema cause; the launcher fixture given the read-schema fields (step 3) |
| P2 VD5 | `8eb7c0b` | 5.x validation rows (`validation-5x.ts`): the field, each validator read (regex compiled in the worker, custom script through acorn), the disable group's source and block; `validator-5x` / `validator-4x` acorn wrappers; `withValidatorRegex` (step 3) |
| P2 TP4 | `aef0b2f` | 4.x tooltip rows (`tooltip-4x.ts`) on the shared 4.x item gates (`item-gates-4x.ts`: schedule, frame, element, rule, segments), which flow-4x now uses for its schedule and segments (step 3) |
| P2 LN4 | `7a1ce6c` | 4.x launcher rows (`launcher-4x.ts`): the target, the schedule, page and element as three L4-02 rows, the locale with no fallback, the rule, the segments taken together, the click (step 3) |
| P2 VD4 | `0e42b9e` | 4.x validation rows (`validation-4x.ts`): the gates (an empty zone is Local), each validator read (regex in the worker, custom script through acorn as ES2018), D-12, the message, the disable set's page and block; `withValidatorRegex` in the 4.x prepare (step 3) |
| P2 enabled symptoms | `044dfb3` | One enabled-symptoms set (agent-core `ENABLED_SYMPTOMS`, phase by phase) replaces `PHASE1_SYMPTOMS`; `CASE_SYMPTOMS` is derived from it, so S-TOOLTIP, S-LAUNCHER and S-VALIDATION take the intake and run as a case, and C-5 (published after load) reads for them (step 4) |
| P2 element and language | `9bda515` | The tool groups get the element probe (5.x: the element check's lookup of the item's own element; 4.x: the page probe under `tooltip-<id>` / `launcher-<id>` / `validation-<id>`) and the language the SE named; A-10 looks in the item kind's list (step 4) |
| P2 wording, Ask Dapty, copy | `74808c9` | Routing for a validation that does not run or hold its button and a button that does nothing, the union for several kinds; Ask Dapty (and so the KB-cards gate) for every case symptom, the item's kind in the question; the en and zh card title for validations (step 4) |
| P2 E2E matrix | `643c47f` | `se-flow-phase2-5x` (9) and `se-flow-phase2-4x` (8): a case per symptom and version, one per decided cause family, the union, A-10 for an item, IDs given against found, a bare how-to, Re-check flipping a row (step 5) |
| Checkpoint 2 | the commit after the E2E matrix | `audit:apty-coverage` checks phases 1 and 2 (`--phase 1,2`); the uncited files under the Phase 2 directories read; the hand-test script (step 6) |
| FINISH-ALL start | `024eafd` | `FINISH-ALL.md` (the prompt, verbatim) and its index line |
| Step 0 D-01 | the commit after the start | The 4.x segment-js rows say what `window.var.js` does: a CSP block, a function or a plain value give the segments `{}` (keys and Custom user IDs read nothing); D-01 is a possible reason only where no reply comes (no `window.var.js`, or a non-cloneable result with the inline copy present, inferred) |
| P3 inventory | `0ee5ec5` + the next commit (uncited files, 4 more conditions) | Phase 3 condition list: 59 new conditions (5.x 31, 4.x 28) with hashed citations at the pins, 27 reused, under `phases["3"]`; A5-08, C-22 and K5-11 corrected (step 1) |
| P3 C-19 inferred | `ee0e9be` | C-19 on the inferred list (its popup-blocked row is a candidate); `inferred.test.ts` failed at `5b7eb14`, the docs-only push having skipped preflight |
| P3 schema mirrors | the commit after `ee0e9be` | Why the player drops an announcement (a button, the schedule), checklist, knowledge content, tag, label, theme or template (5.x, read schemas), and the 4.x announcement crash (A4-15), onboarding task and knowledge content without the locale (step 2) |
| P3 reach audit | the commit after the schema mirrors | Owner addition (2026-12-05): from phase 3, `check-apty-coverage.mjs --phase` fails a listed condition with no rule, a rule no source file names, no `symptoms` of the phase, or a `group` those symptoms do not run (read from `symptoms.ts`) |
| P3 AN5 | the commit after the reach audit | The 5.x announcement rows: A5-02 text or layout, A5-04 Later, A5-05 / A5-06 the user's record and the repeat schedule, A5-07 one at a time, A5-08 the link; A5-03 is the content check's segment and rule rows |
| P3 CL5 | the commit after AN5 | The 5.x checklist rows: C5-04 name, CL5-W5-72 item targets (a Phase 3 row of its own for the reused W5-72 / C5-02 / C5-03), C5-05 ticks from the user's record, C-13 the checklist tab |
| P3 KC5 + WL5 | the commit after CL5 | The 5.x knowledge content rows (K5-01, K5-02, K5-04, K5-05, K5-06, C-19; K5-03 is the content check's) and the widget list rows for S-KC and S-LIST (K5-08…K5-11, C-22); S-KC also runs the Widget and Launch groups |
| P3 LO5 | the commit after KC5 + WL5 | The 5.x widget language (G5-13) and the per-field English fallback (G5-14); the case run hands the decided language to T5-02 and L5-03, closing the Phase 2 language gap |
| P3 popup rows | the commit after LO5 | AN5-P5-01: a layout-linked announcement's layout text in the reader's language, English, or none (the reused P5-01, a Phase 3 row of its own) |
| P3 UH5 | `5bc982e4` | Saves, reminders and chats: the reused C-2 / C-3 (C-12) / C-4 run for S-SAVE and S-REMIND; C-11 reminders; C-20 Ask Dapty chats for S-DAPTY |
| P3 audit: helper-built rules | `d5e6f877` | The reach audit names a rule a 4.x shared helper builds from its family and condition (`ruleRow(g, "A4-09")` with `family: "AN4"`), so these rows, and Phase 2's TP4-T4-04, LN4-L4-03 and VD4-V4-04, are not read as unnamed |
| P3 AN4 | `2de967a8` | The 4.x announcement rows A4-01…A4-16, wired into the 4.x case run for S-ANNOUNCE and S-LINK; A4-15, an announcement the player drops for missing text, gets its own row instead of silence |
| P3 KC4 | `961e8516` | The 4.x knowledge content rows K4-01…K4-08 for S-KC, S-LIST and S-LINK, with D-29 (tags), D-30 (most-used, favourites) and D-31 (search) as knowledge content reads them: Phase 3 rows of their own (KC4-D-29…31) beside the flow rows |
| P3 ON4 | `b96af876` | The 4.x onboarding rows O4-01…O4-06 for S-ONBOARD; S-ONBOARD also runs the Audience and User history groups |
| P3 LO4 | `4849bb82` | The 4.x language picker (G4-05) for S-LOCALE; the reused G4-04 (LD4-G4-04, the load group's language row) is run by S-LOCALE |
| P3 AC4 | `a2ec6364` | The 4.x activities (D-36) for S-SCRIPT: off by flag or self-hosted; on, a count, and a named activity's start event and exit-only rules and scripts (info only: the user sees nothing) |
| P3 theme rows | `30b9d860` | D-11 custom CSS (a "<" in it breaks the rules after it, a candidate reproduced with the player's sanitizer), D-40 the theme source, C-21 5.x fonts and the closed widget's look; Platform group, for S-PAGE and S-WIDGET |
| P3 reused D-28 / D-39 | `68813764` | LO4-D-39 (DetectLocaleOnDomChange) and LO4-D-28 (publishing off: a language change reloads content from the legacy API) for S-LOCALE: the reused flow rows were about flows and workflow play |
| P3 reused K5-07 | `b812178c` | WL5-K5-07 for S-KC: labels group workflows only, so knowledge content stays in the main list (the reused LI5-02 is a workflow row) |
| P3 audit: no row | `fa71c575` | C-23 / C-24 carry `noRow` (why), which the reach check accepts |
| P3 reused: the rest | the commit after the audit | The remaining reused conditions name the Phase 3 symptom that runs their rule (and, for W5-19, D-14 and D-32, the Phase 3 row) |
| P3 router: enabled set | the commit after the reused conditions | Every symptom is enabled (`PHASE_SYMPTOMS` phase 3: the twelve Phase 3 symptoms); `CASE_SYMPTOMS` is every symptom but S-WIDGET; S-DAPTY takes the intake and runs as a case |
| P3 router: wording | the commit after the enabled set | Routes the Phase 3 wording: a link or permalink (S-LINK), Save for later (S-SAVE), a reminder (S-REMIND), a custom script or activity (S-SCRIPT), onboarding tasks (S-ONBOARD), the language (S-LOCALE); else an announcement, checklist or KC named with any negative, or one that keeps showing (the union fallback). "KC" names knowledge content |
| P3 router: Ask Dapty and titles | the commit after the wording | The Ask Dapty question names each Phase 3 kind or feature; the card titles name S-LINK, S-SAVE, S-REMIND, S-LOCALE and S-ONBOARD (en, zh), with an item named or not |
| P3 page reads | the commit after the titles | 5.x: the host page's Later key and `<html lang>` (A5-04, G5-13); 4.x: the announcements dismissed this session (A4-08). The 5.x "dialog open" is not readable (§7) |
| P3 A-10 items | the commit after the page reads | A-10 looks in each Phase 3 kind's own list: announcement.json, knowledge-content.json, 5.x checklist.json, 4.x onboarding.json (4.x KC and tasks by their own name matchers); S-SAVE, S-REMIND and S-LINK in the workflow list; no list for a symptom with no item |
| P3 A5-07 dialog | the commit after the step 4 hand-off | The page reads the marker of each dialog A5-07 counts inside Apty's open shadow roots; another dialog open is a candidate, never ✗; the announcement's own marker does not count |
| P3 user file in a case | the commit after A5-07 | A case that runs User history (S-AUTO, S-ANNOUNCE, S-CHECKLIST, S-ONBOARD, S-SAVE, S-REMIND) reads `users/{userId}.json` once, on both versions, and its groups read it; before, only the 5.x S-AUTO pack read it, so the Phase 3 user-history rows always said "not read" |
| IDs given: one read per file | `4d274009` | With all three IDs given, a case's first pass reuses a file the case read moments earlier (the intake reads `app-data.json` for the page's user) instead of asking again, as the page-matched path does (15 s); Re-check still asks again (found by the Phase 3 E2E) |
| P3 router: union fallback | `e06842a7` | "the popup keeps showing", "my progress is lost" and "the link does nothing" (FINISH-ALL step 4's examples) run their union; before, no route |
| P3 router: item name | `26dc7e0e` | The Phase 3 wording reads the message without the item's quoted name: the announcement "Quarter close reminder" no longer adds S-REMIND (found by the E2E) |
| P3 LO4 language | `394a1d2a` | The language the SE names ("instead of French") reaches the 4.x case as the page's `language`, ahead of the item's name, so G4-05 decides it; before, only a query that was itself a language matched (found by the E2E) |
| P3 LO5 exact name | `b6a331b7` | G5-14: with matches in several item files, the one exact match (ID or full name) is the item: "Create a lead" is the workflow, not the launcher "Start: Create a lead" (found by the E2E) |
| Checkpoint 3 | `4de0272d` | `audit:apty-coverage` checks phases 1, 2 and 3 (`--phase 1,2,3 --pinned`); the full E2E; the hand-test script (step 6) |
| P3 E2E matrices | `42dc8374` | `se-flow-phase3-5x` (15 cases) and `se-flow-phase3-4x` (13): one per Phase 3 symptom and version, one per decided cause family, every reused condition's row or its covering line; each case also asserts the user file (GET at most once, never written) and that no `sessionStorage` value reaches the card, storage or a model (step 5) |
| E2E dapty-cdn host | `f87dff77` | The test's fake content host answers a path with nothing published as the shared kit's does (a 200 with the JSON not-found page); assertions unchanged (Checkpoint 3) |
| P3 step 5: the brief's cases | `b42c8a79` | Six cases per version: the union, A-10 with a second matching application, IDs given and found, a bare how-to, Re-check flipping a row; each with the user-file and `sessionStorage` checks |
| P4 step 2: uncited files | the commit after Checkpoint 3 | The 90 Apty files no range cites are each read and recorded in the manifest's `examined` list (verdict, pin, whole-file hash); the audit counts them as mapped and names one that changed. No unexamined file remains |
| P4 step 1: the Client config read | the commit after step 2 | The tab reads a Client's web-accessible config with a 3 s abort, a 256 KB cap and no credentials; before, a silent or huge file named by the page could hold the probe |
| P4 step 1: redaction tests | the commit after the Client config read | A test per new evidence field (the user file, themes, the 4.x CSS, both `sessionStorage` readers) that a synthetic email and token never come out |
| P4 step 1: knip | the commit after the redaction tests | `knip --strict` passes: three exports nothing reaches lose `export`; exports only tests import are tagged `@internal` |
| P4 step 5: drift guard | the commit after knip | `watch` in the coverage manifest: nine development-only Apty commits; a release branch holding a "change" commit (W5-51, A5-06) fails `audit:apty-coverage` / `audit:apty-drift`. D-10 wording confirmed; the `offscreen` trade-off written |
| P4 step 7: docs | the commit after the drift guard | The SE guide (what to type per symptom, ✓ ✗ ?, possible causes, IDs, user ID, Re-check, Ask AI anyway); `release.md`; STATUS (Phases 2 to 4, two stale K26 rows); PRIVACY (the user file's path holds the user's ID; what a case reads on the page; Ask Dapty for every case but the widget check); SECURITY (the user file, bounded page reads); ORG_POLICY (Ask Dapty scope) |
| P4 step 3: budgets | the commit after the docs | Each SE-flow case measures requests, bytes, the largest file, the most at once and the times to the intake, first row and result. `assertCleanCase` asserts §3.2 (40 requests, 6 at once, 5 MB / 25 MB) and loose time bounds; `report:se-flow-budgets` prints the table from a run with `SE_FLOW_BUDGETS` |
| P4 step 4: long names | the commit after the budgets | At 320 px, an 80-character unbroken item name wrapped nowhere in the check card's title and gate rows and ran past the card; both break words now. The new `se-flow-a11y-5x` E2E: the checklist, the intake and the result with axe in both themes, the whole case by keyboard, every control named |
| P4 step 4: Ask AI anyway by keyboard | the commit after the long names | `kb-unknown-setting`: Shift+Tab to Ask the AI anyway and Enter make the one model request |
| P4 step 6: every content kind | the commit after Ask AI by keyboard | `smoke-real-tenant.mjs --every-kind` reads each application and environment content kind, 5.x and 4.x, once with the player's stamp; status, name and shape only, a script only its length; the lists are tested equal to the catalogue |
| P4 step 6: Ask Dapty live | the commit after every content kind | `live-ask-dapty.mjs` (opt-in, `APTY_LIVE_ASK_DAPTY=1`): one synthetic question as the Agent sends it; status, timing, bytes and whether an answer came |
| P4 step 6: Model A/B live | the commit after Ask Dapty live | `live-model-ab.mjs` (opt-in, `APTY_LIVE_MODELS=1`, keys from the environment): the Agent's prompt to both slots, agent-core's quality check and fallback reasons; counts and timing only |
| P4 step 8: registry `--out` | the commit after Model A/B live | `rule-registry.mjs --out <file>` writes the registry elsewhere and leaves agent-core's `registry-data.ts` untouched (the demotion E2E builds from it) |
| P4 step 8: marks in every case | the commit after `--out` | `assertCleanCase` asserts "Was this right?" on each issue of the case result and on no possible cause, in every SE-flow case (106 cases, 76 with a marked issue) |
| P4 step 8: demotion end to end | the commit after the marks | `rule-demotion.e2e`: a synthetic precision CSV through the owner's script, a test build from its registry (Vite alias, E2E seam build only); TP5-T5-04 becomes a possible cause with no mark and leaves the check card's causes, LN5-L5-05 stays an issue with its mark |
| P4 step 8: the owner's page | the commit after the demotion E2E | `docs/development/se-flow-rule-registry.md`: export, thresholds, command, `--out`, commit, what a demoted rule looks like |
| P4 step 9: the final review | the commit after step 8 | §9 lists all 331 conditions of phases 1, 2 and 3 with their rule IDs or "?" reason; the final full E2E (471/471), its budgets, `npm run preflight` (7000 tests) and the final hand-test script |

### The live-case fix (2026-12-07, owner: "fix all these issues")

| Item | Commit | What |
|---|---|---|
| A: the item named in the published content | `cb4fe7eb` | The subject is looked up by name in every kind's file (5.x `KINDS`; 4.x flow, tooltip, launcher, announcement, validation, onboarding, knowledge-content) before the words decide it; a name in several kinds asks which; kind-word typos ("launhcer") and "can't see" read as their words (`named-item.ts`, `router.ts`, `responder.ts`) |
| A2: segment lookups for every kind | `1233d8a5` | "Which segments list <item>", "what is in segment <S>" and the item-ID lookups answer for tooltips, launchers, validations, announcements and knowledge content on both versions; a kind its segments do not list (4.x onboarding) says so (`lookup.ts`) |
| B: content tools for the model | `bd81380f` | An Apty question routed to the model gets `resolve_apty_context`, `list_apty_files` and `fetch_apty_file` (and the diagnosis tools) on the symptom and investigation routes; a missing Client bridge points to the content tools (`tool-relevance.ts`, `apty.ts`) |
| C: content files too large to redact | `72ac5f27` | A content read withholds values over 50 000 characters and, if still over 2 000 000, each item's `…HTML` rich text as `[withheld: N characters]`, then redacts the rest; a refusal names the size and the reason (`redaction-mode.ts`, `content-source.ts`, loader); `inspect_extension_network` unchanged |
| D: a file not read says so | `e04d5360` | A replayed file over the one-file or case limit, or not safe to redact, is `not_read`: "<file> was not read." and why, next step `fileNotRead` (was "The request for <file> failed", "Fix the failing request first") |
| A, found by the E2E: Re-check and the version note | `2b658fef` | Each pass asks for each file once with its own freshness (`readingOncePerPass`; 4.x Re-check asked twice for the item's file); the check's reads are no longer cache-only after the lookup (5.x Re-check missed a new publish); a kind the request carries is chosen from the words, so "onboarding" on 5.x keeps "In Apty 5.x this is called checklists." |
| A, found by the E2E: IDs given | `4284c18c` | The first pass remembers what it found by name for the question (in memory, per conversation); a kind chosen, Run checks and Re-check reuse it and read no file before their intake pins the IDs the message gives (was: app-urls.json read with all three IDs given) |

### Pilot readiness (PR 139 last round, 2026-12-08)

| Item | Commit | What |
|---|---|---|
| 1: audit:any | `eb455a4` | The no-bridge test's run context is typed from the tool's own `invoke` (was `runContext as any`); `any-baseline.json` unchanged |
| 2, 3, 8: rule questions, ask-first, the subject | `540caa9` | "What is / what are … rule(s)" about a published name runs that item's check for every kind on 4.x and 5.x (two kinds ask which); the answer lists the published rules and each condition's type, operator, redacted value and result (`item-rules.ts`, `router.ts` `asksAboutRules`, `responder.ts`). With ask-first on, the first pass reads no content file and the intake card shows the kind or "Apty item (kind decided after Run checks)"; the lookup runs after Run checks. The lookup needs an Apty subject (`namesAptySubject`): a bare "why" reads nothing. The routing matrix is a permanent test, 168/168 |
| 4: no AI key | `6bc97a5` (knip: `answeredWithoutModel` made module-local in the next commit) | The send gate lets through `routeLookup(text) !== undefined` and an Apty subject with `reportsProblem` or a rule question (`send-gate.ts` `answeredWithoutModel`); a let-through message nothing answers shows "No AI key is set" with no model call (`withNoKeyAnswer`, `no-ai-key-card.tsx`) |
| 5: the progress line after the turn | `7a0a039`, `5083e94` | An investigation started with no step taken reads "Ended with the answer" once the chat is idle, not "Starting investigation · 0 of 9 steps", in the summary bar and the context line (`status-meta.ts` `isStalledStart`, `describeShownStatus`). `7a0a039` did this for every in-progress status; the release dry run's accessibility E2E caught "Analyzing · 1 of 8 steps" turning final, and `5083e94` limits it to a start with no step (a status past it can carry on in a later turn) |
| 6a: named items on case close | `7c78956` | A conversation's remembered named items are deleted when its case is closed or cleared (`case-replay.ts` `onCaseForgotten`; memory only) |
| 6b: the double count | `1445054` | A value withheld in pass 1 is counted once if pass 2 runs (`redaction-mode.ts`: pass 2 runs on the tree; withheld values are tagged) |
| 6c: the AI key in exports | `56fe365` | Preflight's AI-provider detail, shown and exported, replaces the configured key in a provider error with "[key withheld]" (`preflight.ts` `withoutKey`); every other export has no path to the key (§7) |
| E2E for 2, 3a, 4 | `065bed4` | `named-rules.e2e` (4.x rule question; no key: lookup, rule question, free question not sent), `intake.e2e` (5.x rule question; ask-first with a name and no kind) |
| 7: CHANGELOG | `7a89299` | "## Unreleased" is "## 0.2.0 — 2026-12-08", every entry kept, this round added |

Runs on this round:

- `npm run release:dry-run` on a clean tree at `f111745`: version check, format/lint/typecheck/test/coverage (agent-core 949, browser-runtime 3829, dom-snapshot 468, ui 511, browser-extension 802, apty-debug-contract 151 tests, all pass), build, audits (576 explicit any and 11 hard-coded strings, none above the baselines), dependency audit, pinned extension ID, package, checksums ✓; real-browser tests ✗: 391 tests, 385 pass, 2 fail (`a11y-investigation` dark and light: the item 5 regression above), 4 cancelled by the script's 180 s per-file limit (`se-flow-4x`, `se-flow-5x`, `se-flow-phase3-4x`, `se-flow-phase3-5x`).
- Full E2E on `5083e94`, every file whole with `--test-timeout=1200000`: **500 tests, 500 pass, 0 fail, 0 cancelled** (67.5 min).
- `audit:apty-coverage` (apty-dap `17b89ffd`, apty-assist `149cfc0`): ✓ 336 conditions, every hashed range matches the checkouts.

## 2. Test output

- Full E2E on `1131796` (Q6, perf, layout; `npm run test:e2e`, 180 s per
  file, the MCP bridge built): **408 tests, 408 pass, 0 fail, 0 cancelled**,
  48.7 min. The suite grew from 398 since PHASE-1-REVIEW counted it.
- After D-08 and the midnight stamp: agent-core 1119, browser-runtime
  3068 passing; E2E `se-flow-4x` 26/26, `replay-source` 4/4.
- Phase 3 step 5 (the E2E matrices): `se-flow-phase3-5x` **15/15**,
  `se-flow-phase3-4x` **13/13**; the affected Phase 1 and 2 files
  (`se-flow-4x`, `se-flow-phase2-4x`, `se-flow-5x`, `se-flow-phase2-5x`)
  re-run after the router, LO4 and LO5 fixes: **69/69**;
  browser-runtime **3382/3382** (251 files), `tsc` clean.
- Checkpoint 3 (step 6): the full E2E on `4de0272d` 465 / 459 pass / 5
  fail / 1 cancelled, each closed ("Checkpoint 3" in §3); the affected
  set re-run on `b42c8a79`, rebuilt: **123/123** (both Phase 3 files
  21/21 and 19/19, the four Phase 1 and 2 se-flow files, dapty-cdn 5/5,
  ask-dapty); browser-runtime **3392/3392** after `4d274009`; router
  154/154; `audit:apty-coverage` (phases 1, 2, 3, pinned) ✓.

## 3. Fail-then-pass proofs

### Phase 1-close Q1: SCR-15 on redacted text

`scriptVerdicts` (agent-core `apty/scripts/verdicts.ts`) used to report a
parse failure as a fault of the script, even when the text it parsed
held a redaction placeholder (`<REDACTED>`, `<REDACTED-EMAIL>`, …).
Text holding a placeholder is not the customer's script, so its
parse failure is now a "?" row under SCR-15 (a `domConfig` function)
or SCR-02 (any other script). The row names the redaction and points
to Settings → redaction Off or Studio. A real parse failure with no
placeholder stays ✗. `ScriptVerdict.status` gains `unknown`. The fix is
the Block C patch, which survived in this container's scratchpad, so it
was applied rather than rewritten.

- Unit: with the old `verdicts.ts`, agent-core "SCR-02, SCR-15: text
  the extension's redaction cut is ?…" and browser-runtime "SCR-15/5x:
  a function the extension's redaction blanked is ?…" fail. With the new
  one, both pass (27/27 and 29/29 in their files).
- E2E (`se-flow-5x` "SCR-07/5x, SCR-15/5x…"): on a build of the old
  `verdicts.ts` the "?" row for `ignoreSelectorIdFunction` is missing
  and the test fails. On the new build it passes.
- Affected: agent-core 1105, browser-runtime 3061; E2E se-flow-5x 26/26,
  se-flow-4x 26/26, scripts-static 1/1, segment-js-freeze 2/2.

### Phase 1-close Q2: screen tokens for the local check only

The secret pass blanks every key holding "token" in every redaction mode,
so ST5-08 and SEL-14 only ever saw `<REDACTED>` in the browser and stayed
"?" (PHASE-1-REVIEW §3 Block C, §7). Now:

- agent-core `apty/local-only.ts`: `LOCAL_ONLY_KEYS` (`screenToken`,
  `screenTokenFunction`), the one place that names them;
  `localOnlyValues` / `localOnlyValuesOfText` read them, with their JSON
  paths, from a body before redaction; `withLocalOnly` puts them back on a
  copy, only where the redaction left a string.
- `readResourceBody` takes `{ localOnly: true }`, passed only by the check
  loader (`diagnosis/loader.ts`) and the Agent's replay fetch
  (`replay/content-source.ts`). The values go in `localOnly` beside the
  redacted body, never into it; every other caller (the network
  inspector, the network-calls panel, `inspect_extension_network`) is
  unchanged. The replay and CDN sources carry them on their bodies
  (`AptyResourceBody.localOnly`); the Client's reply is rebuilt field by
  field, so a Client cannot set them.
- `LoadedFile.localOnly`; `pack-kit` `localJsonOf(file)`. Only
  `step-play-5x.ts` (ST5-08) and `element-not-found.ts` (SEL-14, each
  part's `screenToken` beside its redacted element) read through it.
  `file.json`, `DiagnosisResult`, rows, the case record, Copy for support,
  the Ask AI anyway prompt, Ask Dapty and `fetch_apty_file` stay on the
  redacted JSON.
- Kept out on purpose: the scripts inventory still reads the redacted
  JSON, since SCR rows quote parse messages, selectors and window paths a
  token function could hold. SCR-15 on a blanked token field stays "?",
  and its fix now says to read it in Studio (redaction Off blanks it too).
- A case read only from the page's network capture (KB-RAG K15) keeps
  the bodies the capture stored, already redacted, so its screen rows stay
  "?" (§7).

Fail-then-pass: with the old sources (tests kept), agent-core
`local-only.test.ts` and "SCR-15: a blanked token field points to
Studio…" fail; browser-runtime `screen-token-local.test.ts` (2),
element-not-found "decides on the tokens the loader kept…" and
content-source "keeps a screen token beside the redacted body…" fail;
the se-flow-5x Block C case fails on a build of the old sources (no
ST5-08 cause). With the new sources all pass. The `fetch_apty_file` test
("returns and keeps the screen-token function only redacted…") is a
guard: it passes before and after.

The proof that no value leaves: `screen-token-local.test.ts` loads raw
files through `loadEvidenceFrom` (redaction Off), checks ST5-08 decides
✗, runs `runCase5x`, and asserts `screen-zq8` is in none of the case
result, `caseSupportText`, `askAiPrompt` and the Ask Dapty request body.
The E2E case asserts it is on neither the card nor the rows, nor in
extension storage, and that no model request was made.

- Affected: agent-core 1109, browser-runtime 3066; E2E se-flow-5x 26/26,
  se-flow-4x 26/26, scripts-static 1/1, ask-dapty 9/9, visibility-check
  17/17.

### Phase 1-close Q5: inferred conditions are candidates, in one place

PHASE-1-REVIEW §9 found five conditions whose inferred part was reported
as ✗: D-03 (SCR-09/4x), D-18, D-22, SCR-03/5x and SCR-14/4x. The rule
had lived in the scripts group alone (`INFERRED`, two conditions).

- agent-core `apty/coverage/inferred.ts` holds the rule:
  `INFERRED_CONDITIONS` (every ✗ of the condition is a candidate) and
  `PARTLY_INFERRED_CONDITIONS` (SCR-03/5x, SCR-14/4x: only the finding the
  check marks `inferred` is). `isInferredFinding` is the one test. A unit
  test keeps both lists equal to the coverage manifest's `inferred`
  conditions (20), so a new inferred condition cannot be missed.
- Applied where every group's findings become rows and causes
  (`check-group.ts` `collect`: an inferred ✗ becomes a "?" row under
  Possible causes), and in `aggregate` for any cause that carries an
  inferred condition, whichever group sent it. The scripts group's own
  `INFERRED` set is gone.
- D-03: the Extension-mode segment window variable that is not set where
  the player reads it now carries condition `D-03` (the rest of SCR-09/4x
  stays verified), and its reason says the page's variables are
  "probably undefined (inferred from code)", as the manifest does.
- D-18 (NOT VERIFIED in Firefox) and D-22 (the browser's CSP in the
  loader's frame): whole conditions, so candidates. Their labels already
  state only what was read.
- SCR-03/5x: `await` failing to parse in a sync script stays ✗ (the sync
  wrapper is verified, `sval-interpreter.ts:26-37@3f3adba`); a returned
  Promise is marked inferred. SCR-03/4x is verified and unchanged.
- SCR-14/4x: a non-object result becomes `{}` (`window.var.js:89-92@bbb4cbc`,
  verified), so a returned function or plain value stays ✗; the function's
  text now says the player replaces it with an empty object (it said "no
  reply", the inferred outcome). A page object (not cloneable, no reply)
  is marked inferred and says "likely".

Fail-then-pass: with the old sources (tests kept), agent-core
`inferred.test.ts` (no module), aggregate "lists an issue on an inferred
condition…" and scripts "marks only the inferred part…" fail;
browser-runtime platform-4x (3) and scripts-group (2) fail; se-flow-4x
"SCR-09/4x…D-03", "D-17, D-18…" and "D-22…" fail on a build of the old
sources. With the new sources all pass.

- Affected: agent-core 1113, browser-runtime 3067; E2E se-flow-4x 26/26,
  se-flow-5x 26/26, scripts-static 1/1, segment-js-freeze 2/2.

### Phase 1-close Q6: the Ask Dapty follow-up reaches the model

The `dapty-check` E2E asked "Why does Retired flow not open?" after the
card and waited for the model's answer. That is symptom wording
(`router.ts` `DOES_NOT_OPEN`), which always runs the checks
(se-flow-design §4.3), so no model request was made and the test timed
out. The owner chose to fix the test (Q6). The follow-up is now "What does
the DAP-06 cause mean for Retired flow?": a how-to start (`router.ts`
`HOW_TO`) with no symptom word, so it goes to the model, still names the
item, and the request still carries the card. No source changed.

Fail-then-pass: the old question fails ("waiting for getByText('FOLLOW-UP
ANSWERED')"); the new one passes, `dapty-check` 4/4.

### Phase 1-close step 1: the `perf-budgets` failure

Cause: the KB index build (two 110-card packs, schema 3) really took
longer than its 300 ms budget in the side panel: median 348 ms, 311 to
459 ms over 8 cold builds on `e6aee97`, in a quiet container. Not
contention. A CPU profile of the panel and of Node showed the time in text
analysis and in garbage collection from it: every chunk analyzed twice
(once for the coverage corpus, again as the layer index's tokenizer), its
heading and body text built twice, `stem` run again on the same words,
the file-name regex run on every text, and three short-lived arrays per
analyzed string.

Fix (agent-core `kb/stem.ts`, `kb/text.ts`, `kb/search.ts`), behaviour
unchanged:
- `stem` keeps a cache, cleared at 50,000 entries.
- `analyze` skips the file-name regex when the text holds no ".js" (every
  file name it matches ends in `.js` or `.json`), and pushes words onto
  one array.
- The corpus analyzes a chunk's own text, heading and body separately and
  joins them; a word or a file name never spans a line break, so this is
  the analysis of the joined text (unit test). The layer index reuses
  those arrays as its tokenizer; the cache is cleared after the build.
- Each chunk's heading and body text are built once.
- The typed vocabulary skips words it already holds (`addTypedWords`).

Same results: 1,087 queries (every card title and symptom, reworded,
chunk text, file names, typos) on three index sets (unknown, 4.x, 5.x),
plus IDF, phrase lookup and `analyze`, give byte-identical output on the
old and new builds.

After: median 225 ms (149 to 247) in the panel over 8 cold builds. No
budget or test changed.

Fail-then-pass: `perf-budgets` fails on `e6aee97` ("index build 338 ms",
"321 ms") and passes twice with the fix.

- Affected: agent-core 1115, browser-runtime 3067; E2E `perf-budgets`
  1/1 (twice), `kb-answer` 4/4, `kb-matches` 6/6, `kb-unknown-setting` 1/1.

### Phase 1-close step 1: the `panel-layout` failure

Cause: not slowness. "The header by keyboard, light and dark" hung until
whatever limit the run gave it (180 s in the full run, 600 s alone), at
its second accessibility check, made with the case menu open. Traced
step by step: switching to the light theme started 197 colour
transitions that all stayed pending (no start time) for more than 10 s,
although the page was visible and focused and `requestAnimationFrame`
fired. `runAxe` (tooling/e2e/harness.mjs) waited on every finite
animation's `finished` promise before scanning, so it waited with them.
The dark-theme scan, made the same way, went through.

Fix (test harness only, no product code): `runAxe` calls `finish()` on
each finite animation instead of waiting for it. The scan still runs on
the settled colours, which is what the wait was for; the axe rules and
every assertion are unchanged.

Fail-then-pass: `panel-layout` times out on `7a288fd` (6 of 17 run, file
timeout at 600 s) and passes 17/17 in 40 s with the fix. `runAxe` is used
by every E2E file: the full run below covers them.

### Phase 1-close step 3: D-08 and D-10

**D-08 (4.x decision points), closed as a sentence on a "?" row.** The
Phase 1 citation named `rules-context-builder.service.ts:183-217` without
its folder; that file name exists in Studio (`editor-extension`) and in
the player. In the player both engines run a custom-script condition in
the top page only: the legacy conditions
(`player3.0/src/services/play-flow.service.ts:466-476@bbb4cbc`, a
CustomScript condition is kept only `isTopFrame()`, the others only in
their element's frame) and the rule engine
(`player3.0/src/services/rules-context-builder.service.ts:179-182@bbb4cbc`,
`customScriptPool` only when `window.top === windowObject`). The condition
is still evaluated, by the top page's player, so nothing is decided: what
it changes depends on what the script reads, and the Agent runs no
script. The F4-74 "decided by the player" row now adds, for a step inside
a frame (`step.frames`) whose decision has a custom-script condition
(legacy `type` 3, Studio's `DecisionConditionType.CustomScript`,
`editor-ui/src/app/types/api-models.types.ts:401-406@bbb4cbc`; or a rule
with a `customScriptPool`): "Its custom-script condition runs in the top
page only, and this step is inside a frame: a script that reads the
frame's page reads the top page instead." The status stays "?"
(`unknown`), and the wait sentence stays last (SCR-21/4x).

Fail-then-pass: `flow-4x.test.ts` "D-08: a decision's custom script inside
a frame…" fails on the old source (no sentence) and passes with it; the
F4-74, A-3/A-4 and SCR-21/4x tests are unchanged and pass.

**D-10 (`custom-js.js`), stays partial, with the reason.** Its verified
part (custom-js runs in Sval in the content script, so page globals are
undefined in Extension mode) is SCR-06/4x. The two parts that are not
rows cannot be:
- "Once per frame": the Agent never runs the script, so how often it runs
  changes nothing the Agent decides.
- The SSO token probe: with widget SSO on and a stored token, the player
  requests `custom-js.js` under application 1 and environment 1
  (`player3.0/src/api/backend.ts:634-638@bbb4cbc`, not the tenant's own
  path) with its SSO token, and only a 401 clears the token and starts the
  login again (`player3.0/src/shared/helpers/sso.helpers.ts:119-128@bbb4cbc`).
  The Agent does not read that path and sends no credentials (§3), so the
  probe's answer is never visible to it. The D-26 row already says, for an
  SSO-gated tenant, that the Agent's 401 may be its missing token.

### Phase 1-close step 4: the other §7 partials

**The 4.x local-midnight stamp, closed.** `most-used-content.json` is
stamped with the 4.x `getTodayTimeStamp`, `new Date(y, m, d)` in the
browser's zone (`src/shared/helpers/dates.helper.ts:21-27@bbb4cbc`). It was
checked only in the container's zone (UTC), because `TZ` cannot change
inside vitest's worker threads. agent-core `localMidnight4x(now, timeZone?)`
is now the pure function: with no zone it is the old code (the extension
shares the browser, and so the zone, with the player); with an IANA zone
it gives the same answer from `Intl` wall-clock times, a skipped midnight
starting at the first time the day shows, as `Date` does. Checked against
`Date` under `TZ` in a separate process over a year of timestamps every 7
hours in eight zones (Santiago and Havana, whose clocks change at
midnight; Lord Howe's 30-minute change; Chatham; Tehran; Kolkata; London;
Los Angeles): 9,992 checks, 0 differences. Unit tests name the zones
(Kolkata, Kiritimati, Los Angeles on both change days, Santiago on both).

Fail-then-pass: `v4.test.ts` "localMidnight4x…" fails on the old source
(no such export) and passes; the existing stamp test is unchanged.

**WNV-07 (the player's release), closed.** PHASE-1-REVIEW §7 said no
source existed yet; WP17 C-1 added them. The release comes, in order,
from the SE (`playerRelease` given), the injected page's
`iframeLocalStorageURL` or widget script (`/assets/<release>/widget/`,
`probes/player-release.ts` `releaseFromPage`), or, in Extension mode, the
Client's version through the optional `management` permission
(`clientReleaseByManagement`). With a release, `widget-not-visible.ts`
applies the per-environment rule from 5.2.4 or the application-level rule
before it; with none and the two rules disagreeing, the row is "?" naming
both and asks for the version (`widgetDisplayVersionGated`,
`askPlayerVersion`). Tests: `widget-not-visible.test.ts` (5.2.3 / 5.2.4),
`apty-files.test.ts` (the reader), `probes.test.ts`, E2E
`replay-source` "reads the 5.x player's release from the injected config…".
The 5.x player's dev mode (`main-content-script/dev-mode/`, enabled by
`apty_player_dev_mode` in the page's localStorage, `dev-mode.ts:3,31@3f3adba`)
sets the log level and shows the user ID; none of its files names the
release, so it is not a source.

**The regex worker from the MCP bridge, kept "unavailable", documented.**
Tenant and page RegExps run only in the regex worker (50 ms per match),
which `regex/runner.ts` starts with `new Worker(...)`. An MV3 service
worker has no `Worker` constructor, so a check reached from the service
worker alone (the MCP bridge) gets "unavailable" and asks for the IDs, as
on a timeout (`runner.test.ts` "says unavailable where no worker can run,
and runs nothing"). Giving the bridge a worker would need an offscreen
document, a new `offscreen` permission in the manifest; that is a
permission change for the owner, not made here. The side panel, where
checks run, is unaffected.

### Phase 1-close step 5: drift against the Apty branches

Which branch releases: both repositories default to `development`.
apty-dap's `main` was last updated on 2024-11-19 (`4aefc48d`); 5.x
releases are cut as `rc-*` branches, the newest `rc-5.2.4` (`797f2594`,
2026-11-30). apty-assist (4.x) has no `main` (only customer `*/main`
branches) and its `development` is the line the pin `bbb4cbc` is on.

Heads checked (2026-12-04, `git fetch`, read only; the checkouts were not
moved, each ref was read through a scratch worktree):

| Repository | Ref | Head | Commits since the pin | Result |
|---|---|---|---|---|
| apty-dap | `rc-5.2.4` (release) | `797f2594` | 11 since `3f3adba` | ✓ 218 conditions, every hashed range matches |
| apty-dap | `development` (default) | `54653b9e` | 36 since `3f3adba` | 46 ranges in 28 conditions differ |
| apty-assist | `development` (default) | `149cfc0` | 1 since `bbb4cbc` | ✓ no cited range changed |

On apty-dap `development`, 40 of the 46 ranges are the same lines moved
(found by hash at an offset): `cdn.service.ts` +1 (a doc comment on
`getToolContentRaw`, made public, `ba895da5`), `flow-step.mapper.ts` +1,
`AiChat.tsx` +2, `workflow-step.schema.ts` ±3, `workflow.schema.ts` +4,
`rule-evaluation.service.ts` +6, `popup.mapper.ts` −1. The six whose lines
changed, each re-read:

- C-18, `AttachedStep.tsx:41-44@a2d73e67`: a "Done" label line was added
  between the focus-lock lines (`21f47bc8`); the lock is still
  `item.focusLock || !!enableFlowFocusLock`. No change to the row.
- W5-15, `workflow.schema.ts:30-76`: two optional, nullable mobile fields
  on a locale row (`successMessageBlocks`, `feedbackMessageBlocks`,
  `ee5bb67e`). A web file without them parses as before; a present value
  that is not a block document would drop the item. No change to the row.
- W5-24, `cdn.service.ts:383-418`: the doc comment and `private` dropped
  (`ba895da5`); the list path still applies no completion filter. No
  change.
- W5-41, `workflow-step.schema.ts:32-68`: `BlockNoteDocumentSchema` moved to
  a shared module, and floating steps gained `mobileScreenId`, a nullable
  UUID defaulting to null (`eab0d900`). A web file without it parses as
  before. No change to the row.
- **W5-51, `flow-step.mapper.ts:192-203` and `workflow-step.service.ts:88-127`:
  changed behaviour** (`bc82576a`, APTY-6028, 2026-12-01). A split step's
  timeout becomes `splitAttemptsOf(waitForSplit) * 1000` and the engine
  tries `splitAttemptsOf(timeout / 1000)` times: the authored wait, rounded
  up, at least 5 and at most 60 attempts, 1 s apart
  (`packages/libs/shared/core/src/types/split-step.ts:8-26@54653b9e`). The
  row today says the rule is tried 5 times and `waitForSplit` is ignored,
  which is what `rc-5.2.4` and earlier players do. Not changed here: no
  released player has it yet, and the release that will is not known.
  When an `rc-*` branch contains `bc82576a`, W5-51 needs a release-gated
  branch like WNV-07's (≥ that release: 5 to 60 tries from
  `waitForSplit`).

The pins are not moved: the release branch matches all of them, and the
`development` changes above are re-read but not released.

### Phase 1-close step 6: 5.x real-tenant smoke

Not run. The owner has not published synthetic test items on the KB
tenant (§5 Q3: no tenants yet), and `smoke-real-tenant.mjs` needs them.

### Phase 2 step 1: the inventory

Read at the pins (5.x `3f3adba`, 4.x `bbb4cbc`): the 5.x list paths in
`cdn.service.ts`, the tool-items mappers and contracts schemas, the
tool-items content script (Tooltip, Launcher, Validation, element
identification), `element-visibility.service.ts`,
`use-validators-executor.controller.ts` and the player's validation and
launcher services; the 4.x tooltips, launchers and validations selectors,
components and effects, `publishing.helpers.ts`, `badges.helper.ts`,
`element-helpers.ts`, `disable-element-set.helpers.ts` and
`services/validations.service.ts`. Every range was printed and checked
line by line before hashing; `check-apty-coverage.mjs --pinned --phase 2`
and `--phase 1` both pass (268 conditions; the five "newer" ranges are
the Phase 1 ones verified on `a2d73e67`).

`phases["2"]` lists 61 conditions:

- 5.x, new: TI5-01; T5-01…07; L5-01…06; V5-01…13.
- 4.x, new: T4-01…06; L4-01…06; V4-01…10; D-12.
- Reused from Phase 1: W5-16 (the list path validates a launcher's
  workflow), W5-43 and W5-44 (the same element finder and frame filter
  the tool items use), P5-01 (popup target), R4-01 / R4-02 (frames),
  D-14 (smart canvas), F4-26, F4-64 (launchers hide with the widget),
  F4-65 (frame checks need the widget shown), F4-76 (launcher's stale
  step).

What the list missed, added with new IDs:

| ID | Finding | Evidence |
|---|---|---|
| TI5-01 | No application `display` means no tooltips, launchers or validations at all; no default theme or locale throws the load | `tool-items-ipc.service.ts:117-141,154-159@3f3adba` |
| V5-09 | The 5.x form of D-12: an invalid regex throws outside any try, so the validation stays invalid and its group stays disabled | `use-validators-executor.controller.ts:93-122@3f3adba` |
| V5-10 | A validation on an element that is not a field never runs, so it stays invalid and blocks its group | `use-validators-executor.controller.ts:14-25,69-72@3f3adba` |
| V5-11 | A field that leaves the page stops gating; one never found never reports and never blocks (4.x differs: V4-09) | `validation.service.ts:51-65@3f3adba` |
| V5-12 | Disable groups come from their own file; a validation's inline group only when the file lacks that id | `cdn.service.ts:757-776@3f3adba` |
| V5-13 | When 5.x checks run: change, blur, input after 300 ms, every render; an unchanged value is skipped; an unknown validator type passes | `use-validators-executor.controller.ts:34-36,78-83,165-189@3f3adba` |
| V4-08 | 4.x validator semantics: an empty value fails every validator but custom, so a length minimum of 0 still fails | `element-helpers.ts:245-292@bbb4cbc` |
| V4-09 | 4.x disable sets: Present or NotVisible fields count; statuses start unset, so a set starts blocked | `validations.service.ts:366-395@bbb4cbc` |
| V4-10 | A passing set removes `disabled` even when the host app set it | `disable-element-set.helpers.ts:19-44@bbb4cbc` |

IDs the prompt names but se-flow-coverage did not define are defined
here: T5-03 (audience), L5-01 (audience), L5-04 (launch action), L5-05
(element), L5-06 (type and action schema), V5-01 (locale), V5-02
(audience), V5-03 (element).

### Phase 2 step 2: the schema mirrors

The 5.x mirrors follow the schemas the player reads with
(`contracts/src/dap/{tooltip,launcher,validation,validation-disable-element,popup}`
response schemas, `application-environment-files.ts:174-198@3f3adba`), not
the stricter create schemas: a launcher's unknown `type` reads as ICON,
launcher and validation names take any text, and create-only refinements
do not apply. Values that fall back (`.catch`) never drop an item and are
not checked. The 4.x mirrors add only faults whose effect is verified: a
non-list tooltip or validation file (the load saga throws), a tooltip
with no hover message, and a launcher `checkLocaleId` fails (no fallback
locale). A non-list launcher or smart-canvas file is INFERRED and not
mirrored. Each row is in `docs/development/schema-mirror-parity.md`.

Fail-then-pass: with `v5.ts` and `v4.ts` reverted and the new tests kept,
`schema-mirror/index.test.ts` has **11 failing** (every new 5.x and 4.x
case); with the change, **50/50**. browser-runtime 3068/3068 against the
rebuilt agent-core. E2E: `replay-source`, `se-flow-4x` and `se-flow-5x` **56/56** (0 fail, 0 cancelled).

### Phase 2 step 3: TP5, the 5.x tooltip rows

`packages/browser-runtime/src/apty/diagnosis/tooltip-5x.ts`, on
`check-group.ts`, wired into the 5.x case run (`case-answer.ts`). It adds
rows only for S-TOOLTIP, which the case run does not take until step 4,
so no Phase 1 case changes.

| Condition | Rule | Decided from |
|---|---|---|
| TI5-01 | `TP5-TI5-01` | The widget check's answer: hidden ✗ (issue), shown ✓, undecided a candidate. `display` is the widget audience (`segments.service.ts:72-81@3f3adba`), and without it the tool items are empty (`tool-items-ipc.service.ts:117-126@3f3adba`) |
| T5-01 | `SCH-01` | The schema mirror (step 2); the cause now says one empty language drops the tooltip in every language |
| T5-02 | `TP5-T5-02` | An `en` row passes every language; else the widget's language decides (✗ without its row), else a candidate (`locale-fallback.ts:18-33`, `tooltip.mapper.ts:20-28@3f3adba`) |
| T5-03 | `CNV-06`, `CNV-07`, `CNV-08`, `CNV-12` | The content check's segment and visibility gates, which already read `tooltipIds` and the Phase 1 rule engine |
| T5-04, T5-06 | `TP5-T5-04` | The element probe: shown ✓, absent ✗, hidden a candidate (the Agent's visibility test is not the player's 6-of-9 hit test), not probed "?" |
| T5-05 | `TP5-T5-05` | Info: the frame depth, or a custom-script element that goes to every frame |
| T5-07 | `TP5-T5-07` | Info: floating or icon, and whether an icon opens by itself (`enableAutoPilot` and a non-null `autoPilotDelay`) |

Found on the way: the synthetic `content-5x/tooltip.json` fixture lacked
the read schema's required fields (`themeId`, `screenshotConfig`,
`publish`, `toolType`, the element's `elementDefinition` rect, …), so the
step 2 mirror drops it once the loader applies the mirror. No test
resolved that tooltip through the loader, so nothing failed. The fixture
now has those fields (synthetic values); the mirror keeps it, and the
diagnosis and replay suites pass unchanged (1146/1146). The launcher
and validation fixtures have the same gap; each is fixed with its group
(LN5, VD5).

Fail-then-pass: `tooltip-5x.test.ts` with the rows emptied has 6 failing
(the file-list test passes either way); with them, 8/8. The T5-01 wording
test failed on the old summary and passes with the change.
browser-runtime 3085/3085. `phase2-coverage.test.ts` checks that each
mapped condition's rule is in the group's source. E2E: `se-flow-5x` and `replay-source` **30/30** (0 fail, 0 cancelled).

### Phase 2 step 3: LN5, the 5.x launcher rows

`launcher-5x.ts`, wired into the 5.x case run beside TP5; rows only for
S-LAUNCHER. It shares TP5's load and element rows (`toolLoadFinding`,
`elementFinding`).

| Condition | Rule | Decided from |
|---|---|---|
| TI5-01 | `LN5-TI5-01` | As TP5 |
| L5-01 | `CNV-06`, `CNV-07`, `CNV-08`, `CNV-12` | The content check's segment and visibility gates (`launcherIds`) |
| L5-02, W5-16 | `LN5-L5-02` | The target in the file the player looks in (`cdn.service.ts:383-409,537-556@3f3adba`): a workflow or content by `sourceId` among the kept rows, a layout in `popup.json`, a custom script always; an unknown action type ✗. A target workflow without a name in English or the widget's language ✗ (the help list drops it, W5-16). A target with its own segments or visibility rule is a candidate: hidden for the user, it drops the launcher |
| L5-03 | `LN5-L5-03` | A BUTTON launcher's `buttonLabel` in English or the widget's language (`launcher.mapper.ts:18-28@3f3adba`); without either, a candidate |
| L5-04 | `LN5-L5-04` | Info: what a click opens; a custom script runs (5 s at most) and opens nothing |
| L5-05 | `LN5-L5-05` | As T5-04; an ELEMENT launcher has no icon |
| L5-06 | `SCH-01` | The schema mirror (step 2) |

The launcher fixture got the read schema's fields (as the tooltip's did),
with a workflow action on a workflow that has no audience of its own; every
diagnosis and replay test passes with it (1156/1156).

Fail-then-pass: `launcher-5x.test.ts` with the rows emptied has 8 failing
(the file list and the other-symptom test pass either way); with them,
10/10. browser-runtime 3101/3101. E2E: `se-flow-5x` and `replay-source` **30/30** (0 fail, 0 cancelled).

### Phase 2 step 3: VD5, the 5.x validation rows

`validation-5x.ts`, wired into the 5.x case run; rows only for
S-VALIDATION. The validators are read, never run (owner rule):

| Condition | Rule | Decided from |
|---|---|---|
| TI5-01 | `VD5-TI5-01` | As TP5 |
| V5-01 | `LD5-03` | The load check's language row: no enabled language stops the player, validations included |
| V5-02 | `CNV-06`, `CNV-07`, `CNV-08`, `CNV-12` | The content check's segment and visibility gates (`validationIds`) |
| V5-03, V5-11 | `VD5-V5-03` | The probe: found (visible or hidden) ✓, since the validation mounts either way; absent ✗ (it never reports and never blocks); not probed "?" |
| V5-04 | `VD5-V5-04` | Info: the trimmed value must not be empty |
| V5-05 | `VD5-V5-05` | Bounds: min above max ✗ (never valid); both null "always passes" (`use-validators-executor.controller.ts:97-108,119@3f3adba`) |
| V5-06, V5-09 | `VD5-V5-09` | The format compiled in the regex worker as the player builds it (`new RegExp(regex)`, no flags, empty input): `invalid` ✗, since the player builds it outside any try (line 109); not run "?" |
| V5-07 | `VD5-V5-07` | acorn in the player's wrapper (`function (field) {…}`, `sval-interpreter.ts:26-34`): a syntax error ✗ (the player catches it and fails the validator every time, lines 110-118); a constant false ✗, true ✓; anything else "?" |
| V5-08 | `VD5-V5-08` | ✗ when a validator above can never pass (the group stays blocked); else info: an untouched empty field keeps the group blocked; no validator never blocks |
| V5-10 | `VD5-V5-10` | The picked element's tag: INPUT, SELECT or TEXTAREA ✓; any other a candidate (the page may give it the field-value attribute) |
| V5-12 | `VD5-V5-12` | The group in `validation-disable-element.json` ✓; only the inline copy, info (an older publish); neither ✗, since nothing is disabled (`cdn.service.ts:757-776@3f3adba`) |
| V5-13 | `VD5-V5-13` | Info: when checks run |

New on the way: agent-core `parse.ts` wrappers `validator-5x` (`function
(field)`, latest syntax) and `validator-4x` (`function (field,context)`,
ES2018, 4.x `deserialize.helpers.ts:45-52`, `element-helpers.ts:273-276@bbb4cbc`);
`withValidatorRegex` in `regex-outcomes.ts`, run in the 5.x case's
prepare, compiles each enabled format (5.x `regexValidator`, 4.x
`validators[].regex`) with an empty input, so no page value is read. The
validation fixture got the read schema's fields and its group its own
`validation-disable-element.json` (the inline copy kept with the group's
id, as an older publish has it).

Fail-then-pass: `validation-5x.test.ts` with the rows emptied has 8 of 9
failing; with them, 9/9. The wrapper and `withValidatorRegex` tests
failed before the source change and pass with it. browser-runtime
3125/3125, agent-core 1133/1133. E2E: `se-flow-5x` and `replay-source` **30/30** (0 fail, 0 cancelled).

### Phase 2 step 3: TP4, the 4.x tooltip rows

`tooltip-4x.ts`, wired into the 4.x case run (`GROUPS_4X`); rows only
for S-TOOLTIP. A 4.x tooltip shows when every gate of
`selectConnectedToolTips` passes (`tooltips.selectors.ts:20-42@bbb4cbc`):

| Condition | Rule | Decided from |
|---|---|---|
| T4-01 | `TP4-T4-01` | The schedule as flows read it (`announcement.helpers.ts:29-32,59-92`): empty zone ✗, unreadable zone ✗, outside ✗, within a day of an edge a candidate |
| T4-02 | `TP4-T4-02` | No frame id ✗ (`isElementInArray`, `array.helpers.ts:12`); a frame form.json lacks or can never match ✗ (frames-4x `frameVerdict`); else "?" (the closed frame service) |
| T4-03 | `TP4-T4-03` | The element probe, keyed `tooltip-<id>`: XPath present ✓, not visible or absent ✗ (`Present` only, line 28); other kinds candidates (closed selection library, D6.3); not probed "?" |
| T4-04 | `TP4-T4-04` | Fail-open (lines 29-30): a rule missing from rules.json ✓; else a candidate with the rule's action |
| T4-05 | `TP4-T4-05` | The segment evaluator: no active segment ✓, an active one listing the tooltip (`tooltips[]`) ✓, active ones that do not ✗, undecided keys a candidate (`segments.selectors.ts:120-127`) |
| T4-06 | `TP4-T4-06`, `SCH-01` | `getHoverMessage` (`publishing.helpers.ts:64-73`): no key 1 ✗ (empty balloon in every language); the reader's text or key 1's ✓ (key 1's only: info); both empty ✗; reader's language unknown with key 1 empty a candidate. An empty message is the schema drop |

`item-gates-4x.ts` holds the gates the 4.x tooltips, launchers and
validations share. flow-4x's schedule and segment code moved there
unchanged (`schedule4x`, `activeSegments4x`); the flow-4x tests pass
with no assertion changed. Fixtures: synthetic `content-4x/tooltip.json`
and `form.json` (served by the 4.x E2E directory, read only when asked).

Fail-then-pass: `tooltip-4x.test.ts` failed to import before the source
(no `tooltip-4x.ts`); with it, 8/8. flow-4x and case-4x unchanged and
passing. E2E: `se-flow-4x`, `replay-4x` and `four-x-evidence` **32/32** (0 fail, 0 cancelled), which serve the `content-4x` directory with the new fixtures.

### Phase 2 step 3: LN4, the 4.x launcher rows

`launcher-4x.ts`, in `GROUPS_4X`; rows only for S-LAUNCHER, following
`selectConnectedLaunchers` (`launchers.selectors.ts:26-78@bbb4cbc`):

| Condition | Rule | Decided from |
|---|---|---|
| L4-01 | `LN4-L4-01` | The target: a flow launcher's flow in flow.json with a name in the reader's locale (the unfiltered flows, `flows.selectors.ts:7`), a template launcher's template in smart-canvas-templates.json, any other's item in knowledge-content.json (`custom-content.selectors.ts:6`); missing ✗; the reader's locale unknown a candidate |
| L4-02 | `LN4-L4-02` ×3 | The schedule, the page (frame) and the element, each its own row (subjects `<id>:schedule`, `:frame`, `:element`) so one failing never hides another; the gates are TP4's |
| L4-03 | `LN4-L4-03` | Fail-open rule, as TP4 |
| L4-04 | `LN4-L4-04`, `SCH-01` | `checkLocaleId` (`publishing.helpers.ts:75-85`): no fallback; a text message needs its `localeId`, a message per language the reader's key; reader's locale unknown a candidate. The schema mirror drops it when the loader knows the locale |
| L4-05 | `LN4-L4-05` | Info: button or icon, and what a click opens (`launchers.component.tsx:122-144`) |
| L4-06 | `LN4-L4-06` | The active segments taken together (`selectActiveToolSegments` unions their lists): a flow launcher needs the launcher in `launchers[]` and its flow in `flows[]`, possibly in different segments; a template launcher only `launchers[]`; any other also `knowledgeContents[]` |

TP4's gates gained `listedIn` and a set-based `audienceRow` in the TP4
commit, so L4-06 reads the union the player reads. Fixture: synthetic
`content-4x/launcher.json` (a flow launcher on the tooltip's page; the
smart-canvas rows read only template launchers, so the flow rows are
unchanged).

Fail-then-pass: `launcher-4x.test.ts` failed to import before the source;
with it, 7/7. E2E: `se-flow-4x`, `replay-4x` and `four-x-evidence` **32/32** (0 fail, 0 cancelled), serving `content-4x` with the launcher fixture.

### Phase 2 step 3: VD4, the 4.x validation rows

`validation-4x.ts`, in `GROUPS_4X`; rows only for S-VALIDATION,
following `selectValidations` (`validations.selectors.ts:17-38@bbb4cbc`)
and `checkForValidationConditions` (`element-helpers.ts:245-292`). The
file's `id` and `formId` are the state's `badgeId` and `frameId`
(`badges.helper.ts:152-196`).

| Condition | Rule | Decided from |
|---|---|---|
| V4-01 | `VD4-V4-01` | The schedule with an empty zone read as `Local` (`timeZone \|\| 'Local'`, line 188), so unlike tooltips and launchers it is not hidden |
| V4-02 | `VD4-V4-02` | The page (frame), as TP4 |
| V4-03 | `VD4-V4-03` | An identification type `getValidationCheckState` does not know ✗ (lines 198-224); else the element row, as TP4 |
| V4-04 | `VD4-V4-04` | Fail-open rule, as TP4 |
| V4-05 | `VD4-V4-05` | The active segments' `validations[]`, by the validation's id (its `badgeId`) |
| V4-06 | `VD4-V4-06` | With publishing on, each validator's message for the locale or locale 1 (`publishing.helpers.ts:43-62`); none ✗ (no text shown); the reader's locale unknown a candidate |
| V4-07 | `VD4-V4-07` | Info: when checks run; no validator passes once the field is left |
| V4-08 | `VD4-V4-08` per validator | Required info; length with no bound ✗ (`length <= null` is false for any value) and min above max ✗; an empty format passes any value; custom: a constant false ✗, true ✓, else "?"; an unknown type ✗ |
| D-12 | `VD4-D-12` per validator | The format compiled in the regex worker: invalid ✗; a custom script parsed as ES2018 in `function (field,context)`: a syntax error ✗. Both throw outside the try, so the validation's status never updates |
| V4-09, V4-10 | `VD4-V4-09` | A set no page in form.json holds ✗ (nothing disabled, `validations.effects.ts:84-95`); a validator that can never pass ✗ (blocked for good); else info: it starts blocked, and released it removes `disabled` even if the page set it (`disable-element-set.helpers.ts:19-44`) |

The 4.x case's prepare now runs `withValidatorRegex` after
`withRegexOutcomes`. Fixtures: synthetic `content-4x/validation.json` and
a disable set on the frame in `form.json`.

Fail-then-pass: `validation-4x.test.ts` failed to import before the
source; with it, 10/10. E2E: `se-flow-4x`, `replay-4x`, `four-x-evidence`, `segment-js-freeze`, `get-evidence` and `visibility-check` (every file serving `content-4x`) **54/54** (0 fail, 0 cancelled).

### Phase 2 step 4: the enabled symptoms

agent-core `coverage/symptoms.ts`: `PHASE_SYMPTOMS` lists each phase's
symptoms; `ENABLED_SYMPTOMS` is their union and `CASE_SYMPTOMS` the same
less S-WIDGET (the widget check answers it alone). The four local copies
are gone: the responder's intake filter, `case-answer.ts` and
`publish-5x.ts` read the shared sets. `other-applications.ts` keeps its
workflow list until the item kinds' A-10 lists land (next commit).

C-5 (a publish after the page loaded, `cdn/cdn.service.ts:90-104,145-156,240-256@3f3adba`)
applies to every content file the player keeps for the page's lifetime,
so a tooltip, launcher or validation case reads `content-config.json` too.

Fail-then-pass: the new symptoms test (both sets), the responder intake
test and the 5.x S-TOOLTIP case test failed (4 tests); with the source,
pass. Unit: agent-core 1135, browser-runtime 3174. E2E: `replay-source` 4/4, `visibility-check` 17/17, `se-flow-5x` 26/26, `se-flow-4x` 26/26 (0 fail, 0 cancelled).

### Phase 2 step 4: the element probe, the language, A-10 for items

- **5.x element.** A tooltip, launcher or validation case with a named
  item runs the element check (`element-not-found`) for that item, its
  files served from what the case already read, and `toolElementOf` reads
  the lookup of the item's **own** element (a validation's disabled
  elements and a workflow's steps are not it): one rendered match in view
  is shown; matched but not rendered or out of view is hidden (T5-04 /
  L5-05 "?" candidate, as the player's own visibility test decides); no
  match where the player looks (none, another frame, a shadow root, a
  broken host, an XPath that does not parse) is absent (✗); several
  matches are shown when one is rendered (the player takes the first
  rendered one); anything the probe could not tell stays "?". The
  lookup's own sentence is the row's evidence. When the route already is
  the element check for that kind, its result is used, not run again.
- **4.x element.** The named item's CSS or XPath joins the page probe's
  request under the key the 4.x rows read (`elementKey`), so T4-03,
  L4-02 (element) and V4-03 are decided as a flow step's element is.
- **Language.** 5.x: the language the SE named ("for French users") is
  the reader's language for T5-02 / L5-03 / L5-02; the case does not read
  the widget's own language, so with none named those rows stay
  candidates. 4.x already reads the page's stored locale.
- **A-10.** The list looked in is the item kind's: `tooltip.json`,
  `launcher.json` or `validation.json` (5.x by `resolveItems`, 4.x by
  `namedItem4x`), with the same one extra request and the item's kind in
  the cause's words.

Fail-then-pass: 8 new tests (element-not-found ×3, tooltip-5x, case-answer
×2, other-applications, responder) failed; with the source, pass. Unit:
browser-runtime 3182. E2E: `replay-source` 4/4, `visibility-check` 17/17, `se-flow-5x` 26/26, `se-flow-4x` 26/26, `replay-4x` 4/4, `four-x-evidence` 2/2, `get-evidence` 3/3, `segment-js-freeze` 2/2 (0 fail, 0 cancelled).

### Phase 2 step 4: wording, Ask Dapty, copy

`router.ts` `toolSymptoms`, beside the Phase 1 routes (how-tos, Studio
wording and the widget stay out):

| Wording | Symptoms | Route |
|---|---|---|
| "the validation is not firing / doesn't trigger / not running" | S-VALIDATION | content check, validation, the name |
| "the Save button is not disabled", "field not disabled", "stays disabled" | S-VALIDATION | the same (the disable group, V5-08 / V4-09) |
| "not validated", "no error message" (no kind named) | S-VALIDATION | the same |
| "the Save button does nothing", "nothing happens when I click…" | S-LAUNCHER + S-VALIDATION | content check, launcher, **no name**: which item the button is is not known, and a launcher looked up by a validation's button name would be called unpublished |
| "the tooltip/launcher isn't showing" (several kinds, not visible) | each kind named | the first kind's content check; the others' groups run in the case |

Ask Dapty: `asksDaptyFor` is `CASE_SYMPTOMS`, so a tooltip, launcher or
validation case asks it too, and when it gives up the KB card for the
question joins (the one cards gate, unchanged). The question is
`Apty <version> <kind>: …` for those kinds ("launcher or validation" for
the button union); a workflow question keeps `Apty <version>: …`, as D-KB
decided. Copy: `checkPack.titleItemValidation` in en and zh, the card
title for S-VALIDATION.

Fail-then-pass: 14 new tests (router 10, Ask Dapty 2, the card title 2)
failed; with the source, pass. The E2E run caught one more: an element
check of a validation took the new title over its own ("Why Apty may not
find the element of …"), so the validation title is for the content
check only (the second title test, fail-then-pass). Unit: agent-core
1135, browser-runtime 3195, ui 553, extension 843. E2E: `ask-dapty`, `kb-decision` 4/4, `kb-matches` 6/6, `replay-source` 4/4, `se-flow-5x` 26/26, `se-flow-4x` 26/26, `visibility-check` 17/17 (after the title fix), 0 fail, 0 cancelled.

### Phase 2 step 5: the E2E matrix

Two files, each case through `se-flow-kit.mjs` `runCase` and
`assertCleanCase` (the Phase 1 matrix's assertions: every content request
a GET with no cookie, each path once and `content-config.json` once, the
request count, no model request on the check path, no URL on the card, no
console error, no customer code ran, the rows before the result).
Synthetic tenant, applications, items and pages only.

| Case | 5.x (`se-flow-phase2-5x`) | 4.x (`se-flow-phase2-4x`) |
|---|---|---|
| S-TOOLTIP, element absent | TP5-T5-04 ✗ | TP4-T4-03 ✗ |
| S-TOOLTIP, element on the page | T5-04 not a cause | T4-03 not a cause |
| S-LAUNCHER, element absent | LN5-L5-05 ✗ | LN4-L4-02 ✗ |
| S-VALIDATION, a regex that does not compile, then Re-check after the fix | VD5-V5-09 ✗, flips | VD4-D-12 ✗, flips |
| "tooltip/launcher isn't showing" (the union) | both lists read | (routing is shared; unit-tested) |
| A-10 for an item | CTX5-W5-03, one extra request | CTX4-P4-06, that application's `content-config.json` and `tooltip.json` only |
| IDs given | no `app-urls.json`, "Page address matching" not checked | the same |
| IDs found on the page | `app-urls.json` read once | the same |
| A bare how-to | no content request | the same |

Fail-then-pass: against the source at `044dfb3` (before the element
probe and the wording), `se-flow-phase2-5x` failed 6 of 9 (the TP5 and LN5 element rows were TI5-01, the validation title did not exist, the union read one list, A-10 looked only in the workflow list, the IDs-given tooltip was not decided) and `se-flow-phase2-4x` failed 4 of 8 (T4-03 / L4-02 not decided, the validation title, A-10 for an item); the cases that passed are the matrix-only ones (IDs found, the bare how-to) and the two 'not a cause' negatives. At this commit: `se-flow-phase2-5x` 9/9, `se-flow-phase2-4x` 8/8, 0 fail, 0 cancelled; slowest case 42 s, under the suite's 180 s.

### Phase 2 step 6: Checkpoint 2

- **The audit named only Phase 1.** `npm run audit:apty-coverage` ran
  `--phase 1`, so the Phase 2 list was never checked by that command (it
  passed only because every condition has a rule). `--phase` now takes a
  comma list and the script runs `--phase 1,2`. Fail-then-pass: the new
  script test ("checks each phase in a comma list") failed, reading
  `1,2` as one phase; with the change it passes (script tests 8/8).
- **Result, at the checkouts (apty-dap `9ee2dcca`, apty-assist
  `149cfc0`), pinned:** `✓ 268 conditions; every hashed range matches the
  checkouts; 268/268 have ruleIds`. Every `phases["2"]` condition is
  mapped. The 12 "newer" lines are Phase 1 conditions (C-18, W5-08,
  W5-40, W5-45, W5-46, W5-48, W5-51, W5-63) verified on `a2d73e67` /
  `3ad61ef9`, recorded at Phase 1-close step 5; none is Phase 2.
- **Unmapped files.** 59 files under the audit's directories are cited by
  no range (63 at Phase 1). The 10 under the Phase 2 directories were
  read for a missed condition; none decides whether an item shows:
  - 4.x `tools-ui/tooltips/{index,tooltips.actions,tooltips.effects,tooltips.reducer}.ts`
    and `tools-ui/launchers/{index,launchers.actions,launchers.effects,launchers.reducer}.ts`
    (apty-assist `149cfc0`): plumbing. The effects send each item's
    element fields to the content script (`tooltips.effects.ts:41-57`,
    `launchers.effects.ts:29-43`), reset the check state of items outside
    the active frames (`tooltips.effects.ts:71-81`, `launchers.effects.ts:66-76`;
    the frame gate is already a row, `item-gates-4x.ts`), and default a
    tooltip's appearance to `Icon` (`tooltips.effects.ts:95`). The
    reducers replace items by id (`tooltips.reducer.ts:40-62`,
    `launchers.reducer.ts:40-65`). Nothing is dropped.
  - 5.x `tool-items/tooltip/tooltips.service.ts:18-20` (apty-dap
    `9ee2dcca`): loads the list with the reader's language through
    `cdn.service.ts`, which T5-02 already cites.
  - 5.x `tool-items/validation/validation.store.ts:9-17`: validations are
    keyed so one whose field leaves the page is dropped and cannot keep
    its group disabled. The same at `3f3adba`, `a2d73e67` and `9ee2dcca`.
    It removes a stale block rather than causing one, so it is no row.

#### Hand-test script (Checkpoint 2)

Synthetic names; map each to a real page and item. "Rows" are the
checklist rows; "result" is the case's answer.

| # | Version | Page | Type | Should see |
|---|---|---|---|---|
| 1 | 5.x | A page without the tooltip's element | `My tooltip 'Lead source help' isn't showing` | Title "Why “Lead source help” may not be visible"; the element row ✗ "matches nothing on this page"; the result names it |
| 2 | 5.x | The page that holds that element | the same | The element row ✓ (its lookup sentence as evidence); the language row "?" (no language named) |
| 3 | 5.x | The same page | `… isn't showing for French users` | The language row decided for French (✓, or ✗ with no French text) |
| 4 | 5.x | A page without the launcher's button | `the 'Start: Create a lead' launcher is not visible` | The launcher's element row ✗ |
| 5 | 5.x | A form with a validated field; the validation's regex saved invalid in a test tenant | `the 'Email format' validation is not firing` | Title "Why the “Email format” validation may not check its field or hold its button"; a row "not a valid regular expression" ✗. Fix and publish, then Re-check: that row is gone |
| 6 | 5.x | Any page with a Save button | `the Save button does nothing` | Launcher and validation rows; no row calls the button "unpublished"; Ask Dapty's question starts "Apty 5.x launcher or validation:" |
| 7 | 5.x | A page two applications match; the tooltip only in the second | `My tooltip 'Region help' isn't showing` | A row: two applications match "so the tooltip is never loaded here"; one extra read |
| 8 | 5.x | Any | case 1 plus `tenant <id> application <id> environment <id>` | Not checked: "Page address matching, because you gave the IDs"; no `app-urls.json` read |
| 9 | 4.x | A page without the tooltip's XPath element | `My tooltip 'Account owner help' isn't showing` | The 4.x element row ✗ |
| 10 | 4.x | A page without the launcher's element | `the 'Start lead tour' launcher is not visible` | The launcher's element row ✗ |
| 11 | 4.x | A form; the validation's regex saved invalid | `the 'Email field check' validation is not firing` | The D-12 row "status never updates" ✗; fix, publish, Re-check: it flips |
| 12 | either | Any | `How do I add a tooltip?` | A how-to: no content read, no checklist |

### FINISH-ALL Step 0: D-01

Read at the pin (apty-assist `bbb4cbc`): `player3.0/window.var.js:15-53`
answers `EXECUTE_ADVANCED_JS`. `executeScript` (lines 89-92) turns a
non-object result into `{}`. A script that throws (a CSP that blocks
`unsafe-eval` makes `new Function` throw; a top-level `await` is a syntax
error there) or a result `postMessage` refuses (a Promise) falls into the
`catch`, which runs the inline copy `executeAptySegmentationScript`; the
player adds that copy whenever segment-js is not empty
(`react.element.helper.ts:26-37`, `index.tsx:346`). Where the copy is
missing (the page blocks inline scripts), the reference throws, the inner
`catch` sets `{}`, and `finally` posts it (lines 40-53). The reply sets
the custom data and `segmentJSExecuted` (`advanced-js.effects.ts:20-25`),
so the resolver is not held. No reply comes only when `window.var.js` is
not on the page, or when a non-cloneable result (a DOM object) fails the
`try` post and, with the inline copy present, the `finally` post too
(inferred, SCR-14/4x). Nothing throws before the first post.

What changed:

| Where | Was | Now |
|---|---|---|
| `segment-js-freeze-4x.ts` LD4-SCR-13 | ✗ "waits for segment-js forever" for a CSP block, an async script, a function, a plain value or a DOM object | Always "?" (candidate). D-01 is listed as a possible reason only for no `window.var.js` (with no segment active the player waits for good) or a page object (inferred). A CSP block, a function, a plain value or an async script add "segment-js.js does not hold the widget back: …, so the segments' keys and Custom user IDs (D-38) read nothing" |
| `verdicts.ts` SCR-14 (4.x segment) | function: empty object; DOM: "likely cannot be sent … no reply"; plain value: "not an object of segment data" | function and plain value: replaced with an empty object, keys and Custom user IDs read nothing; DOM: no reply only with the inline copy present, else `{}` (candidate); `null`: passed on as is (candidate) |
| `verdicts.ts` SCR-03 (4.x segment, Extension mode) | "returns a Promise, so the player gets no reply"; `await`: "does not run at all" | The player runs the inline copy instead; where the page blocks inline scripts the segments see an empty object |

The owner's 2026-11-29 confirmation of the CSP freeze (the E2E's old
header) is superseded by the 2026-12-04 answer "follow the evidence";
the manifest's SCR-13/4x text already said a CSP-blocked script replies
`{}`.

Fail-then-pass: with the two source files reverted and the new tests
kept, `segment-js-freeze-4x.test.ts` has 5 failing, `load-4x.test.ts` 1
and `scripts.test.ts` 1; with the change, 10/10, 17/17 and 30/30
(browser-runtime diagnosis 1112/1112, agent-core scripts 52/52). E2E
`segment-js-freeze`: 0 of 2 against the old build, 2/2 with the change.

### Phase 3 step 1: the inventory

Read at the pins (5.x `3f3adba`, 4.x `bbb4cbc`): the 5.x announcement,
checklist, knowledge-content, popup, reminder, baseline-journey and
`active-dialog` services under `tool-items/`; `visibility-rules/` (later,
recurrence, the combined evaluator); `permalink.service.ts`;
`locale.service.ts` and `locale-fallback.ts`; the announcement,
checklist, knowledge-content and widget mappers; `cdn.service.ts`'s
announcement, checklist and knowledge-content paths; the widget tab bar,
search filter, favourites controller, chat storage, position controller,
themes and launcher style. 4.x: the announcements effects, selectors,
helpers and recurrence helpers; onboarding selectors; the tool-list
selectors and component (knowledge content); custom-content effects;
segments selectors; locales effects; activities effects and helper;
themes-v2 effects; the custom-theme service. Every range was printed and
its first and last lines checked before hashing.
`check-apty-coverage.mjs --pinned --phase 1,2,3` passes (327
conditions; the twelve "newer" ranges are the Phase 1 ones verified on
`a2d73e67` / `3ad61ef9`).

`phases["3"]` lists 90 conditions (O4-05, O4-06, G4-05 and K4-08 came from the uncited files, below):

- 5.x, new (31): A5-02…08; C5-04, C5-05; K5-01…06, K5-08…11; G5-13,
  G5-14; C-11, C-13, C-19 (inferred), C-20, C-21, C-22; C-23 and C-24,
  recorded with no rule (below).
- 4.x, new (28): A4-01…16; O4-01…04; K4-01…07; D-11, D-36, D-40.
- Reused (27): C-1, C-2, C-3 (alias C-12), C-4, C-5, C-8, C-9; W5-72
  (aliases C5-02, C5-03); P5-01; W5-07 (alias G5-12); W5-19 (the
  workflow form of K5-04); K5-07; D-14, D-16, D-28, D-29, D-30, D-31,
  D-32, D-38, D-39, D-41; G4-04 (the 4.x language order the LO4 rows
  use).

IDs the prompt names but se-flow-coverage did not define are defined
here: A5-03 (audience), C5-04 (name), K5-02 (name), K5-03 (audience),
K5-06 (opened by id), K5-09 (favourites), G5-13 (the widget's language
order), and the split of A4-01…16, O4-01…04 and K4-01…07 one condition
each (the manifest holds the text).

Re-cited before any rule uses them:

| ID | Finding | Evidence |
|---|---|---|
| A5-07 | Line-level now (WP8 had "NOT VERIFIED"): the list is visibility-filtered and sorted by `order` (null last) then name; only `announcements[0]` shows, and none while a checklist success dialog, knowledge content, workflow or announcement is active | `cdn.service.ts:693-714`, `announcement.service.ts:75-80`, `active-dialog.service.ts:23-29`, `announcement.mapper.ts:186@3f3adba` |
| A5-08 | **Corrected.** "Bypasses every check" overstated: `AN:` skips the visibility rules, but the item comes from the mapped list, so A5-02 still drops it | `permalink.service.ts:120-122`, `announcement.service.ts:91-101`, `cdn.service.ts:924-935@3f3adba` |
| K5-05 | Verified defect: the permalink builds `KC-<id>` and compares it with `content.id`, which the read schema requires to be a UUID, so it never matches | `permalink.service.ts:116-118`, `cdn.service.ts:888-894`, `knowledge-content.schema.ts:159-171@3f3adba` |
| C5-05 | se-flow-coverage cites `checklist.mapper.ts:261-298`, past the end of the file at the pin; the ticked set is `:10-15` | `checklist.mapper.ts:10-15@3f3adba` |
| C-22 | **Corrected.** The widget position is stored per app+env, not per user: the key is scoped by `appId-envId` only | `local-storage.service.ts:84-88,125-128@3f3adba` |
| K5-11 | **Corrected.** `process-group.json` is in the CDN file list, but the player never asks for it (0 hits for `PROCESS_GROUP` under the player) | `application-environment-files.ts:180@3f3adba` |
| A4-15 | Located: with publishing on, `properties[locale] \|\| properties[1]`; neither present makes `localeData.CTA` throw when the announcement renders (Apty defect) | `publishing.helpers.ts:102-105`, `i18n.effects.ts:94`, `announcements.tsx:501-503@bbb4cbc` |
| K4-02 | With an active segment the 4.x list takes only that segment's `knowledgeContents`; an active segment with none lists no knowledge content at all | `segments.selectors.ts:37-53`, `tool-list.selectors.ts:69-72@bbb4cbc` |
| K4-04 | A 4.x knowledge content in any tag leaves the main list (as D-29 does for flows), and no rule is checked for it | `tool-list.component.tsx:113-126@bbb4cbc` |

C-23 and C-24 have no row: the baseline journey only records analytics
after 30 minutes of inactivity (`baseline-journey.service.ts:37-60`),
and analytics never show the user anything (a self-hosted player never
reports; an invalid event is logged and dropped,
`analytics.service.ts:97-129@3f3adba`). Content aggregation (K4-06)
comes from an API call the Agent may not make (A1), so its rows can only
say it is appended after the sorted list.

**Uncited files under the Phase 3 folders (63), read at the pins.** The
manifest now cites four more of them (O4-05, O4-06, G4-05, K4-08, found
here). I re-read the ones that matter (`conditions-evaluator.ts`,
`announcement-user-preference.service.ts`, `onboarding.effects.ts`,
`onboarding-list.component.tsx`, `locales.selectors.ts`,
`group-content.component.tsx`) line by line before citing them.

Decide nothing (actions, reducers that store what they are given,
re-exports, stores, types, plain lookups); 4.x paths under
`player3.0/src/components/`, 5.x under
`packages/apps/player/src/main-content-script/`, all whole files:

- 4.x: `Technical/themesV2/themes-v2.{actions,reducer}.ts`;
  `app/group-content/group-content.{actions,reducer}.ts`;
  `app/keywords/keywords.{actions,reducer}.ts`;
  `app/locales/locales.actions.ts`; `onboarding/{index,onboarding.actions,onboarding.reducer}.ts`;
  `tool-list/custom-content/{index,custom-content.actions,custom-content.reducer}.ts`;
  `tools-ui/activities/activities.{actions,reducers,selectors}.ts`;
  `tools-ui/announcements/{index,announcements.actions,announcements.reducer}.ts`.
- 5.x: `locale/language-option.ts`, `locale/use-locale.controller.ts`;
  `tool-items/checklists/checklist-content.store.ts`;
  `tool-items/knowledge-content/knowledge-content.store.ts`;
  `tool-items/content-aggregation/content-aggregation.types.ts`;
  `tool-items/baseline-journey/baseline-journey-steps.mapper.ts`;
  `visibility-rules/conditions.types.ts`.

Decide something, but not whether an item is shown, or already covered:

| File | Lines @pin | What it decides | Covered by |
|---|---|---|---|
| 5.x `visibility-rules/conditions-evaluator.ts` | 106-149 | Condition semantics (a missing value fails even NotEquals; left to right; empty is false) | Nothing: `ConditionEvaluator` is referenced nowhere in the player at `3f3adba` but in its spec, so it decides nothing today |
| 5.x `announcement-user-preference.service.ts` | 19-25, 120-122 | A completion is "scheduled" only for REPEAT; the range key is always today's UTC date | Storage only; what shows is A5-05 / A5-06 |
| 5.x `checklist-user-preference.service.ts` | 61-84, 220-226, 308-318 | Ticks, success dialog, completed counts | C5-05; the dialog is A5-07's checklist success dialog |
| 5.x `reminder-user-preference.service.ts` | 18-53 | Reminder create/update/done | C-11 |
| 5.x `checklist-success.service.ts` | 30-46 | Success dialog waits while another dialog is up, retrying each second | A5-07 (dialog gate) |
| 5.x `popup/popup.service.ts` | 53-103 | No resolved popup shows nothing | P5-01 |
| 5.x `help/help-content.service.ts` | 16-26 | Throws with no locale; hide-when-empty flag | W5-07; P5 hide-when-empty rows |
| 5.x `checklist-content.service.ts` | 21-24 | Checklists read in the widget language | G5-13 |
| 5.x `locale/locale.store.ts`, `use-tool-name-locale.controller.ts` | 13-17; 13-40 | Store default `en`; a text knowledge content is labelled "Unknown Tool" in the name helper | G5-13; cosmetic, no row |
| 5.x `baseline-journey-store.service.ts`, `content-aggregation.service.ts`, `common-mappers/content-html.mapper.ts`, `visibility-rules/device-data.service.ts` | 170-257; 16-19; 1; 11-32 | Analytics run records; opens an aggregated item's URL; strips empty paragraphs; device data | C-23; K4-06 note; cosmetic; nothing shown |
| 4.x `themesV2/themes-v2.selectors.ts` | 28-63 | Banner position and icons from the default theme | D-40 |
| 4.x `app/keywords/keywords.effects.ts` | 16-27 | A failed keywords call stores an empty map, so keyword search matches nothing | D-31 |
| 4.x `onboarding.effects.ts`, `onboarding-list*.tsx`, `onboarding-task*.tsx` | 66-87, 91-128, 16-43, 119-220 | Deployable items, ticks, pending item, counts; an empty list renders "0" | O4-05, O4-06; the rest display only |
| 4.x `app/locales/locales.selectors.ts` | 7-37 | Picker lists `showInPlayer` locales | G4-05 |
| 4.x `custom-content-modal.tsx` and the seven `content-*.tsx` viewers, `custom-content.selectors.ts` | 67-207; whole; 10-15 | Viewer by type (iframe/video/image/text, error text otherwise) | C-19 analogue for 4.x: viewer blanked by page CSP is NOT VERIFIED; no row |
| 4.x `group-content.component.tsx`, `group-content-row.component.tsx`, `group-content-tags-renderer.component.tsx` | 131-265; 44-104; 20-31 | Most-used, favourites, tag groups | K4-08, D-29, D-30 |
| 4.x `announcement-cta.effects.ts`, `actions/cta/cta-actions.component.tsx`, `actions/legacy/legacy-actions.component.tsx` | 76-161; 20-52; 23-44 | After every CTA is visited, or Hide, the announcement is removed and stored | A4-05 |

### Phase 3 step 2: the schema mirrors

5.x (`v5.ts`), mirrored from the read schemas at `3f3adba`, item by
item: `announcement.json` (the canvas rows, columns, images and buttons;
the recurrence union with its summary, ranges and repeat options),
`checklist.json`, `knowledge-content.json`, `tag.json`, `labels.json`,
`theme.json` and `smart-canvas-template.json` (sections and template
lists by presence only); `most-used-content.json` whole. Values that fall
back are let through: button style, alignment and `displayAs`, checklist
task `type`, knowledge-content `type`, theme `mode`. 4.x (`v4.ts`): a
non-list `announcement.json` (the sort throws), A4-15 (no
`properties[locale]` or `[1]`), O4-01 / O4-02, K4-03. 4.x name checks use
the player's truthiness, so a name of one space counts, as it does
there. Parity rows in `schema-mirror-parity.md`.

Fail-then-pass: with `v5.ts` at HEAD the seven new 5.x tests fail
(57 run, 7 failed), with it 57/57; with `v4.ts` at HEAD the three new
4.x tests fail, with it 60/60. agent-core 1145/1145 (after `ee0e9be`),
browser-runtime 3197/3197 on the rebuilt packages.

Found on the way: the step 1 push skipped preflight (docs only), and
`inferred.test.ts` then failed: the manifest marks C-19 inferred, the
candidate list did not hold it. Fixed in its own commit (`ee0e9be`).

### Phase 3: the reach audit (owner addition, 2026-12-05)

`check-apty-coverage.mjs` reads agent-core `symptoms.ts` as text
(`OWN`, `PHASE_SYMPTOMS`) and, for a phase from 3 on, fails each listed
condition (by ID or alias) that has no rule ID, whose rule IDs no
non-test source file under agent-core or browser-runtime names as a
string, that lists none of the phase's symptoms in its new `symptoms`
field, or whose `group` none of those symptoms' check groups (with
Context and Platform) is. Phases 1 and 2 are not held to it.

Fail-then-pass: the three new tests (the table parser, the five
failure kinds plus a pass on a synthetic manifest, the command on a
synthetic manifest and `symptoms.ts`) fail against the old script (the
file cannot import the new functions: 0/1), and pass 11/11 with it.
`--pinned --phase 1,2` still passes; `--phase 3` now fails all 90
`phases["3"]` conditions, as it should until steps 3 and 4 give each a
rule, its symptoms and the enabled Phase 3 symptoms.


### Phase 3 step 3: AN5, the 5.x announcement rows

`announcement-5x.ts`, run by the 5.x case for S-ANNOUNCE (and S-LINK for
A5-02 and A5-08). apty-dap @3f3adba:

- A5-02: the mapper renders the reader's row, else the `en` row
  (`tool-items-schema/src/mappers/announcement.mapper.ts:129`;
  `shared/core/src/utilities/locale-fallback.ts:18-33`), or a published
  layout found by `popupSourceId` (`shared/contracts/src/dap/mappers/popup.mapper.ts:41-49`);
  with neither it returns undefined (`announcement.mapper.ts:138-140`).
  Without the reader's language named, a missing English row is a
  candidate.
- A5-04: Later hides it while the tab's sessionStorage Later key holds
  its id (`visibility-rules/later-rule.service.ts:15-22`). The page read
  of that one key is the `later` page fact; until step 4 reads it, the
  row is a candidate.
- A5-05: NONE/ONCE: shown while no completion by an ending action exists
  (`announcement.mapper.ts:80-91`; `recurrence-rule.service.ts:254-264`).
  Ending actions: the body's DONE and DISMISS buttons, or a layout's
  dismiss and done, or its custom actions once all are played
  (`announcement.mapper.ts:153-167`; `popup.mapper.ts:60-73`). Later is
  never an ending action. A schedule on a one-time announcement is an info
  row: it is not enforced.
- A5-06: REPEAT: ended in this period hides it
  (`recurrence-rule.service.ts:206-214,234-236`); the day and the count
  are the player's arithmetic, ported (`recurrence-rule.service.ts:35-200`;
  `shared/core/src/utilities/date-diff-counter.ts:5-24`). The Agent's
  clock is not the user's, so a day off the schedule is a candidate, never
  a ✗.
- A5-07: the list is sorted by order (none last) then name
  (`cdn/cdn.service.ts:702-713`); an announcement ahead of the named one
  is a candidate. An open dialog (the `dialogOpen` page fact) is a ✗.
- A5-08: the link opens it by external id with no visibility rule
  (`permalink/permalink.service.ts:120-122`; `cdn/cdn.service.ts:924-935`),
  but A5-02 still drops it.

Card layers: AN5 1; AN5-A5-04 2 (the page); AN5-A5-05 and AN5-A5-06 3
(the user's file).

Fail-then-pass: `announcement-5x.test.ts` (12 tests) fails to import
without the module, and passes 12/12 with it. `phase3-coverage.test.ts`
(7 tests, A5-02…A5-08) fails 7/7 on the manifest before this commit (no
rule IDs) and passes 7/7 after. browser-runtime 3216/3216, agent-core
1145/1145. `--phase 3` now reports A5-02…08 only as "no phase 3 symptom
runs", which step 4 clears by enabling the Phase 3 symptoms.


### Phase 3 step 3: CL5, the 5.x checklist rows

`checklist-5x.ts`, run by the 5.x case for S-CHECKLIST. apty-dap @3f3adba:

- C5-04: the name in the reader's language, else English, a blank one
  counting as none (`tool-items-schema/src/mappers/checklist.mapper.ts:30-33`;
  `shared/core/src/utilities/locale-fallback.ts:14-31`).
- CL5-W5-72 (owner addition, 2026-12-05): the reused W5-72 (with its
  aliases C5-02, C5-03) gets a checklist row of its own instead of
  stretching LC5-W5-72. An item whose target is not among the published
  workflows and knowledge content is left out (`checklist.mapper.ts:24-45`;
  `cdn/cdn.service.ts:484-503`), and a checklist left with no item is
  dropped (`cdn.service.ts:501-503`). With every target found, an info row
  says each item still follows its own target's audience.
- C5-05: ticked iff the target's id is in the user's `flows[]` or
  `customContents[]` (`checklist.mapper.ts:10-15,43`): an info row with the
  count and the unticked items.
- C-13: the tab shows only with a checklist left (`WidgetTabBar.tsx:47-54`).

Decision: W5-72's manifest `group` moves from Launch to Item, the group
symptoms.ts names for "the checklist's items" and the one S-CHECKLIST
runs. LC5-W5-72's row keeps its own Launch group in the case.

Fail-then-pass: `checklist-5x.test.ts` (6 tests) fails to import without
the module; while writing it, the W5-72 test failed on an empty
`workflow.json` read as "not loaded" (no cause) and passes once an empty
file counts as read. `phase3-coverage.test.ts` CL5 cases (4) fail on the
manifest before this commit and pass after. browser-runtime 3226/3226.


### Phase 3 step 3: KC5 and WL5, 5.x knowledge content and the widget list

`kc-5x.ts` (S-KC; S-LINK for K5-02, K5-05, C-19) and `widget-list-5x.ts`
(S-KC and S-LIST). apty-dap @3f3adba:

- K5-02: the name in the reader's language, else English
  (`tool-items-schema/src/mappers/knowledge-content.mapper.ts:16-20`); with
  none it is dropped everywhere.
- K5-01 / K5-04: `hideFromWidget` defaults to true when absent
  (`shared/contracts/src/dap/knowledge-content/knowledge-content.schema.ts:52`);
  hidden, it leaves the widget list only (`knowledge-content.mapper.ts:31`;
  `cdn/cdn.service.ts:418`). One row: K5-01 when the field is absent, else
  K5-04.
- K5-06: opened by id it passes the visibility rules (`cdn.service.ts:468-479`):
  info.
- K5-05: the `KC:` link looks up `KC-<key>` against UUID ids
  (`permalink/permalink.service.ts:116-118`; `cdn.service.ts:888-894`;
  `knowledge-content.schema.ts:159-171`): a candidate Apty defect.
- C-19 (inferred): a URL item opens with `window.open`
  (`tool-items/knowledge-content/knowledge-content.service.ts:95-99`;
  `browser/browser.service.ts:5-7`): a candidate.
- WL5: K5-08 most-used reads workflows only (`widget.mapper.ts:59`); K5-09
  a favourite is the id in the user's `favorites` for its kind
  (`widget.mapper.ts:21-27`; `user-help-preference.controller.ts:14-40`),
  shown when the user's file was read; K5-10 search from 2 characters on
  names and keywords (`search-filter.controller.ts:54-67`); K5-11 process
  groups are never read (`application-environment-files.ts:180`); C-22 the
  position per application and environment
  (`use-widget-position.controller.ts:22-39`; `local-storage.service.ts:84-88,125-128`).
  All info rows.

Decision: S-KC's groups gain Widget and Launch in `symptoms.ts`.
Knowledge content shows only in the widget list and opens by launch, and
the prompt puts the list rows (D-29…D-31) under "S-KC and S-LIST". S-KC is
not enabled until step 4, so no Phase 1–2 case changes.

Fail-then-pass: `kc-5x.test.ts` (9 tests) fails to import without the
modules and passes 9/9; the phase3-coverage KC5/WL5 cases (12) fail on the
manifest before this commit and pass after. agent-core 1145/1145,
browser-runtime 3247/3247.


### Phase 3 step 3: LO5, the 5.x widget language

`locale-5x.ts`, for S-LOCALE; `widgetLanguage5x` also feeds every 5.x
case's page language. apty-dap @3f3adba:

- G5-13: the stored choice, else the enabled default, else the
  `<html lang>` prefix, else the first enabled
  (`locale/locale.service.ts:30-54`), over enabled rows only
  (`cdn/cdn.service.ts:224-225`). The stored choice is in the extension's
  storage, which the Agent does not read, so the language is decided only
  when the SE names it or the application has one enabled language;
  otherwise the row is "?" and names the likely language. The
  `<html lang>` page read is the `htmlLang` page fact (step 4 wires it).
- G5-14: each field falls back to English on its own
  (`shared/core/src/utilities/locale-fallback.ts:18-33`): for the item the
  SE names (any 5.x kind), the text fields the reader's row lacks and
  English has are a ✗ with the fields named. When the name matches items
  in several files, an exact match (ID or full name) wins over one whose
  name only contains it: "Create a lead" is the workflow, not the launcher
  "Start: Create a lead" (found by the Phase 3 E2E, step 5).

The Phase 2 gap (owner-approved assertion changes): the case run now hands
`widgetLanguage5x(...).code` to the groups, and the tooltip and launcher
groups load `application-locales.json`. Fail-then-pass: the new
case-answer test "with one enabled language the widget's language decides
T5-02" fails before (T5-02 `unknown`) and passes after; with two languages
and none named it stays `unknown`. No existing assertion changed.

Fail-then-pass for LO5 itself: `locale-5x.test.ts` (4 tests) fails to
import without the module and passes 4/4.


### Phase 3 step 3: the popup row (AN5-P5-01)

The reused P5-01 (LI5-P5-01 is an info row in the workflow case) gets a
Phase 3 row of its own, run for S-ANNOUNCE when the announcement renders a
layout: the layout's translations come from the reader's row, else the
English row, else none, and the buttons then read their default names
(`shared/contracts/src/dap/mappers/popup.mapper.ts:46-49`@3f3adba). ✓ in
the reader's language, info with English, ✗ with neither.

Fail-then-pass: the new announcement-5x test "P5-01: a layout's text…"
fails without the row (12/13) and passes with it (13/13).


### Phase 3 step 3: UH5, saves, reminders and Ask Dapty chats

`user-history-5x.ts`, for S-SAVE, S-REMIND and S-DAPTY. The user file is
only read (GET, once per case); C-3 and C-4 are named from what it shows,
never by testing a write. apty-dap @3f3adba:

- C-2 / C-4 (reused): the workflow group's user-file risks
  (`userFileFindings`, now exported from `workflow-5x.ts`) run for S-SAVE
  and S-REMIND with no workflow, so C-3's workflow row stays out.
- C-3 (reused, alias C-12), the same rule ID UH5-C-3 as the owner asked:
  for S-SAVE, a named workflow or knowledge content missing from the
  user's `favorites` is a candidate failed save
  (`user-help-preference.controller.ts:14-40`; `axios-client.ts:143-157`);
  for S-REMIND, a file with no reminder is a candidate failed save.
- C-11: `features.reminders` off schedules none; a done reminder or one
  whose time has passed never fires; one ahead fires from one timer per
  tab and not on a restricted URL
  (`tool-items/reminder/reminder-scheduler.service.ts:35-76`). More than
  2^31-1 ms ahead (24.8 days) is a candidate, NOT VERIFIED in the player.
- C-20: chats are kept under `users/{id}/widget-chat/`
  (`widget/ai-chat/widget-chat-storage.service.ts:26-31`), so C-2 and C-3
  apply: an info row for S-DAPTY, group Knowledge (the group S-DAPTY runs).

Fail-then-pass: `user-history-5x.test.ts` (7 tests) fails to import
without the module and passes 7/7; the phase3-coverage UH5 cases pass
after the manifest change. browser-runtime 3260/3260.

### Phase 3 step 3: AN4, the 4.x announcement rows

`announcement-4x.ts`, wired into the 4.x case run (`GROUPS_4X`); rows for
S-ANNOUNCE, and only A4-01 for S-LINK. It reuses the 4.x shared gates
(`item-gates-4x.ts`: `frameRow`, `audienceRow`, `ruleRow`, now with the
AN4 family). apty-assist `player3.0/src/` @bbb4cbc:

| Condition | Rule | Decided from |
|---|---|---|
| A4-01 | `AN4-A4-01` (Launch, S-LINK) | A link finds it by `externalUniqueId` and skips every other check (`announcement.helpers.ts:178-188`; `announcements.effects.ts:177-182,273-293`): none ✗ |
| A4-02 | `AN4-A4-02` (User history) | Info: announcements wait for the user's progress (`announcements.effects.ts:185-190`) |
| A4-03 | `AN4-A4-03` (Audience) | `scheduleConfig`, or a One Time built from `scheduleEnabled` / `fromDate` / `toDate` (`recurring-announcement.helpers.ts:135-151`): outside ✗, within a day of an edge a candidate (the Agent's clock is not the user's), Repeat inside "?" |
| A4-04 | `AN4-A4-04` (Audience) | Info: a failed schedule check drops it until reload (`announcements.effects.ts:263-269,295-313`) |
| A4-05, A4-06 | `AN4-A4-05` (User history) | The user file's `toolsCompletionProgress.announcements` (read, never written): accepted with no CTA ✗; an alert republished after acceptance ✓ (A4-06); CTAs a candidate; no file "?" (`announcements.selectors.ts:108-118`; `announcement.helpers.ts:106-123`) |
| A4-07 | `AN4-A4-07` (Audience) | A goal alert's audience (`announcement.helpers.ts:126-157`): a candidate |
| A4-08 | `AN4-A4-08` (Audience) | Dismissed this session (`announcement.helpers.ts:191-194`): the page fact `dismissedAnnouncements` (read in step 4); unread a candidate |
| A4-09 | `AN4-A4-09` (Rules) | The shared rule row |
| A4-10 | `AN4-A4-10` (Context) | The shared frame row on `formId` |
| A4-11 | `AN4-A4-11` (Audience) | `ignoreSegmentationCheck` ✓; an alert follows its own `krDetails.segmentIds`; else the shared segment row on `announcements[]` (`segments.selectors.ts:153-161`; `announcement.helpers.ts:196-206`; `announcements.effects.ts:116-141`) |
| A4-12 | `AN4-A4-12` (Rules) | Each condition is asked of the page with a timeout (`announcements.effects.ts:156-169,254-260`): a candidate |
| A4-13 | `AN4-A4-13` (Item) | Info: the busy gate (`announcements.effects.ts:411-439`) |
| A4-14 | `AN4-A4-14` (Item) | A smart-canvas template `smart-canvas-templates.json` lacks gives no buttons (`announcements.effects.ts:504-560`) ✗ |
| A4-15 | `AN4-A4-15` (Item) | With no text for the locale or key 1 the player throws when it shows it (`announcements.tsx:501-503`); the v4 mirror drops it, and the row names the drop |
| A4-16 | `AN4-A4-16` (Item) | One at a time by priority then name (`announcement.helpers.ts:160-175`): one ahead a candidate |

Manifest: A4-01…A4-16 move from the group "Announcement" (no symptom runs
it) to the groups S-ANNOUNCE runs (Item, Audience, Rules, User history)
plus Context; A4-01 to Launch for S-LINK. The reach audit's remaining
message for them is the expected "no phase 3 symptom runs" until step 4.

Fail-then-pass: `announcement-4x.test.ts` failed to import before the
source; with it, 11/11. A4-15 was then found silent (a dropped
announcement gave no rows): its test failed, and passes with the row
(12/12). The phase3-coverage list gains LO5, UH5 and AN4 (43 cases).
browser-runtime 3292/3292.

### Phase 3 step 3: KC4, the 4.x knowledge content rows

`kc-4x.ts`, wired into the 4.x case run (`GROUPS_4X`), for S-KC and
S-LIST (and only K4-07 for S-LINK). The item is found by id, external
ID, or its text in any language. apty-assist `player3.0/src/` @bbb4cbc:

| Condition | Rule | Decided from |
|---|---|---|
| K4-01 | `KC4-K4-01` (Item) | The shared schedule row (`filterToolSetByDate`, `tool-list.selectors.ts:66-67`) |
| K4-02 | `KC4-K4-02` (Audience) | The shared segment row on `knowledgeContents[]`: an active segment listing none hides it (`segments.selectors.ts:37-53`; `tool-list.selectors.ts:69-72`) |
| K4-03 | `KC4-K4-03` (Item) | With publishing, `locales[locale]`, no fallback (`tool-list.selectors.ts:73-85`) ✗; one the v4 mirror drops gets this row instead of none |
| K4-04 | `KC4-K4-04` (Item) | `hideInWidget` ✗; no rule is checked for knowledge content (`tool-list.component.tsx:113-126`) |
| K4-05 | `KC4-K4-05` (Launch, S-KC) | Type URL (`CustomContentType.Url` = 0, `common-models.types.ts:77-82`) opens a new tab (`custom-content.effects.ts:36-40`): info |
| K4-06 | `KC4-K4-06` (Widget) | Favourites behind `clientFavoriteContent`, from the user file's `favorites.knowledgeCenter` (read, never written; self-hosted "?") (`tool-list.selectors.ts:102-107`) |
| K4-07 | `KC4-K4-07` (Launch, S-LINK) | A link finds it by `externalUniqueId`, no segment check (`custom-content.effects.ts:59-82`): none ✗ |
| K4-08 | `KC4-K4-08` (Widget) | Most-used shows at most 5 knowledge contents (`group-content.component.tsx:67,131-171`): past 5, info |
| D-29 | `KC4-D-29` (Item) | Behind `clientGroupContent`, tags.json `knowledgeContents[]`: under a named tag info; only under tags with no name for the locale ✗ (`group-content.selector.ts:9-24`; `group-content.effects.ts:50-61`) |
| D-30 | `KC4-D-30` (Item) | Most-used behind `clientMostUsedContent`, its rank in `most-used-content.json` (`group-content.effects.ts:26-37`): info |
| D-31 | `KC4-D-31` (Item) | Search starts at 2 characters; with publishing a keyword with no name for the locale is a candidate (`searchHelper.ts:92-118`; `keywords.selector.ts:7-21`) |

D-29 / D-30 / D-31 (reused) keep their flow rules (FL4-F4-08, FL4-D-30,
FL4-D-31); their wording is about flows, so the knowledge content reading
is a Phase 3 row with its own ID, as the owner asked. `Item4x` gains the
KC4 / ON4 families and an optional `file`, so the schedule row's
evidence names `knowledge-content.json`.

Fail-then-pass: `kc-4x.test.ts` failed to import before the source; with
it 10/10. My first K4-02 assertion only checked that a row existed;
tightened to ✗, it failed (the fixture's segment was not active), and
passes with a segment the page facts decide active. browser-runtime
3313/3313.

### Phase 3 step 3: ON4, the 4.x onboarding rows

`onboarding-4x.ts`, wired into the 4.x case run (`GROUPS_4X`), for
S-ONBOARD. The task is found by id or its name in any language.
apty-assist `player3.0/src/` @bbb4cbc:

| Condition | Rule | Decided from |
|---|---|---|
| O4-01 | `ON4-O4-01` (Item) | No item left after the load and the filter never shows the task (`onboarding.selector.ts:28-32,72-78`) ✗; one the v4 mirror drops for no items gets this row |
| O4-02 | `ON4-O4-02` (Item) | With publishing, `name[locale]` (`onboarding.selector.ts:39`) ✗; publishing off, info; dropped by the mirror, this row |
| O4-03 | `ON4-O4-03` (Item) | Each item (`onboarding.selector.ts:43-68`): its flow or knowledge content in flow.json / knowledge-content.json, listed by an active segment, in schedule, named for the locale; left out ✗, undecided (segments decided in the browser, a schedule edge, no language) a candidate |
| O4-04 | `ON4-O4-04` (Audience) | The shared segment row on the task's own `segments[]` (`onboarding.selector.ts:87-100`) |
| O4-05 | `ON4-O4-05` (Item) | `filterDeployableItems` (`onboarding.effects.ts:66-87`; `publish-filter.helpers.ts:5-43`): the task and a workflow item Published, or Ready (a candidate: only off production); a knowledge-content item Published only; other items are dropped |
| O4-06 | `ON4-O4-06` (User history) | Ticks from the user file's `toolsCompletionProgress.flows` / `customContents` (read, never written) (`onboarding-list.component.tsx:91-108`; `user-identification.selectors.ts:36-54`): info |

The item types are `ToolType` from the closed `@apty/extension-core`;
the values used (workflow 4, knowledge content 5) are the Studio's
(`editor-ui/src/app/types/api-models.types.ts:1100-1101`@bbb4cbc), NOT
VERIFIED in the player. `DeploymentStatus` (Draft 0, Ready 1, Published
2) is `common-models.types.ts:65-69,84-87`.

Decision: S-ONBOARD's own groups add Audience and User history
(`symptoms.ts`), as the task's own segments and the user's ticks decide
it; the reach audit needs a condition's group among them.

Fail-then-pass: `onboarding-4x.test.ts` failed to import before the
source; with it, two cases failed on the fixture (a segment with no
conditions is not active) and pass with a segment the page facts decide
active: 10/10. agent-core 1145/1145, browser-runtime 3329/3329.

### Phase 3 step 3: LO4, the 4.x language picker

`locale-4x.ts` (the pack is `language4x`: load-4x already exports a
`locale4x` function), wired into the 4.x case run for S-LOCALE.
apty-assist `player3.0/src/` @bbb4cbc:

- G4-05 (`LO4-G4-05`, Item): the picker lists only locales with
  `showInPlayer` (`locales.selectors.ts:7-12`;
  `change-language.component.tsx:155-160`). An info row lists them; a
  language the case names (code, alias or name) that the picker lacks is
  ✗, one it lists ✓; the language in use, when the picker lacks it, is an
  info row (once the user switches, it cannot be picked again). The
  language the router reads from the message ("instead of French") reaches
  the 4.x case as the page's `language`, ahead of the item's name, as on
  5.x (found by the Phase 3 E2E, step 5: before, only a query that was
  itself a language was matched).
- G4-04 (reused, `LD4-G4-04`): the load group runs for S-LOCALE (it has
  the Load group) and its language row is in the Context group, which
  always runs; the manifest adds S-LOCALE. Its E2E line comes with step 5.

Fail-then-pass: `locale-4x.test.ts` failed to import before the source;
4/4 with it. browser-runtime 3334/3334. E2E after KC4 and ON4:
`se-flow-4x` + `se-flow-phase2-4x` 34/34.

### Phase 3 step 3: AC4, the 4.x activities

`activities-4x.ts`, wired into the 4.x case run for S-SCRIPT. Every row
is info: an activity records a business process and shows the user
nothing. Its augmentation scripts are already inventoried, parsed (acorn)
and checked against the page CSP by the scripts group (SCR-12,
`scripts-group.ts`). apty-assist `player3.0/src/` @bbb4cbc:

- D-36 (`AC4-D-36`, Scripts): off without `enhancedActivities`, or when
  self-hosted (`activities.effects.ts:110-117`;
  `feature-flag.selector.ts:69-71`); on, the count, with progress kept in
  localStorage until an exit point completes it
  (`activities.effects.ts:121,165-187`). A named activity: events before
  its start event are ignored until it starts (`:123-137`); a rule or
  augmentation script with no event runs only at an exit point
  (`activities.helper.ts:124-157`).

Fail-then-pass: `activities-4x.test.ts` failed to import before the
source; 3/3 with it. The draft counted a script bound to string event
IDs as unbound (`records()` keeps objects only); the named-activity case
would have read "2" and is fixed before the commit. browser-runtime
3338/3338.

### Phase 3 step 3: the theme, custom CSS and font rows

`theme-rows.ts`: `theme4x` (4.x case run) and `theme5x` (5.x case run),
Platform group, for S-PAGE and S-WIDGET. Files are read as text only.

- D-11 (`TH4-D-11`): custom-css.css goes into one `<style>` through
  `sanitizeHTML` (DOMPurify; `common-helpers.ts:28-33@bbb4cbc`), added
  once and never replaced (`custom-theme.service.ts:27-37@bbb4cbc`).
  **Found and reproduced:** with DOMPurify 3.1.7 (the player's,
  `player3.0/package.json@bbb4cbc`) in the session's Chromium, CSS with no
  `<` comes back unchanged and applies; CSS with a `<` anywhere (a comment
  or a `content` string) is parsed as HTML, `>` becomes `&gt;`, and the
  rules after it stop applying (the test rule's colour was lost). Not run
  in the player, so the row is a candidate. Without a `<`: info, applied
  once per page load (a republished file shows after reload). The
  inline-style CSP stays the scripts group's SCR-12 row.
- D-40 (`TH4-D-40`): themes from themes.json with publishing on, else the
  API (`themes-v2.effects.ts:94-100@bbb4cbc`): info.
- C-21 (`TH5-C-21`): 5.x fonts are an inline `<style>` of `@font-face`
  rules on the fonts URL (`apps/player/…/themes/themes.service.ts:28-39`,
  `libs/client/tool-items-theme/src/use-fonts.ts:8-30@3f3adba`); the Agent
  does not read the page CSP on 5.x, so "?" (no candidate). The closed
  widget is the Need Help pill when the theme's `widget.needHelp.enabled`
  is on, else the star (`widget/ClosedWidget.tsx:21-25@3f3adba`): info.

Fail-then-pass: `theme-rows.test.ts` failed to import before the source;
4/4 with it. browser-runtime 3345/3345.

### Phase 3 step 3: the reused D-28 and D-39 as LO4 rows

The reused D-28 (`LD4-G4-01`, "no flow is listed", S-LIST only) and D-39
(`FL4-D-39`, run only for workflow play) are worded about flows, so
S-LOCALE gets Phase 3 rows of their own in `locale-4x.ts`:

- `LO4-D-39` (Platform): DetectLocaleOnDomChange on, the language is
  detected again after every page change; off, once per load
  (`locales.effects.ts:150-157`; `feature-flag.selector.ts:32-34@bbb4cbc`).
- `LO4-D-28` (Platform), publishing off only: a language change reloads
  knowledge content, onboarding tasks and keywords from the legacy API
  instead of the files (`resolver.effects.ts:177-204@bbb4cbc`; at start
  they still come from the files, `:118-135`), so the file rows describe
  the page until then.

Both run even when langs.json is empty. Fail-then-pass: the two new
cases failed on the old source and pass (6/6). One assertion narrowed
(§6). browser-runtime 3349/3349.

### Phase 3 step 3: the reused K5-07 as a WL5 row

The reused K5-07 (`LI5-02`) says where a *workflow* in a label shows. For
S-KC, `widget-list-5x.ts` adds `WL5-K5-07` (Widget, info): labels group
workflows only, and the knowledge-content line is commented out
(`libs/client/tool-items-schema/src/mappers/widget.mapper.ts:12-19@3f3adba`),
so knowledge content stays in the main list even when a label names it.
Not for S-LIST, which LI5-02 answers.

Fail-then-pass: the extended KC5 case (§6) failed on the old source and
passes (9/9). browser-runtime 3349/3349.

### Phase 3 step 3: every reused condition and the Phase 3 symptom that runs it (owner addition)

| Reused | Rule run for Phase 3 | Phase 3 symptoms | Why it runs |
|---|---|---|---|
| C-1, C-8, C-9 | `LD5-C-1`, `LD5-C-8`, `LD5-C-9` | S-ANNOUNCE, S-CHECKLIST, S-KC | The 5.x content check runs `loadGroup5x` (`content-not-visible.ts:1007`) for the announcement, checklist and knowledge-content kinds; Platform always runs |
| W5-07 (G5-12) | `LD5-03` | the same | The same load gates (`load-locales`, Load) |
| C-5 | `LD5-C-5` | S-ANNOUNCE, S-CHECKLIST, S-KC, S-LOCALE, S-LINK, S-SAVE, S-REMIND | `publish5x` runs for every case symptom (`publish-5x.ts:72-75`) |
| C-2, C-4 | `UH5-C-2`, `UH5-C-4` | S-SAVE, S-REMIND | UH5 (`5bc982e4`) |
| C-3 (C-12) | `UH5-C-3` | S-SAVE, S-REMIND | UH5 |
| W5-72 (C5-02, C5-03) | `CL5-W5-72` | S-CHECKLIST | CL5 (`f448294a`), a Phase 3 row of its own |
| P5-01 | `AN5-P5-01` | S-ANNOUNCE | the popup row (`e5f447d8`), a Phase 3 row of its own |
| W5-19 | `KC5-K5-04` | S-KC | its workflow form; the knowledge-content row is KC5's own (`5604082e`) |
| K5-07 | `WL5-K5-07` | S-KC | a Phase 3 row of its own (`b812178c`) |
| D-14 | `AN4-A4-14` | S-ANNOUNCE | smart-canvas CTAs by template and button (AN4); the group moves Launch → Item, the group S-ANNOUNCE runs |
| D-16, D-41 | `W4X-04`, `LD4-D-41` | S-ANNOUNCE, S-KC, S-LOCALE, S-ONBOARD, S-LINK, S-SCRIPT, S-LOGS | load-4x runs for every symptom with the Load group, with no symptom gate on these rows; Platform always runs |
| D-28 | `LO4-D-28` | S-LOCALE | a Phase 3 row of its own (`68813764`) |
| D-29, D-30, D-31 | `KC4-D-29`, `KC4-D-30`, `KC4-D-31` | S-KC, S-LIST | Phase 3 rows of their own (`961e8516`) |
| D-32 | `KC4-K4-07`, `AN4-A4-01` | S-LINK | the KC and AN links (KC4, AN4) |
| D-38 | `SCR-11` | S-SCRIPT | SCR-11/4x decides the Custom user ID key in the segment script's result (`scripts-group.ts:443-456`); the group moves User history → Scripts, the group S-SCRIPT runs |
| D-39 | `LO4-D-39` | S-LOCALE | a Phase 3 row of its own (`68813764`) |
| G4-04 | `LD4-G4-04` | S-LOCALE | load-4x's language row (Context) (`4849bb82`) |

C-23 and C-24 carry `noRow` (`fa71c575`). The audit `--phase 3` now
reports only "no phase 3 symptom runs" (88 conditions), which step 4
clears by adding the Phase 3 symptoms to `PHASE_SYMPTOMS`. Each line gets
its E2E case, or the covering case, in step 5.

### Phase 3 step 4: the enabled set

`PHASE_SYMPTOMS` gains phase 3: S-ANNOUNCE, S-CHECKLIST, S-KC, S-LOCALE,
S-ONBOARD, S-LINK, S-SAVE, S-REMIND, S-SCRIPT, S-DAPTY, S-LOGS, S-PAGE.
`ENABLED_SYMPTOMS` now holds all 20 symptoms in `symptoms.ts`.

**Which symptoms are not case symptoms, and why.** Only S-WIDGET is left
out of `CASE_SYMPTOMS`. Its own widget check answers it (Phase 1). S-SCRIPT,
S-DAPTY, S-LOGS and S-PAGE have packs of their own (scripts, the Ask Dapty
conversation, logs and errors, page readiness). They still run as a case
because ALL-FEATURES Phase 3 step 2 asks that every symptom gets the
checklist, one result, Ask Dapty in parallel and Ask AI anyway. The Ask
Dapty conversation route used to take no intake and skip the case. Now it
takes the intake for S-DAPTY, and the case runs its groups (Knowledge,
Item, Launch) beside the conversation check.

The audit `--pinned --phase 1,2,3` passes: no "no phase 3 symptom runs"
line is left.

### Phase 3 step 4: the router's wording

`phase3Symptoms` (router.ts) runs after the Phase 1 and Phase 2 wording.
Each phrase needs a negative: "not", "never", "does nothing", "doesn't
open", "missing" and the like. The phrases:

* a link: a permalink URL (its `aptyref` type picks announcement, KC or
  workflow), or "permalink", "Apty link", "deep link", "shared link" → S-LINK.
  A workflow permalink also keeps S-LAUNCH.
* "save for later", "saved workflows", "bookmarks" → S-SAVE.
* "reminder", "reminded" → S-REMIND.
* "custom / augmentation / segment / advanced script", "activity" → S-SCRIPT.
  It routes to the logs pack, beside the Scripts group.
* "onboarding" with no item kind named → S-ONBOARD. "our onboarding
  workflow" stays a workflow (A-1).
* the language: "wrong language", "instead of French", "language picker",
  "not translated" → S-LOCALE. The wanted language is the last one the
  message names.
* the union fallback: when none of the above matched, an announcement,
  checklist or knowledge content named with any negative, or one that
  "keeps showing", runs that kind's symptom. Three of FINISH-ALL step 4's
  own examples routed nowhere until the checkpoint found it: "the popup
  keeps showing" now runs S-ANNOUNCE and S-AUTO (an announcement shows as a
  popup on both versions, `announcement.schema.ts:216-222@3f3adba`,
  `.letznav-overlay__popup` `announcements.tsx:130,537@bbb4cbc`; an
  auto-started workflow "pops up"); "my progress is lost" runs S-CHECKLIST
  and S-ONBOARD (their progress is what the user's file keeps), and a named
  checklist whose progress is lost runs S-CHECKLIST; "the link does
  nothing" runs S-LINK for a kind a link opens (workflow, announcement, KC,
  or none named), never a tooltip's. "progress" is not an item's name
  ("the checklist progress was reset"). Fail-then-pass: 7 of the new
  router cases failed (no route); with the change router 154/154.

The item's own name is not wording: the phrases read the message with the
quoted name taken out, so the announcement "Quarter close reminder" is not
a reminder problem (found by the Phase 3 E2E, step 5).

S-SAVE, S-REMIND, S-ONBOARD and S-LOCALE run the workflow content check
(the item's name when given), because their items are workflows or the
widget list. How-tos, Studio wording and `NOT_A_SYMPTOM` stay out.

### Phase 3 step 4: Ask Dapty and the titles

Ask Dapty is asked for every case symptom, which is every symptom but
S-WIDGET. Ask Dapty's question takes the topic after the version: announcement,
checklist, knowledge content, language, onboarding, permalink, save for
later, reminder, script, console errors, element selection. The workflow
symptoms and S-DAPTY take none, as before. The KB-cards gate follows the
same set (`asksDaptyFor`).

Card titles: S-LINK, S-SAVE, S-REMIND, S-LOCALE and S-ONBOARD are not "not
visible". Each gets an en and zh title with the item's name, and one with no
name for a content check that names no item. S-ANNOUNCE, S-CHECKLIST and
S-KC keep "Why “X” may not be visible". S-SCRIPT, S-LOGS, S-PAGE and
S-DAPTY keep their packs' titles. The workflow titles come first, so a
workflow permalink (S-LAUNCH with S-LINK) stays "may not open".

### Phase 3 step 4: the page reads

* **5.x Later (A5-04).** `laterAndLangInPage` (probes/page-5x.ts) reads
  only `apty_player_session_storage_later_announcements` from the top
  window's sessionStorage and never stores it. The player keeps the value
  when its schema (an array of strings) accepts it, else it counts as no
  Later (`window-session-storage.service.ts:8-17,48-61@3f3adba`). Text that
  is not JSON makes the player's read throw, so the Agent says "unknown".
  No key means none. The ids go to the AN5 group as `later`.
* **5.x `<html lang>` (G5-13).** The same read returns it, and it reaches
  the LO5 rows as `htmlLang`.
* **4.x dismissed (A4-08).** `readPage4xInPage` reads
  `apty-user-session-data`.announcements from the top window's
  sessionStorage, as `isAnnouncementDismissedInSession` does
  (`announcement.helpers.ts:191-194`, `localstorage.helper.ts:13-15`,
  `storage.helpers.ts:10-23,55-67@bbb4cbc`). The player compares ids with
  `indexOf` against the numeric `id`, so only numbers are kept. No key
  means none. Text that is not JSON, or blocked storage, is "unknown".
* **5.x dialog open (A5-07).** Read since the owner's addition (below):
  the dialogs' markers in Apty's open shadow roots, a candidate only.

### Phase 3 step 4: item resolution and A-10

Each group resolves its item by ID or name, as Phase 3 step 3 built it
(`namedItem` on 5.x; `namedItem4x`, `namedKc4x`, `namedTask4x` on 4.x).
For A-10, the second application's list is now each kind's own:
`announcement.json`, `knowledge-content.json`, 5.x `checklist.json`, 4.x
`onboarding.json`. On 4.x, KC is matched by ID, external ID, name or locale
title, and a task by its name. S-SAVE, S-REMIND and S-LINK look in the
workflow list. S-LOCALE, S-SCRIPT, S-DAPTY, S-LOGS and S-PAGE name no
item, so A-10 reads no list for them (`app-urls.json` only). The cause names
the kind ("so the announcement is never loaded here").

### Phase 3: A5-07, another dialog open (owner addition, 2026-12-05)

The player shows no announcement while it counts a dialog as active: the
checklist success dialog, an open KC item, an active workflow or another
announcement (`active-dialog.service.ts:23-29@3f3adba`). The tool items
render in their own shadow root, `apty-content-items`
(`define-main-content-script.tsx:41,54`). Each root is opened with
`attachShadow({ mode: 'open' })` (`shadow-dom.ts:20`) and marked
`data-apty-root` (`apty-root.ts:10-16`). The nested `ThemeOverride` roots
are open too (`ThemeOverride.tsx:18-21`), and dialogs portal into the
root's own body (`WithTheme.tsx:49-56`; lib `ThemeOverride.tsx:84-116`).
The player's build strips no `data-qa` (`wxt.config.ts:108-120`,
`vite.injected-config.ts:93-97`). The markers:

| Dialog | Marker | Citation @3f3adba |
|---|---|---|
| Announcement | `data-qa="studio-extension-announcement-<name>"` | `SmartCanvasPreview.tsx:105-110`, `Announcement.tsx:38`; prefix `test-id-registry.ts:50`, form `test-id-helper.ts:6-24` |
| Knowledge content | `data-qa="studio-media-preview-<name>"` | `MediaPreview.tsx:223-249` (`disablePortal`); `media-locators.ts:26`, `test-id-registry.ts:76` |
| Checklist success | `role="dialog"` holding `#success-message-body` | `SuccessMessage.tsx:49-55,113` |
| Workflow step | `data-apty-workflow-step` | `AttachedWorkflowStep.tsx:183`, `FloatingStep.tsx:157,177`; `recording.locators.ts:83` |

`openDialogsInPage` (probes/page-5x.ts) walks the open shadow roots under
each `data-apty-root` host on the top frame. The walk is bounded (50 roots,
depth 4). It returns the kinds found, plus an announcement's test-id suffix
so the announcement's own marker is left out. Nothing is stored. A5-07 adds
a "?" row and a candidate cause when another dialog is there; no ✗. A
smart-canvas workflow step carries the announcement prefix too, and it
still counts as a dialog.

### Phase 3: the user file in a case (found writing step 5)

Writing the E2E matrix showed a gap. Only the 5.x content check read the
user's file, and only for S-AUTO (`responder.ts`, the `route.symptom ===
"S-AUTO"` read). The Phase 3 rows that read it (AN5 recurrence and ticks,
CL5-C5-05, UH5 saves and reminders, AN4-A4-04, ON4-O4-06) never got it in
a real case. `runCaseRoute` now reads it once (`userFileOf`) when the
case's groups include User history, and adds it to every read the case's
groups make. The replay caches each URL for the case
(`content-source.ts:399-400`), so S-AUTO's second ask is served from
memory: one GET. `readUserFile` now also reads the 4.x file, which the 4.x
player reads from the same place (`player3.0/src/api/backend.ts:385-390@bbb4cbc`).
Nothing is ever written.

### Phase 3 step 5: the E2E matrices

`tooling/e2e/se-flow-phase3-5x.e2e.test.mjs` (15 cases) and
`se-flow-phase3-4x.e2e.test.mjs` (13 cases). Each case runs on a page the
player runs on (5.x injected config; 4.x the fake Client), with the Agent
reading the published files from a fake content host, and makes:

* the Phase 1 checks (`assertCleanCase`): GET only, no cookie (4.x: the
  empty `token=`), each file once, each content-config once, no model
  request, no URL on the card, no console error, no customer code ran,
  the rows before the result;
* the owner's Phase 3 checks (`assertUserFileAndSession`, new in
  `se-flow-kit.mjs`): `users/user-0001.json` read with GET at most once
  (exactly once where a case's rows need it), no non-GET to any
  `/users/` path on the host for the whole run, and a synthetic marker
  in the page's `sessionStorage` (5.x: an extra id in the Later key;
  4.x: a `userName` beside the dismissed ids in `apty-user-session-data`)
  absent from the card, its rows, everything the extension keeps
  (chrome.storage and IndexedDB) and every model request.

`runCase` now also returns each row's id (`version:ruleId:subject`), and a
card that does not appear names the cards that did. A decided cause is
asserted from the case result, or, when the check's own card already
lists it (the case result leaves those out, `case-run-section.tsx`), from
its row shown as an Issue.

**What the matrices found** (each fixed fail-then-pass in its own commit,
above): the item's own name triggered Phase 3 wording (`26dc7e0e`); the
4.x language was never handed to the case (`394a1d2a`); G5-14 lost an item
whose name another file's item contains (`b6a331b7`). And three facts:
the 5.x fixtures for announcement, checklist and knowledge content lack
fields the 5.x schema mirror requires (`themeId`, `order`, `publish`,
`toolType`, `applicationId`, and per kind `recurrenceConfig`,
`contentJSON`, `contentURL`, `items`), so the player would drop them; the
matrices build schema-valid synthetic rows, and one case keeps the
fixture to show the drop is named (SCH-01). On 4.x the page's user is not
read (WP8 reads it on 5.x only), so the 4.x case names the user in the
message. The body redaction replaces the value of a flag whose name
contains "session" (`widgetSessionTracker`), so D-41 cannot see that
flag's missing status (§7).

**The step 5 brief's own cases** (`b42c8a79`), six per version, under
"Phase 3, 5.x / 4.x: the union, A-10, the IDs, a how-to and Re-check":

* the union: "the '…' popup keeps showing" runs S-ANNOUNCE and S-AUTO
  (the router's fallback, `e06842a7`); the title is the workflow's ("may
  not start by itself", the workflow titles come first). 5.x shows AN5
  and AT5 rows and reads `announcement.json` and `workflow.json`. On 4.x
  the kit's `flow.json` holds no flow of that name, so the auto-start
  side decides at `FL4-F4-01` ("No flow named … is in flow.json") and
  has no auto-trigger rule to read: no AT4 row, as the evidence says
  (my first draft asserted AT4; corrected before the commit);
* A-10: a second application matching the page (`/two`) holds the
  announcement only in its own list; the cause is A-10 (`CTX5-W5-03`,
  `CTX4-P4-06`, "so the announcement is never loaded here"), and that
  application's `announcement.json` is read once;
* IDs given: tenant, application and environment in the message, so
  `app-urls.json` is not read and the page address is a "not checked"
  line; IDs found: `app-urls.json` read once;
* a bare how-to ("How do I create an announcement?") is answered with
  no request to the content host and no console error;
* Re-check: the knowledge content's hide flag is cleared on the host
  between passes, and Re-check flips "It is set to hide from the widget"
  (5.x `KC5-K5-04`) / "hideInWidget removes it from the widget" (4.x
  `KC4-K4-04`). A follow-up before it makes no request; on Re-check the
  user file is read at most once more and never written, and the session
  marker reaches no model request.

**Each reused condition and its E2E case** (owner addition, item 3):

| Reused | Rule | Case |
|---|---|---|
| C-1 | `LD5-C-1` ("?", release unknown) | 5.x "S-SAVE: a saved workflow missing…" (a workflow with `EVERY_TIME`) |
| C-2, C-4 | `UH5-C-2`, `UH5-C-4` | 5.x "S-SAVE: …" |
| C-3 (C-12) | `UH5-C-3` | 5.x "S-SAVE: …" (candidate) |
| C-5 | `LD5-C-5` | 5.x "S-KC on a page with two Apty widgets, published after the page loaded…" |
| C-8 | `LD5-C-8` | the same case (two `<apty-widget>` hosts) |
| C-9 | `LD5-C-9` | **covered by** `load-5x.test.ts` "C-9: the widget without window-script": the E2E pages run the player in Injected mode with no Client, which needs no window-script, so no E2E page here can show it. S-ANNOUNCE, S-CHECKLIST and S-KC run the same load group (`content-not-visible.ts:1007`) |
| W5-72 (C5-02, C5-03) | `CL5-W5-72` | 5.x "S-CHECKLIST: an item whose workflow is not published…" |
| P5-01 | `AN5-P5-01` | 5.x "S-ANNOUNCE: a one-time announcement the user dismissed…" (layout text only in French) |
| W5-07 (G5-12) | `LD5-03` | 5.x "S-ANNOUNCE: Later in this tab…" |
| W5-19 | `KC5-K5-04` | 5.x "S-KC: hidden from the widget…" |
| K5-07 | `WL5-K5-07` | the same case |
| D-14 | `AN4-A4-14` | 4.x "S-ANNOUNCE: dismissed in this browser session…" (template not published) |
| D-16 | `W4X-04` | 4.x "S-ANNOUNCE in Pulse-only mode…" |
| D-41 | `LD4-D-41` | the same case (`customTabOrder` without a status) |
| D-28 | `LO4-D-28` | 4.x "S-LOCALE: …" (publishing off) |
| D-39 | `LO4-D-39` | the same case |
| G4-04 | `LD4-G4-04` | the same case |
| D-29, D-30, D-31 | `KC4-D-29`, `KC4-D-30`, `KC4-D-31` | 4.x "S-KC: hidden from the widget…" |
| D-32 | `AN4-A4-01`, `KC4-K4-07` | 4.x, both "S-LINK" cases |
| D-38 | `SCR-11` | 4.x "S-SCRIPT: …" (a Custom user ID key, Extension mode: "?") |

**Cases per symptom.** 5.x: S-ANNOUNCE (Later A5-04; dismissed once A5-05
with P5-01; another dialog open A5-07 as a candidate; a dropped item
named by SCH-01), S-CHECKLIST (W5-72), S-KC (K5-04; C-8 and C-5),
S-LOCALE (G5-14), S-LINK (A5-08), S-SAVE (C-3 candidate), S-REMIND (C-11),
S-SCRIPT, S-DAPTY, S-LOGS, S-PAGE. 4.x: S-ANNOUNCE (A4-08 with A4-14;
Pulse-only and a partial flag; accepted A4-05), S-KC (K4-04), S-ONBOARD
(O4-05), S-LOCALE (G4-05), S-LINK (A4-01; K4-07), S-CHECKLIST, S-SCRIPT
(D-36 info, SCR-11), S-DAPTY, S-LOGS, S-PAGE. S-SCRIPT, S-DAPTY, S-LOGS
and S-PAGE have no decided cause of their own in these files: each case
asserts that it ran as a case with its rows.

### Checkpoint 3 (Phase 3 step 6)

- `audit:apty-coverage` runs `--phase 1,2,3 --pinned` (`4de0272d`):
  `✓ 331 conditions; every hashed range matches the checkouts; 329/331
  have ruleIds`. Every `phases["3"]` condition names a rule a source file
  runs and a Phase 3 symptom that reaches it. The two without a rule are
  `noRow` conditions, the same before the switch. The "newer" lines are
  the Phase 1 ranges verified on `a2d73e67` / `3ad61ef9`.
- Full E2E (`npm run test:e2e`, 180 s per file) on `4de0272d`, with the
  step 5 brief's cases still uncommitted: **465 tests, 459 pass, 5 fail,
  1 cancelled** (52.5 min). Each failure and what closed it:
  * dapty-cdn "checks with an unpatched Apty Client" (2 of its checks): a
    console 404 for `application-script.json`; the fake host now answers
    as the kit's does (`f87dff77`, below);
  * the union, both versions: the build predated the router's union
    fallback (`e06842a7`); rebuilt, 5.x passes, and the 4.x case's
    expectation was corrected to the evidence before its commit (no flow
    of that name, so `FL4-F4-01`, "Phase 3 step 5: the E2E matrices");
  * 5.x "IDs given": `app-data.json` read twice (`4d274009`, below);
  * cancelled: `se-flow-phase3-5x`, past the 180 s per-file limit
    because each failing case waited 45 s for its card. Passing, both
    Phase 3 files take 162 s together. Its process stayed up after the
    run's summary and held `npm run test:e2e` open until stopped by hand.
  
  Targeted re-run on `b42c8a79`, rebuilt (both Phase 3 files, the four
  Phase 1 and 2 se-flow files, dapty-cdn and ask-dapty): **123 tests, 123 pass, 0 fail, 0 cancelled**
  (9.2 min); `se-flow-phase3-5x` 21/21, `se-flow-phase3-4x` 19/19.

**Found by the Checkpoint 3 run.** With all three IDs given, the 5.x
announcement case asked for `app-data.json` twice, the second time
conditionally. The intake had read it to find the page's user
(`pageUserOf`), and the pinned replay path (`apty-files.ts`) turned a first
pass's unset `fresh` into `replayResourceSource`'s default `fresh: true`,
so the check pack revalidated it. The page-matched path reuses a copy from
the last 15 s unless `fresh === true` (`CDN_REUSE_MS`). The pinned path now
does the same (`reuseWithinMs`); Re-check passes `fresh: true` and still
asks again. Fail-then-pass: `content-source.test.ts` "a fresh read with
reuseWithinMs…" and `apty-files.test.ts` "reads a first pass through the
pinned replay…" failed; with the change browser-runtime 3392/3392.

**dapty-cdn's content host (Checkpoint 3 run).** "checks with an
unpatched Apty Client" failed 2 of 5 on a panel console line, "Failed to
load resource: … 404", for `application-script.json`. Since Phase 3 step 4
(`33fec822`) the Ask Dapty check runs as a case, and every 5.x case reads
the application scripts (the Scripts packs read their files for any
symptom, by design: scripts feed every item's audience). That test's fake
host answered a path with nothing published with a bare 404, while the
shared kit's host (`se-flow-kit.mjs`) and ask-dapty's answer with the JSON
not-found page and a 200, which the replay reads as not published
(`content-source.ts`; the 4.x player's own handling of that page,
`http.ts:278-284@bbb4cbc`). The fake host now answers the same way; the
assertion is unchanged. dapty-cdn 5/5. **Decision:** a fixture alignment,
not an assertion change. Which of the two Apty's host sends for a file
never published is NOT VERIFIED (`replay-network-source.md`); with a bare
404, each unpublished file the Agent reads adds one line to the side
panel's DevTools console, nothing the SE sees (owner question).

#### Review (Checkpoint 3)

* **Coverage.** Every `phases["3"]` condition names a rule a source file
  runs and a Phase 3 symptom that reaches it (the audit); the two
  without a rule are `noRow` with a reason. Every reused condition has a
  Phase 3 E2E case or, for C-9 only, a covering unit test (the table in
  "Phase 3 step 5").
* **Symptoms.** Each of the twelve Phase 3 symptoms runs as a case on
  both versions in the matrices; S-SCRIPT, S-DAPTY, S-LOGS and S-PAGE
  have no decided cause of their own and assert their rows.
* **Read-only.** Every case asserts GET only, no cookie, each file once
  per pass, the user file with GET at most once and never written, and
  no `sessionStorage` value on the card, in storage or in a model
  request; Re-check asks again only conditionally and reads the user
  file at most once more.
* **Found and fixed by the checkpoint** (each fail-then-pass, own
  commit): FINISH-ALL step 4's ambiguous wording routed nowhere
  (`e06842a7`); a first pass with the IDs given read `app-data.json`
  twice (`4d274009`). One fixture alignment (`f87dff77`), no assertion
  changed.
* **Open (§7, owner questions):** whether Apty's host sends a bare 404
  for a file never published; the 4.x page's user; D-41 behind the
  "session" redaction; C-9 without an E2E page.

#### Hand-test script (Checkpoint 3)

Synthetic names; map each to a real page and item of a test tenant. Keep
DevTools' Network tab open on the page for every case: the only request
to `users/…json` is one GET (cases 2, 8, 9, 11), there is no POST, PUT
or DELETE to the content host, and no value from the page's
`sessionStorage` shows on the card.

| # | Version | Set-up | Type | Should see |
|---|---|---|---|---|
| 1 | 5.x | Click "Later" on announcement "Quarter close reminder", stay in the tab | `the announcement 'Quarter close reminder' isn't showing` | Title "Why “Quarter close reminder” may not be visible"; an Issue "Later in this tab" (A5-04); the Later row (LD5-03). In a new tab: no such Issue |
| 2 | 5.x | A one-time announcement the user closed, user ID in the intake | the same | An Issue: dismissed once, from the user's file (A5-05); one GET of the user file |
| 3 | 5.x | Open a knowledge content item, then ask about an announcement | the same | A5-07 "?" (another Apty dialog open), a candidate, never ✗ |
| 4 | 5.x | A checklist whose second item's workflow is unpublished | `the checklist 'Getting started' isn't showing` | "1 of 2" items can show (W5-72) |
| 5 | 5.x | A knowledge content item hidden from the widget | `the knowledge content 'Sales playbook' isn't showing` | An Issue: hidden from the widget (K5-04); the K5-07 row |
| 6 | 5.x | The workflow has no German text | `the workflow 'Create a lead' shows in English instead of German` | Title "… may not show in the reader's language"; G5-14 ✗ with the fallback language |
| 7 | 5.x | An announcement with no text and no layout | `the Apty link to the announcement 'Quarter close reminder' doesn't open` | An Issue: dropped even from its link (A5-08) |
| 8 | 5.x | A workflow set to show every time, user ID given | `the workflow 'Create a lead' doesn't stay in saved workflows` | Title "… may not stay in Saved"; a candidate cause (C-3), the C-2 and C-4 rows; one GET of the user file |
| 9 | 5.x | The reminder's workflow already completed by the user, user ID given | `the reminder for 'Create a lead' never showed` | Title "Why the reminder for “Create a lead” may not show"; an Issue (C-11); one GET of the user file |
| 10 | 4.x | Close the announcement "Quarter close" in this browser session | `the announcement 'Quarter close' isn't showing` | An Issue: dismissed in this browser session (A4-08) |
| 11 | 4.x | The user accepted the announcement | `the announcement 'Quarter close' isn't showing for user ID <id>` | An Issue: accepted (A4-05); one GET of the user file. Without "user ID": no user-file read (§7) |
| 12 | 4.x | An application in Pulse-only mode | `the announcement 'Quarter close' isn't showing` | An Issue naming Pulse-only mode (W4X-04) |
| 13 | 4.x | An onboarding task not deployed | `the onboarding task 'New starter' doesn't show` | Title "Why the onboarding task “New starter” may not show or tick"; O4-05 |
| 14 | either | Any | `Dapty is not answering my user` | The "Ask Dapty chat check" card; no model request until the SE asks |

### Phase 4 step 1: the security review

An independent read of the Phase 2 and Phase 3 code (the replay content
source, case replay, the CDN source, the user file, Ask Dapty, the page
readers and probes, and the new packs) against the rules. Each finding
and what was done:

| # | Finding | Disposition |
|---|---|---|
| 1 | Ask Dapty POSTs a masked question to `aiBackendURL/ai-service/…/widget/chat[/stream]` (`ask-dapty/client.ts:70-77`), outside the content-host gate; on a stream timeout it falls back to the one-shot route, so a question can be sent twice | **By decision, recorded:** Ask Dapty is the owner's feature (A-9, "built-in KB default", ALL-FEATURES §5); the read-only rule is toward Apty *content*. The origin comes from the managed org policy (default `https://api.app.apty.ai`), which takes an origin only, https or loopback http (the fake ai-service, `org-policy.test.ts` "accepts a loopback http backend"). The twice-sent question is **closed by the owner's A4 (2026-12-05)**: once the stream is accepted (2xx headers) the client never posts again; only a failure before that (no headers in 5 s, or a 4xx) takes the one-shot route |
| 2 | `compiles()` builds `new RegExp(pattern)` on the main thread from tenant URL patterns (`agent-core` `versions/v4.ts:186-192`) | **Phase 1 decision, kept:** `7eb4589f` (WP2, owner-reviewed): compiling matches nothing, so it cannot backtrack; every match runs in the 50 ms worker. Not Phase 2 or 3 code |
| 3 | The tab's read of a Client's web-accessible `player-config.json` / `config.json` had no timeout or size cap; the page names the extension id | **Fixed** (the commit after step 2): a 3 s abort, the body read as text and refused over 256 KB, `credentials: "omit"`. Fail-then-pass: `probes.test.ts` "gives up on a Client config file that does not answer in 3 s…" and "ignores a Client config file over 256 KB" failed on the old reader. E2E dapty-cdn and se-flow-5x 31/31 |
| 4 | The user file is cached for one case only on success and 404; a timeout, 5xx or network failure is not, so a later pass of the same case can ask again | **Within the rule as tested:** a case's first pass reads it at most once and Re-check at most once more (the Phase 3 E2E); a failed read leaves nothing to reuse. Recorded, not changed |
| 5 | The redaction tests did not name each new evidence field | **Covered:** a test per field (below, "Redaction across the new evidence") |

**Redaction across the new evidence** (step 1, third bullet). Each new
evidence field now has a test that a synthetic email and a `sessionToken`
value placed in it never come out:

* the user file and 5.x themes, read through the replay
  (`content-source.test.ts` "redacts the user file / 5.x themes (Phase 4:
  the new evidence files)…"); with the body passed raw past the redaction
  as a mutation, both fail, so they test the redaction, not the fixture;
* the 4.x custom CSS, kept raw on purpose and never shown or sent (A8):
  no D-11 row or cause carries its text (`theme-rows.test.ts`);
* `sessionStorage`: the 5.x reader returns only the Later key's ids, the
  4.x reader only the dismissed ids, and neither returns another key or
  the user's name beside the ids (`page-5x-dom.test.ts`,
  `page-4x-dom.test.ts`). The Phase 3 E2E asserts the same in the browser
  for the card, storage and every model request.

They pass as written: the code already holds; they guard it. Announcement,
checklist and knowledge-content bodies take the same redaction call
(`readResourceBody`, `content-source.ts:475`) as the files above.

**knip** (step 1, fourth bullet). `npm run lint:dependencies`
(`knip --strict`) failed with 20 items, none run by preflight. Deleted
only what nothing reaches: the `export` of `validZone` and `elementKey`
(`item-gates-4x.ts`), each used only in its own file, and
`IssueMarkValue` from the `@apty/ui` case-run index (used only inside
`issue-mark.tsx`). Plain `knip` also names `serializeEvidence`, but
`session-snapshot.test.ts` loads `evidence-store` with a dynamic
`import()`, which knip does not follow; it stays exported and
`@internal` (removing it failed that test in the pre-push preflight). The 17 exports only
tests import (Phase 3 group inputs, `scheduledToday`, `runTheme5x`,
`openDialogsInPage`, `localMidnight4x`, `SegmentJsReply`) are tagged
`@internal`, the convention `knip.json` records. `knip --strict` now
passes; `typecheck` clean. Plain `knip` still lists
`tooling/e2e/spikes/webrequest-cross-extension.spike.mjs`, kept: the
decision it records cites it (`docs/archive/DECISIONS.md`).

### Phase 4 step 2: the uncited files

The audit listed 90 Apty files under the audited roots that no range cites
(34 apty-dap, 56 apty-assist; the 59 after Phase 2 plus the Phase 3
folders). Each was read at its pin and recorded in the coverage manifest's
new `examined` list: repository, path, the pin, a verdict, and the whole
file's hash (`hashFile`: every line, so lines added at the end count too).
69 verdicts were already in this file ("Uncited files under the Phase 3
folders" and the Phase 2 list); 21 were read now. None needed a new
condition: each is plumbing (types, stores, re-exports, action creators),
cosmetic (a fallback label, an empty-paragraph strip, a viewer per media
type), analytics only (C-23), or already decided by a cited condition
(A4-05, A5-07, G5-13, K4-06, P5-01, D-29, D-30). Three verdicts read now:

* `cdn/file-timestamp.ts`: which copy of a file the player fetches
  (content-config's stamp, else the nearest level's latest, else now;
  lines 4-27), not whether an item shows; the replay reproduces it.
* `segment/timezone.mapper.ts`: `fixTimezone` (7-18) only normalises the
  device zone for analytics and the unused ConditionEvaluator;
  `fixTimezoneInCondition` (24-42) is called nowhere; the rules engine
  reads the country from the browser's zone itself
  (`rules-engine/src/browser-context.ts:50-51@3f3adba`).
* `tool-items/rule-engine/rule.mapper.ts:9`: every rule re-runs on each
  DOM change: timing only; the Agent evaluates what the player sees at
  check time.

The audit treats an examined file as mapped, and names it as changed when
its hash no longer matches (`check-apty-coverage.test.mjs` "a file read and
recorded as deciding nothing…" and "an examined file needs…", both failed
first). `audit:apty-coverage` now: `✓ 331 conditions; every hashed range
matches the checkouts; 329/331 have ruleIds; 90 files read that decide
nothing`, and no `unmapped:` line. **No unexamined file remains.**

### Phase 4 step 3: the budgets

`se-flow-kit.mjs` now measures every case `runCase` drives:

- the requests;
- the body bytes each one carried;
- the largest file;
- the most requests held open at once;
- the time from the message being sent to the intake (when one showed),
  the first row and the result, on the panel's clock.

`assertCleanCase` asserts IMPLEMENTATION-PROMPT §3.2 on each case:

- at most 40 requests and 6 at once;
- 5 MB per file and 25 MB per case;
- loose time bounds: the first row within 20 s and the result within 45 s.

§3.2 sets no time target, so the time bounds only catch a hang. With
`SE_FLOW_BUDGETS=<file>`, each case appends a JSON line, and
`npm run report:se-flow-budgets -- <file>` prints the table. It exits 1
when a case is over a request, byte or concurrency limit. A mutation
check (a limit of 1 request) failed the first case; the script's own
tests failed with `>=` for `>`.

The run of all six SE-flow files (every symptom × version, 109 tests, 105
cases measured), per suite:

| Version | Suite | Cases | Requests | Most KB | Largest file KB | Most at once | Slowest first row ms | Slowest result ms |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 4.x | se-flow-4x | 25 | 14–18 | 2.9 | 0.6 | 1 | 259 | 792 |
| 4.x | se-flow-phase2-4x | 7 | 14–17 | 3.4 | 0.6 | 1 | 214 | 588 |
| 4.x | se-flow-phase3-4x | 18 | 11–19 | 3.0 | 0.6 | 1 | 310 | 2419 |
| 5.x | se-flow-5x | 27 | 7–16 | 25.8 | 10.3 | 1 | 2407 | 2796 |
| 5.x | se-flow-phase2-5x | 8 | 9–14 | 23.9 | 10.3 | 1 | 193 | 496 |
| 5.x | se-flow-phase3-5x | 20 | 5–16 | 25.6 | 10.3 | 1 | 2369 | 2741 |

Every case is within §3.2. The kit's fake hosts serve small synthetic
files, so the bytes say nothing about a real tenant. The request counts
and the one-at-a-time reads are the Agent's own.

- **The reads are sequential.** Each case reads one file at a time, which
  is under the 6-at-once ceiling but not using it. The slowest case was
  under 3 s on the fake host. Not changed: on a real tenant, the
  request count, not the parallelism, drives the time.
- **Finding: the 5.x intake holds Run checks for about 2 s.** On 5.x, a
  case whose intake shows (a user-history symptom on a page with no user)
  displays the card at about 0.3 s. Its turn then stays busy until about
  2.3 s, and the intake's `busy` keeps Run checks disabled until then
  (`intake-display.tsx:29-33`). The kit timed its own steps: the click
  waited 2.0 s. 4.x intakes do not wait. The cause is not found yet.
  **Partial**; recorded in §7. **Corrected by owner B7 (below): the
  turn is idle 30 to 50 ms after the card, on both versions; the 2 s was
  the kit's click waiting for animation frames in a background tab.**
- "I can't select any elements in Studio" takes about 2.4 s to the
  result on both versions, after a first row at 0.2 s. Not investigated:
  no limit is near.

### Phase 4 step 4: accessibility

What already covered it:
- the unit tests run axe on the intake card, the checklist and the
  result in every state (jsdom, no contrast);
- `card-to-check` drives a KB card → Run the check → the mark by
  keyboard, with axe in both themes;
- `locales.test.ts` checks a zh key for every en key, non-empty, with the
  same placeholders.

New, `se-flow-a11y-5x.e2e.test.mjs`, on the synthetic 5.x tenant in the
real panel:

- **The live checklist** (one file held open) passes axe in light and
  dark. Its list has a name and its summary is announced. Closing the
  panel drops the held read.
- **The whole case by keyboard only**, with ask-first on:
  - Shift+Tab to the intake's Run checks, then Enter;
  - the verdict's details;
  - "Was this right?" → No (`aria-pressed`, the status line);
  - the not-checked list;
  - Re-check, and the intake ask-first shows again.

  Every input, button and summary in the intake and the card has a name.
  axe is clean on the intake and on the result, in both themes. There is
  no model request and no console error.
- **Long names at 320 px**, the narrowest side panel. The tab the panel
  opens in is 1280 px wide, so the case resizes it. An 80-character
  unbroken name (the longest the router takes in quotes,
  `router.ts:77`) must not run past the card's edge.

  It did: the check card's title and the gate row text
  (`check-result-card.tsx`) had no word breaking. Fixed with
  `break-words` on both; the case failed before the fix and passes after
  it. A mutation (wrapping turned off) fails it.

In `kb-unknown-setting`: **Ask the AI anyway by keyboard**, Shift+Tab
from the composer and Enter, makes one model request.

Ask-first and Re-check: D-ASKFIRST holds every content request until Run
checks (IMPLEMENTATION-PROMPT WP6 item 4), so Re-check shows the intake
again. That follows the spec as written; it is a question for the owner,
not changed.

### Phase 4 step 5: the owner items

**The MCP `offscreen` permission (trade-off; one question in the Phase 4
REPORT).** The tenant and page RegExps run only in the 50 ms regex worker
(`regex/runner.ts`, `new Worker(...)`). An MV3 service worker has no
`Worker`, so a check reached from the service worker alone (the MCP
bridge) gets "unavailable" for a 4.x URL pattern or a tenant regex and
asks for the IDs, as on a timeout (`runner.test.ts` "says unavailable
where no worker can run…"). The side panel, where SEs run checks, is
unaffected. With `offscreen`, the bridge would open an offscreen document
that hosts the worker, so the bridge answers those checks as the side
panel does. Cost: one more manifest permission, one more extension page
(the offscreen document) to build, review and keep inside the same
regex limits, and its lifetime to manage. Install prompt: Chrome lists no
warning for `offscreen` in its permission-warnings table, so an update
should not disable the extension or ask the user again (NOT VERIFIED here:
confirm on a packed build before release). Not added. **Decided by the
owner (A5, 2026-12-05): not added.** The bridge keeps answering
"unavailable" for a tenant or 4.x URL regex and asks for the IDs.

**W5-51 drift guard.** The coverage manifest gains `watch`: an Apty commit
found on `development` only, the condition it touches, the release
branches to look in (`rc-*`), and whether its row must change
(`onRelease: "change"`) or only be re-read. `audit:apty-coverage` and
`audit:apty-drift` read every local and remote-tracking branch: a release
branch that contains a "change" commit fails the run with the note; a
"re-read" one is named; none is "in no rc-* branch yet"; with no release
branch fetched, each watch says so (fetch them first, read only:
`git fetch origin refs/heads/rc-5.2.4:refs/remotes/origin/rc-5.2.4`).
Fail-then-pass: `check-apty-coverage.test.mjs` "a watched development-only
commit is pending until a release branch contains it…", "the command fails
once a release has a commit whose row must change…" and "a watch needs a
known condition…" (they failed on the missing `watchFindings`). Checked
on the real checkout with `rc-5.2.1` … `rc-5.2.4` fetched: every watch
"in no rc-* branch yet (4 checked)"; `rc-5.2.4` (`797f2594`) still matches
every hashed range.

Every `development`-only change, re-read 2026-12-05 at apty-dap
`development` `1461e102` (70 ranges differ from the pin; 53 are the same
lines moved, found by hash at an offset):

| Condition | Commit | Change | Watch |
|---|---|---|---|
| W5-51 (ST5-06) | `bc82576a` APTY-6028 | A split step tries `splitAttemptsOf(waitForSplit)` times, 5 to 60 (Phase 1-close step 5) | **change** |
| A5-06 (AN5) | `e0cda3f1` APTY-5800 | The schedule moved to `lib-shared-core` `announcement-recurrence.ts`; a weekly schedule compares `getDay() + 1` (1 = Sunday) with the saved weekdays, where the pin compares `getDay()` (apty-dap `packages/apps/player/src/main-content-script/visibility-rules/recurrence-rule.service.ts:81-106@3f3adba`; `packages/libs/shared/core/src/utilities/announcement-recurrence.ts:214-232@1461e102`). New since Phase 1's list (A5-06 is a Phase 3 condition): the Agent's mirror (`announcement-5x.ts:234-241`) follows the pin | **change** |
| A5-05 | `e0cda3f1` | The mapper calls `recurrenceRuleOf`, the same rule; `popupAcceptanceActionIds` moved unchanged | re-read |
| C-18 | `21f47bc8` | A "Done" label line between the focus-lock lines | re-read |
| W5-15, T5-01 | `ee5bb67e` APTY-5977 | Optional, nullable mobile fields on workflow and tooltip locale rows | re-read |
| W5-24, K5-03 | `ba895da5` CS-3119 | `getToolContentRaw` made public with a doc comment; `help-content.service.ts` (examined) gains `loadLaunchableContentIds` for chat suggestions, which decides nothing shown | re-read |
| W5-41 | `eab0d900` | Floating steps gain `mobileScreenId` (nullable) | re-read |

apty-assist (4.x) `development`: no cited range changed.

**D-10 (confirmed).** Its row is SCR-06, worded "the script reads
window.X, but it runs in the extension's isolated world, where the page's
own variables are undefined" (`agent-core` `scripts/verdicts.ts:233-244`).
That is the part D-10 maps. Once per frame and the SSO token probe stay
partial: the probe's path and token are never the Agent's. No change.

### Phase 4 step 6: the live scripts

All four are in `docs/development/se-flow-real-tenant.md`. None runs in
CI; each has a unit test against a fake host in `npm run test:scripts`
(356/356).

- **Every content kind:** `smoke-real-tenant.mjs --every-kind`. Not run
  against a real tenant here: there is no synthetic item of each kind
  published yet (FINISH-ALL step 6). A kind with nothing published reads
  `not_published`.
- **The 4.x smoke mode:** built in D-1, now with `--every-kind`. Not run:
  no 4.x tenant given.
- **Ask Dapty:** `live-ask-dapty.mjs`. Not run here: it is opt-in and
  makes a live call; the owner runs it.
- **Model A and Model B:** `live-model-ab.mjs`. Not run here: no keys in
  this session, by design (the owner's keys).

### Phase 4 step 8: pilot readiness

**The registry script for the owner.** `docs/development/se-flow-rule-registry.md`:

- the export (Settings → General, Pilot measures on this device, Export
  rule precision);
- the thresholds (at least 20 marks, precision below 99%: agent-core
  `DEMOTION`, `registry.ts:19`);
- the command, with every SE's CSV, every time: the list is rebuilt from
  the files passed;
- `--out` to try it without changing the registry;
- committing and releasing;
- what a demoted rule looks like on the card.

The script's comment named "Settings → Cases"; the card is in Settings →
General (`options/index.tsx:244-249`, inside the General tab,
`settings/index.tsx:1106-1213`). Corrected.

**`--out`.** Fail-then-pass: the new test, "with --out, writes the
registry to that file and leaves agent-core's untouched", failed on the
old script (it wrote agent-core's file), then passed (5/5).

**The mark on every rule family.**

- The mark is drawn for every cause, whatever its rule: `CauseList`
  (`case-result.tsx:66`) and the check card (`check-result-card.tsx:788`)
  render `IssueMark` with no filter on the rule family.
- `assertCleanCase` now asserts it in every SE-flow case: each issue in
  the case result has the mark and no possible cause has one
  (`run.markErrors`).
- Fail-then-pass: with `case-result.tsx` changed to mark the possible
  causes too, both demotion cases failed on "Was this right? on each
  issue only" (TP5-TI5-01, TP5-T5-04, LN5-TI5-01 listed). With the file
  restored, they passed.
- The seven SE-flow files with the assertion: 112/112 tests, 106 cases,
  76 with a marked issue.

Families seen with a marked issue, by phase (manifest `phases`, rule IDs
the budget log recorded as `marked`):

| Phase | Marked in an E2E case | No issue in any E2E case |
| --- | --- | --- |
| 2 | AN4, AN5, FL4, LN4, LN5, TP4, TP5, VD4, VD5 | CNV (on the check card, not the case result: CNV-09 in the demotion run), FR4, LD4, LD5, LI5, SCH, ST5 |
| 3 | AN4, AN5, CL5, FL4, KC4, KC5, LD4, LD5, LO4, LO5, ON4, SCR, UH5, W4X | AC4 (info only, never an issue), AT4, CNV, LC5, LI5, TH4, TH5, WL5 |

A family with no issue in an E2E case raises its issues through the same
`CauseList`, so it carries the same mark. Its rows pass, or stay "?", on
the synthetic tenants.

**Demotion end to end.** `tooling/e2e/rule-demotion.e2e.test.mjs`:

1. It writes a synthetic CSV (TP5-T5-04: 15 of 20 right; LN5-L5-05: 25
   of 25).
2. It runs `rule-registry.mjs --csv … --out …`, which prints "1 rule(s)
   demoted to candidate: TP5-T5-04".
3. It builds the extension from that registry. The Vite alias
   (`vite.config.ts`) applies only with `VITE_APTY_E2E_POLICY_SEAM=1`
   and `APTY_E2E_RULE_REGISTRY` set.
4. It runs two cases on the synthetic 5.x tenant:
   - the tooltip: TP5-T5-04 is among the possible causes, not the issues,
     with no mark, and the check card names CNV-09 (the segment the user
     does not match) and not TP5-T5-04;
   - the launcher: LN5-L5-05 is an issue with its mark.

Fail-then-pass: with the CSV at 20 of 20 (nothing demoted), the tooltip
case fails (the possible causes are only TP5-TI5-01). With the CSV
restored, both pass (2/2).

The case header on the tooltip stays "Cause found". CNV-09 is a real
issue on the synthetic tenant, and the header follows the issues that
remain (`aggregate.ts`), so the test does not assert "Possible causes to
check" there.

Budgets from this run (`report:se-flow-budgets`): 106 cases, all within
§3.2; at most 19 requests, 25.8 KB, 2 at once; the slowest first row
2503 ms and the slowest result 2819 ms.

### Phase 4 step 9: the final review

**§9.** All 331 conditions of phases 1, 2 and 3 are in §9, with their rule
IDs, how each is decided, its status, and its "?" reason or what is still
open. The table is generated from the manifest:

- 329 have a rule ID;
- C-23 and C-24 carry `noRow` (analytics only: the user sees nothing).

`npm run audit:apty-coverage` (`--phase 1,2,3 --pinned`): "✓ 331
conditions; every hashed range matches the checkouts; 329/331 have
ruleIds; 90 files read that decide nothing". Its "newer" lines are the
ranges cited at `development` commits not in the pinned release, as
§5 and the drift guard (step 5) record.

**The final full E2E** (`npm run build`, then `npm run test:e2e` with
`SE_FLOW_BUDGETS`, at the step 8 head `2d5ea76a`):

- 101 files, 149 suites, **471 tests: 471 pass, 0 fail, 0 skipped, 0
  cancelled**;
- 51 minutes.

Budgets, per suite (108 cases measured):

| Version | Suite | Cases | Requests | Most KB | Largest file KB | Most at once | Slowest first row ms | Slowest result ms | Cases with a marked issue |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4.x | se-flow-4x | 25 | 14–18 | 2.9 | 0.6 | 2 | 287 | 672 | 24 |
| 4.x | se-flow-phase2-4x | 7 | 14–17 | 3.4 | 0.6 | 1 | 274 | 638 | 6 |
| 4.x | se-flow-phase3-4x | 18 | 11–19 | 3.0 | 0.6 | 2 | 284 | 2339 | 13 |
| 5.x | se-flow-5x | 27 | 7–16 | 25.8 | 10.3 | 1 | 2464 | 2806 | 12 |
| 5.x | se-flow-a11y-5x | 1 | 9 | 9.9 | 3.0 | 1 | 236 | 543 | 1 |
| 5.x | se-flow-phase2-5x | 8 | 9–14 | 23.9 | 10.3 | 1 | 210 | 663 | 7 |
| 5.x | se-flow-phase3-5x | 20 | 5–16 | 25.6 | 10.3 | 1 | 2395 | 2869 | 13 |
| 5.x | rule-demotion | 2 | 10–13 | 21.5 | 10.3 | 1 | 171 | 492 | 1 |

Every case is within §3.2. A 4.x case now holds two reads open at once
(it was one in step 3), well under the limit of 6. `report:se-flow-budgets`
leaves the version blank for `rule-demotion`: it reads the version from a
suite's file name, and that file has none. The slow 5.x first rows
(about 2.4 s) are the intake wait in §7.

**`npm run preflight`** (at the same head, exit 0):

| Step | Result |
| --- | --- |
| `format:check` | 1651 files, no fixes |
| `lint` | 1657 files, no errors (639 warnings and 3 infos, as before) |
| `typecheck` | every package and the MCP bridge |
| agent-core | 63 files, 1146 tests |
| debug-contract | 4 files, 151 tests |
| dom-snapshot | 25 files, 468 tests |
| browser-runtime | 251 files, 3399 tests |
| ui | 60 files, 553 tests |
| browser-extension | 119 files, 854 tests |
| MCP bridge | 6 files, 72 tests |
| `test:scripts` | 357 tests |
| `test:coverage` | passes, with the same files |

All 7000 tests pass.

#### Final hand-test script (every symptom; superseded by "D: the final run")

Synthetic names: map each to a real page and item of a test tenant. Keep
DevTools' Network tab open on the page for every case:

- the only request to `users/…json` is one GET (cases 14 and 15);
- there is no POST, PUT or DELETE to the content host;
- no value from the page's `sessionStorage` shows on the card.

On every issue, "Was this right?" offers Yes and No. A possible cause has
neither.

| # | Symptom | Version | Set-up | Type | Should see |
|---|---|---|---|---|---|
| 1 | S-WIDGET | 5.x | A page whose application hides the widget | `the Apty widget is not appearing on this page` | Card "Why the widget may not be visible", "Cause found", with a KB card link |
| 2 | S-LIST | 5.x | A workflow set to hide from the widget | `My workflow 'Take a tour' is not visible in the widget` | Title "Why “Take a tour” may not be visible"; "Hide from widget" named |
| 3 | S-LAUNCH | 5.x | A page without the start step's element | `the 'Take a tour' workflow doesn't open when I click it` | "The start step (step 1): the stored selector matches nothing on this page" |
| 4 | S-AUTO | 4.x | A flow with an auto-trigger rule | `workflow 'Create a lead' doesn't start automatically` | Title "Why “Create a lead” may not start by itself"; the rule's script and element decided as its inputs |
| 5 | S-STEP | 5.x | A workflow with a step whose element is missing | `workflow 'Take a tour' step 1 is stuck` | Title "Why “Take a tour” may be stuck or end early" |
| 6 | S-TOOLTIP | 5.x | A page without the tooltip's element | `My tooltip 'Lead source help' isn't showing` | The element row ✗ "matches nothing on this page"; on the page that holds it, not a cause |
| 7 | S-LAUNCHER | 4.x | A page without the launcher's XPath element | `the 'Start lead tour' launcher is not visible` | The 4.x element row ✗ |
| 8 | S-VALIDATION | 5.x | The validation's regex saved invalid | `the 'Email format' validation is not firing` | "not a valid regular expression" ✗; fix, publish, Re-check: it flips |
| 9 | S-ANNOUNCE | 5.x | Click "Later" on the announcement, stay in the tab | `the announcement 'Quarter close reminder' isn't showing` | An Issue "Later in this tab" (A5-04); in a new tab, none |
| 10 | S-CHECKLIST | 5.x | A checklist whose second item's workflow is unpublished | `the checklist 'Getting started' isn't showing` | "1 of 2" items can show (W5-72) |
| 11 | S-KC | 4.x | A knowledge content item hidden from the widget | `the knowledge content 'Expense policy' isn't showing` | An Issue: hidden from the widget (K4-04); the D-29…D-31 rows |
| 12 | S-LOCALE | 5.x | The workflow has no German text | `the workflow 'Create a lead' shows in English instead of German` | G5-14 ✗ with the fallback language |
| 13 | S-ONBOARD | 4.x | An onboarding task not deployed | `the onboarding task 'New starter' doesn't show` | Title "Why the onboarding task “New starter” may not show or tick"; an Issue (O4-05) |
| 14 | S-SAVE | 5.x | A workflow set to show every time, user ID given | `the workflow 'Create a lead' doesn't stay in saved workflows` | A possible cause (C-3) with no mark, the C-2 and C-4 rows; one GET of the user file |
| 15 | S-REMIND | 5.x | The reminder's workflow already completed, user ID given | `the reminder for 'Create a lead' never showed` | An Issue (C-11) with its mark; one GET of the user file |
| 16 | S-LINK | 4.x | An announcement with no external ID | `the Apty link to the announcement 'Quarter close' doesn't open` | An Issue: the link needs its external ID (A4-01) |
| 17 | S-SCRIPT | 4.x | Activities off; Custom user ID key, Extension mode | `our custom script is not running on the page` | Title "Errors and logs"; the AC4-D-36 and SCR-11 rows |
| 18 | S-DAPTY | either | Any | `Dapty is not answering my user` | "Ask Dapty chat check"; no model request until the SE asks |
| 19 | S-LOGS | 5.x | Any | `any errors in the console?` | "Errors and logs", with the checklist |
| 20 | S-PAGE | 5.x | Any | `I can't select any elements in Studio` | "Element selection on this page", with the checklist |
| 21 | Rule demotion | 5.x | A test build from `rule-registry.mjs --out` with TP5-T5-04 at 15 of 20 | case 6 | TP5-T5-04 among the possible causes, with no mark, and absent from the check card |
| 22 | Keyboard and 320 px | 5.x | Window 320 px wide; an 80-character item name | case 6 by keyboard alone | Every control named; no text past the card's edge |


### Owner A1: the unpublished 5.x file, verified

No code change: the reader already reads both the 200 not-found page and
a bare 404 as `not_published`.

- A test pins the live body: "names the 5.x host's not-found page as
  served live". It sends a 200 with `{"status":404,"message":"Not
  Found"}` and expects `not_published` with HTTP status 200.
- Mutation check: with `isNotFoundBody` matching only "No data found",
  the test fails; restored, it passes (12/12 in its block).
- `replay-network-source.md` §2 records the 5.x body as verified. Its §7
  keeps the 4.x body (`window.var.js:20`) as NOT VERIFIED.

### Owner A2: the 4.x page's user

`pageUserOf` (`case-intake.ts`) now reads a 4.x page's user as the 4.x
player identifies it (`userIdentification4x`, `apty-cdn-source.ts`):

- `letznavId`: the player's own ID, JSON in the top page's
  `localStorage["apty-user-id"]` (`user-identification.effects.ts:145-146`,
  `aptyId.helper.ts:5-17`, `localstorage.helper.ts:5-6`,
  `storage.helpers.ts:15,70-71`, `constants.ts:92`, all `@bbb4cbc`).
- `Custom`: the named key of `window.__APTY_ADVANCED_JS_DATA__`
  (`user-identification.effects.ts:135-137,150-151`,
  `common-store-utils.ts:57-58`, `constants.ts:84`). It is the player's
  own window, so only an injected player's page shows it. In Extension
  mode it is Apty's isolated world, as SCR-11 already says.
- `ApplicationID` (`:147-149`): the host application's session, not
  read.
- Not readable, or no identification: "absent", so the intake asks the
  SE, as on 5.x.

Read only: the value goes to the user file's path and the intake's user
field, as on 5.x; nothing stores it.

Fail-then-pass:

- `case-intake.test.ts`: three new tests (letznavId; Custom in Injected
  mode; asked when the page can't show it) failed on the old code
  (`undefined` for every 4.x page), then passed (6/6).
- E2E `se-flow-phase3-4x` "owner A2: the page's user…": on the old
  build, A4-05 was not an issue (no user file read); on the new build it
  passes. No intake shows, and the user file is read once. The whole
  file and `se-flow-4x`: 46/46.

The comment on the A4-05 case now says why the SE names the user there:
that tenant's `app-data.json` sets no user identification.

**The A2 check (CONTINUE.md step 3, 2026-12-06): which frame's storage.**
The question was whether Injected mode runs `getAptyID()` inside the
isolation iframe, so that the top page's key would not be the player's ID.
It does run there, but it reads the top page's storage all the same:

- `getAptyID()` → `getID(TRACK_USER_ID_KEY)` → `retrieveLocalStorage`
  (`shared/helpers/aptyId.helper.ts:5-17@bbb4cbc`), which reads
  `getLocalStorageItem` = `window.top.localStorage.getItem`
  (`shared/helpers/localstorage.helper.ts:5-7`); a new ID is written with
  `saveToLocalStorage` = `window.top.localStorage.setItem`
  (`shared/helpers/storage.helpers.ts:70-72`). Both name `window.top`
  explicitly, so the frame the code runs in does not matter.
- Injected mode: the player's `main` bundle runs in an `about:blank`
  iframe (`#aptyFrame`) that the loader creates in `window.top.document`
  and writes its scripts into (`inject/elements.ts:31-55`); its
  `window.top` is the page. Extension mode: the content script runs in the
  page's top frame, whose `window.top` is the page itself.

So the top page's `localStorage["apty-user-id"]` (JSON, `constants.ts:92`)
is the player's ID in both modes, and the Agent keeps reading it there
(top frame only, `frameIds: [0]`, isolated world, `getItem` only). It
never writes: when the key is absent the SE is asked; the Agent does not
create one as the player's `getID` would.

Tests: `no-page-code.test.ts` "the 4.x player's own ID is read, never
written" (a mutation that writes a new ID when absent fails it) and "reads
the top frame only, in the isolated world"; `case-intake.test.ts` "the
same top page key in Injected and Extension mode"; E2E
`se-flow-phase3-4x`: the extension-mode case now checks the key is left as
the page had it, and two Injected-mode cases (127.0.0.1, where the fake
Client does not inject): with the key, no intake and the user's file read
once, the key unchanged; without it, the SE is asked and no key exists
after the case. 3/3.

### Owner A3: `widgetSessionTracker` for the local D-41 check

- agent-core `local-only.ts`: `widgetSessionTracker`, as a **top-level**
  key only, is kept whole as JSON (`json: true`) beside the redacted
  JSON, as the Q2 screen tokens are. `withLocalOnly` puts it back as it
  was.
- `load-4x.ts` D-41 reads `feature-flag.json` with `localJsonOf`; no
  other check does.

Fail-then-pass:

- `local-only.test.ts`: two new tests failed (nothing kept), then passed
  (5/5).
- `session-tracker-local.test.ts` (new, modelled on
  `screen-token-local.test.ts`): the loader keeps the flag beside the
  redacted JSON, never in it. D-41 names it, and a marker inside its
  value reaches neither the case, Copy for support, the Ask AI anyway
  prompt nor Ask Dapty's request. Both tests failed first; now 2/2.
- E2E `se-flow-phase3-4x` "owner A3: …": on the old build D-41 was not an
  issue; on the new build it passes. The card says "widgetSessionTracker
  has no status", and the marker is on neither the card nor a model
  request. The file: 21/21.

The comment in the Pulse-only E2E case that said why it used
`customTabOrder` instead is removed; its assertions are unchanged.

### Owner A4: the Ask Dapty timeout

- `ask-dapty/client.ts`: a 2xx reply that is not an event stream, or has
  no body, ends as an error (`no_done`) with no second POST (it took the
  one-shot route). The one-shot route stays only for a failure before
  acceptance: no headers in 5 s, or a 4xx. A timeout after the headers
  was already final.
- `ask-dapty/rows.ts`: a timeout reads "Ask Dapty didn't answer in time"
  (was "Ask Dapty asked: error: no answer in 20 seconds");
  `offersAskDaptyRetry` is true only after a timeout, and the summary
  carries `retry: true`.
- The card shows **Retry Ask Dapty** beside that row. Pressing it sends
  the case's question with `runCheck.packId = "ask-dapty"`; the responder
  asks the last case's question again for its version and symptoms
  (`askDaptyRetryAnswer`), past the asker's one-per-question cache
  (`retry: true`), and rejoins the outcome to the case. Its result shows
  as `ask_dapty_retry` (the guidance, or the row and Retry again). The
  guidance stays out of the model's transcript. `ask_dapty_retry` is a
  case-content tool, so its result is never stored (D-2).
- `live-ask-dapty.mjs` mirrors the client: no one-shot call once the
  stream was accepted.

Fail-then-pass:

- `client.test.ts`: "never posts again when the server sends a 200 that
  is not a stream" and "asks again only when the SE presses Retry" failed
  (a second POST; no `retry` option), then passed; 18/18.
- `rows.test.ts`: the timeout label and "offers Retry only after a
  timeout" failed, then passed; 12/12.
- `responder.test.ts` "after a timeout offers Retry, and asks again only
  when the SE presses it": failed (no `retry` on the summary), then
  passed.
- `check-result-card.test.tsx` "after a timeout says so and offers
  Retry…": failed (no button), then passed; 63/63.
- `storage.test.ts`: `ask_dapty_retry`'s result is stored as a note;
  failed, then passed.
- `live-ask-dapty.test.mjs` "never calls the one-shot route once the
  stream was accepted": failed, then passed; 6/6.
- E2E `ask-dapty`: on the old build the stall case had no Retry and the
  200-not-a-stream case posted to `/widget/chat` a second time; on the
  new build 10/10. The stall case: one POST for the case, Retry pressed,
  one more POST to the stream route, the guidance shows, no model
  request.

### Owner A6: Re-check under ask-first

- Re-check (`runCheck.fresh`) asks the intake as a re-check
  (`responder.ts`: `recheck: true`). `intake.ts`: ask-first does not wait
  on a re-check. `case-intake.ts`: the values the SE confirmed with Run
  checks are kept with the case (`confirmIntake`, in memory, forgotten
  with the case) and reused as the given IDs; the user ID among them is
  not looked up on the page again. The files are read fresh, as every
  Re-check reads them.
- A case that ran before ask-first was turned on also re-checks without
  the card; a new question still shows it.

Fail-then-pass:

- `case-intake.test.ts` "Re-check under ask-first (owner A6)": two tests
  failed (the card again, `ready: false`), then passed; 8/8.
- `responder.test.ts` "Re-check asks the intake as a re-check…": failed
  (no `recheck`), then passed.
- E2E `intake` "owner A6: …": on the old build Re-check showed no second
  result (the card asked again); on the new build 4/4: one intake card,
  a second result, the confirmed environment's `workflow.json` read
  again, no model request.

### Owner B7: Run checks after the intake card

**Cause.** No Agent bug: Run checks is enabled 30 to 50 ms after the card
shows, on 4.x and 5.x. Measured on the panel's clock with temporary logs
(removed) in `runLocalAnswer` and the chat's status, for the 5.x S-AUTO
case:

| Step | ms |
|---|---|
| intake result (`tool_call_complete`) | 768 |
| card in the DOM | 791 |
| session saved | 821 |
| chat idle (Run checks enabled) | 822 |
| user ID filled, button enabled | 876 |
| click lands (`submitted`) | 2601 |

Playwright's log for the click: "waiting for element to be visible,
enabled and stable" took 1.95 s. Its stability check needs two animation
frames, and the harness keeps the panel as a background tab with the app
page in front (`openSidePanel`, so the case binds to the app's tab as the
docked panel does). Headless Chrome gives that tab one frame a second
(measured: 1 `requestAnimationFrame` tick in 1 s, while the tab reports
itself visible and focused). The same 2 s wait shows on the 4.x S-AUTO
case once timed this way; the earlier "4.x does not wait" compared a
different measure. Nothing covers the button (`elementFromPoint` is the
button), and no transition moves it. Chrome's background-throttling flags
did not change the frame rate, so the harness is unchanged.

**What changed.** `se-flow-kit.mjs` records when the card's Run checks
button is enabled (its own `disabled` attribute, on the panel's clock)
and asserts it is within 500 ms of the card, for every case with an
intake on both versions. `runEnabledMs` joins the case's budget line.

Fail-then-pass: with the button held disabled for 1 s after the card
(a temporary mutation in `intake-display.tsx`, reverted) the 5.x S-AUTO
case failed: "Run checks enabled 1001 ms after the intake card". Without
it, `se-flow-5x` 26/26 and `se-flow-4x` 26/26.

### B7 hardening (CONTINUE step 4, 2026-12-06)

**Cause of the 530 ms failure.** The card renders mid-turn: the turn that
showed it still saves the session (`apty-agent.ts` `saveSession` before
`execution_complete`), and Run checks stayed disabled until the chat was
idle. Under parallel load that save tail passed 500 ms.

**What changed.** Run checks is usable as soon as the card renders.
`intake-display.tsx` holds a press made during that turn's tail and sends
it once the turn ends (idle or error), so the press never lands in a
second concurrent turn. Once the turn has ended, the button follows the
chat's status as before. The card's form carries `aria-busy` with the
chat's busy state, so the measure leaves out a value the SE still has to
type. `se-flow-kit.mjs` takes both times on the panel's clock in a
MutationObserver: the card's first render, and the first time its form is
not busy. The limit stays 500 ms.

Fail-then-pass:
- unit: `intake-display.test.tsx` (3 of 4 fail on the old source) and the
  `aria-busy` case in `intake-card.test.tsx` (fails without the attribute);
- E2E: with the button held for 1 s after mount (a temporary mutation in
  `intake-display.tsx`, reverted), the 5.x S-AUTO case failed with "Run
  checks enabled 1002 ms after the intake card";
- without the mutation: `se-flow-5x` 27/27 and `se-flow-4x` 27/27.

### C12 (U-4) inventory: what reaches each piece of UI (CONTINUE step 5, 2026-12-06)

Reached by: **R** a route, tab, menu row or tool; **S** a setting or
policy; **F** a fallback path only; **N** nothing. Paths are under
`apps/browser-extension/src/` unless they name a package; SP is
`packages/ui/src/components/settings/index.tsx`. Every component file under
`components/**` and `entrypoints/options/**` is imported from an
entrypoint; the N items are props never passed or exports never used.

**Options page** (tabs general, ai, skills, connection: all R, `entrypoints/options/index.tsx:38`)

| UI | Reached by |
|---|---|
| Language, Theme, Privacy, Data handling (+ redaction, screenshots, recent requests), Troubleshooting, Cases (+ support bundle), Feedback, Skill execution, Permissions, Approval grants, Stored data | R (General tab) |
| Troubleshooting: excluded sites / threshold overrides | S (`pageHooksEnabled`, `developerTools`) |
| Org policy banner | S (an invalid policy) |
| **ElevenLabs speech-to-text card** (SP:1246) | **N**: needs `sttConfig`, which no host passes |
| Default model, provider list and editor (+ Workspace ID for Anthropic), request limits | R (AI tab); locked card S (policy locks an AI field) |
| Skills tab: uploader, list, details, Files sub-tab (`file-explorer-wrapper.tsx`, `file-components/*`) | R |
| **`packages/ui` `FileExplorer`** (`components/file-manager/*`) | **N**: exported, never imported (the options page has its own) |
| Preflight panel; its rows after Run all | R; the check-files row is F (below) |
| Apty content hosts, Studio panel, CDN card, Ask-first card | R |
| MCP bridge panel | R; controls S (`allowMcpBridge`) |
| Apty Client panel + client network calls | S/F: policy `aptyClientRecord: "optional"` (default off) |
| `SettingsPage` `initialSkill` prop (SP:379) | **N**: the Options page passed it, `SettingsPage` ignored it; the deep link reaches the skills tab directly (`options/index.tsx:151`) |

**Side panel** (`components/app-root.tsx`)

| UI | Reached by |
|---|---|
| Header, context bar, menu drawer (New chat, DOM Health, DOM Config, HAR check, Selector checker, Network inspector, Connections, Settings), recent chats, message list, input, automation toolbar, welcome screen | R |
| Case chip, job bar, setup badge, summary bar (+ plan, component health, evidence timeline, diagnosis), intervention, approval prompt, turn actions | R (shown while their state exists) |
| Provider chip, setup-needed card | S (no AI provider) |
| First-run checklist | R (empty chat with a row not ok) |
| Redaction-off banner | S (`redactionMode: "off"`) |
| DOM Health / DOM Config / HAR check / Connections pages and their sub-views (incl. manual capture and the DOM-config import panel) | R; route probe S (`developerTools`) |
| Tool displays (checklist progress, result card, kept checklist, Ask AI, Ask Dapty guidance, intake, lookup, selector analysis, other-site fold, default) | R (their tools) |
| Result card: case result, client-version access, support bundle, Dapty section and export, answer footer | R |
| **Get evidence** (`check-result-card.tsx:1237`) | **F**: only for a no-data widget/content-not-visible result with no capture and no CDN file read; network capture, or a HAR on 4.x Extension mode |
| `inspect_extension_network` footer | F (Client record off answers `record_off`) |

**First-run rows** (`components/connections/first-run.ts:66-109`): ai R, apty R, policy R; **client S/F** (`aptyClientRecord: "optional"`).

**Preflight checks** (`services/preflight.ts`): org-policy, ai-destination, ai-provider, apty-client, agent-id, bound-tab, clipboard, storage-access, data-handling, console-bridge R; **check-files F** (only when apty-client passes with resources, so the Client record is on).

**i18n:** 65 of 2,620 `en.json` leaf keys are used by no source (exact key in quotes, no dynamic prefix, no plural base), incl. `chat.searchingSkills` and `cases.label`. The speech-to-text keys become unused with its card.

**Found in passing:** with the Client record off, the Connections page still shows the Client card, and its "Open" link goes to an options section that is not rendered.

### C14 (U-6): the flow walk, every symptom on both versions (CONTINUE step 7, 2026-12-06)

**How.** `se-flow-kit.mjs` `walkCase` runs one case through each step the
SE takes, recording each step as ✓ (with a note) or what went wrong:
- the message;
- the intake (Run checks within 500 ms, owner B7);
- the kept checklist (owner U-1);
- one result;
- the Ask Dapty row (asked beside the checks);
- Copy for support (the ⋯ menu's Copy answer: the `Case: <status> · Apty <version>` line with the case's version, and no URL other than `kb://`, no UUID and no user ID, WP10 item 5);
- Ask AI anyway, which must be offered exactly when the status is clear or no data, and then answer;
- Re-check, a fresh read with no second intake;
- reopen after a panel reload (owner U-1 and C9-1: the same summary and rows, generic labels, none of the content's names stored).

S-WIDGET has no case (`CASE_SYMPTOMS`, agent-core `symptoms.ts:128-133`), so `walkWidget` checks the widget card itself: no Ask Dapty, no Ask AI anyway, and no Re-check button, while asking again gives a fresh card. Its kept checklist is the context row only, and the checks it ran are in the card's details.

The walk describes are in `se-flow-5x`, `se-flow-4x`, `se-flow-phase2-5x`, `se-flow-phase2-4x`, `se-flow-phase3-5x` and `se-flow-phase3-4x` (`--test-name-pattern="owner C14"`, `--test-timeout=1800000` for a Phase 3 file). With `SE_FLOW_WALK=<file>`, each walk appends its row.

**What the cells mean.** "Ask Dapty gave up": the E2E ai-service always gives up, so Ask AI anyway is offered whenever the checks found nothing. "IDs asked": the intake card showed.

**D (2026-12-07): regenerated again** from D's full E2E (`SE_FLOW_WALK`, the `306bcf34` build): the same 40 cells, every walk ✓; 4.x S-DAPTY now points to the renamed test. 5.x S-LOGS keeps 11 rows: LD5-W5-06 was already one of them (see P4-Q1 in §4).

**Push 4 (2026-12-07): regenerated** from `SE_FLOW_WALK` on the push-4 build, with the parity step (`versionParity`, `widgetParity`: no other version's rows, rule families or rules; the version on the kept checklist and the source line). 4.x S-DAPTY and S-REMIND answer `notInVersion` (no case to walk); 5.x S-ONBOARD now runs the checklist checks (as S-CHECKLIST) and 4.x S-SAVE the UH4 rows.

| Symptom | Ver | Message | Intake | Checklist (rows kept) | Parity | Result | Ask Dapty | Copy (status) | Ask AI anyway | Re-check | Reopen |
|---|---|---|---|---|---|---|---|---|---|---|---|
| S-WIDGET | 5.x | ✓ | ✓ none | ✓ 1 | ✓ 1 rule, version shown | ✓ | ✓ n/a (no case) | ✓ card | ✓ not offered | ✓ asked again | ✓ |
| S-WIDGET | 4.x | ✓ | ✓ none | ✓ 1 | ✓ 0 rules, version shown | ✓ | ✓ n/a (no case) | ✓ card | ✓ not offered | ✓ asked again | ✓ |
| S-LIST | 5.x | ✓ | ✓ none | ✓ 36 | ✓ 22 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-LIST | 4.x | ✓ | ✓ none | ✓ 42 | ✓ 21 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-AUTO | 5.x | ✓ | ✓ IDs asked | ✓ 37 | ✓ 23 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-AUTO | 4.x | ✓ | ✓ IDs asked | ✓ 32 | ✓ 14 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-LAUNCH | 5.x | ✓ | ✓ none | ✓ 44 | ✓ 29 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-LAUNCH | 4.x | ✓ | ✓ none | ✓ 46 | ✓ 26 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-STEP | 5.x | ✓ | ✓ none | ✓ 26 | ✓ 17 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-STEP | 4.x | ✓ | ✓ none | ✓ 36 | ✓ 20 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-TOOLTIP | 5.x | ✓ | ✓ none | ✓ 28 | ✓ 16 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-TOOLTIP | 4.x | ✓ | ✓ none | ✓ 31 | ✓ 14 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-LAUNCHER | 5.x | ✓ | ✓ none | ✓ 31 | ✓ 16 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-LAUNCHER | 4.x | ✓ | ✓ none | ✓ 35 | ✓ 16 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-VALIDATION | 5.x | ✓ | ✓ none | ✓ 33 | ✓ 20 rows, version shown | ✓ | ✓ gave up | ✓ candidates | ✓ not offered | ✓ | ✓ |
| S-VALIDATION | 4.x | ✓ | ✓ none | ✓ 35 | ✓ 18 rows, version shown | ✓ | ✓ gave up | ✓ candidates | ✓ not offered | ✓ | ✓ |
| S-ANNOUNCE | 5.x | ✓ | ✓ IDs asked | ✓ 30 | ✓ 16 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-ANNOUNCE | 4.x | ✓ | ✓ IDs asked | ✓ 38 | ✓ 19 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-CHECKLIST | 5.x | ✓ | ✓ IDs asked | ✓ 32 | ✓ 17 rows, version shown | ✓ | ✓ gave up | ✓ clear | ✓ answered | ✓ | ✓ |
| S-CHECKLIST | 4.x | ✓ | ✓ IDs asked | ✓ 34 | ✓ 15 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-KC | 5.x | ✓ | ✓ none | ✓ 33 | ✓ 20 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-KC | 4.x | ✓ | ✓ none | ✓ 39 | ✓ 20 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-LOCALE | 5.x | ✓ | ✓ none | ✓ 33 | ✓ 15 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-LOCALE | 4.x | ✓ | ✓ none | ✓ 30 | ✓ 13 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-ONBOARD | 5.x | ✓ | ✓ IDs asked | ✓ 32 | ✓ 17 rows, version shown | ✓ | ✓ gave up | ✓ clear | ✓ answered | ✓ | ✓ |
| S-ONBOARD | 4.x | ✓ | ✓ IDs asked | ✓ 34 | ✓ 15 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-DAPTY | 5.x | ✓ | ✓ none | ✓ 11 | ✓ 2 rows, version shown | ✓ | ✓ gave up | ✓ no_data | ✓ answered | ✓ | ✓ |
| S-DAPTY | 4.x | notInVersion, no case: `se-flow-phase3-4x` "owner C15 … the widget's Ask Dapty chat: not in 4.x" | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a |
| S-LOGS | 5.x | ✓ | ✓ none | ✓ 11 | ✓ 5 rows, version shown | ✓ | ✓ gave up | ✓ no_data | ✓ answered | ✓ | ✓ |
| S-LOGS | 4.x | ✓ | ✓ none | ✓ 21 | ✓ 9 rows, version shown | ✓ | ✓ gave up | ✓ candidates | ✓ not offered | ✓ | ✓ |
| S-PAGE | 5.x | ✓ | ✓ none | ✓ 15 | ✓ 9 rows, version shown | ✓ | ✓ gave up | ✓ candidates | ✓ not offered | ✓ | ✓ |
| S-PAGE | 4.x | ✓ | ✓ none | ✓ 15 | ✓ 4 rows, version shown | ✓ | ✓ gave up | ✓ clear | ✓ answered | ✓ | ✓ |
| S-SCRIPT | 5.x | ✓ | ✓ none | ✓ 11 | ✓ 5 rows, version shown | ✓ | ✓ gave up | ✓ no_data | ✓ answered | ✓ | ✓ |
| S-SCRIPT | 4.x | ✓ | ✓ none | ✓ 22 | ✓ 10 rows, version shown | ✓ | ✓ gave up | ✓ candidates | ✓ not offered | ✓ | ✓ |
| S-SAVE | 5.x | ✓ | ✓ IDs asked | ✓ 30 | ✓ 15 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-SAVE | 4.x | ✓ | ✓ IDs asked | ✓ 29 | ✓ 10 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-REMIND | 5.x | ✓ | ✓ IDs asked | ✓ 30 | ✓ 15 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-REMIND | 4.x | notInVersion, no case: `se-flow-phase3-4x` "owner C15 … reminder" | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a |
| S-LINK | 5.x | ✓ | ✓ none | ✓ 29 | ✓ 14 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |
| S-LINK | 4.x | ✓ | ✓ none | ✓ 33 | ✓ 11 rows, version shown | ✓ | ✓ gave up | ✓ issues | ✓ not offered | ✓ | ✓ |

**Bugs the walk found, each fixed fail-then-pass in its own commit:**
- the kept checklist and the copy said "Checked 1 areas" (`eda2d023`);
- a file the Agent could not read showed the replay's failure code: "The request for announcement.json failed (too_large: …)" (`c0ca8290`);
- a page no environment's URL matches said only "Apty's published files could not be read for this page", where WNV-02 names the cause (`ba3b04f7`);
- with no Client asked, the next check read "Fix the connection to the Apty Client first", in all five packs (`eca9e1cd`).

**Every walk passed at C14, but the result was wrong for the version (C15).** These walked clean because the flow works; C15 fixed the answers (all done by push 4: 5.x S-ONBOARD is the checklist feature renamed, 4.x S-REMIND and S-DAPTY answer `notInVersion`, 4.x S-SAVE has UH4, and the 4.x Get evidence heading shows on 4.x sites only):
- **5.x S-ONBOARD** runs a case and reports issues, though the 5.x player has no onboarding: notInVersion.
- **4.x S-REMIND** gives candidates, though 4.x has no reminders: notInVersion.
- **4.x S-SAVE** gives candidates: the 4.x S-SAVE rows.
- **Get evidence** on a 5.x page heads "A 4.x tenant's files can still be read" (`checkPack.getFiles`).

**The other checks CONTINUE step 7 lists:**

| Check | Where | Result |
|---|---|---|
| Empty file | `se-flow-phase3-5x` "an empty announcement.json…" | ✓ no data, "The body is not JSON.", no model request |
| Huge file (over 5,000,000 bytes) | `se-flow-phase3-5x` "…over the 5 MB limit…"; unit `case-replay.test.ts` | ✓ not read, "The file is over 5000000 bytes, the limit for one file" |
| Page matching no application or environment | `se-flow-phase3-5x` "a page no environment's URL matches…"; unit `apty-files.test.ts` | ✓ after `ba3b04f7` and `eca9e1cd` (before: generic text and the Client next check) |
| A-10 | `se-flow-phase3-5x` / `-4x` "A-10: …", `se-flow-5x` A-10, A-10b | ✓ (existing) |
| All three IDs given | `se-flow-phase3-5x` "IDs given…", `se-flow-5x` | ✓ (existing) |
| Unpublished item | `se-flow-phase3-5x` CL5-W5-72; `replay-source` | ✓ (existing) |
| No regex worker | `se-flow-phase2-5x` "with no regex worker…" (new E2E); unit `runner.test.ts:54` | ✓ the format row is "Not decided" and listed under Not checked, never VD5-V5-09 |
| Ask Dapty timeout and Retry | `ask-dapty.e2e` (owner A4) | ✓ (existing) |
| Abort | `se-flow-5x` "stops a read in flight at once" | ✓ (existing) |
| 320 px panel | `se-flow-phase2-5x` "a 320 px panel…" (the whole walk at 320 px; nothing scrolls sideways); `panel-layout-suite` | ✓ |
| Keyboard only | `se-flow-a11y-5x`, `keyboard.e2e` | ✓ (existing) |

Runs (each file alone): Phase 1 walks 4/4 + 4/4; Phase 2 3/3 + 3/3; Phase 3 12/12 + 12/12; S-WIDGET 1/1 + 1/1; edge cases 2/2 (`phase2-5x`) and 3/3 (`phase3-5x`).

### C15 (U-7): one feature, two names, and one 4.x lacks (CONTINUE step 8, 2026-12-06)

**4.x onboarding and 5.x checklists are one feature** (same role, item
list, own segments, completion kept in the user's record):

| | 4.x "onboarding" | 5.x "checklists" |
|---|---|---|
| Data file | `onboarding.json`, apty-assist:player3.0/src/shared/helpers/cdn-helpers.ts:13@bbb4cbc5 | `checklist.json`, apty-dap:packages/libs/shared/cdn-api/src/application-environment-files.ts:197@3f3adba8 |
| Item shape | `OnBoardingTask` (items, segments), player3.0/src/shared/types/common-models.types.ts:219-229@bbb4cbc5 | items (targetId, type, order), segmentIds, packages/libs/shared/contracts/src/dap/checklist/checklist.schemas.ts:20-48@3f3adba8 |
| Completion | `ToolType.OnBoarding` with subtype `ToolsCompletion.Checklists` → `checklists`; initiated/completed → `checklistsProgress`, player3.0/src/components/app/user-identification/user-identification.effects.ts:236-270@bbb4cbc5; `ToolsCompletion.Checklists` common-models.types.ts:310-319 | `checklistsProgress`, `checklists`, packages/apps/player/src/main-content-script/widget/content/user-preference/checklist-user-preference.service.ts:50-56@3f3adba8 |

The earlier note "4.x has checklists" (NEXT, C14 hand-off) was this
onboarding feature: its progress key is named `checklists`; there is no
checklist file in `player3.0/src`. The 5.x admin tenant-onboarding screen is
not a player feature and plays no part.

**4.x has no reminders.** `git grep -i -E "remind|nudge|snooze"
bbb4cbc5 -- player3.0/src` gives 0 lines. The 5.x reminder
(`user-preference.schema.ts:79-87@3f3adba8`, `reminder-scheduler.service.ts:41`)
has no 4.x equivalent that can be cited. Closest, NOT VERIFIED as the same:
recurring announcements (author-scheduled, `announcements.effects.ts:293-313`,
`recurring-announcement.helpers.ts`).

**An item's name never decides the feature (owner C15-R2).** A kind word
in the SE's own words wins over one inside a quoted name; a name decides
only when nothing else names a kind:

| Message | 4.x | 5.x |
|---|---|---|
| "the 'Employee onboarding' workflow doesn't start" | workflow (S-LAUNCH, S-AUTO), no note | same |
| "the 'Month-end checklist' workflow doesn't start" | workflow, no note | same |
| "the checklist 'Sales workflow basics' isn't showing" | onboarding checks + note (was: the workflow check) | checklist checks (was: the workflow check) |
| "the onboarding tasks aren't showing" | onboarding checks | checklist checks + note |

**An unquoted message naming two kinds asks which (owner 3b).** With no
quoted name and two or more different kind words outside quotes, the router
does not guess (`kindChoicesIn`). The intake card asks "Which kind of item
is it?" with only the kinds found, before any intake, item, user or content
read and with no model call. The answer comes back as `runCheck.kind`; the
item's name is then read before that kind's noun, and the version mapping
applies:

| Message | Asks | Checklist chosen, 5.x | Checklist chosen, 4.x |
|---|---|---|---|
| "the Sales workflow basics checklist isn't showing" | Workflow / Checklist | S-CHECKLIST (CL5), "Sales workflow basics" | S-ONBOARD (ON4) + "In Apty 4.x this is called onboarding." |
| "Employee onboarding workflow doesn't start" | no ("onboarding" is not a kind word) | (workflow: S-LAUNCH, S-AUTO) | same |
| "the tooltip on the workflow step isn't showing" | no: "workflow step" keeps the workflow (decision 3b-1) | (workflow, as before) | same |
| "the checklist 'Sales workflow basics' isn't showing" | no: the quoted name keeps C15-R2 | S-CHECKLIST | S-ONBOARD + note |

**What the SE sees.** The version is the intake's (given, message, pinned
or page), else the tab's.

| Asked | 4.x | 5.x |
|---|---|---|
| S-ONBOARD ("onboarding") | ON4 checks, no note | CL5 checks (route `content("checklist")`), "In Apty 5.x this is called checklists." on the result and in Copy for support |
| S-CHECKLIST ("checklist") | ON4 checks (route `content("workflow")`, as 4.x S-ONBOARD), "In Apty 4.x this is called onboarding." | CL5 checks, no note |
| S-REMIND ("reminder") | "Reminders in Apty 4.x" card: "Not in Apty 4.x", "Apty 4.x has no reminders…", the close features in order (workflow auto-trigger frequency, then recurring announcements; owner C15-R1), each NOT VERIFIED, and the S-AUTO question suggested. No intake card, no case, no checklist, no item, environment or user file, no Ask Dapty, no model call. The intake still reads the tenant's and application's own files to settle the version and page user | UH5 checks, no note |

The table lives in `agent-core/src/apty/coverage/version-names.ts`
(`VERSION_NAMES`, with the citations above); `symptomsForVersion` maps the
asked symptoms, and the responder asks the intake again with the mapped
ones, so the card's groups and missing fields are the version's own. Before
the fix, 5.x S-ONBOARD searched workflows for the task's name and could show
a definite ✗ ("no workflow named …"); 4.x S-CHECKLIST answered "the 4.x
checks cover flows and the widget so far, not a checklist"; 4.x S-REMIND
ran the intake and gave candidates.

### C15 S-SAVE 4.x: research (citations only, 2026-12-06)

All at apty-assist `bbb4cbc5`, under `player3.0/src/`:

| What | Where |
|---|---|
| The user file is read with a GET of `users/{userId}.json` under the application (timestamped), default `{}` | `api/backend.ts:384-387` (`getUserPreferencesAPI`) |
| Not read for the default user, nor when self-hosted; a failed read is caught and logged, then treated as empty | `components/app/user-identification/user-identification.effects.ts:412-441` (`retrieveCompletionProgressServer`; 417, 421-422, 425) |
| The file's shape: `favorites.workflows`, `favorites.knowledgeCenter`; `toolsCompletionProgress.flows`, `announcements`, `customContents`, `activities`, `workflowsFeedback`, `checklists`, `flowsProgress`, `checklistsProgress` | `user-identification.effects.ts:366-410` (`sanitizeUserPreferences`) |
| On load, the page's favourites and progress are merged with the file's | `user-identification.effects.ts:431`; `helpers/user-identification.helpers.ts:68-73` (`getMergedFavoritesData`); `user-identification.effects.ts:341-358` (`mergeToolsProgress`) |
| A favourite is saved by POSTing the whole file to `client-user-preference/` | `api/backend.ts:389-398` (`updateUserPreferences`); `user-identification.effects.ts:467-475`, `498` (`UPDATE_FAVORITE_CONTENT`) |
| A failed save is only logged (`console.error`): silent to the user | `user-identification.effects.ts:473` |
| The star shows only with the `clientFavoriteContent` feature flag | `components/Technical/feature-flag/feature-flag.selector.ts:84-86`; `components/player-ui/body/content/common/list-item-row/list-item-row.component.tsx:96, 133, 170` |

### C15 parity: every symptom × version (push 4, 2026-12-07)

**How to read it.** "full": the version's own packs check what its player
does for this symptom. "partial (why)": they check it, but part of it can't
be seen from outside the player. "doesn't exist in this version": the SE
gets the `notInVersion` answer. That answer runs no case, shows no
checklist, makes no model call, and runs no other version's checks. Packs
come from `files(version, symptom)` and the case groups (`case-4x.ts`
`GROUPS_4X`, `case-answer.ts`). The shared Load, script and platform packs
run on almost every case and aren't listed again. Player citations are
apty-assist `@bbb4cbc5` (paths under `player3.0/src/`) and apty-dap
`@3f3adba8` (paths under `packages/apps/player/src/main-content-script/`
unless given in full). The E2E column names the test; every case runs the
walk's `parity` step (below).

| Symptom | 4.x | 5.x | E2E (4.x / 5.x) |
|---|---|---|---|
| S-WIDGET | full: the 4.x widget check (W4X, `widget-not-visible-4x.ts`), the start-up gate `main.bootstrap.ts:227-229`, feature flags `feature-flag.types.ts:50-53`, the theme (TH4, `services/custom-theme.service.ts:27-37`) | full: the widget check (WNV), `cdn/cdn.service.ts:122-143`, segments `segment/segments.service.ts:67-79` | `se-flow-4x` / `se-flow-5x` "owner C14 … S-WIDGET" (`walkWidget` parity step) |
| S-LIST | full with publishing on (FL4, `group-content/group-content.effects.ts:26-37`, `tool-list.selectors.ts:34-35`; KC4); partial with publishing off: after a language change the player reloads its flows from the Assist server, which the Agent never calls (`resolver.effects.ts:130,185-203`; F4-01, C4X-01/02 are candidates, owner 3d-Q2) | full: workflow5x, WL5 (`tool-items-schema/src/mappers/widget.mapper.ts:12-27`), publish | `se-flow-4x` / `se-flow-5x` C14 Phase 1 walk |
| S-AUTO | full with publishing on (FL4 auto-start, segments `segments/segments.effects.ts:49-68`); partial with publishing off: the steps come from the Assist server (`flows.effects.ts:165-171`; C4X-06 / F4-23 "Not used", owner 3e-1) | full: workflow5x (`user-tracking/user-tracking.service.ts:46-76`) | `se-flow-4x` / `se-flow-5x` C14 Phase 1 walk |
| S-LAUNCH | full with publishing on (FL4); partial with publishing off, as S-AUTO (`flows.effects.ts:165-171`) | full: workflow5x | `se-flow-4x` / `se-flow-5x` C14 Phase 1 walk |
| S-STEP | full with publishing on (FL4); partial with publishing off, as S-AUTO | full: workflow5x | `se-flow-4x` / `se-flow-5x` C14 Phase 1 walk |
| S-TOOLTIP | full: TP4, `tooltips.selectors.ts:20-42`, gate `resolver.effects.ts:122-130` | full: TP5, `tool-items-ipc.service.ts:117-126` | `se-flow-phase2-4x` / `-5x` C14 walk |
| S-LAUNCHER | full: LN4, `launchers.selectors.ts:26-78` | full: LN5, `cdn/cdn.service.ts:383-409` | `se-flow-phase2-4x` / `-5x` C14 walk |
| S-VALIDATION | full: VD4, `validations.selectors.ts:17-38` | full: VD5, `use-validators-executor.controller.ts:14-25` | `se-flow-phase2-4x` / `-5x` C14 walk |
| S-ANNOUNCE | full: AN4, `announcements.effects.ts:172-225` | full: AN5, `announcement.mapper.ts:129` | `se-flow-phase3-4x` / `-5x` C14 walk |
| S-CHECKLIST | renamed: the 4.x feature is "onboarding". ON4 checks (`onboarding.effects.ts:66-87`) and "In Apty 4.x this is called onboarding." (see "C15 (U-7)" above) | full: CL5, `tool-items-schema/src/mappers/checklist.mapper.ts:30-33` | `se-flow-phase3-4x` C14 walk and "owner C15 … checklist" / `-5x` C14 walk |
| S-KC | full: KC4, `tool-list.selectors.ts:66-114` | full: KC5 + WL5, `knowledge-content.mapper.ts:16-20` | `se-flow-phase3-4x` / `-5x` C14 walk |
| S-LOCALE | full: LO4, `locales.selectors.ts:7-12` | full: LO5, `locale/locale.service.ts:30-54` | `se-flow-phase3-4x` / `-5x` C14 walk |
| S-ONBOARD | full: ON4, `onboarding.effects.ts:66-87`, `onboarding.selector.ts:28-85` | renamed: the 5.x feature is "checklists". CL5 checks and "In Apty 5.x this is called checklists." (see "C15 (U-7)" above) | `se-flow-phase3-4x` C14 walk / `-5x` C14 walk and "owner C15 … onboarding" |
| S-DAPTY (the widget's Ask Dapty chat) | doesn't exist in this version: the 4.x player has no AI chat in the widget (`git grep -i -E "dapty\|chatbot\|assistant\|genai\|llm\|openai" bbb4cbc5 -- player3.0/src` matches only `getAttachedAptyElements`, `aptyElementsToBeFocused` and `componentWillMount`). `notInVersion` with no close feature, card "The widget's Ask Dapty chat in Apty 4.x" (owner P4-Q2). The Agent's own Ask Dapty KB lookup still runs beside every 4.x case | full: the Ask Dapty check (DAP) and UH5-C-20; the AI chat route `widget/OpenedWidget.tsx:49` (`features.aiAssistant`), chat storage `widget/ai-chat/widget-chat-storage.service.ts:26-31` | `se-flow-phase3-4x` "owner C15 … the widget's Ask Dapty chat: not in 4.x" / `-5x` C14 walk |
| S-LOGS | partial: the 4.x player logs only in development builds (`shared/helpers/letzconsole.ts:1-5`, `main.bootstrap.ts:247-249`), so a clean console proves nothing; the case says so (LD4-D-15, load-4x) | full (with the debug-level caveat shown): start-up failures are logged with `logger.debug` (`define-widget-content-script.tsx:74-84`), which the logs pack doesn't read (it reads errors only, `logs-and-errors.ts:145`); the S-LOGS case shows LD5-W5-06 "Start-up errors are logged only at debug level, so a clean console doesn't prove the widget started" (`unknown`, `logs-5x.ts`, owner P4-Q1) | `se-flow-phase3-4x` / `-5x` C14 walk (both assert their row) |
| S-PAGE | full: the page check (Agent-only) and TH4 (`services/custom-theme.service.ts:27-37`) | full: the page check (Agent-only) and TH5 (`themes/themes.service.ts:28-39`) | `se-flow-phase3-4x` / `-5x` C14 walk |
| S-SCRIPT | full: SCR (`player3.0/window.var.js:15-53`) and AC4 activities (`activities.effects.ts:110-130`) | full: SCR (`packages/libs/shared/contracts/src/dap/application-script/application-script.schema.ts:65-74`), application scripts, user session | `se-flow-phase3-4x` / `-5x` C14 walk |
| S-SAVE | partial: favourites (UH4 U4-01..04, `user-identification.effects.ts:412-441, 467-475`). Not rows: a failed read that empties the preferences, after which the next save overwrites them (`user-identification.effects.ts:412-443`), and completed flows. Onboarding progress is under S-ONBOARD and accepted announcements under S-ANNOUNCE | full: UH5 C-2, C-3, C-4 (`user-tracking/user-tracking.service.ts:46-76`) and favourites | `se-flow-phase3-4x` / `-5x` C14 walk |
| S-REMIND | doesn't exist in this version: `git grep -i -E "remind\|nudge\|snooze" bbb4cbc5 -- player3.0/src` gives 0 lines. `notInVersion`, close features NOT VERIFIED (owner C15-R1) | full: UH5-C-11, `tool-items/reminder/reminder-scheduler.service.ts:35-70` | `se-flow-phase3-4x` "owner C15 … reminder" / `-5x` C14 walk |
| S-LINK | full: AN4 and KC4 links (`main.bootstrap.ts:227-229`); a workflow link runs S-LAUNCH with S-LINK (`router.test.ts:596-599`) | full: AN5 and KC5 links, `cdn/cdn.service.ts:90-104`; workflow links as 4.x | `se-flow-phase3-4x` / `-5x` C14 walk |

No cell is blank. The three "doesn't exist" and the two renamed answers are
in `VERSION_NAMES` (agent-core `coverage/version-names.ts`), each with its
evidence lines. The name mappings and the kind question (owner 3b) are in
"C15 (U-7)" above.

**Version handling.**
- The version is the intake's (given, from the message, pinned, or from the
  page's files). The intake card asks for it only when it is unknown: when
  the page can't be read, or runs both players, and the IDs' shape doesn't
  settle it (unit `case-run/intake.test.ts` "asks for the tenant and
  environment, and the version…", "takes the version from the IDs' shape…",
  "asks for the version when the page runs both players"). In every walk
  the page gives the version and no version is asked.
- A page's case runs only its version's groups (`case-4x.ts` `GROUPS_4X` vs
  the 5.x groups).
- The version shows on the result (the card's source line "From a check ·
  <version>", the copy's `Case: … · Apty <version>`, `support-copy.ts:75`;
  for a pack that sets no version, such as logs or page, the source line
  takes the case's version, P4-Q1 below)
  and on the kept checklist (its Context row "Apty <version>", kept as that
  after a reload, `conversation-storage.ts` `storedLabel`, owner C9-1).

**The parity E2E (`se-flow-kit.mjs`).**
- `versionParity`, the `parity` step of every `walkCase`, and the C15 renamed
  tests. No row ID may start with the other version or carry the other
  version's rule family (`[A-Z]+4`, `C4X`, `W4X` vs `[A-Z]+5`). At least one
  row must be the page's version. The kept checklist must contain "Apty
  <version>" and the source line must equal "From a check · <version>".
- `widgetParity`, the `parity` step of `walkWidget`: the same version
  checks, and no "Rule <id>" in the card from the other version's families.
- The `notInVersion` answers have their own tests: "owner C15" in
  `se-flow-phase3-4x` (reminder, the widget's Ask Dapty chat) and the
  renamed tests (4.x checklist, 5.x onboarding).

**Proof and runs (push 4 build, each file whole).** By mutation, with each
parity step given the other version, the 4.x widget and Phase 1 walks fail
0/5: the widget at "no version on the kept checklist", the cases at "4.x
rows on a 5.x page". The 4.x Ask Dapty test fails on the `d43c0523` build
(no "Ask Dapty in Apty 4.x" card) and passes after. Whole files:
`se-flow-4x` 39/39, `se-flow-5x` 32/32, `se-flow-phase2-4x` 11/11,
`se-flow-phase2-5x` 14/14 (13/14 before the isolation fix in §6),
`se-flow-phase3-4x` 45/45, `se-flow-phase3-5x` 41/41, `replay-4x` 4/4,
`four-x-evidence` 2/2. On the `d43c0523` build, for the shared
`case-replay.ts` (owner, push 3e review): `se-flow-5x` 32/32,
`se-flow-phase3-5x` 41/41.

### Owner B8: the ST5 rows against the released player

**Branches.** `rc-5.2.4` (`797f25945`) contains the pin `3f3adba` and
`a2d73e67`. `rc-5.2.1` to `rc-5.2.3` contain neither. No `rc-*` branch
contains `bc82576a` (W5-51's watched commit). A `checkRanges` run of the
audit against `origin/rc-5.2.4` matches every tracked apty-dap range,
including the `a2d73e67` ones.

| Row (rule) | `a2d73e67` range | Released (`rc-5.2.4`) vs the pin | Result |
|---|---|---|---|
| W5-46 (ST5-03) | `flow-step.mapper.ts:47-50` | **Differs.** 5.2.4 waits the app's `workflowWaitTime` seconds for a required step's element, or 8 s when unset (`application.mapper.ts:54`, `constants/workflow.ts:5`@3f3adba). The pin waits `WORKFLOW_STEP_TIMEOUT_MS` = 5 s (`flow-step.mapper.ts:48`, `workflow-step.ts:59`@3f3adba); `rc-5.2.3` has the same line 48. An optional step's `optionalTimeOut` is unchanged | **Gated:** `STEP_WAIT_TIME_FROM = "5.2.4"`. A known player release gives its own wait; an unknown release with a wait other than 5 s names both ("X s on players from 5.2.4, 5 s on older ones"). The C-18 / focus-lock wording names 5.2.4 in place of the commit |
| W5-48 (ST5-W5-48) | `flow-step.mapper.ts:171`, `AttachedStep.tsx:72-115` | Same behaviour; the lines moved | Unchanged |
| W5-51 (ST5-06) | none (`bc82576a` watched) | Released = pin: 5 tries | Unchanged; the drift guard still fails when an `rc-*` branch holds `bc82576a` |
| W5-63 (ST5-W5-63) | `flow-step.mapper.ts:65-71` | Same behaviour; the lines moved | Unchanged |

**Development drift.** `audit:apty-drift` against `development`
(`1461e1022`) reports 70 changed ranges. They are unreleased (no `rc-*`
branch holds them), so no row changes for them; each will be
re-checked when a release branch takes them.

Fail-then-pass: on the pre-B8 `step-play-5x.ts` (a fixed 5 s wait), 2 of
the 13 step-play tests fail (the migrated "required" case and the new
release table); with the gate, 13/13. Diagnosis tests
1304/1304, `browser-runtime` 2355, `ui` 553, `se-flow-5x` 26/26.

### Owner C9 (U-1): the checklist stays

**What changed.**

- The completed `run_diagnosis` result carries `checklist`: every row the
  checks streamed (context, each file read, each group's rows), settled,
  without evidence, masked by `applyResultPrivacy` as the result card is
  (`keptChecklist`, `case-run/rows.ts`). Ask Dapty's row settles after the
  result, so the `after` patch sends the checklist again with it. The
  model still reads only the transcript; the old "no row in the final"
  assertion now checks the transcript (§6).
- The panel shows it above the result card (`CaseChecklist`,
  `@apty/ui`): "Checked N areas: x ✓, y ✗, z ?", then one `<details>` per
  area, open by default and collapsible, each row with its status. An
  area is ✗ when any row is, "?" when a row is undecided or still running,
  ✓ otherwise (an info row counts as checked; `rowAreas`, agent-core).
- Re-check: the new result's checklist marks the rows whose status changed
  ("Changed", from `caseRun.changed`).
- Copy for support adds the checklist under its areas
  (`checklistSupportText`), cleaned as the rest of the copy.
- Reopening the conversation (owner U-1 within D-2): the stored result
  keeps the checklist beside the "Not kept" note. **Decision C9-1:** the
  stored rows hold no text the case read. The D-2 E2E caught segment,
  environment and item names in rule rows' labels and item IDs in row
  IDs, which no text cleaning can find reliably. So a stored rule row is
  named "Rule <ruleId>", the context row "Apty <version>", a file row by
  its file name with IDs cleaned (`supportClean`), Ask Dapty's row keeps
  its fixed text, any other row reads "Not kept". Every row keeps its area
  and status, so the summary and the areas reopen unchanged; the full text
  stays in memory for the open case. Question 1 below asks whether full
  text may be stored instead.

**Fail-then-pass.**

| Test | Before | After |
|---|---|---|
| agent-core `rows.test.ts` "rowAreas" (2) | `rowAreas is not a function` | pass |
| ui `case-checklist.test.tsx` (3) | module missing | pass |
| browser-runtime `rows.test.ts` "keptChecklist", `support-copy.test.ts` (checklist) | fail (2) | pass |
| browser-runtime `responder.test.ts` (streamed answer) | no `checklist` on the result | pass |
| browser-runtime `conversation-storage.test.ts` (kept rows) | `{"notKept":true}` only | pass |
| extension `check-result-card.test.tsx` (4) | no checklist, no copy section | pass |
| E2E `se-flow-5x` "owner U-1" (old build) | "timed out waiting for every live checklist row kept above the result" | pass |
| E2E `se-flow-5x` D-2 "keeps none of it…" | with full rows stored: "Sales team is not stored" (`idb.apty-conversations-db.conversations`) | pass with the content-free rows |

The kit asserts, for every case, that each row the live checklist showed
is in the kept checklist above the result. `se-flow-5x` 27/27,
`se-flow-4x` 27/27, each with a new case: the checklist is grouped with
its summary, and after a panel reload and reopening the chat the summary
and every row's area and status are the same. The other suites that run
cases: `ask-dapty` 10/10, `rule-demotion` 2/2, `se-flow-a11y-5x` 3/3 (after
the A6 migration in §6), `se-flow-phase2-4x` 8/8, `se-flow-phase2-5x` 9/9,
`se-flow-phase3-4x` 21/21, `se-flow-phase3-5x` 21/21. B7's 500 ms check
failed once, at 530 ms, while the unit suites ran on the same machine; run
alone, the suite passes.

### Owner C10 (U-2): built-in Ask Dapty only

**What changed.**

- `BUILT_IN_ASK_DAPTY` (agent-core `config/org-policy.ts`) is the only
  Ask Dapty source. `askDaptyPolicy(state)` returns it for no policy and
  for any valid policy, and `null` for an invalid one (fail closed: an
  invalid policy calls nothing, as before).
- Removed from the policy: the `askDapty` and `askDaptyWhen` keys, their
  parser, `askDaptySource`, `askDaptyWhen` and their types. **Decision
  C10-1:** a policy that still sets either key is invalid, with the
  message "`<key>` was removed: Ask Dapty always asks Apty's built-in KB",
  rather than ignored. Every unknown key already fails closed; the named
  message tells the admin why their policy stopped applying.
- Removed with `askDaptyWhen`: the "nothing found" mode in the Ask Dapty
  question (`ask-dapty/case.ts`) and in the responder. Ask Dapty is asked
  in parallel with the checks, always (D-DAPTY-WHEN).
- Removed from the UI: the Options "Ask Dapty source" panel
  (`AskDaptyStatusPanel`) and its `askDaptyStatus` copy.
- Removed from `managed-schema.json`: both keys (edited as text, so the
  rest of the file is byte-identical).
- The E2E build's fake KB: the E2E suites still point Ask Dapty at a local
  fake. It moved from the policy to the E2E-only seam (`askDaptyKb`,
  chrome.storage.local `apty-e2e-ask-dapty`), read only where
  `VITE_APTY_E2E_POLICY_SEAM=1`. `check-dist-policy.mjs` now also fails a
  production build that holds that key; the build passed it.
- `live-ask-dapty.mjs` always asks the built-in KB.
- Docs: ORG_POLICY (the keys are listed as removed), PRIVACY, release,
  STATUS, the store listing, se-flow-architecture and se-flow-design.

The rest of the org-policy mechanism is unchanged: content hosts,
`aptyClientRecord`, Model A, redaction, the deny list and fail-closed
parsing.

**Fail-then-pass.**

| Test | Before | After |
|---|---|---|
| agent-core `org-policy.test.ts` "Ask Dapty: the built-in KB only (owner U-2)" | 3 fail (the keys parse; no `askDaptyPolicy`) | 71/71 |
| browser-runtime `runtime/org-policy.test.ts` (`askDaptyKbOf`) | 2 fail (not a function) | pass |
| browser-runtime `responder.test.ts` | 23 fail on the old mock (`askDapty` now makes its policy invalid, so no case runs) | 66/66 |
| extension `services/org-policy.test.ts` (the seam's fake KB; production ignores local) | 1 fail | 4/4 |
| extension `apty-sections.test.tsx` | 4 fail on the old panel (it imports the removed `askDaptySource`) | 4/4 |
| E2E `ask-dapty` (old build, fake KB in the seam) | 2 pass, 7 fail | 9/9 |
| E2E `ask-ai` | (same build) | 4/4 |

### Owner C11 (U-3): the local KB pack system removed

**What was removed, and what each fed.** Ask Dapty is the only KB.

| Removed | What it fed |
|---|---|
| agent-core `kb/pack`, `pack-signature`, `trusted-keys`, `pack-sync`, `index-set`, `search`, `synonyms`, `self-check`, `learning`, `egress`, `decision` | The pack format, its signature and trust keys, delivery, the search index, synonyms, the pack self-check, the wrong-card learning loop, the KB egress decision with packs, and the KB outcome on each turn |
| browser-runtime `kb/*` (index, matches, pack sync, self-check, trust), `storage/kb-store`, `runtime/kb-egress`, `tools/kb` (`search_kb`), `apty/diagnosis/check-cards`, `card-layers` | Pack storage (IndexedDB `apty-kb-db`), the KB matches card, `search_kb`, the outbound filter that withheld a `search_kb` result's card text, and the pack layers shown under a check's cause |
| extension `services/kb-pack`, `kb-pack-sync`, `kb-cards`, `kb-egress-log`; background `kb-pack-sync` | Pack import and the `kb-pack-sync` alarm; the KB-cards fallback after Ask Dapty; the KB egress record (`apty-kb-egress-db`) |
| extension investigation `kb-matches-card`, `kb-card-excerpt`, `no-cause-card-layers`, `kb-layer-switcher`, `kb-choices`, `kb-closest-suggestions`, `kb-unknown-setting`, `kb-version-chip`, `kb-version-question`, `kb-egress-note` | The "KB cards that match" card, the pack text under a cause or a no-cause verdict, the layer tabs, the "start here" choices, the closest cards, the unknown-setting card, the KB version chips and question, and the egress note |
| extension cases `wrong-card-button`, `helped-button`, `card-picker`, `card-mark-context` | Wrong card / Helpful marks and the right-card picker (fed kb:eval and the synonym proposals) |
| extension connections `pack-freshness*`, `use-pack-freshness`; the header's pack icon and update banner | Pack freshness |
| ui `settings/knowledge-base-card`, `kb-egress-record`, `lib/kb-sync-outcome`, `lib/kb-citations` | Options → Settings → Knowledge base (import, remove, self-check); the egress record; the sync outcome text; kb:// citation links on model turns |
| First-run's `kb-4.x` / `kb-5.x` rows; Preflight's "Knowledge base" and "KB delivery" checks; Feedback's questions and synonyms exports, the Include box and the wrong-card measures; the system prompt's KB section; the `kb` keyword group in tool relevance | Pack readiness and pack-fed exports |
| Org policy keys `trustedPackKeys`, `revokedPackKeyIds`, `allowUnsignedPacks`, `maxPackAgeDays`, `kbPackSources`, `kbPackCheckHours`, `allowManualPackImport`, `kbToMcp`, `auditRetentionDays` (and from `managed-schema.json`) | Pack trust, delivery, age, manual import, KB text to MCP, the egress record's retention |
| `askAiPrompt`'s `cards` input and the prompt's kb:// citation form | Pack cards to Ask AI anyway (no caller passed them) |
| tooling `scripts/kb/*` (builder, kb:eval, demo pack and its signing key, keygen, feedback merge, leak check, publish gate, pipeline), workflows `kb-packs.yml`, `kb-pack-health.yml`; 16 E2E suites, `kb-fixture.mjs`, `fixtures/kb-answers.mjs` | Building, signing, evaluating and publishing packs, and testing them |
| docs `development/kb-rag.md`, `release/KB_PACK_DELIVERY.md` | The pack design and delivery runbook |
| 204 en/zh keys | The removed UI's copy |

Nothing other than the pack system is lost, so no question was needed
before removing it. Kept: the term analysis (`text/terms`, `text/stem`,
moved from `kb/`), used by how-to detection and the ungrounded-phrase
marks; `apty/file-version`; canonical JSON; the check rules' KB card
links (Confluence, by page ID); `audit:kb-pack` (a pack file still holds
KB text; the demo key's exemption went with the key); the "kb" route and
chip, so a chat saved before U-3 still shows its source.

**The Agent with no pack** behaves as it did before with none loaded: the
no-card instruction on product questions, how-to detection, the "not
from KB" label and the ungrounded-phrase marks on model turns, and Ask AI
anyway when Ask Dapty gives up, errors or is not set up and the case found
nothing. At start-up the background deletes the leftovers (C11-3).

**Found by the E2E (C11-1 corrected).** The first C11-1 said Ask AI anyway
may send Ask Dapty's answer under `kbToModel: "approved"`. The new E2E
case failed: Ask Dapty's guidance exists only for `kb_answer` and
`web_or_unknown` (`ask-dapty/rows.ts` `askDaptyGuidance`), while Ask AI
anyway is offered only after `gave_up`, `error` or `not_set_up`
(agent-core `answer/chain.ts` `OFFER_AFTER`), and guidance never enters
the chat's transcript (`responder.ts`, "Guidance is for the SE only").
So no current path sends Ask Dapty's text to a model, whatever the
policy; the case now asserts that, and the Preflight line and the
schema's description say so. A question in §7.

**Fail-then-pass** (the new tests run on `90b4129f`, the commit before
C11, in a worktree):

| Package | New or changed tests on the old code | After |
|---|---|---|
| agent-core (`org-policy`, `destination`) | 11 fail: the nine removed keys parse; the egress decision needs packs | 924/924 |
| agent-core (`answer`, the kb:// citation form) | 1 fail | (in 924) |
| browser-runtime (`tool-relevance`, `responder`) | 5 fail: `search_kb` offered; a KB search on the model route; card state after Ask Dapty | 3291/3291 |
| ui (`constants`, `turn-decision`) | 4 fail: the KB prompt section; pack and KB lines in Why this answer | 503/503 |
| extension (`check-result-card`, `turn-action-row`, `first-run`, `removed-kb-packs`) | 8 fail, and `removed-kb-packs` cannot load (no module) | 773/773 |
| tooling `check-no-kb-pack` | 1 fail (the demo key passes) | 18/18 |
| tooling `policy` | 2 fail (the old fixtures) | 11/11 |
| E2E (16 migrated or new files, after the change) | First run 86/91: 5 failed on tests still written for the packs (ask-ai's approved-policy case, which showed C11-1 has no current effect; chat-scroll 320 light and dark, the KB answer's ⋯ menu; first-run, the AI row once the card had gone; turn-decision, chips that a model turn has not shown since K29 D5). Each fixed, rows in §6 | Re-run of those five files 15/15; chat-scroll 400 and 480 4/4 |

### D: the final run (CONTINUE step 9, 2026-12-07)

**The full E2E** (`npm run build`, then all 86 files with
`--test-timeout=1800000 --test-concurrency=1`, `SE_FLOW_BUDGETS` and
`SE_FLOW_WALK`). The Phase 3 walk files need the longer timeout;
`npm run test:e2e` uses 180 000 ms.

- **Run 1 (`f18b1b43` build), stopped by a container restart after 40
  top-level suites:** 144 pass, **1 fail**. `dapty-cdn` "exports the evidence bundle
  from the card…": "the bundle holds 0f000000-…". Since owner U-1 the
  result keeps the case's checklist, and its Context row reads
  "Apty 5.x, tenant <id>". The Ask Dapty evidence bundle exported the
  whole result. Fixed in `306bcf34`, fail-then-pass (§6).
- **Run 2 (`306bcf34` build):** files 1–76 in glob order, then a container
  restart during file 77. Files 77–86 ran again whole on the same build
  (`se-flow-phase3-4x` from its start; its partial budget and walk lines
  were dropped). **496 tests: 496 pass, 0 fail, 0 skipped, 0 cancelled**
  (376 in files 1–76, 120 in files 77–86; 146 suites). Part 2 took 19 min.
- Whole-file counts: `se-flow-4x` 39/39, `se-flow-5x` 32/32,
  `se-flow-phase2-4x` 11/11, `se-flow-phase2-5x` 14/14,
  `se-flow-phase3-4x` 45/45, `se-flow-phase3-5x` 41/41,
  `se-flow-a11y-5x` 3/3, `replay-4x` 4/4, `four-x-evidence` 2/2,
  `dapty-cdn` 5/5, `rule-demotion` 2/2.

**Budgets** (`report:se-flow-budgets`, 178 cases measured; Phase 4 step 9
measured 108):

| Version | Suite | Cases | Requests | Most KB | Largest file KB | Most at once | Slowest first row ms | Slowest result ms | Cases with a marked issue |
| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 4.x | se-flow-4x | 37 | 15–21 | 3.1 | 0.6 | 1 | 2307 | 2600 | 36 |
| 4.x | se-flow-phase2-4x | 10 | 14–17 | 3.4 | 0.7 | 2 | 160 | 454 | 8 |
| 4.x | se-flow-phase3-4x | 43 | 3–19 | 4983.2 * | 4980.6 * | 1 | 6545 | 6961 | 33 |
| 5.x | se-flow-5x | 32 | 7–16 | 25.8 | 10.3 | 1 | 2428 | 2791 | 13 |
| 5.x | se-flow-a11y-5x | 1 | 9 | 9.9 | 3.0 | 1 | 81 | 372 | 1 |
| 5.x | se-flow-phase2-5x | 13 | 9–14 | 23.9 | 10.3 | 1 | 111 | 531 | 9 |
| 5.x | se-flow-phase3-5x | 40 | 2–16 | 4990.1 * | 4981.2 * | 1 | 6389 | 6735 | 18 |
|  | rule-demotion | 2 | 10–13 | 21.5 | 10.3 | 1 | 119 | 536 | 1 |

\* The oversized-file edge case below. Without it, the largest file in any case is 10.3 KB and the most read in a case 25.8 KB.

`report:se-flow-budgets` exits 1 on two cases: "an announcement.json over
the 5 MB limit is not read, and says so", on 4.x and 5.x (C14's oversized
file, 5 100 000 characters of padding). The kit records the size the test
server offers (`Buffer.byteLength(body)`), not what the Agent reads. The
Agent stops at the limit, on a Content-Length over 5 000 000 bytes or once
its count passes it (`replay/content-source.ts:218-242`). The case asserts
that refusal ("The file is over 5000000 bytes, the limit for one file").
Without these two, the largest file is 10.3 KB and every case is within
§3.2: at most 21 requests and 2 reads at once. The slowest first rows,
about 6.5 s, are Phase 3 cases whose time includes the intake and the
SE's answer to it (limit 20 s).

**`npm run preflight`**: exit 0 in 7 minutes at `306bcf34` (format,
lint, typecheck including the MCP bridge, tests, coverage): agent-core
935, debug-contract 151, dom-snapshot 468, browser-runtime 3489, ui 509,
extension 783, mcp-bridge 72, scripts 212: **6619 tests, 0 fail**. The
coverage step runs the mcp-bridge suite again: 72/72. Phase 4 had about
7000; owner U-3 removed the local KB pack system and its tests.

**`npm run audit:apty-coverage`**: 336 conditions; every hashed range
matches the checkouts; 334/336 have rule IDs (C-23, C-24 `noRow`).

**After the owner's review of D (2026-12-07).** The owner reproduced a
leak D missed: Copy for support on a 4.x case held the tenant key (§4,
"Owner review of D"). Fixed in `e2cbdc63` with P4-Q3 in `704a5aaf`, then
three test-tool fixes (`e200a7d3`, `c2039590`, `3363c990`, §6). The
affected files, each run whole on the build of `e2cbdc63` + `704a5aaf`:

| File | Before (the `306bcf34` build, new assertions) | After |
| --- | --- | --- |
| `se-flow-4x` | walk 0/4: "the copy holds IDs" | 39/39 |
| `se-flow-5x` | walk 4/4 (UUIDs were removed by shape) | 32/32 |
| `se-flow-phase2-4x` | not run | 11/11 |
| `se-flow-phase2-5x` | not run | 14/14 |
| `se-flow-phase3-4x` | P4-Q3 0/2 (no ⋯ on the card) | 45/45 |
| `se-flow-phase3-5x` | not run | 41/41 |
| `dapty-cdn` | not run | 5/5 |

187 tests, 187 pass. The walk table is unchanged: every cell ✓. The
copy step now also proves the exact synthetic tenant, application,
environment and user IDs are absent, and the reopen step scans every
store the extension keeps for them, on 4.x and 5.x. The preflight ran in
the pre-push hook of this push (see the REPORT).
`npm run audit:apty-coverage`: 336 conditions, every hashed range
matches, 334/336 with rule IDs (no Apty range changed).

#### Final hand-test script (D, 2026-12-07, case 29 added after the owner's review; replaces the Phase 4 step 9 script)

Synthetic names: map each to a real page and item of a test tenant (the
owner runs this; nothing here is a customer name). Keep DevTools' Network
tab open on the page for every case and check, each time:

- no POST, PUT or DELETE to the content host; the only POST is Ask Dapty
  to the built-in ai-service;
- a user file (`users/…json`) is read with one GET, only in cases that
  need it (6, 16, 17);
- no value from the page's `sessionStorage` shows on the card.

On every case that runs checks, check, without being told:

- **Persistent checklist:** the checklist that appears while the checks
  run stays in the chat after the result; its Context row reads
  "Apty <version>" and its summary "Checked N areas: x ✓, y ✗, z ?"
  ("1 area" for one).
- **Parity:** every row is the page's version (no `…4`, `C4X`, `W4X` rule
  on a 5.x page, no `…5` on a 4.x page); the card's source line reads
  "From a check · <version>".
- **Ask Dapty (the Agent's own KB lookup):** a row "Ask Dapty asked"
  beside the checks, on 4.x as on 5.x.
- **English only:** every Agent text is English, whatever the page's or
  browser's language.

| # | Symptom | Version | Set-up | Type | Should see |
|---|---|---|---|---|---|
| 1 | S-WIDGET | 5.x | An application that hides the widget on this page | `the Apty widget is not appearing on this page` | "Why the widget may not be visible", "Cause found"; no Ask Dapty, no Ask AI anyway, no Re-check button |
| 2 | S-LIST | 4.x | A flow absent from flow.json, publishing on | `My workflow 'Take a tour' is not visible in the widget` | Title "Why “Take a tour” may not be visible"; only 4.x rows |
| 3 | S-AUTO | 5.x | A workflow with an auto-trigger rule, user ID on the page | `workflow 'Create a lead' doesn't start automatically` | Title "Why “Create a lead” may not start by itself"; the rule's inputs decided |
| 4 | S-LAUNCH | 4.x | A page without the start step's element | `the 'Take a tour' workflow doesn't open when I click it` | The start step's element row ✗ |
| 5 | S-STEP | 5.x | A workflow whose step 1 element is missing | `workflow 'Take a tour' step 1 is stuck` | Title "Why “Take a tour” may be stuck or end early" |
| 6 | Automatic 4.x user | 4.x | A 4.x page with `letznavId` (the player's own ID in `localStorage`) | `workflow 'Create a lead' doesn't stay in saved workflows` (S-SAVE) | No question for the user ID; the U4 rows; one GET of the user file |
| 7 | S-TOOLTIP | 5.x | A page without the tooltip's element | `My tooltip 'Lead source help' isn't showing` | The element row ✗ "matches nothing on this page"; on the page that holds it, not a cause |
| 8 | S-LAUNCHER | 4.x | A page without the launcher's XPath element | `the 'Start lead tour' launcher is not visible` | The 4.x element row ✗ |
| 9 | S-VALIDATION | 5.x | The validation's regex saved invalid | `the 'Email format' validation is not firing` | "not a valid regular expression" ✗ |
| 10 | S-ANNOUNCE | 5.x | Click "Later" on the announcement, stay in the tab | `the announcement 'Quarter close reminder' isn't showing` | An Issue "Later in this tab" (A5-04); in a new tab, none |
| 11 | S-CHECKLIST on 4.x | 4.x | An onboarding task not deployed | `the checklist 'Getting started' isn't showing` | "In Apty 4.x this is called onboarding."; the ON4 rows, in the card and in Copy for support |
| 12 | S-ONBOARD on 5.x | 5.x | A checklist whose second item's workflow is unpublished | `the onboarding 'Getting started' doesn't show` | "In Apty 5.x this is called checklists."; "1 of 2" items can show (W5-72) |
| 13 | S-KC | 4.x | A knowledge content item hidden from the widget | `the knowledge content 'Expense policy' isn't showing` | An Issue: hidden from the widget (K4-04) |
| 14 | S-LOCALE | 5.x | The workflow has no German text | `the workflow 'Create a lead' shows in English instead of German` | G5-14 ✗ with the fallback language |
| 15 | S-LINK | 4.x | An announcement with no external ID | `the Apty link to the announcement 'Quarter close' doesn't open` | An Issue: the link needs its external ID (A4-01) |
| 16 | S-SAVE | 5.x | A workflow set to show every time, user ID given | `the workflow 'Create a lead' doesn't stay in saved workflows` | A possible cause (C-3) with no mark; one GET of the user file |
| 17 | S-REMIND | 5.x | The reminder's workflow already completed, user ID given | `the reminder for 'Create a lead' never showed` | An Issue (C-11) with its mark |
| 18 | S-REMIND on 4.x | 4.x | Any | `the reminder for 'Create a lead' never showed` | A "Not in Apty 4.x" card; no checklist, no request to the content host, no model call; ⋯ has Copy answer alone, which copies the title and the sentence |
| 19 | The widget's chat on 4.x | 4.x | Any | `Ask Dapty in the widget is not answering my users` | Card "The widget's Ask Dapty chat in Apty 4.x": "The released 4.x player has no AI chat in the widget (5.x has it: OpenedWidget.tsx:49), so no check ran."; nowhere "no Ask Dapty"; no checklist, no model call; ⋯ has Copy answer alone, no source line |
| 20 | S-DAPTY | 5.x | Any | `Dapty is not answering my user` | "Ask Dapty chat check"; no model request until the SE asks |
| 21 | KB feedback | 4.x, then 5.x | After case 2 (or 3) shows its Ask Dapty answer | `Ask Dapty's answer above was wrong` | Not the widget-chat check (no "Ask Dapty chat check") and no "The widget's Ask Dapty chat in Apty 4.x" card |
| 22 | S-LOGS | 5.x | Any | `any errors in the console?` | "Errors and logs"; the row "Start-up errors are logged only at debug level, so a clean console doesn't prove the widget started" (?) |
| 23 | S-LOGS / S-SCRIPT | 4.x | Activities off; Custom user ID key, Extension mode | `our custom script is not running on the page` | "Errors and logs"; the AC4-D-36 and SCR-11 rows; "A clean console proves nothing for the 4.x player" on `any errors in the console?` |
| 24 | S-PAGE | 4.x | Any | `I can't select any elements in Studio` | "Element selection on this page"; source line "From a check · 4.x" |
| 25 | Re-check | 5.x | Case 9; fix the regex and publish | Re-check | A fresh read, no second intake; the row flips to ✓ |
| 26 | Reopen | either | Case 3; reload the panel, open the chat from the list | — | The same summary and rows, generic labels, no item, segment or environment name stored |
| 27 | Copy for support | either | Case 2 | ⋯ → Copy answer | `Case: <status> · Apty <version>`; the checklist's Context row reads "Apty <version>"; no URL but `kb://`, no UUID, no tenant, application or user ID |
| 28 | 320 px and keyboard | 5.x | Panel 320 px wide; an 80-character item name | Case 7 by keyboard alone | Every control named and reachable; nothing past the card's edge; nothing scrolls sideways |
| 29 | 4.x: Copy for support | 4.x | Case 2, on a tenant whose key is visible in DevTools (`tenantKey` in the player's inject script) | ⋯ → Copy answer, then paste into a text editor | No tenant key anywhere in the pasted text (search for it); the Context row reads "Apty 4.x"; no application or user ID either (IDs under 3 characters, such as a 4.x environment "1", stay unless scoped: `env-[id]`) |

### The live-case fix (A–D)

Each new test was run against the source before its fix (`git show HEAD:<path>` into the tree, then restored):

- A: `named-item.test.ts` (26, new file), `responder.test.ts` "the item named in the published content…" (14 of 16 fail on the old source), `router.test.ts` "wording the live cases used" (7 of 8 fail).
- A2: `lookup.test.ts` "lookups for every kind of item, 4.x and 5.x" (12 of 12 fail).
- B: `tool-relevance.test.ts` "an Apty question gets the tools…" (7) and `apty.test.ts` "Widget and Client diagnostics with no bridge" (2): 8 fail on the old source.
- C: `content-source.test.ts` fetchFile: the 2 MB rich-text tooltip.json (with a secret in another field, still redacted), one 150 000-character value, the crossing body: 3 of 3 fail.
- D: `loader.test.ts` (2), `content-not-visible.test.ts` (1), `case-4x.test.ts` (1): 4 of 4 fail.
- The E2E-found fixes (`responder.test.ts`): "Re-check keeps the name and reads each file fresh once" fails on the old responder on 4.x (the 5.x staleness needs the real replay cache: the E2E VD5 Re-check flip is its proof); "a request's kind is chosen from the words…" (5.x) and "Run checks reads no file before its intake…" (4.x, 5.x) fail on the old responder.

### Pilot readiness (PR 139 last round)

Each new unit test was run on the source before its fix; each new E2E on a build of `eb455a4` (worktree, `npm run build`):

- 2 and 8 (`responder.test.ts`): the routing matrix held 140 of 168 rows (28 failed); with the item-2 `it.each` (5 kinds × 2 versions × 4 phrasings = 40), the two-kinds case and the decided 5.x case, 71 tests failed. The 5 how-to negatives passed before and after (guards).
- 3 (`responder.test.ts`): 8 failed (ask-first order, 4.x and 5.x, both messages; the no-subject case). "Ask-first off" passed before (guard).
- 4 (`send-gate.test.ts`, `combine-responders.test.ts`, `check-result-card.test.tsx`): 9 failed; the 5 negatives passed before (guards).
- 5 (`investigation-turn-end.test.tsx`): failed before. `5083e94`: `investigation-summary-bar.test.tsx` "sums up…" (chat idle, "Analyzing", its original setup restored) fails on `7a0a039` (1 failed / 5 passed) and passes after; the E2E `a11y-investigation` dark and light failed on `f111745` ("Ended with the answer · 1 of 8 steps") and pass on `5083e94`.
- 6a (`responder.test.ts`): failed before. 6b (`redaction-mode.test.ts`): the pass-2 case failed (52 withheld values counted for 51); the single-value case passed before and after (pass 2 runs only past 2 000 000 characters, so one value cannot show it; guard). 6c (`preflight.test.ts`): failed before (the key in the detail).
- E2E on the `eb455a4` build: `named-rules.e2e` 0/2; `intake.e2e` the 2 new cases 0/2, the 4 existing 4/4. The ask-first case's failure there is the read order: 9 content requests (`content-config.json`, `app-urls.json`, `workflow.json`, `tooltip.json`, `launcher.json`, `announcement.json`, `validation.json`, `checklist.json`, `knowledge-content.json`) before Run checks; after: none.

## 4. Owner decisions as answered

The 2026-12-04 answers are in `ALL-FEATURES.md` §5 (Q1 to Q6, branch,
Ask Dapty, Ask AI anyway). Phase 1's decisions (PHASE-1-REVIEW §4,
PHASE-1-COMPLETION §5) stand.

**2026-12-05, after REPORTs 14 to 21.** Every assertion change these
need is approved; each is recorded in §6 when made.

| # | Question | Answer |
|---|---|---|
| A1 | Unpublished file | The 5.x host answers `200` with `{"status":404,"message":"Not Found"}`, verified live on the KB tenant (2026-12-05). The bare 404 stays handled: 4.x is NOT VERIFIED |
| A2 | The 4.x page user | Read it automatically, as the 4.x player identifies the user (`user-identification.effects.ts`). Read only, never stored. Ask the SE only when it can't be read. A 4.x E2E case |
| A3 | D-41 `widgetSessionTracker` | A narrow redaction exception for that one key, for the local check only. Still redacted on every path to a model, Ask Dapty and Copy for support, with a test, as `screenToken` (Q2) |
| A4 | Ask Dapty timeout | Never re-POST once the server accepted the stream (2xx headers). The one-shot route only on a failure before that. After a timeout: "Ask Dapty didn't answer in time" and a Retry button the SE presses |
| A5 | `offscreen` | Not added. Decided |
| A6 | Re-check under ask-first | Skip the intake, reuse the confirmed IDs, still read fresh |
| U-1 | The checklist | Stays above the result after `run_diagnosis`, with a summary line, grouped by area, stored on the tool output (masked), updated by Re-check, in Copy for support. **C9-1:** stored without the text the case read (D-2): rule rows by rule ID, every row's area and status kept |
| U-2 | Ask Dapty source | Built-in only (`BUILT_IN_ASK_DAPTY`); the policy's `askDapty` / `askDaptyWhen` override is removed. **C10-1:** a policy that still sets either key is invalid, with a message naming the removal; the E2E fake KB lives only in the E2E build's seam |
| U-3 | The local KB pack system | Removed. Ask Dapty is the only KB; on its failure, the checks' result and Ask AI anyway. KB card links only where Ask Dapty supplies sources. **C11-1:** `kbToModel` stays a valid key: "approved" plus an allowed destination would let Ask Dapty's text go with Ask AI anyway, but no current path sends it (Ask AI runs only when Ask Dapty gave none), so it changes nothing today. **C11-2:** a policy that still sets a removed pack key (or `kbToMcp`, `auditRetentionDays`) is invalid, naming the removal. **C11-3:** at start-up the background deletes `apty-kb-db`, `apty-kb-egress-db`, the `kb-pack-sync` alarm and `apty_kb_packs_changed`. **C11-4:** a model turn explaining the checks above is not checked for ungrounded phrases (with no cards there is nothing to check it against, as before with no pack). The check rules' Confluence links stay (a question in §7) |
| U-4 | Unused UI | Removed when nothing reaches it; one question for UI reached only by a fallback |
| U-5 | The Agent's UI languages | English only; `zh` removed, the i18n framework kept. Apty widgets' S-LOCALE checks unchanged |
| U-6 | Flow walk | Every symptom on 4.x and 5.x, walked and fixed, recorded as a table |
| U-7 | Parity | A symptom × version table; wrong "5.x only" text fixed; S-SAVE on 4.x; `notInVersion` for version-only features; the version from the page, shown on the result |

**2026-12-06, the continuation prompt (`CONTINUE.md` §5).** Every
assertion change the items need is approved; each is recorded in §6.

| # | Question | Answer |
|---|---|---|
| C9-1 (new) | Stored checklist rows | Free of customer names (item, segment, environment, user), and not bare "Rule <id>": each row stores its rule's generic, name-free label, its area and its status. Supersedes the 2026-12-05 C9-1 |
| C11-1 (new) | `kbToModel` | Removed. A policy that sets it fails closed with "\"kbToModel\" was removed: Ask Dapty's text is never sent to a model". Supersedes the 2026-12-05 C11-1 |
| C11 links | The check rules' Confluence KB card links | Kept (`kbCardUrl` from the rule registry). Answers the §7 question |
| U-5 | The Agent's UI language | English only; the i18n framework stays, so a language is one file. Apty widgets' S-LOCALE checks unchanged. No document or prompt requires zh copy any more |
| Branch | | `phase1-4x` for all work; no PR |
| Ask AI anyway | Tools | Text only (D-ASKAI-TOOLS) |

**2026-12-06, the owner's review of `b4d37499..54b90bfa`.** A2, C9-1,
C11-1, B7, the C12 removals, C13 and C14 verified.

| # | Question | Answer |
|---|---|---|
| F1 | The Apty Client record UI (C12) | KEEP. The Connections page's Client card is hidden while `aptyClientRecord` is off, since its link goes to an Options section that is not rendered. **As done:** the card and Options read one policy view (`hooks/use-apty-policy.ts`); while it is off or not yet read, Open all connection settings goes to the Studio section |
| F2 | Get evidence (C12) | KEEP: the fallback when the Agent's own read fails, and the 4.x host is NOT VERIFIED (A1) |
| F3 | The HAR check page (C12) | KEEP |
| B7 follow-up | An older intake card mounted again during a later busy turn | Held only while this tool's message is the last assistant message and the chat is busy; otherwise disabled while busy. **As done:** "the last message is this card's assistant message", since every later turn adds its user message before going busy (`use-chat.ts` `runSendMessage`, `continueConversation`) and regenerate removes the card's message first; "last assistant message" alone would still read the moment after a press, before the next answer, as the card's own turn |
| C14 gap | The empty, huge and no-matching-environment cases | Add the 4.x cases (another content host and paths) in C15's E2E. **As done (push 3b):** "owner C14: edge cases, 4.x" in `se-flow-phase3-4x`. The no-match case already passed; the empty and the over-5 MB `announcement.json` did not: the 4.x case answered "Not covered" with only the player-load row, because `noData4x` looked at flow.json and app-urls.json alone. It now also checks the file holding the symptom's item (flow.json, tooltip.json, launcher.json, validation.json, announcement.json, knowledge-content.json, onboarding.json), as 5.x's content check does, and words every reason with `FILE_PROBLEMS` (the old 4.x text carried the failure code: "flow.json: unparsable"). An empty list stays the groups' finding; a file the case never asked for is no failure |
| C15 step 4 | Version-only features | 4.x "onboarding" and 5.x "checklists": cite whether they are one feature before any `notInVersion`; if they are, say "In Apty <version> this is called <name>" and run that version's checks; if not citable, `notInVersion` naming the closest feature as NOT VERIFIED, never a definite ✗. The same for 4.x S-REMIND. Name mappings go in the parity table **As done (push 2):** see "C15 (U-7): one feature, two names" |

**2026-12-06, the owner's review of `54b90bfa..52b1aa84`.** The B7
follow-up, F1, `version-names.ts` and the not-in-version card verified; the
citations checked at both pins.

| # | Question | Answer |
|---|---|---|
| C15-R1 | The 4.x reminder's close features | Two, in order: the workflow auto-trigger frequency (apty-assist:player3.0/src/components/app/rule-engine/rule-engine.effects.ts:286-300@bbb4cbc5, `checkFlowAutoTriggerFrequency`, `RuleFrequency.OnceADay` / `OnceAWeek`), then recurring announcements; each NOT VERIFIED; suggest the S-AUTO question for a workflow that keeps coming back. **As done:** `closest` is an ordered list with `suggest: "S-AUTO"`; the card lists both and offers "ask: “the workflow '<name>' keeps starting by itself”" |
| C15-R2 | Names must not override the item type | The mapping applies only when the SE is talking about the feature. **As done:** the three named cases already routed right (now tested, mutation-proven); the mirror case "the checklist 'Sales workflow basics'" ran the workflow check and is fixed: the router prefers a kind word outside quoted names (`kindIn`) |

**2026-12-06, the owner's review of `52b1aa84..40c5bff7`.** R1 and R2
(with the mirror-case fix) verified. One gap, fixed first in push 3b:

| # | Question | Answer |
|---|---|---|
| 3b | An unquoted name holding another kind word ("the Sales workflow basics checklist isn't showing" ran the workflow checks) | With no quoted item and two or more different kind words outside quotes, the kind is ambiguous: the intake card asks "Which kind of item is it?" with only the kinds found, before any item, user or content read; the answer runs that kind's route with the version mapping. One kind word, or the same one repeated, as before; quoted names keep C15-R2. **As done:** `kindChoicesIn` (router), `Intake.kindChoices` and the card's radio group; the chosen kind decides the symptoms (only that kind's tool symptom), the name (read before that kind's noun) and, on 4.x, checklist → onboarding + note |
| 3b-1 (my decision, owner rule: "if it now asks, decide with a citation from the symptom table") | "the tooltip on the workflow step" names a tooltip and a workflow | The workflow wins and nothing is asked, as before: the symptom table gives steps to workflows (S-STEP "Step stuck, broken, wrong element, ends early, wrong branch", IMPLEMENTATION-PROMPT.md:1046) while S-TOOLTIP is a tooltip item of its own ("Tooltip not visible", :1047), so "the workflow step" names the item and "tooltip" names what the step shows. Rule: "(work)flow step(s)" in the message → no question (`WORKFLOW_STEP`) |

**2026-12-06, the owner's review of `40c5bff7..7528f28e`.** `kindChoicesIn`,
3b-1, the 4.x no-data fix, the text fixes and the stale S-CHECKLIST fix
verified.

| # | Question | Answer |
|---|---|---|
| 3b-Q1 | A 4.x item name that matches nothing gives no row | YES: a not-found row for every 4.x item kind (onboarding, announcement, tooltip, launcher, validation, knowledge content), mirroring 5.x's "No {{kind}} named “{{name}}” is published in this environment." and the 4.x flow row; the same name matching the 4.x workflow check uses; definite only when the item's file was read OK, else the C14 no-data rule; cite each kind's 4.x file at `bbb4cbc5`; unit fail-then-pass per kind, 4.x E2E for onboarding ("Getting started" vs "New starter") and one other kind |
| 3b-Q2 | "Use the manual paste path for 4.x." | YES: remove `manual4x`; each use gets the row-specific next check, as 5.x does (A-6); where a 4.x check truly does not run, the next check says what is not checked and why, and offers Get evidence (4.x); remove the key from `responder.ts`, `types.ts` and `en.json`; fail-then-pass |
| 3b-F1 | Whole-file E2E | Run `se-flow-phase3-5x` and `se-flow-5x` whole (push 2 changed 5.x S-ONBOARD); per-file counts in every REPORT from now on |
| 3b-F2 | The S-SAVE notes | Into this doc as "C15 S-SAVE 4.x: research", citations only |
| 3b-F3 | The kind question, follow-up | Re-check reuses the chosen kind from the pinned case (no second question, no intake under ask-first); reopening shows the chosen kind's kept checklist and the version note; a new two-kind message in the same chat asks again. A 5.x E2E: choose Checklist → Re-check → no question |

**3b answers as done, 2026-12-06 (push 3c).** 3b-F1: `se-flow-phase3-5x`
40/40 and `se-flow-5x` 32/32 as whole files, on the push 3b build; no
stale 5.x case. 3b-F2: done in `c8dfc07f`. 3b-F3: the pin is
per chat and per question (`case-answer.ts` `chosenKindOf`), so a new
two-kind message asks again; the 5.x E2E is a guard (the 5.x card
already sends `checklist`), the 4.x one is the fail-then-pass. 3b-Q2:
`caseOnPage4x` and `evidence4x`. 3b-Q1: condition D-42, with one finding
the owner's rule did not foresee and the code decides: with publishing
off, a locale change reloads knowledge content and onboarding tasks from
the Assist server (`apty-assist:player3.0/src/components/Technical/resolver/resolver.effects.ts:185-203@bbb4cbc5`),
so for those two kinds the row is a candidate unless `publishingSystem`
was read and on. Tooltips, launchers, validations and announcements load
only from their CDN files (`resolver.effects.ts:122-126`).

**2026-12-06, the owner's review of `7528f28e..8f8226d2`.** Q1 (D-42, with
the KC and onboarding narrowing at `resolver.effects.ts:185-203`), Q2, 3b-F3,
the whole-file counts and the audit verified.

| # | Question | Answer |
|---|---|---|
| 3d-P | flow-4x took unread flags as publishing on; D-42 as unknown | Make both cautious: with the flags unread, every row whose meaning depends on `publishingSystem` is a candidate, saying "The feature flags could not be read, so whether the player uses flow.json or the Assist server isn't known." List every 4.x use; unit fail-then-pass and one 4.x E2E with feature-flag.json failing. Owner decision for any changed assertion: "never fabricate" (an unread flag isn't evidence) |

**3d-P as done, 2026-12-07.** One rule, `publishing-4x.ts` (`publishing4x`:
on / off / unknown, unknown for any status but ok; `openUnlessFlagsRead`:
✗ → candidate, ✓ → open, each with the sentence). The 4.x uses:
- `flow-4x.ts` (was `!flagsRead || flagOn`): F4-01 not found or empty
  flow.json, F4-03, F4-23 and the step rows, F4-76 → open.
- `content-not-visible-4x.ts`: C4X-01, C4X-02, C4X-06 → candidates, gate
  reason `flagsUnread4x`, next check `flagsUnread4x` (Get evidence). The
  publishing-off gate (`flowsFromServer4x`) unchanged.
- `item-gates-4x.ts` D-42: the unread reason is now the sentence.
- `onboarding-4x.ts` O4-02, O4-01; `kc-4x.ts` K4-03, D-31;
  `platform-4x.ts` D-31; `validation-4x.ts` V4-06 (was no row when unread):
  computed as with publishing on, then open.
- `locale-4x.ts` D-28 and `theme-rows.ts` D-40: said "publishing is off"
  when unread; now say it isn't known.
- Unchanged: `load-4x.ts` P4-10 (question below), G4-01 (runs only on a
  read file), `tooltip-4x.ts` and `launcher-4x.ts` (no flag read).

**3d (4.x S-SAVE, UH4) as done, 2026-12-07.** `user-history-4x.ts`,
conditions U4-01..U4-04 (phase 3, manifest ranges hashed at `bbb4cbc5`):
the star behind `clientFavoriteContent` (✗ when off, its default; a
candidate when the flags are unread), self-hosted (candidate), the default
user from the page's persistent fractions (✗; the ID never shown), the
named flow or knowledge content in `favorites.*` by id (✓, or a candidate
failed save). Read-only: the user file is a GET once per case; the POST is
never replayed. There is no `FAMILY_LAYER` in the code (CONTINUE §4 names
`diagnosis/card-layers.ts`, which does not exist); a family is registered
in `types.ts` `RuleId`, `phase3-coverage.test.ts` `GROUPS`, `RULE_LABELS`,
`case-4x.ts` `GROUPS_4X` and the manifest.

**Open for the owner (push 3d).** (1) P4-10 (`load-4x.ts`, cited
`main.bootstrap.ts:75-86,365-376`) still says an HTTP error or empty
feature-flag.json means the player's defaults, so publishing off (✗),
while the rows that depend on the flag now say it isn't known: the
Agent's failed read is not proof the player's read failed. Should P4-10
be a candidate too? (2) With the flags read and publishing off, a flow
not in flow.json is still ✗ (F4-01, C4X-02), though
`resolver.effects.ts:185-203` reloads flows from the Assist server on a
locale change, as it does knowledge content and onboarding (D-42
candidates). Should flows follow?

**2026-12-07, the owner's review of `8f8226d2..0cf7793d`.** 3d-P, UH4
(citations checked at `bbb4cbc5`), the whole-file counts and the
`FAMILY_LAYER` correction verified.

| # | Question | Answer |
|---|---|---|
| 3d-Q1 | P4-10 and 3d-P's "unknown" | Split by how the read failed (`main.bootstrap.ts:75-86,365-376`: `getWithDefault` merges any JSON over `AllFeatureFlags` and falls back to them on any error; `feature-flag.types.ts:100-103`: `publishingSystem` defaults off). A failure the player gets too (HTTP 4xx, a body that is not JSON, the 5.x-style 200 `{"status":404}` body, which merges over the defaults; the 4.x host's real answer is NOT VERIFIED, A1): defaults, publishing off, P4-10 ✗, the dependent rows as with publishing off. One that may be temporary or the Agent's own (network error, timeout, HTTP 5xx, over the 5 MB limit): P4-10 a candidate ("the Agent's read failed; the player's may not have"), the dependent rows as 3d-P made them. In `publishing4x()`; unit fail-then-pass for 404, non-JSON, 500, timeout, over-limit; E2E: 500 stays a candidate, a 404 gives P4-10 ✗ and publishing-off rows |
| 3d-Q2 | Flows with publishing off | Candidate, like D-42: the player loads flow.json at start whatever the flag (`flows.effects.ts:732-741`, put from `resolver.effects.ts:130`) and with publishing off reloads flows from the Assist server after a language change (`resolver.effects.ts:185-203`). So with publishing off, "no flow named X in flow.json" (F4-01, C4X-02) is a candidate citing both; with it on, ✗. Fix `content-not-visible-4x.ts:236` and the `evidence4x` wording; word the steps row by `flows.effects.ts:165` |

**3d-Q1 as done, 2026-12-07.** `publishing-4x.ts` `flagsRead4x`: `read`
(ok); `defaults` (HTTP 4xx, `unparsable`, `empty`, and a replayed body
that is not JSON, which reaches the loader as `failed` with `notJson`
set, see 3e-3; the host's not-found body already loads as HTTP 404); `unread` (anything else: HTTP 5xx, `failed`
for a network error, timeout or the 5 MB limit, `too_large_to_redact`,
`body_denied`, `pending`, `not_observed`). `publishing4x` maps `defaults`
to off, so every 3d-P site follows. P4-10: `defaults` ✗ (as before for
4xx and empty; now also non-JSON); HTTP 5xx, `failed` and
`too_large_to_redact` a candidate; `not_observed`, `pending`,
`body_denied`, `body_unavailable` stay open (no answer the player could
share was seen). U4-01 follows the same split (defaults: the favourites
flag is off, ✗). The empty list is `defaults` (my decision: `[]` is JSON
and merges to the defaults, and P4-10 already read it so).

**3d-Q2 as done, 2026-12-07.** `publishing-4x.ts` `flowsFromServer4x`
and `stepsFromServer4x`. With publishing off: F4-01 not found and F4-01
empty flow.json → candidates citing the reload; `content-not-visible-4x`
C4X-02 and C4X-01 → candidates (gate reason `flowsFromServer4x`, next
check `evidence4x`). Empty flow.json is my extension of the answer (the
same two citations decide it). C4X-06 was a candidate here too; the
owner's 3e-1 replaced that (below). C4X-00
(flow.json not seen, publishing off) now says the player loads flow.json
at start and reloads from the server after a language change; `evidence4x`
(responder and `en.json`) and the `flowsFromServer4x` reason likewise.
F4-23 at `flow-4x.ts` (publishing off): checked against
`flows.effects.ts:165-171`, which calls `getFlowStepsAPI` (`backend.ts:52`,
`flows/v5`, the Assist server) when the flag is off; the label was right,
the reason now says the player asks the server each time the flow plays,
never the steps file. Manifest: F4-01 + `resolver.effects.ts:130,185-203`,
F4-23 + `flows.effects.ts:165-171`, P4-10 + `feature-flag.types.ts:100-103`.

**2026-12-07, the owner's follow-up before the push-3e REPORT.**

| # | Question | Answer |
|---|---|---|
| 3e-1 | C4X-06 with publishing off | Not a candidate: `getFLowSteps` (`flows.effects.ts:165-171`) takes the steps from the Assist server on every play with publishing off, so flow-{id}.json is never read and an empty steps file is no possible cause. With publishing off (flags read, or a permanent failure per 3d-Q1) the row says "Not used: with publishing off the 4.x player gets the steps from the Assist server (flows.effects.ts:165-171), so flow-{id}.json doesn't affect this flow." No ✗, no candidate; next check `evidence4x`. Flags unknown: a candidate as now. F4-01 and C4X-02 stay candidates (3d-Q2) |
| 3e-2 | The 5.x-style 200 `{"status":404,"message":"Not Found"}` feature-flag.json | Confirm it is permanent (publishing off, P4-10 ✗); add a unit case if not covered |
| 3e-3 | `flagsRead4x` matching the `NOT_JSON` text | Prefer a reason code on the loaded file if the phase-3 assertions stay; else leave it with a comment |

**3e as done, 2026-12-07.** (1) `content-not-visible-4x.ts`: with
`publishing4x` off, the steps file is not read for the verdict: one info
gate C4X-06, reason `stepsFromServer4x`, the owner's sentence, for an
empty, non-list or unread steps file alike; the next check is
`evidence4x` whatever else is open (status `candidates` when a row is
open, else `no_cause_in_data`). `flow-4x.ts` F4-23 (the case card's same
condition) is now information, "Not used: flow-{id}.json (the steps come
from the legacy server with publishing off)", with the same sentence
(was an open row). Unknown flags: C4X-06 and F4-23 a candidate, as 3d-P.
(2) Covered already: both loaders read that body as HTTP 404
(`loader.ts` `isNotFoundBody`; the replay's `not_published` → 404), which
`flagsRead4x` counts as defaults. Now explicit: `loader.test.ts` (the
Client's 200 with that body → HTTP 404 → publishing off; fails on the
pre-Q1 `publishing-4x.ts`) and an E2E case (P4-10 an issue). (3) Done:
`AptyObservedResource.notJson` (set only by `case-replay.ts` `asCall` for
the replay's `unparsable`; the Client's answer is parsed by a zod schema
that drops it) → `LoadedFile.notJson` (`loader.ts`); `flagsRead4x` reads
the flag. Status and detail are unchanged ("failed (The body is not
JSON.)"), so the phase-3 assertions stand; `NOT_JSON` is gone.

**C15 push 4 (parity) as done, 2026-12-07.** The table is "C15 parity:
every symptom × version" above. Two findings while filling it:
(1) **4.x S-DAPTY is not in the version.** The 4.x player has no AI chat:
`git grep -i -E "dapty|chatbot|assistant|genai|llm|openai" bbb4cbc5 --
player3.0/src` matches only `getAttachedAptyElements`,
`aptyElementsToBeFocused` and `componentWillMount`; the 5.x route is
`OpenedWidget.tsx:49@3f3adba8` (`features.aiAssistant`). Under CONTINUE
step 8 (a cell that "doesn't exist in this version" answers with
`notInVersion`, verified against the player), `VERSION_NAMES["4.x"]` gains
S-DAPTY → `notInVersion`, feature `askDapty`, no close feature. The 4.x
Ask Dapty walk ran the 4.x load packs and said "clear"; now the SE gets the
"Ask Dapty in Apty 4.x" card, with no case, intake, item read or model call.
Step 8 names reminders, onboarding and checklists, not Ask Dapty, so this
is flagged for the owner (P4-Q2).
(2) **5.x S-LOGS is partial.** The 5.x player logs its start-up failures
with `logger.debug` (`define-widget-content-script.tsx:74-84`). The logs
pack reads error entries only (`logs-and-errors.ts:145`), and the row
saying a clean console proves nothing (LD5-W5-06) runs only for the
workflow symptoms. Not changed: whether S-LOGS should show LD5-W5-06 is
owner question P4-Q1. 4.x S-LOGS already shows LD4-D-15.
**Corrected in D (2026-12-07):** "runs only for the workflow symptoms" was
wrong. `workflow-5x`'s load rows (`loadFindings`) run on every 5.x case
whose groups include Load, S-LOGS included, so the 5.x logs case already
showed LD5-W5-06, under the shorter label "Start-up errors are logged
only at debug level". The D walk's row dump shows it (11 rows kept, as at
push 4); see P4-Q1 below for what changed.
Version handling needed no product change. The kept checklist's Context
row already reads "Apty <version>", live and after a reload (C9-1), and
the card's source line names the version. The parity E2E now proves both
on every case.

**Owner answers P4-Q1, P4-Q2 and test hygiene, 2026-12-07 (as done).**
- **P4-Q2: keep 4.x S-DAPTY as `notInVersion`, without the name clash.**
  "Ask Dapty" is both the customer's 5.x widget AI chat (S-DAPTY) and the
  Agent's own KB lookup, which runs beside every case on both versions.
  The feature is now `widgetAiChat`, "the widget's Ask Dapty chat"
  (`FEATURE_LABEL`, en.json `versionFeature` / `versionFeatureTitle`). The
  card is "The widget's Ask Dapty chat in Apty 4.x", its body "The released
  4.x player has no AI chat in the widget (5.x has it: OpenedWidget.tsx:49),
  so no check ran.", and the transcript carries the same sentence. No text
  says "no Ask Dapty". Copy for support: a `notInVersion` card (this one and
  the 4.x reminder) has no ⋯ menu, so there is no Copy answer to carry it;
  question P4-Q3 (§7). The Agent's own lookup on a 4.x
  case had no version gate; a unit test and the 4.x Phase 1 walk now prove
  it ran (mutation: gate the lookup on 4.x, both fail). **Routing:**
  feedback on the Agent's own answer ("Ask Dapty's answer above was wrong")
  went to the widget-chat check (`asksAboutDapty` true) on both versions.
  `dapty-route.ts` now treats a message that names the answer shown here
  ("above", "guidance", "your answer", "that answer"…) and names neither
  the widget nor a user as not about the widget's chat.
- **P4-Q1: yes.** The 5.x S-LOGS case shows LD5-W5-06 ("Start-up errors
  are logged only at debug level, so a clean console doesn't prove the
  widget started", `unknown`, `define-widget-content-script.tsx:74-84@3f3adba8`),
  from a new `logs-5x` case group, mirroring 4.x LD4-D-15. The parity cell
  is "full (with the debug-level caveat shown)". **Corrected in D:** the
  row was already on 5.x S-LOGS from `workflow-5x`'s load rows (the push-4
  note above was wrong). What `logs-5x` changes is the S-LOGS row's text:
  it replaces that row, by its ID, with the owner's sentence. The other
  symptoms keep the shorter label. Found walking it alone: a
  logs (or page) case's source line read "From a check" with no version,
  because those packs set no `aptyVersion` and the footer fell back to
  what earlier tests had left (the turn or the host). The footer now takes
  the case's version first.
- **Hygiene:** the "IDs given" tests in `se-flow-4x`, `se-flow-5x`,
  `se-flow-phase2-4x`, `se-flow-phase3-4x` and `se-flow-phase3-5x` delete
  their own stored chat in a `finally`, as `se-flow-phase2-5x` does. Setup
  only, no assertion changed.
- **Runs (commits `71af834a`, `1cd9a259`; each file whole, final build).**
  Units: agent-core 935, browser-runtime 3488, ui 509, extension 783.
  E2E: `se-flow-4x` 39/39, `se-flow-5x` 32/32, `se-flow-phase2-4x` 11/11,
  `se-flow-phase2-5x` 14/14, `se-flow-phase3-4x` 45/45 (44/45 on the first
  run, with the Copy for support assertion P4-Q3 removed before commit),
  `se-flow-phase3-5x` 41/41. `audit:apty-coverage`: 336 conditions OK.

**Owner review of D (`f18b1b43..42b4cd6c`), 2026-12-07 (as done).**
- **The 4.x tenant key in Copy for support (owner bug).** `contextRow`
  (`case-run/rows.ts:106`) reads "Apty 4.x, tenant <key>", and
  `supportClean` removed only shapes (UUIDs, `tenant-…` path IDs). A 4.x
  tenant key is an 8-character code (apty-assist
  `player3.0/src/inject-template.js:17@bbb4cbc5`, `'JRp77aAT'`), so it went
  out unchanged. Fixed in `e2cbdc63`:
  - the Context row in Copy for support reads "Apty <version>", as the
    stored chat's does (`conversation-storage.ts:44`); its source stays
    "from the page" or "IDs given for this case";
  - `case-run/known-ids.ts` keeps, in memory for the open panel, the IDs
    the case used: the intake's tenant (5.x `tenantId`, 4.x `tenantKey`),
    application, environment and user, and every content read's tenant,
    application, environment, user and chat ID (`content-source.ts`,
    after `filePath`). `withoutKnownIds` replaces each, as a whole token,
    with `[id]`. The shape rules stay.
  - **Decision (mine): only IDs of 3 characters or more go by value.** A
    4.x environment ID is "1" (the E2E's `ENV`); removing "1" from every
    string would corrupt counts and statuses. Such an ID goes only in its
    scoped form (`env-[id]`). The E2E's exact-ID assertions skip IDs under
    3 characters for the same reason.
  - **Decision (mine): the chat model's transcripts keep the IDs.** The
    model's own `apty-content` tool takes a tenant ID
    (`tools/apty-content.ts:74`), and the SE's own message holds the IDs they
    typed. Transcripts stay in memory; the stored session replaces every
    case tool's output with "Not kept" (`agent-core` `case-content.ts`),
    and the outbound filters redact what goes to the model.
- **Every exit, and how a 4.x key is handled now:**

  | Exit | Before | Now |
  | --- | --- | --- |
  | Copy for support (case card) | Context row "Apty 4.x, tenant <key>" | Context row "Apty 4.x"; every line through `supportClean` (title, summary and fixes too, which skipped it), IDs removed by value |
  | Copy answer on a `notInVersion` card (P4-Q3) | none | title and sentence through `supportClean` |
  | Ask Dapty evidence bundle | checklist dropped (`306bcf34`); other strings redacted, no ID rule | also IDs removed by value (`redactStrings`) |
  | Prepare support bundle | Strict redaction, emails, long numbers | also IDs removed by value (`clean`); `workflowId` stays, as support needs it |
  | Ask AI anyway prompt | the outbound filters only | IDs removed by value from the system and user text before the filters |
  | Closed case record (`apty-cases-db`, symptom) | a key after an ID word ("tenant key …") | also a bare key, by value |
  | Feedback note (pilot CSV) | Strict redaction | also IDs removed by value |
  | Stored chat (`apty-conversations-db`) | safe: Context row "Apty <version>", case tool results not kept | unchanged; now scanned for the exact IDs |
  | Agent session store (`apty-sessions`) | case tool outputs replaced by "Not kept" | unchanged; now scanned with every other store |
  | Export evidence / HAR | input only: the SE drops a HAR, the check reads it; nothing exported | unchanged |
  | DOM Health validation bundle | allow-list, no case IDs | unchanged |
  | Transcripts to the chat model | in memory, through the outbound filters | unchanged (decision above) |
- **P4-Q3: yes.** A `notInVersion` card gets a ⋯ menu with only Copy
  answer: the title and the sentence, cleaned with `supportClean`. No
  source line, Why this answer or support bundle (`answer-footer.tsx`
  `CopyAnswerMenu`; `704a5aaf`).

**C13 (U-5) as done, 2026-12-06.** The zh copy requirement is removed from
the live prompts: `FINISH-ALL.md` (Phase 3 step 3 and step 4 titles,
Phase 4 step 4), `ALL-FEATURES.md` (items 3 and 4),
`IMPLEMENTATION-PROMPT.md` (§1.7 and four checklist lines),
`PHASE-1-COMPLETION.md` (shared files) and `audit:i18n`'s messages.
`STATUS.md` and `docs/release/` required none (STATUS row W9 is a merged
item's history). Completed task records (`docs/tasks/kb-rag`, `prod`,
`llm`, `widget-network.md`) and review logs keep their wording as history.
"English only" is the Agent's own UI: the matchers that understand a
question typed in Chinese (router, Ask Dapty route, KB intent, tool
relevance) are behaviour, not copy, and stay.

### The live-case fix (2026-12-07)

- **C is approved by the owner's "go ahead and fix all these issues".** Withholding is limited to content reads (diagnosis loader, `fetch_apty_file`, the case replay) through `readResourceBody`'s `withholdLongValues`; `inspect_extension_network` still refuses a body it cannot redact whole, so the five `too-large-to-redact.test.ts` assertions stand. A withheld value is never read or shown; the model is told not to say what it holds.
- **D keeps `too_large_to_redact` for a body the Apty Client kept**: its next step (`bodyLimit`) and the existing `content-not-visible.test.ts` table are unchanged; the new `not_read` status is for a file the Agent fetched and chose not to read.

## 5. Facts found changed

- D-01 / SCR-13/4x: **closed** (FINISH-ALL Step 0, §3). A CSP block, an
  async script, a function or a plain value all get a reply from
  `window.var.js` (`{}` or the inline copy's result), so none freezes the
  player; D-01 is a possible reason only where no reply comes.

- se-flow-coverage §4 cites three 5.x lines that differ at the pin:
  T5-02 `tooltip.mapper.ts:44-52` is `:20-28`; L5-03
  `launcher.mapper.ts:107-117` is `:18-28` (the default-locale label
  check at `launcher.schema.ts:101-123` is create-only, not read); T5-07
  `tooltip.mapper.ts:74-87` is `:50-63`. The manifest has the lines at
  the pin.
- T4-03: a 4.x tooltip needs its element **Present**; NotVisible, which
  counts as found for flow steps (F4-32), is not enough
  (`tooltips.selectors.ts:28@bbb4cbc`).
- V4-01: a 4.x validation's empty time zone defaults to `Local`
  (`badges.helper.ts:189@bbb4cbc`), so unlike T4-01 and launchers it is
  not hidden.
- V4-05: 4.x validation segments match `badgeId`, not `id`
  (`validations.selectors.ts:37@bbb4cbc`).

## 6. Test changes

| File | Change |
|---|---|
| `browser-runtime` `kc-5x.test.ts` ("K5-08, K5-10, K5-11 and C-22 are info rows…", my own WL5 test, `5604082e`) | **Extended (owner addition 2026-12-05, K5-07 must be run by a Phase 3 symptom):** the S-KC row list adds `WL5-K5-07`; added: its label, and no K5-07 row for S-LIST (LI5-02 already answers it there). The four earlier rows are unchanged |
| `browser-runtime` `locale-4x.test.ts` ("G4-05: a language the case names…", my own LO4 test, `4849bb82`) | **Narrowed, same intent (owner addition 2026-12-05):** "an unknown language gives only the picker row" now reads only the G4-05 rows, because LO4 also emits the reused D-39 / D-28 rows the owner asked to run for S-LOCALE. The expected G4-05 rows are unchanged |
| `browser-runtime` `platform-4x.test.ts` ("D-17, D-18…", "D-22…", "shows the Load rows only…") | **Migrated (owner Q5, 2026-12-04, approved):** LD4-D-18 and LD4-D-22 rows are `unknown` and their causes candidates (were `fail` and issues). Added: each is not an issue. The reasons and the other rows are unchanged |
| `browser-runtime` `scripts-group.test.ts` ("SCR-09/4x: in Extension mode…") | **Migrated (owner Q5):** the Extension-mode segment window-variable row is `unknown` (was `fail`) and its reason reads "probably undefined (inferred from code)" (was "undefined"). Added: its cause is a candidate. The other three rows are unchanged |
| `tooling/e2e/se-flow-4x.e2e.test.mjs` ("SCR-09/4x…", "D-17, D-18…", "D-22…") | **Migrated (owner Q5):** SCR-09 (D-03), LD4-D-18 and LD4-D-22 are listed only under Possible causes (were issues); the D-03 text says "probably undefined (inferred from code)"; titles say "likely" / "probably". LD4-D-20, LD4-D-26 and the other assertions are unchanged |
| `tooling/e2e/harness.mjs` `runAxe` (every axe check) | **Harness, no assertion change:** CSS transitions are finished before the scan instead of awaited (they could stay pending for minutes in headless Chrome). The rules, the scanned document and the expected violations (none) are unchanged |
| `tooling/e2e/dapty-check.e2e.test.mjs` ("answers from the Client's record…") | **Changed (owner Q6, 2026-12-04):** the follow-up question is "What does the DAP-06 cause mean for Retired flow?" (was "Why does Retired flow not open?", symptom wording that runs the checks by design). The assertions are unchanged: the model's answer shows, the request carries the card and "Retired flow", no chat URL or unmasked email |
| `tooling/e2e/se-flow-5x.e2e.test.mjs` ("ST5-07, ST5-08…"; was "…redaction blanks both screen tokens, so the screen stays ?") | **Migrated (owner Q2, 2026-12-04, approved):** the expected screen row is ✗ `stepScreenConstantOther` with ST5-08 as the cause on the card, in Standard and Off (was "?" `stepScreenToken` and no ST5-08). Added: no token in extension storage. Unchanged: the ST5-07 row, no token on the card or rows, the clean-case checks |
| `agent-core` `schema-mirror/index.test.ts` ("mirrors no file it has no rule for") | **Changed (prompt Phase 2 step 2):** the unmirrored file is `announcement.json` (was `tooltip.json`, which step 2 mirrors). The assertion (no drops, no rejection) is unchanged; announcements are Phase 3 |
| `browser-runtime` `responder.test.ts` ("asks no intake for a bare how-to, a non-workflow check or Ask Dapty") | **Changed (prompt Phase 2 step 4, the enabled set grows per phase):** the not-enabled example is an announcement (Phase 3), which still asks no intake; the tooltip message (was the example) now takes the intake with S-TOOLTIP, asserted. The how-to, logs and Ask Dapty assertions are unchanged |
| `browser-runtime` `ask-dapty/case.test.ts` ("is for the workflow symptoms only in Phase 1") | **Renamed (prompt Phase 2 step 4):** "is for the case symptoms…". Its three assertions are unchanged; added: S-TOOLTIP and S-VALIDATION ask, S-ANNOUNCE does not |
| `tooling/e2e/se-flow-5x.e2e.test.mjs` ("SCR-07/5x, SCR-15/5x…") | **Migrated (owner Q1, 2026-12-04, approved):** the broken `domConfig` function moved from `screenTokenFunction` to `partialSelectorsFunction`, so the expected text names that field. The loader redacts every key holding "token", so the old case passed only on `<REDACTED>`. Added: a second function holding an email, which Standard redaction cuts, must be a "?" row in the not-checked list, and the email must not show |
| `browser-runtime` `segment-js-freeze-4x.test.ts` (the two "confirmed cause" tests, "SCR-14 reads the result's shape") | **Migrated (owner D-01, 2026-12-04, approved):** a CSP block, a function, a plain value and an async script are "?" with the empty-object or inline-copy reason, never ✗ (were ✗); D-01 stays a reason for no `window.var.js` and a page object. `segmentJsResultProblem` became `segmentJsReply` (kind `empty`, `fallback`, `none`). The candidate, isolation, C-8, SSO and no-row tests are unchanged |
| `browser-runtime` `load-4x.test.ts` ("D-01 / SCR-13: confirmed once segment-js.js is read and the page CSP blocks it") | **Migrated (owner D-01):** the row is "?" and not an issue (was ✗ and an issue); added: its reason names no `window.var.js` as the D-01 reason. The empty-file case is unchanged |
| `agent-core` `scripts.test.ts` ("marks only the inferred part…") | **Migrated (owner D-01):** the 4.x segment DOM summary names the inline copy (was "likely cannot be sent"); the function summary adds the empty keys. Added: a plain value is `{}` and not inferred; a Promise and `await` name the inline copy |
| `tooling/e2e/segment-js-freeze.e2e.test.mjs` ("confirms the freeze from the CSP…") | **Migrated (owner D-01):** the case shows "segment-js.js does not hold the widget back: the page's CSP blocks …, the player gets an empty object" (was "it never will"); added: no "never will" text. The read-never-run, SCR-12, no-script-text and no-model-request assertions are unchanged |
| `packages/agent-core/src/apty/schema-mirror/index.test.ts` ("mirrors no file it has no rule for") | **Moved, same intent:** `announcement.json` is now mirrored (P3 step 2), so the "no rule" case uses `baseline-journey.json`, which stays unmirrored (analytics only, C-23); as Phase 2 moved it from `tooltip.json` |
| `browser-runtime` `dapty-evidence.test.ts` (both tests) | **Fixture, no assertion changed:** S-DAPTY takes the intake from P3 step 4. The test builds the responder with no intake source, and the default intake cannot read its page, so the fixture now sets `intakeOf: undefined` (as `92c200aa` did for the WP8 responder test). Every assertion on the bundle is unchanged |
| `browser-runtime` `responder.test.ts` ("asks no intake for a bare how-to, a symptom no phase has enabled yet or Ask Dapty") | **Migrated (ALL-FEATURES Phase 3 step 3: "after Phase 3 the enabled set holds every symptom"):** the console-errors message now takes the intake for S-LOGS and the announcement message for S-ANNOUNCE (both were "no intake"). The bare how-to still takes none |
| `browser-runtime` `ask-dapty/case.test.ts` (`asksDaptyFor`) | **Migrated (same decision):** S-ANNOUNCE asks Ask Dapty (was false); added S-LOGS true. S-WIDGET stays false |
| `browser-runtime` `announcement-5x.test.ts` (A5-07, "an open dialog blocks it") | **Migrated (owner, 2026-12-05: "report A5-07 as a candidate, never a definite ✗"):** the dialog row is "?" with a candidate cause (was ✗), from the dialogs read on the page (`openDialogs`; was the boolean `dialogOpen`). Added: the announcement's own marker does not count, and no dialog gives no row. The order assertions are unchanged |
| `browser-runtime` `case-run/user-file.test.ts` ("reads nothing for 4.x, whose user history is WP10's") | **Migrated (ALL-FEATURES Phase 3 step 2: "the user file: read it (GET) only for the affected user", both versions; the 4.x player reads it, `backend.ts:385-390@bbb4cbc`):** the 4.x file is read once (was not read). The 5.x tests are unchanged |
| `browser-runtime` `ask-dapty/client.test.ts` ("falls back to the one-shot route once when the stream %s") | **Migrated (owner A4, 2026-12-05, approved):** `non_sse` (a 200 that is not a stream) no longer falls back; it moved to the new "never posts again…" test (one POST, `no_done`). `never_opens` and `stream_400` still fall back, unchanged |
| `browser-runtime` `ask-dapty/rows.test.ts` (`cardsGateOpen`) | **Extended (owner A4):** the outcome table adds a timeout, which keeps the gate open. The other five entries are unchanged |
| `tooling/e2e/ask-dapty.e2e.test.mjs` ("stalls: …") | **Migrated (owner A4, approved):** the row reads "Ask Dapty didn't answer in time" (was "no answer in 20 seconds"). Added: Retry is offered, the case made one POST, Retry makes one more to the stream route and shows the guidance. The result-first timing is unchanged |
| `tooling/e2e/ask-dapty.e2e.test.mjs` ("gives identical rows…", the check part of the card) | **Same intent (owner A4):** the Retry button (`ask-dapty-retry`) is part of the Ask Dapty section, so it is left out of the check comparison with the row and the guidance. The compared check text is unchanged |
| `browser-runtime` `step-play-5x.test.ts` ("says how long a step waits…", the required step) | **Migrated (owner B8, 2026-12-05, approved):** with no player release known and no `workflowWaitTime`, a required step reads `stepWaitBrokenByRelease` `{seconds: 8, olderSeconds: 5}` (was `stepWaitBroken` `{seconds: 5}`): 5.2.4 waits 8 s, older players 5 s. Added: the release table (5.2.4 / 5.3.0 / 5.2.3 / unknown, a 5 s wait not gated, optional steps). The optional-step and after-the-wait assertions are unchanged |
| `browser-runtime` `workflow-5x.test.ts` (C-18 label) | **Migrated (owner B8, approved):** the label names "on players from 5.2.4, 5 s on older ones" (was the commit `a2d73e67`). The row, its status and its cause are unchanged |
| `browser-runtime` `responder.test.ts` ("streams the context row and a row per file…") | **Migrated (owner U-1, approved):** `JSON.stringify(final)` not containing a row id now reads `final.transcript` (what the model reads); the result now carries the checklist, by design. Added: the kept rows settled and without evidence, and Ask Dapty's row in the `after` patch. The streamed rows' assertions are unchanged |
| `tooling/e2e/se-flow-kit.mjs` (`runCase`, every case) | **Extended (owner U-1):** each row the live checklist showed must be in the kept checklist above the result. `rowIds` is unchanged |
| `tooling/e2e/se-flow-a11y-5x.e2e.test.mjs` ("from the intake to Re-check by keyboard only…") | **Migrated (owner A6, approved):** Re-check under ask-first no longer shows a second intake card, so the test no longer tabs to its Run checks; it waits for the second result and asserts one intake card. Found while running the suites after U-1: the suite was not re-run after A6 (`180d03f6`). The keyboard, naming and axe assertions are unchanged |
| `agent-core` `org-policy.test.ts` (`describe("askDapty")`) | **Replaced (owner U-2, approved):** the tests that parsed `askDapty` / `askDaptyWhen` now assert both keys make the policy invalid with the removal message, and that the source is the frozen built-in KB for no policy or a valid one and none for an invalid one |
| `browser-runtime` `ask-dapty/case.test.ts` ("in nothing-found mode…") | **Removed (owner U-2):** the nothing-found mode was `askDaptyWhen`'s. The `run` helper no longer passes `when` / `checks`; the other question assertions are unchanged |
| `browser-runtime` `responder.test.ts` (managed policy mock; the nothing-found test; the streamed answer's Ask Dapty row) | **Migrated (owner U-2):** the mock policy is `{ aptyClientRecord: "optional" }` (was `askDapty: {enabled: false}`, now invalid) and the Ask Dapty client is mocked to give up, so the row reads "Ask Dapty asked: gave up" (was "turned off by your organization's policy"). The nothing-found test is removed with the mode. Every other assertion is unchanged |
| `extension` `apty-sections.test.tsx` (the three Ask Dapty source tests) | **Replaced (owner U-2):** one test asserts no Ask Dapty source panel. The Client and content-host tests are unchanged |
| `tooling/e2e/ask-dapty.e2e.test.mjs` ("turned off by policy"; the absent-sources test) | **Replaced (owner U-2):** with no fake set, the case asks the built-in KB (`runs.builtIn`); the old absent assertions (no KB cards, no model request) run on it. The fake KB is set with `setTestAskDapty` (was the policy). The other runs are unchanged |
| `tooling/e2e/ask-ai.e2e.test.mjs` | **Fixture (owner U-2):** the fake KB is set with `setTestAskDapty`; the policy keeps content hosts and Model A. Assertions unchanged |
| `browser-runtime` `probes.test.ts` ("finds each Client by its injected script…", "C-7: keeps only the origins…") | **Fixture, no assertion changed (Phase 4 step 1, the bounded read):** the fake `fetch` answers with `text()` (was `json()`), as the reader now reads the body as text to cap its size. Every expected value is unchanged |
| `browser-runtime` `cards-4x.test.ts` ("reads layer 3 of a mirror card and layer 1 of a settings card") | **Removed (owner U-3, 2026-12-05, approved):** removed: card-layers.ts (which KB card layer a pack search reads) went with the packs |
| `browser-runtime` `tool-relevance.test.ts` ("search_kb (KB-RAG K4)" (5 its), "withoutKbSearch (KB-RAG K22)") | **Migrated (owner U-3, 2026-12-05, approved):** replaced by "search_kb, removed with the local KB packs (owner U-3)": in no group, offered for no message (fails on the old code) |
| `browser-runtime` `tool-relevance.test.ts` ("offers a file-meaning question search_kb and the Client file-read tools") | **Migrated (owner U-3, 2026-12-05, approved):** search_kb dropped from the expected tools; the file route and budget asserted as before |
| `browser-runtime` `tool-relevance.test.ts` ("search_kb on every symptom (K28, F4)") | **Migrated (owner U-3, 2026-12-05, approved):** now "a symptom takes the symptom route": route and budget asserted, search_kb no longer expected; the "does not offer search_kb" cases moved into the removal test |
| `browser-runtime` `runtime/org-policy.test.ts` ("re-reads and notifies when managed storage changes") | **Migrated (owner U-3, 2026-12-05, approved):** the changed policy is `{kbToModel:"approved"}` instead of the removed `kbToMcp`; same assertion |
| `browser-runtime` `runtime/redaction-floor.test.ts` ("runs as Standard with stored Off while a non-demo pack is loaded…", "keeps Off with only a demo pack loaded") | **Migrated (owner U-3, 2026-12-05, approved):** replaced by the policy floor: Standard under `redactionFloor:"standard"`, Off once the managed policy drops it; the pack floor and the demo-pack case are gone with the packs |
| `browser-runtime` `case/case-recorder.test.ts` ("starts on a symptom, a check or a KB card, and not on a how-to") | **Migrated (owner U-3, 2026-12-05, approved):** now "starts on a symptom or a check, and not on a how-to or chat": the how-to is `howTo: true`, the symptom a plain model turn; the KB-card start is replaced by a model turn on "hi" that starts no case |
| `browser-runtime` `case/case-recorder.test.ts` ("fills every field it can from a check and a KB answer…") | **Migrated (owner U-3, 2026-12-05, approved):** the KB answer is a model turn; `kbShown` no longer expected; the no-file-body assertions unchanged |
| `browser-runtime` `case/case-recorder.test.ts` (reload, two-hosts and New case tests) | **Migrated (owner U-3, 2026-12-05, approved):** the KB answer is a model turn; `kbShown` expectations removed; New case asserts the record has no `kbShown` |
| `browser-runtime` `responder.test.ts` ("the KB matches answer (KB-RAG K6)" (11 its)) | **Migrated (owner U-3, 2026-12-05, approved):** replaced by "the model route, with no KB pack (owner U-3)" (7 its): a symptom no pack claims goes to the model with the tab's version (was a search_kb call); the requested check still runs; the check gets no card beside it; the K12/B3/F7 version sources asserted on the model turn's decision instead of the KB search's arguments; the F2 product-question instruction unchanged; a how-to is `howTo: true` (was `kb.kind "how_to"`). Removed with the cards: the top-card "Run the check" offer (E5), the unknown-setting answer (F2), the `modelAvailable` hint to the KB search |
| `browser-runtime` `responder.test.ts` ("a check's record names the loaded packs (KB-RAG K27, F8)") | **Removed (owner U-3, 2026-12-05, approved):** removed: no packs to name |
| `browser-runtime` `responder.test.ts` (E4 lookups (A-1)) | **Migrated (owner U-3, 2026-12-05, approved):** `kbMatchesOf` not-called assertions dropped (no KB search exists); the negative about an unknown name now asserts the model route |
| `browser-runtime` `responder.test.ts` (WP11 "gives identical check rows…") | **Migrated (owner U-3, 2026-12-05, approved):** the `cardsGateOpen` list replaced by the outcome kinds; identical rows, causes and transcript unchanged |
| `browser-runtime` `responder.test.ts` (WP11 "looks up the KB card…", "looks up the card when Ask Dapty is not set up", "shows no card…", "says the KB cards are unavailable (A-7)") | **Migrated (owner U-3, 2026-12-05, approved):** replaced by "adds no KB card and no card state, whatever Ask Dapty answers (owner U-3)" (fails on the old code) |
| `browser-runtime` `responder.test.ts` (WP11 C7 "settles the result before Ask Dapty answers") | **Migrated (owner U-3, 2026-12-05, approved):** `cardsGateOpen: false` no longer expected; asserts its absence |
| `ui` `settings/redaction-mode-control.test.tsx` ("disables Off while a KB pack is loaded, and says why (D-SEC3)") | **Migrated (owner U-3, 2026-12-05, approved):** now under a Standard policy floor, with the organization's reason; the pack floor is gone |
| `ui` `settings/knowledge-base-card.test.tsx, kb-egress-record.test.tsx, lib/kb-sync-outcome.test.ts` (all) | **Removed (owner U-3, 2026-12-05, approved):** removed with the pack import UI, the KB egress record and pack sync |
| `ui` `lib/turn-decision.test.ts` ("the KB decision line with pack delivery (K26 D4)" (3), "a check's record (K27, F8)", "the record of Ask the AI anyway (K29, B6)") | **Migrated (owner U-3, 2026-12-05, approved):** replaced by "Why this answer, with no KB pack (owner U-3)" (3): the route and version lines, the how-to and explains lines, and an old stored record whose pack and KB fields are not shown. The pack delivery, KB-not-searched and unknown-setting lines are gone with the packs |
| `ui` `message-item.test.tsx` ("KB grounding (K18)" (2)) | **Migrated (owner U-3, 2026-12-05, approved):** the search_kb-turn test removed (no search_kb); "checks nothing in a turn with no decision" kept, now asserting no marks and no count line |
| `ui` `message-item.test.tsx` ("a model answer with no KB card (F2)") | **Migrated (owner U-3, 2026-12-05, approved):** decision without packs/kb; the kbClosest slot test (E7) removed with the slot; "not labelled when a check answered" |
| `ui` `message-item.test.tsx` ("the turn's decision (A2)" (6)) | **Migrated (owner U-3, 2026-12-05, approved):** the KB-outcome line cases replaced by "shows no KB-outcome line above a model reply, a how-to included"; Why this answer lists route and version and no packs/KB lines (was packs and KB outcome) |
| `ui` `message-item.test.tsx` (copying Why this answer (F10)) | **Migrated (owner U-3, 2026-12-05, approved):** a check record; 3 copied lines (was 5 with the packs and KB lines) |
| `ui` `message-item.test.tsx` (where an answer came from (E1)) | **Migrated (owner U-3, 2026-12-05, approved):** no pack fields; the "kb" chip kept for stored records; titles drop the pack chip/expiry |
| `ui` `message-item.test.tsx` (explains the chat's checks and cards (E6) (3)) | **Migrated (owner U-3, 2026-12-05, approved):** now 2: says "Explains the checks above" and flags nothing; "still flags a setting no card in the chat holds" removed: with no cards an explaining turn is not checked against any, as before with no pack (decision C11-4) |
| `ui` `message-item.test.tsx` ("a KB answer carries its own source line and actions (K29, D2)" (2)) | **Migrated (owner U-3, 2026-12-05, approved):** replaced by the verdict's equivalent (K29, D4): a run_diagnosis turn shows no chips or Why this answer of its own and passes its decision |
| `ui` `message-item.test.tsx` (WhyThisAnswerPanel, D5 model answers) | **Migrated (owner U-3, 2026-12-05, approved):** a check record / no pack fields; same assertions |
| `ui` `chatbot/constants.test.ts` ("the KB section (K4)", "the KB section (K16)", "F11: the KB section sends how-to questions to the docs") | **Migrated (owner U-3, 2026-12-05, approved):** replaced by "the KB cards section, removed with search_kb (owner U-3)": no prompt holds it, whatever the tools (fails on the old code with search_kb offered) |
| `extension` `setup-needed-card.test.tsx` ("SetupNeededCard with the KB's reason (K25, A2)") | **Removed (owner U-3, 2026-12-05, approved):** removed: without a provider no KB search runs, so there is no KB reason to show; the generic text tests stay |
| `extension` `send-gate.test.ts` ("without a provider, sends a symptom the KB pack's cards answer…") | **Migrated (owner U-3, 2026-12-05, approved):** now "holds back a symptom no check answers": the `kbAnswers` path is gone with the local cards |
| `extension` `kb-answer-footer.test.tsx` (2 tests on the KB answer's egress line) | **Removed (owner U-3, 2026-12-05, approved):** removed with the KB answer; the verdict footer (now answer-footer.tsx) keeps its E2E coverage in the check-result card tests |
| `extension` `kb-cards, kb-egress-log, kb-pack-sync, card-picker, pack-freshness(-view), kb-card-excerpt, kb-choices, kb-closest-suggestions, kb-egress-note, kb-layer-switcher, kb-matches-card, kb-version-chip, no-cause-card-layers tests` (all) | **Removed (owner U-3, 2026-12-05, approved):** removed with the files they test |
| `extension` `services/preflight.test.ts` (the kb-to-ai rows (no policy, policy rows)) | **Migrated (owner U-3, 2026-12-05, approved):** the text names Ask Dapty's answer and Ask AI anyway (was KB card text); the demo-pack case replaced by a policy-off withheld case |
| `extension` `services/preflight.test.ts` ("passes everything…") | **Migrated (owner U-3, 2026-12-05, approved):** no `knowledge-base` row in the list |
| `extension` `services/preflight.test.ts` ("the knowledge base check" (5), "the Knowledge base row with signed packs" (2), "KB packs up to date (K26 D4)" (6)) | **Migrated (owner U-3, 2026-12-05, approved):** replaced by "no KB pack rows (owner U-3)": no knowledge-base or kb-delivery row, whatever the policy |
| `extension` `options/preflight-panel.test.tsx` ("runs Check now from KB packs up to date…") | **Removed (owner U-3, 2026-12-05, approved):** removed with the KB delivery row and pack sync |
| `extension` `cases/feedback-card.test.tsx` ("the pilot measures (K27, R4)") | **Migrated (owner U-3, 2026-12-05, approved):** the case's turn is a check (was a KB answer); the CSV row has no kbAnswered or wrongCard column; the feedback row is an outcome with a note, which the export leaves out |
| `extension` `cases/feedback-card.test.tsx` ("proposed synonyms (K27, E7)") | **Migrated (owner U-3, 2026-12-05, approved):** replaced by "no kb:eval or synonym exports (owner U-3)": neither button nor the Include my question box |
| `extension` `cases/turn-action-row.test.tsx` (the KB-answer support-bundle and not_covered cases; "offers Run the check under a KB card…", "does not offer Run the check for a card no check reads…") | **Migrated (owner U-3, 2026-12-05, approved):** the search_kb inputs dropped; the two Run-the-check tests replaced by "offers no Run the check: no KB card offers one (owner U-3)" (fails on the old code) |
| `extension` `connections/first-run.test.ts` ("a KB pack per version: ready with its expiry, not usable, or missing") | **Migrated (owner U-3, 2026-12-05, approved):** replaced by "has no KB pack rows (owner U-3)": the rows are ai, apty, policy |
| `extension` `connections/first-run.test.ts` ("is needed until every row is ready, and waits while anything is read") | **Migrated (owner U-3, 2026-12-05, approved):** the still-read fact is the policy (was the packs); same assertion |
| `extension` `services/provider-tool-validation.test.ts` ("%s: search_kb with topK 9 is rejected by the tool's own schema" (5 providers)) | **Migrated (owner U-3, 2026-12-05, approved):** same property on get_evidence_json (limit 51 rejected, 20 accepted): search_kb is gone, the schema-validation-per-provider check stays |
| `extension` `services/tool-schemas.test.ts` ("a file-meaning question gets search_kb and the Client file-read tools only") | **Migrated (owner U-3, 2026-12-05, approved):** "…gets the Client file-read tools only (search_kb removed, owner U-3)": contains inspect_extension_network, not search_kb, ≤ 8, no start_investigation |
| `extension` `options/preflight-panel.test.tsx` (zh test: the knowledge-base check's status "信息" and text) | **Migrated (owner U-3, 2026-12-05, approved):** asserts no knowledge-base check; kbEgress reason no-pack → policy-off (the zh test itself goes in C13) |
| `extension` `investigation/case-run-section.test.tsx` ("does not offer it when a KB card covers it" (gave_up + hasCard)) | **Migrated (owner U-3, 2026-12-05, approved):** row removed (no card can cover it, owner: "When Ask Dapty gives up or fails, show the checks' result plus Ask AI anyway"); hasCard dropped; new "offers it when Ask Dapty failed (error / not_set_up)" |
| `extension` `investigation/check-result-card.test.tsx` ("shows the KB card for the question when Ask Dapty gave up"; "says the KB cards are unavailable, and how to load a pack… (A-7)") | **Migrated (owner U-3, 2026-12-05, approved):** merged into "shows no KB card and no pack hint when Ask Dapty gave up, whatever it carries (owner U-3)" (fails on the old code) |
| `extension` `investigation/check-result-card.test.tsx` ("keeps the card and names the outcome when Ask Dapty gave up") | **Migrated (owner U-3, 2026-12-05, approved):** "names the outcome… with no pack card": no-cause-card absent |
| `extension` `investigation/check-result-card.test.tsx` (K29 "no cause: … then the card's steps under What to do"; "no data: … the card's steps and the evidence route…") | **Migrated (owner U-3, 2026-12-05, approved):** assert no no-cause-card (pack text); the result sentence and evidence route unchanged |
| `tooling` `scripts/policy/policy.test.mjs` ("fails an unknown key, a non-https source and a malformed key id…" (kbPackSources http, trustedPackKeys keyId)) | **Migrated (owner U-3, 2026-12-05, approved):** "…a non-https origin and a removed KB pack key… (C11-2)": allowedOrigins http; kbPackSources → "was removed with the local KB packs" |
| `tooling` `scripts/policy/policy.test.mjs` ("accepts every generated file…": /KB text to the AI model/) | **Migrated (owner U-3, 2026-12-05, approved):** /Ask Dapty text to the AI model/ (schema title reworded, C11-1) |
| `tooling` `scripts/policy/fixtures` (example-config + 5 expected snapshots carried kbPackCheckHours, kbPackSources, trustedPackKeys) | **Removed (owner U-3, 2026-12-05, approved):** removed; snapshots regenerated (.reg stored as UTF-8 text, as before) |
| `agent-core` `kb/egress, index-set, learning, pack-signature, pack, search, self-check .test.ts` (all) | **Removed (owner U-3, 2026-12-05, approved):** removed with the pack format, signing, search index, self-check and learning loop |
| `agent-core` `kb/stem.test.ts, kb/text.test.ts` (all) | **Removed (owner U-3, 2026-12-05, approved):** moved unchanged to text/stem.test.ts and text/terms.test.ts (the term analysis stays: how-to detection and ungrounded-phrase marks use it); kb/file-version.test.ts → apty/file-version.test.ts; canonical JSON's tests moved from pack-signature to utils/canonical-json.test.ts |
| `agent-core` `agent/apty-agent-local-answer.test.ts` ("an instruction for a turn with no KB card (F2)"; "Ask the AI anyway after an unknown setting… (B6)"; "a model turn after a check or KB card explains it (E6)") | **Migrated (owner U-3, 2026-12-05, approved):** "an instruction for a model turn (F2)" (KB_NO_CARD_INSTRUCTION on product questions only, as before with no pack); the B6 test removed (no unknown-setting card); E6 now after a check only |
| `agent-core` `agent/grounded-evidence.test.ts` ("…a check or a KB answer"; "is true for a KB result that holds cards…"; "is false for other tool results, a KB result with no card…") | **Migrated (owner U-3, 2026-12-05, approved):** "…a check or a file lookup"; the KB-result test removed (no search_kb); "is false for other tool results and plain messages" |
| `agent-core` `case/case.test.ts` ("on a check, a KB card or a symptom; …") | **Migrated (owner U-3, 2026-12-05, approved):** "on a check or a symptom; …" |
| `agent-core` `config/destination.test.ts` (kbEgressAllowed: non-demo pack, demo pack, demo key on .invalid (D-SEC10), packs in use (K23 P4), "nothing to send with no pack") | **Migrated (owner U-3, 2026-12-05, approved):** "withholds KB text with no policy, with kbToModel off, and under an invalid policy"; allowed only under kbToModel approved + an allowed destination (C11-1); no pack argument |
| `agent-core` `config/effective-settings.test.ts` (the KB-pack redaction floor (D-SEC3) (2), demo-pack detection (D-SEC10)) | **Removed (owner U-3, 2026-12-05, approved):** removed with the packs; "keeps the stored choice for a field a Standard floor raised…" now under a policy floor |
| `agent-core` `config/org-policy.test.ts` ("restricts nothing with no policy, except KB text to MCP"; "KB pack trust keys (K23 P3)"; "KB pack delivery keys (K26 D1)" (4)) | **Migrated (owner U-3, 2026-12-05, approved):** "restricts nothing with no policy" (kbToMcp removed); "the local KB pack keys, removed (owner U-3)": each removed key fails closed with "…was removed with the local KB packs: Ask Dapty is the only KB" (C11-2) |
| `agent-core` `conversation/compressor.test.ts` ("…summary-source filter… (KB-RAG K22)") | **Migrated (owner U-3, 2026-12-05, approved):** title only; same assertions |
| `agent-core` `answer/answer.test.ts` ("frames fetched text…": the cards input and kb://101#L1; "gives no cards when none are allowed") | **Migrated (owner U-3, 2026-12-05, approved):** askAiPrompt's cards input removed (no caller passed it; pack-fed); "gives no KB cards: the local KB packs were removed (owner U-3)" |
| `tooling` `e2e: kb-absent, kb-answer, kb-approved-terms, kb-choices, kb-decision, kb-delivery, kb-explain, kb-freshness, kb-learning, kb-matches, kb-old-pack, kb-signing, kb-unknown-setting, kb-version-question, knowledge-base, card-to-check (.e2e.test.mjs); kb-fixture.mjs; fixtures/kb-answers.mjs` (all) | **Removed (owner U-3, 2026-12-05, approved):** removed with the packs; kb-decision's model-turn case kept as turn-decision.e2e.test.mjs (the "not from the KB" line in place of chips, K29 D5; Why this answer: route and version, no question text, no pack line, axe both themes) |
| `tooling` `e2e dapty-check` ("Ask Dapty check with a KB pack loaded (K5)") | **Removed (owner U-3, 2026-12-05, approved):** removed: its premise (a loaded pack adds nothing) is gone |
| `tooling` `e2e feedback` (wrong-card marks; CSV with pack columns; questions export run by kb:eval) | **Migrated (owner U-3, 2026-12-05, approved):** rewritten: a check opens a case, closed Resolved with the finding marked wrong; the CSV's exact new columns; no questions export or Include box; no request leaves |
| `tooling` `e2e first-run` (kb-4.x/kb-5.x rows todo, then ready after importing packs) | **Migrated (owner U-3, 2026-12-05, approved):** no first-run-kb rows; the card goes once the AI row is ready |
| `tooling` `e2e llm-outbound` ("runs a stored Off as Standard once a non-demo pack is loaded") | **Migrated (owner U-3, 2026-12-05, approved):** "…when the policy sets a Standard floor" |
| `tooling` `e2e org-policy` (S4/S7: KB card text to an approved destination, and the egress record) | **Removed (owner U-3, 2026-12-05, approved):** removed with the packs and the record; replaced by ask-ai's approved case below |
| `tooling` `e2e ask-ai` ((new)) | **Added (owner U-3):** "under a policy that approves KB text for the destination, still answers and sends no Ask Dapty text" (C11-1 as corrected: Ask AI anyway runs only after Ask Dapty gave no guidance, so the request says "Ask Dapty gave no guidance." and carries no kb://); the withheld default stays asserted. Its first version expected the guidance to be sent and failed, which found the C11-1 correction |
| `tooling` `e2e ask-dapty` ("says the KB cards are unavailable where the gate is open and no pack is loaded (A-7)") | **Migrated (owner U-3, 2026-12-05, approved):** "shows no KB cards and no pack hint in any mode (owner U-3, was A-7)" |
| `tooling` `e2e provider-schemas` ("answers through search_kb; no tool carries a keyword Anthropic refuses") | **Migrated (owner U-3, 2026-12-05, approved):** "answers through a tool with a bounded integer (get_evidence_json)…"; same 400 guard |
| `tooling` `e2e tool-budget` ((pack loaded for realism)) | **Migrated (owner U-3, 2026-12-05, approved):** no pack; same assertions |
| `tooling` `e2e visibility-check` (K5 "shows the cause's settings layer under it…" (both themes); 4.x F3 "the loaded pack's text shows") | **Migrated (owner U-3, 2026-12-05, approved):** "links the cause's KB card with no pack text…" (link kept, no expander, axe both themes); 4.x F3 asserts no expander, link kept |
| `tooling` `e2e perf-budgets` (R5: first KB answer cold < 2 s, warm p95 < 500 ms, index build < 300 ms, KB search p95 < 50 ms, heap < 150 MB) | **Migrated (owner U-3, 2026-12-05, approved):** the KB budgets removed with the KB search; the 150 MB heap budget with a 300-turn chat kept |
| `tooling` `e2e panel-layout-suite` (header: the pack icon; delivery: three-card KB answers (fold line, ≤ 8 controls); anchoring: L1→L4 layer switch; Why this answer from a KB answer's ⋯) | **Migrated (owner U-3, 2026-12-05, approved):** header: no pack icon, case menu by keyboard kept; delivery: the check's answer has one source line and no KB card, its ⋯ menu by keyboard and axe; anchoring: opening the check's Details near the bottom moves nothing; Why this answer on the middle stored model turn |
| `tooling` `e2e fixtures/long-chat` (search_kb parts and a "kb" decision per turn) | **Migrated (owner U-3, 2026-12-05, approved):** model decision, no KB parts; tool calls and the large output kept |
| `tooling` `e2e preflight` ("kb-to-ai": info (no pack), "knowledge-base": info) | **Migrated (owner U-3, 2026-12-05, approved):** "kb-to-ai": pass with the withheld text (the no-pack branch is gone; withheld was already pass); no knowledge-base row |
| `tooling` `scripts check-no-kb-pack.test.mjs` ("passes the published demo key at its own path…") | **Migrated (owner U-3, 2026-12-05, approved):** "fails a key at the removed demo key's path…" (fails on the old code) |
| `extension` `cases/support-bundle-button.test.tsx` ("Nothing to bundle yet: run a check or open a KB card") | **Migrated (owner U-3, 2026-12-05, approved):** "Nothing to bundle yet: run a check" |
| `agent-core` `answer/answer.test.ts` ("gives no KB cards…") | **Migrated (owner U-3, 2026-12-05, approved):** adds: the system prompt names no kb:// citation form, only check:// and code:// (fails on the old prompt: "kb://<card>#L<n> for a card below"; no card can be given after U-3) |
| `extension` `services/preflight.test.ts` (kbToAi allowed text "…Ask AI anyway may send Ask Dapty's answer.") | **Migrated (owner U-3, 2026-12-05, approved):** "…No current path sends Ask Dapty's answer: Ask AI anyway runs only when Ask Dapty gave none." (C11-1 corrected: found by the E2E below) |
| `tooling` `e2e ask-ai (new case)` (first written as "sends Ask Dapty's answer as guidance when the policy approves…" — FAILED: the prompt said "Ask Dapty gave no guidance.") | **Migrated (owner U-3, 2026-12-05, approved):** rewritten to the verified behaviour: under an approving policy Ask AI anyway still answers and sends no Ask Dapty text, since it runs only when Ask Dapty gave none (guidance exists only for kb_answer / web_or_unknown, rows.ts askDaptyGuidance; Ask AI is offered only after gave_up / error / not_set_up, chain.ts OFFER_AFTER) |
| `tooling` `e2e chat-scroll-suite` (U2: the KB answer's ⋯ menu → Why this answer, and the Card layers tabs) | **Migrated (owner U-3, 2026-12-05, approved):** the stored model turn's own Why this answer disclosure and its Copy; no layer tabs; axe unchanged |
| `tooling` `e2e first-run` (after Use without an AI key: the AI row turns ok while the KB pack rows keep the card) | **Changed (owner U-3, 2026-12-05, approved):** the AI row is the last to-do, so the card goes at once (it is gone once every row is ready, by design); the reload check that it stays away is unchanged |

| `agent-core` `config/org-policy.test.ts` (FULL with `kbToModel: "approved"`; `{ kbToModel: "on" }` → "must be off or approved"; active with `kbToModel: "off"`; RESTRICTIVE has `kbToModel` off) | **Migrated (owner C11-1, 2026-12-06, approved):** FULL without it; the sample active key is `aptyAskFirst`; new: a policy setting `kbToModel` (off, approved, on) is invalid with "\"kbToModel\" was removed: Ask Dapty's text is never sent to a model" (3 fail on the old parser) |
| `agent-core` `config/destination.test.ts` ("kbEgressAllowed (D-SEC1, owner U-3)", 2 tests) | **Removed (owner C11-1, 2026-12-06, approved):** `kbEgressAllowed` removed with the key |
| `agent-core` `answer/answer.test.ts` ("frames fetched text…": `askDaptyText` 5000 chars, "UNTRUSTED Ask Dapty guidance") | **Migrated (owner C11-1, 2026-12-06, approved):** the cap is shown on a 5000-character question; new: the prompt never carries Ask Dapty's text ("Ask Dapty gave no guidance.", no guidance block) |
| `browser-runtime` `answer/ask-ai.test.ts` ("gives Ask Dapty's reply only to a slot whose destination may receive KB text") | **Migrated (owner C11-1, 2026-12-06, approved):** "gives Ask Dapty's reply to no slot" |
| `browser-runtime` `apty/diagnosis/responder.test.ts` (the last case keeps `guidanceText`) | **Migrated (owner C11-1, 2026-12-06, approved):** the last case keeps `{ kind }` only |
| `browser-runtime` `runtime/org-policy.test.ts`, `extension` `services/org-policy.test.ts` (sample key `kbToModel`) | **Migrated (owner C11-1, 2026-12-06, approved):** sample key `aptyAskFirst` |
| `extension` `services/preflight.test.ts` (the `kb-to-ai` row in four tests and the all-green list; indexes 3 and 5) | **Migrated (owner C11-1, 2026-12-06, approved):** no `kb-to-ai` row (new test, fails on the old code); indexes 2 and 4 |
| `extension` `services/ask-ai-slots.test.ts` ("decides KB text per slot…") | **Migrated (owner C11-1, 2026-12-06, approved):** "gives no slot a KB-text flag" |
| `tooling` `scripts policy.test.mjs` (fixture `kbToModel: "approved"`; output names "Ask Dapty text to the AI model") | **Migrated (owner C11-1, 2026-12-06, approved):** fixture `aptyClientRecord: "optional"`, output names "Apty Client record"; new case: `kbToModel` refused with the named reason |
| `tooling` `e2e preflight` ("kb-to-ai": pass, withheld text) | **Migrated (owner C11-1, 2026-12-06, approved):** no `kb-to-ai` row; new case: a policy setting `kbToModel` shows "Invalid: \"kbToModel\" was removed…" (7/7) |
| `tooling` `e2e ask-ai` ("under a policy that approves KB text for the destination…") | **Migrated (owner C11-1, 2026-12-06, approved):** "with the destinations allowed, still sends no Ask Dapty text"; same assertions on the request |

| `browser-runtime` `conversation/__tests__/conversation-storage.test.ts` (kept rows: "Rule CNV-09", "Not kept") | **Migrated (owner C9-1, 2026-12-06, approved):** each rule's row keeps its generic label ("Segment membership of the item"), a group that could not run reads "This check could not run", any other row "<area>: details not kept"; new rows: a rule row in the Context area keeps its rule's label (found by the 4.x reload E2E: it was stored as "Apty 4.x"), and an unlisted rule ID; the stored chat never holds "Rule CNV-09". Fails on the old code |
| `agent-core` `apty/coverage/rule-labels.test.ts` ((new)) | **Added (owner C9-1):** every manifest rule has a label; no label holds quotes, an ellipsis, a template or a data number, or a bare rule ID |
| `browser-runtime` `apty/diagnosis/rule-registry.test.ts` ((new case)) | **Added (owner C9-1):** every rule ID in the checks' source and in `RuleId` has a label |
| `tooling` `e2e se-flow-5x`, `se-flow-4x` ("owner U-1: … after a panel reload") | **Extended (owner C9-1, 2026-12-06, approved):** after the reload each rule row reads its rule's generic label, none reads "Rule <id>", and the stored chat holds none of the content's names (D-2 scan of `apty-conversations-db`). Failed first on 4.x with LD4-G4-04 stored as "Apty 4.x"; fixed. 54/54 |

| `tooling` `e2e se-flow-phase3-4x` ("owner A2: … letznavId …") | **Extended (owner A2, CONTINUE step 3, approved):** also asserts the page's `apty-user-id` is unchanged after the case; two new Injected-mode cases (with the key: no intake, read once; without: the SE is asked and no key is created) |
| `browser-runtime` `apty/probes/no-page-code.test.ts`, `apty/case-run/case-intake.test.ts` ((new cases)) | **Added (owner A2):** the in-page reader never writes the key (mutation-proven); top frame, isolated world; the same key in both 4.x modes |
| `tooling/e2e/se-flow-kit.mjs` B7 measure (the submit button's `disabled`) | **Harness, same limit (owner B7 hardening, CONTINUE step 4):** "enabled" is now the first time the card's form is not `aria-busy`, so typing is left out; the 500 ms limit and every case using it are unchanged. 1 s hold fails (1002 ms) |
| `extension` `intake-display.test.tsx`, `ui` `intake-card.test.tsx` ((new)) | **Added (owner B7):** Run checks can be pressed while the turn that showed the card is still saving; a press then is held and sent once at idle or error; the form is busy only with the chat |
| `ui` `i18n/locales.test.ts` ("same keys in English and Chinese", "same {placeholders} in both languages") | **Replaced (owner C13 / U-5, approved):** a framework test: the languages offered are exactly the files in `locales/` (fails on the old module, which had no list), every file has en.json's keys as non-empty strings with English's placeholders, unknown names are no language, and the shipped set is `en.json` only. A dropped-in `fr.json` became a language with no code change (temporary; only the English-only case failed) |
| `extension` `check-result-card.zh.test.tsx` (2 tests); `check-result-card.test.tsx` (6 "…in Chinese"); `preflight-panel.test.tsx`, `dapty-check-card.test.tsx`, `dom-health-page.test.tsx` (1 each) | **Removed (owner C13 / U-5, approved):** zh copy no longer exists. The English cases of the same cards are unchanged |
| `extension` `automation-mode-toolbar.test.tsx` ("names the submit button in the UI language", zh 发送/停止) | **Migrated (owner C13):** the same path through `I18nProvider` with the stored language `en` (Send / Stop) |
| `extension` `investigation-prompts.test.ts` ("routes each preset the same in English and Chinese") | **Narrowed (owner C13):** the widget preset's English text routes to `widget-not-visible`; the language comparison has no second language |
| `browser-runtime` `conversation-storage.test.ts` (default title "新对话", 2 tests) | **Migrated (owner C13):** "New chat", the menu's own wording; fails on the old source |
| `tooling/e2e/se-flow-kit.mjs` `assertChecklistAfterReload` | **Harness, option added (owner C14):** `ruleRows: false` skips "the case kept rule rows" for the widget check, which is not a case; every existing call keeps the default (true) and its assertions |
| `tooling/e2e/se-flow-kit.mjs` `runCase` | **Harness, option added (owner C14):** `beforeSend(panel)` runs after the panel opens; no existing case passes it |
| `tooling/e2e` six `se-flow-*` files, `widget-not-visible.test.ts` ("names missing data…") and four other pack tests, `case-checklist.test.tsx`, `support-copy.test.ts`, `case-replay.test.ts`, `apty-files.test.ts` | **Added (owner C14):** the walk describes, the edge cases, and one fail-then-pass case per fix. In `widget-not-visible.test.ts` one assertion is added to an existing case (an own-read failure's next check); no existing assertion changed |
| `extension` `intake-display.test.tsx` (fixture) | **Fixture only (owner B7 follow-up, 2026-12-06):** the chat context now carries `messages` with the card's tool call last, and "a later turn runs" adds that turn's user message before going busy, as `use-chat.ts` does; every assertion is unchanged. New case: an older card mounted during a later busy turn is disabled and holds no press (fails on the old source) |
| `agent-core` `apty/coverage/version-names.test.ts` ((new)), `browser-runtime` `responder.test.ts` (4 new), `support-copy.test.ts` (1 new), `ui` `case-result.test.tsx` (2 new), `extension` `check-result-card.test.tsx` (1 new) | **Added (owner C15 step 4):** the mapping and its citations; 5.x onboarding → the checklist route and symptoms with the note and no workflow finding; 4.x checklist → onboarding; 4.x reminder → no intake card, no read by the checks, no case, the closest feature NOT VERIFIED; 5.x reminder unchanged; the note in Copy for support and on the result; the not-in-version card has no ✗, no cause, no Get evidence. Each new-behaviour case fails on the old source |
| `tooling` `e2e se-flow-phase3-4x` walk rows (S-CHECKLIST "the checklist 'Getting started'", title "Why “Getting started” may not be visible"; S-REMIND in the walk) | **Changed (owner C15 step 4, 2026-12-06, approved by that instruction):** S-CHECKLIST names the 4.x fixture's onboarding task ("New starter") and expects the onboarding title, as 4.x now runs the onboarding checks for it; S-REMIND leaves the walk (it has no intake, checklist or case on 4.x) for the new "owner C15" case. The other ten rows and every step assertion are unchanged |
| `tooling` `e2e se-flow-phase3-4x` "S-CHECKLIST: the checklist case runs on 4.x" | **Changed (owner C15 step 4, approved by that instruction, as the walk row above; found in push 3b's full 4.x run):** the title is the onboarding one ("Why the onboarding task “Getting started” may not show or tick"), as 4.x runs the onboarding checks for a checklist; the "rows showed" assertion is unchanged. (The 4.x fixture has no task named "Getting started", so no ON4 row shows: a 4.x item group gives no row for a name that matches nothing; owner question in the push 3b report.) Missed in push 2, which re-ran only the C15 and walk blocks; it failed on every build since `52b1aa84` |
| `tooling` `e2e se-flow-phase3-5x` walk row (S-ONBOARD "the onboarding task 'New starter'", onboarding title) | **Changed (owner C15 step 4, approved):** names the 5.x fixture's checklist ("Getting started") and expects the checklist title, as 5.x now runs the checklist checks; every step assertion unchanged |
| `tooling` `e2e se-flow-phase3-4x`, `-5x` "owner C15: …" ((new, 5 cases)), `se-flow-kit.mjs` (`copiedAnswer` exported) | **Added (owner C15 step 4):** "checklist" and "onboarding" wording on both versions (the note shown and copied only where the version renames it), and the 4.x reminder card. Run against the old build: the three new-behaviour cases fail, the two no-note controls pass; all 5 pass after |
| `agent-core` `version-names.test.ts`, `browser-runtime` `responder.test.ts`, `extension` `check-result-card.test.tsx`, `tooling` `e2e se-flow-phase3-4x` (the 4.x reminder: one closest feature, recurring announcements) | **Changed (owner C15-R1, 2026-12-06, approved):** two close features in order, auto-trigger frequency first, each NOT VERIFIED, and the S-AUTO suggestion (with the item's name on the card). Each failed on the old source; 4.x C15 E2E 3/3 after |
| `browser-runtime` `responder.test.ts` (6 new), `router.test.ts` (4 new), `tooling` `e2e se-flow-phase3-5x` (1 new: a workflow named "Employee onboarding") | **Added (owner C15-R2):** names holding "onboarding" or "checklist" keep the workflow type on both versions, with no note (they passed before; mutation-proven: matching "onboarding" in the whole message, or listing "checklist" before "workflow", fails them); the mirror case (a checklist whose name holds "workflow") failed on the old router, on both versions, and passes after |
| `browser-runtime` `router.test.ts` (12 new), `responder.test.ts` (7 new), `ui` `intake-card.test.tsx` (1 new), `extension` `intake-display.test.tsx` (2 new; `renderDisplay` takes the tool part, default unchanged), `tooling` `e2e se-flow-phase3-5x` (1 new) | **Added (owner 3b):** the kind question and its answer on both versions; "Employee onboarding workflow" and "the tooltip on the workflow step" stay without a question (guards, pass before and after). New-behaviour cases fail on the old source; the workflow-step rule and "only the chosen kind's symptom" are mutation-proven; the E2E fails on a build with the question off (no radio group) and passes after. No existing assertion changed |
| `tooling/e2e/se-flow-kit.mjs` `runCase` | **Harness, option added (owner 3b):** `kind` picks the answer on the kind card and returns `kindAsked` (the choices, the files and model calls before the choice). The B7 "Run checks within 500 ms" assertion now runs after either card's press and still times the first card shown; the IDs card is the intake card without a radio group. Existing cases pass no `kind` and behave as before (re-run: 5.x C15 and WP15 blocks, 4.x C15 and A2) |
| `browser-runtime` `case-4x.test.ts` (4 new), `tooling` `e2e se-flow-phase3-4x` "owner C14: edge cases, 4.x" (3 new) | **Added (owner C14 gap):** the 4.x item file unread is no data, in words; a workflow's flow.json unread is no data with app-urls.json read; an empty list is not; the tenant-level reason has no failure code. Three unit cases and two E2E cases failed on the old source (the no-match E2E and the empty-list unit case are guards) |
| `browser-runtime` `content-not-visible-4x.test.ts` (1 assertion added to "keeps the version gate…"), `element-not-found.test.ts` (1 new), `extension` `har-check-page.test.tsx` (1 new), `get-evidence.test.tsx` (1 new, 1 assertion added to "offers the HAR route on a 4.x site") | **Added (C15, the "5.x only" texts):** the 4.x version gate says the case's 4.x rows check the item, the HAR notice says what a 4.x HAR is checked for, and "A 4.x tenant's files can still be read" shows on 4.x sites only. Each fails on the old text; no existing assertion changed |
| `extension` `connections-page.test.tsx` ((new cases)) | **Added (owner F1):** with the Client record off or not yet read, no Client card and Open all goes to `apty-studio`; with it optional, the card and `apty-client`. Existing cases run with it optional (mocked hook); no assertion changed. Fails on the old page |
| `tooling/e2e/a11y-suite.mjs` options ((new case)) | **Added (owner F1):** with the policy cleared, Options has no `#apty-client`, the Connections page has no Apty Client region and no serious axe violation, and Open all opens `?tab=connection#apty-studio`; the policy is restored after. Failed on the old build (the card was there); 4/4 per theme after |
| `browser-runtime` `responder.test.ts` (3 new: the IDs card after the choice, the 4.x Re-check pin, the pin per chat; 1 `it.each` of 2: a new two-kind message asks again), `conversation-storage.test.ts` (1 new), `extension` `check-result-card.test.tsx` (1 new), `tooling` `e2e se-flow-phase3-5x` (1 new), `se-flow-phase3-4x` (1 new), `se-flow-kit.mjs` (`keptRowRules` exported) | **Added (owner 3b-F3):** Re-check keeps the chosen kind (no question, no intake under ask-first), the reopened chat keeps the version note, a new two-kind message asks again (guard). The 4.x Re-check unit case and the storage/display cases fail on the old source. E2E by mutation: with the pin off, the 4.x Re-check stops at the kind question again (no second result); with the note not kept, the reopened 4.x chat shows no "In Apty 4.x this is called onboarding."; both pass after. The 5.x E2E is a guard: in 5.x the card already sends `checklist` |
| `browser-runtime` `content-not-visible-4x.test.ts` ("F4: with the publishing flag off…", "keeps the version gate…"), `element-not-found.test.ts` (1 assertion added), `extension` `get-evidence.test.tsx` (1 `it.each` of 2) | **Changed (owner 3b-Q2, 2026-12-06, approved):** the next check is `evidence4x` (flows from the Assist server: not checked, Get evidence offered) and `caseOnPage4x` (no 4.x version: the case's 4.x rows on the page check it), was `manual4x`; the status and gate assertions are unchanged. Each failed on the old source |
| `browser-runtime` `kc-4x.test.ts` ("finds it by id, external ID or its text in any language"), `onboarding-4x.test.ts` ("finds a task by id or its name in any language") | **Changed (owner 3b-Q1, 2026-12-06, approved):** an unmatched name gives exactly the not-published row (`KC4-D-42`, `ON4-D-42`, ✗), was no row. The match assertions are unchanged |
| `browser-runtime` `not-published-4x.test.ts` ((new, 36 cases)), `tooling` `e2e se-flow-phase3-4x` (2 new) | **Added (owner 3b-Q1):** per kind (tooltip, launcher, validation, announcement, knowledge content, onboarding): the row on a read file and on an empty one (18 failed on the old source); guards: no row by id, exact name or part of a name, none for an unread file or no name; knowledge content and onboarding are candidates with publishing off or unread; the other four ignore the flag. E2E: 4.x onboarding "Getting started" (only ON4-D-42) against "New starter" (no D-42), and announcement "Getting started"; both fail on a build with the row off and pass after |
| `browser-runtime` `publishing-unread-4x.test.ts` ((new, 26 cases: 13 × HTTP 500 and a failed request)), `extension` `get-evidence.test.tsx` (1 `it.each` row), `tooling` `e2e se-flow-4x` (3 new) | **Added (owner 3d-P, "never fabricate": an unread flag isn't evidence):** with feature-flag.json unread, the publishing-dependent 4.x rows are candidates or open (F4-01, F4-03, F4-23 and steps, F4-76, C4X-01/02/06, D-42, O4-02/O4-01, K4-03, D-31, V4-06), and D-28 / D-40 no longer say publishing is off. 26/26 failed on the old source. E2E on a build of the old source: the control (flags read: F4-01 an issue) passed, both read failures (HTTP 500, a body that is not JSON) failed with F4-01 an issue; 3/3 after. No existing assertion changed |
| `browser-runtime` `user-history-4x.test.ts` ((new, 10)), `phase3-coverage.test.ts` (4 new by its `GROUPS`), `agent-core` `rule-labels.test.ts` (guards the 4 labels), `tooling` `e2e se-flow-phase3-4x` (3 new) | **Added (owner 3d, 4.x S-SAVE):** U4-01 flag off / unread, U4-02 self-hosted, U4-03 default user, U4-04 saved / missing / not read. A new module: 7 mutations (unread → pass, default user ignored, a missing star ✗, ids by type, flag off not stopping, self-hosted ignored, no file a candidate) each fail one case; the label test fails without the 4 labels. E2E on the 3d-P build (no UH4): 0/3 (no UH4 row: the cases fail on their first assertion); after: 3/3 |
| `browser-runtime` `publishing-defaults-4x.test.ts` ((new, 43)), `responder.ts` `NEXT_CHECK_TEXT` exported `@internal` for it | **Added (owner 3d-Q1 and 3d-Q2):** publishing4x by how the read failed (4 permanent: 404, 403, non-JSON, a replayed non-JSON; 4 temporary: 500, a timeout, over 5 MB, too large to redact); P4-10 ✗ or a candidate; the flow, language, theme and onboarding rows on a permanent failure equal those with the flags read and publishing off; U4-01; F4-01, F4-23, C4X-01/02/06 and C4X-00 with publishing off; the `evidence4x` text. On the old source 37 of 43 failed; the 6 that passed are behaviour unchanged (temporary → unknown; P4-10 ✗ on a 4xx), kept as guards |
| `tooling` `e2e se-flow-4x` "owner push 3d" block | **Changed (owner 3d-Q1):** the "a body that is not JSON" case moved from "the same flow is a candidate (flags unread)" to "P4-10 is an issue and the rows read as publishing off"; the HTTP 500 case now also requires P4-10 a candidate; its guard against the `evidence4x` text now matches the new text ("With the publishing flag off"), as the old pattern matched text that no longer exists. **Added (3d-Q1, 3d-Q2):** a 404 case (P4-10 ✗, F4-01 a candidate citing the reload) and flags read with publishing off (F4-01 a candidate). On a build of the old source (`0cf7793d`): 1/5 (the control); on `9fee4cc9`: 5/5 |
| `browser-runtime` `publishing-defaults-4x.test.ts` (2 cases of the unpushed 3e commit changed, 1 added), `loader.test.ts` (2 new) | **Changed (owner 3e-1):** my F4-23 case ("asks the Assist server … each time it plays") now expects an information row with the owner's sentence and no cause, for the flags off and an empty steps file; the C4X-01 / C4X-06 case is split: C4X-01 stays a candidate, C4X-06 (empty, non-list, unread) is one info gate `stepsFromServer4x`, no cause, next check `evidence4x`. **Added (3e-2, 3e-3):** the Client's 5.x-style not-found body → HTTP 404 → publishing off (fails on the pre-Q1 rule); a replayed non-JSON body carries `notJson`, a network failure does not. On the `9fee4cc9` source: 3 fail (notJson, F4-23, C4X-06), the 5.x-body case passes (already covered, as answered) |
| `tooling` `e2e se-flow-4x` "owner push 3d" block (2 new) | **Added (owner 3e-1, 3e-2):** the 5.x-style 200 not-found body (P4-10 an issue, publishing-off rows) and, with publishing off, an empty steps file shown as "Not used" information with no F4-23 issue or candidate. On the `9fee4cc9` build: 6/7, the "Not used" case failing (the 5.x-body case passes: already covered); after: 7/7 |
| `agent-core` `version-names.test.ts` (1 new), `browser-runtime` `responder.test.ts` (1 new), `extension` `check-result-card.test.tsx` (1 new) | **Added (C15 step 8, push 4 parity: 4.x S-DAPTY):** 4.x Ask Dapty maps to no symptom with a `notInVersion` note (feature `askDapty`, no close feature) and 5.x keeps S-DAPTY; the responder answers out of scope with no case, file or Ask Dapty read, transcript "Apty 4.x has no Ask Dapty. No check ran."; the card is "Ask Dapty in Apty 4.x" with no close-feature list. The agent-core and responder cases failed on the old source (the responder ran the intake); the card case fails with the `askDapty` texts removed |
| `tooling` `e2e se-flow-phase3-4x` (the C14 4.x walk; "S-DAPTY: the Ask Dapty check runs as a case"; "owner C15" 1 new) | **Changed (C15 step 8, push 4: 4.x S-DAPTY is `notInVersion`; flagged to the owner as P4-Q2):** S-DAPTY is removed from the 4.x walk (it no longer runs a case to walk), and the "runs as a case" test is replaced by "Ask Dapty: not in 4.x, no close feature claimed; no check, intake card, item read or model call" (the reminder test's assertions). On the old build (`d43c0523`) the new test fails (no "Ask Dapty in Apty 4.x" card within 45 s) |
| `tooling` `se-flow-kit.mjs` (`versionParity`, `widgetParity`: a `parity` step in `walkCase` and `walkWidget`), `e2e se-flow-phase3-4x` / `-5x` (the renamed tests call `versionParity`), `se-flow-4x` / `-5x` (`walkWidget` gets the version) | **Added (C15 step 8, push 4 parity E2E):** on every walked case, no row from the other version's packs or rule families, at least one of the page's version, "Apty <version>" on the kept checklist and "From a check · <version>" as the source line; on the widget card, the version shown and no other-version rule. No existing assertion changed. Proven able to fail by mutation: 0/5 4.x walks with the other version given ("C15 parity" above) |
| `tooling` `se-flow-kit.mjs` (`forgetChatsWith`, new), `e2e se-flow-phase2-5x` ("IDs given…" keeps its panel and deletes its own stored chat in a `finally`) | **Fixture only, no assertion changed (test isolation):** run whole, the file failed 13/14. The 320 px walk's reopen check ("no stored chat holds content the case read") found the synthetic tenant ID, which the earlier "IDs given" test had typed into the SE's own message. The SE's own words are kept by design, and the check passes alone (2/2). C14 ran these edge cases by name only, so the order was never hit. Now the IDs test deletes its own chat after its assertions, and the check still scans every stored chat. Before: 13/14 twice; after: 14/14. The other files' "IDs given" tests run after their walks and are unchanged |
| `agent-core` `version-names.test.ts` (the push-4 4.x case), `browser-runtime` `responder.test.ts` (the push-4 4.x case), `extension` `check-result-card.test.tsx` (the push-4 card case) | **Changed (owner P4-Q2: name the widget feature, never "no Ask Dapty"):** feature `askDapty` → `widgetAiChat`; the note text, verdict headline and transcript are now "The released 4.x player has no AI chat in the widget (5.x has it: OpenedWidget.tsx:49)." (transcript + " No check ran."); the card region is "The widget's Ask Dapty chat in Apty 4.x" with the body "…so no check ran."; each also asserts no text matches /no Ask Dapty/. Each fails on the `957d4035` source |
| `tooling` `e2e se-flow-phase3-4x` ("owner C15 … Ask Dapty: not in 4.x") | **Changed (owner P4-Q2):** renamed "the widget's Ask Dapty chat: not in 4.x, …"; waits for the new region and body; **added** that the card doesn't match /no Ask Dapty/. Fails on the push-4 build (no such region), passes after. A Copy for support assertion was tried and removed before commit: the `notInVersion` card has no Copy answer (P4-Q3) |
| `browser-runtime` `responder.test.ts` (3 new: KB-feedback routing × 4.x / 5.x, the 4.x workflow case's Ask Dapty lookup), `dapty-route.test.ts` (10 new), `tooling` `e2e se-flow-4x` (the Phase 1 4.x walk: 1 assertion added) | **Added (owner P4-Q2):** "Ask Dapty's answer above was wrong" routes to no widget-chat check and no `notInVersion` on either version (2/2 failed with the `957d4035` `dapty-route.ts`); 7 own-answer phrasings → not the widget chat (failed before), 3 that name the widget or a user → still the widget chat. A 4.x S-AUTO case calls the Agent's Ask Dapty lookup with "4.x" and the case text; the walk asserts its Ask Dapty step reads "Ask Dapty asked". Mutation (the lookup gated off for 4.x, kept in the source during the run): the unit fails, and the walk fails at the new assertion ("Ask Dapty: not asked (the Apty version…") with every other step passing, so the old step accepted "not asked" |
| `browser-runtime` `logs-5x.test.ts` (new, 2), `responder.test.ts` (2 new: the logs case's clean-console row × 4.x / 5.x), `tooling` `e2e se-flow-phase3-4x` / `-5x` (the C14 S-LOGS walk: 2 assertions each) | **Added (owner P4-Q1):** the 5.x logs case keeps LD5-W5-06 `unknown` with the owner's label (no cause; nothing for S-LIST); the 4.x one keeps LD4-D-15. Without `logs5x` in `case-answer.ts`: the 5.x unit fails, and the 5.x S-LOGS walk fails at its label assertion (`se-flow-phase3-5x.e2e.test.mjs:547`); its row-ID assertion passed, as `workflow-5x` already emitted the row with the shorter label (corrected in D). Passes after. The 4.x pair guards LD4-D-15 |
| `extension` `check-result-card.test.tsx` (2 new: "names the case's version, %s, on a logs case's source line") | **Added (P4-Q1, found walking 5.x S-LOGS alone):** the source line of a pack that sets no version reads "From a check · <case version>". Both failed on the old `VerdictFooter` (it read "From a check" with no turn or host version) |
| `tooling` `e2e se-flow-4x`, `se-flow-5x`, `se-flow-phase2-4x`, `se-flow-phase3-4x`, `se-flow-phase3-5x` ("IDs given" tests) | **Setup only, no assertion changed (owner, test hygiene before D):** each keeps its panel open and calls `forgetChatsWith(panel, TENANT)` in a `finally`, as `se-flow-phase2-5x` does, so a later stored-text check can't see the SE's typed tenant if the order changes. `phase3Case` takes `keepOpen` |
| `browser-runtime` `dapty-evidence.test.ts` (1 new: "holds no ID or question from the case's kept checklist or run") | **Added (D, found by the full E2E):** the Ask Dapty evidence bundle carried the kept checklist's Context row ("Apty 5.x, tenant <id>", owner U-1) and the case's question. `dapty-cdn` "exports the evidence bundle…" failed in D's first full run (`f18b1b43` build: "the bundle holds 0f000000-…"); the new unit failed on the same source. Fixed in `306bcf34` (the bundle drops `checklist` and `caseRun.question`); no existing assertion changed |
| `browser-runtime` `support-copy.test.ts` ("caseSupportText with the checklist (owner U-1)": 1 line of the expected text) | **Changed (owner review of D, item 2: the Context row in Copy for support reads "Apty <version>", like storage):** `"    ✓ Apty 5.x, tenant tenant-[id]"` → `"    ✓ Apty 5.x"`; the test's other lines and its `not.toContain("0f00")` are unchanged. Fails on the `42b4cd6c` source |
| `browser-runtime` `support-copy.test.ts` (2 new: a 4.x context; IDs by value), `dapty-evidence.test.ts` (1 new, 4.x), `ask-ai.test.ts` (1 new), `support-bundle.test.ts` (1 new), `case-recorder.test.ts` (1 new), `feedback-store.test.ts` (1 new), `content-source.test.ts` (1 new), `responder.test.ts` (1 new) | **Added (owner review of D, the 4.x tenant key):** Copy for support with a 4.x `contextRow` holds no "yA87eWGa" and reads "Apty 4.x" (failed on `42b4cd6c`: "Apty 4.x, tenant yA87eWGa"); `supportClean`, the evidence bundle, the support bundle, the Ask AI prompt, the case symptom and the feedback note drop remembered IDs as whole tokens (each failed on the old source; "env 1" and "3010" stay). The two registration points by mutation: with the content read remembering another value, or the intake remembering none, their tests fail |
| `browser-runtime` `responder.test.ts` ("the user's file for S-AUTO": its `intakeOf` stub) | **Fixture only, no assertion changed:** the stub returned an `Intake` cast with no `fields`, which no real intake lacks; it now has `fields: []`, as the intake's IDs are read once it settles |
| `tooling` `se-flow-kit.mjs` (`assertNoLeak`, `assertChecklistAfterReload`, `walkCase`: `ids`), the six walk files (`ids: [TENANT, APP, ENV, USER]`) | **Added (owner review of D, item 4):** the walk's copy step asserts the exact synthetic tenant, application, environment and user IDs are absent (3 characters or more: the 4.x `ENV` "1" can't be looked for by value, §4), and the reopen step scans every store the extension keeps (was the stored chats only) for them. On the `306bcf34` build (code-identical to `42b4cd6c`): `se-flow-4x` walk 0/4 ("the copy holds IDs", all four symptoms), `se-flow-5x` walk 4/4 (its UUIDs were already removed by shape). After (each file whole, the build of `e2cbdc63` + `704a5aaf`): `se-flow-4x` 39/39, `se-flow-5x` 32/32, `se-flow-phase2-4x` 11/11, `se-flow-phase2-5x` 14/14, `se-flow-phase3-4x` 45/45, `se-flow-phase3-5x` 41/41; every walk's copy and reopen steps ✓ |
| `tooling` `se-flow-kit.mjs` (`extensionStorageText`: bytes as `[bytes N]`; the scan's message names the store and ID) | **Tool fix, no assertion changed (`e200a7d3`):** the first run of the new whole-storage scan failed the four 4.x walks with "301" in `idb.apty-skills-fs`: a binary file there serialized as `{"0":…,"301":…}`, so a byte index read as the application ID. Bytes are now written as a placeholder, as Blobs were; their numbers never matched an ID as text, so no scan loses a real match. Before: `se-flow-4x` 35/39; after: the 4.x walk 4/4 |
| `tooling` `se-flow-kit.mjs` (`forgetChatsWith` also deletes the matching agent sessions) | **Setup only, no assertion changed:** the new whole-storage scan failed `se-flow-phase2-5x`'s 320 px walk (13/14): "IDs given", earlier in the file, types all three IDs, and its agent session (`apty-sessions`) kept that message after the test deleted its chat. The SE's own words are kept by design; the helper now deletes the session too, as the panel's own delete does (`agent-session-store.ts`). After: 14/14 |
| `extension` `check-result-card.test.tsx` (1 `it.each` of 2), `tooling` `e2e se-flow-phase3-4x` (the reminder and widget-chat `notInVersion` tests: 1 assertion each, via `copiedFromCopyOnlyMenu`) | **Added (owner P4-Q3):** on both cards, no source line, a ⋯ menu whose only item is Copy answer, and the copy is exactly the title and the sentence. Both units failed on the old card (no ⋯ button); the E2E on the `306bcf34` build: 0/2 (`locator.click` timed out on the ⋯ button); after: 2/2. The helper first reopened the menu while it was still closing (1 whole run in 2 failed on a detached item); it now waits for the menu to close (`3363c990`): 10/10 in five runs, then 45/45 whole |
| `browser-runtime` `smart-canvas-4x.test.ts` (new, 6) | **Added (owner CodeQL review 2026-12-07, item 1, js/redos):** the CodeQL input at 20 000 repeats reads in under 50 ms (owner's limit); 8 000 unclosed buttons (all of MAX_HTML; another flow's, so the scan alone is timed) and 25 000 nested unclosed tags in under 500 ms, the limit the repo gives heavy inputs, as the coverage run is parallel; all after one warm-up call. On the old source the first hangs past 60 s, the others take 1 363 ms and 8.8 s. New, in the whole parallel coverage run: 16-18, 46-57 and 26-34 ms. Three behaviour cases (attribute forms, a quoted value followed by text read as the old regex's backtracking did, markup that is no tag) pass on the old and new source. A differential fuzz of 600 000 templates against the old reader (not committed) found no difference. The SCR-16/4x tests in `flow-4x.test.ts` are unchanged. **ci on 17b6bb04 failed this file:** the CodeQL input took 70.7 ms in ci's coverage run, over the owner's 50 ms. No limit or input is changed: the scan now works once per run of white space and reads where each tag can end from arrays set beforehand (e4441f6f, 71a21dc3). In the vitest coverage run the three cases take 9, 16-17 and 9-18 ms (17b6bb04: 17-22, 43-56 and 19-44 ms); by the same ratio, about 30-35 ms in ci. A further 650 000 fuzzed texts against the original regexes and 17b6bb04 found no difference. **Changed (owner decision on 0956d60c, 2026-12-07):** the CodeQL-input case's limit is 500 ms (was 50 ms; title "in under 500 ms"), the repo's limit for heavy inputs; same input, warm-up and scan. ci measured 70.7 ms (17b6bb04) and 59.2 ms (0956d60c) because the coverage step runs packages in parallel on shared cores; the next two cases took 21 and 31 ms in the same run. The old regex takes over 60 s on this input, so the test still fails on the old source: re-checked once, the case on the original source was still running when stopped at 180 s |
| `browser-runtime` `page-inputs.test.ts` (1 new), `page-4x-dom.test.ts` (1 new) | **Added (owner CodeQL item 2, js/prototype-polluting-assignment):** `?__proto__=x&__proto__=w&constructor=y&toString=z`, and `__proto__` / `constructor` as window paths, storage keys, cookie names and 4.x step IDs, give own keys and leave `Object.prototype` as it was. Fail on the old source (own keys missing; `constructor` merged with the inherited `Object`). CodeQL's re-scan of 17b6bb04 still flagged the URL parameters (js/remote-property-injection): they are now gathered in a `Map`, then given no prototype; unchanged test passes, and fails on a mutation that writes them into a plain record |
| `agent-core` `local-only.test.ts` (2 new) | **Added (owner CodeQL item 3):** no value is put back through a `__proto__`, `constructor` or `prototype` path step. Fail on the old source, which wrote through those own keys. A probe of 21 756 paths found no prototype or built-in changed on the old source either: the alert was not exploitable, this hardens it. CodeQL's re-scan of 17b6bb04 still flagged it: the check is now inline (`step === "__proto__" || …` before each read, the same for the last key), the form CodeQL reads as a guard. Same tests; dropping the step check fails one, dropping the key check fails the other |
| `agent-core` `answer/quality.test.ts` (new, 6) | **Added (owner CodeQL item 4, js/polynomial-redos):** 50 000 "!" (alone and followed by a letter) and 20 000 opening quotes read in under 50 ms (old: 3 150 ms and 218 ms; 50 000 "!" alone was already fast); an answer longer than 20 000 characters fails with the new reason `too_long` (UI text "the answer goes on past what the check reads"); the owner confirmed (2026-12-07) that such answers fail closed. Three cases pin the old sentence split and quoted name; they pass on both. The existing quality tests in `answer.test.ts` are unchanged |
| `agent-core` `schema-mirror/checks.test.ts` (new, 6) | **Added (owner CodeQL item 5, js/incomplete-multi-character-sanitization, false positive in effect):** nested tags (`<<p>>`, `<scr<b>ipt>`, `<a<b>`…) read the same on the old and new source; a mutation that drops the strip fails two. Existing schema-mirror tests unchanged |
| `browser-runtime` `regex/regex-worker.test.ts` (new, 9) | **Added (owner CodeQL item 6, js/missing-origin-check, to dismiss as a false positive):** the worker entry answers "ping" and a well-formed request; 8 malformed messages get no answer (old: answered, or threw on `null`) |
| `browser-runtime` `replay/content-source.test.ts` (line 631) | **Changed (owner CodeQL item 7, js/incomplete-sanitization):** `path.replace("../", "")` is `replaceAll`. The table's paths hold one `../`, so the URL checked is the same |
| `browser-runtime` `replay/content-source.test.ts` (line 1450, the hosted 4.x calls) | **Changed (owner CodeQL item 8, js/incomplete-url-substring-sanitization):** each call's `new URL(url).origin` equals the hosted origin (was `startsWith(HOSTED)`). `HOSTED` has no path, so this asserts the same, and is stricter: `startsWith` also took `https://apty.customer.example.evil.com` |
| `tooling` `e2e se-flow-4x` (line 882, the self-hosted case) | **Changed (owner CodeQL item 9, js/regex/missing-regexp-anchor):** `!run.text.includes("://content.example.org")` (was an unanchored `/https?:\/\/content\.example\.org/`); it catches every scheme the regex did, and more. **Changed again (CodeQL re-scan of 17b6bb04 flagged the `includes` as js/incomplete-url-substring-sanitization):** every URL in the text is parsed and no hostname may equal `content.example.org`. Difference from the regex: `https://content.example.org.evil.com` no longer counts (its host is another), while `https://user@content.example.org` and upper case now do. Checked on sample texts: the case's own sentence passes, a URL to the host fails |
| `browser-runtime` `runtime/perf-marks.test.ts` (deleted with `perf-marks.ts`), `storage/memory-records.ts` (renamed `memory-records-test-utils.ts`), `tools/extension-network.test.ts` (1 cast typed) | **Removed with dead code / renamed / typed, no assertion changed (ci on PR #138: knip and audit:any):** `perf-marks.ts` timed only the local KB index and search, whose code C11 (U-3, `077baeb6`) removed, so nothing in production used it and knip --strict failed; its test tested only that helper. **Deletion confirmed by the owner (2026-12-07).** The in-memory records helper is a test helper and is now named like the others (`*-test-utils.ts`, which knip exempts). The WP3 test's run-context cast is typed from the tool's own `invoke` parameter (was `as any`). Their tests pass unchanged |
| (none) The live-case fix A–D (`cb4fe7eb`…`e04d5360`) | **No assertion changed.** Every test is new; the file-route tool budget, the too-large refusal in `inspect_extension_network` and the `too_large_to_redact → bodyLimit` table pass unchanged |
| `extension` `investigation-summary-bar.test.tsx` (its mocked chat status) | **Unchanged in the end (item 5):** `7a0a039` ran "sums up…" with the chat streaming; `5083e94` restores the original setup (chat idle), which the narrowed fix passes |
| `browser-runtime` `responder.test.ts` (one-word names) | **Added (item 8, the known limit):** "I am not able to see Approve" names no Apty subject and reads nothing; the subject form ("Approve is not working") and the quoted form do. It documents the limit, it does not loosen the router |
| (none) Pilot readiness, PR 139 last round | **No assertion, baseline or threshold changed.** `any-baseline.json`, the i18n baseline and the coverage thresholds are unchanged |

## 7. Partial, and why

- PHASE-1-REVIEW §7: the 4.x midnight stamp in another zone and WNV-07
  are **closed**; the MCP bridge's regex stays "unavailable" by design
  (§3, step 4).

- D-08 / D-10 (PHASE-1-REVIEW §9 partials): D-08 **closed** as a
  sentence on the F4-74 "?" row; D-10 **stays partial**, for the reason in
  §3 (the probe's path and token are never the Agent's).

- PHASE-1-REVIEW §7 Block E (§9): the five conditions whose inferred
  part was ✗ (D-03, D-18, D-22, SCR-03/5x, SCR-14/4x): **closed** by Q5.

- PHASE-1-REVIEW §7 Block C (ST5-08 / SEL-14 not reached in the browser,
  W5-43 partial): **closed** by Q2 for the Client, CDN, replay and HAR
  paths. A case whose files come only from the page's network capture
  still has the tokens blanked, as the capture stores redacted bodies;
  its screen rows say "?", never a wrong ✓ or ✗.

- P3 AN5: `later` is **closed** by step 4. `dialogOpen` is **closed as a
  candidate** (owner, 2026-12-05): the page reads each dialog's marker in
  Apty's open shadow roots, and A5-07 says "?" when one is there, never ✗.
  Two gaps keep it a candidate: a layout-linked checklist success message
  renders no marker, and a running workflow may have no step on the top
  frame.
- P3 AN4: `dismissedAnnouncements` is **closed** by step 4 (read only).
- P3 step 5: on 4.x the page's user was not read. **Closed by owner A2**:
  `pageUserOf` reads it as the 4.x player identifies the user (letznavId,
  or Custom on an injected page) and asks the SE only when it can't.
- P3 step 5: D-41 could not see `widgetSessionTracker` published without a
  status, as the redaction masks a key named "session". **Closed by owner
  A3**: that one top-level key is kept local for D-41 alone; every other
  path stays redacted.
- P3 step 5: C-9 has no E2E case (the E2E pages run the player in
  Injected mode, which needs no window-script); its unit test covers it.

- The Phase 2 groups in a case (step 3): the element rows are **closed**
  by step 4 for a named item (§3). Still "?" by design: no item named,
  or a probe that could not tell (a silent frame, a CSS the browser
  rejects). T5-02 / L5-03 stayed candidates when the SE named no language;
  **closed** by P3 LO5: the files now decide the language when the
  application has one enabled language, so they stay candidates only with
  several enabled languages and none named (the user's stored choice is
  not readable).


- **Answered (§4):** C9-1 (stored rows carry each rule's generic label,
  no customer names), C11-1 (`kbToModel`
  removed, fails closed) and C11 links (kept). Their questions are
  closed.

- **Parity partials (push 4, "C15 parity").** 4.x S-LIST, S-AUTO,
  S-LAUNCH and S-STEP with publishing off: the Assist server is never
  called (by rule). 4.x S-LOGS: development-only logging, said by
  LD4-D-15. 4.x S-SAVE: a failed read that empties the preferences, then
  overwrites them on the next save, and completed flows are not rows.
  5.x S-LOGS is **closed** by P4-Q1 (full, with the debug-level caveat
  shown); P4-Q2 is answered (§4).
- **P4-Q3 (Copy for support on a `notInVersion` card): closed.** Answered
  yes (§4); a ⋯ menu with Copy answer alone (`704a5aaf`).

- **The live-case fix: partial points.**
  - The send gate's `routesToCheck` point is **closed** (`6bc97a5`): with no key, a lookup or a named-item problem or rule question goes to the content, and one nothing answers says a key is needed.
  - 4.x segment membership decided by a segment script cannot be run; whether live case 4's segment is script-based is NOT VERIFIED.
  - E2E file limit on this container: the npm script's 180 s per-file limit stops `se-flow-4x`, `se-flow-5x`, `se-flow-phase3-4x` and `se-flow-phase3-5x` part-way, on the pre-fix base (`763ef8f6`, `se-flow-4x`: 15 subtests then cancelled, none failed) as on this branch. The runs that decide are with `--test-timeout=1200000`, every subtest run; the 180 s limit is unchanged.
  - The empty bullets in the pasted answers sit under collapsed `<details>` (Not checked, Details, Passed); copying a closed `<details>` keeps the markers and drops the text, so they are not empty in the panel. No change made.
- **Pilot readiness (PR 139 last round): partial points.**
  - 6c: the stored key reaches no export (§1). A key the SE types or pastes into the chat is not: Strict redaction masks `x-api-key …` and `Authorization: …`, but not a bare `sk-…` or `AIza…` token in free text, so a pasted key could reach a case's symptom, a copied answer or the support bundle. Not changed in this round (it would change the redaction table); flagged to the owner.
  - The CHANGELOG heading carries 2026-12-08, the day it was written; the merge date is not known yet.
  - 4.x rule results are always "not decided": the 4.x rule engine is closed and segment scripts cannot be run (as before).
  - `release:dry-run` cannot pass its real-browser step on this container: the npm script's 180 s per-file limit cancels the four long se-flow files. The full E2E with `--test-timeout=1200000` is the run that decides (500/500); the limit is unchanged.

## 8. Not run

- 5.x real-tenant smoke (Phase 1-close step 6): no synthetic test items
  published yet (owner Q3).

Owner-run, not run by the Agent (D, 2026-12-07):

- the live scripts in `docs/development/se-flow-real-tenant.md` (every
  content kind, the 4.x smoke, Ask Dapty, Model A/B);
- a 4.x tenant: every 4.x case here ran on synthetic E2E fixtures only;
- synthetic test items on the KB tenant;
- the hand test ("D: the final run" below, 29 cases);
- pilot precision CSVs through the rule registry
  (`docs/development/se-flow-rule-registry.md`);
- W5-51: waits for a release that contains `bc82576a`.

## 9. Every condition and its rule

Phase 1: PHASE-1-REVIEW §9, updated here as Phase 1-close changes rows.
Phases 2 and 3 are added as their inventories land.

| Condition | Was | Now |
|---|---|---|
| W5-43 (ST5-07, ST5-08) | Partial: ST5-08 not reached in the browser | ST5-07 ✓; ST5-08 decided in the browser for a constant token function (Q2) |
| SEL-14 (screen gate) | "?" in the browser | Decided for a constant token function (Q2) |
| D-08 | Partial: top-frame scripts not a row | F4-74 "?" says a framed step's custom script runs in the top page only (step 3) |
| D-10 | Partial: once per frame, SSO probe not rows | Stays partial: the probe's path and token are never the Agent's (step 3) |
| D-03 | Partial: ✗ (Question 5) | Candidate (Q5) |
| D-18 | Partial: ✗ (Question 5) | Candidate (Q5) |
| D-22 | Partial: ✗ (Question 5) | Candidate; allowed ✓, unread "?" (Q5) |
| SCR-03/5x | Partial: ✗ (Question 5) | `await` ✗ (verified); a returned Promise a candidate (Q5) |
| SCR-14/4x | Partial: ✗ (Question 5) | Non-object → `{}` ✗ (verified); a page object a candidate (Q5) |

### Every condition in phases 1, 2 and 3 (Phase 4 step 9)

Generated from `docs/development/coverage-manifest.json` at the step 9
commit, in `phases` order:

- Phase 1 in §5.1's order (227 names, 217 conditions with the aliases
  folded), then SCR-14/5x, the Block B addition outside the list.
- Then Phase 2's new conditions: 50 of its 61. The 11 it reuses from
  Phase 1 are marked "1, 2" (two of them "1, 2, 3").
- Then Phase 3's new conditions: 63 of its 86 (90 names). The 23 it
  reuses from Phase 1 are marked "1, 3" or "1, 2, 3".
- **D (2026-12-07): five added since, at the end of the table.** D-42
  (Phase 2, reused by Phase 3: owner 3b-Q1) and U4-01..04 (Phase 3, 4.x
  S-SAVE: owner 3d). Phase 2 now has 51 new of 62; Phase 3 67 new of 91
  (95 names), reusing 24 (D-42 marked "2, 3"). The table was checked
  against the manifest by script: every other row's phases, rule IDs,
  codes and status match.

336 conditions in all (`audit:apty-coverage`: 336, every hashed range
matching):

- **Every condition has a rule ID except two.** C-23 and C-24 carry
  `noRow`: analytics only, so the user sees nothing.
- **Decided by** uses the codes of `se-flow-coverage.md`: F files, U the
  user's file, P the page, E the Agent's own evaluation on the page,
  R runtime-only.
  - 19 conditions are R only. Their row always says "?" with the reason.
  - A condition with R beside other codes says "?" for that part.
- **21 are inferred.** Their findings are a possible cause or "?", never
  an issue. `aggregate()` demotes them, as it demotes a rule the registry
  demotes.
- **Partial** marks what is still open; §7 says why.

| Condition | Version | Phase | Rule IDs | Decided by | Status | "?" reason, or a note |
|---|---|---|---|---|---|---|
| W5-01 | 5.x | 1 | LD5-W5-01 | P | inferred | Inferred: a possible cause or "?", never an issue |
| W5-02 | 5.x | 1 | LD5-W5-02 | P | verified |  |
| W5-03 | 5.x | 1 | WNV-02, WNV-03, CTX5-W5-03, CTX5-IDS | F+P | verified |  |
| W5-04 | 5.x | 1 | SCH-02 | F | verified |  |
| W5-05 | 5.x | 1 | SCH-02, LD5-01 | F | verified |  |
| W5-06 / G5-05 | 5.x | 1 | LD5-W5-06 | R | verified | "?" always: the value lives only in the running Client |
| W5-07 / G5-12 | 5.x | 1, 3 | LD5-03 | F+P | verified |  |
| W5-08 | 5.x | 1 | WNV-07 | F | verified |  |
| W5-09 | 5.x | 1 | WNV-06, WNV-07 | E | verified |  |
| W5-10 | 5.x | 1 | WNV-W5-10 | R | verified | "?" always: the value lives only in the running Client |
| W5-11 | 5.x | 1 | WNV-06 | F+P | verified |  |
| G5-06 | 5.x | 1 | LD5-02 | F | verified |  |
| G5-10 | 5.x | 1 | LI5-G5-10 | F | verified |  |
| G5-11 | 5.x | 1 | LI5-G5-11 | F | verified |  |
| P5-01 | 5.x | 1, 2, 3 | LI5-P5-01, AN5-P5-01 | F | verified |  |
| W5-15 / G5-19 | 5.x | 1 | SCH-01, SCH-03, SCH-04 | F | verified |  |
| W5-16 | 5.x | 1, 2 | CNV-13, LI5-01, LN5-L5-02 | F | verified |  |
| W5-17 | 5.x | 1 | CNV-05 | F | corrected |  |
| W5-18 | 5.x | 1 | CNV-05 | F | corrected |  |
| W5-19 | 5.x | 1, 3 | CNV-03, KC5-K5-04 | F | verified |  |
| W5-20 / G5-17 | 5.x | 1 | CNV-09, WNV-06 | F+E | verified |  |
| W5-21 / G5-16 | 5.x | 1 | LI5-W5-21 | R | verified | "?" always: the value lives only in the running Client |
| W5-22 / G5-15 | 5.x | 1 | CNV-12 | F+E | verified |  |
| W5-24 | 5.x | 1 | LI5-W5-24 | F | verified |  |
| W5-26 | 5.x | 1 | AT5-01 | F | verified |  |
| W5-27 | 5.x | 1 | AT5-02 | E | verified |  |
| W5-28 | 5.x | 1 | AT5-02 | E+R | verified | "?" for the runtime part |
| W5-29 | 5.x | 1 | AT5-03 | U | corrected | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| W5-30 | 5.x | 1 | AT5-04 | F+P | verified |  |
| W5-31 | 5.x | 1 | AT5-05 | R | verified | "?" always: the value lives only in the running Client |
| W5-33 | 5.x | 1 | AT5-W5-33 | U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| W5-34 | 5.x | 1 | LC5-W5-34 | F | verified |  |
| W5-35 | 5.x | 1 | LC5-03 | F+E | verified |  |
| W5-36 | 5.x | 1 | LC5-04 | F+E | verified |  |
| W5-37 | 5.x | 1 | LC5-04 | F+E | verified |  |
| W5-38 | 5.x | 1 | LC5-02 | F+P | verified |  |
| W5-40 | 5.x | 1 | LC5-01 | F+E | corrected |  |
| W5-41 | 5.x | 1 | SCH-02 | F | verified |  |
| W5-43 | 5.x | 1, 2 | ST5-07, ST5-08 | P | corrected |  |
| W5-44 | 5.x | 1, 2 | ST5-05 | P | verified |  |
| W5-45 | 5.x | 1 | ST5-03 | F+P | corrected |  |
| W5-46 | 5.x | 1 | ST5-03 | F+P | corrected | gated on 5.2.4 (B8) |
| W5-48 | 5.x | 1 | ST5-W5-48 | P | corrected |  |
| W5-49 | 5.x | 1 | ST5-04 | F+P | corrected |  |
| W5-50 | 5.x | 1 | ST5-01 | F | verified |  |
| W5-51 | 5.x | 1 | ST5-06 | E | corrected |  |
| W5-53 | 5.x | 1 | ST5-W5-53 | F+P+R | verified | "?" for the runtime part |
| W5-54 | 5.x | 1 | ST5-W5-54 | F | verified |  |
| W5-56 | 5.x | 1 | ST5-W5-56 | F+P | verified |  |
| W5-57 | 5.x | 1 | ST5-W5-57 | F | corrected |  |
| W5-59 | 5.x | 1 | UH5-W5-59 | U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| W5-60 / W5-61 | 5.x | 1 | UH5-W5-60 | U+E | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| G5-22 | 5.x | 1 | UH5-G5-22 | U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| W5-62 | 5.x | 1 | UH5-W5-62 | F+U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| W5-63 | 5.x | 1 | ST5-W5-63 | F+P | corrected |  |
| W5-64 | 5.x | 1 | ST5-W5-64 | R+P | corrected | "?" for the runtime part |
| W5-65 | 5.x | 1 | AT5-W5-65 | R | verified | "?" always: the value lives only in the running Client |
| W5-66 | 5.x | 1 | ST5-10 | F | verified |  |
| W5-67 | 5.x | 1 | ST5-09 | F | verified |  |
| W5-68 | 5.x | 1 | UH5-W5-68 | F | verified |  |
| W5-69 | 5.x | 1 | AT5-W5-69 | E+R | verified | "?" for the runtime part |
| W5-70 | 5.x | 1 | AT5-W5-70 | U | inferred | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once); Inferred: a possible cause or "?", never an issue |
| W5-71 | 5.x | 1 | AT5-W5-71 | R | verified | "?" always: the value lives only in the running Client |
| W5-72 / C5-02 / C5-03 | 5.x | 1, 3 | LC5-W5-72, CL5-W5-72 | F+E | corrected |  |
| W5-73 | 5.x | 1 | ST5-W5-73 | P | verified |  |
| W5-74 | 5.x | 1 | LC5-02 | F+P | verified |  |
| W5-75 | 5.x | 1 | LC5-W5-75 | R | inferred | "?" always: the value lives only in the running Client; Inferred: a possible cause or "?", never an issue |
| W5-76 | 5.x | 1 | ST5-W5-76 | R | inferred | "?" always: the value lives only in the running Client; Inferred: a possible cause or "?", never an issue |
| W5-77 | 5.x | 1 | LD5-W5-77 | F | verified |  |
| K5-07 | 5.x | 1, 3 | LI5-02, WL5-K5-07 | F | corrected |  |
| SCR-01/5x | 5.x | 1 | SCR-01 | F | verified |  |
| SCR-02/5x | 5.x | 1 | SCR-02 | F | verified |  |
| SCR-03/5x | 5.x | 1 | SCR-03 | F | inferred | Inferred: a possible cause or "?", never an issue |
| SCR-04/5x | 5.x | 1 | SCR-04 | F | verified |  |
| SCR-05/5x | 5.x | 1 | SCR-05 | F | verified |  |
| SCR-06/5x | 5.x | 1 | SCR-06 | F | verified |  |
| SCR-07/5x | 5.x | 1 | SCR-07 | F | verified |  |
| SCR-08/5x | 5.x | 1 | SCR-08 | F+P | inferred | Inferred: a possible cause or "?", never an issue |
| SCR-09/5x | 5.x | 1 | SCR-09 | F+P | verified |  |
| SCR-10/5x | 5.x | 1 | SCR-10 | F+P | verified |  |
| SCR-15/5x | 5.x | 1 | SCR-15 | F+E | verified |  |
| SCR-19/5x | 5.x | 1 | LD5-C-1 | F+P | verified |  |
| SCR-22/5x | 5.x | 1 | SCR-22 | F+P | verified |  |
| C-1 | 5.x | 1, 3 | LD5-C-1 | P+R | verified | "?" for the runtime part |
| C-2 | 5.x | 1, 3 | UH5-C-2 | F+P | verified |  |
| C-3 / C-12 | 5.x | 1, 3 | UH5-C-3 | U+R | verified | "?" for the runtime part; "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| C-4 | 5.x | 1, 3 | UH5-C-4 | U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| C-5 | 5.x | 1, 3 | LD5-C-5 | R | verified | "?" always: the value lives only in the running Client |
| C-6 | 5.x | 1 | UH5-C-6 | P | verified |  |
| C-7 | 5.x | 1 | LD5-C-7 | P | verified |  |
| C-8 | 5.x | 1, 3 | LD5-C-8 | P+R | inferred | "?" for the runtime part; Inferred: a possible cause or "?", never an issue |
| C-9 / CS-3090 | 5.x | 1, 3 | LD5-C-9 | P | corrected | No E2E (the E2E pages run Injected mode, which needs no window-script); the unit test covers it |
| C-10 | 5.x | 1 | LD5-W5-06 | R | verified | "?" always: the value lives only in the running Client |
| C-14 | 5.x | 1 | LC5-C-14, LC5-02 | F+P | verified |  |
| C-15 | 5.x | 1 | LC5-02 | P | verified |  |
| C-16 / O-5 | 5.x | 1 | UH5-C-2 | P | verified |  |
| C-17 | 5.x | 1 | LD5-W5-02 | P | inferred | Inferred: a possible cause or "?", never an issue |
| C-18 | 5.x | 1 | ST5-C-18 | F | verified |  |
| P4-01 | 4.x | 1 | LD4-P4-01 | P | verified |  |
| P4-02 | 4.x | 1 | LD4-P4-02 | R | verified | "?" always: the value lives only in the running Client |
| P4-04 | 4.x | 1 | LD4-P4-04 | R | verified | "?" always: the value lives only in the running Client |
| P4-05 | 4.x | 1 | LD4-P4-05 | F | verified |  |
| P4-06 | 4.x | 1 | LD4-P4-06, CTX4-P4-06, CTX4-IDS | F+P | verified |  |
| P4-07 | 4.x | 1 | W4X-02, W4X-03 | F+P | corrected |  |
| P4-08 | 4.x | 1 | W4X-04 | F+P | verified |  |
| P4-10 | 4.x | 1 | LD4-P4-10 | F | verified |  |
| P4-11 | 4.x | 1 | LD4-P4-11 | F+R | verified | "?" for the runtime part |
| P4-12 | 4.x | 1 | W4X-06 | F | verified |  |
| P4-13 | 4.x | 1 | LD4-P4-13 | F+P | verified |  |
| P4-14 | 4.x | 1 | LD4-P4-14 | F+P | verified |  |
| P4-15 / G4-02 | 4.x | 1 | W4X-05 | F+E | verified |  |
| P4-16 | 4.x | 1 | LD4-F4-65 | F+E | verified |  |
| P4-17 | 4.x | 1 | LD4-P4-17 | F | verified |  |
| P4-18 | 4.x | 1 | LD4-P4-18 | P | verified |  |
| G4-01 | 4.x | 1 | LD4-G4-01 | F | verified |  |
| G4-04 | 4.x | 1, 3 | LD4-G4-04 | F+P | verified |  |
| F4-01 | 4.x | 1 | FL4-F4-01 | F | verified |  |
| F4-02 | 4.x | 1 | FL4-F4-02 | F+E | verified |  |
| F4-03 | 4.x | 1 | FL4-F4-03 | F+P | verified |  |
| F4-04 | 4.x | 1 | FL4-F4-04 | F | verified |  |
| F4-05 | 4.x | 1 | FL4-F4-05 | F | verified |  |
| F4-06 | 4.x | 1 | FL4-F4-06 | R | verified | "?" always: the value lives only in the running Client |
| F4-07 | 4.x | 1 | LD4-G4-01 | F | verified |  |
| F4-08 | 4.x | 1 | FL4-F4-08 | F | corrected |  |
| F4-20 | 4.x | 1 | AT4-F4-20 | F+R | verified | "?" for the runtime part |
| F4-21 | 4.x | 1 | AT4-F4-21 | P | corrected |  |
| F4-22 | 4.x | 1 | AT4-F4-70 | F+R | verified | "?" for the runtime part |
| F4-23 | 4.x | 1 | FL4-F4-23 | F | corrected |  |
| F4-26 | 4.x | 1, 2 | FL4-F4-26 | F+E | corrected |  |
| F4-27 | 4.x | 1 | FL4-F4-27 | F+P | corrected |  |
| F4-29 | 4.x | 1 | FL4-F4-29 | F+P | verified |  |
| F4-30 | 4.x | 1 | FL4-F4-30 | P+R | verified | "?" for the runtime part |
| F4-31 | 4.x | 1 | FL4-F4-31 | P+R | verified | "?" for the runtime part |
| F4-32 | 4.x | 1 | FL4-F4-32 | P | corrected |  |
| F4-34 | 4.x | 1 | FL4-F4-34 | F+P | verified |  |
| F4-37 | 4.x | 1 | FL4-F4-37 | F+P | corrected |  |
| F4-38 | 4.x | 1 | FL4-F4-38 | F+P | verified |  |
| F4-41 | 4.x | 1 | FL4-F4-84 | P | inferred | Inferred: a possible cause or "?", never an issue |
| F4-45 | 4.x | 1 | FL4-F4-82 | P | corrected |  |
| F4-46 | 4.x | 1 | FL4-F4-46 | P | corrected |  |
| F4-63 | 4.x | 1 | AT4-F4-63 | P+R | verified | "?" for the runtime part |
| R4-01 | 4.x | 1, 2 | FR4-R4-01 | F+R | verified | "?" for the runtime part |
| R4-02 | 4.x | 1, 2 | FR4-R4-02 | F | verified |  |
| F4-64 | 4.x | 1, 2 | LD4-F4-64 | F+E | verified |  |
| F4-65 | 4.x | 1, 2 | LD4-F4-65 | F+E | verified |  |
| F4-66 | 4.x | 1 | AT4-F4-66 | F+P | verified |  |
| F4-67 | 4.x | 1 | AT4-F4-67 | P | verified |  |
| F4-68 | 4.x | 1 | AT4-F4-68 | F+P | verified |  |
| F4-69 | 4.x | 1 | AT4-F4-69 | F | verified |  |
| F4-70 | 4.x | 1 | AT4-F4-70 | F+R | verified | "?" for the runtime part |
| F4-71 | 4.x | 1 | FL4-F4-71 | P | corrected |  |
| F4-72 | 4.x | 1 | FL4-F4-72 | F+P | verified |  |
| F4-73 | 4.x | 1 | FL4-F4-73 | F+P | verified |  |
| F4-74 | 4.x | 1 | FL4-F4-74 | F+R | verified | "?" for the runtime part |
| F4-75 | 4.x | 1 | FL4-F4-75 | F | inferred | Inferred: a possible cause or "?", never an issue |
| F4-76 | 4.x | 1, 2 | FL4-F4-76 | F | verified |  |
| F4-77 | 4.x | 1 | FL4-F4-77 | F+E | verified |  |
| F4-78 | 4.x | 1 | FL4-F4-78 | F+P | verified |  |
| F4-79 | 4.x | 1 | FL4-F4-79 | F | verified |  |
| F4-80 | 4.x | 1 | LD4-F4-80, W4X-03 | F+R | verified | "?" for the runtime part |
| F4-81 | 4.x | 1 | LD4-F4-81 | F+P | inferred | Inferred: a possible cause or "?", never an issue |
| F4-82 | 4.x | 1 | FL4-F4-82 | P | verified |  |
| F4-83 | 4.x | 1 | FL4-F4-83 | P | inferred | Inferred: a possible cause or "?", never an issue |
| F4-84 | 4.x | 1 | FL4-F4-84 | P | verified |  |
| F4-85 | 4.x | 1 | FL4-F4-85 | F+P | verified |  |
| SCR-01/4x | 4.x | 1 | SCR-01 | F | verified |  |
| SCR-02/4x | 4.x | 1 | SCR-02 | F | verified |  |
| SCR-03/4x | 4.x | 1 | SCR-03 | F | verified |  |
| SCR-04/4x | 4.x | 1 | SCR-04 | F | verified |  |
| SCR-06/4x | 4.x | 1 | SCR-06 | F | inferred | Inferred: a possible cause or "?", never an issue |
| SCR-08/4x | 4.x | 1 | SCR-08 | P | inferred | Inferred: a possible cause or "?", never an issue |
| SCR-09/4x | 4.x | 1 | SCR-09 | P | verified |  |
| SCR-11/4x | 4.x | 1 | SCR-11 | F+P+E | verified |  |
| SCR-12/4x | 4.x | 1 | SCR-12 | P | verified |  |
| SCR-13/4x | 4.x | 1 | LD4-SCR-13 | P | verified |  |
| SCR-14/4x | 4.x | 1 | SCR-14 | F | inferred | Inferred: a possible cause or "?", never an issue |
| SCR-14/5x | 5.x | 1 (Block B) | SCR-14 | F | inferred | Inferred: a possible cause or "?", never an issue |
| SCR-16/4x | 4.x | 1 | FL4-SCR-16 | F | verified |  |
| SCR-17/4x | 4.x | 1 | SCR-17 | F | verified |  |
| SCR-20/4x | 4.x | 1 | SCR-20 | F | corrected |  |
| SCR-21/4x | 4.x | 1 | FL4-F4-74 | F+P | verified |  |
| D-01 | 4.x | 1 | LD4-SCR-13 | P+R | verified | "?" for the runtime part |
| D-02 | 4.x | 1 | SCR-12, SCR-03, SCR-14 | F+P+E | verified |  |
| D-03 | 4.x | 1 | SCR-09 | P | inferred | Inferred: a possible cause or "?", never an issue |
| D-04 | 4.x | 1 | FL4-D-04 | R | verified | "?" always: the value lives only in the running Client |
| D-05 | 4.x | 1 | SCR-17 | F | verified |  |
| D-06 | 4.x | 1 | FL4-D-06 | P | verified |  |
| D-07 | 4.x | 1 | SCR-03, SCR-12 | F+E | verified |  |
| D-08 | 4.x | 1 | FL4-F4-74 | F+P | verified |  |
| D-09 | 4.x | 1 | SCR-20, FL4-D-09 | F | corrected |  |
| D-10 | 4.x | 1 | SCR-06 | F+E | verified | **Partial:** once per frame and the SSO probe are not rows; the probe's path and token are never the Agent's |
| D-13 | 4.x | 1 | SCR-12 | P | verified |  |
| D-14 | 4.x | 1, 2, 3 | FL4-SCR-16, AN4-A4-14 | F | verified |  |
| D-15 | 4.x | 1 | LD4-D-15 | R | verified | "?" always: the value lives only in the running Client |
| D-16 | 4.x | 1, 3 | W4X-04 | F | verified |  |
| D-17 | 4.x | 1 | LD4-D-17 | R | verified | "?" always: the value lives only in the running Client |
| D-18 | 4.x | 1 | LD4-D-18 | F | inferred | Inferred: a possible cause or "?", never an issue |
| D-19 | 4.x | 1 | LD4-P4-04 | F | inferred | Inferred: a possible cause or "?", never an issue |
| D-20 | 4.x | 1 | LD4-D-20 | F+P | verified |  |
| D-21 | 4.x | 1 | LD4-D-21 | F | verified |  |
| D-22 | 4.x | 1 | LD4-D-22 | P | inferred | Inferred: a possible cause or "?", never an issue |
| D-23 | 4.x | 1 | LD4-D-23 | P | verified |  |
| D-24 | 4.x | 1 | LD4-D-24 | P | corrected |  |
| D-25 | 4.x | 1 | LD4-D-25 | F+P | corrected |  |
| D-26 | 4.x | 1 | LD4-D-26 | F | corrected |  |
| D-27 | 4.x | 1 | LD4-D-27 | F+R | verified | "?" for the runtime part |
| D-28 | 4.x | 1, 3 | LD4-G4-01, LO4-D-28 | F | corrected |  |
| D-29 | 4.x | 1, 3 | FL4-F4-08, KC4-D-29 | F | corrected |  |
| D-30 | 4.x | 1, 3 | FL4-D-30, KC4-D-30 | F+U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| D-31 | 4.x | 1, 3 | FL4-D-31, KC4-D-31 | F | verified |  |
| D-32 | 4.x | 1, 3 | FL4-F4-27, KC4-K4-07, AN4-A4-01 | F+P | verified |  |
| D-33 | 4.x | 1 | FL4-D-33, FL4-F4-78 | F+P | verified |  |
| D-34 | 4.x | 1 | FL4-D-34, FL4-F4-32 | F | corrected |  |
| D-35 | 4.x | 1 | FL4-F4-82 | F | verified |  |
| D-37 | 4.x | 1 | FL4-D-37 | F+P | verified |  |
| D-38 | 4.x | 1, 3 | SCR-11, AT4-F4-63 | E | corrected |  |
| D-39 | 4.x | 1, 3 | FL4-D-39, LO4-D-39 | F | verified |  |
| D-41 | 4.x | 1, 3 | LD4-D-41 | F | verified | **Partial:** `widgetSessionTracker` published without a status reads as text, as the redaction masks a key named "session"; `customTabOrder` is seen |
| TI5-01 | 5.x | 2 | TP5-TI5-01, LN5-TI5-01, VD5-TI5-01 | F | verified |  |
| T5-01 | 5.x | 2 | SCH-01 | F | verified |  |
| T5-02 | 5.x | 2 | TP5-T5-02 | F | verified | A candidate only with several enabled languages and none named |
| T5-03 | 5.x | 2 | CNV-06, CNV-07, CNV-08, CNV-12 | F+E | verified |  |
| T5-04 | 5.x | 2 | TP5-T5-04 | P | verified |  |
| T5-05 | 5.x | 2 | TP5-T5-05 | P | verified |  |
| T5-06 | 5.x | 2 | TP5-T5-04 | P | verified |  |
| T5-07 | 5.x | 2 | TP5-T5-07 | F | verified |  |
| L5-01 | 5.x | 2 | CNV-06, CNV-07, CNV-08, CNV-12 | F+E | verified |  |
| L5-02 | 5.x | 2 | LN5-L5-02 | F+E | verified |  |
| L5-03 | 5.x | 2 | LN5-L5-03 | F | verified | A candidate only with several enabled languages and none named |
| L5-04 | 5.x | 2 | LN5-L5-04 | F+E | verified |  |
| L5-05 | 5.x | 2 | LN5-L5-05 | P | verified |  |
| L5-06 | 5.x | 2 | SCH-01 | F | verified |  |
| V5-01 | 5.x | 2 | LD5-03 | F | verified |  |
| V5-02 | 5.x | 2 | CNV-06, CNV-07, CNV-08, CNV-12 | F+E | verified |  |
| V5-03 | 5.x | 2 | VD5-V5-03 | P | verified |  |
| V5-04 | 5.x | 2 | VD5-V5-04 | F+P | verified |  |
| V5-05 | 5.x | 2 | VD5-V5-05 | F+P | verified |  |
| V5-06 | 5.x | 2 | VD5-V5-09 | F+P | verified |  |
| V5-07 | 5.x | 2 | VD5-V5-07 | F+U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| V5-08 | 5.x | 2 | VD5-V5-08 | F+P | verified |  |
| V5-09 | 5.x | 2 | VD5-V5-09 | F | verified |  |
| V5-10 | 5.x | 2 | VD5-V5-10 | P | verified |  |
| V5-11 | 5.x | 2 | VD5-V5-03 | P | verified |  |
| V5-12 | 5.x | 2 | VD5-V5-12 | F | verified |  |
| V5-13 | 5.x | 2 | VD5-V5-13 | P | verified |  |
| T4-01 | 4.x | 2 | TP4-T4-01 | F | verified |  |
| T4-02 | 4.x | 2 | TP4-T4-02 | F+P | verified |  |
| T4-03 | 4.x | 2 | TP4-T4-03 | P | verified |  |
| T4-04 | 4.x | 2 | TP4-T4-04 | F+P | verified |  |
| T4-05 | 4.x | 2 | TP4-T4-05 | E | verified |  |
| T4-06 | 4.x | 2 | TP4-T4-06, SCH-01 | F | verified |  |
| L4-01 | 4.x | 2 | LN4-L4-01 | F+E | verified |  |
| L4-02 | 4.x | 2 | LN4-L4-02 | F+P | verified |  |
| L4-03 | 4.x | 2 | LN4-L4-03 | F+P | verified |  |
| L4-04 | 4.x | 2 | LN4-L4-04, SCH-01 | F | verified |  |
| L4-05 | 4.x | 2 | LN4-L4-05 | F | verified |  |
| L4-06 | 4.x | 2 | LN4-L4-06 | E | verified |  |
| V4-01 | 4.x | 2 | VD4-V4-01 | F | verified |  |
| V4-02 | 4.x | 2 | VD4-V4-02 | F+P | verified |  |
| V4-03 | 4.x | 2 | VD4-V4-03 | P | verified |  |
| V4-04 | 4.x | 2 | VD4-V4-04 | F+P | verified |  |
| V4-05 | 4.x | 2 | VD4-V4-05 | E | verified |  |
| V4-06 | 4.x | 2 | VD4-V4-06 | F | verified |  |
| V4-07 | 4.x | 2 | VD4-V4-07 | P | verified |  |
| V4-08 | 4.x | 2 | VD4-V4-08 | F+P | verified |  |
| D-12 | 4.x | 2 | VD4-D-12 | F | verified |  |
| V4-09 | 4.x | 2 | VD4-V4-09 | P | verified |  |
| V4-10 | 4.x | 2 | VD4-V4-09 | P | verified |  |
| A5-02 | 5.x | 3 | AN5-A5-02 | F | verified |  |
| A5-03 | 5.x | 3 | CNV-06, CNV-07, CNV-08, CNV-12 | F+E | verified |  |
| A5-04 | 5.x | 3 | AN5-A5-04 | P | verified |  |
| A5-05 | 5.x | 3 | AN5-A5-05 | U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| A5-06 | 5.x | 3 | AN5-A5-06 | U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| A5-07 | 5.x | 3 | AN5-A5-07 | F+R | verified | A candidate: "?" when an Apty dialog's marker is on the page; a layout-linked success message and a step off the top frame show no marker; "?" for the runtime part |
| A5-08 | 5.x | 3 | AN5-A5-08 | F+P | corrected |  |
| C5-04 | 5.x | 3 | CL5-C5-04 | F | verified |  |
| C5-05 | 5.x | 3 | CL5-C5-05 | U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| K5-01 | 5.x | 3 | KC5-K5-01 | F | verified |  |
| K5-02 | 5.x | 3 | KC5-K5-02 | F | verified |  |
| K5-03 | 5.x | 3 | CNV-06, CNV-07, CNV-08, CNV-12 | F+E | verified |  |
| K5-04 | 5.x | 3 | KC5-K5-04 | F | verified |  |
| K5-05 | 5.x | 3 | KC5-K5-05 | F | verified |  |
| K5-06 | 5.x | 3 | KC5-K5-06 | F | verified |  |
| K5-08 | 5.x | 3 | WL5-K5-08 | F | verified |  |
| K5-09 | 5.x | 3 | WL5-K5-09 | U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| K5-10 | 5.x | 3 | WL5-K5-10 | F | verified |  |
| K5-11 | 5.x | 3 | WL5-K5-11 | F | verified |  |
| G5-13 | 5.x | 3 | LO5-G5-13 | F+P | verified |  |
| G5-14 | 5.x | 3 | LO5-G5-14 | F | verified |  |
| C-11 | 5.x | 3 | UH5-C-11 | U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| C-13 | 5.x | 3 | CL5-C-13 | F | verified |  |
| C-19 | 5.x | 3 | KC5-C-19 | F+P | inferred | Inferred: a possible cause or "?", never an issue |
| C-20 | 5.x | 3 | UH5-C-20 | R | verified | "?" always: the value lives only in the running Client |
| C-21 | 5.x | 3 | TH5-C-21 | F+P | verified |  |
| C-22 | 5.x | 3 | WL5-C-22 | R | corrected | "?" always: the value lives only in the running Client |
| C-23 | 5.x | 3 | — | F | verified | No row: The baseline journey only records analytics after 30 minutes of inactivity; the user sees nothing. |
| C-24 | 5.x | 3 | — | F | verified | No row: Analytics never show the user anything: a self-hosted player never reports and an invalid event is logged and dropped. |
| A4-01 | 4.x | 3 | AN4-A4-01 | F+P | verified |  |
| A4-02 | 4.x | 3 | AN4-A4-02 | U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| A4-03 | 4.x | 3 | AN4-A4-03 | F | verified |  |
| A4-04 | 4.x | 3 | AN4-A4-04 | F | verified |  |
| A4-05 | 4.x | 3 | AN4-A4-05 | U+F | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| A4-06 | 4.x | 3 | AN4-A4-05 | F | verified |  |
| A4-07 | 4.x | 3 | AN4-A4-07 | U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| A4-08 | 4.x | 3 | AN4-A4-08 | P | verified |  |
| A4-09 | 4.x | 3 | AN4-A4-09 | E | verified |  |
| A4-10 | 4.x | 3 | AN4-A4-10 | P | verified |  |
| A4-11 | 4.x | 3 | AN4-A4-11 | E | verified |  |
| A4-12 | 4.x | 3 | AN4-A4-12 | P | verified |  |
| A4-13 | 4.x | 3 | AN4-A4-13 | R | verified | "?" always: the value lives only in the running Client |
| A4-14 | 4.x | 3 | AN4-A4-14 | F | verified |  |
| A4-15 | 4.x | 3 | AN4-A4-15 | F | verified |  |
| A4-16 | 4.x | 3 | AN4-A4-16 | F | verified |  |
| O4-01 | 4.x | 3 | ON4-O4-01 | F | verified |  |
| O4-02 | 4.x | 3 | ON4-O4-02 | F | verified |  |
| O4-03 | 4.x | 3 | ON4-O4-03 | F+E | verified |  |
| O4-04 | 4.x | 3 | ON4-O4-04 | E | verified |  |
| K4-01 | 4.x | 3 | KC4-K4-01 | F | verified |  |
| K4-02 | 4.x | 3 | KC4-K4-02 | E | verified |  |
| K4-03 | 4.x | 3 | KC4-K4-03 | F | verified |  |
| K4-04 | 4.x | 3 | KC4-K4-04 | F | verified |  |
| K4-05 | 4.x | 3 | KC4-K4-05 | F | verified |  |
| K4-06 | 4.x | 3 | KC4-K4-06 | F+U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| K4-07 | 4.x | 3 | KC4-K4-07 | F | verified |  |
| D-11 | 4.x | 3 | TH4-D-11 | F+P | verified |  |
| D-36 | 4.x | 3 | AC4-D-36 | F+E | verified |  |
| D-40 | 4.x | 3 | TH4-D-40 | F | verified |  |
| O4-05 | 4.x | 3 | ON4-O4-05 | F | verified |  |
| O4-06 | 4.x | 3 | ON4-O4-06 | U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| G4-05 | 4.x | 3 | LO4-G4-05 | F | verified |  |
| K4-08 | 4.x | 3 | KC4-K4-08 | F+U | verified | "?" until the user is known (read from the page: 5.x by the configured key, 4.x as its player identifies the user, `letznavId` or an injected page's Custom key, owner A2; otherwise the SE is asked once) |
| D-42 | 4.x | 2, 3 | TP4-D-42, LN4-D-42, VD4-D-42, AN4-D-42, KC4-D-42, ON4-D-42 | F | verified | Added in C15 (owner 3b-Q1): a named item in no row of its read file. Knowledge content and onboarding are candidates with publishing off or unread |
| U4-01 | 4.x | 3 | UH4-U4-01 | F | verified | Added in C15 (owner 3d, 4.x S-SAVE): the favourites flag, off by default; unread is "?" |
| U4-02 | 4.x | 3 | UH4-U4-02 | F | verified | Added in C15 (owner 3d): a self-hosted player |
| U4-03 | 4.x | 3 | UH4-U4-03 | P | verified | Added in C15 (owner 3d): the player running as its default user |
| U4-04 | 4.x | 3 | UH4-U4-04 | U | verified | Added in C15 (owner 3d): the item saved, missing or not read in the user's file |

## Hand-off (2026-12-05, after the owner's A–D list)

**Done:** Phases 1 to 4 (the final review above), and from the owner's
2026-12-05 list:

- A1 the unpublished 5.x file, verified live (`402518ff`);
- A2 the 4.x page's user, read as the 4.x player identifies it
  (`85fa3159`);
- A3 `widgetSessionTracker` kept local for D-41 (`31af7357`);
- A4 no re-POST after an accepted Ask Dapty stream, and Retry
  (`92f25aee`);
- A5 `offscreen` not added (`2b7589a7`);
- A6 Re-check under ask-first skips the intake (`180d03f6`);
- B7 Run checks: no Agent bug (the kit's click waited for frames in a
  background tab); the kit asserts the button is enabled within 500 ms
  of the card on both versions;
- B8 the ST5 rows against `rc-5.2.4`: W5-46 (ST5-03) gated on 5.2.4
  (`workflowWaitTime` or 8 s, older 5 s); W5-48, W5-51, W5-63 unchanged;
- C9 (U-1) the checklist stays above the result, grouped, in Copy for
  support, and reopens with each row's area and status (stored without
  the case's text, C9-1, a question in §7) (`08751b4a`);
- C10 (U-2) Ask Dapty asks only the built-in KB; the policy's
  `askDapty` / `askDaptyWhen` are removed and fail closed (C10-1).
- C11 (U-3) the local KB pack system is removed; Ask Dapty is the only
  KB. Removed pack keys fail closed (C11-2); leftovers are deleted at
  start-up (C11-3); `kbToModel` has no current effect (C11-1, a question
  in §7).

**Open, in the owner's order:**

- C12 to C15 (U-4 to U-7);
- D: the full E2E with budgets, preflight, §9 and the parity table, the
  final REPORT and hand-test script.

**Partial (§7):** C-9 has no E2E page (unit-covered); D-10 partial by
design. §9's user-dependent rows (A4-02, A4-05, A4-07 and the other 19)
now say how each version reads the user (corrected in D).

**Not run (owner):**

- the live scripts (every content kind, the 4.x smoke, Ask Dapty, Model
  A/B);
- a hand test on a real tenant;
- the rule registry on real pilot CSVs.

W5-51 waits for a release with `bc82576a`.

**Exact next step:** C12 (U-4): list every Options section, panel and
card with what reaches it; remove those nothing reaches; ask once about
those reached only by a fallback.

## Hand-off (2026-12-07, after D)

**Done:** CONTINUE steps 1–9. Steps 1–8: C9-1, C11-1, A2, B7, C12, C13,
C14, C15 (pushes 1–4, then P4-Q1, P4-Q2 and the test hygiene). Step 9
(D): the full E2E with budgets, the preflight, the coverage audit, §9
(336 conditions, D-42 and U4-01..04 added, the user-reading notes
corrected), the parity and walk tables, §6–§8 and the hand-test script.
All are in "D: the final run" above.

**Found in D:**
- the Ask Dapty evidence bundle exported the case's kept checklist, whose
  Context row names the tenant (fixed in `306bcf34`, fail-then-pass);
- push 4's note that LD5-W5-06 ran only for the workflow symptoms was
  wrong (corrected in §4; P4-Q1's change is the S-LOGS row's text).

**Partial, explained (§7):**
- the parity partials (4.x with publishing off, 4.x and 5.x logging, 4.x
  S-SAVE);
- D-10 by design;
- C-9 unit-covered only.

**Not run (owner):** the live scripts in
`docs/development/se-flow-real-tenant.md`; a 4.x tenant; synthetic test
items on the KB tenant; the hand test (29 cases); pilot precision CSVs.
W5-51 waits for a release with `bc82576a`.

**After the owner's review of D:** the 4.x tenant key leak is fixed (the
case's IDs go by value from every export, §4) and P4-Q3 is done (Copy
answer on a `notInVersion` card); hand-test case 29 added.

**Exact next step:** the owner's hand-test
findings (CONTINUE §7: reproduce with a synthetic fixture, cite, classify,
FINDING block, fix as the next F-n).
