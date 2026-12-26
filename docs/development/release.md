# Release checklist (SE flow)

The short list to tick before a release that carries the SE checks. The
mechanics of each step (the workflow, the two zips, the Web Store upload)
are in [`RELEASING.md`](RELEASING.md).

- [ ] **Apty drift first.** In the read-only apty-dap checkout, fetch each
      release branch by name (read only; the checkout is not moved):

      ```bash
      git -C ../apty-dap fetch origin refs/heads/rc-5.2.4:refs/remotes/origin/rc-5.2.4
      ```

      Then run both audits:

      ```bash
      npm run audit:apty-coverage
      ```

      ```bash
      npm run audit:apty-drift
      ```

      `audit:apty-coverage` (the pins) must pass. A watched commit a release
      branch now holds fails the run when its row must change (W5-51, A5-06):
      change that row, release-gated, before releasing. A "released: … re-read"
      line names a row to read again. `audit:apty-drift` compares the
      checkouts' heads: a changed range there names the conditions to
      re-verify before moving the pins (`coverage.md`).
- [ ] **The golden set.** `npm run golden`: nothing confidently wrong, at
      least 90% right; update
      [`READINESS.md`](../release/READINESS.md) with what was measured.
- [ ] **Version bump.** The same `X.Y.Z` in
      `apps/browser-extension/manifest.json` and
      `apps/browser-extension/package.json`; the `CHANGELOG.md` entries under
      that version.
- [ ] **Build the zip.** `npm run release:dry-run` leaves
      `apty-agent-vX.Y.Z.zip` (with the manifest `key`) and
      `apty-agent-vX.Y.Z-webstore.zip` (without it) in
      `/tmp/release-dry-run/release/`.
- [ ] **The fixed extension ID.** The manifest `key` gives the Agent the ID
      `bpiondflhhdplemamgggcdajclmoeple` (`AGENT_EXTENSION_ID` in
      `tooling/e2e/harness.mjs`); the release workflow checks it
      (`tooling/scripts/check-extension-id.mjs`), and
      `npm run audit:extension-ids` checks every document that lists it.
- [ ] **Load it in Chrome and Edge.** `chrome://extensions` and
      `edge://extensions`, Developer mode, **Load unpacked** on the unzipped
      `apty-agent-vX.Y.Z.zip`; the ID shown is the one above. Run
      [`docs/release/SMOKE_TEST.md`](../release/SMOKE_TEST.md) in both.
- [ ] **The built-in KB.** A workflow case asks Apty's own KB, the only
      one (owner U-2; `BUILT_IN_ASK_DAPTY` in agent-core `org-policy.ts`).
      A policy that still sets `askDapty` or `askDaptyWhen` is refused:
      [`ORG_POLICY.md`](../security/ORG_POLICY.md).
- [ ] **The suites.** `npm run preflight` and `npm run test:e2e` on the
      release build, and the Ask Dapty checklist in
      [`RELEASING.md`](RELEASING.md#ask-dapty-release-checklist).
- [ ] **The owner-run live checks**, when a tenant is given:
      [`se-flow-real-tenant.md`](se-flow-real-tenant.md). Never in CI.
