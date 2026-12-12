Continue the Apty Agent SE flow: owner answers, A2 check, then C12–C15 and D

You are a new implementation session with no memory of earlier sessions. This prompt gives you everything you need. Read it fully before touching code.

## 0. What this project is (context)

Repository: Parthu-work/apty-super-hero, the "Apty Agent". It is a Chrome/Edge MV3 extension that Apty Solution Engineers (SEs) use to debug why Apty's digital-adoption player misbehaves on a customer page.

Apty versions: 4.x (repo aptyinc/apty-assist, player under player3.0/src/) and 5.x (repo aptyinc/apty-dap, player under packages/). Both are read-only references. Never change them.

The flow (built and working):

- The SE types only the problem ("the tooltip 'X' isn't showing").
- The Agent detects the Apty version and the tenant, application and environment from the page. It asks with an intake card only when it can't tell.
- It fetches Apty's public published files itself (GET, no login, no cookies) from the content CDN.
- It runs checks that mirror the player's code and shows a live checklist. The checklist now stays above the result after the run.
- It gives one result: issues (✗), possible causes ("?" candidates) and what wasn't checked.
- Ask Dapty runs in parallel. Ask Dapty is Apty's KB RAG, a POST to the built-in ai-service. It is now the only KB.
- Ask AI anyway is the last resort when Ask Dapty gives up, errors or isn't set up.
- Re-check re-reads fresh files after a fix is published.

Phases done:

- Phase 1: workflows.
- Phase 2: tooltips, launchers, validations.
- Phase 3: announcements, checklists, knowledge content, locale, onboarding, links, saves, reminders, scripts, Ask Dapty, logs, page.
- Phase 4: hardening, the drift guard, docs, budgets, accessibility, live scripts, pilot readiness, the final review.

Coverage: 331 player conditions (phases 1–3) are mapped in docs/development/coverage-manifest.json. 329 have rule IDs; C-23 and C-24 have a recorded noRow.

Owner changes in progress (recorded 2026-12-05 in commit 798b53c4):

- A1–A6 (answers): done.
- B7, B8 (bugs): done.
- C9 (the checklist stays): done.
- C10 (built-in Ask Dapty only): done.
- C11 (local KB pack system removed): done.
- Remaining: C12, C13, C14, C15, then D. This prompt finishes them.

## 1. Where you start

Fetch and update the branch:

```bash
git fetch origin phase1-4x && git checkout phase1-4x && git pull
```

The head should be b4d37499 or later. If it's later, read the newest hand-off first; another session may have moved on.

Install dependencies:

```bash
pnpm install --frozen-lockfile
cd apps/mcp-bridge && pnpm install --ignore-workspace --frozen-lockfile
```

The pre-push hook needs the second one.

Read-only Apty references at the pins:

- apty-dap 3f3adba84862ac031d219881441fbd2a15746d71. The released 5.x player branch rc-5.2.4 matches every cited range.
- apty-assist bbb4cbc518a9b1c84055d33ba56822aa7d58ca17.

Set APTY_DAP_DIR and APTY_ASSIST_DIR to the checkouts if they aren't at ../apty-dap and ../apty-assist. Read them with git show <pin>:<path>; never modify them.

First commit:

- Save this prompt verbatim as docs/tasks/se-flow/CONTINUE.md.
- Add an index line to docs/tasks/README.md.
- Create docs/tasks/se-flow/NEXT.md, at most 80 lines:
  - the head and the exact next step;
  - the open owner items;
  - which doc sections to read for that step;
  - the §4 facts below.
- Update NEXT.md in every hand-off from now on.

Commit on phase1-4x and push only there. Never merge other branches, never force-push, never open a pull request.

## 2. Docs: read by section only (they are large)

| File | Size | How to use it |
|---|---|---|
| docs/development/coverage-manifest.json | 544 KB | Never read it whole. Query it with node -e or jq. |
| docs/tasks/se-flow/ALL-FEATURES-REVIEW.md | the running record | §1 commits per item, §3 proofs, §4 decisions, §5 facts changed, §6 test changes, §7 partial and open questions, §8 not run, §9 every condition, and the hand-off at the end. Use grep -n '^#' and open line ranges. |
| docs/tasks/se-flow/FINISH-ALL.md | the previous master prompt | §3 rules (still binding), §5 gaps, §6 decisions. Where this prompt differs, this prompt wins. |
| docs/tasks/se-flow/PHASE-1-COMPLETION.md | | §7 REPORT format, §7a FINDING format, §4b owner-findings loop |
| docs/tasks/se-flow/AUDIT-CORRECTIONS.md | | Binding Apty corrections (§A1 one host gate, §A2 limits, §D, D6.x, §F drift) |
| docs/development/se-flow-coverage.md | | The inventory of player conditions: §4, §5, §10 (5.x gap table C-), §11 (4.x D-) |
| docs/tasks/se-flow/IMPLEMENTATION-PROMPT.md | 133 KB | The original master prompt: WP6 symptom table, §3.2 network budgets, §8 UI spec |
| PHASE-1-REVIEW.md | 217 KB | History. Read it only if a citation points there. |

## 3. Rules (override everything; unchanged from FINISH-ALL §3)

Apty's code: no change to apty-dap or apty-assist. All code goes in apty-super-hero.

Read-only toward Apty:

- Only GET requests that the player itself makes to public content hosts.
- Never replay POSTs (analytics, saves, user-file writes).
- Never call admin, Studio or authenticated APIs.
- Never send credentials or cookies.
- The only POST is Ask Dapty to the built-in ai-service (owner-approved).

No KB or customer data on disk. Responses live in memory for the open case only. No customer names, hosts, IDs or item names in the repository; tests use synthetic tenants, names and files.

Redaction: everything leaving the Agent or reaching a model goes through the deny list and redaction (the ResourceSource pipeline, packages/browser-runtime/src/apty/apty-cdn-source.ts and apty/replay/content-source.ts).

Only known hosts: the one host gate (§A1) on every path: *.apty.ai (5.x), *.apty.io (4.x), or aptyContentOrigins. Never use a URL from a model's free text.

No customer code runs. Read scripts with acorn only. Tenant regexes run in the 50 ms regex worker.

Never fabricate:

- Every claim about Apty's behaviour cites repo:path:line@commit, or is marked NOT VERIFIED.
- Inferred or NOT VERIFIED conditions are candidates, never a definite ✗. Use the one place that decides it, agent-core/src/apty/coverage/inferred.ts.
- Describe the released player (rc-5.2.4). Gate behaviour that exists only on Apty's development branch on a release (as W5-51 and ST5-03 do).

Tests:

- Never weaken or skip a test.
- Every fix is fail-then-pass, against the old source or a mutation.
- An assertion change needs an owner decision. Record it in §6 with the decision it rests on.

Commits and pushes:

- One item or group per commit.
- Before every push, run the affected unit and E2E files. The pre-push hook runs the full preflight (about 10–20 minutes).
- Run the full E2E suite (about 50 minutes) only at the end (part D).
- Print a REPORT after every push. Label unfinished work "partial" with the reason.

Packages (CLAUDE.md):

- @apty/ui depends on @apty/agent-core only.
- Chrome code stays in @apty/browser-runtime or apps/browser-extension.
- Prefer plain objects and types over classes.
- Comments only where intent isn't clear from the code.

## 4. Facts to keep (lessons from earlier sessions)

During a push: never stash, edit or rebuild while the push's pre-push preflight runs. It tests the working tree, and doing so has broken pushes. Batch 2–3 commits per push.

Builds and memory:

- Rebuild @apty/agent-core (pnpm --filter @apty/agent-core build) before running browser-runtime tests, or they run against the old build.
- If memory runs out, run tsc alone, not alongside test suites.
- Timing assertions can flake under parallel load. Run E2E files that measure time on their own.

The typos hook "corrects" regex fragments and Apty's real misspellings (for example set_window_varaible). Check every rewrite it makes. Allowlist real Apty spellings in .typos.toml, with the Apty line cited.

E2E browsers answer the built-in ai-service (https://api.app.apty.ai/**) with a give-up (routeBuiltInAskDapty in tooling/e2e/harness.mjs). The fake KB is set only through the E2E-only seam key apty-e2e-ask-dapty. check-dist-policy.mjs fails a production build that contains it.

New rule families need a FAMILY_LAYER entry (diagnosis/card-layers.ts) and a manifest entry.

The coverage audit must pass:

```bash
npm run audit:apty-coverage
```

It runs --phase 1,2,3 --pinned, including the reach audit: each phase-3 condition must be run by a phase-3 symptom.

Knip: a test-only export gets @internal; never delete it. A test may load it with dynamic import(), which knip misses.

Built-in Ask Dapty constants: BUILT_IN_ASK_DAPTY in packages/agent-core/src/config/org-policy.ts, the only KB source:

- ai-service https://api.app.apty.ai;
- KB tenant 019d6cf3-17f2-7455-826e-2d7eec6dbec7;
- application 019d6cf4-ad14-74b9-987d-8516bbe8b5e9 (both versions use it, with an Apty <version> <kind>: prefix on the question);
- environment 019d6cf4-ad1a-757d-8079-b84b8921662b;
- type GENERIC.

Extension ID: bpiondflhhdplemamgggcdajclmoeple, fixed by the manifest key.

Live check (A1, verified 2026-12-05 on the KB tenant): the 5.x content host answers an unpublished file with 200 and the body {"status":404,"message":"Not Found"}. The 4.x host is NOT VERIFIED.

The persistent checklist (C9): rows ride on the completed run_diagnosis output, masked. They are stored without customer text. Re-check updates them, and Copy for support includes them.

## 5. Owner decisions (answered; record each in §4 and do not ask again)

All earlier decisions in the review doc §4 stand. The newest are:

| ID | Decision |
|---|---|
| A1–A6 | Done (unpublished-file body; read the 4.x page user; widgetSessionTracker local-only; never re-POST an accepted Ask Dapty stream, Retry after timeout; no offscreen; Re-check under ask-first skips the intake). |
| C10 | BUILT_IN_ASK_DAPTY is the only Ask Dapty source. A policy setting askDapty or askDaptyWhen fails closed with a named message. |
| C11 | The local KB pack system is removed. Ask Dapty is the only KB. When it gives up or fails, the SE sees the checks' result plus Ask AI anyway. Removed pack keys fail closed (C11-2). Old KB databases are deleted at start-up (C11-3). |
| C9-1 (new) | Stored checklist rows stay free of customer names (item, segment, environment). They must not be bare "Rule <id>". Store each row's generic, name-free label (the rule's own description key, for example "The user isn't in the segment"), plus its area and status, so a reopened chat still reads meaningfully. |
| C11-1 (new) | Remove kbToModel. A policy that sets it fails closed with a named message, like C11-2. Update managed-schema.json, Preflight, the docs and the tests. |
| C11 links (new) | Keep the check rules' Confluence KB card links (kbCardUrl from the rule registry). |
| U-5 language | English only for the Agent's own UI. Keep the i18n framework, so adding a language is one file. This doesn't affect checks of an Apty widget's language (S-LOCALE). |
| Branch | phase1-4x for all work. No PR. |
| Ask AI anyway | Text only (D-ASKAI-TOOLS). |

All test-assertion changes that the items below need are approved by the owner (2026-12-05/06). Record each in §6.

## 6. The work, in order

### Step 1: C9-1 (generic stored labels)

- Change the stored-row shape so each kept row stores a rule label key (or the generic label text), area and status. It never stores item, segment, environment or user names.
- Fail-then-pass at unit level (conversation-storage, keptChecklist).
- Extend the reload E2E (se-flow-5x, se-flow-4x): after a panel reload, each row shows its generic label, and no synthetic customer name appears in storage. Use the D-2 storage scan.

### Step 2: C11-1 (remove kbToModel)

- Remove it from the parser, types, effective-settings, destination, Preflight's KB-to-AI row, managed-schema.json, the policy scripts and fixtures, and the docs.
- A policy that sets it fails closed with: "kbToModel" was removed: Ask Dapty's text is never sent to a model.
- Fail-then-pass, and run the policy script tests.

### Step 3: A2 check (4.x page user; must be settled before C15)

Commit 85fa3159 reads the 4.x user ID from the top page's localStorage key apty-user-id. In the 4.x player:

- user-identification.effects.ts:145-146@bbb4cbc calls getAptyID() (shared/helpers/aptyId.helper.ts:5-17@bbb4cbc).
- That reads localStorage in whatever frame the player code runs, and writes a new ID when none exists.

Cite where it runs: the frame and origin where that code runs in extension mode and in injected mode (see inject/elements.ts, the isolation iframe).

If injected mode runs it inside the isolation iframe: the top page's key is not the player's ID.

- Don't read the top page on injected pages.
- Read the ID from that frame only if it can be done read-only and you can cite it.
- Otherwise ask the SE.
- Never use a top-page value that could belong to another user.

Never write: the Agent must never create or write the key. Add a test asserting no write happens.

Tests: fail-then-pass, plus a 4.x injected-mode E2E case, and the extension-mode case if it differs.

### Step 4: B7 hardening (no flake)

The "Run checks enabled within 500 ms of the intake card" assertion failed once at 530 ms under parallel load.

- Measure in the panel: performance.now() at the card's render, and at the button's first enabled state (for example with a MutationObserver).
- Keep the 500 ms limit.
- Prove it fails with a 1 s artificial hold.

### Step 5: C12 (U-4), remove UI nothing uses

Inventory first (one REPORT, before removing anything): list every Options tab, section and panel, every side-panel card and banner, and every first-run row, each with what reaches it:

- a route or tool;
- a setting;
- a fallback path;
- nothing.

Known candidates to check:

- the Apty Client / Studio connection panel (apty-client-panel.tsx);
- client-network-calls-panel.tsx;
- file-explorer-wrapper and file-components/*;
- skills-tab;
- mcp-bridge-panel;
- preflight-panel rows;
- approval-grants-panel;
- stored-data-panel;
- DOM-config import-panel;
- unused i18n keys deferred from C11 (for example chat.searchingSkills, cases.label).

Remove what nothing reaches. Each removal comes with its tests, i18n keys and docs.

Ask the owner once, in one block, about anything reached only by a fallback path (for example, the Apty Client record or the network-capture paths). Keep those until answered.

Carry on with steps 6–8 meanwhile.

### Step 6: C13 (U-5), English only

- Remove zh: packages/ui/src/i18n/locales/zh.json, SUPPORTED_LANGUAGES (i18n/index.ts:7), the browser-language detection, the zh tests and the zh parts of preflight tests.
- Chinese default chat title: the default conversation title in conversation-storage.ts is still Chinese. Make it English.
- Replace "every en key has a zh key" with a framework test: adding a locale file is all it takes to add a language.
- Remove "zh copy" requirements from docs and prompts (FINISH-ALL Phase 4 step 4 mention, STATUS, release docs). Record this in §4.
- Run the i18n audit.

### Step 7: C14 (U-6), bug sweep and flow walk-through

Walk every symptom on 4.x and on 5.x, through every step:

- message;
- intake (and the automatic-ID path);
- checklist that persists;
- result;
- Ask Dapty in parallel;
- Ask AI anyway (after give-up or error);
- Re-check (fresh read; ask-first skips the intake);
- reopen the conversation;
- Copy for support.

That's the 20 symptoms in packages/agent-core/src/apty/coverage/symptoms.ts.

Use the E2E harness for each walk.

Record the walk as a table in the review doc: symptom × version × step, with ✓ or the bug.

Fix every bug found, fail-then-pass, one commit each. Also check:

- empty and huge files;
- a missing application or environment;
- several applications matching (A-10);
- all three IDs given;
- an unpublished item;
- the regex worker unavailable;
- Ask Dapty timeout and Retry;
- the case closed mid-read (abort);
- a 320 px panel;
- keyboard only.

### Step 8: C15 (U-7), 4.x and 5.x parity

Parity table in the review doc: every symptom × version, each cell "full", "partial (why)" or "doesn't exist in this version" (cite the player). No blank cells.

Fix wrong "4.x not supported" text:

- packages/browser-runtime/src/apty/diagnosis/element-not-found.ts:937 ("The selector check is ported for 5.x only; a 4.x port is future work");
- packages/ui/src/i18n/locales/en.json version4x around lines 2155 and 2949 ("the checks are verified for 5.x only").

Make each path either run the 4.x checks or say exactly what isn't checked and why. Correct every comment and doc saying the content CDN is "5.x only":

- responder.ts:444;
- apty-files.ts:195;
- the browser-runtime README around line 159;
- and any others found with grep -rn "5.x only".

S-SAVE on 4.x: today only C-2, C-3, C-4 and C-5 (all 5.x) carry S-SAVE.

- Add 4.x conditions and rows: the user file users/{id}.json, favourites (D-30), completed flows and contents, and what the 4.x player does on a failed read or write. Cite the lines at bbb4cbc.
- Mirror 5.x only where the 4.x player behaves the same.
- Add them to the manifest under phase 3 with S-SAVE, and add an E2E case.

Version-only features: reminders on 4.x, onboarding on 5.x, and checklists on 4.x must answer with notInVersion ("This does not exist in Apty {version}"), citing the player. There must be no empty checklist, no other version's checks, and no model call. Verify each against the player before claiming it doesn't exist.

Version handling:

- detect the version from the page, and ask only when unknown;
- never run one version's checks on the other's page;
- show the version on the result and the kept checklist.

Add tests for each.

E2E: one case per symptom × version, or the notInVersion answer. Extend the phase matrices or add se-flow-parity.e2e.test.mjs.

### Step 9: D, the final run

- Run these and record the counts:
  - the full E2E suite with budgets (report:se-flow-budgets);
  - the full npm run preflight;
  - npm run audit:apty-coverage.
- Update the review doc:
  - §9 (every condition, including the new 4.x S-SAVE ones);
  - the parity table;
  - the flow-walk table;
  - §6, §7 and §8;
  - the hand-off and NEXT.md.
- Rewrite the final hand-test script for the persistent checklist, the automatic 4.x user, parity, notInVersion and English-only. Use about 25 cases, one per symptom × version where it exists, plus Re-check, reopen, Copy for support, 320 px and keyboard.
- Final REPORT: say "All features complete" only if steps 1–8 are done with no unexplained partial. Always list the owner-run steps as not run:
  - the live scripts in docs/development/se-flow-real-tenant.md;
  - a 4.x tenant;
  - synthetic test items on the KB tenant;
  - the hand test;
  - pilot precision CSVs;
  - W5-51 waiting for a release with bc82576a.

## 7. Owner findings (hand testing)

If the owner pastes a hand-test finding, follow PHASE-1-COMPLETION §4b:

- Reproduce it with a synthetic fixture (never copy customer names into the repo).
- Find the cause, with a citation.
- Classify it.
- Print a FINDING block.
- Fix it as the next F-n if no decision is needed.

Then return to the plan. Findings come before plan work.

## 8. When to stop and ask

Only for:

- a design change or assertion change no decision covers;
- an Apty behaviour you can't cite and that would change a definite result (otherwise mark it NOT VERIFIED and use a candidate);
- anything needing a POST other than Ask Dapty, credentials, running customer code, or storing customer data;
- the C12 fallback-only UI question.

Ask in one block, then continue with the next item that doesn't depend on it.

## 9. REPORT format (after every push)

```
=== REPORT <item> ===
Head / commits / pushed:
What changed (what the SE sees):
Where (files):
Apty evidence (repo:path:line@commit, or "none needed: Agent-only"):
Decisions I took (and why):
Tests: fail-then-pass (how proven), unit counts, E2E files and counts, preflight
Test assertions changed (and the decision that allows each; recorded in §6):
Manifest ruleIds added:
Partial / not done (and why):
Questions for owner:
Next:
=== END REPORT ===
```

Before a usage window runs out, update the hand-off at the end of ALL-FEATURES-REVIEW.md and NEXT.md with the exact next step. A later session resumes with:

> Continue the SE-flow work on phase1-4x. Read docs/tasks/se-flow/NEXT.md first, then docs/tasks/se-flow/CONTINUE.md §3–§6 (only the step NEXT.md names). Open other docs by section only; never read coverage-manifest.json whole.

## 10. Definition of done

- Steps 1–8 are done, each with a REPORT.
- Full E2E, full preflight and the coverage audit are green, with counts recorded.
- The parity table has no blank cell.
- The flow-walk table shows every symptom × version ✓, or a fixed bug.
- English only; no unused UI; no KB pack code; no kbToModel.
- The checklist persists with name-free stored labels.
- The 4.x user is read correctly or asked for, and never written.
- The final REPORT and hand-test script are printed. Everything is pushed to phase1-4x; no PR.
