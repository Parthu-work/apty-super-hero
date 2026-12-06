# SE flow: next step

Read this first. Then read only the step of `CONTINUE.md` §6 named below,
and `CONTINUE.md` §3 (rules). Open other docs by section only; never read
`docs/development/coverage-manifest.json` whole (query it with `node -e`).

## Head

`phase1-4x` after C15 push 1: the B7 follow-up (`ea407322`), F1 Client
card hidden with the record off (`7358a87e`), the owner's 2026-12-06
answers in review §4. Earlier: C11-1, C9-1, A2, B7, C12, C13, C14.

## Exact next step

C15 push 2, the version names (owner C15 step 4, review §4):
- 4.x "onboarding" ≡ 5.x "checklists", cited: 4.x `onboarding.json`
  (apty-assist `player3.0/src/shared/helpers/cdn-helpers.ts:13`),
  `OnBoardingTask` (`common-models.types.ts:219-229`), progress kept as
  `checklists`/`checklistsProgress` (`user-identification.effects.ts:236-270`);
  5.x `checklist.json` (apty-dap `cdn-api/.../application-environment-files.ts:197`),
  `checklist.schemas.ts:20-48`, `checklist-user-preference.service.ts:50-56`.
  The earlier "4.x has checklists" was this onboarding feature.
- 5.x S-ONBOARD → the S-CHECKLIST checks, "In Apty 5.x this is called
  checklists"; 4.x S-CHECKLIST → the S-ONBOARD checks. Version shown.
  Fail-then-pass for 5.x S-ONBOARD's definite ✗; E2E for "checklist" and
  "onboarding" wording on both versions.
- 4.x S-REMIND: no reminder/nudge/snooze in `player3.0/src` @bbb4cbc5 →
  `notInVersion`, closest NOT VERIFIED (recurring announcements,
  `announcements.effects.ts:295-312`); no checks, no model call; E2E.
Push 3: 4.x edge-case E2E (empty, huge, no matching environment) in
`se-flow-phase3-4x`; "5.x only" texts; `checkPack.getFiles` on 5.x pages;
4.x S-SAVE rows. Push 4: the parity table (with the name mappings) and
parity E2E. Then D.

## Open owner items (CONTINUE.md §6)

1–7. ~~C9-1, C11-1, A2, B7, C12, C13, C14~~ done and verified. C12
   F1/F2/F3: KEEP (review §4); F1's hide done.
8. C15 (U-7): in progress (push 1 done).
9. D: full E2E with budgets, preflight, coverage audit, §9, hand-test.

## Doc sections

- `ALL-FEATURES-REVIEW.md` "B7 hardening", "C12 (U-4) inventory",
  "C14 (U-6)", §4, §6.

## Facts to keep (CONTINUE.md §4)

- Never stash, edit or rebuild while a push's pre-push preflight runs.
  Batch 2–3 commits per push.
- Rebuild `@apty/agent-core` before browser-runtime tests. Run tsc alone
  if memory runs out. Run timing E2E files on their own.
- The typos hook rewrites regex fragments and real Apty misspellings;
  check every rewrite; allowlist in `.typos.toml` with the Apty line.
- E2E browsers get a give-up from `https://api.app.apty.ai/**`; the fake
  KB only via the seam key `apty-e2e-ask-dapty` (production build fails
  if it contains it).
- New rule families: a `FAMILY_LAYER` entry and a manifest entry.
- `npm run audit:apty-coverage` must pass (reach audit included).
- Knip: test-only exports get `@internal`; never delete them.
- `BUILT_IN_ASK_DAPTY` (agent-core `config/org-policy.ts`) is the only KB.
- Extension ID `bpiondflhhdplemamgggcdajclmoeple`.
- 5.x unpublished file: `200` with `{"status":404,"message":"Not Found"}`;
  4.x NOT VERIFIED.
- The kept checklist rides on the completed `run_diagnosis` output,
  masked, stored without customer text.
- Apty pins: apty-dap `3f3adba8` (= `rc-5.2.4` ranges), apty-assist
  `bbb4cbc5`. Read with `git show <pin>:<path>`.
