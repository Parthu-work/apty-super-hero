# Readiness record

What has been measured, and what has not. A line is **met** only with
evidence someone can repeat; an estimate is never evidence. Update it in the
pull request that changes the evidence.

Last updated: 2026-12-27, with the last pull request of the "answer any
problem from one sentence" work (WP0 to WP10). Those pull requests are open
and stacked; the numbers below hold once all of them are merged.

**Gate A: not met. Gate B: not met.**

## Gate A: the SE pilot

| Condition | State | Evidence |
| --- | --- | --- |
| PRs 1 to 3 merged, CI green | met | [PR 1](https://github.com/Parthu-work/apty-super-hero/pull/155), [PR 2](https://github.com/Parthu-work/apty-super-hero/pull/156) and [PR 3](https://github.com/Parthu-work/apty-super-hero/pull/157) are merged; CI passed on `main` after each of the last two (b5cc459, 3136a9c) |
| WP0 to WP10 merged, CI green | not met | Open. A person merges them, in order |
| The routing corpus meets its bar | met | `kb-phrasings` in the unit tests: no wording misrouted, and the direct share above its floor |
| Golden set: nothing confidently wrong, at least 90% right | partial | `npm run golden`: 297 of 297 right, 0 safe misses, 0 confidently wrong. Synthetic tenants only, and the wordings are known: see below |
| Live tickets: at least 85% right, at most 2% wrong | not measured | No live run yet; [ACCURACY.md](ACCURACY.md#results) is empty |
| Feedback on every diagnosis answer | partial | Built; unit tests and `feedback.e2e` pass. No SE has used it |
| Kill switch | partial | Built; unit tests cover the card, the streamed rows, the result and the model's transcript. Not yet used through a real managed policy |
| Support runbook with the intake template | met | [support-runbook.md](../support-runbook.md#intake-template) |
| SE guide | met | [se-guide.md](../se-guide.md), for the checks in this tree |

### Wording nobody tuned for

The golden set's wordings were in view while the patterns were written, so
its score says little about new ones. These sets hold 150 made-up support
questions each, half for 4.x and half for 5.x: 110 about something a page
shows and 40 about something no page shows. A model that saw neither the code
nor the patterns wrote each one. Each was scored once, with no AI key, before
anyone read it. The expected answers were written before the run and never
changed.

| Measure | Set C, during WP6 | Set D, during WP9 | Set E, after WP9 | Set F, at the end | Target |
| --- | --- | --- | --- | --- | --- |
| Starts the right check, question or hand-off | 126 (84%) | 117 (78%) | 136 (91%) | 122 (81%) | at least 75% |
| Right hand-off topic, of 40 | 31 (78%) | 26 (65%) | 37 (93%) | 32 (80%) | at least 80% |
| Page problem handed off, of 110 | 0 | 2 (2%) | 1 (1%) | 0 | at most 2% |
| States a false cause | 0 | 1 | 0 | 0 | 0 |
| Published item called unpublished | 0 | 0 | 0 | 0 | 0 |

What D showed was fixed before E was scored. E and F were scored once and have
not been read; no routing pattern changed between them. Expect a new wording to
start right in 8 or 9 of 10 cases; hand-offs on F only just reach the bar.
Most of the rest end in the guided picker. "Right start" means that the
right check, question or hand-off began, not that a cause was found: these
tenants are healthy, so any cause stated is false. The sets that have been
read since are in `tooling/golden/sets/`, and CI fails if they get worse:

```bash
node tooling/scripts/question-sets.mjs tooling/golden/sets/seen.json tooling/golden/sets/retired.json
```

### Broken content

`npm run faults` breaks every field of every content file once, on a
synthetic tenant of each version, and compares each answer with the reviewed
one: 1,000 faults on 5.x, 363 on 4.x, nothing false. It also asks healthy
tenants every question (no cause stated) and 14 problems in 12 wordings with
12 awkward names. Eight faults have no answer yet; the run lists them as gaps.

Of the 36 faults a move from 4.x to 5.x leaves behind, 36 are named or handed
to the right place (`tooling/golden/cases-migration.mjs`).

### Time and requests

179 checks in the browser tests, on a machine that ran other tests at the same
time:

| Measure | Median | 95th percentile | Highest | Limit |
| --- | --- | --- | --- | --- |
| Content files asked for | 16 | 23 | 34 | 40 |
| Files asked for at once | 1 | 1 | 1 | 6 |
| First row shown | 0.4 s | 3.2 s | 7.2 s | none set |
| Result shown | 1.4 s | 7.6 s | 16.9 s | none set |

The slowest results watch the page for an element that never comes. Two checks
go over the size limit for one file: their tests serve an oversized file on
purpose, and the answer says that it was not read.

Compared with `main` before this work, on 58 questions both could check: 18.4
files on average instead of 17.9, 26 at most instead of 28. The 13 questions
that read more need it for a cause they can now name: `popup.json` and
`knowledge-content.json` for what a launcher or a step button opens,
`theme.json` and `themes/default-themes.json` for the widget's look on 5.x,
`custom-css.css` and `tenant-config.json` for the widget on 4.x, and the name
files of the other kinds for an item called by the wrong kind.

To repeat it (about 45 minutes):

```bash
SE_FLOW_BUDGETS=/tmp/budgets.jsonl node --test --test-concurrency=1 tooling/e2e/se-flow-*.e2e.test.mjs
```

```bash
npm run report:se-flow-budgets -- /tmp/budgets.jsonl
```

### Earlier sets, hand-offs only

Three smaller sets, written the same way before this work, each scored once
before the patterns changed because of it:

| Set | Topics the page cannot show: right topic | Wrong topic | Page problems wrongly handed off |
| --- | --- | --- | --- |
| 1 (85 questions), before any change | 10 of 60 | 1 | 2 of 25 |
| 2 (90 questions), after the first change | 35 of 60 | 2 | 4 of 30 |
| 3 (60 page problems), after the second | not asked | not asked | 6 of 60 |

### That the set can fail

Each rule was broken by hand in the working tree, the set was run, and the
rule was restored:

| Broken | Result |
| --- | --- |
| A 4.x launcher's name looked up among the workflows again | 3 confidently wrong, exit 1 |
| The two loader messages (LOG-03a, LOG-03b) made one | 2 confidently wrong, exit 1 |
| The invalid-pattern gate moved from 5.2.5 to 5.2.4 | 1 confidently wrong, exit 1 |

## Gate B: the whole organization

| Condition | State | Evidence |
| --- | --- | --- |
| Gate A, and PR 4 merged | not met | [PR 4](https://github.com/Parthu-work/apty-super-hero/pull/158) is merged; Gate A is not met, see above |
| `allowPersonalKeys: false` tested, and the example policy validates | met | `org-policy.e2e`: a stored personal key sends no request. `policy.test.mjs` validates [the example](enterprise-policy.example.json) in every generated format |
| The security record reviewed | not met | Written ([DATA_FLOW.md](../security/DATA_FLOW.md#data-that-leaves-the-browser), [SECURITY_AUDIT.md](../security/SECURITY_AUDIT.md)); no second person has reviewed it |
| The deployment guide tested on managed Chrome and Edge | not met | [ENTERPRISE_DEPLOY.md](ENTERPRISE_DEPLOY.md) has not been followed on a managed machine |
| Upkeep roles assigned | not met | [KB_AND_RELEASE_UPKEEP.md](../development/KB_AND_RELEASE_UPKEEP.md#roles) names no one |
| Live tickets: at least 90% right, under 1% wrong, in two releases in a row | not measured | No live run yet |
