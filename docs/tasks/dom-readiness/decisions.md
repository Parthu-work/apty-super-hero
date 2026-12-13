# DOM Readiness DR1: decisions

Each decision is **Proposed** until the owner confirms or changes it. The
design behind them is
[`dom-readiness-design.md`](../../development/dom-readiness-design.md); the
work plan is [`FIXES-DR1.md`](FIXES-DR1.md) as amended by
[`MASTER-DR1.md`](MASTER-DR1.md).

## D-DR1: no readiness grade without fresh-document persistence

A score needs at least one `fresh-document` run, proven by a changed
`performance.timeOrigin` and a `navigation.type` of `navigate` or `reload`.
Without it, D1 Persistence is "not measured" and the result is a **Quick
scan**: the other five dimensions with their values, no grade, and the
evidence state `PARTIAL_EVIDENCE`. The fixed 60 used when stability was not
tracked is removed from the DR1 score.

## D-DR2: Baseline is 5.x defaults plus the preset, or the tenant's config

The Baseline configuration is the 5.x defaults merged with the
application-type preset (through the `mergeDomConfig` port), or with the
tenant's current DOM config when the SE imports it. When both are known
the tenant config is merged over the preset, as 5.x builds an
application's effective config (apty-dap migration 1790873963098). The
presets are the eleven rows apty-dap seeds (`application-presets.ts`,
generated); DYNAMICS365 and SERVICE_NOW have none, so they give the
defaults. Preset functions (Infor's `ignoreSelector*Function`) are never
run: the page names them and the score leaves them out. `AUDIT_DES_CONFIG`
survives only as a labelled "assumed configured" variant for comparison.
With the flag off, the legacy score already runs under the Baseline
(`scoreModel: "legacy-b10"`, B10).

## D-DR3: dimension weights, unverified until calibrated

D1 Persistence 30, D2 Anchor quality 25, D3 Reachability 15, D4 Screen
identifiability 10, D5 Interaction and timing 10, D6 Semantics and locale 10.
Every coefficient lives in the registry
(`browser-runtime/src/apty/dom-readiness/thresholds.ts`) with `verified:
false` until Part K fits it.

## D-DR4: gates G1–G5 cap the grade at Blocked

Closed shadow DOM (G1), a frame the player cannot reach in injected mode
(G2), a CSP that blocks the Apty script host (G3), a pointer-driven canvas
covering at least 30% of the viewport (G4), and a wrong-target share above
2% (G5). A gate is never averaged into the number.

## D-DR5: verification is on by default and can be skipped

Verification costs two extra fresh-document visits per state. The SE can
skip it; rules then stay "not verified" and there is no Configured score.

## D-DR6: `maxZIndex` is never exported

5.x does not read it (apty-dap `apty-export` review: the field is unused at
runtime).

## D-DR7: Attribute Value rules on `name` go to manual review

5.x reads the keys `name` and `selection` as attribute-name tests, so a
value rule on the `name` attribute cannot be expressed. It is offered for
manual review with a suggested alternative.

## D-DR8: the kept capture is minimised

The capture kept on the device holds verbatim only identifier-shaped values;
everything else becomes a shape token (`#h:<hash>:<shape>`).

**Masked content and destructive keywords (B5).** The click-safety check now
reads text inside privacy-masked containers, in the frame only. A
"destructive" verdict on masked content still reveals that the content holds
one of the keywords. The check therefore returns the verdict alone, never the
keyword, and nothing about the text leaves the frame.

## D-DR9: DOM Config and DOM Health share one capture

A run started on either page can feed both. "Use DOM Config's proposal" on
the DOM Health page scores the held proposal; "Score this proposal" on the
DOM Config page opens it there.

## D-DR10: rollout behind `domReadinessV2`, with versioned scores

- The org-policy flag `domReadinessV2` is off by default.
  - Off: the legacy score with the Part B fixes.
  - On: the DR1 score and DOM Config v2 (verification, export v2, drift).
- D-DR5's "skip verification" setting stays separate from the flag.
- Every result carries `scoreModel`: `legacy`, `legacy-b10` or `dr1`. Scores
  are never compared, and no uplift is shown, across models.
- The legacy kernels are kept until the flag is on by default.
- CI gates speed on deterministic counters (elements walked, selector
  computations, configs checked per state), failing on a rise of more than
  25%. Wall-clock times are reported, not gated.

## D-DR11: pilot exit criteria for turning the flag on by default

From [`dom-readiness-pilot.md`](../../development/dom-readiness-pilot.md): at
least 3 applications from at least 2 framework families, with all of:

- no gate false positives;
- no default-on rule harmed anything in drift checks;
- applications with a Configured score of 80 or more have at most 5% broken
  steps in the following release.

`tooling/scripts/dom-readiness-pilot-report.mjs` evaluates these from the
pilot records; its `D_DR11` constant holds the values above and changes only
with this entry.

## D-DR12: q is compared only where both selections find the element

The design (5.3, step 2) counts an element as rescued when its D1 credit or
`q` rises under `B+k`, and as harmed when either falls. Read literally, a
rule that stops a per-load id (React `:r1:`) from being stored, so 5.x
falls back to a selector that does find the element on the next load, is
both: credit rises from not-resolved to positional, and `q` falls from an
id anchor to a positional one. That rule could then never be accepted, nor
even reviewed, although it is the rule such applications need most.

`q` is therefore compared only when neither selection misses the element
(`WRONG_TARGET`, `NOT_RESOLVED`, `HOST_NOT_RESOLVED`): an anchor that does
not find its element on the next load has no quality to lose. Credit is
compared as before, and an element whose selections both find it can still
rise and fall at once (an ambiguous match made unique by a weaker anchor).
Implemented in `outcomeChange` (`apty/dom-verify/select-rules.ts`).
