# Content Mapping: design (4.x and 5.x)

**Status:** Proposed. **Owner:** to be confirmed.
**Goal:** an SE uploads a customer's sheet of workflows and their steps. The
Agent reports which of those workflows and steps already exist as Apty
content in the tenant, how much of each one is covered, and what is missing.
It works for 4.x and 5.x tenants.

The design is app-agnostic. The first sheets are expected to be Infor
process lists; the repo already carries an Infor DOM preset.

---

## 1. What "100% accurate" can and cannot mean

The task has two halves, and they reach different accuracy.

| Half | Can it be 100%? | How |
|---|---|---|
| **Inventory**: reading every workflow and step that exists in the tenant | **Yes, provably**, for the source being read | Deterministic, exhaustive reads of the files and APIs the player itself uses. No sampling, no LLM retrieval. Anything that could not be read is listed under **Not checked**, never silently skipped. |
| **Matching**: deciding that sheet row "Raise PO header" is Apty step "Enter Purchase Order header details" | **No algorithm or model is 100% on free text.** What *can* be guaranteed is **zero unflagged errors**. | Tiered matching. Only exact and normalised matches are auto-accepted. Every fuzzy or semantic match is shown as **Needs review** with its evidence, and the SE confirms or rejects it in one click. |

The guarantee to sell is therefore:

> Every **Present** verdict points at a real workflow or step ID with the
> matching text shown. Nothing is reported **Missing** while a plausible
> candidate exists: such cases are **Needs review**. Anything the Agent could
> not read is **Not checked**, never Missing.

This is the same ✓ / ✗ / ? discipline the existing check packs use
(`case-run` rows, `docs/se-guide.md`). After SE review, the report is 100%
by construction: an SE has either accepted each uncertain row or it was
deterministic. Accuracy is measured with a gold set (§10).

**Why not one LLM tool call per sheet row.** The obvious design ("for each
row, the model calls `fetch_apty_file(flow.json)` and decides") is the one
that cannot be accurate:
- it is non-deterministic, so two runs can give two reports;
- the model sees a summarised body capped at 8000 characters
  (`MAX_INLINE_BODY_CHARS`), so it is not exhaustive;
- it costs N×M tokens;
- it needs an AI key, which the SE pilot does not assume.

The model therefore only touches the small residue of ambiguous pairs, and
only as an optional judge (§7.4).

---

## 2. What already exists that we reuse

| Need | Existing piece (apty-super-hero) |
|---|---|
| Find tenant, content URL, application and environment from the customer's tab | Page probes `probes/tab-page.ts` and `page-readers.ts`; `resolveContext()` in `replay/content-source.ts:961-1100`; SE-given IDs via the intake card (`agent-core/src/apty/coverage/intake.ts`) |
| Version detection (4.x or 5.x) | `versionFromIds` (`agent-core/src/apty/versions/index.ts`), `playerVersionOf` (`diagnosis/pack-kit.ts:230`) |
| Fetching content files | Replay source `createReplaySource()`: GET, `credentials: "omit"`, conditional requests, dedup, host gate (`agent-core/src/apty/content-host.ts`), deny list and redaction |
| Allowed file paths | `replay/catalogue.ts`: `FILES_5X`, `FILES_4X`, `STEP_FILE` (`workflow-<id>.json` / `flow-<id>.json`) |
| Other applications in the tenant | `CdnResourceSource.fetchForApplication`, `readOtherApplicationList` (`diagnosis/apty-files.ts:457`) |
| Reading names per version | `namesOf` (5.x, `pack-kit.ts:62`), `flowNames` (4.x, `content-not-visible-4x.ts:82`), `itemsOf` (`lookup.ts:547-572`) |
| Name matching and closest names | `normalizedName` (`lookup.ts:402`), NFKC in `named-item.ts`, Dice and word coverage in `closest-names.ts` |
| Ambiguity resolution UX | `lookup.ts` `status: "ambiguous"` with `ask.options`, picked with one click (`choose`, `:729-748`) |
| No-model execution path | `LocalResponder` (`agent-core/src/types.ts:219`), called before the model in `apty-agent.ts:700-716`; allowed without an AI key (`send-gate.ts`) |
| Streaming result rows | `RowChannel` / `ChecklistRow` (`agent-core/src/case-run/rows.ts`), rendered by `packages/ui/src/components/case-run/*` |
| A file-driven tool page | HAR check page (`apps/browser-extension/.../har-check/har-check-page.tsx`) and DOM-config import panel |
| ZIP reading with caps | `fflate`, already a dependency, capped per decision v7 M4 |
| CSV writing | `csvCell` (`browser-runtime/src/case/feedback-store.ts:45`) |

**Gaps.**
- No spreadsheet parser exists.
- No code reads **step text** in either version: 5.x step `locales[].name` and `contentHTML`, 4.x step `title` and `fullContent`.
- The 4.x fixture `flow-18515.json` uses a plain-string `title`. The real file uses locale-keyed maps (see §3.1), so the fixture must be fixed.
- Per-case read budgets (25 MB, 5 MB per file) are sized for one item, not a tenant inventory.

---

## 3. Data sources: where workflows and steps live

### 3.1 Published content on the CDN (Source A, the default)

The SE reads the same public GETs the player makes, with no credentials.

| | 5.x (apty-dap) | 4.x (apty-assist) |
|---|---|---|
| Host | `client.<env>.apty.ai` | `client.<env>.apty.io` |
| App list per tenant | `tenant-<uuid>/app-urls.json` | `tenant-<key>/app-urls.json` |
| Locales | `tenant/app/application-locales.json` (codes) | `tenant/app/langs.json` (`{id, code, default}`): **needed to decode locale-id keys** |
| Workflow list (per env) | `tenant/app/env/workflow.json`: `[{ id, sourceId, locales:[{locale, name, description}], hideFromWidget, segmentIds, tagIds, versionNumber }]` (no steps) | `tenant/app/env/flow.json`: `[{ id, externalUniqueId, name:{"<localeId>": "..."}, description:{...}, hideInWidget, keywords, attachedRule }]` |
| Steps (per workflow) | `workflow-<sourceId>.json` (**sourceId, not id**): `[{ id, sourceId, order, stepType: ATTACHED/FLOATING/SPLIT, locales:[{locale, name, contentHTML, contentJSON, additionalDescription}], splitStep, ctas }]` | `flow-<flowId>.json`: `[{ id, index, externalUniqueId, title:{"<localeId>": "..."}, fullContent:{"<localeId>": "<h1>..</h1>.."}, isDecisionPoint, decisionPoint, stepType, CTA }]` |
| Step order | `order` (1-based; next step is `order + 1`) | Array order, equal to `index` (0-based) |
| Branch steps | `SPLIT` with `splitStep{flowId, stepId}`. `flowId` may be **another workflow**. | `isDecisionPoint` with `decisionPoint.actions[].bounceToStep{flowId, stepId}` |
| Step "text" | `name` is often auto-filled from the element label or "Step N". The real instruction is `contentHTML`. FLOATING steps keep it in `contentJSON.rows[].cells[].contentHTML`. | `title` is required and unique within a flow. `fullContent` is TinyMCE HTML, usually `<h1>title</h1>…` |

Sources: apty-dap
- `cdn-api/src/application-environment-files.ts:166,204-207`
- `workflow-step.schema.ts:33-55,250-257`
- `workflow-publish.service.ts:148-217`

apty-assist
- `server/src/flows/v5/repo/flows.repo.ts:871-895`
- `steps.repo.ts:487-509`
- `flows.service.ts:281-405`
- `player3.0/src/api/backend.ts:283,358-366`

**What Source A cannot see.**
1. **Drafts and unpublished workflows.** 5.x drafts have `versionNumber = null` and are never on the CDN. 4.x `deployment = 0`, or no `flows_publish` row for that environment.
2. **Environments other than the one read.** Each environment has its own `workflow.json` / `flow.json`, so the report must name its environment.
3. **4.x tenants with `publishingSystem` off.** The player then gets flows and steps from the Assist server (`publishing-4x.ts`), so the CDN files may be stale or missing. Today the Agent marks this NOT VERIFIED, and mapping must do the same.
4. **4.x locales dropped at publish.** A locale is removed from `name` and `fullContent` unless every non-decision step has content in it (`flows.service.ts:328-374`).
5. **Migrated 4.x→5.x content.** It is inserted as 5.x **drafts** and is invisible on the 5.x CDN until it is republished.

### 3.2 Authenticated authoring APIs (Source B, optional phase)

Source B is needed only when the question is "does the content exist at all,
including drafts", rather than "is it live in this environment".

| | 5.x | 4.x |
|---|---|---|
| Bulk names and steps | `GET /core-service/api/v1/dap/tenant/:t/application/:a/workflow/simple/list?version=draft` returns `{sourceId, name, versionNumber, steps:[{sourceId, order, stepType, name, locales}]}` for **all** workflows | `GET /assist/api/flows/v5/application/:a/` (list with `publishingStatus` per env), then `GET …/simple?flows=[ids]` returns `[{id, name, steps:[{id, index, title}]}]` (decision steps excluded) |
| Step body text | `GET …/workflow/:sourceId` (draft) or `?environmentId=` (published), including `contentHTML` | `GET …/flow/:id/locale/:localeId` returns `steps[{title, fullContent}]` |
| Auth | Keycloak bearer JWT, role `CONTENT`. The Open API token is **not** accepted on workflow routes. | `Authorization: <session token>` (Redis) with `workflows.view` |

Source B breaks the Agent's current posture (GET, no cookies, no credentials; D-DEL2 lets only KB packs use the SE's own session). It needs its own decision record (D-CM3 below) and an admin-policy switch. Phase 1 ships with Source A only.

---

## 4. End-to-end flow

```
SE opens the customer's tab (or types tenant/app/env IDs)
        │
        ▼
[1] Content Mapping page (side panel → Tools → Content mapping)
        │  upload .xlsx / .csv
        ▼
[2] Sheet import (deterministic): parse, then detect layout and columns
        │  preview card: "Workflow = column B, Step = column D, Order = C …"
        │  SE confirms or changes the mapping (one click when detected correctly)
        ▼
[3] Scope: version (auto), applications (all in app-urls.json or chosen),
    environment (default Production), locale(s) to compare (default: all)
        ▼
[4] Inventory build (deterministic, exhaustive)
      5.x: workflow.json per app/env, then workflow-<sourceId>.json for EVERY workflow
      4.x: langs.json + flow.json per app/env, then flow-<id>.json for EVERY flow
      Progress rows stream: "App Infor CSI · Production: 212 workflows, 2,904 steps read"
        ▼
[5] Matching engine (deterministic)
      workflow match (§7.1), then step alignment (§7.2), then verdicts and scores (§8)
        ▼
[6] Review queue: only rows that are not certain
      SE accepts, rejects or picks among candidates (lookup "ask" pattern)
      [optional] "Ask AI to judge" for the queue (§7.4)
        ▼
[7] Report: summary, per-workflow table, per-step drill-down, Not checked
      Export: the SE's own sheet with added columns (.xlsx/.csv) + JSON
        ▼
[8] Chat follow-ups ("what's missing in Create PO?") answered from the
    stored result by a LocalResponder, so no re-read and no model needed
```

The SE's "tool call per flow.json" picture still holds, but the tool calls are made by
a deterministic orchestrator, not by the model. There is one call per list file and
one per steps file, run six at a time with the existing concurrency and conditional
requests, so a re-run after Studio changes only re-downloads changed files.

---

## 5. Sheet import

### 5.1 Parsing

- **CSV:** a small RFC 4180 parser (quoted fields, embedded newlines, BOM, `;` and tab delimiters detected).
- **XLSX:** read with **`fflate`** (already a dependency, ZIP caps in place) plus a minimal OOXML reader:
  `xl/workbook.xml`, `xl/_rels`, `xl/sharedStrings.xml`, `xl/worksheets/sheetN.xml`, inline strings, and `mergeCells`.
  - No new dependency.
  - SheetJS from npm (0.18.5) carries known CVEs (prototype pollution and ReDoS). The fixed builds are only on the SheetJS CDN. Both are reasons to avoid it in an extension.
  - Caps: 10 MB file, 20k rows, 200 columns. Formulas use their cached `<v>` value.
- Multiple sheets: the SE picks one, or "all sheets" when every sheet has the same header.

### 5.2 Layout detection (deterministic, confirmed by the SE)

Customer sheets come in three shapes. A detector scores each one and the
preview card shows the winner.

| Layout | Signal | Normalisation |
|---|---|---|
| **A. One row per step** | A column whose values repeat in runs, or merged cells, next to a column of short sentences | Fill the workflow cell down through blank and merged cells. Order comes from an order column, otherwise row order. |
| **B. One row per workflow, steps in columns** | Headers like `Step 1`, `Step 2`, … | Unpivot |
| **C. One row per workflow, steps in one cell** | Cells with line breaks or `1.`/`a)` numbering | Split on newlines and numbering |

Header synonyms: `workflow | process | flow | scenario | task | transaction`,
`step | action | activity | instruction | description`, `seq | order | #`,
`module | application | app`. Optional columns kept for grouping: module or
application, role, priority. All original cells are kept so the export can
write the sheet back unchanged with new columns added.

Normalised model (`agent-core`, pure):

```ts
interface RequestedWorkflow {
  ref: SheetRef;                 // sheet + row span, for writing back
  name: string;
  module?: string;               // used to narrow to an Apty application
  steps: RequestedStep[];
}
interface RequestedStep { ref: SheetRef; order: number; text: string }
```

---

## 6. Inventory model (version-neutral)

```ts
interface InventoryWorkflow {
  version: "4x" | "5x";
  applicationId: string; environmentId: string;
  id: string;                         // 5.x sourceId, 4.x flow id
  externalId?: string;                // 4.x WF-xxxx permalink
  names: Record<LocaleCode, string>;  // 4.x locale ids decoded via langs.json
  description?: Record<LocaleCode, string>;
  hiddenFromWidget: boolean;
  steps: InventoryStep[];
  stepsRead: "ok" | "not-published" | "failed" | "too-large" | "over-budget";
}
interface InventoryStep {
  id: string; order: number;          // normalised 1-based
  kind: "attached" | "floating" | "branch";
  title: Record<LocaleCode, string>;
  body: Record<LocaleCode, string>;   // HTML → text; 5.x FLOATING joins contentJSON cells
  titleIsGenerated: boolean;          // "Step N", or equal to the element label only
  jumpsTo?: { workflowId: string; stepId?: string }; // SPLIT / bounceToStep
}
```

- **HTML to text:** strip tags with a parser that also runs in the service worker (no `DOMParser` there), decode entities, collapse whitespace, and drop a leading `<h1>` that repeats the title (4.x).
- **Branch steps:** these are 5.x `SPLIT` steps and 4.x decision points. They are **excluded from step counts**, as both servers do (4.x `flows.helpers.ts:14-26`). Their `jumpsTo` targets are followed when a requested step is not found in the workflow itself ("covered by linked workflow X").
- **Read budget:** add a `mapping` budget profile to the replay source. Per-file 5 MB stays. Per-run becomes about 150 MB, with a 1,000-file cap. Steps files are cached by URL, and re-runs use `If-None-Match`. Anything over budget is `stepsRead: "over-budget"` and goes to **Not checked**, never silently to Missing.
- The catalogue already allows `workflow-<id>.json` and `flow-<id>.json`. Mapping only adds multi-application iteration through `fetchForApplication`.

---

## 7. Matching engine (`agent-core`, pure and deterministic)

### 7.1 Text normalisation (shared)

The text goes through these steps in order:
1. NFKC
2. case-fold
3. strip HTML
4. punctuation to space
5. collapse whitespace
6. remove filler: `how to`, `workflow`, `process`, `step`, leading numbering
7. verb canonicalisation table: `click/click on/press/tap/select/choose`, `enter/type/input/fill in/key in`, `navigate/go to/open`, `save/submit`
8. light stemming

Domain synonyms (Infor: `PO ↔ purchase order`, `SO ↔ sales order`, `GL`,
`AP/AR`) come from a **per-run glossary** the SE can extend in the UI. They are never hidden in code.

### 7.2 Workflow matching: sheet workflow to Apty workflow(s)

Candidates are scored across **all locales' names** in the chosen scope. If
the sheet row has a module and it maps to one Apty application, matching is
narrowed to that application first.

| Tier | Rule | Verdict |
|---|---|---|
| W1 exact | Normalised name equal (steps 1-5 only) | Auto-accept |
| W2 canonical | Equal after the full normalisation and glossary, **or** token-set equal | Auto-accept |
| W3 name-fuzzy | `max(Dice bigram, word coverage) ≥ 0.6` (reuse `closest-names.ts`) | Candidate |
| W4 step-evidence | Step alignment (§7.3) against this workflow covers ≥ 60% of the requested steps, **whatever the name** | Candidate (catches renamed workflows: "Create PO" vs "Raise purchase requisition") |

Decision rules:
- One W1/W2 hit is a **match**.
- Several W1/W2 hits (for example the same name in two applications) means **Needs review**, with the choices listed.
- Only W3/W4 hits: rank by `0.4·nameScore + 0.6·stepCoverage`.
  - The top candidate is **Needs review**, with the runner-up shown.
  - Auto-accept only when `stepCoverage ≥ 0.9` and the margin over the runner-up is ≥ 0.2. Step text is the stronger evidence.
- No candidate means **Missing**, with closest names listed for the SE.
- **Split coverage:** when no single workflow passes but the union of two or three workflows' aligned steps covers ≥ 80%, report "Covered across workflows A + B" as **Needs review**.

W4 is why the inventory reads **every** steps file and not just the
name-matched ones. Without it, renamed content shows up as false Missing.
That is the biggest accuracy risk with customer sheets, whose names rarely
match Studio names.

### 7.3 Step alignment within a matched workflow

Steps are aligned in order, not looked up one by one. A requested step is
compared with an Apty step on several features, and the best one counts:

```
sim(req, apty) = max(
  textSim(req, apty.title)            // skipped when titleIsGenerated
  textSim(req, apty.body),
  textSim(req, apty.title + " " + apty.body)
)
textSim = max(token-set Jaccard after canonicalisation,
              Dice bigram,
              verb+object match: same canonical verb AND same object noun phrase)
```

Then a **Needleman–Wunsch style dynamic programme**:
- Moves: match, skip requested (missing), skip Apty (extra).
- Merge moves: **1 requested ↔ k consecutive Apty steps** (k ≤ 4) and **k requested ↔ 1 Apty step**. A customer "step" like "Enter header details" is often five Apty steps (Vendor, Date, Currency …). Without merges these become false Missing plus false Extra.
- The order penalty is soft. Out-of-order matches are still found by a second unordered pass, and flagged **Out of order**.

Step verdict bands:

| Band | Condition | Verdict |
|---|---|---|
| S1 | sim = 1 after normalisation | **Present** |
| S2 | sim ≥ 0.80 | **Present** (shows the Apty text next to the sheet text) |
| S3 | 0.55 ≤ sim < 0.80 | **Needs review** ("Similar") |
| — | no aligned step ≥ 0.55 | **Missing** (best near-miss shown if ≥ 0.4) |
| — | Apty step not aligned to any sheet row | **Extra in Apty** (informational) |

All thresholds live in one registry with `verified: false` until the gold
set calibrates them (as `dom-readiness/thresholds.ts` does).

### 7.4 Optional AI judge (Phase 3, off by default)

This only applies to **Needs review** pairs. Each item sends the model one
requested step plus at most five candidate Apty steps (IDs and text), and
asks for structured output `{ verdict: same|different|unsure, aptyStepId, quote }`.

The output is checked before it is used:
- `aptyStepId` must be one of the candidates sent.
- `quote` must be a substring of that step's text.
- Anything that fails validation becomes `unsure`.

AI verdicts are labelled **AI-judged** and still need one click from the SE. They
never turn a row into Present on their own.

The judge runs through the existing approved-destination policy (D-SEC4/7),
with redaction, and is recorded like KB-bearing requests (D-SEC6). The
customer's sheet text is customer data. The default is off and the feature
is fully usable without an AI key.

---

## 8. Verdicts and scores

**Per workflow:**
- **Present**: matched, and every requested step is Present.
- **Partial**: matched, with *x of y* steps Present.
- **Needs review**: an uncertain workflow match, or any step still in review.
- **Missing**: no candidate.
- **Not checked**: the inventory for its scope could not be fully read.
- Modifiers: `hidden from widget`, `published in <env> only`, `draft only` (Source B), `covered via linked workflow`, `out of order`.

**Scores**, all shown as fractions as well as percentages:
- **Workflow coverage** = Present ÷ requested workflows. Partial is counted separately, never as half.
- **Step coverage (strict)** = Present steps ÷ requested steps.
- **Step coverage (incl. review)** = (Present + Needs review) ÷ requested steps. This is the ceiling until the SE finishes review.
- **Effort estimate for missing content**:
  - missing steps
  - partial workflows' missing steps
  - whole missing workflows' step count (from the sheet)

Every row carries **evidence**: Apty application, environment, workflow ID,
step ID, file read (`workflow-<id>.json` @ timestamp), the Apty text, the
sheet text, the tier or band and the score. The ✓ / ✗ / ? icons reuse
`ChecklistRow` statuses (pass / fail / unknown / info).

**Not checked** lists, at minimum:
- applications or environments not read;
- steps files missing or over budget;
- 4.x `publishingSystem` off or unread;
- locales present in the sheet but not in Apty;
- for Source A, "drafts are not visible".

---

## 9. Where the code goes (respecting the package rules)

| Package | New code |
|---|---|
| `packages/agent-core/src/apty/content-mapping/` (pure TS) | `types.ts`, `sheet-layout.ts` (detection and normalisation), `csv.ts`, `normalize.ts`, `glossary.ts`, `workflow-match.ts`, `step-align.ts` (DP), `verdicts.ts`, `thresholds.ts`, `report.ts` |
| `packages/browser-runtime/src/apty/content-mapping/` | `xlsx-reader.ts` (fflate), `inventory-5x.ts`, `inventory-4x.ts` (map the CDN shapes to `InventoryWorkflow`), `html-text.ts`, `orchestrator.ts` (scope, then inventory with progress, then match, then store), `result-store.ts` (per-conversation, on device per D-CASE1), `export.ts` |
| `packages/browser-runtime/src/tools/content-mapping.ts` | Model and MCP tools: `run_content_mapping` (by stored upload id), `get_content_mapping_result` (filters: workflow, status), `resolve_content_mapping_review` |
| `packages/browser-runtime/src/apty/diagnosis/responder.ts` | A LocalResponder route for mapping follow-ups that works without a model |
| `packages/ui/src/components/content-mapping/` | `column-mapper.tsx`, `mapping-summary.tsx`, `mapping-table.tsx`, `step-diff.tsx`, `review-queue.tsx`. Must not import browser-runtime. |
| `apps/browser-extension/.../investigation/content-mapping/` | Page wiring, modelled on `har-check-page.tsx` |
| Fixtures | `fixtures/content-4x/flow-18515.json` corrected to the real locale-keyed `title` / `fullContent`. A new multi-app 4.x and 5.x mapping fixture with renamed, split, merged, branched and hidden cases, plus sample sheets in layouts A, B and C. |

---

## 10. Proving accuracy

1. **Unit tests per tier and band**, including the hard cases:
   - renamed workflow (W4)
   - 1:N merged steps
   - out-of-order steps
   - branch to another workflow
   - same name in two applications
   - 4.x locale-id names
   - 5.x FLOATING `contentJSON` text
   - generated "Step N" titles
   - hidden workflows
   - over-budget files
2. **Gold set:** three real tenants (at least one 4.x, one 5.x, one Infor), with SE-labelled sheets of 50 or more workflows each. Measure precision and recall per tier and band, then fit thresholds.
3. **Release gates:**
   - **Precision of auto-accepted Present = 100%** on the gold set. Any miss lowers the auto-accept threshold.
   - **Missing precision ≥ 98%.** A false Missing must instead have been Needs review.
   - Review load ≤ 20% of rows.
4. **Determinism test:** the same sheet and the same files give byte-identical reports.
5. **Live parity check:** for a sample of matched workflows, play the workflow in the player and confirm the steps shown. This is a manual SE checklist in the pilot.

---

## 11. Phases

| Phase | Scope | Notes |
|---|---|---|
| **P0 (2–3 days)** | Confirm the live shapes: a real 4.x `flow-<id>.json` (`title` / `fullContent` maps) and a 5.x FLOATING `contentJSON`. Fix the fixture. Collect three real customer sheets. | Unblocks everything |
| **P1** | CSV + XLSX import, column mapper, Source A inventory for 4.x and 5.x (all applications, one environment), W1–W3 and step DP, report and export, Not checked | Usable by SEs and deterministic, without an AI key |
| **P2** | W4 step-evidence matching, split coverage, linked-workflow following, review queue, glossary UI, multi-locale, chat follow-ups via LocalResponder, re-run with conditional requests | The accuracy jump on renamed content |
| **P3** | Optional AI judge (§7.4). Source B (authenticated drafts) behind policy. MCP exposure. | Each needs its decision record confirmed |

---

## 12. Decisions to confirm

- **D-CM1: mapping is deterministic.** The model never decides a Present verdict on its own; it only judges the review queue when the SE asks.
- **D-CM2: the default source is published content on the CDN, per environment.** The report always names its environment, and says "drafts not visible".
- **D-CM3: authenticated authoring reads (drafts) are a separate, policy-gated source.** They use the SE's own session token, GET only, and are never stored.
- **D-CM4: the inventory reads every steps file in scope**, under a mapping budget. Partial reads are Not checked, never Missing.
- **D-CM5: the uploaded sheet and the result stay on the device** (as D-CASE1). Exports are SE-initiated. Sheet text reaches a model only through D-SEC4 destinations, with redaction.
- **D-CM6: XLSX is read with fflate and a minimal OOXML reader.** No SheetJS.

## 13. Open questions for the owner

1. Is the question "is it **live**" (Source A, per environment) or "does it **exist**, drafts included" (Source B)? This changes the phase order.
2. Which environment is the default, Production or "any environment"? Should a workflow published only in UAT count as Present, or as Present with a modifier?
3. Are customer step names expected to match Apty step **titles** or the balloon **text**? The design compares both. A sample sheet would confirm this.
4. Should Apty workflows that are not in the sheet ("Extra") be listed? This is useful for upsell and clean-up.
5. For tenants migrated from 4.x to 5.x: should the migration ID registry (`migration.tenant_migration_state`) be used to link 4.x sheet IDs to 5.x workflows? This needs Source B or an export.
