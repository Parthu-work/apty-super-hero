# Master prompt: finish the SE flow (Phase 3, Phase 4 and every open gap)

You are a new implementation session for the Apty Agent SE debugging flow in
`Parthu-work/apty-super-hero`. Earlier sessions finished Phase 1 (workflows),
Phase 1-close and Phase 2 (tooltips, launchers, validations) on `phase1-4x`,
up to `6793fde`. This prompt takes the work to the end: the open owner items,
Phase 3 (announcements and every remaining feature), Phase 4 (hardening) and
every gap left so far.

Work without waiting for the owner between items. Stop only for §8 reasons.
The owner reviews each REPORT in another session and may paste corrections or
hand-test FINDINGS at any time.

---

## 1. Where you start

1. `git fetch origin phase1-4x && git checkout phase1-4x && git pull`.
2. `pnpm install --frozen-lockfile`, then
   `cd apps/mcp-bridge && pnpm install --ignore-workspace --frozen-lockfile`
   (the pre-push hook needs it).
3. In your **first commit**, save this prompt verbatim as
   `docs/tasks/se-flow/FINISH-ALL.md` and add an index line to
   `docs/tasks/README.md`.
4. Read the **last Hand-off** in `docs/tasks/se-flow/ALL-FEATURES-REVIEW.md`.
   If it names an exact next step later than §4 below, resume there.
5. Commit on `phase1-4x` and push only there. Never merge another branch,
   never force-push, never open a pull request.
6. Keep using `ALL-FEATURES-REVIEW.md` as the running record: commits per
   item, test output, fail-then-pass proofs, decisions, facts changed, test
   changes, partials, not run, the condition map, and the hand-off.

## 2. Read first (only these; open other sections when an item needs them)

- `docs/tasks/se-flow/ALL-FEATURES.md`: the previous master prompt. Its §3
  rules apply unchanged. **This prompt supersedes its §4–§9** for the work
  left.
- `docs/tasks/se-flow/ALL-FEATURES-REVIEW.md`: everything since Phase 1,
  above all §3 "Phase 2 step 1…6" (the pattern to copy for Phase 3), §5, §7
  and the hand-off.
- `docs/tasks/se-flow/PHASE-1-REVIEW.md` §10 (what later phases reuse).
- `docs/tasks/se-flow/AUDIT-CORRECTIONS.md`: binding where it differs.
- `docs/development/se-flow-coverage.md`: §4 and §5 "Other content types",
  §10 (5.x gap table C-1…C-25), §11 (4.x feature flags and D-01…D-41).
- `docs/tasks/se-flow/IMPLEMENTATION-PROMPT.md`: WP6's symptom table, WP8's
  announcement, checklist, KC, locale and user-history notes, WP9, WP17, §8
  UI spec.
- `docs/tasks/se-flow/PHASE-1-COMPLETION.md`: §4b findings loop, §7 REPORT
  and §7a FINDING formats.

## 3. Rules (these override everything below)

- **No change to Apty's code** (apty-dap, apty-assist). All new code goes in
  apty-super-hero.
- **Read-only toward Apty.** Only GET requests the player itself makes to
  public content hosts. Never replay POSTs (analytics, saves, user-file
  writes), never call admin, Studio or authenticated APIs, never send
  credentials or cookies.
- **No KB or customer data on disk.** Responses live in memory for the open
  case only. No customer names, hosts, IDs or item names in the repository;
  tests and fixtures use synthetic tenants, names and files.
- **Everything leaving the Agent or reaching a model** goes through the deny
  list and redaction (the ResourceSource pipeline used by
  `packages/browser-runtime/src/apty/apty-cdn-source.ts`).
- **Only known hosts:** the one host gate (§A1) for every path. Never a URL
  taken from a model's free text.
- **No customer code runs.** Scripts are read with acorn only; tenant regexes
  run in the 50 ms regex worker.
- **Never fabricate.** Every claim about Apty's behaviour cites
  `repo:path:line@commit`, or is marked NOT VERIFIED. INFERRED or NOT
  VERIFIED conditions are candidates, through the one place that decides it
  (`agent-core/src/apty/coverage/inferred.ts`).
- **Tests:** never weaken or skip a test. Every fix is fail-then-pass. An
  assertion change needs a recorded decision (§6) or the owner.
- **One item or group per commit.** Before every push, run the affected unit
  and E2E files; the pre-push hook runs the full preflight (about 20
  minutes). Run the **full** E2E suite (about 50 minutes) only at each
  checkpoint. Print a REPORT after every push. Label unfinished work
  "partial", with the reason.
- **Package rules (CLAUDE.md):** `@apty/ui` depends on `@apty/agent-core`
  only; Chrome code stays in `@apty/browser-runtime` or the extension.
- **The `typos` hook:** Apty's real misspellings (for example
  `set_window_varaible`) and regex fragments can be "corrected" by it.
  Check every hook rewrite before amending. Allowlist real Apty spellings in
  `.typos.toml` with a comment citing the Apty line.

## 4. The order of work

### Step 0: D-01 (owner answer, do first)

`segmentJsResultProblem` (`segment-js-freeze-4x.ts`) says a segment-js
result that is a function or a plain value freezes the resolver. But
`window.var.js:89-92@bbb4cbc` turns a non-object result into `{}`, so a reply
does come.

- Correct the rows to say what the player really does with that result:
  the segments see an empty object, so segment keys and Custom user IDs
  (D-38) read nothing.
- Keep "freeze" (D-01) only for a case the code proves gets no reply (no
  reply at all, a throw before the post, or a result that can't be cloned
  for `postMessage`), with the citation. Otherwise use a candidate.
- The assertion changes are approved. Fail-then-pass, plus the affected E2E.
  One commit, then a REPORT.

### Phase 3: announcements and every remaining feature (both versions)

**Symptoms to enable:** S-ANNOUNCE, S-CHECKLIST, S-KC, S-LOCALE, S-ONBOARD
(4.x), S-LINK, S-SAVE, S-REMIND (5.x), S-SCRIPT, S-DAPTY, S-LOGS, S-PAGE.

After Phase 3, `ENABLED_SYMPTOMS` holds **every** symptom in `symptoms.ts`,
and `CASE_SYMPTOMS` every symptom that isn't answered by its own single
check (record which, and why).

**Files:** `announcement.json`, `checklist.json`, `knowledge-content.json`,
`onboarding.json`, `popup.json`, `application-locales.json`, `langs.json`,
`labels.json`, `properties.json`, `keywords.json`, `tags.json`/`tag.json`,
`most-used-content.json`, `activities.json`, `themes.json`/`theme.json`,
`styles.json`, `custom-css.css`, `baseline-journey.json`,
`smart-canvas-templates.json`, and the user file `users/{id}.json` (GET only,
at most once per case, never written).

1. **Inventory (gap hunt), committed alone under `phases["3"]`:**
   - **5.x:** A5-02…08, C5-02…05, K5-01…11, P5-01, G5-12, G5-14.
   - **4.x:** A4-01…16, K4-01…07, O4-01…04.
   - **The 5.x gap table:** C-1, C-2, C-3, C-4, C-5, C-8, C-9, C-11, C-12,
     C-13, C-19, C-20, C-21, C-22. C-23 and C-24 are "nothing visible":
     record them and say why there is no row.
   - **The 4.x gap table:** D-11, D-16, D-28, D-36, D-40, D-41, and the
     remaining feature-flag rows for these symptoms.
   - **Read the player at the pins** for anything the inventory misses:
     - 5.x: `tool-items/{announcement,checklist,knowledge-content,popup}`,
       `visibility-rules`, `permalink`, `reminder-scheduler`,
       `user-preference`, locale resolution, `active-dialog.service.ts`;
     - 4.x: `{announcements,onboarding,custom-content,activities,locales,
       themes-v2,group-content,keywords}` effects, selectors and helpers.
   - **Read every file the audit reports as uncited** under those folders,
     as Phase 2 did for its 10. Record each one that decides nothing, with
     `repo:path:line@commit`.
   - **Re-cite before writing a rule:** WP8 marks A5-07's one-at-a-time and
     dialog gates "NOT VERIFIED at line level". Phase 2 found three
     se-flow-coverage §4 citations off at the pin. Every cited range must
     match at the pin before a rule uses it.
2. **Schema mirrors** for the Phase 3 files, both versions: the fields the
   player's schemas reject on, so a silent drop becomes a cause.
3. **Check groups,** one commit each, on the shared group shape. Each needs
   a `FAMILY_LAYER` entry, English copy, and card links where a KB card
   exists.
   - **5.x:** `announcement-5x.ts` (AN5), `checklist-5x.ts` (CL5),
     `kc-5x.ts` (KC5), `locale-5x.ts` (LO5), `popup` rows, and the
     user-history rows for save, remind and favourites (UH5).
   - **4.x:** `announcement-4x.ts` (AN4), `onboarding-4x.ts` (ON4),
     `kc-4x.ts` (KC4), `locale-4x.ts` (LO4), activities (AC4), plus group,
     tags, most-used, favourites and search (D-29, D-30, D-31) for S-KC and
     S-LIST.
   - **Points to get right:**
     - **5.x announcements:**
       - `scheduleRange` is **not enforced**, so say so when the SE expects
         dates to matter.
       - REPEAT has no start or end guard and uses browser-local time;
         `maxOccurrences` applies.
       - Only one announcement shows, the first by `order` then by name,
         and none while a dialog is active.
       - An `AN:` permalink bypasses every check.
       - "Later" is in host `sessionStorage`; read only that key, never
         store it.
     - **4.x announcements:**
       - **all** `conditions` must hold;
       - an invalid schedule removes it until reload;
       - the busy gate;
       - goals;
       - session dismissal;
       - `ignoreSegmentationCheck`;
       - smart-canvas CTAs by button `id` (D-14);
       - `properties[locale] || [1]`, else a crash: name the crash as an
         Apty defect.
     - **Checklists:** 0 items means the checklist is dropped. An item needs
       a visible, locale-valid target. It's ticked iff its id is in `flows[]`
       or `customContents[]` of the user file. The 5.x checklist tab is
       hidden with no visible items (C-13).
     - **Knowledge content:**
       - K5-05, the `KC:` permalink that appears never to match, is a
         candidate Apty defect, with the citation;
       - 4.x KC is matched on `externalUniqueId` with no segment check (D-32);
       - media opened outside a user gesture is popup-blocked (C-19); this
         is NOT VERIFIED where marked.
     - **Locale:**
       - the stored locale is "?";
       - then `isDefault`, then the `<html lang>` prefix, then the first
         enabled locale;
       - then the per-field fallback to `en`.
     - **Close the Phase 2 language gap:** once `locale-5x.ts` decides the
       widget's language, T5-02 and L5-03 use it, so they stay candidates
       only when the locale itself is "?". This needs fail-then-pass in the
       Phase 2 tests; the assertion changes are approved.
     - **User file:**
       - read it (GET) only for the affected user, and never write;
       - C-3 (a failed write is invisible) and C-4 (an empty file overwrites
         progress) are causes the Agent names from what the file shows,
         never by testing a write;
       - C-2: identity falls back to the Apty ID per application and
         environment.
     - **Reminders (C-11):**
       - past-due reminders never fire;
       - skipped on a restricted URL;
       - one timer per tab;
       - the 24.8-day overflow is NOT VERIFIED, so it's a candidate.
     - **Theme, CSS, fonts (D-11, D-40, C-21):** read as text only. A page
       CSP `font-src` or `style-src` block is decided from the CSP header
       the Agent already reads.
     - **D-16 pulse-only and D-28 legacy `/assist`:** decided from the flags.
       On `/assist` the content files don't apply, so say so and stop
       file-based rows.
   - **S-SCRIPT, S-DAPTY, S-LOGS, S-PAGE:** they already have packs. Route
     them through the case run and the live checklist like every other
     symptom: checklist, one result, Ask Dapty in parallel, KB cards when it
     gives up, Ask AI anyway, Re-check.
4. **Router, intake, cards gate and Ask Dapty prefix** for every Phase 3
   symptom, as Phase 2 step 4 did:
   - routing phrases, plus a union fallback for ambiguous wording ("the
     popup keeps showing", "my progress is lost", "the checklist isn't
     ticking", "wrong language", "the link does nothing");
   - item resolution by name or ID for each kind, with A-10 for items;
   - the item kind in the Ask Dapty question;
   - English titles.
5. **E2E matrix:** `se-flow-phase3-5x` and `se-flow-phase3-4x`. Give each
   symptom × version a case, plus one per decided cause family, the union,
   A-10 for an item, IDs given vs found, a bare how-to, and Re-check flipping
   a row. Each case asserts the Phase 1 hygiene set, plus "the user file is
   read with GET at most once and never written". Prove fail-then-pass on
   the source before the Phase 3 router commits, as Phase 2 step 5 did.
6. **Checkpoint 3:**
   - `npm run audit:apty-coverage` with `--phase 1,2,3` (update the npm
     script) reports every condition mapped;
   - the full E2E suite is green;
   - add a REVIEW section;
   - print the phase REPORT and a hand-test script of 10–14 cases;
   - continue straight to Phase 4.

### Phase 4: hardening (release-ready)

1. **Security review of all Phase 2 and Phase 3 code** (WP14 again):
   - every new page reader and fetch path goes through the one gate and the
     limits, and closing the case cancels it;
   - nothing new is stored;
   - the redaction test covers every new evidence field, including
     `sessionStorage` reads, the user file, themes and CSS;
   - run knip and delete only what nothing reaches.
2. **Uncited Apty files:** read every file the audit still lists as cited by
   no range, under all audited roots (59 after Phase 2). Each one either gets
   a condition or a recorded "decides nothing", with the citation. The target
   is no unexamined file.
3. **Full matrix and budgets:** every symptom × version in one E2E run.
   Record the request and byte budget per symptom, against §3.2 of the
   master prompt. Measure time to first row and to the result per symptom on
   the fake hosts, and assert them loosely (no flaky timing).
4. **UI and accessibility (IMPLEMENTATION-PROMPT §8):**
   - keyboard-only use of the intake, checklist, result, KB cards and Ask AI
     anyway;
   - screen-reader labels;
   - English copy only (owner U-5); `locales.test.ts` holds any added
     locale file to `en.json`;
   - layout safe with long names;
   - axe on the side panel for each card type.
5. **Owner items to settle and record:**
   - **The MCP `offscreen` permission:** write a short trade-off in REVIEW
     (what the bridge loses without it, and the install-prompt impact) and
     ask the owner once, in the Phase 4 REPORT. Don't add it unasked.
   - **W5-51 drift guard:** add a check to `audit:apty-drift`, or a
     documented release step, that flags W5-51 when an `rc-*` branch
     contains `bc82576a`. Also list every other `development`-only change
     found, with its condition.
   - **D-10:** stays partial (the probe's path and token are never the
     Agent's). Confirm the wording on its row.
6. **Live checks the owner runs** (scripts only, never in CI, nothing
   stored, GET only toward Apty content):
   - `smoke-real-tenant.mjs` extended to every content kind. It runs against
     the KB tenant once the owner publishes one synthetic item of each kind.
     Until then it prints "not published".
   - the 4.x smoke mode, once a 4.x tenant is given;
   - an opt-in script that sends one synthetic question to the real
     ai-service (Ask Dapty) and prints only status, timing and whether
     guidance came back;
   - an opt-in script for Model A and Model B using the owner's own keys
     from the environment, never written to disk.

   Document all four in `docs/development/se-flow-real-tenant.md`.
7. **Docs:**
   - `docs/STATUS.md`, every row;
   - `ORG_POLICY.md`, `PRIVACY.md`, `SECURITY.md`;
   - a one-page **SE guide** (`docs/se-guide.md`): what to type for each
     symptom, what ✓ ✗ ? and "possible cause" mean, when to give IDs, when
     to use Re-check and Ask AI anyway;
   - a **release checklist** (`docs/development/release.md`):
     - build the zip;
     - the fixed extension ID through the manifest `key`
       (`bpiondflhhdplemamgggcdajclmoeple`);
     - load in Chrome and Edge;
     - the built-in KB, with the policy as an optional override;
     - version bump;
     - `audit:apty-drift` before release.
8. **Pilot readiness:**
   - the "Was this right?" mark on every rule family from Phases 2 and 3;
   - `rule-registry.mjs` documented for the owner;
   - demotion tested end to end with a synthetic precision CSV.
9. **Final review:** complete `ALL-FEATURES-REVIEW.md`. §9 must list every
   condition in phases 1, 2 and 3 with its rule ID or its "?" reason. Add a
   final full E2E run and a full `npm run preflight`, with counts.
10. **Final REPORT,** marked **"All features complete"**, or listing exactly
    what is partial and why. Include a final hand-test script covering every
    symptom (about 20 cases).

## 5. Gaps carried into this prompt (each must end closed or explained)

| Gap | Where it is handled |
|---|---|
| D-01: "freeze" claimed where the code gives `{}` | Step 0 |
| T5-02 / L5-03 stay candidates because the 5.x widget language isn't read | Phase 3, locale |
| A5-07 gates marked NOT VERIFIED at line level; three wrong §4 citations found in Phase 2 | Phase 3 step 1, re-cite |
| 59 audited Apty files cited by no range | Phase 3 step 1 (its folders), Phase 4 step 2 (the rest) |
| `audit:apty-coverage` must check every phase | Phase 3 step 6 (`1,2,3`) |
| The MCP bridge regex "unavailable" (`offscreen` permission) | Phase 4 step 5, one owner question |
| W5-51 changes in Apty `development`, unreleased | Phase 4 step 5, drift guard |
| D-10 partial by design | Phase 4 step 5, confirm the wording |
| Screen rows "?" on capture-only cases (redacted bodies) | By design; keep it in §7 |
| 5.x real-tenant smoke for items not run (no published test items) | Phase 4 step 6 |
| 4.x real tenant, real Ask Dapty KB, real models never run | Phase 4 step 6 (owner-run scripts) |
| No pilot marks, so no precision data | Phase 4 step 8 (ready for the pilot) |

## 6. Owner decisions (answered; do not ask again)

All decisions in PHASE-1-REVIEW §4, PHASE-1-COMPLETION §5, ALL-FEATURES §5
and ALL-FEATURES-REVIEW §4 stand. New, 2026-12-04:

- **D-01:** follow the evidence (Step 0). Assertion changes approved.
- **The MCP `offscreen` permission:** not now. Ask once in Phase 4 with the
  trade-off.
- **W5-51:** no row change until a release contains `bc82576a`; add the
  drift guard in Phase 4.
- **Phase 3 language gap:** when the locale group decides the widget's
  language, T5-02 and L5-03 use it. Assertion changes approved.
- **Branch:** keep `phase1-4x` for all work. No PR.
- **Ask Dapty:** the built-in KB default stays (A-9). Both versions use the
  5.x KB application with the version and item-kind prefix on the question.
- **Ask AI anyway:** text only (D-ASKAI-TOOLS).

New, 2026-12-05 (ALL-FEATURES-REVIEW §4 has the full list). These
supersede the lines above where they differ:

- **The MCP `offscreen` permission:** not added. Decided; not asked again.
- **Ask Dapty:** the built-in KB is the **only** source. The policy's
  `askDapty` / `askDaptyWhen` override is removed (U-2).
- **The KB cards fallback:** removed with the local KB pack system (U-3).
  When Ask Dapty gives up or fails, the case shows the checks' result and
  Ask AI anyway.
- **The Agent's UI languages:** English only; the `zh` copy is removed
  and the i18n framework kept (U-5).
- **Unpublished 5.x file:** `200` with `{"status":404,"message":"Not
  Found"}`, verified live; the bare 404 stays handled (4.x NOT VERIFIED).
- **The 4.x page user:** read automatically (A2). **D-41:** a local-only
  redaction exception for `widgetSessionTracker` (A3). **Ask Dapty
  timeout:** no re-POST after acceptance; Retry by the SE (A4).
  **Re-check under ask-first:** no intake (A6).

## 7. Owner findings (hand testing)

Exactly as PHASE-1-COMPLETION §4b:
1. Reproduce with a synthetic fixture. Never copy customer names, hosts,
   IDs or item names into the repository.
2. Find the cause, with a citation.
3. Classify it.
4. Print a FINDING block.
5. Fix it as the next F-n if no decision is needed.

Then return to this plan where you left it. Findings come before plan work.

## 8. When to stop and ask

Only for:
- a design change no decision covers;
- an assertion change no decision covers;
- an Apty behaviour you can't cite either way **and** that changes a
  definite result (otherwise mark it NOT VERIFIED and use a candidate);
- anything that would need a POST, credentials, running customer code, or
  storing customer data;
- a repository or host you can't reach.

Print what you need in one block, then carry on with the next item that
doesn't depend on it.

## 9. REPORTs, checkpoints and hand-offs

- **After every push:** a REPORT in PHASE-1-COMPLETION §7 format (head,
  commits, what changed, where, Apty evidence, decisions, tests with
  fail-then-pass, assertions changed, manifest ruleIds, partial, questions,
  next).
- **At Checkpoint 3 and the end of Phase 4:** also print a hand-test script.
  Give each case the version, the kind of page, what to type, and what the
  owner should see. Use synthetic names; the owner maps them to real pages.
- **Before a usage window runs out:** update the hand-off at the end of
  `ALL-FEATURES-REVIEW.md` with the exact next step. A new session resumes
  from it with:
  "Continue the SE-flow work. Read `docs/tasks/se-flow/FINISH-ALL.md` and
  the last hand-off in `docs/tasks/se-flow/ALL-FEATURES-REVIEW.md` on
  `phase1-4x`, then resume from the exact next step it names."

## 10. Definition of done

- Every symptom in `symptoms.ts` is enabled and runs the case flow on 4.x
  and 5.x where the version has the feature:
  - live checklist;
  - one result;
  - Ask Dapty in parallel;
  - KB cards when Ask Dapty gives up;
  - Ask AI anyway;
  - Re-check.
- `audit:apty-coverage --phase 1,2,3` maps every condition to a rule ID or
  an explained "?". No audited Apty file is left unexamined. No partial is
  unexplained.
- Full E2E and full `npm run preflight` are green, with counts recorded.
- The security review covers every path. Nothing customer-related is
  stored. Redaction is proven on every model path, Ask Dapty and Copy for
  support.
- The docs are current: STATUS, ORG_POLICY, PRIVACY, SECURITY, the SE
  guide, the release checklist and the real-tenant scripts doc.
- `ALL-FEATURES-REVIEW.md` is complete, everything is pushed to
  `phase1-4x`, and there is no PR.
- The final REPORT says **"All features complete"**, or lists exactly what is
  partial and why, with the owner-run live checks listed as the remaining
  real-world steps.
