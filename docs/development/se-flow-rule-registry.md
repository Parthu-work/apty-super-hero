# SE flow: demoting a rule from the pilot's marks (WP13)

Every issue the Agent lists under "Issues found" carries a **Was this
right?** mark (Yes / No). The SEs' marks decide whether a rule stays an
issue or becomes a **possible cause to check**. The owner makes that
change with `tooling/scripts/rule-registry.mjs`. Nothing changes on its
own: a rule moves only when the owner runs the script and commits its
output.

## What the marks are on

- **Issues only.** Each issue in the case result, and each cause on a
  check card, has the mark. A possible cause, a row left "?" ("Not
  checked") and a passed row have none.
- **Every rule family.** The SE-flow E2E suites (phases 1 to 3, 4.x and
  5.x) assert this on every case they run: each issue has a mark and no
  possible cause has one (`assertCleanCase` in
  `tooling/e2e/se-flow-kit.mjs`).
- **On the device only.** A mark is saved with the case on the SE's
  device. It leaves the device only in the export below.

## 1. Collect the CSVs

Each SE exports their marks:

1. In the Agent, open **Settings → General**, to the card **Pilot
   measures on this device**.
2. Click **Export rule precision (CSV)**.
3. Review the file in the dialog and save it.

The file has one row per rule that SE marked, with rule IDs and numbers
only (no question, card text, site or user):

```csv
rule,marks,correct,precision
LN5-L5-05,25,25,1.000
TP5-T5-04,20,15,0.750
```

`correct` is the number of marks that said Yes. The `precision` column is
for reading only: the script works it out again from `marks` and
`correct`.

## 2. Run the script

Pass **every** SE's file, from the whole pilot so far, each with `--csv`:

```bash
node tooling/scripts/rule-registry.mjs --csv se-1.csv --csv se-2.csv --csv se-3.csv
```

- It adds up `marks` and `correct` per rule across all the files.
- It demotes a rule that has **at least 20 marks** and a **precision below
  99%** (`correct / marks < 0.99`).
- Every other rule stays active, including any rule with fewer than 20
  marks, whatever its precision.
- These thresholds are agent-core's `DEMOTION`
  (`packages/agent-core/src/apty/coverage/registry.ts`). A unit test keeps
  the script's copy equal to it.

The script rewrites
`packages/agent-core/src/apty/coverage/registry-data.ts` and prints the
result:

```text
1 rule(s) demoted to candidate: TP5-T5-04
```

The file is rebuilt from scratch from the CSVs you pass, so it holds only
what those marks show. Passing only this week's file would undo earlier
demotions. To bring a rule back, run the script again with all the CSVs:
once the rule's summed precision is 99% or more, it leaves the list.

A file that is not a precision export is refused, and nothing is written:

- the header must start `rule,marks,correct`;
- every row needs a rule ID, whole-number marks, and `correct` between 0
  and `marks`.

### Try it without changing the registry

`--out <file>` writes the registry to another file and leaves
agent-core's file as it is:

```bash
node tooling/scripts/rule-registry.mjs --csv se-1.csv --out /tmp/registry-data.ts
```

## 3. Commit and release

1. Check the change with `git diff packages/agent-core/src/apty/coverage/registry-data.ts`.
2. Run `npm run preflight`.
3. Commit the file with the list of demoted rules in the message.
4. The change reaches the SEs in the next extension release.

## What a demoted rule looks like

When a demoted rule's finding comes up:

- It is listed under **Possible causes to check**, never under "Issues
  found", and it has no Was this right? mark.
- On the check card, it is dropped from the causes when other causes
  remain. The rule's ID does not appear on the card.
- When it was the check's only cause, the card's verdict becomes "Needs a
  check in the browser" ("The files show no blocker. What is left is
  decided in the browser.").
- The case header follows the issues that remain. If another rule still
  finds an issue, the case says "Cause found".

`tooling/e2e/rule-demotion.e2e.test.mjs` tests this whole path:

1. It writes a synthetic CSV: TP5-T5-04 with 15 of 20 marks right, and
   LN5-L5-05 with 25 of 25.
2. It runs the script with `--out`.
3. It builds a test extension from that registry. The Vite alias reads
   `APTY_E2E_RULE_REGISTRY` only in the E2E seam build.
4. On the synthetic 5.x tenant it checks that:
   - TP5-T5-04 is a possible cause, with no mark, and not on the check card;
   - LN5-L5-05 stays an issue, with its mark.
