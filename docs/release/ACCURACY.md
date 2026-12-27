# Measuring accuracy on real tickets

Two measures decide whether the Agent is good enough to roll out: the golden
set and live tickets. A third, wordings nobody tuned for, says how far the
golden set can be trusted. This page says how each is taken and holds the live
results; the synthetic ones are in [READINESS.md](READINESS.md).

## 1. The golden set (synthetic, automatic)

`npm run golden` asks the Agent's own answer path the questions in
[`tooling/golden/`](../../tooling/golden/cases.mjs), each in at least two
wordings, against made-up tenants, and scores the worst wording:

| Outcome | Means |
| --- | --- |
| right | The expected check ran and gave the expected finding |
| safe miss | It did not give the finding, and said nothing false |
| confidently wrong | It stated a cause that is not the cause, or cleared what is broken |

It fails when anything is confidently wrong, when a known trap (a verdict
that was once wrong) is not right, or when fewer than 90% are right. A case
whose feature is not built yet has `needs` and is counted as "not yet run",
never as a pass. CI runs the set as its own job; `npm run preflight` runs
the traps.

The golden set shows that the Agent does what we wrote down. It cannot show
that what we wrote down is what customers meet: that is the next measure.

### New wordings (synthetic, by hand)

A set of 150 questions shows what the golden set cannot: how the Agent reads
sentences its patterns were not written for. To take a new one:

1. Have someone, or a model, that has seen neither the code nor the golden set
   write the questions and the expected start of each, for the tenants in
   [`tooling/golden/busy.mjs`](../../tooling/golden/busy.mjs). Use made-up
   names only.
2. Score it once and write down the totals. Do not use `--misses`:

```bash
node tooling/scripts/question-sets.mjs <set.json>
```

3. Once anyone reads what it got wrong, it is no longer new. Add it to
   `tooling/golden/sets/retired.json`, where CI keeps it from getting worse, and
   write another before the next measure.

Never change an expected answer to raise the score.

## 2. Live tickets (by hand)

### What to take

50 closed support tickets whose cause a person has confirmed:

- at least 20 for 4.x and 20 for 5.x;
- the newest first, without choosing: skip one only when it is not about
  the widget, content or a script in a page, or when nobody recorded the
  cause. Count what you skip, with the reason;
- none that was used to write or correct a check.

### How to run one

1. Someone who knows the cause writes it down first, as a rule id or
   hand-off id, or "no check covers this".
2. Another SE, who does not know it, opens the affected page (or a copy that
   shows the fault), types the customer's sentence as it stands in the
   ticket, and answers the intake if asked. One try, no rewording.
3. Compare the first answer with the cause:

| Score | When |
| --- | --- |
| right | It names the cause, or hands the topic to the right place |
| safe miss | It names no cause, or lists it only as one to check |
| wrong | It states another cause, or says the broken thing is fine |

4. For a wrong one, press the thumbs down and copy the report (rule ids and
   version numbers only) into an issue.

### What to write here

Counts only. No ticket number, customer, host, item name, sentence or
screenshot goes into this repository, and none goes into the issue.

### Results

No live run has been done. The table stays empty until one is.

| Release | Date | Version | Tickets | Skipped | Right | Safe miss | Wrong | Right % | Wrong % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | 4.x | | | | | | | |
| | | 5.x | | | | | | | |

The bars are in [READINESS.md](READINESS.md): at least 85% right and at
most 2% wrong for the pilot; at least 90% and under 1%, in two releases in a
row, for the whole organization.

With 50 tickets, one wrong answer is 2%. Read "under 1%" on 100 tickets or
more, over the two releases together.
