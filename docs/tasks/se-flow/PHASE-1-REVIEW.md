# Phase 1 review: workflows, 4.x and 5.x

Running record for the owner's review (PHASE-1-WORKFLOWS.md §8). Filled in
as each work package lands; the final hand-over completes every section.

Branch `claude/blissful-cannon-g8o8bz`, started from
`claude/amazing-gauss-1q2tme` at `f6b682e` (session A: WP0–WP8). Integration
branch `phase1-4x` (session C: WP9, the merges, WP10), started from
`claude/blissful-cannon-g8o8bz` at `9089f78`.

## 1. Commits per work package

| WP | Commit | Summary |
|---|---|---|
| WP0 | `5f8fdaa` | Baseline and status rows |
| A1 + A2 | `bd40106` | One host gate for every path; fetch time and byte limits; abort on case close |
| WP1 part 1 | `fe59fa4` | WNV-07 per environment from player 5.2.4, version-gated; the coverage-manifest checker |
| WP1 part 2 | `6687141` | `docs/development/coverage-manifest.json` (218 conditions, 768 cited ranges, hashed); `audit:apty-coverage`, `audit:apty-drift` |
| WP2 | `7364feb`, `88d2bf3`, `7eb4589` | Version adapters (4.x and 5.x), 4.x replay, page probes for both versions and modes, the 5.x player-version reader (WP17 C-1) feeding WNV-07; review fixes (page patterns wildcard-only, no tenant RegExp run, the owner's version order) |
| WP2 follow-up | `5a727fe` | Tenant and page RegExps run only in the regex worker, 50 ms per match (owner decision); 4.x regex environment matching runs again, asking for IDs only on a timeout or no worker |
| Security review fixes | `abf1b7f` | The review of `90aee68`..`5a727fe` (2026-11-29): no tenant or page pattern runs as a RegExp outside the worker any more; `.`/`..` refused as path IDs |
| WP4 | `a9cf994` | Schema-drop mirrors (agent-core `apty/schema-mirror`), marked on every loaded file; SCH-01…SCH-04 rows in the content and element checks; parity table in `docs/development/schema-mirror-parity.md` |
| WP5 | `29f23c6`, `fbd9737` | The 5.x rule engine and both segment evaluators in agent-core (`apty/rules`); a MAIN-world reader of only the keys the rules name; rules decided on the page before the content and widget checks, with ✓ / ✗ / ? rows and masked values |
| WP6 | `975dcd9`, `ba15953`, `1b0b619` | Symptoms and their check groups (agent-core `apty/coverage/symptoms`), `routeSymptoms` (S-WIDGET, S-LIST, S-AUTO, S-LAUNCH, S-STEP); the intake (`case-run/intake.ts`, `case-intake.ts`) asking only what is missing, in one card (`@apty/ui` `IntakeCard`), with the tenant-mismatch confirm and pinning; the D-ASKFIRST setting, lockable by the policy's `aptyAskFirst` |
| WP7 | `5f7c010`, `9089f78` | The live checklist: `ChecklistRow` (agent-core `case-run/rows`); a streamed `LocalAnswer` (`progress`, `final`, B1) the agent drains as `tool_call_progress`; the case recorder and the session keep only the final result; Context and Load rows from the case's replay; `@apty/ui` `ChecklistProgress` |
| WP8 part 1, part 2 | `841c49a`, `dbda972` | 5.x Auto-trigger (`autotrigger-5x.ts`, AT5-01…05), Launch start step and Steps order gap (`steps-5x.ts`, LC5-01, ST5-01, ST5-02), added to the content check for S-AUTO and S-LAUNCH; the steps file `workflow-{id}.json` read for S-LAUNCH |
| WP9 | `5467d0a` (`phase1-4x`) | 4.x check groups: `load-4x.ts` (LD4, Load / Widget and the G4-04 locale row, keeping the W4X rows), `flow-4x.ts` (FL4 list, launch and steps; AT4 auto-trigger and its history), `frames-4x.ts` (FR4), on a shared group shape (`check-group.ts`: `files(version, symptom)`, rows plus causes) and the page facts the 4.x player reads (`page-facts-4x.ts`); `groupsForVersion` (D6.2) |
| WP8 items 2–5 (session C) | `1ccdd60` (`phase1-4x`) | `workflow-5x.ts` (LD5 load, LC5 launch: `WF:` permalink, entry point decided by `ruleEval`; ST5 steps; LI5 item info; UH5 user history; the timing and dialog rows the files cannot decide) on the shared group shape; fix: the steps file is `workflow-{sourceId}.json` |
| WP10 (session C) | `4233bdc`, follow-up (`phase1-4x`) | The case run: agent-core `case-run/aggregate.ts` (de-dupe by rule and subject, gate order with SCR-13 after Load, `issues` / `candidates` / `clear` / `no_data`, "Changed since last check"); browser-runtime `case-run/orchestrator.ts` (union of the groups' `files(version, symptom)`, fetched once, six at a time, then the item's files; groups via `Promise.allSettled`; a thrown group is a "?" row; abort), `case-4x.ts` + `probes/page-4x.ts` (the 4.x page facts), `case-answer.ts` (4.x case result; 5.x: the pack's gates beside the WP8 rows); responder runs Phase 1 workflow symptoms as a case; C7: the result settles with the checks, Ask Dapty arrives after (`LocalAnswer.after`, `tool_call_update`); `@apty/ui` `CaseResult`, extension `CaseRunSection` with Re-check |
| Merges (session C) | `73959a7`, `4bd45c6` | `claude/blissful-cannon-g8o8bz` at `dbda972` (WP8 parts 1 and 2, session A) and `phase1-dapty` at `ef96442` (WP11, session B) merged into `phase1-4x`; conflicts were add/add only (`types.ts`, `card-layers.ts`, the review and STATUS tables), both sides kept |
| WP3 | `90aee68` | The Apty Client is off by default (`aptyClientRecord`); the probed-CDN path and stored chats run on the case's replay; `inspect_extension_network` answers from `fetch_apty_file`; first-run, Options, Preflight and the settings card follow |
| WP8 parts 3–8 (session A) | `64da9aa`, `a52f986`, `be59857`, `cfe28d8`, `d605d57`, `8cc1199`, `5283a23` | 5.x Load, Launch and Steps groups, list names and labels, the screen token from the files, split steps, CNV-05 English fallback |
| WP8 reconciliation | `d4b51fb`, `0e9f24b`, `5853aad`, `fc88b80` | Session A and B merges; one implementation per condition; the full E2E run for WP8 |
| WP11 (session B) | `4e71d01`, `ef96442`, `8e6c4a9`, `0e49692`, `690f666`, `e9c80f1`, `0f6ac47`, `bdee0b5`, `5baeadd` | The askDapty policy and reply classifier, the client and cards gate, the guidance panel, KB cards on a give-up, the Ask Dapty E2E, the version-prefixed question, abort after the Response is collected |
| WP12 | `73aaa2b`, `5eaded6`, `b029283`, `a16384e` | Ask AI anyway (chain, quality check, Model A and B); security fixes; E2E against OpenAI and Anthropic fakes; text-only (owner decision) |
| WP10 follow-ups | `2b17295`, `4158e07` | Copy for support (rule IDs, statuses, citations); one request per file per case |
| WP16 | `a4f7f74`, `aa01b5e`, `c02da84`, `6167193`, `f062916`, `642fbce` | 4.x script files read as text; the page CSP from the response header; static checks on customer scripts, never run (acorn); SCR-12, SCR-10; D-01 / SCR-13 as a candidate |
| WP17 | `2b2a7f0`, `1319e6d`, `c0f02b7` | D-16, D-41, C-1; C-8 and C-9 (the player on the page); the 5.x user file and cache (C-2 to C-5) |
| WP13 | `a41696d`, `2a2986d` (A-8), `91a1d95` (D-1 part 2), `1134c2c` (D-1 part 1) | The real-tenant smoke test (5.x, then 4.x mode); the "Was this right?" mark, precision and resolution exports, the rule registry and demotion |
| Block A | `e5733df`, `5b6c1c7`, `9957859`, `55cc994`, `49a3747`, `99ad86a`, `751e5be`, `2a2986d`, `0ccb5dc`, `fd56fe8`, `77ad8b5`, `a79c4bc`, `e7e3170`; partials `39d95ad`, `73feeb5`, `8d9e175` | A-1 to A-10, A-1b, A-10b, A-5 for 4.x; the A-1, A-6 and A-3/A-4 (4.x) partials |
| WP15 (D-3) | `1522fe4`, `ae368f6`, `169c697` | The 5.x and 4.x case matrices and the shared kit; no `app-urls.json` when all three IDs are given |
| WP14 (D-2) | `2d4ef33`, `cd10760`, `4746f5c` | One host gate, limits and abort on close, nothing stored; privacy and security docs; knip |
| D-4 | `adb773d` | `docs/STATUS.md` Phase 1 rows |
| Block B | `bcbbffe`, `5f0c392`, `0693814`, `17e3d64`, `56c229d`, `e5ae5a5`, `c0c58d1`, `1ebebad`, `34f6058`, `9b3c813` | The 56 conditions without rule IDs, to 218/218 (§3 "Block B") |
| Block C | `de32b48` | ST5-07 container score, ST5-08 screen-token gate (SCR-15 fix waits for the owner) |
| Block E | the commit after `1134c2c` | This file's §1–§9, the full E2E run |

## 2. Test output

### WP0 baseline (`f6b682e`)

- `npm run preflight`: green. Unit tests: agent-core 724, browser-runtime
  2,277, ui 535, browser-extension 790, dom-snapshot 468,
  apty-debug-contract 151, mcp-bridge 72, tooling scripts 305.
- `npm run build`: green. `replay-source.e2e.test.mjs`: 3 of 3.
- Audits: all green except `lint:dependencies` (nine test-only exports of
  the replay slice), fixed in A1 + A2.

### A1 + A2

- `npm run preflight`: green. Unit tests: agent-core 734 (+10),
  browser-runtime 2,296 (+19), the rest unchanged.
- Every master §1.4 audit green, `lint:dependencies` included;
  `policy:check` passes on each file in `tooling/scripts/policy/fixtures/expected/`.
- E2E (targeted: every file on a changed path): `replay-source` 3/3,
  `dapty-cdn` 5/5, `dapty-capture` 3/3, `client-test-recorder` 3/3,
  `four-x-evidence` 2/2, `get-evidence` 3/3, `visibility-check` 16/16,
  `org-policy` 4/4, `cases` 3/3. The full suite was started and stopped
  after 7 of 85 files (all passing): at this machine's pace it takes about
  8 hours, so it runs once for the Phase 1 hand-over.
- Found by E2E and fixed before the commit: with the host refused, the
  legacy page-probe path also reported "no Apty config", hiding a 5.x
  player that is on the page; it now keeps the probe and withholds only
  the files.

### WP1 part 2: the coverage manifest

- **How it was seeded.** Every Phase 1 condition (§5.1 plus AUDIT-CORRECTIONS
  §D) was resolved to full `repo:path:line@commit` ranges by 11 agents, one
  per condition group, each opening every file it cited at the pinned
  commit; 11 further agents then tried to refute each citation
  independently. They flagged 24 entries (41 problems). Every problem was
  reviewed by hand: 20 ranges were tightened or replaced with ranges the
  verifier had opened, 7 supporting ranges were added, 5 ranges the merge
  had dropped although the verifier accepted them were restored, 4
  statuses were lowered to `inferred`, and 10 condition texts were reworded
  to match the code (W5-01, P5-01, W5-70, C-18, P4-18, SCR-13/4x, SCR-14/4x,
  D-05, D-26, D-28). Cross-references between conditions that each have an
  entry were removed from the alias lists.
- **Result.** 218 conditions (99 for 5.x, 119 for 4.x), 768 ranges: 162
  `verified`, 36 `corrected` (the inventory's lines were off), 20
  `inferred`, none `not_found`. Every Phase 1 condition ID has an entry
  (`--phase 1`).
- `npm run audit:apty-coverage` (at the pins `3f3adba` / `bbb4cbc`): green.
  `npm run audit:apty-drift` (at the checkouts' HEAD, apty-dap `dc502c81`):
  green after re-verifying the 7 ranges `a2d73e67` moved (below). 63 player
  files under the visibility directories are listed as unmapped (they hold
  no Phase 1 condition: tooltips, launchers, announcements and the like).
- Without both checkouts the command checks the manifest's shape and the
  phase list, prints "line check skipped: reference checkouts not found"
  and exits 0, so preflight and CI never depend on them.

### WP2

- `npm run preflight`: green. Unit tests: agent-core 755+ (adapters 50),
  browser-runtime 2,340+ (probes 14, replay 58).
- E2E: new `replay-4x` 3/3 (a fake 4.x Extension-mode Client, no Client
  record: the probe finds the player, app-urls.json matches the page, the
  flow check reaches its verdict with no model request, every request a
  GET with no cookie and the empty `token=`, `flow.json` stamped `31` from
  the merged content-config); `replay-source` 4/4 (new: the 5.x release
  read from the injected config); `get-evidence` 3/3, `visibility-check`
  16/16, `dapty-cdn` 5/5, `four-x-evidence` 2/2, `client-test-recorder`
  3/3, `dapty-capture` 3/3, `dapty-check` 4/4, `cases` 3/3, `first-run` 1/1.
- An adversarial review of the diff ran before the commit: four lenses
  (parity with the players, correctness, security, tests), each finding
  checked by an independent skeptic. Confirmed and fixed: wildcard patterns
  from the page could backtrack (ReDoS) in the Agent's context (now a
  linear matcher, exact to the players' reading in 14 parity cases; a raw
  4.x RegExp is run only when short and free of nested quantifiers); page
  length caps were enforced only in the page's realm (now re-checked on the
  Agent's side); the 4.x self-hosted host and environment are now chosen as
  the player does (pre-match with config.json's flag, hosted feature flags,
  env 1 fallback, also for pinned IDs); 4.x Extension `config.json`
  app-urls come before app-urls.json; a malformed `data-app-urls` is "no
  config"; several players on one page are asked about (A12); the page's
  release is credited only to its own tenant, never from a self-hosted
  `clientVersion`, and read per tab and URL with no Client config request;
  matched IDs pass the shape gate; no page pattern is echoed to the model;
  the release text is bounded; no content-config is requested for a stamp
  that does not read it.

### WP3

- `npm run preflight`: green. Unit tests: browser-runtime 2,350+, browser-extension 800+, ui 774, agent-core 755+.
- New unit tests: the source order in `apty-files` (off reads Apty's files
  itself and never finds, pings or asks the Client; optional asks the
  Client first; each SE-facing failure; an unreadable setting counts as
  off; the default is off), the Ask Dapty chat with the record off, the
  Client provider's gate (every request refused with `record_off` and
  nothing sent; Apty Studio not gated), `inspect_extension_network` and
  the file-fetch responder answering from `fetch_apty_file`, Preflight's
  "not used" row, the first-run rows, the Options visibility
  (`apty-sections.test.tsx`).
- E2E: 81/81 across the 18 files the change touches (`dapty-cdn`,
  `visibility-check`, `apty-client`, `card-to-check`, `lookup`, `preflight`,
  `client-test-recorder`, `dapty-capture`, `dapty-check`, `get-evidence`,
  `replay-source`, `replay-4x`, `first-run`, `four-x-evidence`, `studio`,
  `org-policy`, `a11y-options-light`, `cases`). `dapty-cdn` passes with
  `aptyClientRecord` absent (the Client receives nothing) and, with
  `optional`, asks the answering Client before the CDN.

### WP2 follow-up: the regex worker

- Unit: the worker's answer (no flags, unanchored, invalid), the runner with
  a real Node worker (a normal match, an invalid pattern, `(a+)+$` on
  32 a's and a "b" stopped at the limit and the next pattern answered by a
  new worker, no worker available, the cache), the 4.x matcher with each
  outcome, the replay with a match, an invalid pattern and a catastrophic
  one (agent-core 755+, browser-runtime 1,316 in `src/apty`).
- E2E `replay-4x` 4/4, new: in the built extension, with the tenant's
  regex flag on, a RegExp-only pattern picks the environment, an invalid
  one is named, and `(a+)+$` on a page URL of 28 a's and a "b" answers
  "took too long to evaluate" (the whole test 3.4 s).

### Security review of `90aee68`..`5a727fe` (2026-11-29)

The push's automatic review did not complete (the review API was busy), so
it was rerun by hand on the two commits. Findings and fixes:

- **High, fixed.** Tenant and page patterns still ran as RegExps in the
  Agent's own context, in the check packs, which the regex-worker commit
  had not reached: the widget checks' raw RegExp reading of environment
  URLs (`url-patterns.ts` `regexOutcome`; `widget-not-visible-4x.ts`
  `pickEnvironment4x`, `appDataEnvironment`), and every star pattern built
  as a `.*`-joined RegExp (`patternMatches`, `hostMatches`,
  `starPatternMatches`, Ask Dapty's `originMatches`), which backtracks
  polynomially on a pattern of many `*` (`*e*e*e…*Q` did not finish in
  120 s). WP3 made the 4.x widget check reachable without a Client record,
  so by default. Now: star patterns use agent-core's linear
  `wildcardMatches` and the new anchored `wildcardMatchesWhole`; the raw
  RegExp readings use outcomes the regex worker computes before the check
  (`regex-outcomes.ts`: at most 200 patterns and 3 s per check), and a
  pattern that timed out leaves the environment open ("the pattern took
  too long to evaluate"). No tenant or page pattern is passed to
  `new RegExp` outside the worker.
- **Low, fixed.** A user or chat ID of `..` passed the path-segment check;
  `fetch` resolves it one folder up on the same host. `.` and `..` are now
  refused (catalogue and stored-chat list).
- **Low, wording.** With the record off the Agent still reads the page's
  script tags and, once the SE allows it, Chrome's list of extensions for
  the Client's version (the owner's C-1 order): neither contacts the
  Client. The comments that said "never detects" now say what is gated.
- Checked and sound: every message to the Client passes the provider's
  gate; `fileNameOf` cannot reach another path or host; the runner's
  timeout, restart and answer IDs.

### WP4

- `npm run preflight`: green.
- agent-core: 37 mirror tests (each listed 5.x cause, the step-file and
  whole-file rules, segment, rule, app-urls, content-config, user file,
  the 4.x faults). browser-runtime: the loader marking (both versions,
  unknown version untouched), and each row: a dropped workflow with its
  field and item, the whole-item drop after CNV-05, a dropped rule hiding
  its items, a dropped segment no longer limiting who sees one, app-urls
  read as empty, the scan's "dropped" blocker, a rejected step file in the
  element check ("…step 3 has advanceOn empty…, so the workflow has no
  steps and cannot start").
- Parity table: `docs/development/schema-mirror-parity.md`, each check
  with the Apty line it mirrors; the manifest's W5-04, W5-05, W5-15 and
  W5-41 now carry SCH-01…04.

### WP5

- `npm run preflight`: green.
- Parity: 83 `{definition, context, expected}` cases
  (`packages/agent-core/src/apty/rules/parity-cases.json`), each naming the
  Apty line it covers, cover every operator, every predicate, a missing value
  for each negating operator, the date-first parse, an invalid pattern,
  path arrays and short-circuiting. Every case was also run through
  apty-dap's own rules engine at `3f3adba` (its `compare`, `predicate`,
  `resolver` and `rule-evaluator` bundled as they are): 83 of 83 agree. That
  run caught one expectation of mine that was wrong (`"130" gte 120` is
  false in the player: `"130"` parses as the year 130 first).
- Agent-only behaviour: unread sources are "?" with the reason; an AND is
  decided by a false child and an OR by a true one whatever is unknown
  before it; an invalid pattern fails the whole pass naming the rule; a
  pattern that took too long leaves its rule "?"; 4.x relations including
  absent keys and code-running keys; 5.x audiences; the UA classifier.
- The page reader in jsdom: calls no function, getter or page `toString`,
  reads only the keys asked for, caps at 2 KB, masks nothing itself.
- Rows: ✓ a matching segment, ✗ no segment matches (CNV-09, WNV-06), ✗ a
  false visibility rule (CNV-12), ? storage the page blocks, ? a timed-out
  pattern, ? every rule after an invalid one, values masked.
- E2E `rule-eval` 2/2 (new): the page sets localStorage and a window
  variable; the card shows ✓ "Sales team" and ✗ "Silver customers"
  ("window.crm.tier "gold" is not "silver"") with the email masked and the
  unrequested window value never read; no model request.

### Security review of `29f23c6` (WP5, 2026-11-29)

The commit review flagged that the rule rows masked values only by their
shape: a session token stored under a key such as `sessionToken` showed in
full. Fixed: each value is redacted with its key (`redactJsonTextInMode`),
so a value under `token`, `session`, `auth` and the like is masked, and a
cookie's value is never shown unless redaction is off (its length is). A
test puts a token in localStorage and a cookie and checks neither reaches
a row.

### WP6

- `npm run preflight`: green.
- Router: each Phase 1 symptom from three phrasings, mixed phrasings giving
  several, how-to and "investigate" giving none (`router.test.ts`, 74).
  `routeSymptom`'s own tests are unchanged; the responder falls back to
  `routeSymptoms` only for a message `routeSymptom` has no route for (S-AUTO,
  S-LAUNCH wording).
- Intake (`intake.test.ts`, 17): labelled 5.x UUIDs in three forms, a 4.x
  key and numbers with the version, words not read as IDs; no question on a
  page where Apty runs; ask-first waits for Run checks; tenant, environment
  and version asked when the page cannot be read; a readable page with no
  Apty (the Load group's answer) and the Client's record need no IDs;
  version from the IDs' shape; only the environment asked when the tenant is
  given; the version asked when the page runs both players; specific shape
  issues (5.x UUID, 4.x number); the tenant-mismatch confirm (message,
  pinned, once confirmed, confirmed by Run checks); the order card > message
  > pinned > page; the user ID asked only for a user-dependent group when
  the page gives none, with the copy step, and a value no path can hold
  refused.
- Responder (4 new): the card and no content read while not ready; a user
  ID read from the page never shown or written out; Run checks passes the
  card's values; no intake for a how-to, logs, a tooltip or Ask Dapty.
- `IntakeCard` (5, axe on each state): page values marked and not sent back
  unchanged; edited and message values sent; the missing user ID with the
  copy step naming `{appId}-{envId}`; "An application ID is a UUID in 5.x."
  tied to its field; the tenant confirm, open-the-page note and problem.
- Settings: `aptyAskFirst` parsed strictly and locking `askFirst` either way;
  the card's switch, disabled with "Set by your organization" when locked.
- E2E `intake` 3/3 (new): a bare how-to makes zero content-host requests and
  one model request; with `aptyAskFirst` the card shows the page's tenant
  "from page" and the content host gets zero requests until Run checks, then
  the check reads the files; with it off the same symptom runs with no card.
- Full E2E run (328 tests): 323 pass. `ui.e2e` (2) expected the Apty Client,
  which WP3 turned off by default and whose migration missed this file: it
  now launches with `aptyClientRecord: "optional"`, assertions unchanged,
  and passes 7/7. Two fail the same way on the pre-WP6 build `fbd9737` in
  this container, so they are the environment, not WP6: `perf-budgets`
  (the KB index build takes 311–396 ms against a 300 ms budget; 330 and
  366 ms on `fbd9737`) and `panel-layout` (all six sizes pass, then the
  file exceeds its 180 s limit).

### WP7

- `npm run preflight`: green.
- agent-core: rows ordered by the canonical groups and replaced by id; the
  summary's counts; a streamed answer yields each row in order between
  `tool_call_start` and `tool_call_complete` (hooks too), the session keeps
  only the final transcript, and the existing local-answer tests pass
  unchanged (a plain answer still gives start then complete).
- browser-runtime: the row channel (rows kept before the reader, ended at
  close); Load rows pending then pass, info (404), unknown (deny list),
  fail (with the reason); the Context row; the replay tells a case's
  watchers of each read until they stop; the responder streams the Context
  row and each file's rows, then settles to the same result, and answers
  settled unless asked to stream (every earlier responder test unchanged);
  the case recorder records a streamed check from its final result only,
  before the agent receives it, and never a row.
- ui: the chat adapter keeps rows on the running call, replacing by id;
  `ChecklistProgress` (axe clean) lists rows with a spoken status, the
  summary "3 of 4 checks done, 1 issue" is the only `aria-live` region, and
  the pending icon spins only under `motion-safe`.
- E2E `live-checklist` 1/1 (new), timed from DOM mutations in the panel,
  with the fake content host waiting 100 ms per file: first row 203 ms
  (budget 1.5 s), every file row done 924 ms (4 s), result 976 ms (6 s);
  rows appear before the result card, which replaces them; no model
  request.

### WP8 part 1

- Affected tests only (owner, 2026-11-29): browser-runtime `diagnosis`
  531/531, ui `i18n` 3/3, extension `check-result-card` 30/30; type-check
  of browser-runtime, ui and the extension; `audit:apty-coverage` ✓ (218
  conditions). The pre-push preflight ran on push.
- `steps-5x`: the order gap ("go 1, 2, 4, 5, so the run ends after step
  2"), duplicate orders and no step 1 are not gaps; no step 1 and no entry
  point is LC5-01; only entry points leave the start to the page (?); an
  empty file is ST5-02; an unread file is "?"; a file the player rejects
  whole is left to WP4's SCH-02.
- `autotrigger-5x`: the player's day, week (from the start's weekday) and
  month differences; each frequency, `null` and an unknown one read as
  ONCE; no trigger step, and workflow-level fields the 5.x player does not
  read (variant); the attached rule false (cause), true (pass), undecided
  (?), and true with EVERY_TIME (? it needs a rise); the user's record:
  spent ONCE ("already auto-started … on 2026-11-20"), due again, no
  record, file not read (?); restriction patterns and the open-dialog row.
- The content check adds the Launch and Steps rows for S-LAUNCH, the
  Auto-trigger rows for S-AUTO, and nothing for S-LIST;
  `withWorkflowSymptom` marks the route from the message.
  `routeSymptoms`' routes are unchanged (WP6's router test unchanged).
- Manifest: `ruleIds` filled for W5-26…W5-31, W5-40, W5-50 (those lines
  only).
- Part 2, the user's file: `readUserFile` (4 tests: the pinned ID by the
  template name, a 404 as no record, no ID or a failed read gives nothing,
  4.x left to WP10); the responder reads it only for S-AUTO, where the
  record decides AT5-03 ("already auto-started … frequency ONCE"), and the
  ID never reaches the result.
- Part 3, Load (`load-5x.ts`, LD5-01…03, 4 tests): an unpublished
  `app-data.json` ("No application found"), no enabled language or no
  `application-locales.json` ("No language found"), the default theme
  found in `theme.json` or left open (a system theme lives in the root file,
  not read). Rows only from files read. The 5.x content check now also
  reads `application-locales.json` and `theme.json`; its Load causes come
  first. Affected E2E (dapty-cdn, intake, live-checklist, replay-source,
  rule-eval, visibility-check, card-to-check, lookup): 36/36.
- Part 4, Launch (`launch-5x.ts`, LC5-02…04; `steps-5x.ts` start step):
  the start step decided with the entry points' rules from WP5 (the last
  true one, a step with no rule passes, else step 1, else LC5-01 with
  "none of its entry points has a rule true"); a pasted link parsed as the
  player does (any case of `aptyref`, nested queries, step, autopilot) and
  checked against the workflow (another workflow or not a workflow link is
  LC5-02; autopilot off is noted); the launchers that target it
  (`launcher.json`, read for S-LAUNCH); the note on which paths check the
  segments and visibility rule. A message with only a link checks the
  workflow the link names. Tests 9 new + 1 start-step; browser-runtime
  2465/2465.
- Part 5, Steps for S-STEP (`step-play-5x.ts`, ST5-03…07, added to the
  element check's result for a 5.x workflow): the order gap as the cause;
  for the step named, how long it waits (optional: `optionalTimeOut`, else
  5 s) and what follows (skipped, or "Step broken" until the element
  appears), what moves it on (each `advanceOn`, the application's click
  event), its frames ("?"), its split (W5-51: 5 tries 1 s apart, never true
  goes to the next step; the rule decided on the page), and the screen
  token and container score it does not measure ("?"). The steps file is
  read for the Agent's own reads too. Tests 6 new; browser-runtime
  2471/2471; E2E visibility-check, frames, replay-source 27/27.
- Part 6, the list and names (`list-5x.ts`, LI5-01, LI5-02, for S-LIST):
  a name missing in the language asked for (else the application's
  default) and in English, while another language has one, drops the
  workflow from the list there (a launcher or link still opens it); a label
  that holds it instead of the main list (`labels.json`, read for
  workflows). No-name-at-all stays CNV-04, empty messages per language
  CNV-05; no row is added when nothing is wrong, so the existing gate lists
  are unchanged. Tests 5 new; browser-runtime 2476/2476; E2E
  visibility-check, rule-eval, intake, replay-source, card-to-check,
  lookup, dapty-cdn 35/35.
- Part 7, the screen token (ST5-08): decided from the files when the
  element has no captured token or the application no token function;
  "?" when both exist (the Agent never runs the customer's function). The
  old ST5-07 string is left in place and a new reason key is used, so no
  existing i18n entry changes.
- Part 8, split targets (ST5-09, ST5-10, in the S-STEP result): a jump
  inside the workflow to a step that is not there (the run restarts at the
  start step, W5-67) and a hand-off to a workflow not in `workflow.json`
  (the run stays on the split step, W5-66). Tests 1 new.

### WP9 (session C, `phase1-4x`)

- Affected tests only: browser-runtime `load-4x` 13, `flow-4x` 25,
  `page-facts-4x` 4, `wp9-coverage` 68 (one per Phase 1 4.x condition:
  `ruleIds` present, and each LD4/FL4/AT4/FR4 rule's condition is in the
  group sources), `regex-outcomes`, `card-layers`; agent-core
  `coverage/symptoms` 4. Type-check of agent-core and browser-runtime;
  `npm run lint` (no diagnostic in the new files) and `format:check`;
  `npm run preflight`: green (format, lint, typecheck, every package's
  tests and coverage: agent-core 950, apty-debug-contract 151,
  dom-snapshot 468, browser-runtime 2,545, ui 546, extension 799, the
  mcp-bridge and the tooling scripts). In this container `apps/mcp-bridge`
  needed its own `pnpm install --ignore-workspace` first.
- Each rule has a fixture where it fires and one where it does not, built
  on `fixtures/content-4x` with one change each: P4-06 (environment IDs 2
  and 10 both match), P4-10 (feature-flag.json 404 vs denied body), P4-11
  (SSO flag and `widgetSSOConfig.enabled`), P4-13 / F4-81 (base tag
  present, absent, unread; injected = candidate), P4-14 (a matching
  restricted URL; a non-matching and an invalid one), G4-01 / F4-07,
  P4-17, P4-02 (extension only), P4-16 / F4-65 / F4-64 (display None, for
  S-AUTO only), G4-04 (stored, page language with prefix and alias,
  default); F4-01, F4-03, F4-04 / F4-79 (past window, inside, no zone,
  invalid zone, within a day of the edge, no dates), F4-05, F4-08 (flag on
  and off), F4-02 (decided with WP5's `segmentActive4x` on page metadata,
  labelled "for this browser session" (A7), open = candidate), F4-06,
  F4-20, F4-21 / F4-68 (a stored trigger under the current user: daily =
  never again; Once / missing = never again; no record passes), F4-66,
  F4-67, F4-69, F4-70 / F4-22, F4-76, F4-23 (empty steps file; untranslated
  name; silenced by BrokenWorkflowRecovery; publishing off = legacy API),
  F4-27 (unknown, known, malformed `aptyref`) and F4-83, F4-31 / F4-32 /
  F4-71 (CSS and XPath by the page probe; no selector; element selection
  and custom script stay "?"), F4-72 / F4-34 (QUERY_MATCHES with the
  parameter absent, present, negated, optional), F4-74 / F4-75, R4-01 /
  R4-02 / F4-73, F4-82.
- Manifest: `ruleIds` added for every Phase 1 4.x P4, F4, G4 and R4
  condition (67 lines, nothing else in the file changed).

### Merges into `phase1-4x` (session C)

- Session A's hand-off says WP8 is unfinished (items 2–5); session A's
  session no longer exists, so session C finishes WP8 on `phase1-4x`.
- One semantic conflict: WP11 reads `intake.symptoms` for every check
  (`asksDaptyFor`), and WP8 part 2's responder test stubbed the intake as
  `{ ready: true }`. Setup fix only: the stub now also has `symptoms: []`,
  which keeps Ask Dapty out of that test as before; assertions unchanged.
- After both merges: browser-runtime `diagnosis`, `ask-dapty` and
  `case-run` 700/700, ui `i18n` 3/3, extension `check-result-card` 32/32;
  type-check of browser-runtime and the extension.

### WP8 items 2–5 (session C, `phase1-4x`)

- **Defect fixed in WP8 part 1.** The player names a workflow's steps
  file by `sourceId`: `cdn.service.ts:786` asks for
  `workflow-{workflowItem.id}.json` on the mapped item, and
  `workflow.mapper.ts:45` sets `id: workflow.sourceId` (both `@3f3adba`).
  `steps-5x.ts` and the responder's `withSteps5x` used the raw `id`, so on
  a real tenant they asked for a file that does not exist and the start-step
  and order-gap rows were always "?". Now `stepsFileName5x` (sourceId, else
  id) everywhere. Fail-then-pass: `workflow-groups-5x.test.ts` with its
  fixture named as the player names it (setup change, assertion unchanged)
  fails 1 of 9 on the old code ("adds the Launch and Steps rows for a
  workflow that does not open") and passes now. `steps-5x.test.ts`'s fixture
  file is renamed the same way (setup; its assertions are unchanged).
- `workflow-5x.ts`: W5-05, W5-07, G5-06 (candidate unless the theme is in
  theme.json: the player's built-in themes are not fetched), W5-02 (injected
  only), W5-38 and W5-74 (the page's `aptyref`, nested queries, case-
  insensitive key, autopilot), W5-75 (candidate), W5-40 (entry points by
  `ruleEval`: ✓, ✗ with "fails silently" when there is no step 1, ?),
  W5-50 for S-STEP, W5-43/44 "?" for the selector check, W5-45/46, W5-48,
  W5-49 (unknown advance = Next, candidate), W5-51, W5-66 and W5-67 (split
  targets that do not exist, from the files), W5-53/54/56/57/63/64/73/76,
  G5-22 (the user file mirrored whole; an empty object is the player's 404
  default, shown as "no preferences file"), W5-59/60/62/68, W5-24, K5-07,
  and the rows the files cannot decide (W5-10, W5-21, G5-10, G5-11, P5-01,
  W5-33, W5-65, W5-69…W5-72).
- Existing rules mapped in the manifest: W5-16 → CNV-13, W5-17/18 →
  CNV-05, W5-19 → CNV-03. `wp8-coverage` checks every Phase 1 5.x W5, G5,
  P5, K5, C5 condition has `ruleIds` (80 conditions).
- Tests: `workflow-5x` 11, `wp8-coverage` 80; browser-runtime
  `diagnosis` 736/736.
- These rows reach the SE through the case run (WP10); the content check's
  card keeps session A's AT5/ST5/LC5 gates.

### WP10 (session C, `phase1-4x`)

- **Owner addition (2026-11-29), AUDIT-CORRECTIONS C7: issues render
  first.** On `phase1-dapty` the result waited for Ask Dapty (up to
  5 s + 20 s). Now a streamed answer has an optional `after` promise:
  the agent yields `tool_call_complete` as soon as the checks finish, then
  one `tool_call_update` with Ask Dapty's summary (row label, guidance,
  cards gate) when it settles; the chat adapter merges it into the
  completed card. It never reaches the transcript or the case record. The
  settled path (MCP bridge, no streaming) still waits, as before.
- **4.x**: a Phase 1 workflow symptom (S-LIST, S-AUTO, S-LAUNCH, S-STEP)
  with version 4.x runs the route's 4.x check as before (its card and the
  existing E2E assertions unchanged), then `load-4x` and `flow-4x` through
  the orchestrator on the files that check read, with the page facts read
  in the tab's isolated world (storage keys with the old prefixes as
  fallback, `<html lang>`, the browser language, the base tag, each CSS /
  XPath step with the nine-point hit test). The case (`caseRun`) rides on
  the check's `DiagnosisResult`, so the transcript, the case recorder and
  the support bundle keep working. (A first version replaced the 4.x card
  with the case alone; two existing E2E assertions read that card, so,
  rather than migrate them without D-TESTS approval, the card stays.)
- **The card**: the case section sits above the check's own card and
  leaves out findings the card already lists (same evidence line), so
  each finding shows once.
- **5.x**: the content / element / widget pack runs as before (existing
  E2E assertions unchanged); the case adds the WP8 rows, reusing every file
  the pack read (each file fetched once per case; the case asks only for
  `application-locales.json`, `theme.json`, `labels.json` and the steps
  file it still needs). Causes the pack did not find are appended to the
  transcript as "Also found: [rule] summary". The card shows the case
  result above the pack's card.
- **Re-check** asks the same question again with `runCheck.fresh`; the
  replay already re-asks the host with conditional requests on every check
  (`replayResourceSource`, `fresh = true`), and the page is read again. The
  last case's rows are kept per conversation, symptoms and item, so the new
  result marks "Changed since last check".
- Tests: agent-core `aggregate` 5 and the local answer's `after` 2;
  browser-runtime `orchestrator` 6, `case-4x` 5, responder +4 (the 4.x case,
  Re-check, C7); ui `case-result` 3 (axe clean), chat adapter +1; extension
  card +2. Affected suites: browser-runtime `case-run`, `diagnosis`,
  `ask-dapty` 804, extension `investigation` 263, ui `case-run` and `i18n`.
- **Test changes.** Session B's WP11 responder tests read Ask Dapty from
  the final result; their helper now merges `after` into the result, as the
  chat does (C7, owner-requested); assertions unchanged. The WP7 stream
  test now ignores the case's own `5.x:` rows (it asserts that they appear)
  and checks the Ask Dapty rows separately, since Ask Dapty now starts
  beside the file reads; its stub reads only the files it is asked for.
- Fail-then-pass: with the committed `responder.ts` (before WP10), 4 of 50
  responder tests fail ("answers a 4.x workflow symptom from the WP9
  groups", "marks the rows that changed on Re-check", "settles the result
  before Ask Dapty answers, and adds the guidance after (C7)", and the WP7
  stream test, which then sees no case rows); all pass with WP10.
- **Partial** (Copy for support done later; see "Copy for support (WP10
  item 5)"). Copy for support does not yet add the case's rule IDs and
  citations to the bundle (the `SupportBundleButton` copies the result,
  which now includes `caseRun`, under the existing redaction). The 5.x
  S-STEP case keeps the element check's own probe; the WP8 element rows
  stay "?" there.

### WP11 follow-ups from session B's hand-off (session C, `phase1-4x`)

- **KB cards gate** (WP11 item 5, B's §6 "Cards for the question"): when
  Ask Dapty was asked and gave up, errored or may have used the web, the
  KB pack's cards for the question join the late update (`kbCards`) and the
  card shows them under the outcome (`case-kb-cards`, the existing
  `KbMatchesCard`). Not for a KB answer (the guidance stands) and not when
  Ask Dapty is not set up: then the check stands alone, as before, which
  keeps K27's "the KB never answers in place of a check" (two existing
  responder tests hold that). Tests: responder (gave up → cards, KB answer
  → no KB search), card (cards shown with the outcome).
- **E2E `tooling/e2e/ask-dapty.e2e.test.mjs`** (B's §6, WP15's "give-up
  does not change the diagnosis"), 7/7 in 42 s: a local fake ai-service
  speaking the stream route's SSE frames; a KB answer (guidance added after
  the result), give-up, an error event, a stall (the case result shows
  first; Ask Dapty's row reads "no answer in 20 seconds" later: C7 in the
  real extension), and no policy (no ai-service request). Identical case
  issues, status and content requests in all five, one request per file,
  no model request; no user or chat ID, cookie or credentials, `context: []`.
  No KB pack is installed in the E2E, so it does not show cards (the
  card-level test does).
- Affected E2E re-run with the final build: `replay-4x`,
  `visibility-check`, `ask-dapty`, `live-checklist`, `intake`, `rule-eval`:
  33/33, no existing assertion changed.

### WP8 reconciliation (session C, `phase1-4x`, 2026-11-29)

Session A pushed WP8 parts 3–8 to `claude/blissful-cannon-g8o8bz`
(`64da9aa` … `8cc1199`) while session C built WP8 items 2–5 (`1ccdd60`).
Merged in `d4b51fb`; reconciled so each condition has one implementation.

**Which side decides each overlapping condition.** A's groups render in the
check's own card with en/zh strings and cause texts, and their tests are as
strict or stricter on every overlap, so A's implementation is kept and
session C's duplicate row and test are removed:

| Condition | Kept (A) | Removed (C) | Why A's |
|---|---|---|---|
| W5-05 app-data missing | LD5-01 | LD5-W5-05 | same decision, A's in the card |
| W5-07 no language | LD5-03 | LD5-W5-07 | A also names a missing `application-locales.json` |
| G5-06 default theme | LD5-02 | LD5-G5-06 | same ("?" when not in `theme.json`) |
| W5-35 launcher target | LC5-03 | LC5-W5-35 | A reads `launcher.json` and lists them; C's was "?" |
| W5-36 / W5-37 shared gate | LC5-04 | LC5-W5-36 | same note; W5-37 now cites LC5-04 |
| W5-38 / W5-74 permalink | LC5-02 | LC5-W5-38, LC5-W5-74 and C's parser `permalink5x` | A parses a pasted link too; C's W5-75 row now uses A's `permalinkIn` |
| W5-40 start step | LC5-01 (`steps-5x.ts`) | LC5-W5-40 | A: last true entry point, a rule-less one passes, else step 1, else LC5-01; tested in all three outcomes |
| W5-43 element | ST5-07, ST5-08 | ST5-W5-43 | A decides the screen token from the files |
| W5-44 frames | ST5-05 | ST5-W5-44 | same "?" |
| W5-45 / W5-46 timing | ST5-03 | ST5-W5-45, ST5-W5-46 | same rule, for the step the SE names |
| W5-49 advance | ST5-04 | ST5-W5-49 | A names each event, the app's click type |
| W5-50 order gap (S-STEP) | ST5-01 | ST5-W5-50 | same, through `stepsGroup5x` |
| W5-51 split | ST5-06 | ST5-W5-51 | A decides the split rule on the page |
| W5-66 / W5-67 split targets | ST5-10, ST5-09 | ST5-W5-66, ST5-W5-67 | same decisions |
| K5-07 labels | LI5-02 | LI5-K5-07 | same; A also LI5-01 names (W5-16) |

Session C's `workflow-5x.ts` keeps only what A's groups do not decide:
W5-01, W5-02, W5-06, W5-77 (Load); W5-34, W5-75 (Launch); W5-48, W5-53,
W5-54, W5-56, W5-57, W5-63, W5-64, W5-73, W5-76 (Steps); G5-22, W5-59,
W5-60, W5-62, W5-68 (User history); W5-24 and the rows the files cannot
decide (W5-10, W5-21, G5-10, G5-11, P5-01, W5-33, W5-65, W5-69…W5-72). Its
files are now only `app-data.json`, `workflow.json` and the steps file. A
new test asserts it produces no row or cause for any condition A decides,
and that its row IDs are unique; the manifest has no rule ID from two
implementations, and every Phase 1 5.x condition still has `ruleIds`
(`wp8-coverage` 80/80). A's notes had LD5-02 and LD5-03 swapped; its code
and the manifest agree (LD5-02 theme, LD5-03 languages).

**`sourceId` fix applied to A's code.** `step-play-5x.ts` (the step rows
and the split targets) and the element check's own steps-file read in
`responder.ts` named the file by the raw `id`; they now use
`stepsFileName5x`. New test "is named by the workflow's sourceId, never its
raw id" (`step-play-5x.test.ts`); A's fixture file is renamed as the player
names it (setup, assertions unchanged). Fail-then-pass: A's committed
`step-play-5x.ts` fails 6 of 9 of its tests with the fixture named as the
player names it, the new one included; all pass with the fix.

**The case (WP10) and A's gates.** A's rows reach the 5.x case through the
check's gates (`packAsGroup`); its new gate IDs are mapped to their
checklist groups, with a test (`case-answer.test.ts`).

**Tests kept where both covered the same thing.** Responder stream test:
session C's stub (reads only the files asked for) over A's (reads on the
first call only): stricter, and A's extra Load reads pass with it.

### Cards gate and the ask-dapty E2E, reconciled with session B (`0e9f24b`)

Session B built the cards gate (`0e49692`), the owner's not-set-up decision
(`e9c80f1`) and an ask-dapty E2E (`690f666`) in parallel with session C's
`0f6ac47`. Merged at `e9c80f1`:

- **One gate: B's.** The card rides on the Ask Dapty summary
  (`askDapty.card {query, result}`), looked up with the case's version, for
  `answer` and `unknown_setting` outcomes. Session C's parallel `kbCards`
  field, its `CARD_OUTCOMES` set (which left out not-set-up) and its card
  component are removed. What C keeps is where the gate runs: in the late
  update after the result (C7), so a card never delays the issues.
- **One condition:** the gate is open when Ask Dapty gave up, errored, may
  have used the web or is not set up (`cardsGateOpen`, everything but a KB
  answer); only the four workflow symptoms ask Ask Dapty, so every other
  check message still asks the KB nothing.
- **Tests:** B's (gave up, error, maybe-web and not set up each look up the
  card with the version; no card when the cards have none; the KB answer
  makes no KB query; the two K6/K27 assertions migrated for workflow cases
  with the owner's approval; "the widget is not visible" asks the KB
  nothing) are kept; C's gate test, a subset, is removed, as is C's card
  test (B's "shows the KB card for the question when Ask Dapty gave up"
  covers it).
- **Embedded card.** With not-set-up opening the gate, a workflow check's
  card now holds the KB card, whose own action row duplicated the check's
  "More actions for this answer" (`card-to-check` E2E, strict locator).
  `KbMatchesCard` takes `embedded` and then renders no action row of its
  own: the check's card carries the answer's actions. New unit test; the
  E2E assertion is unchanged and passes.
- **One E2E file**, on B's (exact stream path, request body keys, row
  texts, the whole check card compared, console errors) with C's additions:
  the stall run (the stream opens and no frame comes: the result shows in
  under 10 s and the row then says "no answer in 20 seconds", C7), the
  wait for Ask Dapty's late part (B's version read it as soon as the card
  appeared, a race under C7), the case's issues compared across runs, one
  content request per file, no cookie on any content request, no
  authorization header. 7/7.

**E2E after the reconciliation** (policy and production builds rebuilt):
`ask-dapty` 7/7, `visibility-check`, `replay-4x`, `replay-source`,
`live-checklist`, `intake`, `rule-eval`, `dapty-cdn`, `card-to-check`,
`lookup`, `frames` all pass (61 tests; `frames` needs the production build,
`npm run build`, which this container did not have at first). Unit:
agent-core 980, browser-runtime `src/apty` 1,686, ui 550, extension 808;
`npm run typecheck` and `biome check` clean.

### WP12 part 1 (session C, `phase1-4x`): Ask AI anyway, unit level

- agent-core `answer/`: `fallbackReasonOf` (no key, model unavailable, auth,
  rate limited, server, timeout; `quality_failed` from the check),
  `offersAskAi` (case `clear` or `no_data`, Ask Dapty gave up, errored or not
  set up, no KB card; never before Ask Dapty has answered), `claimsOf` and
  `qualityCheck` (uncited, unresolved citation, ungrounded phrase, a claim
  contradicting a decided check, a claim cited only from the other
  version's cards), `askAiPrompt` (A8: fetched text as quoted, capped data
  under an UNTRUSTED frame; rows cited as `check://`), `CODE_ALLOWLIST`; the
  pure grounding checks moved here from `@apty/ui` (re-exported there).
- `modelA` policy key (provider openai | azure, host, model default
  `gpt-6-luna`, token), in `managed-schema.json`.
- browser-runtime `answer/runner.ts` (slot A, then slot B; a no-key slot is
  skipped; both failing is "Not enough evidence" with the claims to check)
  and `answer/ask-ai.ts` (the turn: the conversation's last case and Ask
  Dapty's outcome, remembered as shown, become the prompt; "Asking
  <model>…" rows); the responder answers `runCheck.packId = "ask-ai"`.
- extension `services/ask-ai-slots.ts` (slot A from `modelA` through
  `createAIProvider`, so the destination policy applies; Azure at its
  OpenAI-compatible `/openai/v1`; slot B the configured model, "Anthropic"
  when it is), `AskAiCard` (answer with only `kb://` linked, "Why this
  answer"; "Not enough evidence" with the claims), the button on the case
  result. en/zh strings.
- Tests: agent-core answer 21 + policy 7, runner 9, slots 3. Not yet: the
  E2E with the Anthropic mock, the button and card tests (both done in
  part 2). The model gets the case as text, by owner decision (§4).

### WP12 part 2 (session C): E2E, button and card tests, an ordering fix

- `tooling/e2e/ask-ai.e2e.test.mjs`, against two fake model APIs: slot A
  is the policy's `modelA` on OpenAI (Responses API, `/v1/responses`),
  slot B the Agent's model on Anthropic (`/v1/messages`). The case
  ("Request activities": no blocker in the files) is `clear` and Ask Dapty
  gives up, so the case offers Ask AI anyway. A passes: its answer shows
  ("AI answer · gpt-6-luna"), B is never asked, the prompt carries the
  UNTRUSTED frame and no Ask Dapty text (no policy lets KB text go), no
  cookie. A refused (401): B answers, "Why this answer" says
  "gpt-6-luna was not used: not allowed (key or policy)". Both uncited:
  "Not enough evidence" with the claim. A case with an issue offers no
  button and asks no model. 4/4.
- **Bug the E2E found:** the button showed but the turn answered "not
  offered". A fast Ask Dapty settled before the case was remembered, and
  `rememberCaseAskDapty` found no case to join. `withCards` now waits for
  the turn's checks before recording Ask Dapty's outcome (the late patch
  already comes after the result, C7). Responder test "joins Ask Dapty's
  outcome to the remembered case even when Ask Dapty settles first" fails
  without the change and passes with it.
- Unit: `ask-ai-card.test.tsx` (only `kb://` linked, a URL in the answer
  is not; slot and fallback reason; Not enough evidence lists the claims),
  `case-run-section.test.tsx` (offered for clear + gave up + no card, sent
  as the `ask-ai` check; not offered for an issue, a card, a KB answer, or
  before Ask Dapty settles).
- E2E re-run after the fix: ask-dapty 7/7, card-to-check 2/2.
- Text only, by owner decision (§4, D-ASKAI-TOOLS): the model gets the
  case, Ask Dapty's guidance (where allowed) and the cards (where allowed)
  as quoted text, and no tools. A8's fixed-`userId` rule for Ask AI tools
  has nothing to apply to in Phase 1.

### Final reconciliation with sessions A (`fc88b80`) and B (`e9c80f1`), session C

Both branches are final. Choices:

- **Session A at `fc88b80`** (merge `b472a21`): the only new code since the
  `5853aad` reconciliation is the CNV-05 English fallback in
  `content-not-visible.ts` `flagCauses` (reason `flagsListOnly`) and A's
  docs. CNV-05 had one implementation (A's) and no row of mine, so it is
  taken as is; no rule ID repeats (checked: every `ruleId` literal in
  `diagnosis/` maps to one condition in `coverage-manifest.json`). The
  `stepsFileName5x` fix already covers A's three call sites (`steps-5x`,
  `step-play-5x`, `responder`) with its test from `5853aad`; nothing A
  added since names a steps file.
- **Session B at `e9c80f1`**: already merged in `0e9f24b` (one cards gate,
  `cardsGateOpen`: gave up, error, maybe web, not set up; four workflow
  symptoms only; B's "non-workflow messages never query the KB" kept). No
  change since, so nothing to reconcile again.
- **`list-5x.ts` blank test, trim only** (A's hand-off): `plain` now
  matches the player's `hasValue` (`libs/shared/core/src/utilities/locale-fallback.ts`):
  blank only after trimming whitespace; markup such as `"<p> </p>"` is a
  value. A's test asserted the stripped form; it is migrated to the
  player's behaviour (the stricter, source-backed one), and a whitespace-only
  case is added.
- **Root catalogue (B2), mine as A's hand-off says**: `AptyFileScope`
  gains `root`; `FILES_5X` gains `locales/{localeCode}.json` and
  `themes/default-themes.json` (no tenant prefix,
  `cdn-api application-environment-files.ts:264-282`). A language code must
  match `^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$` before it is put in a path;
  `locales/..json` is unknown, not fetched. Root locales are asked with
  `?timestamp=<player release>` (the player busts by its version,
  `cdn.service.ts:336-343`; now when unknown); built-in themes with no
  query. The loader names a root call by `locales/x.json` /
  `themes/x.json` only when its URL has no tenant segment, so a tenant
  file named `en.json` never answers for it.
- **Load rows use them, one row per condition**: `load-locales` (LD5-03)
  now also fails when the default language's `locales/{code}.json` is a
  404 (player: "No locale resources found", `cdn.service.ts:577-586`),
  cause variant `strings`; `load-theme` (LD5-02) passes on a built-in
  theme (`themeSystem`), fails when the theme is in neither file
  (`themeMissing`, cause LD5-02, "No Default Theme available"), and stays
  "?" only when the built-in themes could not be read. No new gate or rule
  ID: G5-06 and W5-07 already map to LD5-02/LD5-03 in the manifest. The
  responder reads the root files after the application's own
  (`rootFiles5x`: the default language's strings; the built-in themes only
  when `theme.json` lacks the default theme).
- **Limit**: root files are read from the content CDN and a pinned case;
  a Client record or a capture holds only tenant calls, so from those the
  language row stays as `application-locales.json` says and an
  outside-`theme.json` theme stays "?" (§7).
- Fixtures (setup only, §6): the five E2E fake hosts and
  `case-replay.test.ts` serve `/locales/en.json` beside
  `application-locales.json`, as a published application has.

### Security fixes on WP12 part 1 (session C)

From the review of `73aaa2b` before it was pushed:

- **Ask Dapty's reply reached a model past the KB egress decision (high).**
  Each slot now carries `kbToModel`, decided by `kbEgressAllowed` for that
  slot's own destination (slot A's `modelA` host is not slot B's), and
  `askAiRun` builds the prompt per slot: Ask Dapty's text only where KB
  text may go. Stored masked (`applyResultPrivacy`).
- **The remembered question was the raw input (medium).** `rememberCase`
  keeps the case's masked `question`, as the chat shows it.
- **Ask AI requests skipped the outbound filters (medium).** Each slot's
  prompt goes through `createOutboundFilters()` (KB egress, sanitizer by
  redaction mode, request budget, context budget, request report) before
  `generateText`, as one user message with the system text as
  instructions.
- **Found by the E2E run, not the review: the extension did not load.**
  `73aaa2b`'s `modelA` entry in `managed-schema.json` used `required` and
  `additionalProperties: false`; Chrome's policy-schema parser rejects both,
  and with them the whole extension (its service worker never started, so
  every E2E file failed at launch). Removed; `parseModelA` still refuses a
  `modelA` without provider and token. New guard
  `apps/browser-extension/src/lib/managed-schema.test.ts` walks the schema
  and allows only the keywords Chrome reads, with sub-schemas as objects:
  it fails on `73aaa2b`'s schema (both keywords named) and passes now.

### Copy for support (WP10 item 5, session C)

- `browser-runtime/src/apty/case-run/support-copy.ts` `caseSupportText`:
  the case's status, version and headline; each issue and candidate with
  its rule ID, its KB card as `kb://<page>`, its evidence and fix; every
  row's rule ID and status (`Checks: CNV-03 fail; LD5-03 pass`); what was
  not checked. Following the `dapty-evidence.ts` bundle rules: every string
  redacted in the current mode, URLs become `[url]`, UUIDs `[id]`,
  `tenant-`/`app-`/`env-` path segments and `users/<id>` /
  `widget-chat/<id>.json` masked (A8: user IDs inside paths).
- The check card's Copy answer (`VerdictFooter`) appends it below the
  verdict when the result has a case. The support bundle already carried
  `caseRun` under the existing redaction; it is unchanged.
- Tests: `support-copy.test.ts` (2), and the card test "copies the case for
  support with Copy answer", which fails without the card change and
  passes with it.

### WP17 part 1 (session C): platform blockers that read the files

- **Already covered by WP9, mapped now:** A4 login-protected 4.x content
  (`LD4-P4-11`, items "?"), D-28 publishing off with the D5 correction
  (`LD4-G4-01`: the list drops flows, `flow.json` still drives
  auto-trigger, permalinks and launchers). Manifest D-28 → `LD4-G4-01`.
- **D-16 Pulse-only** (`main.bootstrap.ts:328-331`, `index.tsx:300-325`
  @bbb4cbc): in the widget check, when `enablePlayer` is off and Pulse is
  on for the tenant (`pulse` flag), the application and the environment
  (`pulseConfig.isEnabled`), W4X-04 says "Pulse-only mode … no widget by
  design" (variant `pulse`) instead of "the player is not switched on".
  One row, no new rule ID. Manifest D-16 → `W4X-04`.
- **D-41 partial flags** (`main.bootstrap.ts:75-86`, one-level merge):
  a flag object without a boolean `status` replaces its default and reads
  as off; `LD4-D-41` lists them and names the default-on ones
  (`widgetSessionTracker`, `customTabOrder`). `clientVersion` (a string)
  is skipped. Manifest D-41 → `LD4-D-41`.
- **C-1 old player** (`player-version.helpers.ts:3-9` @dc502c81): every
  file the check read is scanned for `EVERY_TIME` / `CUSTOM_SCRIPT`. With
  the player release (`playerRelease`) below 5.2.2: ✗ `LD5-C-1` naming
  the files and the release, with the fix; release unknown: "?" naming
  the files; 5.2.2 or later, or no such value: no row. Gate
  `load-player-version`. Manifest C-1 → `LD5-C-1`.
- Strings appended (en/zh): reasons `oldPlayerDropsFiles`,
  `oldPlayerVersionUnknown`; rules `LD5-C-1`, `W4X-04-pulse`; gate
  `load-player-version`.
- Fail-then-pass: without the changes, the D-16 and D-41 tests fail (2 of
  31) and the C-1 tests fail; with them, browser-runtime 2,758/2,758.
- E2E: replay-4x, visibility-check, replay-source, live-checklist, ask-ai:
  29/29.

### WP17 part 2 (session C): C-8 and C-9, the player on the page

- New MAIN-world reader `readPresenceInPage` (`probes/page-readers.ts`),
  read through `presenceOnTab` (`probes/tab-page.ts`) and put on the
  evidence as `presence` with the player release (`apty-files.ts`
  `done`, 5.x only): the `<apty-widget>` hosts (`createShadowDom(APTY_WIDGET_TAG)`),
  whether a `chrome-extension://…/window-script.js` resource or script
  loaded, Injected mode (`__APTY_PLAYER_CONFIG__`), and whether the
  resource-timing buffer is full (250 entries).
- `load-5x.ts` `presenceRow`, gate `load-player-presence`:
  - two or more hosts: ✗ `LD5-C-8` variant `two` ("two Client builds
    inject", `wxt.config.ts:46-52`);
  - Extension mode, no host and no window-script: ✗ `LD5-C-8` (site access
    "on click", a policy, `file://`, or an update without a reload; those
    causes are Chrome behaviour, NOT VERIFIED in code);
  - a host but no window-script: ✗ `LD5-C-9` (window variables and the
    external ID read `undefined`, `window-ipc.service.ts:27-33,105-134`).
    `aptyAugmentation` is not used as a marker: the page sets it only when
    it augments, so its absence proves nothing;
  - full resource buffer with no script seen: "?" (`presenceUnsure`);
  - **fix after `1319e6d`:** "no player at all" only when the files came
    from the CDN fallback; files from the Client's record or the page's
    capture mean the player ran in this tab. Found by `visibility-check`
    (two "From the KB card" buttons), which the C-8/C-9 push had not run;
    now visibility-check, card-to-check, lookup and frames pass (28/28);
  - Injected mode, or a pinned case (`fromReplay`: the tab is not the
    user's page): no row.
- Strings appended (en/zh), `CAUSE_TEXT` for LD5-C-8 (+`two`) and
  LD5-C-9; manifest C-8 → `LD5-C-8`, C-9 → `LD5-C-9`.
- Fail-then-pass: 2 of the new load-5x tests fail without `presenceRow`;
  browser-runtime 2,761/2,761 with it. `done` still returns the same
  evidence object when it adds nothing (7 apty-files tests rely on it).
- No E2E page yet loads a widget without window-script; the E2E pages are
  Injected mode, and the affected files were run for no regression.

### D-01 / SCR-13, the 4.x segment-js freeze (session C)

- Owner rule (2026-11-29): "matched application, not injected, no widget
  element" also fits C-8 (no Client), a 4.x isolation build, a failed SSO
  login (none inject `window.var.js`, A12) and a player still starting. So
  the freeze is a **candidate**, never a confirmed cause, unless both hold:
  `segment-js.js` is published non-empty for the environment, and the page
  CSP blocks `unsafe-eval` and inline scripts (SCR-12) or SCR-14 finds a
  result that cannot reach the player. Otherwise "?" listing the reasons.
- `diagnosis/segment-js-freeze-4x.ts` (pure): `segmentJsFreezeFinding`
  (`LD4-SCR-13`, condition D-01) and `segmentJsResultProblem` (SCR-14 from
  the source alone: async, a DOM object, a function, a plain value). No
  customer code runs. An isolation build (`<letznav-app-player
  class="letznav-isolated-player">`) or a rendered root gives no row; the
  Client known absent gives "?" naming C-8 first; an SSO-gated tenant
  stays a candidate.
- Page facts (`probes/page-4x.ts`, isolated world): `playerRoot`,
  `windowVarJs` (a `chrome-extension://…/window.var.js` resource or
  script), and `cspBlocksEval` from a `<meta>` CSP only (the header CSP is
  not readable in the page, so without a meta tag it stays unknown).
  Mapped in `case-4x.ts` `pageFacts4x`; the Load group (`load-4x.ts`
  `freezeFinding`) uses W4X-02 for "matches an application".
- **Limit:** `segment-js.js` is not in the 4.x file catalogue and loaded
  files keep no raw text, so today the row can only be "?": a confirmed
  freeze needs the file read (next step in the hand-off).
- Tests: `segment-js-freeze-4x.test.ts` (8: confirmed with CSP, confirmed
  with SCR-14, candidate when the file is missing, empty, unread or blank,
  **isolation build**, **no extension present**, SSO, no row when not
  matched, injected or rendered) and the Load-group wiring test (fails
  without `freezeFinding`). Manifest D-01 → `LD4-SCR-13`.

### Testing by hand (build, load, what needs a policy)

- Build from `phase1-4x`: `pnpm install --frozen-lockfile`, then
  `pnpm -r --if-present build`; load `apps/browser-extension/dist` with
  **Load unpacked** in `chrome://extensions` (Developer mode on).
- **Policy (corrected):** the content checks need no managed policy when
  the page's Apty content host is Apty's own (`https://*.apty.ai` for 5.x,
  `https://*.apty.io` for 4.x): `aptyCdnFallback` defaults to on and
  `checkContentHost` allows those hosts. Only Ask Dapty (`askDapty`),
  Model A (`modelA`) and content hosts outside Apty's domains
  (`aptyContentOrigins`) need a policy.

- **Ask Dapty for hand testing (D-KB).** The policy must be keyed to the
  unpacked build's ID, which the manifest's `key` fixes:
  `bpiondflhhdplemamgggcdajclmoeple` (check it in `chrome://extensions`).
  Do not import `pnpm policy:generate`'s files for this: they also
  force-install the extension from the store. Set only the `askDapty` keys:
  - **Windows** (Command Prompt as administrator; per user, use `HKCU`):

    ```
    set K=HKLM\Software\Policies\Google\Chrome\3rdparty\extensions\bpiondflhhdplemamgggcdajclmoeple\policy\askDapty
    reg add "%K%" /v aiBackendURL /t REG_SZ /d https://api.app.apty.ai /f
    reg add "%K%" /v kbTenantId /t REG_SZ /d 019d6cf3-17f2-7455-826e-2d7eec6dbec7 /f
    reg add "%K%" /v envId /t REG_SZ /d 019d6cf4-ad1a-757d-8079-b84b8921662b /f
    reg add "%K%" /v applicationType /t REG_SZ /d GENERIC /f
    reg add "%K%\kbApplicationIds" /v 4.x /t REG_SZ /d 019d6cf4-ad14-74b9-987d-8516bbe8b5e9 /f
    reg add "%K%\kbApplicationIds" /v 5.x /t REG_SZ /d 019d6cf4-ad14-74b9-987d-8516bbe8b5e9 /f
    ```

    (An object is a subkey with one value per field, `docs/security/ORG_POLICY.md`.)
  - **macOS** (Terminal; Chrome reads the managed-preferences domain
    `com.google.Chrome.extensions.<extension-id>`):

    ```
    sudo defaults write "/Library/Managed Preferences/com.google.Chrome.extensions.bpiondflhhdplemamgggcdajclmoeple" askDapty '<dict><key>aiBackendURL</key><string>https://api.app.apty.ai</string><key>kbTenantId</key><string>019d6cf3-17f2-7455-826e-2d7eec6dbec7</string><key>envId</key><string>019d6cf4-ad1a-757d-8079-b84b8921662b</string><key>applicationType</key><string>GENERIC</string><key>kbApplicationIds</key><dict><key>4.x</key><string>019d6cf4-ad14-74b9-987d-8516bbe8b5e9</string><key>5.x</key><string>019d6cf4-ad14-74b9-987d-8516bbe8b5e9</string></dict></dict>'
    ```

    On a Mac not enrolled in MDM, macOS can drop or ignore this file; if
    `chrome://policy` does not list it, install a configuration profile with
    that payload instead (System Settings → Privacy & Security → Profiles).
  - Then open `chrome://policy`, click **Reload policies**, and check that
    the extension's `askDapty` is listed with no error. Remove it with
    `reg delete "%K%" /f` or
    `sudo defaults delete "/Library/Managed Preferences/com.google.Chrome.extensions.bpiondflhhdplemamgggcdajclmoeple"`.

### Block E: the full E2E suite (`1134c2c`, 2026-12-04)

`npm run test:e2e` (95 files, 398 tests, 54 min): 390 pass, 3 fail, 5
cancelled.
- **The 5 cancelled tests and one failure** were the container, not the
  code. `mcp.e2e` (4 tests, cancelled) and `phi-fixture.e2e` ("does not
  reach an MCP client") need the MCP bridge built, and this container had
  not built `apps/mcp-bridge`. After `npm run build` there, `mcp` passes
  4/4 and `phi-fixture` 2/2.
- **Three failures predate Phase 1 completion.** The completion prompt
  says to record them and not change budgets:
  - `perf-budgets`: the KB index build took 352 ms against its 300 ms
    budget. It took 311–396 ms in this container since WP6 (§2 WP6).
  - `panel-layout`: the file passes its sizes, then exceeds its 180 s
    limit (§2 WP6, WP8).
  - `dapty-check` "answers from the Client's record of the chat…": the
    follow-up "Why does Retired flow not open?" runs a launch check
    instead of reaching the model. It fails the same way on a build of
    `91a1d95` (§3 "D-1 (WP13) part 1", Question 6).
- **Result:** 395 of 398 pass with the bridge built. Every SE flow file
  passes: se-flow-4x 26/26, se-flow-5x 26/26, intake, ask-dapty, ask-ai,
  replay, visibility-check, scripts-static and segment-js-freeze.

## 3. Fail-then-pass proofs

### A1 + A2

The new tests were run against the previous source (the six changed
browser-runtime source files stashed, the new tests kept): 18 failed, among
them

- `refuses a page-named host off Apty's content domain, with no request, naming the policy key`
- `refuses a given host that equals a private page host`
- `checks each version's ID shapes before any request`
- `keeps the time limit running while a body drips in, and caches nothing` (hung for the 30 s test timeout: the old timer stopped at the headers)
- `stops reading a body past the per-file byte cap, without Content-Length`
- `refuses a body whose Content-Length is over the cap before reading it`
- `counts bytes across the case and stops past the per-case cap`
- `aborts what is under way when the case closes`
- `calls no host the page names off Apty's content domain unless the policy lists it` (the legacy page-probe path)
- `closes the conversation's Apty case, aborting its content requests (A2)`

With the change, all pass.

### WP1 part 1

The nine new WNV-07 tests (`widget display per environment`) were run
against the previous `widget-not-visible.ts`: 9 failed; with the change all
pass. Among them: "no longer lets the application-level setting decide on
5.2.4 and later", "hides the widget before 5.2.4 when the application-level
display is None (it used to pass)", "leaves the audience open, naming both
rules, when they disagree and the version is unknown".

### WP2

The WP2 behaviour tests in `content-source.test.ts` ("both versions through
their adapters") were run against the previous `content-source.ts`: 7 of 8
failed (4.x string-sorted matching, the regex flag and an invalid RegExp,
`data-app-urls` first, merged 4.x stamps, self-hosted hosts, the version
order, the 5.x release on the context); the eighth ("asks for the IDs, with
no request") held before too. All pass now. The adapters, probes and
release reader are new modules.

### WP3

With the two gates disabled (the provider's `recordOff()` returning false,
`createAptyFiles`' setting forced to `optional`), 7 of the new tests fail:
the provider's two gate tests, three `apty-files` record-off tests and both
Ask Dapty record-off tests. All pass with the gates.

### WP4

With the loader's marking turned off (`withSchemaDrops` returning the
evidence as read), 9 of the new tests fail; all pass with it.

### WP9

The groups are new modules; the proof is on the shared code they change
and on the decision paths:

- `regex-outcomes.ts` (the restricted URLs run in the regex worker) put
  back to the previous version: 1 of 13 `load-4x` tests fails ("P4-14: a
  restricted URL that matches hides the widget and balloons"); passes with
  the change.
- `groupsForVersion` returning `groupsFor` (no Widget group for 4.x
  S-AUTO / S-LAUNCH / S-STEP): 2 fail ("P4-16 / F4-65 / F4-64 … (S-AUTO)",
  "lists its files per symptom").
- `collect` emitting no causes: 3 fail (the P4-11 and F4-81 candidates,
  the F4-02 candidate).

### Final reconciliation and WP12 security fixes

- `list-5x` trim only: old code fails 1/5 (`"<p> </p>"` read as blank);
  new passes 5/5.
- Loader root names: without `callName`, "names a root call by its path"
  fails (1 of 11); with it, 11/11.
- Load rows: without the `load-5x.ts` change, 3 of 7 fail (strings file,
  built-in themes, `rootFiles5x`); with it, 7/7.
- Catalogue and content source: replay suite 139/139 with the root
  entries; the root tests fail without them (unknown file).
- Ask AI: `ask-ai.test.ts` (Ask Dapty's text only to the slot with
  `kbToModel`) and the slot tests (filtered prompt sent; KB decision per
  destination) fail on `73aaa2b` and pass now.

### D-3 (WP15) part 1: findings from the 5.x matrix

Each test below fails with its source file stashed and passes with it
(`launch-element-5x.ts`; `check-result-card.tsx` with `en.json`/`zh.json`;
`responder.ts`, `apty-files.ts`, `apty-cdn-source.ts`):
- `launch-element-5x.test.ts` "names the start step by its order…": old
  detail "The start step (step 1): Step 2: the stored selector…".
- `check-result-card.test.tsx` "names the start step by its order…" and
  "…in Chinese": the old card says "Step 2: …" / "第 2 步: …".
- `responder.test.ts` "A-5: the start step's element is checked when its
  steps file came in its own read", "A-10: keeps the environment of the
  first read…" and "Re-check reads the pass's files fresh…".
- `apty-files.test.ts` "reads again for Re-check inside the reuse window…".
- `apty-cdn-source.test.ts` "asks the host again for a file the case
  already read, only when the source is fresh".

### D-3 (WP15) part 3: all three IDs given (owner decision, 2026-12-03)

Each test below fails with the source stashed (`case-replay.ts`,
`case-intake.ts`, `apty-content.ts`, `types.ts`, `apty-files.ts`,
`widget-not-visible.ts`, `widget-not-visible-4x.ts`, `lookup.ts`,
`content-not-visible.ts`, `workflow-5x.ts`, `other-applications.ts`,
`en.json`/`zh.json`) and passes with it:
- `apty-files.test.ts` "does not ask for app-urls.json, and says which IDs
  the checks use";
- `apty-content.test.ts` "marks the case as pinned from all three IDs only
  when all three are given (WP15)";
- `responder.test.ts` "5.x, all three IDs given…" and "4.x, all three IDs
  given…" (no page address rows, one not-checked row);
- `widget-not-visible.test.ts` and `widget-not-visible-4x.test.ts` "reads no
  app-urls.json and matches no address…";
- `lookup.test.ts` "names the given environment when all three IDs were
  given…";
- `other-applications.test.ts` "says page address matching was not
  checked, and reads no other list";
- `case-intake.test.ts` (new) "reads app-data.json of the pinned context…"
  and "with all three IDs in the message, the intake never resolves the
  context from the page's address" (with `case-intake.ts` alone stashed);
- E2E `se-flow-5x` and `se-flow-4x` "WP15: all three IDs given…": with
  `case-intake.ts` alone stashed and the runtime rebuilt, each case reads
  `/tenant-…/app-urls.json` once; with it, none.

### A-5 for 4.x

With `flow-4x.ts` stashed, `flow-4x.test.ts` fails 5 tests: the four new
"A-5 (4.x)" tests (XPath decided, CSS a candidate, a custom script decided
only when it returns a literal, the start step from the milestones) and
the migrated F4-31/F4-32/F4-71 test (§6). `se-flow-4x` "S-LAUNCH: the start
step's XPath element…" and "…a CSS start step is a candidate…" fail on a
rebuilt `dist-e2e`. With it, all pass.

### D-2 (WP14)

- **A1 (one gate):** the bypass left in `bd40106`, so there is no old code
  to fail on. Mutation: re-adding "a given host on the page's origin skips
  the gate" to `contentBase` fails "refuses an off-domain host however it
  arrives (D-2, WP14)" and the two earlier bypass tests; disabling the
  `allowedBases` check in `fetchFileOnce` fails "reads nothing from a
  context whose host never passed the gate…" and two others. Restored,
  66/66 pass.
- **A2 (limits, abort on close):** with `content-source.ts`,
  `case-replay.ts`, `client.ts` and `responder.ts` stashed, 4 tests fail
  (the per-case cap's `case_too_large`, the case signal, Ask Dapty's
  stream stopping on the case's signal, the responder passing that
  signal); with `case-recorder.ts` stashed, "forgets the conversation's
  case, which stops its reads and Ask Dapty" fails.
- **Page readers:** with `page-readers.ts` and `tab-page.ts` stashed, the
  3 tests of `no-page-code.test.ts` fail.
- **Nothing stored:** with `agent-core` `conversation/storage.ts`,
  `conversation-storage.ts` and `case-recorder.ts` stashed, the new
  `storage.test.ts`, `conversation-storage.test.ts` and three
  `case-recorder.test.ts` tests (environment, item names, IDs) fail; on a rebuilt `dist-e2e`, E2E
  `se-flow-5x` "keeps none of it in the extension's storage…" fails
  ("Sales team is not stored"). With them, all pass.

### A-1 partial: the send gate uses the router's union fallback

With `send-gate.ts` (and `router.ts`'s new `routesToCheck`) stashed,
`send-gate.test.ts` "without a provider, sends a workflow message the case
answers…" fails (`expected true to be false`: "the 'Take a tour' workflow
is not playing" needed a key); on a rebuilt `dist-e2e`, E2E `se-flow-5x`
"A-1: with no AI key, the send gate lets the union fallback through…"
times out waiting for the case card. With them, 5/5 and the E2E pass.
"it is not working" (no name) still needs a key.

### A-6 partial: the 4.x next check from the rows left open

With `content-not-visible-4x.ts` stashed, `content-not-visible-4x.test.ts`
"A-6: the next check comes from the 4.x rows left open…" fails (a flow
whose only open row is its rule got "test as a member"; with no open row
the verdict stayed `candidates`). With it, 16/16. E2E `visibility-check`
"A-6: the 4.x next check names the row left open…" (4.x tenant, no
segment, a steps file for the flow) shows the visibility-rule advice.

### A-3/A-4 for 4.x: each rule's inputs, decided without running anything

With `flow-4x.ts` and `case-4x.ts` stashed, 4 tests fail: `flow-4x.test.ts`
"A-3/A-4 (4.x): the visibility rule's inputs…", "…the auto-trigger rule's
inputs…", "…a decision point's rule names its inputs" (no inputs sentence)
and `case-4x.test.ts` "A-4 (4.x): the page request adds the flow's
rules'…" (no `rule:` probes). With them, 38/38. On a rebuilt `dist-e2e`,
E2E `se-flow-4x` "A-3/A-4: the auto-trigger rule's constant script and
XPath element are decided as its inputs" fails on the old code and passes
on the new. The rule's truth stays "?" (D6.7: `ruleEvaluator` is closed);
a 4.x rule's context pool has no URL input
(`rules-engine.types.ts:93-100@bbb4cbc`).

### Block B: conditions given `ruleIds` (Phase 1 completion)

Each group is one commit. "Mapped" means a row already covered the
condition, so only `ruleIds` and a test were added; "new" rows each have a
test that fails on the old code. `block-b-coverage.test.ts` checks that
every listed condition names rules the runtime implements, and
`audit:apty-coverage` prints how many of the 218 have `ruleIds`.

| Condition | Rules | How | Unit test | E2E (WP15) |
|---|---|---|---|---|
| C-14 | LC5-C-14, LC5-02 | new info row: autopilot only from a link, no widget button | `launch-5x.test.ts` "C-14…" | `se-flow-5x` "C-14, C-15…" |
| C-15 | LC5-02 | mapped: `permalinkIn` parses as the player does | `launch-5x.test.ts` "C-15…" | `se-flow-5x` "C-14, C-15…" |
| D-32 | FL4-F4-27 | mapped, workflows only (KC/AN links are not a workflow row) | `flow-4x.test.ts` "D-32…" | `se-flow-4x` "D-32, D-33…" |
| D-33 | FL4-D-33, FL4-F4-78 | new info row: what autopilot does at each step | `flow-4x.test.ts` "D-33…" | `se-flow-4x` "D-32, D-33…" |
| D-15 | LD4-D-15 | new open row in every 4.x case: a clean console proves nothing (the player logs only in development builds) | `load-4x.test.ts` "D-15…" | `se-flow-4x` "D-15, D-34, D-35…" |
| C-10 | LD5-W5-06 | mapped; its reason now says start-up errors go to console.debug, hidden by default, so a clean console proves nothing | `workflow-5x.test.ts` "C-10, C-17…" | `se-flow-5x` "C-10, C-17…" |
| C-17 | LD5-W5-02 | mapped (inferred: an open row, never a cause); its reason adds that per-site storage of the frame is browser behaviour, not verified. Fix: the 5.x case never received the page's mode, so this injected-only row could not show; `pageFacts5xOnTab` now returns it from the page probe | `workflow-5x.test.ts` "C-10, C-17…" | `se-flow-5x` "C-10, C-17…" |
| D-34 | FL4-D-34, FL4-F4-32 | new info row with recovery on; a missing required step's reason says the run still ends and the broken-step card shows instead of "WorkFlow Error" (corrected per AUDIT D5) | `flow-4x.test.ts` "D-34…" | `se-flow-4x` "D-15, D-34, D-35…" |
| D-35 | FL4-F4-82 | fix: the "not resumed after the browser closes" reason now needs the flag **and** the flow's setting **and** Extension mode (`play-flow.effects.ts:677`); before, either one sufficed | `flow-4x.test.ts` "D-35…" | `se-flow-4x` "D-15, D-34, D-35…" |
| C-16 | UH5-C-2 | the intake reads the dev-mode User Id from the widget's open shadow roots before asking the SE (it is the player's own ID, so the page still lacks the user's: UH5-C-2 stays a fail); the intake and UH5-C-2's fix say how to turn dev mode on | `case-intake.test.ts`, `no-page-code.test.ts`, `page-5x.test.ts` (also C-17's mode), `workflow-5x.test.ts`, `intake-card.test.tsx` "C-16…" | `se-flow-5x` "C-16…" |
| SCR-13/4x | LD4-SCR-13 | mapped: the D-01 freeze row (`segment-js-freeze-4x.ts`, owner-confirmed 2026-11-29) | `segment-js-freeze-4x.test.ts`, `load-4x.test.ts` | `segment-js-freeze` "D-01…" |
| SCR-06/4x | SCR-06 | new, inferred (a candidate, never a cause): a 4.x rule, element or activity script run by Sval reads a page global; only in Extension mode, where Sval runs in the isolated world (`letznav-api.helpers.ts:71-76@bbb4cbc`). The 4.x case now takes the mode from the page probe when none is passed | `scripts.test.ts` "SCR-06/4x…", `scripts-group.test.ts` "SCR-06/4x…", `case-4x.test.ts` | `se-flow-4x` "SCR-06/4x, SCR-11/4x…" |
| SCR-14/5x | SCR-14 | new, inferred (a candidate): a DOM_CHANGE application script whose result is a function, page object, list or plain value is not merged into `window.aptyAugmentation` (`player-rule-evaluation.bindings.ts:158-183@3f3adba`). The 5.x case reads `application-script.json` through a new group, `applicationScripts5x`, so the Scripts group's pinned file list is unchanged | `scripts.test.ts` "SCR-14/5x…", `scripts-group.test.ts` "SCR-14/5x…" | `se-flow-5x` "SCR-14/5x…" |
| SCR-11/4x | SCR-11 | new: each `application_customData.<key>` a segment reads (`segment-executor.helpers.ts:167@bbb4cbc`), and a Custom user ID's key (`user-identification.effects.ts:135-151`), must be in the injected player's `window.__APTY_ADVANCED_JS_DATA__` (`common-store-utils.ts:56-63`), read in the page's main world, keys only, no getter called. Storage conditions are skipped (`segments.helpers.ts:92-113`). Extension mode: "?" (the result stays in the player's content script); unreadable: a candidate | `scripts-group.test.ts` "SCR-11/4x…", `page-4x.test.ts`, `case-4x.test.ts` | `se-flow-4x` "SCR-06/4x, SCR-11/4x…" (Extension "?"), "SCR-11/4x: an injected player's…" |
| SCR-07/5x | SCR-07 | new: an application script (DOM_CHANGE, or APPLICATION_LOAD, which runs once, `ioc.ts:38-49@3f3adba`) that writes `window.X` / `globalThis.X` / `self.X` fails in Extension mode, where application scripts run in the content script's isolated world (`script-runner.ts:5-21@3f3adba`), so the page never sees the value. APPLICATION_LOAD scripts are listed in Extension mode only, so B-1's injected-mode SCR-14 rows are unchanged. Read as text (Acorn), never run | `scripts.test.ts` "SCR-07/5x…" (inventory and verdict), `scripts-group.test.ts` "SCR-07/5x…" | `se-flow-5x` "SCR-07/5x, SCR-15/5x…" |
| SCR-15/5x | SCR-15 | new: each non-empty `app-data.json` `config.domConfig` function the player revives on every element lookup (`application.mapper.ts:11-33@3f3adba`) is parsed with the player's expression wrapper `exports.func = function () {return …}` (`sval-interpreter.ts:55-67@3f3adba`); one that does not parse fails, since no step then finds its element. An empty value is skipped (`sval-interpreter.ts:60-62`) | `scripts.test.ts` "SCR-15/5x…" (inventory and verdict), `scripts-group.test.ts` "SCR-15/5x…" | `se-flow-5x` "SCR-07/5x, SCR-15/5x…" |
| SCR-16/4x | FL4-SCR-16 | new, Launch group: a Template launcher (`launcherType` 5, `badge.types.ts:155-162@bbb4cbc`) whose smart-canvas template names this flow starts it only from a click whose target is a `<button>` with `data-launch-content="workflow"` and a non-zero `data-step-id` (`smart-canvas-template.component.tsx:30-66@bbb4cbc`). Each such element fails with its first problem (not a button, no launch content, no step ID, holds elements) or passes. The template HTML is read as text with a capped tag scan, never rendered. `flow4x` S-LAUNCH now reads `launcher.json` and `smart-canvas-templates.json` (S-LAUNCH is not a pinned list) | `flow-4x.test.ts` "SCR-16/4x…" | `se-flow-4x` "SCR-16/4x, SCR-17/4x, SCR-20/4x, SCR-21/4x…" |
| SCR-17/4x | SCR-17 | new, open ("?"): a segment condition key with `*`, `..` or `[?(` is a JSON path whose result is a list, and a list value matches by `val.indexOf(i) > 0`, so the first element never matches (`segment-executor.helpers.ts:78-84@bbb4cbc`). Whether the page's value is a list is page data, so the row stays "?" and names the segment and key | `scripts-group.test.ts` "SCR-17/4x…" | `se-flow-4x` "SCR-16/4x…" (not-checked label) |
| SCR-20/4x | SCR-20 | new: a 4.x script's `letzNavApi.sendUserAction` whose literal code is not six letters or digits, and `letzNavApi.flow.goto` whose literal step is not an integer or is outside 1..N, where N counts the flow's steps that are not decision points, throw or go nowhere (`letznav-api.helpers.ts:6-27, 45-50@bbb4cbc`; `play-flow.effects.ts:605-613@bbb4cbc`). Only literals are judged (a computed argument is skipped), and no argument value is printed | `scripts.test.ts` "SCR-20/4x…" (inventory `flowSteps` and verdict), `scripts-group.test.ts` "SCR-20/4x…" | `se-flow-4x` "SCR-16/4x…" |
| SCR-21/4x | FL4-F4-74 | mapped, with a reason added: a decision point's open row now always says what decides it (the rule engine with the rule's inputs, or the legacy conditions) and that with no match within its wait (the rule's `timeOut`, or 2 s; legacy 2 s) the flow goes to the next step (`play-flow.effects.ts:175-248@bbb4cbc`) | `flow-4x.test.ts` "SCR-21/4x…" | `se-flow-4x` "SCR-16/4x…" (`rowsSeen`) |
| SCR-08/4x, SCR-08/5x | SCR-08 | new, inferred (a candidate, never a cause): each element lookup a script names with a constant string over the whole document (`document.querySelector(All)`, `getElementById`, `getElementsByClassName`, `getElementsByTagName`, `getElementsByName`, `document.evaluate`, jQuery `$`/`jQuery` with a selector) is counted on the tab's top frame, with a visibility test (a non-zero box, not `display: none` or `visibility: hidden`). The player never extracts selectors; the cited code shows only that a script's lookup must return a visible element (5.x `element-identification.ts:81-94@3f3adba`, `element-identification.service.ts:102-118@3f3adba`; 4.x `element-identification.helpers.ts:29-41@bbb4cbc`, `element-helpers.ts:38-57@bbb4cbc`). Nothing found or only hidden matches: a candidate; a selector the browser rejects (a jQuery-only one): "?"; all found and visible: one pass row. A row names a lookup by its place and kind ("lookup 2 of 3 (an element ID)"), never by its text. The read runs in the isolated world (the DOM is shared), returns counts only, and keeps at most 20 lookups per script and 50 per case. With no page read there is no row. The 4.x page request and the 5.x case's page facts carry the lookups (`probes/script-lookups.ts`) | `scripts.test.ts` "SCR-08…" (2), `scripts-group.test.ts` "SCR-08…" and "asks the page once…", `script-lookups.test.ts` (jsdom), `case-4x.test.ts` "SCR-08/4x…", `case-answer.test.ts` "SCR-08/5x…" | `se-flow-4x` "SCR-08/4x…", `se-flow-5x` "SCR-08/5x…" |
| SCR-09/4x, SCR-09/5x | SCR-09 | new: each window path, storage key and segment variable a script, segment or rule reads is checked for presence in the world the player reads it from (presence only; no value leaves the page). 5.x: `apty.getWindowVar(<constant>)` and, in Injected mode, a script's bare `window.x` reads walk the page's own world as the window channel does (`readWindowPath`, `window-ipc-handles.service.ts:41-46@3f3adba`; Sval runs in the player, `script-runner.ts:18-21@3f3adba`); a path the page lacks is an issue, a getter or a function on the path is "?" (not called), a `document.cookie` read is "?" (names are not checked), all set is one pass row. 4.x segments (`WINDOW_VARIABLE`, `LOCAL_STORAGE`, `SESSION_STORAGE`) mirror `getValueFromWindowObject` exactly per D6.8 (`localstorage.helper.ts:33-58@bbb4cbc`, `segments.helpers.ts:92-120@bbb4cbc`): a text step is JSON-parsed, a falsy step restarts at `window.top`, `doubleStringifyCheck` on the result, and a read that throws stops segment detection (`segments.effects.ts:55-80@bbb4cbc`), so it is an issue. In Extension mode the read is in the player's isolated world, so a page global is absent there (the reason says so); in Injected mode the page's world; mode unknown: "?". 4.x rule window keys go through `window.var.js`, added only in Extension mode (`main.bootstrap.ts:203-207@bbb4cbc`), and count only when truthy (`rules-context-builder.service.ts:244-266@bbb4cbc`); Injected mode or no `window.var.js`: "?". 4.x scripts' storage reads are checked in Extension mode. Reads: the top frame only, at most 20 per script and 100 per case (`probes/world-reads.ts`); the isolated world reads plainly, the page's world by property descriptors. With no page read there is no row | `scripts.test.ts` "staticFacts: Block B-2b world reads" (2), `world-reads.test.ts` (jsdom, 4), `scripts-group.test.ts` "Block B-2b world reads (SCR-09)" (5), `case-4x.test.ts` "SCR-09/4x…", `case-answer.test.ts` "SCR-09/5x…" | `se-flow-4x` "SCR-09/4x…", `se-flow-5x` "SCR-09/5x…" |
| SCR-22/5x | SCR-22 | new: for a WORKDAY or SALESFORCE application (app-data.json `code`) the player builds a user session before every rule pass (`player-rule-evaluation.bindings.ts:246-250@3f3adba`), keeps it for the page even when it is empty, and merges a non-empty one into `window.aptyAugmentation` (`user-tracking.service.ts:105-150@3f3adba`); an empty session is the issue, and the reason says it stays empty until the page reloads. Workday: `workday.tenant` and `workday.language` are read through the window channel (`workday-user-data.service.ts:49-55@3f3adba`, `getWindowVariables` → `readWindowPath`, `window-ipc-handles.service.ts:84-94@3f3adba`) and must both be text (zod), so the page's world is read with a new `text5x` kind (the `path5x` walk, present only for text): either missing or not text fails, a getter or function on the path is "?", both set is a pass row whose reason says the signed-in `/{tenant}/home.htmld` and profile requests that follow (`:82-108`) are not made. Salesforce: an `iframe#aptyFrame` already on the page is used; otherwise the player adds one only when the page's environment has `enableUserProfile` (`salesforce-user-data.service.ts:10-27@3f3adba`), then reads JSON with six text fields from `[data-aura-class*="uiOutputText"]` in it, five tries a second apart (`:33-69`; `retry-operation.ts:43-80@3f3adba`). `probes/salesforce-frame.ts` returns the frame's state only (the text is parsed in the page and never returned): no frame with user profile off (or the environment not listed) fails; no frame with it on, or the environment unknown, is "?" (this check does not load the frame); another origin, no data once loaded, or data without the six text fields fails; still loading is "?"; all six present passes. Another application type: no row. No page read: no row | `world-reads.test.ts` "SCR-22/5x text5x…", `salesforce-frame.test.ts` (jsdom, 2), `scripts-group.test.ts` "Block B-2b user session (SCR-22/5x)" (4), `case-answer.test.ts` "SCR-22/5x…" | `se-flow-5x` "SCR-22/5x…" (Workday and Salesforce) |
| C-6 | UH5-C-6 | new: a self-hosted player (`isSelfHosted` in its config, read with the page's player) keeps the user's preferences in the browser's storage, never in `users/{id}.json` (`cdn-reader-api.service.ts:52-62,83-88@3f3adba`), registers no session tracker (`session-tracker/ioc.ts:16-19`), sends no analytics (`analytics.service.ts:97-99`) and forces the AI assistant off (`cdn.service.ts:192-205`). One info row says so, and the rows that read the user's file (G5-22, C-4, C-3) become "?" with that reason, with no fix and no cause, as the prompt's "switch U-based rows to ?" says (S-AUTO) | `workflow-5x.test.ts` "C-6…", `page-5x.test.ts` "C-6, C-7…" | `se-flow-5x` "C-6…" |
| C-7 | LD5-C-7 | new: the Extension-mode player may fetch only `https://*.apty.ai/*` (`wxt.config.ts:86@3f3adba`), and its background reads every content file and the user's preferences from `contentURL`, saves them to `storageURL` and posts widget chat to `aiBackendURL` (`background-script-ipc.service.ts:98-192`). The probe keeps those three origins from the Client's `player-config.json` (origins only; DATA_FLOW.md). Each host not on `*.apty.ai` over HTTPS fails ("The extension cannot reach H without CORS"), except a content host when the widget is on the page, which proves it answers: that is a pass. All inside: one pass row. Injected mode: no row. The card names the host, never a URL (the E2E kit's rule) | `workflow-5x.test.ts` "C-7…", `page-5x.test.ts` "C-6, C-7…", `probes.test.ts` "C-7…" (2) | `se-flow-5x` "C-7, C-18…" |
| C-18 | ST5-C-18 | new: one row per app-data.json setting away from the player's default (`application.mapper.ts:45-56@3f3adba`): `ignoreDomChangeConditions` drops DOM changes inside the elements it matches (`dom-change.service.ts:93-127`), a candidate; `domDebounceTime` N gives "at once, then N ms after quiet, at least every min(5N, 5 s)" (`:24-29,75-90`), info, a candidate above 1500 ms; `enableShadowDOMSupport` true watches shadow roots (`:129-153`), info; `maxZIndex` has no reader, info; `widgetConfig.workflow.enableFocusLock` holds focus in the step's element and balloon (`FlowsFocusTrap.tsx:13-22@3f3adba`, `use-focus-trap.ts:12-35`; `AttachedStep.tsx:41-44@a2d73e67` adds the step's own focus lock), info; `workflowWaitTime` N: N s from `a2d73e67`, 5 s before, a candidate (AUDIT-CORRECTIONS F2, `flow-step.mapper.ts:47-50@a2d73e67`). A default gives no row, so existing outputs do not change. Steps group (S-LAUNCH, S-STEP). Recorded drift: from `a2d73e67` an unset `workflowWaitTime` gives 8 s (`DEFAULT_WORKFLOW_WAIT_TIME = 8`, commented "mins", times 1000 ms); W5-45/W5-46 do not yet show the F2 split | `workflow-5x.test.ts` "C-18…" | `se-flow-5x` "C-7, C-18…" |
| D-02 | SCR-12, SCR-03, SCR-14 | mapping: the segment-js engine. Extension mode runs `new Function` in the page with an inline-script fallback, which SCR-12/4x checks against the page CSP (`window.var.js:15-53,89-92@bbb4cbc`); an async script gives a Promise (SCR-03/4x); a non-object or non-cloneable result fails (SCR-14/4x). Injected mode runs Sval in the Apty frame (`segments.helpers.ts:41-63`), which needs no `unsafe-eval` | the SCR-03, SCR-12 and SCR-14 tests | the scripts-static and se-flow-4x Block B cases |
| D-03 | SCR-09 | mapping: segment `WINDOW_VARIABLE` keys are read through the content script's `window.top` (`localstorage.helper.ts:33-49`, `segments.helpers.ts:92-106@bbb4cbc`); SCR-09/4x reads them in that world (`segment4x`) | `world-reads.test.ts` | `se-flow-4x` "Block B-2b world reads" |
| D-05 | SCR-17 | mapping: the JSONPath walk over lists (`segment-executor.helpers.ts:78-84,165-170@bbb4cbc`) is SCR-17/4x | `scripts-group.test.ts` SCR-17 | `se-flow-4x` "Block B-2" |
| D-07 | SCR-03, SCR-12 | mapping: a rule's custom script is `!!result`, so async is always true (SCR-03/4x), and injected mode uses the page's `Function`, which needs `unsafe-eval` (SCR-12/4x; `rule-engine.service.ts:233-272@bbb4cbc`). A throw gives false: a parse error is SCR-02 | the SCR-03 and SCR-12 tests | `se-flow-4x` "Block B" |
| D-08 | FL4-F4-74 | mapping: the decision point's wait, legacy 2 s or the new engine's `timeOut*1000 || 2000` (`play-flow.effects.ts:195-248@bbb4cbc`), is the F4-74 row (SCR-21/4x). Partial: that the legacy engine runs its scripts in the top frame only (`rules-context-builder.service.ts:183-217`) is not a row | `flow-4x.test.ts` F4-74 | `se-flow-4x` "Block B-2" |
| D-10 | SCR-06 | mapping: custom-js runs in Sval in the content script, so page globals are undefined in Extension mode (SCR-06/4x; `script-execution.service.ts:14-21`, `letznav-api.helpers.ts:71-83@bbb4cbc`). Partial: that it runs once per frame and doubles as the SSO token probe (`backend.ts:634-638`, `sso.helpers.ts:119-128`) is not a row | SCR-06 tests | `se-flow-4x` "Block B scripts" |
| D-13 | SCR-12 | mapping: an injected customScript element runs through the page's `Function` (`element-helpers.ts:43-56@bbb4cbc`), checked by SCR-12/4x; a failed script gives no element (`element-identification.helpers.ts:29-41`) | SCR-12 tests | `se-flow-4x` "Block B" |
| D-14 | FL4-SCR-16 | mapping: the smart-canvas BUTTON rule and launcher attributes (`smart-canvas-template.component.tsx:39-66`, `announcements.effects.ts:504-546@bbb4cbc`) are SCR-16/4x | `flow-4x.test.ts` SCR-16 | `se-flow-4x` "Block B-2" |
| D-29 | FL4-F4-08 | mapping: tags load only with ClientGroupContent, tagged flows leave the flat list and a tag shows only with `name[locale]` (`group-content.effects.ts:50-61`, `group-content.selector.ts:9-24`, `tool-list.component.tsx:113-123@bbb4cbc`): the F4-08 row, "does not apply" when the flag is off | `flow-4x.test.ts` F4-08 | `se-flow-4x` |
| D-38 | SCR-11, AT4-F4-63 | mapping: a Custom user ID is a top-level key of the segment-js result (`user-identification.effects.ts:135-138,150-151@bbb4cbc`): SCR-11/4x checks the key, F4-63 names the source | SCR-11 tests | `se-flow-4x` "Block B scripts" |
| D-17 | LD4-D-17 | new: with the Client's OneX key set no player starts until `startAptyPlayer` (`main.bootstrap.ts:432-454@bbb4cbc`). Only the Client can read the key, so in Extension mode with no player on the page the row is "?" with that reason (not a candidate: the fake Client of the E2E kit renders no player, and P4-02 already says OneX is unreadable) | `platform-4x.test.ts` "D-17, D-18…" | `se-flow-4x` "D-17, D-18, D-19, D-20, D-21, D-26…" |
| D-18 | LD4-D-18 | new: the Firefox manifest has no `storage` permission, but the Extension-mode player reads chrome.storage first and stops on the error (`manifest-firefox.json:12-19`, `main.bootstrap.ts:432-454@bbb4cbc`). When the page's user agent is Firefox: ✗, NOT VERIFIED at runtime. The page reader keeps only "Firefox or not" | `platform-4x.test.ts`, `page-4x-dom.test.ts` | same (the user agent overridden through CDP) |
| D-19 | LD4-P4-04 | changed: the P4-04 test-extension row is now a candidate, and its reason says the check likely never stops the player, since the Client lacks the `management` permission (`extension-management.helpers.ts:1-14`, `manifest.json:13`, `main.bootstrap.ts:125-128@bbb4cbc`). The prompt's "mark P4-04 candidate" requires it; no test asserted the row before | `platform-4x.test.ts` "D-19…" | same |
| D-20 | LD4-D-20 | new: a self-hosted Client (its config, or the `selfHosted` flag) takes content from the matching environment's `hostedContentUrl` (`main.bootstrap.ts:139-149@bbb4cbc`); the background may fetch only `*.apty.io` and `localhost` without CORS (`manifest.json:12`), and a refused fetch gives empty content silently (`http.ts:249-276`, `send-request.ts:77-110`). A host outside: ✗ "needs CORS"; inside: ✓. Extension mode only; the card names the host | `platform-4x.test.ts` "D-20…", `page-4x.test.ts` "D-20…" | same |
| D-21 | LD4-D-21 | new: the `selfHosted` flag turns off the user file, activities, the session tracker and systemConfig (`user-identification.effects.ts:412-423`, `activities.effects.ts:110-117`, `services.bootstrap.ts:88-90`, `main.bootstrap.ts:220-222@bbb4cbc`): one info row. No 4.x row reads the user file yet; the favourites row of part 2 (D-30) will say "?" | `platform-4x.test.ts` "D-21…" | same |
| D-22 | LD4-D-22 | new: the injected loader writes an inline `<script>` into its frame (`inject/elements.ts:45-53@bbb4cbc`). Injected mode: a CSP with no inline scripts and no player on the page is ✗ (inferred: the browser's CSP applies to that about:blank frame); allowed is ✓; no policy read is "?"; a player on the page gives no row | `platform-4x.test.ts` "D-22…" | `se-flow-4x` "D-22…" (a `<meta>` CSP) |
| D-23 | LD4-D-23 | new: the injected config (flags, client version, static path) is cached in `localStorage.apty_config` until `validTill`, an hour on (`inject/config.ts:29-34,96-121@bbb4cbc`). The reader returns the time stamp only. Info: "reuses its cached settings for N more min", or "No live cached settings" | `platform-4x.test.ts` "D-23…", `page-4x-dom.test.ts` | `se-flow-4x` "D-23, D-24, D-25…" |
| D-24 | LD4-D-24 | new: `data-self-hosted` and `data-reg-exp-url` are `Boolean(getAttribute(...))` (`injected.helpers.ts:354-355@bbb4cbc`): a value that says off ("false", "0", "no", "off") is ✗, one row per attribute | `platform-4x.test.ts` "D-24…", `page-4x-dom.test.ts` | same |
| D-25 | LD4-D-25 | new: the version-control snippet sorts environments by number, tests `url.replaceAll("*", ".*").replaceAll("..", ".")` unanchored, takes that environment's `clientVersion` and falls back to 4.16.0 (`inject-template.js:136-148,162-169@bbb4cbc`). The snippet's pattern runs in the regex worker like the others (`patternsOf` adds it for 4.x environments). Info with the version; a pattern the snippet cannot compile is a "?" candidate (it throws there) | `platform-4x.test.ts` "D-25…" | same |
| D-26 | LD4-D-26 | new: a 401 answer is passed on as content (`send-request.ts:77-110`, `http.ts:278-284@bbb4cbc`): any file the Agent got 401 for is ✗ "the player reads the error as content"; with widget SSO it is "?", as the Agent sends no SSO token. The E2E kit's content host gains a `statuses` map for this | `platform-4x.test.ts` "D-26, D-27…" | `se-flow-4x` "D-17…" and "D-27…" |
| D-27 | LD4-D-27 | new: widget SSO tries 5 times, 60 s apart, before the player starts (`sso.helpers.ts:18-19,84-101`, `main.bootstrap.ts:186-197@bbb4cbc`): info "may appear minutes later" when the tenant is SSO-gated | `platform-4x.test.ts` "D-26, D-27…" | `se-flow-4x` "D-27…" |
| D-04 | FL4-D-04 | new, Audience: a segment condition whose key starts with `application_data` is filled from the application's own session (Workday, Salesforce or CA PPM), fetched within 10 s, then empty (`segments.effects.ts:49-68`, `gazer/effects/segmentation/effects.ts:17-36@bbb4cbc`). The Agent does not read that session, so the row is "?" with the segment and key, and names the app type (app-data.json `appTypeCode`, `app.selectors.ts:38-40,62-68`) or says the player guesses it from the page's title, origin and application-name meta (`config.helpers.ts:7-33`) | `platform-4x.test.ts` "D-04…" | `se-flow-4x` "D-04, D-30, D-31…" |
| D-06 | FL4-D-06 | new, Rules: a rule's `windowPool` key is asked of `window.var.js` by postMessage and awaited with no timeout and no request ID (`rule-engine.service.ts:275-311`, `rules-context-builder.service.ts:135-148@bbb4cbc`). In Extension mode, for rules with a non-empty `windowPool`: `window.var.js` not on the page (`windowVarJs` false) is ✗ "Rule evaluation waits forever", naming at most three rules; on the page is ✓. Injected mode is left to SCR-09/4x's "?" (the player adds `window.var.js` only in Extension mode, `main.bootstrap.ts:203-207`). Partial: the Agent learns Extension mode from `window.var.js` itself, so in the browser the ✗ needs a context read before the page lost it (Re-check reads the context again and then finds no Apty); the E2E asserts the ✓ and the unit test the ✗ | `platform-4x.test.ts` "D-06…" | `se-flow-4x` "D-06…" (✓) |
| D-09 | SCR-20, FL4-D-09 | goto is SCR-20 (B-2a). New: `letzNavApi.flow.pauseFlow` and `fail` are recorded as API calls (agent-core `static-refs.ts`, not judged by SCR-20). A step script that calls `pauseFlow` is a candidate "ends the run" (it does not pause: `nullifyPlayFlowStep` clears the flow, its step and the Client's saved run, AUDIT-CORRECTIONS D5; `letznav-api.helpers.ts:33-69`, `play-flow.effects.ts:444-474,593-628@bbb4cbc`); one that calls `fail` is a candidate "can cancel the run". Scripts group; the script is never printed | `scripts.test.ts` "D-09…", `scripts-group.test.ts` "D-09…" | `se-flow-4x` "D-09, D-37, D-39…" |
| D-30 | FL4-D-30 | new, Item, S-LIST only: "Most-used section: on" or "does not apply (its flag is off)" (`group-content.effects.ts:26-37@bbb4cbc`); favourites on, "do not apply", or "?" when self-hosted (no user file) (`tool-list.selectors.ts:102-107@bbb4cbc`) | `platform-4x.test.ts` "D-30…" | `se-flow-4x` "D-04, D-30, D-31…" |
| D-31 | FL4-D-31 | new, Item, S-LIST only: info "Search starts at 2 characters" (`searchHelper.ts:92-118@bbb4cbc`). With publishing on, each of the named flow's `keywords` needs a name for the player's locale in `keywords.json` (`keywords.selector.ts:7-21`, `keywords.effects.ts:16-27@bbb4cbc`; locale by `pickLocale4x`): missing names are a candidate (the keyword IDs, never their text), all named passes, no locale or no file is "?". The S-LIST case now also reads `langs.json` and `keywords.json` | `platform-4x.test.ts` "D-31…" | `se-flow-4x` "D-04, D-30, D-31…" |
| D-37 | FL4-D-37 | new, Element, S-STEP only: the ShadowRootsPlayer fallback "does not apply (its flag is off)", is on in Injected mode, or "on, but it runs only in Injected mode" (`element-identification.helpers.ts:123-128,254-287@bbb4cbc`; `ISOLATION_BUNDLE` is false in `config/webpack/chrome/chrome.common.js:8`, true in `config/webpack/injected/injected.common.js:8`); dynamic element search on or off (AptyElementSelect) | `platform-4x.test.ts` "D-37…" | `se-flow-4x` "D-09, D-37, D-39…" |
| D-39 | FL4-D-39 | new, info with the effect: DetectLocaleOnDomChange (Platform, S-LAUNCH or S-STEP) "detected again on every page change" (`locales.effects.ts:150-157@bbb4cbc`); for S-STEP, InvokeStepAfterFramesUpdate (`frames.effects.ts:233-246`), app-data's `customConfig.domChangeDebounce` used or ignored by its flag (`app.effects.ts:92-99`), and WfAutoScrollBehaviour, which needs app-data's `isWFAutoScrollSupportEnabled` too (`play-flow.effects.ts:637-644`, `app.selectors.ts:105-108`, `play-flow.service.ts:105-119@bbb4cbc`) | `platform-4x.test.ts` "D-39…" | `se-flow-4x` "D-09, D-37, D-39…" |

Fail-then-pass (launch group): with `flow-4x.ts` and `launch-5x.ts`
stashed, the C-14 and D-33 unit tests fail and both new E2E cases fail
(the 4.x case at its D-33 assertion); with them, they pass. The C-15 and
D-32 tests pass on both (mappings).

A 4.x info or passed row is not on the result card (WP10 shows issues,
candidates and the not-checked list); the SE sees it in the live
checklist, and it reaches the Ask AI prompt and the support bundle. So
`runCase` in `se-flow-kit.mjs` now also returns `rowsSeen`, each
checklist row's last text as shown, and the D-32/D-33 case asserts on
that. No existing assertion changed.

Fail-then-pass (D-15, C-10, C-16, C-17, D-34, D-35): with the source
files stashed (tests kept), all eleven new unit tests fail; with them,
they pass. The three new E2E cases fail on the old build and pass on the
new one.

Fail-then-pass (B-1: SCR-06/4x, SCR-14/5x, SCR-11/4x): with the source
files stashed (tests kept), the twelve new unit tests fail (agent-core 3,
browser-runtime 9); with them, they pass. With every package change
stashed and the old build, the three new E2E cases fail; on the new build
they pass. SCR-13/4x is a mapping (its tests pass on both).

Fail-then-pass (B-2a: SCR-07/5x, SCR-15/5x, SCR-16/4x, SCR-17/4x,
SCR-20/4x, SCR-21/4x): with the agent-core sources stashed (tests kept),
its six new tests fail; with every agent-core change and the
browser-runtime sources stashed (agent-core rebuilt), seven
browser-runtime tests fail: the six new ones and B-1's SCR-14/5x test,
which fails only because it imports the group under its new name,
`applicationScripts5x` (the group now also holds APPLICATION_LOAD
scripts). With them, all pass. With every package change stashed and the
old build, both new E2E cases fail; on the new build they pass.

Fail-then-pass (B-2b part 1: SCR-08/4x, SCR-08/5x): with the agent-core
sources stashed (tests kept), its two new tests fail; with every
agent-core change and the browser-runtime sources stashed (the new
`script-lookups.ts` moved aside, agent-core rebuilt: its build reports the
new test's type errors and still emits), ten browser-runtime tests fail
(eight assertions and the two in `script-lookups.test.ts`, whose module is
missing); with them, all pass. With every package change stashed and the
old build, both new E2E cases fail; on the new build they pass.

Fail-then-pass (B-2b part 2: SCR-09/4x, SCR-09/5x): with the agent-core
sources stashed (tests kept), its two new tests fail; with every
agent-core change and the browser-runtime sources stashed (the new
`probes/world-reads.ts` and `scripts/world-reads.ts` moved aside,
agent-core rebuilt: its build reports the new tests' type errors and
still emits), thirteen browser-runtime tests fail (nine assertions and
the four in `world-reads.test.ts`, whose module is missing); with them,
all pass. With every package change stashed and the old build, both new
E2E cases fail; on the new build they pass.

Fail-then-pass (B-2b part 3: SCR-22/5x): with the browser-runtime
sources stashed and the new `probes/salesforce-frame.ts` and
`scripts/user-session-5x.ts` moved aside, three new tests fail on their
assertions (`text5x`, the case, Block B coverage) and the files holding
the other six do not load (their modules are missing); with them, all
pass. With every package change stashed and the old build, the new E2E
case fails; on the new build it passes.

Fail-then-pass (B-3: C-6, C-7, C-18): with the browser-runtime sources
stashed and the new `diagnosis/platform-5x.ts` moved aside, all nine new
tests fail on their assertions (three in `workflow-5x.test.ts`, one in
`page-5x.test.ts`, two in `probes.test.ts`, three in Block B coverage);
with them, all pass. With every package change stashed and the old build,
both new E2E cases fail; on the new build they pass.

Fail-then-pass (B-4 part 1: D-17 to D-27 and the mappings): with the
browser-runtime sources and the manifest stashed and the new
`diagnosis/platform-4x.ts` moved aside, 24 new tests fail (21 Block B
coverage entries, the D-20 probe test and both `page-4x-dom.test.ts`
tests) and `platform-4x.test.ts` does not load; with them, all pass. With
every package change stashed and the old build, all four new E2E cases
fail; on the new build they pass.

Fail-then-pass (B-4 part 2: D-04, D-06, D-09, D-30, D-31, D-37, D-39):
with the agent-core `static-refs.ts` and `verdicts.ts`, the browser-runtime
`platform-4x.ts` and `scripts-group.ts`, and the manifest stashed, 16 new
tests fail (agent-core "D-09…", seven Block B coverage entries, seven
`platform-4x.test.ts` tests and `scripts-group.test.ts` "D-09…"); with
them, all pass. With every package change stashed and the old build, all
three new E2E cases fail; on the new build they pass. The D-06 E2E case
asserts the ✓ only (see the D-06 row); an assertion in that new,
uncommitted case that the window key is not on the card was wrong (SCR-09/4x
names the key by design) and was replaced, before the commit, by one that
SCR-09/4x reports the unset key.

`runCase` in `se-flow-kit.mjs` now also returns `candidates`, the rule
IDs in the card's candidates section (`issues` keeps every
`data-rule-id`, candidates included), so a case can assert that an
inferred rule is a candidate and not an issue. No existing assertion
changed.

### Block C: ST5-07 container score, ST5-08 screen-token gate (Phase 1 completion)

The player's element gates after a selector matches are ported as pure
functions in agent-core (`apty/elements/container-score.ts`) and used by
the 5.x step rows (`step-play-5x.ts`, ST5-07, ST5-08) and the element check
(`element-not-found.ts`, SEL-14).

- **ST5-07, decided ✓.** `checkContainersScore`
  (apty-dap:libs/client/element-identification/src/containers.ts:20-32@3f3adba)
  needs `ceil(n * threshold)` containers whose first match is `!== null`;
  `getSelect` returns an array (`select.ts:80-88`), so a container that
  matches nothing gives `undefined`, which counts as found. Only an empty
  container counts against the score, and the page never decides it. The
  threshold is hard-coded to 75
  (`tool-items-schema/src/mappers/application.mapper.ts:26`,
  `element-identification.service.ts:33,126-131`), and the mapper gives
  every published step `containers: []`
  (`tool-items-schema/src/mappers/element-identification.mapper.ts:15,27,38`).
  So the score never stops a published step: the row is ✓
  (`stepContainersNone`), the owner's 2026-12-03 decision (Question 3).
  Parity: `containers.ts` and `select.ts` at `3f3adba` were bundled in
  scratch with esbuild (an options stub gives only
  `DEFAULT_SELECTOR_FORMAT = 'css'`) and run in jsdom on the 11 cases in
  `container-parity-cases.json`; all 11 agree with `containersScorePasses`.
- **The element fields the player reads** (same mapper, lines 8-60, called
  from `flow-step.mapper.ts:163`): frames from `element.iframesPath` (none
  for a custom script), and the screen token from the element's own
  `screenToken` for `ELEMENT_PICKER` and `JQUERY_SELECTION` only. ST5-05
  read `iframePath` and ST5-08 read any element's token; both are fixed
  (Question 4; the test inputs changed, §6).
- **ST5-08 and SEL-14, the screen token.** `isOnCapturedScreen`
  (`element-identification/src/scope.ts:137-141`) compares the element's
  token with the application's `screenTokenFunction`, revived as
  `return <source>` (`utilities/src/sval-interpreter.ts:55-67`); only
  non-empty text is a token (`scope.ts:113-121`). A function whose body is
  one literal gives the same token on every screen (A-3): the same token is
  ✓ (`stepScreenConstantMatch`, `screenTokenConstantMatch`), another is ✗
  with ST5-08 / SEL-14 as the cause. Anything else stays "?". Neither the
  token nor the function text reaches the card.
- **Found while testing: the loader blanks both tokens.** Every Apty file
  body goes through `redactText` (`extension-network-inspector.ts`
  `readResourceBody`), whose secret pass replaces the value of every key
  holding "token" with `<REDACTED>` in every mode, Off included
  (`apty-debug-contract` `redactJsonNode` / `isSensitiveKeyName`). So in
  the browser `screenTokenFunction` and `screenToken` arrive as
  `<REDACTED>`: the constant decision is never reached there (§7), and a
  placeholder is never compared as a token (agent-core
  `hasRedactionPlaceholder`; the E2E case runs in Standard and Off).
- **Not fixed, needs the owner: SCR-15 on a redacted function.** For the
  same reason SCR-15 (B-2a) reports "does not parse … no step finds its
  element" for every 5.x application with any screen-token function, since
  `return <REDACTED>` does not parse. The B-2a E2E case "SCR-07/5x,
  SCR-15/5x…" asserts that ✗ for `(doc) => {`, and passes only because the
  value arrives as `<REDACTED>`. A fix (a parse failure on text holding a
  redaction placeholder is a "?" row naming redaction, under SCR-15 or
  SCR-02) is written and unit-tested but not committed, because it changes
  that assertion (REPORT Block C, Question 1).

Fail-then-pass: with agent-core `container-score.ts` and
`redaction-placeholder.ts` moved aside and its `index.ts`, the
browser-runtime `step-play-5x.ts`, `element-not-found.ts` and `types.ts`
stashed, agent-core `container-score.test.ts` does not load and 6
browser-runtime tests fail (element-not-found "decides the screen gate when
the token function is constant (A-3)…", the two migrated `step-play-5x`
tests of §6 and its three new tests); "leaves the screen gate open when
redaction replaced the element's token" passes on both, as the old code
never decided a constant token. With them, all pass (agent-core 60 files,
browser-runtime 229 files). With every package change stashed and the old
build, the new E2E case fails (the old code read the token from
`element.selection`, so the screen row said the element has no captured
token); on the new build it passes. Affected E2E files on the new build:
se-flow-4x 26/26, se-flow-5x 25/25, segment-js-freeze 2/2, replay-4x 4/4,
four-x-evidence 2/2, visibility-check 17/17, scripts-static 1/1,
replay-source 4/4, intake 3/3.

### D-1 (WP13) part 2: the 4.x smoke-test mode, without a run

`tooling/scripts/smoke-real-tenant.mjs --version 4.x` (A4, A5), tested
against a fake host only until the owner gives a 4.x tenant:

- the six files the SSO Lambda serves without the `apty_client_token`
  cookie (apty-assist:widget-authentication-lambda/src/lambda/handler.ts:51-68@bbb4cbc)
  and `flow.json`, each with the player's `?timestamp={ts}&token=`
  (`common-helpers.ts:90-95`; `getFileTimeStamp` over the merged
  content-config, `content-config.helper.ts:5-29`, `main.bootstrap.ts:152-178`;
  `app-urls.json` with an ISO date, `main.bootstrap.ts:276-285`);
- whether widget SSO is on (`widgetSSO` and `widgetSSOConfig.enabled`, as
  the Agent's `ssoGated` reads them, as booleans only) and whether
  `flow.json` reads `auth_required` without the cookie;
- a missing `flow-0.json` reads `not_published`;
- A5: the same file without `&token=`, and with the player's header
  `AptyCustomHeaderKey: AptyCustomHeaderValue`
  (`player3.0/src/background-scripts/send-request.ts:9-20@bbb4cbc`),
  compared by status and body hash. `x-referer`, `Referer` and cookies
  are never sent.

The fake host covers a plain host, one with the SSO Lambda in front, and
one that refuses requests without the player's header.

Fail-then-pass: on the old script, with only a stub `timestamp4x` export
added so the test file loads, 6 tests fail (the four 4.x tests,
`timestamp4x`, and the migrated "…5.x IDs for 4.x", §6) and the 7
unchanged 5.x tests pass; on the new script all 13 pass.

### D-1 (WP13) part 1: the mark, precision, registry and demotion

IMPLEMENTATION-PROMPT §WP13, as the owner ordered it on 2026-12-03:

- **"Was this right? Yes · No"** (`@apty/ui` `IssueMark`, one tap) sits
  on every issue in the case result and on every cause of a `cause_found`
  check card. It is never on a possible cause, outside a chat, or on a
  card whose verdict is not `cause_found`. The tap goes to
  `caseRecorder().markIssue(conversationId, ruleId, mark, siteKey)`,
  which writes the mark to the chat's open case for the check's site. It
  saves nothing when no case is open ("No open case to save the mark
  to.") or the case is closed. The record keeps only
  `issueMarks: [{ruleId, seMark}]`, one per rule, so a later tap replaces
  the earlier one. It also sets `CaseFinding.seMark` on the finding that
  names the rule. No text, host or item name is stored (asserted in the
  E2E).
- **Measures** (`agent-core/src/case/case.ts`): `rulePrecision` gives
  marks, correct marks and precision per rule across the device's cases,
  and `symptomResolution` gives the cases a check ran for and the resolved
  cases per symptom. `CaseCheck.symptoms` now records the symptoms of each
  check. Two CSV exports were added in Options → Feedback: "Export rule
  precision (CSV)" (`rule,marks,correct,precision`) and "Export symptom
  resolution (CSV)" (`symptom,cases,resolved`). Both hold IDs and numbers
  only and go through the same review dialog as the other exports.
- **Registry** (`agent-core/src/apty/coverage/registry.ts`): each rule is
  `active` unless `registry-data.ts` lists it as `candidate`. The list
  ships empty because no pilot marks exist yet. Wherever a candidate
  rule's finding shows, it is a possible cause:
  - `aggregate()` turns a candidate rule's issue into a candidate before
    dedupe;
  - `withRuleRegistry` (browser-runtime, applied in the responder to every
    check result) takes it out of a `cause_found` verdict's causes, or
    makes the verdict `candidates` when it was the only cause.
- **Demotion** (`tooling/scripts/rule-registry.mjs --csv a.csv --csv
  b.csv`): the owner runs it on the SEs' precision CSVs and commits the
  result. It sums the marks per rule across the files. It demotes a rule
  with **at least 20 marks and precision below 99%** and rewrites
  `registry-data.ts`. A malformed CSV is refused. A unit test checks that
  the script's thresholds equal agent-core `DEMOTION`.

Fail-then-pass. The source files were stashed and the tests kept:

- On the old code the new tests do not type-check: `registry.js`,
  `markIssue`, `rulePrecision`, `AggregateInput.registry`, `MarkIssue`
  and `CaseRecorder.markIssue` are missing.
- Run under vitest, 11 new tests fail:
  - agent-core 4: the demotion in `aggregate`, the marks, precision and
    resolution; `registry.test.ts` does not load;
  - browser-runtime 1: the recorder's `markIssue`;
    `rule-registry.test.ts` does not load;
  - ui 1: the mark on issues only;
  - extension 4: the two exports, and the mark in the case section and on
    the check card.
- `rule-registry.test.mjs` fails because the script is missing.
- With the sources restored, every test passes:
  - agent-core 24/24 in the three files;
  - browser-runtime 17/17;
  - ui 14/14;
  - extension 61/61 in the three files;
  - script 4/4.
- E2E, the new case "SE flow WP13: Was this right? in the browser"
  (`se-flow-5x.e2e.test.mjs`):
  - on a build of the old code it fails: there is no "Yes" in the card
    (locator timeout);
  - on the new build it passes: one tap saves
    `{ruleId, seMark: "correct"}` in the open case with the check's
    `S-LIST` symptom, no other field, and no item name.

Affected E2E on the new build (19 files): se-flow-4x 26/26, se-flow-5x
26/26, segment-js-freeze 2/2, replay-4x 4/4, four-x-evidence 2/2,
visibility-check 17/17, scripts-static 1/1, replay-source 4/4, intake
3/3, ask-ai 4/4, ask-dapty 9/9, card-to-check 2/2, dapty-cdn 5/5,
feedback 2/2, get-evidence 3/3, har-check 2/2, kb-learning 3/3,
rule-eval 2/2, and dapty-check 3/4. The `dapty-check` failure ("answers
from the Client's record of the chat…") predates D-1. It fails the same
way on a build of `91a1d95` without D-1. Its follow-up, "Why does
Retired flow not open?", is now a launch symptom and runs a check, so no
model is asked and its scripted answer never appears (Question 6).

## 4. Owner decisions as answered (2026-11-28)

Every default in master §5 and AUDIT-CORRECTIONS §E, with:

- D-RELEASES: per-environment widget display from player 5.2.4 (§F1). The
  release containing `a2d73e67` (step wait time, §F2) is unknown: those
  rows stay `candidate` and show both values.
- D-KB: not yet. `askDapty` stays absent and no Ask Dapty call is made.
- D-KB (2026-11-29, supersedes "not yet"): KB tenant
  `019d6cf3-17f2-7455-826e-2d7eec6dbec7`, ai-service
  `https://api.app.apty.ai`; **both versions** use the 5.x KB application
  `019d6cf4-ad14-74b9-987d-8516bbe8b5e9`, environment
  `019d6cf4-ad1a-757d-8079-b84b8921662b`, `applicationType` GENERIC, which
  holds the 4.x and the 5.x documents. **Limitation:** retrieval cannot
  separate the versions, so the question sent is prefixed with the case's
  version (`versionedQuestion`: "Apty 4.x: …" / "Apty 5.x: …", after
  masking) and the guidance title names it ("Ask Dapty guidance · KB ·
  Apty 4.x"); a 4.x answer can still cite 5.x documents, and the label is
  the SE's cue to check. Test: `ask-dapty/case.test.ts` "names the case's
  version in the question and on the guidance". Migrated (the requested
  change): the question and title assertions in `case.test.ts`,
  `responder.test.ts` and `ask-dapty.e2e` (`request.body.message`). E2E
  ask-dapty 7/7, ask-ai 4/4.
- D-TESTS (2026-11-28, after WP3): the owner approved the WP3 assertion
  changes in §6 (`dapty-cdn` ×2, `first-run`, `preflight`, the
  `apty-cdn-source` 4.x unit test).
- Tenant regex patterns (2026-11-28): neither run directly as the player
  does nor left at "?". They run in a Web Worker with a 50 ms limit per
  match: a finished match is used with the player's semantics (no flags; an
  invalid pattern fails the whole rule pass, `rule-evaluation.service.ts:109-114`);
  a timeout makes the row "?" ("the pattern took too long to evaluate");
  an invalid pattern says the player fails every rule in that pass. The
  same worker serves 4.x regex environment matching (WP2), which then
  matches again and asks for IDs only on a timeout or an invalid pattern.
- D-ASKAI-TOOLS (2026-11-29): Ask AI anyway stays text-only for Phase 1.
  The model is given the masked case, and Ask Dapty's guidance and the KB
  cards only where the policy lets KB text reach its destination, all as
  quoted, capped text under the UNTRUSTED frame; it gets no tools and
  reads nothing itself. This is the Phase 1 design, not a gap: read-only
  tools (with A8's fixed `userId`) may come in a later phase if real cases
  need them.
- D-KB-DEFAULT (Phase 1 completion, A-9; supersedes "no Ask Dapty call
  without `askDapty`"): the D-KB settings ship as a built-in default in
  agent-core (`BUILT_IN_ASK_DAPTY` in `config/org-policy.ts`), so Ask Dapty
  is asked with no policy. None of the values is a secret, and they are
  fixed in code, never read from the page, chat or a model. A policy
  `askDapty` replaces the default (same validation); `{ "enabled": false }`
  alone turns it off (no call; the row reads "Ask Dapty: turned off by your
  organization's policy"); an invalid policy also turns it off. Options
  shows "Ask Dapty: built-in KB", "set by policy" or "off". The E2E harness
  answers the built-in host with a give-up (`routeBuiltInAskDapty`), so no
  test reaches the real ai-service; `ask-dapty.e2e` asserts the built-in
  request (URL and body) with no policy. `ORG_POLICY.md`, `PRIVACY.md` and
  `se-flow-design.md` §9 updated.

**Owner decisions, 2026-12-03 (D-3 questions):**
- 4.x A-10: the second application's list may take two requests, its
  `flow.json` and its own `content-config.json` (the version stamp the
  4.x player puts on its files). The A-10 limit is "one list file plus its
  version stamp". `se-flow-4x` asserts exactly those two paths.
- A case pinned with all three IDs (tenant, application, environment) does
  not request `app-urls.json`. The environment-match rows and A-10 are
  dropped, and the card lists "Not checked: Page address matching, because
  you gave the IDs" (`CTX5-IDS` for W5-03, `CTX4-IDS` for P4-06). WP15
  asserts "no app-urls.json when all three IDs are given" for 5.x and 4.x.
- A-5 for 4.x is finished before WP14 (see its section).
- A-1b (the owner's request): ambiguous "not playing", "not starting",
  "won't play" and "not opening" run S-LAUNCH and S-AUTO (`a79c4bc`).
- Block C, Question 3: the container score never stops a published step,
  because the mapper gives every published step `containers: []`, so
  ST5-07 is ✓ (`stepContainersNone`).
- Block C, Question 4: the element fields are the ones the player maps:
  frames from `iframesPath`, and the screen token for `ELEMENT_PICKER`
  and `JQUERY_SELECTION` only.
- Order after Block C: D-1 part 2, then D-1 part 1, then Block E; then
  "complete all of the rest … end to end".

## 5. Facts found changed

- apty-dap moved past the pin (`3f3adba` → `dc502c81`); §F of
  AUDIT-CORRECTIONS records the two commits that change the web player.
- 5.x IDs: `app-urls.json` types application and environment IDs only as
  strings (`application.schema.ts:279-282@3f3adba`); the UUID shape comes
  from the tenant and application schemas (`user.schema.ts:37`,
  `application.schema.ts:256`). The Agent requires UUIDs for all three, as
  A1 says.
- 4.x tenant keys are shortid-style (`player3.0/config/config.json:7`:
  `yA87eWGa`; server `publishing.helpers.ts:820` knows `dynamics365…`
  prefixes), so the 4.x tenant shape is `[A-Za-z0-9_-]{1,64}`.
- 4.x `host_permissions` also include `http://*.apty.io/*`
  (`manifests/manifest.json:11`); with D-HTTP-ONPREM = no, the Agent
  refuses plain http there unless the policy lists the origin.

- Drift between the pin and apty-dap `dc502c81`, found by
  `audit:apty-drift`, all from `a2d73e67` (§F2): five ranges in
  `flow-step.mapper.ts` and `AttachedStep.tsx` moved by 2 to 6 lines with
  the same text (W5-40, W5-48 ×2, W5-51, W5-63), now cited at `a2d73e67`
  with the old range kept as history; W5-45's fixed 5 s wait changed (the
  `a2d73e67` range already covers it); `FlowsFocusTrap.tsx` (C-18) was
  removed. No other cited line changed.
- The coverage inventory's citations were off for 36 conditions (wrong
  lines or file); the manifest holds the corrected ranges, and each
  entry's `note` says what changed.

- **Correction: the dev-mode panel does not show the player version.**
  The master prompt's C-1 (WP17) and the design name the 5.x dev-mode panel
  (`apty_player_dev_mode`) as a version source. At `3f3adba` the panel
  (`apps/player/src/main-content-script/dev-mode/DevModeSection.tsx`) shows
  the user ID, segments, true rules and the log level, and no version; the
  version lives only in `ConfigService.version()` (the Client's manifest
  version in Extension mode, `process.env.VERSION` injected). The owner's
  order (2026-11-28), built in WP2: Injected mode reads the release from
  `iframeLocalStorageURL` or the `/assets/{version}/widget` script URLs;
  Extension mode reads the installed Client's version with the optional
  `management` permission (one click by the SE, then
  `chrome.management.getAll()` matched to the extension ID of the probed
  `window-script.js`, 4.x `window.var.js`); otherwise the SE types the
  version shown on chrome://extensions (`resolve_apty_context playerVersion`).
  `player-config.json`'s `iframeLocalStorageURL` is deployment config and is
  never read in Extension mode; the locale-request timestamp and the
  configured `clientVersion` are not used either.
- 4.x Extension `config.json` carries `appUrls`, which the player matches
  before app-urls.json (`main.bootstrap.ts:276-285`); WP2's "read only
  those four keys" is extended with it (IDs, URLs and hosted hosts only).

## 6. Test changes (setup only, and one migrated assertion)

A1 refuses page-named hosts off Apty's domains and IDs of the wrong shape,
so existing fixtures that used `*.apty.example` hosts or IDs such as `t1`
were moved onto valid ones. Assertions are unchanged except where noted.

| File | Change |
|---|---|
| `browser-runtime/src/apty/replay/content-source.test.ts` | Hosts `content.apty.example` → `content.apty.ai`; the "no environment matches" input `nope` → a UUID no app lists; the two 4.x tests list their host in the policy (a 4.x host on `*.apty.ai` is not a 4.x Apty domain); the body-limit constant renamed to bytes. **Migrated:** "a page-named public IP literal (`172.32.0.1`) resolves" now asserts `host_not_allowed`, because no IP literal is an Apty content host (A1) |
| `browser-runtime/src/apty/replay/catalogue.test.ts` | IDs `t1`/`a1`/`e1` → UUIDs (the expected paths built from them) |
| `browser-runtime/src/apty/replay/case-replay.test.ts`, `src/tools/apty-content.test.ts`, `src/apty/apty-cdn-source.test.ts` | Hosts onto `*.apty.ai`; IDs onto UUIDs |
| `browser-runtime/src/apty/diagnosis/dapty-evidence.test.ts` | Host `client.apty.example` → `client.apty.ai`; the "no host in the Strict bundle" list follows the rename, so the assertion still checks the host |
| `tooling/e2e/replay-source.e2e.test.mjs`, `dapty-cdn.e2e.test.mjs` | Run on the E2E policy build with `aptyContentOrigins` = the fake loopback content host |
| `browser-runtime/src/apty/diagnosis/widget-not-visible.test.ts` (3 tests), `apps/browser-extension/src/components/investigation/check-result-card.test.tsx` (1 test) | These tests change only the application-level widget audience, which decides only for players before 5.2.4; their setup now gives the player release `5.2.3`. Assertions unchanged |
| `browser-runtime/src/apty/diagnosis/fixtures/content-5x/app-data.json` | Each environment gets the `widgetDisplayConfig` Apty's migration copied from the application-level setting (AUDIT-CORRECTIONS B6), so every existing 5.x test and E2E sees the same audience under both rules |
| `browser-runtime/src/apty/replay/content-source.test.ts` ("asks for a 4.x file the way player3.0 does") | **Migrated (WP2):** the `flow.json` URL assertion is unchanged, but it now finds the `flow.json` request instead of taking the first one: like the player, the Agent first asks for the two 4.x content-config files |
| `content-source.test.ts`, `apty-cdn-source.test.ts`, `dapty-evidence.test.ts` | Import the probe types from `probes/tab-page` (moved there from `apty-cdn-source`) |
| `tooling/e2e/get-evidence.e2e.test.mjs` | Same, for the fake 5.x Client's content URL (`http://127.0.0.1:1`). Without it the Ask-for-evidence card no longer learns "5.x" from a CDN read and offers the 4.x HAR; that card should take the version from the page probe instead (WP2 probes give it), noted for WP2 |


WP2 follow-up (owner decision on tenant RegExps, 2026-11-28; these were
the Agent's own WP2 tests of the rule the decision replaced):

| File | Change |
|---|---|
| `replay/content-source.test.ts` | Runs with a real Node worker. **Replaced:** "asks for the IDs when regExpUrl is on" now asserts the match, the invalid pattern and the timeout; "page patterns are wildcards only" now asserts the page's list runs as RegExps with the tenant's flag; the self-hosted case with the hosted flag on now resolves environment 2, as the player does. "Never echoes a pattern from the page" is unchanged |

Security review fixes: `widget-not-visible.test.ts`, `widget-not-visible-4x.test.ts`, `cards-4x.test.ts` and `url-patterns.test.ts` give the checks the regex worker's outcomes for the page, as the responder now adds them before a check (`withTestRegex`, worked out with the worker's own answer function). Assertions unchanged.

WP5:

| File | Change |
|---|---|
| `fixtures/content-5x/rule.json` | The rules' conditions read `source: "localStorage"`; they read `"storage"`, which is not a 5.x source, so the player's `RuleNodeSchema` would drop every one (now mirrored by WP4's rule check) |
| `agent-core/src/apty/schema-mirror/index.test.ts` (own WP4 test) | Its rule definition is now a real rule; a case for a definition the player cannot read is added |
| `tooling/e2e/visibility-check.e2e.test.mjs` ("a covered page") | **Migrated (WP5: segment rows from "?" to evaluated):** the page sets neither `localStorage.role` nor `.tenure`, so the widget's segments are decided as not matching and the card finds a cause, instead of "Needs a check in the browser" and "shown only to: Sales team, New hires"; the environment assertion is unchanged |

WP4 (fixtures completed to the shapes the player reads; assertions unchanged):

| File | Change |
|---|---|
| `fixtures/content-5x/rule.json` | Each rule gets `ruleContextPool: {elementPool: {}}`, which every published rule carries (`RuleWithContextPoolResponseSchema`); without it the player drops them all |
| `fixtures/content-5x/app-data.json` | The fields `ApplicationResponseSchema` requires (`logoUrl`, `crossOriginURLs`, `extensionManifestURLs`, `processGroups`, `baselineJourneys`, `defaultThemeId`, and each environment's `urls`); without them the player reads the file as empty |
| `fixtures/content-5x/workflow-0c…02.json` | Now the player's shape, a list of complete steps (`WorkflowStepResponseSchema`), instead of a list of `{sourceId, steps}`; the element check reads both shapes (it read only the wrapper, so a real step file gave no steps) |
| `tooling/e2e/visibility-check.e2e.test.mjs` ("scans every workflow") | **Migrated under D-TESTS** (the approved assertion at `:215-224`): "2 of 9 have a blocker in the files" is now "3 of 9", because the player also drops "Update an account" for its empty feedback message; the scan row's "Dropped by the player" blocker is asserted too |
| `fixtures/content-5x/workflow.json` | Unchanged: "Update an account"'s empty feedback message is intended (CNV-05) and is also a whole-item drop (SCH-01), which the new test asserts after CNV-05 |

WP3 (the Client is off unless the policy says `optional`):

| File | Change |
|---|---|
| `browser-runtime`: `client-network-calls`, `diagnosis/loader`, `diagnosis/log-loader`, `extension-network-inspector`, `service-worker-diagnostics`, `wp1-acceptance`, `tools/client-url-privacy`, `tools/extension-network`, `tools/model-layer-url-privacy`, `tools/network-visibility-model-layer`, `tools/timeline-body-privacy`, `tools/too-large-to-redact` tests | They test the Client's record: each sets the policy `aptyClientRecord: "optional"` at module level. Assertions unchanged |
| `diagnosis/responder.test.ts`, `diagnosis/dapty-responder.test.ts`, `widget-reference-contract.test.ts`, `apps/…/apty-client-panel.test.tsx` | The same policy, in the Chrome stub's managed storage (the last resets modules) |
| `diagnosis/apty-files.test.ts`, `services/preflight.test.ts`, `connections/first-run.test.ts` (the Client row test) | The same policy for the Client-path tests; the first-run Client test uses a fact set with it. Assertions unchanged |
| `tools/file-fetch-responder.test.ts` ("names a missing Client") | The same policy for that test |
| `apty-cdn-source.test.ts` | The source now runs on a real replay source over the same fake host; the replay's content-config reads (for `?timestamp=`) are answered by the helper and kept out of `requested`, so the exact request lists are unchanged. `workflow.json`'s fixture gets `id`/`sourceId` (the replay's schema). The oversized body uses the replay's byte limit. The `activeIds` test is removed with `activeIds` (the replay matches the page now). **Replaced (own WP2 test):** "reads nothing for a 4.x player" now asserts the 4.x files are read through the replay, as WP3 moves this path onto it |
| `dapty-evidence.test.ts` | Its CDN reader builds a replay source over the same fake host |
| `ui/…/apty-cdn-card.test.tsx`, `ui/…/settings/index.test.tsx` | Find the switch by its new label ("Read Apty's published files for the page"), the reword WP3 asks for |
| `tooling/e2e`: `a11y-suite`, `apty-client`, `card-to-check`, `lookup`, `preflight`, `visibility-check`, `client-test-recorder`, `dapty-capture`, `dapty-check` | Launch on the E2E policy build with `aptyClientRecord: "optional"` (`launchWithClientRecord`). Assertions unchanged, so the D-TESTS migration of `visibility-check` "Could not reach the Apty Client: No Apty Client extension ID is saved." was not needed for WP3 |
| `tooling/e2e/{dapty-cdn,intake,live-checklist,replay-source,rule-eval}.e2e.test.mjs` and `browser-runtime` `case-replay.test.ts` (WP8) | The fake content host also serves the application's `application-locales.json` (one enabled language), as every published application has: without it the player stops, and WP8's Load group says so. Assertions unchanged |
| `browser-runtime` `content-not-visible.test.ts` CNV-05 (owner D-TESTS, 2026-11-29) | **Changed rule, approved:** CNV-05 mirrors the player's English fallback: a language drops the workflow only when its own and the English success or feedback message are both blank (`locale-fallback.ts:15-31`, `workflow.mapper.ts:29-40`, `cdn.service.ts:396-406`). With S-AUTO it is an info row, not a cause: only the widget list, launchers and checklists check these messages (AUDIT-CORRECTIONS D2). The existing CNV-05 tests (English-only workflows) keep their assertions; two tests are added (a blank "fr" with an English message is no cause; both blank names "en, fr"; S-AUTO gives the info row) |
| `browser-runtime` `step-play-5x.test.ts` (WP8 part 5, changed in part 7) | The expected row lists gain the screen-token row (ST5-08) that part 7 adds for W5-43; the other rows and their order are unchanged |
| `browser-runtime` `steps-5x.test.ts` "leaves the start to the page…" (WP8 part 1, changed in part 4) | Its entry point gets an `entryPointRuleId` (not decided on the page): with none, the player treats the rule as passing (W5-40), which part 4 now mirrors. The assertion (the start is left to the page) is unchanged |
| `browser-runtime` `responder.test.ts` "streams the context row…" (WP7, changed in WP8) | Its stub `filesOf` reads its two files on the first call only: the content check now loads a second time (WP8's Load files). The expected rows are unchanged |
| `tooling/e2e/ui.e2e.test.mjs` (WP3, found in WP6's full run) | Launches with `aptyClientRecord: "optional"` (`launchWithClientRecord`): its Connections tests read the Client's status. Assertions unchanged |
| `tooling/e2e/preflight.e2e.test.mjs` ("is all green") | **Migrated:** the checks run first with no policy, as K22 asks, where the Apty Client row is now "info: Not used" (was "pass") and the C5 `check-files` row is absent (it checks the URLs the Client reported); then with `aptyClientRecord: "optional"`, where the working Client and `check-files` pass as before. Every other expectation is unchanged |
| `tooling/e2e/get-evidence.e2e.test.mjs` | Unchanged; it passes because unread evidence now keeps the version the page shows (`pageVersion`), which WP2's review asked for |
| `tooling/e2e/first-run.e2e.test.mjs` | **Migrated (WP3 "remove the Apty Client ID to-do"):** the fresh profile shows the "Apty on this page" information row ("No Apty on this page: the Agent will ask for IDs when needed") and no Client row, instead of a Client to-do; once the packs and no-key mode are set every row is ready, so the test checks the card stays away, instead of the Client row still being a to-do |
| `tooling/e2e/dapty-cdn.e2e.test.mjs` | The browser with the answering-but-empty Client gets `aptyClientRecord: "optional"`; the fake Client logs the messages it receives. New assertions: with the policy absent the Client receives nothing; with `optional` it is asked before the CDN is read. The fake CDN also serves the tenant's `content-config.json` (every tenant publishes it; the replay reads it for `?timestamp=`, and its 404 showed as a console error). **Migrated:** with Settings' content switch off, the card now says reading Apty's published files is turned off, instead of "No Apty Client extension ID is saved": with the record off the Agent never reads a Client ID (WP3 "never reads `clientExtensionId`"). **Migrated:** the bundle's `clientPing` is `record-off`, not `silent`: with the policy absent the Client is never pinged (WP3 "never pings or messages the Client") |
| `tooling/e2e/{dapty-cdn,intake,live-checklist,replay-source,rule-eval}.e2e.test.mjs` and `browser-runtime` `case-replay.test.ts` (root catalogue) | The fake content host also serves `/locales/en.json`, the default language's player strings, as a published application has: without it the player stops, and LD5-03 now says so. Assertions unchanged |
| `browser-runtime` `list-5x.test.ts` (A's WP8 part 6) | **Migrated to the player:** `"<p> </p>"` is a value (the player's `hasValue` only trims); a whitespace-only case is added |
| `browser-runtime` `answer/runner.test.ts` (WP12 part 1) | Slots name `kbToModel` and the runner takes `promptFor(slot)`; assertions unchanged |
| `browser-runtime` `ask-dapty/client.test.ts` (session A, flaky fix) | "stops when the case is closed" aborts once the stalled stream is open and after a forced garbage collection (was: a 50 ms timer); "ends a stream that goes quiet as a timeout" forces the same collection. Assertions unchanged |

Phase 1 completion (A-2, the owner's title rule):

| File | Change |
|---|---|
| `agent-core/src/apty/rules/rules.test.ts` ("says the last activity time and a custom script are not readable") | **Setup only (A-3):** its custom script was `return true`, which A-3 now decides by reading it; the fixture is now `return window.isAdmin`, still undecided. The assertion (the reason names a custom script) is unchanged |
| `tooling/e2e/ask-dapty.e2e.test.mjs` ("gives identical rows, causes, case issues and content requests in all five runs") | **Setup only (A-7):** the check part of the card is compared with Ask Dapty's sections removed (its row, guidance and the KB cards); the new "KB cards unavailable" row belongs to the KB cards, which depend on Ask Dapty's outcome by design, so it is removed with them. Assertions unchanged; a new test asserts that row in the four runs with the gate open and not in the KB-answer run |
| `agent-core/src/config/org-policy.test.ts` ("is read from an active policy only") | **Migrated (D-KB-DEFAULT, A-9):** with no policy `askDaptyPolicy` is the built-in KB (`BUILT_IN_ASK_DAPTY`), not `null`. The invalid-policy case still expects `null` |
| `browser-runtime/src/apty/diagnosis/responder.test.ts` (the managed-storage stub; "streams the context row…") | **Setup (D-KB-DEFAULT, A-9):** the stub policy sets `askDapty: { enabled: false }` so no unit test reaches the built-in host (checked: none does). **Migrated:** the row that read "not set up (no KB tenant)" now reads "Ask Dapty: turned off by your organization's policy" |
| `apps/browser-extension/src/entrypoints/options/apty-sections.test.tsx` (Ask Dapty status) | **Migrated (D-KB-DEFAULT, A-9):** no policy reads "Ask Dapty: built-in KB" (was "not set (no KB tenant); no call is made."); a set policy reads "Ask Dapty: set by policy" (was "KB tenant set"). A new test covers "off" |
| `tooling/e2e/ask-dapty.e2e.test.mjs` ("makes no call…") and `tooling/e2e/harness.mjs` | **Setup (D-KB-DEFAULT, A-9):** the "Ask Dapty unset" run now sets an explicit policy `askDapty: { enabled: false }`, and its row reads "Ask Dapty: turned off by your organization's policy" (was "not set up (no KB tenant)"); it also asserts the built-in host got nothing. Every browser answers `https://api.app.apty.ai` with a give-up through `context.route`, so no E2E reaches the real ai-service. New test: no `askDapty` in the policy asks the built-in KB once with the built-in tenant, application and environment |
| `browser-runtime/src/apty/diagnosis/apty-files.test.ts` ("another application's list", added in A-10) | **Setup (A-10b):** the second application's list is read the way the run context's last files were, so the pinned test now reads the case's files first. The A-10 test "is undefined with no pinned case, or when the file is not read" became two: "reads nothing when the files came from the Client's record, or none were read" and "is undefined when the file is not read". The fake CDN source gets `fetchForApplication`. A new test covers the unpinned CDN case |
| `browser-runtime/src/apty/diagnosis/router.test.ts` (A-1 "%s from: %s") | **Migrated (A-1b, the owner's request):** "not playing", "not starting", "won't play" and "not opening" now run S-LAUNCH and S-AUTO (was S-LAUNCH alone). The test is split: the ambiguous phrases expect both symptoms; "doesn't open when I click", "won't open", "click does nothing", "nothing happens" and an ambiguous phrase with the launch named ("…when I click it", "…from the widget") expect S-LAUNCH without S-AUTO |
| `browser-runtime/src/apty/diagnosis/flow-4x.test.ts` ("F4-31 / F4-32 / F4-71: CSS and XPath steps are decided by the page probe") | **Migrated (AUDIT-CORRECTIONS D6.3, binding; restated by the owner for A-5 4.x):** a CSS step the page's `querySelector` finds is `unknown` (was `pass`), and a covered CSS step is an `unknown` F4-71 with a candidate cause (was `fail`), because the player selects CSS with extension-core. The XPath step stays decided (`fail` when absent); a new case keeps a covered XPath step's F4-71 `fail` |
| `browser-runtime/src/apty/replay/content-source.test.ts` ("counts bytes across the case and stops past the per-case cap") | **Migrated (D-2, the owner's "a named failure for each" limit):** past 25 MB the failure is `case_too_large` (was `too_large`, which now names only the 5 MB file cap) |
| `browser-runtime/src/apty/diagnosis/responder.test.ts` ("shows the guidance to the SE and keeps it out of the transcript") | **Extended (D-2, the owner's "closing the case cancels … Ask Dapty's stream"):** `askDaptyOf` is now called with a third argument, the case's signal; the test expects it and checks that forgetting the case aborts it. The other expectations are unchanged |
| `browser-runtime/src/case/case-recorder.test.ts` ("fills every field it can from a check and a KB answer…") | **Migrated (AUDIT-CORRECTIONS A13, binding: strip values before the case record is written):** the record no longer holds `environment: "Production"`; the test now asserts it is absent and that the stored record does not contain it |
| `browser-runtime/src/apty/diagnosis/block-b-coverage.test.ts` (added in Block B) | **Setup (B-1):** the sources it searches for a rule ID now include `agent-core/src/apty/scripts`, where the Scripts group's rule IDs (`SCR-06`, `SCR-14`) are emitted. The assertions are unchanged |
| `browser-runtime/src/apty/scripts/scripts-group.test.ts` (B-1's SCR-14/5x test) | **Rename only (B-2a):** the group it tests, `augmentationScripts5x`, is now `applicationScripts5x` (id `application-scripts-5x`), because it also holds APPLICATION_LOAD scripts (SCR-07/5x). The expected files and rows are unchanged. `block-b-coverage.test.ts` gained the six B-2a conditions (entries added) |
| `tooling/e2e/visibility-check.e2e.test.mjs` ("reads a workflow's steps from its own file…") | **Migrated (A-2):** "workflow 'Take a tour' step 3 fails" is an S-STEP case, so the card is titled "Why “Take a tour” may be stuck or end early" instead of "Why Apty may not find the element of “Take a tour”". The rows and the step assertion are unchanged |
| `tooling/scripts/smoke-real-tenant.test.mjs` ("refuses a non-https host, a host with a path, a bad ID, and 5.x IDs for 4.x"; was "…and does not run 4.x") | **Migrated (D-1, binding: "the 4.x smoke-test mode"):** `smoke({ version: "4.x" })` with 5.x-shaped IDs now rejects with "--app is not a 4.x ID" (was `run: false`, because 4.x was not built). The other three refusals are unchanged |
| `browser-runtime/src/apty/diagnosis/step-play-5x.test.ts` ("adds the frames and a split decided on the page, and always the element conditions"; was "…and always the unmeasured element conditions") | **Migrated (Block C, owner's 2026-12-03 answers to Questions 3 and 4):** the input element's frame path is `iframesPath`, the field the player maps (was `iframePath`, which the player never reads), and the expected ST5-07 status is `pass` (was `unknown`): the score is decided ✓ for a published step. The other rows and their order are unchanged |
| `browser-runtime/src/apty/diagnosis/step-play-5x.test.ts` ("decides the screen token without running the customer's function") | **Setup (Block C, Question 4):** the input element is `{ identificationType: "ELEMENT_PICKER", screenToken }`, the shape the player maps (was `{ selection: { screenToken } }`, or `{ selection: {} }` without one). The expected results are unchanged |

## 7. Partial, and why

- WNV-07 has no source for the player's release yet (`playerRelease` on the
  evidence is filled by WP17 C-1). Until then it decides only where the
  per-environment and application-level rules agree, and otherwise leaves
  the audience open naming both.

- A2's per-case `AbortSignal` reaches `fetchFile` (case close, conversation
  delete, an optional caller signal) and, since WP14 (`2d4ef33`), Ask
  Dapty's stream (`caseSignal`); closing a case through its menu forgets
  it. Page reads through `chrome.scripting.executeScript` cannot be
  aborted; each is short and bounded.

- The 4.x local-midnight stamp is checked only in the container's zone
  (UTC): setting `TZ` inside vitest's worker threads does not change it.
- Tenant and page RegExps run in the regex worker, which exists only in
  extension pages (the side panel, where checks run). A check reached from
  the service worker alone (the MCP bridge) gets "unavailable" for a regex
  and asks for the IDs, as on a timeout.

- WP4 mirrors the fields the player's schemas reject on, not every inner
  shape (a step's element, CTAs and screenshot, app-data's `config`, a
  rule's grammar, which is WP5's): a fault there is not named. Tooltip,
  launcher, validation, announcement, checklist and knowledge files are
  later work packages. The 4.x faults are marked on the files; their rows
  come with the 4.x check groups (WP9).

- WP5: the 4.x segment evaluator (relations, absent keys, code-running
  keys, OR of ANDs) is built and tested, but its rows come with the 4.x
  check groups (WP9), which build the 4.x metadata. Element conditions are
  "?" in the content and widget checks: the selector check decides
  elements, and wiring its probe into the rule pass is left for WP8.
  `userActivity` needs the user's ID from the intake (WP6).
  `window` values are read in the page's main world without calling
  functions, getters or a page `toString`, but a page Proxy can still see
  the reads; only the keys the rules name are read.

- WP6: the dev-mode User ID read (C-16) is WP17's; until then the intake
  takes the user's ID from where `app-data.json`'s
  `userIdentificationConfig` says the page holds it, and asks the SE (with
  the copy step) when the player keeps its own Apty ID. For 4.x the page
  user is left unknown, so it is not asked, until the 4.x user-history group
  (WP9, WP10). A7's "Is this page logged in as the affected user?" comes
  with the user-history rows that it labels. The pinned user ID is kept for
  the case; the `users/{id}.json` rows that read it are WP10's. A bare
  how-to still goes to the KB and the model: Ask Dapty answering it is
  WP11's. The card lists the union of the symptoms' groups; the check run
  is still the first route's pack until WP7's checklist runs groups. Item
  resolution is the existing one (exact name, then ID, then part of the
  name); "several matches, one question" exists for lookups (K28) and comes
  to the content check with WP8. The 5.x player release (C-1) is not a card
  field: it is asked through `resolve_apty_context` when the widget check
  needs it, until WP17's dev-mode read.

- WP7: rows stream for the case's context and for each content file the
  Agent reads through the replay. A check that reads the Apty Client's
  record or the page's capture (the legacy paths) shows no file rows, only
  its result. The rows for each group's decisions (segments, rules,
  auto-trigger, steps, user history) are added as WP8–WP10 build those
  groups; the timing budgets were measured on the content check. The
  responder context's `signal` (B1) is not added: the case's
  `AbortSignal` already reaches every fetch (A2).

- WP9 (4.x): rows that depend on the page (base tag, OneX, locale, the
  trigger history, the saved run, each step's element, segment metadata)
  are "?" until the case run (WP10) reads those facts; WP9 decides them
  from `PageFacts4x` when given. Rule truth, element selection and jQuery
  elements, frame activity and the step's frame are "?" with their inputs
  (D6.7, O-3). `ELEMENT_EXISTS` step conditions are "?"; `QUERY_MATCHES`
  is decided only when the parameter is absent (its regex is tested
  against the parameter, not the page URL, so the regex worker's page
  outcomes do not apply). Workday's tenant language (G4-04 step 3) is not
  read. Launchers, announcement CTAs and smart canvas (F4-26, F4-76's
  launcher part) are info rows until their files are in scope. Card links
  for LD4/FL4/AT4/FR4 fall back to the existing 4.x cards (`card4x`).

- Block C: the constant screen-token decision (ST5-08, SEL-14, A-3) is
  built and unit-tested but not reached in the browser: the loader's
  redaction blanks `screenToken` and `screenTokenFunction` in every mode
  (see §3 "Block C"), so those rows stay "?" there. Keeping those two keys
  for the local check (never for the model) is an owner decision. Until
  the owner approves the SCR-15 fix, SCR-15/5x reports any redacted
  screen-token function as not parsing.

- D-1 part 1 (WP13): no rule is demoted yet, because no pilot marks
  exist. A rule is demoted only when the owner runs
  `tooling/scripts/rule-registry.mjs` on the SEs' exported precision CSVs
  and commits the result; nothing demotes a rule on its own. Marks stay
  on each SE's device until exported. The resolution export counts every
  case a check ran for, open ones included (`resolved` counts the cases
  closed as resolved). The mark is offered on case issues and on
  `cause_found` causes only. "?" rows and KB answers keep the existing
  case-level "Was the finding right?".

- Block E (§9): five conditions whose inferred part is reported as ✗
  rather than as the candidate §5.1 asks for: D-03 (SCR-09/4x), D-18,
  D-22, SCR-03/5x and SCR-14/4x. Making them candidates changes
  statuses that existing tests assert, so it waits for the owner
  (Question 5).

- Root files (B2) are read from the content CDN and a pinned case only; a
  Client record or a capture has no root calls, so from those LD5-03 does
  not check the strings file and a theme outside `theme.json` stays "?".

## 8. Not run

- **Real tenant:**
  - 5.x was run in part on 2026-11-30 (A-8, `docs/development/se-flow-real-tenant.md`). The root, application and environment files read `ok` with no credentials. The item file and the timestamp checks still need a tenant with published workflows.
  - 4.x was not run: no 4.x tenant was given. The 4.x mode (D-1 part 2) is tested against a fake host only.
- **Ask Dapty KB:** the built-in KB (A-9) is the default, but no E2E or unit test reaches the real ai-service. Every E2E browser answers `https://api.app.apty.ai/**` with a give-up.
- **Real models:** none. Model A (OpenAI shape) and Model B (Anthropic shape) are fakes in every E2E.
- **Rule precision:** the registry is empty. No pilot marks exist, so `rule-registry.mjs` has not been run on real CSVs.
- **A hand test of this head by the owner:** it needs a person, a browser and a real tenant. The build, load and policy steps are in "Testing by hand" (§2). The last hand test was the one that produced Block A.

## 9. Every §5.1 condition and its rule (Block E)

`PHASE-1-WORKFLOWS.md` §5.1 lists 227 names. With aliases folded together they are 217 conditions in `docs/development/coverage-manifest.json` (`phases["1"]`; the manifest's 218th entry, SCR-14/5x, is a Block B addition outside the list), and `npm run audit:apty-coverage` checks that list. None is missing. Every condition has at least one rule ID. 8 are partial, with the reason in the last column. "Inferred" rows follow §5.1: they are a candidate or "?", and never appear under "Issues found", except the five that Question 5 names. The table is generated from the manifest, in §5.1's order.

| Condition | Version | Rule IDs | Manifest status | Partial, or a note |
|---|---|---|---|---|
| W5-01 | 5.x | LD5-W5-01 | inferred | Inferred: a candidate or ?, never under Issues found |
| W5-02 | 5.x | LD5-W5-02 | verified | — |
| W5-03 | 5.x | WNV-02, WNV-03, CTX5-W5-03, CTX5-IDS | verified | — |
| W5-04 | 5.x | SCH-02 | verified | — |
| W5-05 | 5.x | SCH-02, LD5-01 | verified | — |
| W5-06 / G5-05 | 5.x | LD5-W5-06 | verified | — |
| W5-07 / G5-12 | 5.x | LD5-03 | verified | — |
| W5-08 | 5.x | WNV-07 | verified | — |
| W5-09 | 5.x | WNV-06, WNV-07 | verified | — |
| W5-10 | 5.x | WNV-W5-10 | verified | — |
| W5-11 | 5.x | WNV-06 | verified | — |
| G5-06 | 5.x | LD5-02 | verified | — |
| G5-10 | 5.x | LI5-G5-10 | verified | — |
| G5-11 | 5.x | LI5-G5-11 | verified | — |
| P5-01 | 5.x | LI5-P5-01 | verified | — |
| W5-15 / G5-19 | 5.x | SCH-01, SCH-03, SCH-04 | verified | — |
| W5-16 | 5.x | CNV-13, LI5-01 | verified | — |
| W5-17 | 5.x | CNV-05 | corrected | — |
| W5-18 | 5.x | CNV-05 | corrected | — |
| W5-19 | 5.x | CNV-03 | verified | — |
| W5-20 / G5-17 | 5.x | CNV-09, WNV-06 | verified | — |
| W5-21 / G5-16 | 5.x | LI5-W5-21 | verified | — |
| W5-22 / G5-15 | 5.x | CNV-12 | verified | — |
| W5-24 | 5.x | LI5-W5-24 | verified | — |
| W5-26 | 5.x | AT5-01 | verified | — |
| W5-27 | 5.x | AT5-02 | verified | — |
| W5-28 | 5.x | AT5-02 | verified | — |
| W5-29 | 5.x | AT5-03 | corrected | — |
| W5-30 | 5.x | AT5-04 | verified | — |
| W5-31 | 5.x | AT5-05 | verified | — |
| W5-33 | 5.x | AT5-W5-33 | verified | — |
| W5-34 | 5.x | LC5-W5-34 | verified | — |
| W5-35 | 5.x | LC5-03 | verified | — |
| W5-36 | 5.x | LC5-04 | verified | — |
| W5-37 | 5.x | LC5-04 | verified | — |
| W5-38 | 5.x | LC5-02 | verified | — |
| W5-40 | 5.x | LC5-01 | corrected | — |
| W5-41 | 5.x | SCH-02 | verified | — |
| W5-43 | 5.x | ST5-07, ST5-08 | corrected | **Partial:** ST5-07 ✓. ST5-08's constant screen-token decision is unit-tested but not reached in the browser, because the loader redacts `screenToken` and the token function in every mode (§3 Block C, Question 2) |
| W5-44 | 5.x | ST5-05 | verified | — |
| W5-45 | 5.x | ST5-03 | corrected | — |
| W5-46 | 5.x | ST5-03 | corrected | — |
| W5-48 | 5.x | ST5-W5-48 | corrected | — |
| W5-49 | 5.x | ST5-04 | corrected | — |
| W5-50 | 5.x | ST5-01 | verified | — |
| W5-51 | 5.x | ST5-06 | corrected | — |
| W5-53 | 5.x | ST5-W5-53 | verified | — |
| W5-54 | 5.x | ST5-W5-54 | verified | — |
| W5-56 | 5.x | ST5-W5-56 | verified | — |
| W5-57 | 5.x | ST5-W5-57 | corrected | — |
| W5-59 | 5.x | UH5-W5-59 | verified | — |
| W5-60 / W5-61 | 5.x | UH5-W5-60 | verified | — |
| G5-22 | 5.x | UH5-G5-22 | verified | — |
| W5-62 | 5.x | UH5-W5-62 | verified | — |
| W5-63 | 5.x | ST5-W5-63 | corrected | — |
| W5-64 | 5.x | ST5-W5-64 | corrected | — |
| W5-65 | 5.x | AT5-W5-65 | verified | — |
| W5-66 | 5.x | ST5-10 | verified | — |
| W5-67 | 5.x | ST5-09 | verified | — |
| W5-68 | 5.x | UH5-W5-68 | verified | — |
| W5-69 | 5.x | AT5-W5-69 | verified | — |
| W5-70 | 5.x | AT5-W5-70 | inferred | Inferred: a candidate or ?, never under Issues found |
| W5-71 | 5.x | AT5-W5-71 | verified | — |
| W5-72 / C5-02 / C5-03 | 5.x | LC5-W5-72 | corrected | — |
| W5-73 | 5.x | ST5-W5-73 | verified | — |
| W5-74 | 5.x | LC5-02 | verified | — |
| W5-75 | 5.x | LC5-W5-75 | inferred | Inferred: a candidate or ?, never under Issues found |
| W5-76 | 5.x | ST5-W5-76 | inferred | Inferred: a candidate or ?, never under Issues found |
| W5-77 | 5.x | LD5-W5-77 | verified | — |
| K5-07 | 5.x | LI5-02 | corrected | — |
| SCR-01/5x | 5.x | SCR-01 | verified | — |
| SCR-02/5x | 5.x | SCR-02 | verified | — |
| SCR-03/5x | 5.x | SCR-03 | inferred | **Partial:** The sync wrapper is verified. The effect of a returned Promise is inferred, but SCR-03 reports it as ✗; the scripts group's INFERRED set holds only SCR-06/4x and SCR-14/5x. Waits for the owner (Question 5) |
| SCR-04/5x | 5.x | SCR-04 | verified | — |
| SCR-05/5x | 5.x | SCR-05 | verified | — |
| SCR-06/5x | 5.x | SCR-06 | verified | — |
| SCR-07/5x | 5.x | SCR-07 | verified | — |
| SCR-08/5x | 5.x | SCR-08 | inferred | Inferred: a candidate or ?, never under Issues found |
| SCR-09/5x | 5.x | SCR-09 | verified | — |
| SCR-10/5x | 5.x | SCR-10 | verified | — |
| SCR-15/5x | 5.x | SCR-15 | verified | — |
| SCR-19/5x | 5.x | LD5-C-1 | verified | — |
| SCR-22/5x | 5.x | SCR-22 | verified | — |
| C-1 | 5.x | LD5-C-1 | verified | — |
| C-2 | 5.x | UH5-C-2 | verified | — |
| C-3 / C-12 | 5.x | UH5-C-3 | verified | — |
| C-4 | 5.x | UH5-C-4 | verified | — |
| C-5 | 5.x | LD5-C-5 | verified | — |
| C-6 | 5.x | UH5-C-6 | verified | — |
| C-7 | 5.x | LD5-C-7 | verified | — |
| C-8 | 5.x | LD5-C-8 | inferred | Inferred: a candidate or ?, never under Issues found |
| C-9 / CS-3090 | 5.x | LD5-C-9 | corrected | — |
| C-10 | 5.x | LD5-W5-06 | verified | — |
| C-14 | 5.x | LC5-C-14, LC5-02 | verified | — |
| C-15 | 5.x | LC5-02 | verified | — |
| C-16 / O-5 | 5.x | UH5-C-2 | verified | — |
| C-17 | 5.x | LD5-W5-02 | inferred | Inferred: a candidate or ?, never under Issues found |
| C-18 | 5.x | ST5-C-18 | verified | — |
| P4-01 | 4.x | LD4-P4-01 | verified | — |
| P4-02 | 4.x | LD4-P4-02 | verified | — |
| P4-04 | 4.x | LD4-P4-04 | verified | — |
| P4-05 | 4.x | LD4-P4-05 | verified | — |
| P4-06 | 4.x | LD4-P4-06, CTX4-P4-06, CTX4-IDS | verified | — |
| P4-07 | 4.x | W4X-02, W4X-03 | corrected | — |
| P4-08 | 4.x | W4X-04 | verified | — |
| P4-10 | 4.x | LD4-P4-10 | verified | — |
| P4-11 | 4.x | LD4-P4-11 | verified | — |
| P4-12 | 4.x | W4X-06 | verified | — |
| P4-13 | 4.x | LD4-P4-13 | verified | — |
| P4-14 | 4.x | LD4-P4-14 | verified | — |
| P4-15 / G4-02 | 4.x | W4X-05 | verified | — |
| P4-16 | 4.x | LD4-F4-65 | verified | — |
| P4-17 | 4.x | LD4-P4-17 | verified | — |
| P4-18 | 4.x | LD4-P4-18 | verified | — |
| G4-01 | 4.x | LD4-G4-01 | verified | — |
| G4-04 | 4.x | LD4-G4-04 | verified | — |
| F4-01 | 4.x | FL4-F4-01 | verified | — |
| F4-02 | 4.x | FL4-F4-02 | verified | — |
| F4-03 | 4.x | FL4-F4-03 | verified | — |
| F4-04 | 4.x | FL4-F4-04 | verified | — |
| F4-05 | 4.x | FL4-F4-05 | verified | — |
| F4-06 | 4.x | FL4-F4-06 | verified | — |
| F4-07 | 4.x | LD4-G4-01 | verified | — |
| F4-08 | 4.x | FL4-F4-08 | corrected | — |
| F4-20 | 4.x | AT4-F4-20 | verified | — |
| F4-21 | 4.x | AT4-F4-21 | corrected | — |
| F4-22 | 4.x | AT4-F4-70 | verified | — |
| F4-23 | 4.x | FL4-F4-23 | corrected | — |
| F4-26 | 4.x | FL4-F4-26 | corrected | — |
| F4-27 | 4.x | FL4-F4-27 | corrected | — |
| F4-29 | 4.x | FL4-F4-29 | verified | — |
| F4-30 | 4.x | FL4-F4-30 | verified | — |
| F4-31 | 4.x | FL4-F4-31 | verified | — |
| F4-32 | 4.x | FL4-F4-32 | corrected | — |
| F4-34 | 4.x | FL4-F4-34 | verified | — |
| F4-37 | 4.x | FL4-F4-37 | corrected | — |
| F4-38 | 4.x | FL4-F4-38 | verified | — |
| F4-41 | 4.x | FL4-F4-84 | inferred | Inferred: a candidate or ?, never under Issues found |
| F4-45 | 4.x | FL4-F4-82 | corrected | — |
| F4-46 | 4.x | FL4-F4-46 | corrected | — |
| F4-63 | 4.x | AT4-F4-63 | verified | — |
| R4-01 | 4.x | FR4-R4-01 | verified | — |
| R4-02 | 4.x | FR4-R4-02 | verified | — |
| F4-64 | 4.x | LD4-F4-64 | verified | — |
| F4-65 | 4.x | LD4-F4-65 | verified | — |
| F4-66 | 4.x | AT4-F4-66 | verified | — |
| F4-67 | 4.x | AT4-F4-67 | verified | — |
| F4-68 | 4.x | AT4-F4-68 | verified | — |
| F4-69 | 4.x | AT4-F4-69 | verified | — |
| F4-70 | 4.x | AT4-F4-70 | verified | — |
| F4-71 | 4.x | FL4-F4-71 | corrected | — |
| F4-72 | 4.x | FL4-F4-72 | verified | — |
| F4-73 | 4.x | FL4-F4-73 | verified | — |
| F4-74 | 4.x | FL4-F4-74 | verified | — |
| F4-75 | 4.x | FL4-F4-75 | inferred | Inferred: a candidate or ?, never under Issues found |
| F4-76 | 4.x | FL4-F4-76 | verified | — |
| F4-77 | 4.x | FL4-F4-77 | verified | — |
| F4-78 | 4.x | FL4-F4-78 | verified | — |
| F4-79 | 4.x | FL4-F4-79 | verified | — |
| F4-80 | 4.x | LD4-F4-80, W4X-03 | verified | — |
| F4-81 | 4.x | LD4-F4-81 | inferred | Inferred: the injected-mode throw is a candidate; Extension mode ✗ follows from the code |
| F4-82 | 4.x | FL4-F4-82 | verified | — |
| F4-83 | 4.x | FL4-F4-83 | inferred | Inferred: a candidate or ?, never under Issues found |
| F4-84 | 4.x | FL4-F4-84 | verified | — |
| F4-85 | 4.x | FL4-F4-85 | verified | — |
| SCR-01/4x | 4.x | SCR-01 | verified | — |
| SCR-02/4x | 4.x | SCR-02 | verified | — |
| SCR-03/4x | 4.x | SCR-03 | verified | — |
| SCR-04/4x | 4.x | SCR-04 | verified | — |
| SCR-06/4x | 4.x | SCR-06 | inferred | Inferred: a candidate or ?, never under Issues found |
| SCR-08/4x | 4.x | SCR-08 | inferred | Inferred: a candidate or ?, never under Issues found |
| SCR-09/4x | 4.x | SCR-09 | verified | — |
| SCR-11/4x | 4.x | SCR-11 | verified | — |
| SCR-12/4x | 4.x | SCR-12 | verified | — |
| SCR-13/4x | 4.x | LD4-SCR-13 | verified | — |
| SCR-14/4x | 4.x | SCR-14 | inferred | **Partial:** A non-object result becoming {} is verified. "No reply" for a non-cloneable result is inferred, but SCR-14 reports both as ✗. Waits for the owner (Question 5) |
| SCR-16/4x | 4.x | FL4-SCR-16 | verified | — |
| SCR-17/4x | 4.x | SCR-17 | verified | — |
| SCR-20/4x | 4.x | SCR-20 | corrected | — |
| SCR-21/4x | 4.x | FL4-F4-74 | verified | — |
| D-01 | 4.x | LD4-SCR-13 | verified | — |
| D-02 | 4.x | SCR-12, SCR-03, SCR-14 | verified | — |
| D-03 | 4.x | SCR-09 | inferred | **Partial:** Inferred (page globals probably undefined in the content script's window.top read), but SCR-09/4x reports a path the page lacks as ✗, not as a candidate. Waits for the owner (Question 5) |
| D-04 | 4.x | FL4-D-04 | verified | — |
| D-05 | 4.x | SCR-17 | verified | — |
| D-06 | 4.x | FL4-D-06 | verified | — |
| D-07 | 4.x | SCR-03, SCR-12 | verified | — |
| D-08 | 4.x | FL4-F4-74 | verified | **Partial:** The legacy engine runs decision scripts in the top frame only (`rules-context-builder.service.ts:183-217@bbb4cbc`); that is not a row (§3 Block B) |
| D-09 | 4.x | SCR-20, FL4-D-09 | corrected | — |
| D-10 | 4.x | SCR-06 | verified | **Partial:** That custom-js runs once per frame and doubles as the SSO token probe (`backend.ts:634-638`, `sso.helpers.ts:119-128@bbb4cbc`) is not a row (§3 Block B) |
| D-13 | 4.x | SCR-12 | verified | — |
| D-14 | 4.x | FL4-SCR-16 | verified | — |
| D-15 | 4.x | LD4-D-15 | verified | — |
| D-16 | 4.x | W4X-04 | verified | — |
| D-17 | 4.x | LD4-D-17 | verified | — |
| D-18 | 4.x | LD4-D-18 | inferred | **Partial:** Inferred (NOT VERIFIED in Firefox), but reported ✗, not as the candidate §5.1 asks for. Changing it changes asserted statuses, so it waits for the owner (Question 5) |
| D-19 | 4.x | LD4-P4-04 | inferred | Inferred: a candidate or ?, never under Issues found |
| D-20 | 4.x | LD4-D-20 | verified | — |
| D-21 | 4.x | LD4-D-21 | verified | — |
| D-22 | 4.x | LD4-D-22 | inferred | **Partial:** Inferred (the browser's CSP in an about:blank frame), but reported ✗, not as the candidate §5.1 asks for. Waits for the owner (Question 5) |
| D-23 | 4.x | LD4-D-23 | verified | — |
| D-24 | 4.x | LD4-D-24 | corrected | — |
| D-25 | 4.x | LD4-D-25 | corrected | — |
| D-26 | 4.x | LD4-D-26 | corrected | — |
| D-27 | 4.x | LD4-D-27 | verified | — |
| D-28 | 4.x | LD4-G4-01 | corrected | — |
| D-29 | 4.x | FL4-F4-08 | corrected | — |
| D-30 | 4.x | FL4-D-30 | verified | — |
| D-31 | 4.x | FL4-D-31 | verified | — |
| D-32 | 4.x | FL4-F4-27 | verified | — |
| D-33 | 4.x | FL4-D-33, FL4-F4-78 | verified | — |
| D-34 | 4.x | FL4-D-34, FL4-F4-32 | corrected | — |
| D-35 | 4.x | FL4-F4-82 | verified | — |
| D-37 | 4.x | FL4-D-37 | verified | — |
| D-38 | 4.x | SCR-11, AT4-F4-63 | corrected | — |
| D-39 | 4.x | FL4-D-39 | verified | — |
| D-41 | 4.x | LD4-D-41 | verified | — |

## 10. What Phase 2 can reuse

Phase 2 covers tooltips, launchers and validations.

**Reusable as is:**
- **Fetching:**
  - The host gate, fetch limits and abort on close: `apty/replay/content-source.ts`, A1, A2, WP14.
  - The catalogue already lists `tooltip.json`, `launcher.json`, `validation.json` and `validation-disable-element.json` for both versions (`replay/catalogue.ts`).
  - The case replay and the version adapters.
- **Rules:** the 5.x rule engine, both segment evaluators and the MAIN-world key reader (`agent-core/src/apty/rules`, WP5). A tooltip's or launcher's visibility rule uses the same grammar.
- **Symptoms:** the router and the groups table (`apty/coverage/symptoms.ts`).
  - `S-TOOLTIP`, `S-LAUNCHER` and `S-VALIDATION` already have their groups.
  - Only `PHASE1_SYMPTOMS` keeps them on the existing checks.
- **The case run:**
  - the orchestrator (the union of the groups' `files(version, symptom)`, fetched once);
  - `aggregate()` (issues, candidates, clear, no data; the rule registry);
  - the live checklist rows, the intake, Re-check and the case record.
- **Scripts:** the static checks (`apty/scripts`, WP16), which never run a script. A validator script is another wrapper kind in `inventory.ts`.
- **Element checks:** the selector probe and the screen-token decision (`apty/elements`).
- **Coverage:**
  - The coverage manifest and `audit:apty-coverage` / `audit:apty-drift`; a Phase 2 list is a new `phases["2"]` entry.
  - The WP13 mark and precision, which work for any rule ID.
- **E2E:** the kit (`tooling/e2e/se-flow-kit.mjs`, the fake 4.x and 5.x content hosts, the fake Client, the OpenAI and Anthropic model fakes).

**Needs change or new work:**
- **Schema mirrors** (`apty/schema-mirror`): they cover the workflow files only (§7 WP4). Tooltip, launcher and validation shapes are new.
- **New check groups** for each item kind, on the shared group shape (`check-group.ts`).
  - The Element group so far decides workflow steps only.
  - A launcher's target reuses the Launch group's start-step code.
- **4.x:** launchers, announcement CTAs and smart canvas are info rows today (§7 WP9), so Phase 2 must decide them.
- **Inferred rows:** the five reported as ✗ (Question 5) should be settled before Phase 2 adds more inferred rows, so the "inferred → candidate" rule is applied in one place, the way the scripts group's `INFERRED` set does it.
- **Redaction:** the loader's secret pass blanks every key holding "token" (Question 2). Element checks for tooltips and launchers depend on the same `screenToken` field.

## Hand-off (WP8, 2026-11-29; stopped by the owner) — session A

_Reconciled with session C's WP8 items 2–5 on `phase1-4x`: see "WP8 reconciliation"._

**State.** WP8 is pushed on `claude/blissful-cannon-g8o8bz` in parts 1–8
plus the CNV-05 fix, each through the pre-push preflight. Session C
implemented WP8 items 2–5 on `phase1-4x` and reconciles the two branches;
this session does no more WP8 work. The root `locales/{code}.json` and
`themes/default-themes.json` catalogue change (B2 root scope) is left to
the integrator on `phase1-4x`.

**What each part covers** (5.x only; all under
`packages/browser-runtime/src/apty/diagnosis/` unless named):

| Part | Commit | Files | Rule IDs (gate IDs) |
|---|---|---|---|
| 1 | `841c49a` | `autotrigger-5x.ts`, `steps-5x.ts`; `router.ts` `withWorkflowSymptom`; `content-not-visible.ts` (S-AUTO, S-LAUNCH groups); `responder.ts` `withSteps5x` | AT5-01…05 (`auto-trigger`, `auto-trigger-rule`, `auto-trigger-frequency`, `restriction`, `auto-trigger-dialog`); ST5-01, ST5-02 (`steps`); LC5-01 (`start-step`) |
| 2 | `dbda972` | `case-run/user-file.ts`, `case-run/case-intake.ts` (`pageUserOf` exported); `responder.ts` `userFileOf` source | AT5-03 decided from `users/{userId}.json` |
| 3 | `64da9aa` | `load-5x.ts`; `content-not-visible.ts` (Load causes first); `responder.ts` `contentEvidence` reads `application-locales.json`, `theme.json` | LD5-01 (`load-app-data`), LD5-02 (`load-theme`), LD5-03 (`load-locales`) |
| 4 | `a52f986` | `launch-5x.ts` (`permalinkIn`, `launchGroup5x`); `steps-5x.ts` `startStepOf`; `router.ts` route `permalink`; `responder.ts` reads `launcher.json` for S-LAUNCH | LC5-01 (entry-point rules), LC5-02 (`permalink`), LC5-03 (`launcher`), LC5-04 (`launch-gate`) |
| 5 | `be59857` | `step-play-5x.ts` (`stepPlayGates`, `withStepPlay5x`); `responder.ts` element check: steps file for the Agent's reads, step rows added | ST5-01 in the element check; ST5-03 (`step-timing`), ST5-04 (`step-advance`), ST5-05 (`step-frames`), ST5-06 (`step-split`), ST5-07 (`step-element-conditions`) |
| 6 | `cfe28d8` | `list-5x.ts`; `content-not-visible.ts` (S-LIST); `responder.ts` reads `labels.json` for workflows | LI5-01 (`list-name`), LI5-02 (`list-label`) |
| 7 | `d605d57` | `step-play-5x.ts` | ST5-08 (`step-screen-token`); ST5-07 now the container score only (reason `stepContainerScore`) |
| 8 | `8cc1199` | `step-play-5x.ts` `splitTargetCauses` | ST5-09, ST5-10 (`step-split`) |
| CNV-05 | (this commit) | `content-not-visible.ts` `flagCauses`, flags gate | CNV-05 English fallback; reason `flagsListOnly` for S-AUTO |

Every rule above has its strings appended in `packages/ui/src/i18n/locales/{en,zh}.json`
(`checkPack.gate`, `.reason`, `.rule`), a `CAUSE_TEXT` entry in
`apps/browser-extension/src/components/investigation/check-result-card.tsx`
when it can be a cause, its family in `card-layers.ts` (AT5, LC5, ST5,
LD5, LI5), and its ID in `docs/development/coverage-manifest.json`
`ruleIds` (W5-05, W5-07, G5-06, W5-16, W5-26…31, W5-35, W5-36, W5-38,
W5-40, W5-43…46, W5-49…51, W5-66, W5-67, K5-07).

**For the reconciliation:**

- `list-5x.ts` `localeField` strips markup before the blank test; the
  player's `hasValue` (`locale-fallback.ts`) only trims. Only the name uses
  it today, so the effect is small; align it with `hasValue`.
- The unused ST5-07 reason `stepElementConditions` is left in the i18n
  files (append-only rule).
- E2E fixture change: the fake content hosts serve
  `application-locales.json` (§6).
- Full E2E run on the part 6 build (`cfe28d8`): 326 of 329 pass. The
  `a11y-panel-home-light` menu test timed out while a push's preflight ran
  alongside, and passes 8/8 alone; `panel-layout` and `perf-budgets` fail
  as on the pre-WP6 build in this container (WP6 test output).
- Not done here (session C has items 2–5): the container score's scoring,
  the injected storage iframe, the widget click cancelling a run, balloon
  visibility, resume, W5-68.

## Session A on `phase1-4x` (2026-11-29)

### Step 1: `segment-js.js`, `custom-js.js`, `custom-css.css` read as text

- `replay/catalogue.ts`: the three 4.x files at environment scope, marked
  `body: "text"` (`AptyFileSpec.body`, add-only in agent-core), as the
  4.x player reads them (`getSegmentJS`, `getCustomJS`, `getCustomCSS`,
  empty-string default; apty-assist @bbb4cbc `player3.0/src/api/backend.ts:302-320`).
- `replay/content-source.ts` `textResult`: no JSON parse or JSON
  redaction; the host's JSON not-found page still reads as not published.
  `loader.ts` `toTextFile`: the raw text on `LoadedFile.text` (add-only),
  the deny list applied, capped at 512 KB; never shown or sent (A8):
  `fetch_apty_file` answers a script's size only and keeps no evidence body.
- `load-4x.ts`: `segment-js.js` in the 4.x Load files; `freezeFinding`
  passes `{ status: "ok", source }`, so D-01 / SCR-13 is confirmed when the
  page CSP blocks it and the script is published and not empty.
- Tests: `load-4x` (confirmed with the text; empty stays a candidate),
  `content-source` (raw text kept; not-found page), `apty-content` (the
  tool never returns or keeps a script's text). browser-runtime 2778/2778.
- E2E `segment-js-freeze` (new): a 4.x Extension page with a `<meta>` CSP
  `script-src 'self'`, no `<letznav-app-player>`, and a published
  `segment-js.js` setting `window.__ran`: the case shows the freeze as an
  issue with "segment-js.js: published, not empty", `window.__ran` stays
  undefined, the script's text is not shown, no model request. With
  replay-4x, four-x-evidence, visibility-check, replay-source, intake: 30/30.
- `custom-js.js` and `custom-css.css` are in the catalogue and read the
  same way; no check loads them yet (WP16 will).
- knip reports four unused exported types already present at `67f225f`
  (`Frames4xInput`, `Load4xInput`, `PageFacts5x`, `Workflow5xInput`); not
  changed here.

### Step 2: the page CSP from the response header (B3)

- `probes/page-csp.ts` (new): in the service worker, a
  `webRequest.onHeadersReceived` listener for `main_frame` with
  `responseHeaders` keeps only each tab's CSP policies, in memory, and
  forgets a closed tab (`startPageCspWatch`, started in
  `apps/browser-extension/src/entrypoints/background/index.ts`); the side
  panel asks for them by message (answered only to this extension).
  `cspBlocksEval` decides over every enforced policy (report-only ones do
  not block; one blocking policy is enough). No new permission:
  `webRequest` and `<all_urls>` were already granted.
- `probes/page-4x.ts`: the page read returns the `<meta>` policy text;
  `readPage4xOnTab` combines it with the header policies; with neither the
  fact is absent, so the row stays "?" (never "allowed").
- Tests: `page-csp` (4: header parsing, blocking per policy, the watch
  keeps per tab, answers only this extension, forgets a closed tab).
  browser-runtime 2782/2782; extension background 41/41.
- E2E `segment-js-freeze` 2/2: the second page sets its CSP only in the
  response header (no `<meta>`), and the freeze is confirmed from it. With
  replay-4x, four-x-evidence, visibility-check, dapty-capture: 27/27.
- The D-01 freeze reads it today; an SCR-12 row of its own comes with WP16
  (step 3).

### Step 3: WP16 core static checks (no customer code runs)

- D-ACORN: `acorn@8.16.0` is a direct dependency of `@apty/agent-core`;
  `apps/browser-extension/THIRD_PARTY_NOTICES.txt` regenerated (273
  packages); `audit:notices` passes.
- `agent-core/src/apty/scripts/` (new, pure):
  - `parse.ts`: each player's wrapper, read from the players:
    - 5.x `SvalInterpreter`: `exports.func = function () {…}` (sync) and
      `exports.func = async function (apty) {…}`, latest syntax;
    - 4.x `newFunction`: Sval 0.4.8 defaults, so ES2018 (its `ecmaVer`
      defaults to 9), and the step-script wrapper with `letzNavApi` and
      `'use strict'`;
    - a page `Function` for native runs.
    Errors map back to the customer's own line and column.
  - `static-refs.ts`: `return`, `await`, a returned Promise, function, DOM
    object or plain value; `apty` use; page globals read through `window`
    (writes are not reads).
  - `inventory.ts`: 5.x rule `customScript` (in `rule.json` conditions),
    element `CUSTOM_SCRIPT` and step CTA scripts; 4.x rule
    `customScriptPool`, type-2 element scripts, `step.script` and
    `segment-js.js`, with the engine by the page's mode.
  - `verdicts.ts`: SCR-01…SCR-06 and SCR-14; one ✓ row per script with
    no problem. No row prints a script.
- `browser-runtime/src/apty/scripts/scripts-group.ts` (new): the Scripts
  group for both versions, appended to `GROUPS_4X` and to the 5.x case
  groups. It reads the rule files, `segment-js.js`, and the item's steps
  file for S-LAUNCH and S-STEP.
- SCR-19 is the existing LD5-C-1 row (player before 5.2.2 drops whole
  files); the manifest maps it. Manifest `ruleIds` filled for SCR-01…04
  and SCR-14 (4x), SCR-01…06 (5x) and SCR-19/5x.
- Tests: agent-core `scripts` 12 (each wrapper, ES2018 vs latest, line
  mapping, the facts, the inventory per mode, each verdict, never printing
  the script); browser-runtime `scripts-group` 3. agent-core 1020/1020,
  browser-runtime 2785/2785.
- E2E `scripts-static` (new): a 5.x rule script that reads `window.user`
  and would set `window.__ran` gives the SCR-06 issue by owner and field;
  `window.__ran` stays undefined; the text is not shown; no model request.
  With segment-js-freeze, replay-4x, four-x-evidence, visibility-check,
  intake, rule-eval, replay-source, live-checklist: 35/35.

**Next for WP16** (not done): SCR-07…SCR-12 and SCR-15…SCR-22; the
other script kinds (5.x `application-script.json`, validators, DOM config;
4.x `custom-js.js`, decision points, activities, smart canvas); the page
reference checks (`page-refs.ts`) and world parity (item 3); O-4
execution stays off. knip still lists unused exports from earlier work on
this branch (e.g. `runFlow4x`, `runLoad4x`, `packAsGroup`); none from
steps 1–3.

**Flaky under load:** `browser-runtime` `ask-dapty/client.test.ts` "stops
when the case is closed" timed out (30 s) once in the pre-push coverage
run and passed alone, with and without coverage (15/15 three times), and
on the next push. Not touched here; worth a look if it recurs.

### WP17: the 5.x user file and cache (C-2, C-3, C-4, C-5)

- `diagnosis/workflow-5x.ts` `userFileFindings` (User history):
  - UH5-C-2 ✗ when app-data's `userIdentificationConfig` names a page value
    this page does not hold: the player falls back to its own Apty ID, kept
    per application and environment (info when no external ID is set);
  - UH5-C-4 ✗ when the user file cannot be read: the next save writes the
    empty preferences over it;
  - UH5-C-3 candidate when the readable file holds no record of the
    workflow: a save may have failed silently (`post` never throws).
- `diagnosis/publish-5x.ts` (new group, so `workflow5x`'s file list stays as
  it was): LD5-C-5 ✗ when `content-config.json` lists a publish for this
  environment after the page loaded ("reload the page"); epoch-millisecond
  stamps only.
- `probes/page-5x.ts` (new): the page's `performance.timeOrigin` (isolated
  world) and whether it holds the external user ID (the intake's
  `pageUserOf`), passed to the 5.x case as page facts.
- Fail-then-pass tests in `workflow-5x.test.ts` (C-2, C-3, C-4, C-5: each
  the failing case and the passing one); manifest `ruleIds` for C-2…C-5.
  browser-runtime 2789/2789; E2E intake, rule-eval, visibility-check,
  live-checklist, replay-source, scripts-static: 27/27.

**Next (owner's order):** SCR-10 (augmentation keys used by rules, segments
or `userIdentificationConfig` but not in the page's
`window.aptyAugmentation`, read in the MAIN world, nothing executed), then
SCR-12 (the page CSP blocks what a script type needs, from
`probes/page-csp.ts`).

### SCR-12: the page CSP blocks what a 4.x script type needs

- `probes/page-csp.ts` `cspAllows`: `unsafe-eval`, inline scripts and inline
  styles over every header and `<meta>` policy (one that forbids is
  enough); nothing known with no policy. Carried into `PageFacts4x`
  (`cspAllows`, add-only).
- `scripts/scripts-group.ts` (4.x): SCR-12 ✗ for segment-js.js in
  Extension mode (needs `unsafe-eval` or inline scripts), injected rule,
  element and activity scripts (need `unsafe-eval`), and custom-css.css
  (needs inline styles); "?" with no CSP known; nothing when allowed. 5.x
  Sval scripts need no `unsafe-eval`: no row. The 4.x inventory now lists
  `activities.json` augmentation scripts.
- Fail-then-pass: `scripts-group` SCR-12 (blocked ✗, allowed nothing, no CSP
  ?) and `page-csp` `cspAllows`. E2E `segment-js-freeze` also shows the SCR-12
  issue; with replay-4x, four-x-evidence, visibility-check: 24/24. Manifest
  SCR-12/4x → SCR-12.
- Test change (own step-3 test): `scripts-group` "asks for the rule files…"
  now expects `custom-css.css` and `activities.json` in the 4.x files; the
  segment-js-by-mode test gives the page a permissive CSP (setup) so its
  assertion is unchanged.

### SCR-10: augmentation keys the page does not hold (5.x)

- `probes/page-5x.ts` `augmentationKeysInPage` (MAIN world): the top-level
  keys of `window.aptyAugmentation` only, never values; a getter is never
  called ("unreadable" instead); absent when not set. With the widget's
  presence (`presenceOnTab`), carried into `PageFacts5x`.
- `scripts/scripts-group.ts` (5.x): SCR-10 ✗ for each key a rule's
  `augmentation` condition or `userIdentificationConfig` (type
  Augmentation) reads that the page lacks; "?" when unreadable; an info
  row pointing to C-9 when the augmentation is absent while the widget is on
  the page.
- Fail-then-pass: `scripts-group` SCR-10 (missing ✗, present nothing,
  absent with the widget ✗ + C-9 note, unreadable ?), `page-5x` (keys only;
  a getter never called). E2E `scripts-static` also shows the SCR-10 issue;
  with visibility-check, rule-eval, intake, live-checklist: 23/23. Manifest
  SCR-10/5x → SCR-10.

### The flaky Ask Dapty test: an abort lost when the Response is collected

- **Cause:** Node's fetch (undici) errors a response body on abort only
  if a `WeakRef` to the `Response` still resolves. `readStream` stops
  using `response` once the body is being read, so a garbage collection
  (frequent in the coverage run) frees it. After that, neither the case's
  abort nor the idle timer (both `request.abort()`) ends the read, which
  hangs until the 30 s test timeout. The file took 30.9 s in the failing
  run, past the test's 5 s idle limit, which fits.
- **Fix:** `sseData` takes the request's signal and cancels its own reader
  on abort, then throws the abort reason, so `reasonOf` still gives
  `network` (closed) or `timeout` (idle). The unused `onChunk` parameter
  is replaced.
- **Proof:** with the test now forcing a GC once the stream is open, the
  old client hangs both stall tests (30 s each); the fixed one passes
  15/15 in 0.9 s, and the ask-dapty folder passed 31/31 in three coverage
  runs. No rule, so no manifest `ruleIds`. Test change in §6.

E2E: `ask-ai` and `visibility-check` pass; the `ask-dapty.e2e` failure
seen here is fixed in the next section.

### One request per file per case: content-config.json read twice (WP10)

- **Bisect** (each commit built, `ask-dapty.e2e` run): `42f012e` passes;
  `c0f02b7` (WP17 C-5), `6167193` and `f062916` fail with
  `GET /tenant-…/content-config.json` twice per run (10 requests, 9
  distinct). C-5's `publish5x` group was the first to *name*
  `content-config.json`; before, it was read only for other files'
  `?timestamp=`.
- **Cause:** the check pack's load reads the other files and, for their
  timestamps, `content-config.json` (cached as not published in this
  E2E). The case run then loads only what the pack did not name, here
  `content-config.json`, through `replayResourceSource`, which defaults
  to `fresh: true` (Re-check: ask the host again), so the file was asked
  for a second time.
- **Fix:**
  - The responder's `loadOnce` reads the rest after the pack with
    `fresh: false`, threaded through `filesOf` → `apty-files` →
    `replayResourceSource`: the pack's read is the pass's fresh read, and
    every group reuses the case's replay cache.
  - Hardening found on the way, each with its own failing test:
    - the case run's file list and each load put the publish-time files
      first (`publishTimesFirst` in `replay/catalogue.ts`), so a fresh
      read of them never follows a stamp-read in an earlier batch of six;
    - the replay source merges in-flight requests by URL, not by the
      caller's IDs, as its body cache already did.
- **Proofs (unit, requests counted per file):**
  - `case-replay.test.ts` "serves the case run's later read from the
    cache": 2 requests each for content-config.json and workflow.json
    without the option, 1 with it;
  - "…case run read in batches…": 2 → 1 without the ordering;
  - `content-source.test.ts` "asks the host once per file in a case…":
    2 → 1 without the URL key.
- **E2E:** `ask-dapty`, `visibility-check`, `intake`, `dapty-cdn`,
  `replay-source`, `live-checklist` and `scripts-static` pass 37/37.
  browser-runtime unit tests pass 2798/2798. No test assertion changed.

### WP13: the real-tenant smoke test

- `tooling/scripts/smoke-real-tenant.mjs` (5.x) with
  `smoke-real-tenant.test.mjs` (8 tests against a fake content host):
  - the four files with the player's timestamp;
  - no authentication;
  - a missing file reads `not_published`;
  - a 401/403 status or body reads `auth_required`;
  - the timestamp behaviour;
  - nothing from the files is in the report (asserted).
- **Real 5.x tenant: not run.** This cloud environment's network policy
  denies `client.app.apty.ai` (proxy CONNECT 403), so every request ended
  as `network`. To finish: allow the host in the environment's network
  settings, or run the command in `docs/development/se-flow-real-tenant.md`
  from a machine that reaches it, then fill in its results table.
- **4.x: not run, no 4.x tenant given.** The script does not cover 4.x
  yet (A4 SSO files, A5 `token=` and headers).
- Not done from WP13: the mark control, demotion and the registry.

**Next:** run the smoke test against the 5.x tenant from a network that
reaches the host; otherwise nothing is left from the owner's list. Remaining Phase 1 work is in
session C's hand-off below.

## Hand-off (session C, 2026-11-29; second budget end) — continue on `phase1-4x`

**State.** `phase1-4x` at the commit with this note, every code piece
through the pre-push preflight and its affected E2E files. Done: WP8–WP12,
Copy for support, the root catalogue (B2), WP17 part 1 (D-16, D-41, C-1;
A4 and D-28 from WP9), WP17 part 2 (C-8, C-9), and D-01 / SCR-13 as a
candidate under the owner's rule (see "D-01 / SCR-13"), and D-KB (Ask
Dapty settings for hand testing, version-prefixed question and labelled
guidance; §4 and "Testing by hand"). Sessions A and B are final and fully
merged. The owner's next item is step 1 below (read `segment-js.js`). **Steps 1,
2 and the core of step 3 are done (session A, see above); next is the
rest of WP16, then step 4.**

**Next, in order** (commit and push each; run the affected E2E files
before each push, including `visibility-check` for any 5.x Load change):

1. **Read `segment-js.js` so SCR-13 can be confirmed.** Add
   `segment-js.js` to `FILES_4X` (environment scope) in
   `packages/browser-runtime/src/apty/replay/catalogue.ts`; keep the raw
   text for `.js` files (today `LoadedFile` holds only `json`): add a
   `text?: string` on `LoadedFile` (`diagnosis/types.ts`, add-only) filled
   by `loader.ts` `toLoadedFile` when the name ends in `.js`, capped, and
   never sent to a model (A8). Then load it in the 4.x Load files
   (`load-4x.ts` `LOAD_FILES_4X`) and pass `{ status: "ok", source }` in
   `freezeFinding`. The 4.x player reads it with `getContentApi` and an
   empty-string default (`api/backend.ts:308-316` @bbb4cbc). Add an E2E
   fixture: 4.x Extension page, `<meta>` CSP without `unsafe-eval`, no
   `<letznav-app-player>`, a non-empty `segment-js.js` whose body sets
   `window.__ran = true`; assert the ✗ row and that `__ran` stays
   undefined.
2. **SCR-12 from the header CSP.** The page reader sees only `<meta>`
   CSP; the response header needs the network capture or a
   `webRequest`/CDP read of the document response.
3. **WP16 core static checks** (no execution): SCR-01…SCR-06 for rule,
   element and step scripts on both versions, then SCR-14 for 4.x rule
   scripts and SCR-19. `segmentJsResultProblem` in
   `diagnosis/segment-js-freeze-4x.ts` is a start for SCR-03/SCR-14 on
   segment-js; the spec is `IMPLEMENTATION-PROMPT.md` §"WP16" (~line 2007),
   planned home `packages/browser-runtime/src/apty/scripts/`.
4. The rest of WP17 per `PHASE-1-WORKFLOWS.md` §4 (C-2…C-7, C-10, C-14…
   C-18; the remaining 4.x D-xx and the flag map).

**Files touched this session for WP17:** `diagnosis/load-5x.ts`
(`playerVersionRow`, `presenceRow`), `diagnosis/load-4x.ts`
(`partialFlagsFinding`, `freezeFinding`), `diagnosis/widget-not-visible-4x.ts`
(`pulseOnly`), `diagnosis/segment-js-freeze-4x.ts` (new),
`probes/page-readers.ts` (`readPresenceInPage`), `probes/tab-page.ts`
(`presenceOnTab`), `probes/page-4x.ts` (`playerRoot`, `windowVarJs`,
`cspBlocksEval`), `case-run/case-4x.ts`, `diagnosis/apty-files.ts`
(`presence` reader), `diagnosis/types.ts` (add-only), i18n en/zh,
`check-result-card.tsx` `CAUSE_TEXT`, `coverage-manifest.json` ruleIds
(C-1, C-8, C-9, D-01, D-16, D-28, D-41).

**Facts to keep.**
- Delete `apps/browser-extension/dist-e2e` to force the E2E rebuild.
  `managed-schema.json` must keep to Chrome's policy-schema keywords
  (guard test `src/lib/managed-schema.test.ts`).
- Packages import each other's `dist`: rebuild `@apty/agent-core`,
  `@apty/browser-runtime`, `@apty/ui` before downstream `tsc` or tests.
- A 5.x Load row that reads the tab must stay silent for a pinned case
  (`fromReplay`) and must not contradict files from the Client's record or
  a capture (they prove the player ran).
- Players: 4.x `apty-assist` @bbb4cbc (`player3.0/src`); 5.x `apty-dap`
  @dc502c81 (manifest ranges cite `3f3adba` and still match).

## Hand-off (Phase 1 completion session, 2026-12-03) — continue on `phase1-4x`

**Done and pushed, one item per commit, each with its REPORT:** A-1
`e5733df`, A-2 `5b6c1c7`, A-3 `9957859`, A-4 `55cc994`, A-5 `49a3747`,
A-6 `99ad86a`, A-7 `751e5be`, A-8 `2a2986d`, A-9 `0ccb5dc`
(D-KB-DEFAULT), A-10 `fd56fe8`. Block A is complete.

**D-3 part 1 (5.x matrix and its findings)** is the commit after A-1b
`a79c4bc`: `tooling/e2e/se-flow-5x.e2e.test.mjs` and four fixes, see
"D-3 (WP15) part 1" below. D-3 part 2 (the 4.x matrix and the shared
kit) follows it, then D-3 part 3 (all three IDs given, the owner's
2026-12-03 decisions), then A-5 for 4.x, then D-2 items 1-3 (one host
gate, limits and abort on close, page readers and storage; see "D-2
(WP14)" below). D-2 items 4 (docs, `cd10760`) and 5 (knip, `4746f5c`) follow, then
D-4 (`docs/STATUS.md`). The Block A partials are closed: A-1 `39d95ad`, A-6 `73feeb5`,
A-3/A-4 for 4.x (the commit after it). **Exact next step: Block B**. The
launch group (C-14, C-15, D-32, D-33) is `bcbbffe`; the rest of B-first
(D-15, C-10, C-17, D-34, D-35, C-16) is the commit after it. B-1
(SCR-13/4x, SCR-06/4x, SCR-14/5x, SCR-11/4x) is `0693814`. B-2a
(SCR-07/5x, SCR-15/5x, SCR-16/4x, SCR-17/4x, SCR-20/4x, SCR-21/4x) is the
commit after that (182/218). B-2b part 1 (SCR-08/4x, SCR-08/5x: each
script's element lookups counted on the page, candidates) is the commit
after that (184/218). B-2b part 2 (SCR-09/4x, SCR-09/5x: window, storage
and segment-variable reads checked in the world the player reads from) is
the commit after that (186/218). B-2b part 3 (SCR-22/5x: the Workday and
Salesforce user session's inputs) is the commit after that (187/218).
B-3 (C-6 self-hosted, C-7 the Client's hosts, C-18 the DOM settings) is
the commit after that (190/218). B-4 part 1 (ten rows mapped onto WP9 and
WP16 rules; D-17 to D-27 built in `diagnosis/platform-4x.ts`) is the
commit after that (211/218). B-4 part 2 (D-04, D-06, D-09's pauseFlow
and fail, D-30, D-31, D-37, D-39, with the 4.x feature-flag map rows they
carry) is the commit after that (218/218; the "Block B" table in §3 lists
each one done). Block C (ST5-07 ✓, ST5-08 and SEL-14 decided for a
constant screen-token function; see §3 "Block C", and its SCR-15 finding
that waits for the owner) is the commit after that. D-1 part 2 (the 4.x
smoke-test mode, not run) is `91a1d95`. D-1 part 1 (the mark, precision,
registry and demotion; see §3 "D-1 (WP13) part 1") is the commit after
that (`1134c2c`). Block E is the commit after that: §1 completed, the
full E2E run (§2 "Block E"), §8 extended, §9 (every §5.1 condition with
its rule ID or why it is partial) and §10 (what Phase 2 can reuse).
**Phase 1 completion is done.** What is left waits for the owner:

1. Approve the SCR-15 fix (`scr15-redaction.patch`, kept outside the
   repository) and the B-2a assertion change it needs (§3 "Block C").
2. Keep `screenToken` and the token function out of the loader's secret
   pass for the local check only, never for the model (§7 Block C).
3. A 4.x tenant, an SSO one if possible, for the smoke test; a 5.x tenant
   with published workflows for the item-file and timestamp checks.
4. Export the pilot's precision CSVs and run `rule-registry.mjs` once
   there are marks.
5. The five inferred rows reported as ✗ (§7, §9): make them candidates?
6. `dapty-check`'s follow-up (§2 "Block E"): should the test ask a
   question that still goes to the model, or should "Why does X not
   open?" after an Ask Dapty card go to the model?

**Earlier next step (done for 5.x): D-3 (WP15) with a case for every Block A item, then the
core of D-2 (WP14)** (completion prompt §4a step 3). For A-10 WP15 needs
an E2E with two applications whose patterns overlap, for each version, and
the extra list request (exactly one, only when the workflow is not in the
first application's list) counted in the request assertions.

**Partials carried from Block A (from the REPORTs):**
- A-1: closed. `send-gate.ts` uses `routesToCheck`, the router's union
  fallback (see §3 "A-1 partial").
- A-3/A-4: closed for 4.x. Each rule's inputs are decided where they can
  be (constant scripts, top-frame XPath elements; CSS likely); the rule's
  truth stays "?" under D6.7 (see §3 "A-3/A-4 for 4.x").
- A-5: the 4.x start-step element is checked since A-5 4.x (below).
- A-6: closed. The 4.x content check picks its next check from the open
  rows by rule ID (C4X-06 play the workflow, C4X-04 test as a member,
  C4X-05 the visibility rule); with none open it is "no cause in the
  files" and Send support (see §3 "A-6 partial").
- A-10 (A-10b): the second application's list is read through the source
  the case's files came from (pinned replay or the probed CDN source).
  Files from the Client record or a capture get the info row only, by
  design.

**Facts to keep (this session).**
- Ask Dapty is on by default (`BUILT_IN_ASK_DAPTY`). Every E2E browser
  answers `https://api.app.apty.ai/**` with a give-up through
  `routeBuiltInAskDapty` in `tooling/e2e/harness.mjs`. Unit tests that
  reach the default responder sources must stub the policy with
  `askDapty: { enabled: false }`, as `responder.test.ts` does.
- New rule families need a `FAMILY_LAYER` entry in
  `diagnosis/card-layers.ts`. `LD5-W5-*` / `LD4-*` rule IDs must have their
  condition string in the WP8/WP9 pack files (`wp8-coverage.test.ts`,
  `wp9-coverage.test.ts`), so a rule in its own module needs its own
  family (A-10 uses `CTX4`/`CTX5`).
- The pre-push hook needs `apps/mcp-bridge` deps:
  `cd apps/mcp-bridge && pnpm install --ignore-workspace --frozen-lockfile`.

### D-3 (WP15) part 1: the 5.x matrix (Phase 1 completion session)

`tooling/e2e/se-flow-5x.e2e.test.mjs` runs each case on a page where the
player runs, with no Client. The Agent reads the published files itself
from a fake content host that sends ETags and records method, cookie and
conditional headers. Cases:
- the four symptoms: S-LIST, S-LAUNCH with the A-5 start-step element,
  S-AUTO with the intake's User ID, and S-STEP;
- A-1 (a name with no kind word) and A-1b ("not playing");
- A-10/A-10b unpinned: two applications match `/two.html`, and the
  workflow is only in the second one's list. Then the same page with a
  workflow in the first list makes no extra request;
- a bare how-to, which makes no request;
- a follow-up, which makes no new request;
- Re-check after a publish.

Every case asserts: GET with no cookie, each path once, content-config.json
once, no model request, no URL in the card, no console error,
`window.__ran` undefined, and the first row before the result.

What the matrix found, each fixed with a test that fails on the old code:
- **A-10 never fired in the browser.** The case's recording reader replaced
  the evidence's `envId` with the later read's, which names no environment
  (tenant- or application-level files). `withOtherApplications` then saw
  files that were not the first application's and read nothing. Fix: keep
  the earlier read's `envId` (`responder.ts`).
- **A-5 never checked the element in the browser.** `withSteps5x` merged the
  steps file but not its observed name, and the element check finds the
  steps file by that name. Fix: merge `observedNames`.
- **A-5 named the step by its place in the file.** The player starts at
  `order === 1` (apty-dap @3f3adba
  `packages/libs/client/workflow-engine/src/run/workflow-step.service.ts:137`).
  The element check numbers steps by file position, so with orders 0, 1, 2
  the card said "Step 2: the stored selector matches nothing" beside "Starts
  at step 1". It also dropped A-5's English prefix, because the card
  rebuilds the text from `params.part`/`n`. Fix: A-5 relabels the row,
  cause and evidence "The start step (step {order})" and sets
  `params.part = "start"`. The card maps it through a new
  `checkPack.part.start` key (en, zh), and its evidence-line parser reads
  it.
- **Re-check on an unpinned page read nothing.** Two causes:
  - `runCheck.fresh` was never read by the responder;
  - the CDN source read the case's replay with its default `fresh: false`,
    so a file the case had was never asked for again, at any distance.
    `cdnFor`'s 15 s reuse also handed back the same loaded source.

  Fix: Re-check makes the pass's reads fresh unless a read says
  `fresh: false`. A fresh read gets a new CDN source, which the reads
  after it share, and that source asks the replay with `fresh: true`
  (conditional requests). The case's recording reader forwards a caller's
  options. A default pass is unchanged, so `apty-files.test.ts` "once per
  file set" stands.

E2E with the fixes, run on a rebuilt `dist-e2e`:
- `se-flow-5x` 10/10, `visibility-check` 16/16;
- `intake` 3/3, `live-checklist` 1/1;
- `ask-dapty` 9/9, `ask-ai` 4/4;
- `dapty-cdn` 5/5, `replay-4x` 4/4, `replay-source` 4/4;
- `rule-eval` 2/2, `request-limits` 6/6;
- `case-host` 1/1, `card-to-check` 2/2, `lookup` 3/3.

No existing assertion changed.

### D-3 (WP15) part 2: the 4.x matrix (Phase 1 completion session)

`tooling/e2e/se-flow-4x.e2e.test.mjs` uses a fake 4.x Client in Extension
mode, as `replay-4x` does: it injects `window.var.js` on localhost pages and
serves `config.json`. There is no Client record and nothing is pinned, so
the Agent finds the context from the page and reads the files through the
CDN source. Cases:
- the four symptoms;
- A-1;
- A-10 for 4.x: application 301 covers `/crm/*` and 302 covers
  `/crm/two*`, and the flow is only in 302's flow.json, so `CTX4-P4-06` is
  an issue. The same page with a flow from 301's list makes no request to
  302;
- a bare how-to, a follow-up, and Re-check after a publish.

Every request is a GET with no cookie and carries the empty `token=`.
Every case asserts the same clean-case items as 5.x, with both
`content-config.json` files (tenant and application) read once.

What the two matrices share moved to `tooling/e2e/se-flow-kit.mjs`: the
content host with ETags, the case run, the clean-case checks, the bare
how-to, and the follow-up with Re-check. `se-flow-5x` uses it with its
cases and assertions unchanged.

Results: `se-flow-5x` 10/10, `se-flow-4x` 9/9. The 4.x matrix found no new
defect; see §7 for the 4.x A-10 timestamps request and the 4.x A-5
partial.

### D-3 (WP15) part 3: all three IDs given (Phase 1 completion session)

Owner decision (§4, 2026-12-03): a case pinned with the tenant, application
and environment requests no `app-urls.json`. The page's address then picks
nothing, so the rows that compare it are dropped and one row says what was
not checked.
- The pin records whether all three IDs were given (`pinContext(…,
  {idsGiven})`, from the intake and from `resolve_apty_context`), because
  `idsFrom.environment` is "given" with the environment alone too.
- The pinned reader leaves `app-urls.json` out of the files it asks for and
  hands the checks `idsGiven: {applicationId, environmentId}`.
- 5.x widget (WNV-00, WNV-02), content (the environment gate), workflow
  (LD5-W5-77) and 4.x widget (W4X-00, W4X-02) drop their address rows. The
  4.x widget still decides its audience (W4X-05) for the given environment.
- A-10 (`other-applications.ts`) reads no other list and gives one
  not-checked row: "Page address matching, because you gave the IDs"
  (`CTX5-IDS` / `CTX4-IDS`, added to W5-03 / P4-06 in the manifest).
- The lookup for "which environment" answers with the given environment
  (`lookup.message.environmentGiven`, en and zh).

The E2E found one more read the unit tests did not: `pageUserOf` (the
page's user for the User history and audience rows) resolved the context
from the page's address with `resolveContext({})`, both in the intake
before the pin and in `pageFacts5xOnTab` after it. It now uses the context
given to it, else the pinned one, like `readUserFile`. The intake resolves
the named IDs before it looks up the page's user and pins after, as before.

`se-flow-5x` and `se-flow-4x` each add "WP15: all three IDs given…": the
IDs in the SE's message, no request ends in `/app-urls.json`, and the
card's not-checked list holds the new row. The kit's `runCase` returns
`notChecked` (the labels in the closed `<details>`, which `innerText`
skips). Fail-then-pass: §3 "D-3 (WP15) part 3".

E2E on a rebuilt `dist-e2e`:
- `se-flow-5x` 11/11, `se-flow-4x` 10/10, `visibility-check` 16/16;
- `intake` 3/3, `live-checklist` 1/1, `cases` 3/3, `lookup` 3/3;
- `ask-dapty` 9/9, `dapty-cdn` 5/5, `replay-4x` 4/4, `replay-source` 4/4;
- `rule-eval` 2/2, `request-limits` 6/6, `four-x-evidence` 2/2;
- `case-host` 1/1, `card-to-check` 2/2.

No existing assertion changed.

### A-5 for 4.x (Phase 1 completion session)

Owner decision (2026-12-03): before WP14, "doesn't open" on 4.x names the
start step and checks its element on the page.
- **The start step** (F4-29, apty-assist @bbb4cbc
  `player3.0/src/components/player-ui/body/content/tool-list/flows/flows.effects.ts:280-302`):
  the last milestone step whose frame is active, else step 1. Frame
  activity is extension-core's (D6.4), so only a milestone whose frame
  form.json shows can never be active (`frameVerdict`, R4-02) is ruled
  out. With none left, F4-29 reads "First step: step 1" and S-LAUNCH names
  step 1 "The start step (step 1)". With one left, step 1 is "Step 1 (the
  start step when no milestone page is active)" and F4-29 keeps "the last
  milestone whose page is active, else step 1".
- **Its element, by identification type**
  (`player3.0/src/shared/helpers/element-identification.helpers.ts`
  @bbb4cbc):
  - XPath (type 4, `:123-128`, direct `document.evaluate`): decided by
    the page probe, as before: absent or covered fails.
  - CSS (type 3, `:110-121`, extension-core `getIdentifiedElement`): the
    page's `querySelector` answer is a candidate (AUDIT-CORRECTIONS
    D6.3, O-3). Not found or covered is an `unknown` row with a candidate
    cause; found is `unknown` with no cause. This applies to every CSS
    step, so a step and its start-step row cannot disagree (§6).
  - Custom script (type 2, `:29-41`): `getElementByScript` keeps a result
    only when it is an element with a rect, so a script whose body is a
    single `return <literal>` (A-3's `constantScriptResult`, Sval wrapper)
    never finds an element: F4-32 fails, "decided by reading the script",
    and the row never shows the script. Any other script stays "?".
- Element reasons now start with where the step is ("The start step (step
  1): its element (XPath …) is not on this page; …"), because the card
  shows a cause by its reason.

`se-flow-4x` serves synthetic steps for "Create a lead" (step 1 XPath,
step 2 CSS, neither on the page): S-LAUNCH asserts the decided start-step
issue (FL4-F4-32) with its XPath and that the steps file was read. A
second S-LAUNCH case puts the CSS step first and asserts the candidate
text and no decided start-step issue.

E2E on a rebuilt `dist-e2e`:
- `se-flow-4x` 11/11, `replay-4x` 4/4, `four-x-evidence` 2/2, `cases` 3/3;
- `visibility-check` 16/16, `card-to-check` 2/2, `live-checklist` 1/1;
- `intake` 3/3, `rule-eval` 2/2, `case-host` 1/1.

One existing assertion changed, as D6.3 requires (§6).

### D-2 (WP14): the security review (Phase 1 completion session)

**1. One host gate (A1).** The same-origin bypass left `contentBase` in
`bd40106`; every host now meets `checkContentHost` (agent-core
`content-host.ts`): https on the default port under `*.apty.ai` (5.x) or
`*.apty.io` (4.x), or an origin the policy's `aptyContentOrigins` lists;
IP literals, userinfo, a query or a fragment are refused. Every way a host
can arrive, and where it meets the gate:

| Arrives as | Meets the gate in |
|---|---|
| 5.x page config (`__APTY_PLAYER_CONFIG__`, `player-config.json`, `window.var.js`, `config.json`) | the probe reduces each to `AptyPageConfig.contentURL`, then `contentBase` |
| 4.x `#letznav-script` `data-content-url` | `selfHosted4x` / `hostedContentUrl`, then `checkContentHost` |
| `resolve_apty_context` `contentOrigin`, the intake card's IDs | `contentBase` (given) |
| the policy's one origin | `contentBase` (no host named) |
| pinned case, Re-check, A-10 second application, the 5.x user file | `fetchFile` reads only from a base in `allowedBases`, which only a gate pass adds |
| the SE's message | carries IDs, never a host |

New tests in `content-source.test.ts`: "refuses an off-domain host however
it arrives (D-2, WP14)" (a private-network host the SE gives on the page's
own origin is `host_not_allowed`) and "reads nothing from a context whose
host never passed the gate: pinned, Re-check, A-10, the user file".

**2. Limits (A2).** 10 s for the whole body, 5 MB per file
(`too_large`), 25 MB per case (`case_too_large`, new), and `aborted` when
the case closes. Closing a case (`case-recorder.ts` `close`) now forgets
it (`forgetCase`), which aborts the replay's reads and the case's own
signal (`case-replay.ts` `caseSignal`); Ask Dapty's stream takes that
signal, so closing a case stops it too. E2E `se-flow-5x` "stops a read in
flight at once, long before its time limit": a stalled Re-check read is
dropped within 2 s of Close, well before 10 s.

**3. Page readers and storage.**
- No customer code runs: the page readers read data properties only (a
  getter on `__APTY_PLAYER_CONFIG__`, its fields, `aptyAugmentation` or a
  window path would be customer code, O-4), and Session/LocalStorage user
  IDs are read in the isolated world, where page-patched built-ins do not
  reach. acorn only parses; the regex worker keeps its 50 ms budget.
- Nothing the case read is stored. A storage search after a case found the
  content files' segment names, selectors and workflow IDs in two places,
  both now fixed: the panel's stored conversation and the agent's stored
  history kept the case tools' results. `withoutCaseContent` (agent-core
  `case-content.ts` for the history, `conversation-storage.ts` for the
  panel) replaces the result of `run_diagnosis`, `case_intake`,
  `lookup_content`, `ask_ai_anyway`, `resolve_apty_context`,
  `list_apty_files` and `fetch_apty_file` with a note when it is written;
  the open panel keeps it in memory. A reopened chat shows "Not kept: …
  Ask again to run the check." where the card was.
- Follow-up (the automated security review of `2d4ef33`): the Apty evidence
  tools' results hold what was read from the page or the Apty Client too,
  so `CASE_CONTENT_TOOLS` also lists `get_evidence_json`,
  `get_apty_page_logs`, the five `get_apty_*_diagnostics` tools,
  `inspect_extension_network` and `list_extension_network_resources`. With
  the old list, 5 new `storage.test.ts` cases fail. Other tools' results
  (page text, screenshots in an ordinary chat) are kept as PRIVACY.md
  says; a deny-by-default list is a question for the owner.
- The case record (A13) held the environment's name (a value from the
  content files), and the SE's symptom kept the item's name and any IDs the
  SE typed. The recorder no longer records the environment (the support
  bundle asks the SE for it, as it did when absent) and strips from the
  symptom quoted spans, the name the check was given (also from a first
  symptom recorded before the check named the item), UUIDs, a value with a
  digit after "tenant", "application", "environment" or "user" (4.x keys,
  numbers, user IDs) and numbers of four digits or more.
- The storage search starts from emptied IndexedDB stores, so it reads only
  what its own case wrote: an earlier test's SE typed the tenant's ID into
  the chat, and the SE's own message is stored with the chat by design.
- Everything sent to a model goes through the deny list and masking: file
  bodies on the deny list are never requested (`content-source.test.ts`
  "requests nothing on the body deny list"); Ask AI anyway's prompt goes
  through the chat's outbound filters (`ask-ai-slots.test.ts` "sends the
  prompt the outbound filters leave…") and frames fetched text per A8
  (`answer.test.ts`); Ask Dapty's question is redacted (`client.ts`).

**Residuals (by design or out of scope, for the owner):**
- In the main world a page can still patch `Object.getOwnPropertyDescriptor`
  or hand a Proxy, whose traps run on a descriptor read. The isolated world
  cannot see page globals, so the main-world reads stay, bounded.
- A user ID held behind a getter now reads as absent, so the SE is asked.
- `chrome.scripting.executeScript` page reads cannot be aborted; each is
  short and bounded.
- Kept as PRIVACY.md documents: the site's hostname on a stored
  conversation and a case (`siteHost`, `tabHost`), the per-host version
  memory (`apty_kb_site_versions`), the SE's own message and the chat
  title, and other tools' results in the agent history.
- `diagnosticEndpoint` is a pre-Phase-1, non-Apty feature.

**5. Dead code (knip).** `npx knip --strict` (production mode) listed 22
unused exports and 6 types; plain `npx knip` listed 19 exports, 4 types
and one file. Each was checked by hand:
- **Deleted, nothing reaches it:** the `frames4x` pack and its
  `Frames4xInput` (`frames-4x.ts`). `flow-4x.ts` calls `frameFindings`
  directly, and nothing imported the pack.
- **Not dead, kept:** `runFlow4x`, `runLoad4x` and `runWorkflow5x` are
  each pack's `run` (`flow4x`, `load4x` from `case-4x.ts`; `workflow5x`
  from `case-answer.ts`), and `packAsGroup` is called in
  `case-answer.ts:269`. Deleting them would delete the live rule logic.
  These, and `throughFilters`, `MAX_PARALLEL_FILES`, `filesOfCase`,
  `before522`, `matchingApplications`, `shortidValid` and
  `segmentJsResultProblem`, are reached in production and imported by
  their tests by name, so they are tagged `@internal` (knip.json's rule
  for exports kept for tests).
- **Export dropped, used only in its own file:** `formatDateTime`,
  `providerSchemaMiddleware`, `KbPackFetchRecord`, `runOf` (a test
  fixture), `readDaptyTurnsInPage`, the widget reader's duplicate
  `RawDaptyDomTurn`, `clientIdInPage`, `MAX_REPLAY_CASE_BYTES`,
  `FIXTURE_STUB`, `MODEL_A_DEFAULT`, `ModelAPolicy`, `askAiOffered`,
  `versionedQuestion`, `FLOW_FILES_4X`, `LOAD_FILES_4X`,
  `MAX_RULE_ELEMENTS`, `readPage4xInPage`, `ReadOtherList`,
  `Flow4xInput`, `Load4xInput`, `Workflow5xInput`.
- **Kept:** `serializeEvidence` (a test reads it through a namespace
  import, which knip does not see; already `@internal`), and
  `tooling/e2e/spikes/webrequest-cross-extension.spike.mjs`, a manual
  spike its header says how to run and `docs/archive/DECISIONS.md` cites.

After: `npx knip --strict` reports nothing but configuration hints; plain
`npx knip` reports the spike only. The full unit suites pass (agent-core
1057, browser-runtime 2908, ui 550, extension 834).
