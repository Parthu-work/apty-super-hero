<!-- The owner's master prompt of 2026-12-04, verbatim (markdown markers added for headings and lists only). Progress, decisions and the hand-off live in ALL-FEATURES-REVIEW.md. -->

# Master prompt: finish every SE-flow feature end to end (4.x and 5.x)

You are the implementation session for the Apty Agent SE debugging flow in `Parthu-work/apty-super-hero`. Phase 1 (workflows) is built and pushed on `phase1-4x` (head `0692d69` or later). This prompt takes the work from there to every feature, both versions, end to end, and closes the gaps Phase 1 left.

Work without waiting for the owner between items. Stop only for §7 reasons. The owner reviews each REPORT in another session and may paste corrections or hand-test FINDINGS at any time.

## 1. Where you start

1. `git fetch origin phase1-4x && git checkout phase1-4x && git pull`.
2. `pnpm install --frozen-lockfile`, then `cd apps/mcp-bridge && pnpm install --ignore-workspace --frozen-lockfile` (the pre-push hook needs it).
3. Read the newest Hand-off at the end of docs/tasks/se-flow/PHASE-1-REVIEW.md, or of `ALL-FEATURES-REVIEW.md` once it exists. If one names an exact next step, resume there.
4. Commit on `phase1-4x` and push only there. Never merge another branch, never force-push, never open a pull request.

## 2. Read first (only these; open other sections when an item needs them)

* docs/tasks/se-flow/PHASE-1-REVIEW.md: §4 decisions, §5 facts changed, §7 partials, §8 not run, §9 condition map, §10 what Phase 2 can reuse, and the last hand-off.
* docs/tasks/se-flow/AUDIT-CORRECTIONS.md: binding where it differs from anything else (§A1 one host gate, §A2 limits, §D rows, D6.x, §F drift).
* docs/tasks/se-flow/IMPLEMENTATION-PROMPT.md: §1 rules, §3.2 network policy, §6 architecture, WP6's symptom table, WP8 (5.x groups, including tooltip, launcher, validation, announcement, checklist, KC and locale), WP9 (4.x groups), WP16, WP17, §8 UI spec, §10 definition of done.
* docs/development/se-flow-coverage.md: §4 and §5 "Other content types", §10 (C-1…C-25) and §11 (D-01…D-41).
* docs/tasks/se-flow/PHASE-1-COMPLETION.md: §3 rules, §4b findings loop, §7 REPORT and §7a FINDING formats. They apply unchanged here.

## 3. Rules (unchanged, and they override everything below)

* No change to Apty's code (apty-dap, apty-assist). All new code goes in apty-super-hero.
* Read-only toward Apty. Only GET requests the player itself makes to public content hosts. Never replay POSTs (analytics, saves, user-file writes), never call admin, Studio or authenticated APIs, never send credentials or cookies.
* No KB or customer data on disk. Responses live in memory for the open case only. No customer names, hosts, IDs or item names in the repository; tests and fixtures use synthetic tenants, names and files.
* Everything leaving the Agent or reaching a model goes through the deny list and redaction (the ResourceSource pipeline used by packages/browser-runtime/src/apty/apty-cdn-source.ts).
* Only known hosts: the one host gate (§A1) for every path. Never a URL taken from a model's free text.
* No customer code runs. Scripts are read with acorn only; tenant regexes run in the 50 ms regex worker.
* Never fabricate. Every claim about Apty's behaviour cites `repo:path:line@commit`, or is marked NOT VERIFIED. INFERRED or NOT VERIFIED conditions report as `candidate`, never as a definite ✗.
* Tests: never weaken or skip a test. Every fix is fail-then-pass. An assertion change needs a recorded decision (§5) or the owner.
* One item or group per commit. Before every push, run the affected unit and E2E files; the pre-push hook runs the full preflight. Print a REPORT after every push. Label unfinished work "partial", with the reason.
* Package rules (CLAUDE.md): `@apty/ui` depends on `@apty/agent-core` only; Chrome code stays in `@apty/browser-runtime` or the extension.

## 4. The order of work

Each phase ends with a checkpoint. Push everything, print a phase REPORT with a hand-test script for the owner (§8), and continue with the next phase. Don't wait for the owner; their findings join the queue (§6).

### Phase 1-close: finish what Phase 1 left (do first)

1. Owner answers (§5) applied.
   * Q1, SCR-15: apply the fix. The patch was kept outside the repository and is lost with the old container, so rewrite it from §3 "Block C" of the review. Make the B-2a assertion change it needs (approved).
   * Q2: keep `screenToken` and `screenTokenFunction` out of the loader's secret pass for the local check only. Add a test that proves they are still redacted on every path to a model, Ask Dapty and Copy for support. Then ST5-08 and SEL-14 decide in the browser, and the Block C partial closes.
   * Q5: make the five inferred rows candidates (D-03 / SCR-09/4x, D-18, D-22, SCR-03/5x, SCR-14/4x). Put the "inferred → candidate" rule in one place (like the scripts group's `INFERRED` set), so later phases use it. The assertion changes are approved.
   * Q6: change the `dapty-check` test, not the design. A symptom phrase ("Why does X not open?") always runs the checks, per se-flow-design "Symptom wording always runs the checks". The follow-up should be a question that still goes to the model.
2. The other two of the 3 failing E2E tests (395/398). Find the cause of each. If it's an Agent bug, fix it fail-then-pass; if it's the test, fix the test with a recorded reason; if it's the environment, document it. The target is 398/398.
3. Small gaps: D-08 (decision points) and D-10 (`custom-js.js`): close them or record exactly why they stay "?".
4. Other §7 partials:
   * WNV-07: the player release. Use the dev-mode / C-1 source where it exists, else "?" naming both rules.
   * The 4.x local-midnight stamp in another time zone: test the pure function with an explicit zone argument instead of `TZ`.
   * The regex worker from the MCP bridge path. Either give the bridge a worker or keep "unavailable", and document it.
5. Drift. Run `audit:apty-drift` against the Apty default branches' current heads (check which branch each repo releases from; it may not be `main`). For each condition whose cited lines changed, re-read it and update or add the row as AUDIT-CORRECTIONS §F did. Record the new heads; don't move the pins unless every cited line has been re-checked.
6. 5.x real-tenant smoke, items: if the owner has published synthetic test items on the KB tenant (§5 Q3), run `smoke-real-tenant.mjs` for the item and timestamp checks and record the result (GET only, no credentials). Otherwise mark it not run.

### Phase 2: tooltips, launchers, validations (both versions)

Symptoms: S-TOOLTIP, S-LAUNCHER, S-VALIDATION. Files: `tooltip.json`, `launcher.json`, `validation.json`, `validation-disable-element.json`, `popup.json` (launcher target), `smart-canvas-templates.json` (4.x), `form.json` (4.x frames).

1. Inventory first (gap hunt). Build the exact Phase 2 condition list from se-flow-coverage §4/§5 (T5-01…07, L5-01…06, V5-01…08, T4-01…06, L4-01…06, V4-01…07), AUDIT-CORRECTIONS §D, D-12 (validators), D-14 (smart canvas), F4-26 and F4-76's launcher part, and the SEL-* element rows. Then read the player at the pin for tooltips, launchers and validations in both repos (5.x `libs/client/tool-items-schema` mappers, `tool-items/{tooltip,launcher,validation}`, `element-visibility.service.ts`; 4.x `components/**/{tooltips,launchers,validations}` selectors and effects). Add every condition the inventory missed, with a new ID and a citation. Add them all to `coverage-manifest.json` under `phases["2"]`. Commit the inventory alone first.
2. Schema mirrors (`apty/schema-mirror`) for the Phase 2 files, both versions: the fields the player's schemas reject on, so a silent drop becomes a cause (for example, one blank tooltip `contentHTML` row drops the tooltip in every language, T5-01).
3. Check groups on the shared group shape (`check-group.ts`):
   * 5.x: `tooltip-5x.ts` (TP5), `launcher-5x.ts` (LN5), `validation-5x.ts` (VD5).
   * 4.x: `tooltip-4x.ts` (TP4), `launcher-4x.ts` (LN4), `validation-4x.ts` (VD4).
   * Each needs a `FAMILY_LAYER` entry, English copy, and card links where a KB card exists.
   * Reuse the existing code: Audience and Rules (WP5 engine, both segment evaluators), Element (selector probe, screen-token decision, 4.x frames F4-29 and R4-01/02, D6.3 CSS as candidate), and Launch (the start-step code for a launcher's workflow target).
   * Validators: read statically, never run. Required and length are decided. Regex is decided only in the regex worker. A custom validator is "?" unless constant (A-3). A syntax error that freezes validation is a decided cause (D-12, acorn parse).
   * The disable-group rule (blocked while any validation on it is invalid, including empty at mount) is a decided row when the inputs are on the page.
   * 4.x launchers, announcement CTAs and smart canvas move from info rows to decided rows (§7 WP9 of the review).
4. Router: replace `PHASE1_SYMPTOMS` with one enabled-symptoms set that grows per phase. Add routing phrases and the union fallback for ambiguous wording ("the tooltip/launcher isn't showing", "button does nothing", "validation not firing", "field not disabled"). Update the intake for item kinds (resolve a tooltip, launcher or validation by name or ID, the A-10 multi-application rule included). Update the KB-cards gate and the Ask Dapty question prefix per symptom.
5. E2E matrix: `se-flow-phase2-5x` and `se-flow-phase2-4x`, with a case per symptom × version, plus one case per decided cause family. Every case makes the same assertions as the Phase 1 matrix: GET only, no cookie, each path once, request counts per §3.2, no model on the check path, no customer code ran, no console errors, Re-check flips a row. Add IDs given vs found on the page, and a bare how-to.
6. Checkpoint 2: `audit:apty-coverage` reports every `phases["2"]` condition mapped. Print the phase REPORT and the hand-test script.

### Phase 3: announcements and every remaining feature

Symptoms: S-ANNOUNCE, S-CHECKLIST, S-KC, S-LOCALE, S-ONBOARD (4.x), S-LINK, S-SAVE, S-REMIND (5.x), S-SCRIPT, S-DAPTY, S-LOGS, S-PAGE. Files: `announcement.json`, `checklist.json`, `knowledge-content.json`, `onboarding.json`, `popup.json`, `application-locales.json`, `langs.json`, `labels.json`, `properties.json`, `keywords.json`, `tags.json`/`tag.json`, `most-used-content.json`, `activities.json`, `themes.json`/`theme.json`, `styles.json`, `custom-css.css`, `baseline-journey.json`, and the user file `users/{id}.json` (GET only).

1. Inventory first (gap hunt), as in Phase 2:
   * A5-02…08, A4-01…16, C5-02…05, K5-01…11, K4-01…07, O4-01…04, P5-01, G5-12 and G5-14 (locale);
   * the 5.x gap table: C-1, C-2, C-3, C-4, C-5, C-8, C-9, C-11, C-12, C-13, C-19, C-20, C-21, C-22 (C-23 and C-24 are "none visible": record them and say why there is no row);
   * the 4.x gap table: D-11, D-16, D-28, D-36, D-40, D-41;
   * anything the player has that the inventory misses. Read the 5.x `tool-items/{announcement,checklist,knowledge-content,popup}`, `visibility-rules`, `permalink`, `reminder-scheduler`, `user-preference`; and the 4.x `{announcements,onboarding,custom-content,activities,locales,themes-v2}` effects and selectors.
   * Add all of it under `phases["3"]` and commit the inventory alone.
2. Groups:
   * 5.x: `announcement-5x.ts` (AN5), `checklist-5x.ts`, `kc-5x.ts`, `locale-5x.ts`, `user-history` rows for save and remind.
   * 4.x: `announcement-4x.ts`, `onboarding-4x.ts`, `kc-4x.ts`, `locale-4x.ts`, activities.
   * Points to get right:
      * 5.x announcements: `scheduleRange` is not enforced, so say so when the SE expects dates to matter. REPEAT has no start or end guard and uses browser-local time. Only one announcement shows (by `order`, then name). An `AN:` permalink bypasses every check. "Later" lives in host `sessionStorage`; read the key only, never store it.
      * K5-05: the `KC:` permalink appears never to match. It's a candidate Apty defect; cite it.
      * 4.x announcements: all `conditions` must hold; an invalid schedule removes the announcement until reload; `properties[locale] || [1]`, else a crash.
      * The user file: read it (GET) only for the affected user. Never write. C-3 and C-4 ("a failed write is invisible", "an empty file overwrites progress") are causes the Agent names from what the file shows, never by testing a write.
      * Locale: the stored locale is "?". Then `isDefault`, the `<html lang>` prefix, the first enabled locale, and the per-field fallback to `en`.
   * S-SCRIPT, S-DAPTY, S-LOGS, S-PAGE: these already have packs. Route them through the case run and the live checklist like the other symptoms, so every symptom gets the same experience: checklist, one result, Ask Dapty in parallel, Ask AI anyway.
3. Router, intake, cards gate and Ask Dapty prefix for every Phase 3 symptom, as in Phase 2. After Phase 3 the enabled set holds every symptom in `symptoms.ts`.
4. E2E matrix: `se-flow-phase3-5x` and `se-flow-phase3-4x`, with the same assertions, plus "the user file is read with GET at most once per case and never written".
5. Checkpoint 3: every `phases["3"]` condition is mapped.

### Phase 4: hardening (release-ready)

1. Security review of all Phase 2 and 3 code (WP14 again): every new page reader and fetch path goes through the one gate and the limits. Nothing new is stored. The redaction test covers the new evidence fields. Run knip and delete what nothing reaches.
2. Full matrix: every symptom × version in one E2E run, plus the request budget per symptom (record files and bytes per case, against §3.2).
3. Performance: time to first row and to the result, per symptom, on the fake hosts. Record budgets and assert them loosely in E2E (no flaky timing).
4. UI and accessibility (§8 of the master prompt): keyboard-only use of the intake, checklist, result and Ask AI anyway; screen-reader labels; English copy only (owner U-5); long-name and RTL-safe layout. Run the existing UI tests plus axe on the side panel.
5. Live checks the owner runs (scripts only, never in CI, never stored):
   * `smoke-real-tenant.mjs` for every content kind on the KB tenant;
   * the 4.x smoke mode once a 4.x tenant is given;
   * one opt-in script that sends a synthetic question to the real ai-service (Ask Dapty) and prints only status and timing;
   * one opt-in script for Model A and Model B with the owner's own keys from the environment, never written to disk.
6. Docs: docs/STATUS.md (every row), `ORG_POLICY.md`, `PRIVACY.md`, `SECURITY.md`, a one-page SE guide ("what to type, what the rows mean, when to use Ask AI anyway"), and a release checklist:
   * building the zip;
   * the fixed extension ID through the manifest `key`;
   * Chrome and Edge loading;
   * the policy as an optional override;
   * version bump.
7. Pilot readiness: the "Was this right?" marks on every new rule family. `rule-registry.mjs` documented for the owner. The demotion path tested end to end with a synthetic CSV.
8. Drift guard: `audit:apty-drift` documented as a step before each release. List what breaks first if Apty changes a cited line.
9. Final review doc: `ALL-FEATURES-REVIEW.md` with the same sections as PHASE-1-REVIEW:
   * decisions;
   * facts changed;
   * test changes;
   * partials;
   * not run;
   * every condition in every phase with its rule ID or its "?" reason.
10. Final REPORT marked "All features complete", or listing exactly what is partial and why.

## 5. Owner decisions (answered; do not ask again)

All Phase 1 decisions in PHASE-1-REVIEW §4 and PHASE-1-COMPLETION §5 stand. New, 2026-12-04:

* Q1 (SCR-15 fix): approved, with its B-2a assertion change. Rewrite the lost patch.
* Q2 (`screenToken`): keep `screenToken` and `screenTokenFunction` for the local check only. They stay redacted on every path to a model, Ask Dapty and Copy for support, with a test proving it.
* Q3 (tenants): none yet. The owner may publish synthetic test items (one workflow, tooltip, launcher, validation, announcement, checklist and KC item) on the KB tenant; use them when they're there. 4.x stays fake-host only until a 4.x tenant is given.
* Q4 (precision): after the pilot. Not blocking.
* Q5 (five inferred rows): make them candidates. The assertion changes are approved.
* Q6 (`dapty-check` follow-up): symptom wording runs the checks. Fix the test's question, not the routing.
* Branch: keep using `phase1-4x` for all phases (the owner's Mac tracks it). No PR.
* Ask Dapty: the built-in KB default stays (A-9). Both versions use the 5.x KB application with the version prefix on the question (D-KB).
* Ask AI anyway: text only (D-ASKAI-TOOLS).

## 6. Owner findings (hand testing)

Exactly as PHASE-1-COMPLETION §4b:

1. Reproduce with a synthetic fixture.
2. Find the cause, with a citation.
3. Classify it.
4. Print a FINDING block.
5. Fix it as the next F-n if no decision is needed.

Then return to this plan where you left it. Findings come before plan work.

## 7. When to stop and ask

Only for:

* a design change no decision covers;
* an assertion change no decision covers;
* an Apty behaviour you can't cite either way and that changes a definite result (otherwise mark it NOT VERIFIED and use a candidate);
* anything that would need a POST, credentials, customer code execution, or storing customer data;
* a repository or host you can't reach.

Print what you need in one block, then carry on with the next item that doesn't depend on it.

## 8. REPORTs, checkpoints and hand-offs

* After every push: a REPORT in PHASE-1-COMPLETION §7 format (head, commits, what changed, where, Apty evidence, decisions, tests with fail-then-pass, assertions changed, manifest ruleIds, partial, questions, next).
* At each phase checkpoint: also print a hand-test script of about 8–12 cases. Give each case the version, the kind of page, what to type, and what the owner should see (rows and result). Use only synthetic names in the repo; the owner maps them to real pages.
* Before a usage window runs out: update the hand-off at the end of `ALL-FEATURES-REVIEW.md` (create it at the first push of this prompt) with the exact next step. A new session resumes from it with this same prompt.

## 9. Definition of done (all features)

* Every symptom in `symptoms.ts` is enabled and runs the case flow on 4.x and 5.x, where the version has the feature:
   * live checklist;
   * one result;
   * Ask Dapty in parallel;
   * KB cards when Ask Dapty gives up;
   * Ask AI anyway;
   * Re-check.
* `audit:apty-coverage` reports every condition in `phases["1"]`, `["2"]` and `["3"]` mapped to a rule ID or an explained "?". There are no unexplained partials.
* Full E2E is green (with the 3 Phase 1 failures resolved), and full `npm run preflight` is green.
* The security review is done for every path. Nothing customer-related is stored. Redaction is proven on every model path.
* Docs are current: STATUS, ORG_POLICY, PRIVACY, SECURITY, the SE guide and the release checklist.
* `ALL-FEATURES-REVIEW.md` is complete. Everything is pushed to `phase1-4x`. No PR.
* The final REPORT says "All features complete", or lists exactly what is partial and why.
