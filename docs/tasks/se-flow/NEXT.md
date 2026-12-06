# SE flow: next step

Read this first. Then read only the step of `CONTINUE.md` §6 named below,
and `CONTINUE.md` §3 (rules). Open other docs by section only; never read
`docs/development/coverage-manifest.json` whole (query it with `node -e`).

## Head

`phase1-4x` after `a2bd350c` (C12). Done this session: C11-1
(`444f06fc`), C9-1 (`65e903e7`), A2 (`4f440869`), B7 hardening
(`cf318a3e`), C12 removals (`a2bd350c`).

## Exact next step

Step 6, C13 (U-5) English only: remove `packages/ui/src/i18n/locales/zh.json`,
`SUPPORTED_LANGUAGES` (`packages/ui/src/i18n/index.ts:7`), browser-language
detection, the zh tests (`*.zh.test.tsx`) and the zh parts of the
preflight tests; make the Chinese default chat title in
`conversation-storage.ts` English; replace the en/zh parity test with a
framework test (also fail on an unused en key: the C12 scan is
`/tmp`-only, see the C12 inventory); drop zh-copy requirements from docs
and prompts (record in review §4); run the i18n audit.

## Open owner items (CONTINUE.md §6)

1–5. ~~C9-1, C11-1, A2, B7, C12 removals~~ done.
   C12 owner question (F1 Client record UI, F2 Get evidence, F3 HAR
   check page) asked in the C12 REPORT; keep that UI until answered.
6. C13 (U-5) English only.
7. C14 (U-6) flow walk, symptom × version × step.
8. C15 (U-7) parity, S-SAVE on 4.x, `notInVersion`. Verified read-only:
   4.x has NO reminders (no "remind" in apty-assist @bbb4cbc5); 5.x player
   has NO onboarding (none in app-player, tool-items-components,
   contracts/dap @3f3adba8); 4.x HAS checklists
   (`player3.0/src/shared/types/common-models.types.ts:310-319`
   `ToolsCompletion.Checklists`, `user-identification.effects.ts:236`),
   so no `notInVersion` for 4.x checklists.
9. D: full E2E with budgets, preflight, coverage audit, §9, hand-test.

## Doc sections

- `ALL-FEATURES-REVIEW.md` "B7 hardening", "C12 (U-4) inventory", §4, §6.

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
