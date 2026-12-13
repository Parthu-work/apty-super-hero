# DOM Config: DOM analysis to Apty DOM settings

DOM Config turns several captures of each page of an application into the
values an SE enters in Apty's DOM Settings screen: ignore conditions,
attribute priority, ignore DOM events, Shadow DOM support, DOM change
debounce and max z-index. It replaces running the DOM analysis console
script by hand, diffing its output in a diff checker and deciding by eye
what to ignore.

It is delivered in steps:

| Step | What | Status |
|---|---|---|
| R1 | Pure engine: validate, diff, classify, generate rules, derive settings, warnings, Markdown; importer for the console script's JSON | Done |
| R2 | In-page collector and behavior probe | Done (see [Collector and behavior probe](#collector-and-behavior-probe-r2)) |
| R3 | Automatic crawl with several runs per state | Done (see [Automatic crawl](#automatic-crawl-r3)) |
| R4a | Side panel card: start options, live progress, Stop, report (Ignore conditions, Settings), copy and export | Done; a page since the UI redesign (see [Side panel page](#side-panel-page-r4a)) |
| R4b | Manual capture, import, page detail, Iframes, Coverage and Warnings tabs | Done (see [Manual capture, import and the held capture](#manual-capture-import-and-the-held-capture-r4b)) |

## Where the code is

`packages/browser-runtime/src/apty/dom-config/`, pure functions with no
`chrome.*`, no DOM and no clock:

| Module | Does |
|---|---|
| `types.ts` | Profile (schema 1 and 2), run, page, rule, setting and report shapes |
| `import-profile.ts` | `parseDomProfile`, `buildPageCapture`: validation of pasted or loaded JSON |
| `flatten.ts` | One run as flat maps of tags, values and class tokens, within the size caps |
| `noise.ts` | What is Apty's, an extension's or an overlay vendor's, using `DEFAULT_IGNORED_ROOTS` |
| `diff-runs.ts` | Runs of a page compared; page status |
| `classify.ts` | One bucket per value |
| `regex.ts`, `rule-match.ts` | Pattern generalization, and how Apty evaluates a condition |
| `generate-rules.ts` | Ignore selector conditions, rejected rules, manual review, items Apty's defaults cover |
| `partial-selectors.ts` | Partial Selector conditions |
| `derive-settings.ts` | Attribute priority, Shadow DOM, max z-index, debounce, Ignore DOM events |
| `apty-export.ts` | The proposals as Apty's `domConfig` (`toAptyDomConfig`; v2: `toAptyDomConfigV2`, `effectiveConfig`) |
| `tenant-config.ts` | `parseTenantDomConfig`, `baselineConfig`: the imported tenant config as the Baseline (v2) |
| `report-sections.ts`, `warnings.ts` | Iframes, coverage, weak selectors, noise, warnings, assumptions |
| `build-report.ts` | `buildDomConfigReport`: the whole pipeline |
| `render-markdown.ts` | `renderDomConfigMarkdown` |

DOM Config v2's verification and drift live next to it in
`packages/browser-runtime/src/apty/dom-verify/`: `plan.ts` and
`select-rules.ts` (pure), `sweep.ts` and `drift.ts` (the orchestration,
through injected visit, frames, click, fingerprint and send), `states.ts`
(the held pages as sweep states), `keepable.ts` (what may be kept on the
device), `report.ts` (verdicts on the report) and `sweep-chrome.ts` (the
browser half). The frame half is
`apps/browser-extension/src/entrypoints/content/dom-verify-responder.ts`.

## Input

A **profile** is what the console script prints (schema 1): `tags`,
`attributes` (name, then value, then count), `maxZIndex`, `shadowRoots`
keyed by host tag, and `iframes` keyed by the frame's location or, for a
frame it cannot read, `Cross Origin N (src: …)`. Schema 2, written by the
collector in R2, adds `zIndexSources`, `frames`, `shadow`, `probe`, `meta`
and optional `elementFingerprints`.

A **run** is one profile with its label (`initial`, `after-reload`,
`repeat`), capture date (copied from the input, never read from a clock),
URL shape and flags (`partial`, `stateMismatch`). A **page** holds its runs.

The importer rejects with instructions and never quotes the input (a JSON
parser's own error message quotes the text around the fault):

- text the console cut short (`truncated`), text that is not JSON, JSON that
  is not an object;
- a profile without `tags` or `attributes`;
- a section that does not have the script's shape.

**Deviation from D8.** D8 lists `maxZIndex`, `shadowRoots` and `iframes` as
required. The console script (Appendix A) writes each of them only once the
page has something to put in it: a page without iframes has no `iframes`
key, and one without a non-zero z-index has no `maxZIndex`. Rejecting them
would reject complete output, and Appendix A says the importer accepts the
script's output. The importer therefore accepts them as absent, validates
them when present, and returns `absentSections` so the UI can say so. A
truncated paste fails JSON parsing, which is what catches truncation.

The legacy frame key `Cross Origin N (src: …)` is parsed for its `src`; a
key of `null` gives no `src`, never an invented one.

## Noise (D4)

Noise is the confirmed list in `packages/dom-snapshot/src/ignored-roots.ts`,
extended rather than duplicated. This step added:

- Apty: `class-prefix apty-`, tags `apty-widget`, `apty-content-items`,
  `apty-focus-footer`, and `attribute-prefix data-apty-` (measured, pMD runs).
- Password managers: `jumpcloud` and `jcpwm-` (id and class prefixes, and
  `jcpwm-` as an attribute prefix), `data-myki-`, `data-form-preloader`.
- Extensions: `src-prefix chrome-extension://`.

Two matcher kinds are new. `src-prefix` makes a root like the existing
kinds: an element whose `src` is an extension resource is extension
content, so DOM Health now leaves it out too. `attribute-prefix` never makes
a root: a password manager writes its attributes onto the application's
own inputs, and dropping those inputs from DOM Health would be wrong. The
matching itself is one function, `matchIgnoredRootTarget`, which
`matchIgnoredRoot` calls for elements and the engine calls one value at a
time.

An icon with an inline `z-index` at or above 999999 is extension noise; it
is checked by value, not by a matcher. D4's unconfirmed entries
(`data-qa*`, `data-emotion`, `data-s`, `_goober`) are reported when seen and
never applied.

A schema 1 profile has values, not elements, so an element inside an Apty
subtree whose own values carry no marker cannot be recognised. When Apty is
present in some runs of a page and not in others, the report warns that
differences between those runs may include Apty's elements. The R2
collector removes noise subtrees as a whole.

### Adding a noise entry

Add a `matcher(kind, value, owner, evidence)` line to
`DEFAULT_IGNORED_ROOTS` with the right evidence tier and a comment saying
where it was seen. Use `attribute-prefix` for an attribute another product
writes onto the application's elements. Owners starting `Apty` count as
Apty; `PASSWORD_MANAGER` and `BROWSER_EXTENSION` count as extensions; any
other owner is an overlay. Add a case to
`packages/dom-snapshot/src/__tests__/overlays-and-duplicate-ids.test.ts`.

## Comparing runs (D1)

Every pair of runs of a page is compared: values added, removed or with a
different count, and tag counts. Noise differences are kept apart. A value
has **changed** when it is not present in every eligible run; count changes
alone are shown but are not a reason to ignore anything. A schema 1 profile
has no element identity, so this cannot tell an attribute that changed from
data that changed (different rows), and every such rule says so
(`set-diff`). When both runs carry element fingerprints and one shows the
same element with another value, the rule is `element-diff`.

Runs that are `partial`, over the size caps, or marked `stateMismatch` are
shown but never feed observed-change rules. Page status: `stable`
(identical apart from noise), `changing`, `unreliable` (a run that cannot be
trusted), `single-run`.

## Buckets (R1.4, v2: design 5.1)

Every id value, class token and other attribute value goes in exactly one
bucket, first match wins (`classify.ts` `classifyPage`):

| Order | Bucket | Test | Rule |
|---|---|---|---|
| 1 | Noise | D4 | none for values; a review rule for a password manager's attribute names |
| 2 | Covered by defaults | `DEFAULT_IGNORE` | none; listed as already ignored |
| 3 | Element-observed change | the same element (correlation key and group ordinal, across independent runs) carried a different value (`elementObservedChanges`), or a fingerprint import confirmed the name | main, `observed_change`, `element-diff` |
| 4 | Set-observed change | not in every eligible run | main, `observed_change`, `set-diff` |
| 5 | Verified stable | present unchanged in every eligible run, two or more compared, not PII-shaped; a framework counter only when a `new-session` or `next-build` run is among them | none; kept, may enter attribute priority |
| 6 | Predicted dynamic | a `DYNAMIC_SHAPES` shape (`matchDynamicShape`): a build hash or a framework counter | build hash: main when the SE says the application deploys often and no `next-build` run was seen, else review (`build-hash`); counter: review (`counter`) |
| 7 | Pattern | two or more values on the page differing only in digit runs, or an attribute name with a generated number | review, `pattern` (an attribute name: main) |
| 8 | Record-specific | 5+ digits, a GUID, an ISO timestamp or a 16+ hex id, in any attribute; the port of a `scheme://host:port` does not count | record-specific group, off by default |
| 9 | State-driven | ARIA state (`aria-expanded`, `-selected`, `-pressed`, `-checked`, `-current`, `-disabled`, `-busy`, `-hidden`), `tabindex`, `disabled`, `selected`, `style`, state classes. `aria-label`, `aria-labelledby` and `aria-describedby` are identity, not state | review, `heuristic` |
| 10 | Layout-only | `width`, `height`, `align`, `valign`, `border`, `cellpadding`, `bgcolor`, `colspan`, `rowspan`, `nowrap` | review, `heuristic` |
| 11 | PII-bearing | email, phone shape, 5+ digit run | main, `pii`, by shape only |
| 12 | Stable | none of the above | kept; may enter attribute priority |

A run's type comes from its label (`runTypeOf`): `initial`, `after-reload`
(a fresh document) and `repeat`; an imported run may name `new-session` or
`next-build`. A `repeat` run is never evidence of a change or of
stability: a pair that includes one is skipped.

**Verified beats shape (B13, design 5.1).** A verified value is never
overridden by a pattern or a shape: `col-md-6` and `col-md-4`, or `step1`
and `step2`, seen the same in two runs give no rule; on a page with one run
they give a pattern rule in review. Two exceptions:

- **A framework counter** (`j_idt\d+`, `mat-…-\d+`, `ui-id-\d+`,
  `ember\d+`, React's `:r…:`, …, the `counter` shapes of
  `DYNAMIC_SHAPES`) is numbered per render; two loads of one build in one
  session do not show it survives a new session or a deploy, so it counts
  as verified only with a `new-session` or `next-build` run (MASTER-DR1
  amendment). Otherwise it is predicted dynamic, in review.
- **PII-shaped values** (email, phone, 5+ digits) are never verified
  stable, so a record id seen twice still lands in record-specific or PII.
  This is stricter than the design's order and deliberate: an unchanged
  record number in two runs proves the same record was open, not that the
  value identifies the element.

A generated attribute **name** (Angular `_ngcontent-ng-c<n>`) stays a
pattern even when its values are verified: verification is about the
value, not the name.

Where this deliberately differs from the existing helpers:

- `looksDynamic` (`health-dynamic.ts`) is not used. It is a single-observation
  heuristic for DOM Health; here, "pattern" is defined by the table.
- `classifyUnstableClass` is used only for its `state` kind. Its
  `environment` and `build` kinds (browser, theme, release classes) are not
  buckets in this table, so those classes stay stable.
- `isUnstableAttributeName` marks a single Angular encapsulation name
  (`_ngcontent-ng-c<n>`) as a pattern even when the page has only one; a
  version attribute without digits in its name (`ng-version`) is classified
  by its values like any other.
- `ui-*` state classes are read as jQuery UI's `ui-state-*`; structural
  `ui-widget` or `ui-dialog` stay identity. ag-Grid's row and cell state
  classes come from general knowledge of its markup, not a customer export.
- Apty's default class rule (classes starting `tether`) is evaluated per
  token; Studio applies it to the whole class value.

## Rules (D7, D3)

Rules are written the way Apty's DOM Settings editor stores
`ignoreElementSelectionConditions`. This is confirmed from Apty's source
(`rule-node-to-snippet.helpers.ts`, `pattern.ts`):

- **Rows.** Each condition is an editor row. An **Attribute Name** row
  (stored key `selection`) tests the attribute's name. An **Attribute
  Value** row tests the value of the attribute it names (stored key: that
  name). A rule's conditions are ORed, as Apty ORs its list.
  - An id rule is `Attribute Value · id · Regex · ^ui-id-\d+$`.
  - A rule on several attributes has one row per attribute.
- **Operators.** Equals, Not equals, Contains, Does not contain, In, Not
  in and Regex, stored as `eq`, `neq`, `contains`, `notContains`, `in`,
  `notIn` and `regex`.
  - `In` holds a list.
  - `Regex` is a JavaScript regular expression without flags, searched
    rather than matched whole. Engine patterns are anchored `^…$`.
  - Apty compiles `Contains` into `/…/` unescaped. The engine writes
    Contains values escaped, so `nocache` stays `nocache` and `a.b` would
    be `a\.b`.
- **Classes.** A class row tests the element's **whole** class value, and
  a hit drops every class of that element.
  - Class patterns are therefore bounded by whitespace:
    `(?:^|\s)(?:even|odd)(?:\s|$)`.
  - Each class rule reports, in its reason and in `collateralClassTokens`,
    how many class tokens seen stable on the same elements it also drops.
  - Per-token class ignores exist only as a preset's
    `ignoreSelectorClassFunction`, which DOM Settings does not edit.
- **Patterns.** Patterns escape metacharacters, write digit runs as
  `\d+` and use a plain `|` for alternation.
- **Apty's own markup.** Apty's `data-apty-*` attributes are noise
  handled by Apty, so no rule is written for them.
- **`name` and `selection` (D-DR7).** 5.x reads the stored keys `name`
  and `selection` as an attribute-name test, whatever the row says
  (apty-dap `rule-node-to-snippet.helpers.ts:76, :115`). An Attribute
  Value rule on an attribute called `name` (or `selection`) would
  therefore ignore the attribute on every element, so none is written.
  The attribute goes to **Needs manual review** with the reason "5.x reads
  key `name` as an attribute-name test", and the Partial Selector row for
  `name` when the report proposes one. `toAptyCondition` throws if it is
  ever given such a row.

A literal taken from page data (a regex fragment, a `Contains` value, an
`In` list, an example) must be identifier-shaped: letters, digits and
`_ - . :`, at most 32 characters, with no PII shape. If it is not, no rule
is written. The attribute goes to **Needs manual review**, with a count
and no values. Record and PII rules use fixed templates
(`^.*\d{5,}.*$` and similar), which contain no page data.

For a changed URL, the rule names the query parameter that changed for the
same link (`href Contains nocache`). Changed values that differ only in
digits get a pattern (`autocomplete Regex ^off_\d+$`). When every value of
a non-id, non-class attribute changed, the attribute is ignored by name.
When some stayed, it goes to manual review.

**Over-breadth guard.** A rule that would match a value seen unchanged in
every run of a page (at least two runs compared) is rejected and listed with
the reason. Verified values count from every bucket except noise, Apty's
defaults and framework counters, and never the values the rule was built
from. Values on single-run pages are not proven stable and do not block a
rule.

**Compaction**, only where the result matches exactly the union of the
parts: several names into one `In`, several values into one `In`, several
patterns with a shared prefix into one alternation
(`^ui-(?:id-\d+|tab-\d+)$`). Rules are deduplicated across pages, with
their page lists merged.

## Partial Selector conditions

`partial-selectors.ts` proposes `partialSelectorsConditions` rows, stored
as `{type: IF|OR_IF, category: ATTRIBUTE, key, relation: pattern,
value: [regex]}`. Apty uses a row as follows:

- It runs the regex and keeps capture group 1, else the whole match.
- It matches the kept part with `^=`, `$=` or `*=`, by where the part sat.
- The part bypasses every ignore rule, the digit default included.

The rows are read from the runs of each page:

1. **Tokens and shapes.** A value is split into digit runs, letter runs
   and single other characters. Values of one attribute with the same
   sequence of token kinds and punctuation form a shape.
2. **Dynamic digits.** A digit run is dynamic when two runs hold values
   that are identical except for that run: the same element reloaded with
   a new number.
3. **Constant and telling letters.** A letter run is constant when every
   value of the shape holds the same letters there. Otherwise it tells
   elements apart.
4. **Pattern.** A pattern is written when some digit run is dynamic, some
   letter run tells elements apart, and no dynamic digit run sits inside
   the span of letter runs that do. The kept part reaches out to the
   nearest dynamic number on each side, because a longer part is a
   narrower condition:
   - `win3-save-button` / `win7-save-button` gives `^win\d+(.+)$`, which
     keeps `-save-button`, a `$=` match;
   - a frame `src` whose last parameter is a cache buster keeps everything
     before it, a `^=` match.
5. **Validation.** Every value of the shape must give one kept part per
   element, the same in every run, and distinct elements must give
   distinct parts.
6. **Privacy.** The constant text written into the pattern is page data:
   each stretch of it must pass the D3 identifier check. The kept part
   never appears in the pattern.

Rows are merged across pages. A row also lists how many stable values its
pattern fits, since on those Apty matches part of the value instead of
all of it.

## Ignore DOM events

`ignoreDomChangeConditions` names **elements**. Apty's `DomChangeService`
drops a DOM change whose target, or any ancestor of it, matches. It does
the same for transition and animation end events. It never filters
scroll or resize.

The behavior probe observes what Apty observes (`attributes`,
`childList`, `subtree`; not `characterData`). It skips changes Apty
already ignores:

- `aria-description`, `data-qa`, `data-popper-placement` and
  `data-apty-qa`;
- anything inside `.apty-player-ignored-element`.

For each changed element it records:

- its tag, id and first class tokens;
- the attributes whose changes were seen;
- the observer callbacks it took part in;
- its descendants, up to 1,000;
- the controls it is or holds, up to 50.

`deriveIgnoreEvents` proposes an element that changed in at least three
callbacks and at least 0.9 times per second, such as a clock, a spinner
or a ticker. It names it by:

1. its id, when stable;
2. else a stable, non-state class token, as a whitespace-bounded Regex
   row on `class`;
3. else its tag, for a custom element or a tag specific enough to stand
   alone (`canvas`, `video`, `progress`…).

Some elements are listed under "not proposed", never proposed:

- an element holding a control;
- a container of 200 or more elements;
- `html`, `head`, `body`, `main` and `form`.

Ignoring one of these would hide changes guides depend on. Apty's
converter keeps neither negation nor AND/OR structure, and it does not
map `className`. So the engine writes only positive Equals and Regex rows
on `id`, `class` and `tag`.

## Settings (D5)

| Setting | How | Basis |
|---|---|---|
| Attribute priority | Attributes stable on most pages and carried by elements a guide can target: test attributes, then `id`, then `name`, then `aria-label`, then by uniqueness (distinct stable values / occurrences); at most 6; only names a CSS selector can hold; compared with `DEFAULT_PRIORITY` and the application-type presets. A non-empty list replaces the preset as a whole, so when the application type is known (`applicationType`) the preset's items follow the proposed ones, at most 8 in all, each marked `fromPreset` (B18) | derived |
| Shadow DOM | On for application shadow roots; on by convention when only Apty or extension roots exist; off when none were seen | measured / default |
| Max z-index | Information only, never exported (D-DR6): 2147483646, or the application's highest + 1 (at most 2147483647) when it already uses more; noise and the extension icon excluded and listed. 5.x stores `maxZIndex` but does not read it (see "Open questions") | derived / default |
| DOM change debounce | `clamp(p90 burst length × 1.2, 100, 1500)` ms with probe data, over bursts recomputed **without** the changes of the elements proposed for Ignore DOM events (Apty drops those before it debounces); otherwise Apty's own 100 ms (`domDebounceTime ?? 100`) | derived (heuristic) / default |
| Ignore DOM events | Element conditions for continuously changing elements (see above); otherwise empty | measured / default |
| Container score threshold | Fixed by Apty at 75 (0.75 of a step's stored containers); not a DOM Settings field | default |
| Click-advance | Not measured; keep Apty's value | default |

**Target attributes and locale (B18).** Only attributes on elements a guide
can target count. The collector records, per attribute name, how many
elements of each tag carry it (`attributeTags`; anything inside `<head>`
counts under `head`); an attribute seen only on `head`, `script`, `style`,
`noscript`, `template` or SVG geometry (`path`, `g`, `rect`, `use`…) is not
a candidate. Whatever the tags, `NON_TARGET_ATTRIBUTES` (`d`, `points`,
`viewBox`, `transform`, `fill`, `stroke`, `integrity`, `crossorigin`,
`rel`, `charset`, `content`, `xmlns`) never are; console-script profiles
have no per-tag counts, so for them only that list applies. `aria-label`
is text in the page's language: it is a candidate only when verified
stable on most pages and the capture is single-locale. The capture is
multi-locale when the SE says so (`multiLocale`) or the captured documents
declare different languages (`meta.lang`, the document's `lang` when it is
a language tag).

**Attribute priority order.** R1.6 lists `name` before `id`; Appendix C's
worked example, the golden test, gives `id,name,col-id,placeholder,data-ref,href`.
The engine follows the worked example, which also matches Apty's default
order, where `id` comes first.

In a schema 1 profile only the highest z-index of each scope is known. When
it equals an inline z-index at or above 999999 in the same run, it is taken
to be the extension icon's (an assumption) and excluded; the application's
highest is then known only from runs without the icon.

## Iframes, coverage, warnings

Each frame is listed with its real `src` (as a URL shape), whether it is
cross-origin, whether it is an application or an extension frame, and
whether it was analyzed and if not why. Application frames need handling
in Apty.

Coverage is the checklist of states SEs most often miss (entry forms, detail
pages, list and grid pages, modals and dialogs, popups, dropdown panels,
tooltips, side panels, print and report views, embedded documents,
click-only states). The engine suggests captured pages whose markup looks
like each kind; whether a kind was captured is the SE's answer. The
Markdown ends with what was not captured.

Warnings: weak selectors (with counts), PII counts only, person names not
detectable, incomplete and state-mismatched runs, single-run pages, no test
attributes, rejected rules, Apty present in some runs only, truncations,
unconfirmed noise, items covered by defaults, closed shadow roots, large
DOMs, rules beyond the limit.

## Determinism, size and privacy

- **D9.** No clock, no randomness, a total order everywhere (code-unit
  string order, never `localeCompare`). Pages, runs and object keys in any
  order give byte-identical JSON and Markdown; a test checks this.
- **D10.** Caps in `limits.ts`: 20,000,000 characters per profile, 200
  pages, 8 runs per page, 5,000 distinct values per attribute (the most
  frequent kept), 512 characters per value (the rest replaced by a hash so
  values stay distinct), 8,000,000 characters of values per run, 256
  characters per pattern, 400 rules. Everything cut is listed under
  Truncations; an attribute cut in a run feeds no observed-change rule.
- **D2, D11.** Email, phone and digit-run shapes never reach the report: diffs
  show `[PII value hidden]`, rules use shape templates, examples must pass the
  D3 check, errors never quote input. URLs are kept as shapes: the path
  through the strict path policy (`:id`, `:email`), the query reduced to
  parameter names. Page titles are never stored. Person names have no shape
  and are not detected: one can appear in a page's diff, never in a rule, an
  example or the Markdown.

## Collector and behavior probe (R2)

### `collectDomProfile` (`packages/dom-snapshot/src/dom-profile-collector.ts`)

Runs in the frame responder, one frame at a time, within the same budget
as the DOM Health collector (`collector-budget.ts`: 50,000 elements, 2,500
shadow roots, 6 s, yielding every 16 ms, below the 8 s per-frame message
timeout). It walks the composed tree once and only reads (B17): the walk
(`composedTreeElements`) is a generator over one TreeWalker per root, so
the collector yields to the page between any two elements and nothing
before the walk reads the whole page. An ignored root is recognised on
entering it, recorded (`ignoredRootRecorder`) and its subtree skipped;
past `maxTotalElements` the walk goes on only to find ignored roots,
within the time budget. An element removed while the walk was paused on
it is skipped and counted (`meta.walkDisconnected`). The probe's
descendant counts stop at their caps the same way. DOM Health's collector
walks the same way.

On the shared fields (`tags`, `attributes`, `maxZIndex`, `shadowRoots`)
it writes what the console script writes; a jsdom test and an e2e test
run the script on the same document and compare. Where it differs, on
purpose:

- Noise subtrees (`DEFAULT_IGNORED_ROOTS`) are left out whole and listed
  in `meta.excludedRoots`; the script reads them as page content. Since
  B17 an entry's `elementCount` is the roots' light-DOM subtrees (shadow
  content inside an ignored root is never entered).
- Every shadow root of a host tag is read and merged under that tag; the
  script reads only the first. Closed roots are read where
  `chrome.dom.openOrClosedShadowRoot` exists (`meta.closedShadowRootsVisible`);
  `shadow` lists each host as `open` or `closed`, never a guess.
- Child frames are not entered. Each one is profiled by its own
  responder, which runs in every frame (`all_frames`, `match_about_blank`,
  `match_origin_as_fallback`), so a cross-origin frame is read too, where
  the script prints a placeholder. `frames` records each frame element
  from this document's side: its `src` as a URL shape, and whether this
  document can read it (`blocked-cross-origin`, `about:blank`, `srcdoc`,
  `not-loaded`, or `noise`).
- Values are bounded: a value over 400 characters keeps its start, then
  `…[length#hash]` of the rest; an attribute with more than 5,000 distinct
  values stops growing and is named in `meta.truncatedAttributes`.
- Maps are keyed by page data, so they have no prototype: a value such as
  `constructor` or `__proto__` is just a key.

It adds `zIndexSources` (each element with a z-index of 1000 or more: tag,
short id and class, whether the z-index is inline), `meta` (URL shape,
viewport, Apty and extension presence, element count, duration, `partial`
with reasons) and `schema: 2`.

**Element fingerprints are not collected.** A structural path changes
whenever rows or content change, which is exactly when D1 needs it; a
per-attribute value hash is derived from the value, so a short value can
be recovered by guessing; and one record per element would make each
message as large as the page. Changes stay `set-diff`.

### Frames of one state (`collect-state-profile.ts`)

`collectStateProfile(tabId)` lists the frames (`getFrameTree`), joins each
to its element (`collectFrameOwnersByFrameId`), sends
`collect-dom-profile` to each by frameId in parallel and nests the
results as the script nests readable frames: under the parent's
`iframes`, keyed by the frame's URL shape. A frame that did not answer
keeps the script's `Cross Origin N (src: …)` key with no content and makes
the state `partial`. Extension pages and overlay frames are listed, never
read. `frames` in the merged profile has one record per child frame (its
`src` attribute and URL as shapes, readable or why not), and the inventory
gives each frame's role (`frameRole`) and why it was or was not read.

### Behavior probe (`dom-config-probe.ts`)

`captureBehaviorProbe(tabId, { windowMs })` arms every frame
(`dom-config-probe-arm`), waits the window (3 s by default), captures and
disarms. In each frame a `MutationObserver` on the document and every
shadow root present when it is armed records callbacks; callbacks less
than 100 ms apart form one burst (duration and mutation count). Mutations
inside noise subtrees are not counted. Hover, pointer, scroll, wheel,
resize and touch events are counted only when they fire, as events per
second. An automatic capture has no human input, so event rates are
usually zero and the report says "none measured" (D6). A shadow root
attached after arming is not watched.

**Which sources made each burst (B15).** Each changed element gets an index
in a per-capture source table (up to 2,000 elements; 50 per observer
callback). A burst records `sourceIds`, the indices into `mutationSources`
of the elements that took part (at most 20), and `spans`: for each, the
stretches of its callbacks in ms after the burst began, callbacks at most
100 ms apart. Changes of elements past those caps, or of no element (a
shadow root itself), are kept as spans with `source: null`. When the
frames of a state are merged, the ids are renumbered to the merged list.
`deriveDebounce` takes the proposed Ignore DOM events, drops the spans of
the sources they match (by id, class or tag, as Apty would), regroups the
rest with the same 100 ms gap and measures what is left: a burst only an
ignored element made is dropped, one it alone held together splits. A 60 Hz
spinner across the window plus one 300 ms form re-render gives 360 ms,
not 1500. Probes taken before this have no `sourceIds`; their bursts count
whole, and the debounce reason says so.

## Automatic crawl (R3)

### The shared driver (`apty/application-crawl.ts`)

DOM Config reuses Audit Application's crawl rather than forking it. The
traversal that used to live inside `runApplicationDomHealthAudit` (link and
control discovery, the queue, the state graph, restoration by URL or by
replay from the seed, the traversal strategy, the hard limits) moved, code
unchanged, into `crawlApplication(tabId, { visit, ... })`. The only
per-state work, which was `collectDomHealthAudit` at two sites, is now the
`visit` callback. `runApplicationDomHealthAudit` is a thin caller whose
visitor runs the DOM Health audit and the seed-path replay, and maps the
crawl's rows back to `PageAuditRecord`s. The existing audit and scoring
tests (48) and the DOM Health e2e files pass unchanged.

The driver adds three things the audit does not use:

- `signal` (an `AbortSignal`), checked between states; the result says
  `aborted`.
- `revisit()` on the visit context: a fresh visit to the state being
  visited (D13). A state reached by URL is loaded again with `navigateTab`
  (never `tabs.reload`, so no POST is resubmitted) and its fingerprint
  compared with `compareStateFingerprints`. A state reached by a click is
  restored by replaying its recorded path from the seed, with a
  fingerprint check at every hop. Anything but `same` leaves the graph's
  live state unknown (`StateGraph.forgetCurrentState`), so the next click
  is restored first and no control on the wrong screen is attributed to
  the state.
- `unexplored`: the work still queued when a limit or the signal stopped
  the crawl.

A capture right after a load that misses a frame (comparison `uncertain`)
or fails outright is taken once more after the DOM settles before a
restoration hop, the seed check, a revisit or the capture before a click
is judged; one late frame used to fail the restoration.

### `runDomConfigCapture(tabId, options)` (`dom-config/crawl.ts`)

| Option | Default |
|---|---|
| `discoveryMode` | `application-safe` (never silently deep); `page` captures only the seed state |
| `maxPages` | 20 |
| `maxTotalMs` | 600,000 |
| `runsPerState` | 2, at most 4 |
| `probe`, `probeWindowMs` | on, 3,000 ms |
| `ignoredRoots` | Settings → Troubleshooting entries |

Per state: run 1 `initial` as reached (after `waitForDomStable`), the
behavior probe on run 1, run 2 `after-reload` after `revisit()`, runs 3 and
4 `repeat` with no navigation. A run 2 whose fingerprint is not `same` is
marked `stateMismatch` (it and the repeats after it), the page's
inventory row says why, and the engine keeps those runs out of
observed-change rules. A state whose first run fails is recorded `failed`
and the crawl goes on; one that loses a later run is a single-run page.
At the end the tab is navigated back to the seed URL and
`returnedToSeed` says whether the seed state came back.

A state the crawl reaches that shows a page already captured under another
URL is not captured again: `pageIdentity` (`route-key.ts`) is the state's
route identity without the query parameters whose value the URL template
turned into a placeholder, so `/home` and `/home?nocache=1700000000123`
are one page while `?view=visits` and `?view=orders` stay two. Such a state
is listed `skipped`, "duplicate of <URL shape>", is not counted against
`maxPages` and is not explored further. The graph's own state fingerprint
keeps the query, so Audit Application still treats them as two states.

Page ids are the URL shape (`toUrlShape`: the strict path policy, query
names only, D11), plus `[state-N]` for a state reached by a click on the
same URL; titles and control texts are not used. The outcome holds the
capture, the inventory (`audited`, `failed`, `skipped`,
`not-discovered`, `not-explored`, with reasons), the per-state frame
inventory, the limits reached, and the engine's report and Markdown
(`buildReportFromCapture`, also exported for re-running the analysis on
the same capture). Progress phases: `discovering`, `capturing` (state
index and run label), `probing`, `revisiting`, `restoring`, `analyzing`.

Safety is the audit's, unchanged: safe mode follows only same-origin
`<a href>` links that pass `isSafeToDiscover`, and lists menu, tab and
tree controls that hold no such link as `not-discovered` (the crawl's
`not-explored-by-mode`) without clicking them. Deep mode clicks
only candidates that pass the allowlist and the content script's
re-verification. Nothing submits a form or types.

### `captureCurrentState(tabId, options)`

For states only a person can open (a modal, an entry form, an opened side
panel, a record): adds one run of the tab exactly as it is to the named
page of the in-memory capture, creating the page (`origin: "manual"`) when
needed. It never navigates, clicks or reloads; for `after-reload` the SE
reloads the page first. The run records the state fingerprint, and a run
whose fingerprint another page already holds returns a `duplicate-state`
warning instead of silently making a second page of the same state. It
shares the collector, the run model and the engine's caps with the crawl,
and refuses a run beyond `maxRunsPerPage`. The input capture is not
changed; a new one is returned.

### Known limits

- In deep mode a control that is itself a discovered `<a href>` link (a
  nav anchor) is not clicked (KB-RAG K26 C2, `skipLinkClicks`, DOM Config
  only): the link is visited by URL, which waits for the page like any
  fresh visit. A click's navigation is not waited for, so before K26 the
  page it led to could come back as `<page> [state-N]` with a
  `state-mismatch` revisit. Unit-tested (`crawl.test.ts`); on the E2E
  application shapes such duplicates were already dropped by the page
  identity check, and the deep-mode E2E now asserts that none appears.
  Audit Application still clicks nav anchors in deep mode.
- Since KB-RAG K26 (C1, D-DOM1) the held capture is also kept on the
  device; see "Kept on the device" below.

## Side panel page (R4a)

`apps/browser-extension/src/components/investigation/dom-config/`, the DOM
config page (`dom-config-page.tsx`), which the menu, the composer's "/"
list and the start screen's "See all" open.

- **Setup.** Scope as option cards: this page only (`maxPages: 1`, safe
  mode), the whole application in safe mode (links only, the default) or
  in deep mode (also clicks menus and tabs; Start stays disabled until the
  SE confirms that it clicks on the live application). "Advanced options"
  shows a summary of the current values and opens runs per page (2 to 4),
  the page and time limits (engine defaults: 20 pages, 10 minutes) and the
  behavior probe. A notice says the tab will navigate and load pages more
  than once and that unsaved input can be lost; the hint that results are
  kept on the device until cleared (D-DOM1) is under Start.
- **Running.** "Capturing page n of m" (the last capturing progress, kept
  while the crawl discovers or revisits), the current URL shape, one
  sentence for the current action in a polite live region, a progress bar,
  the run and the elapsed time against the time limit, and one row per
  page (its URL shape, never its title) with its runs; a chip per run
  shows only for a failed run or a different state. The run's events carry
  no run failure or state mismatch, so those appear only once the outcome
  arrives. "Stop capture" aborts through the `AbortSignal`; the results
  built from what was captured say they are partial, as they do when a
  limit was reached.
- **Results.** Whether they were exported (a warning until Copy all or an
  export), the partial and return-to-start notices, a summary (pages, runs
  each, the crawl's time and scope), "Proposed settings" (ignore
  conditions and the five settings, each opening its existing view) and
  "Details" (Pages, Iframes, Coverage, Warnings with their counts). The
  ignore-conditions view shows IDs, classes, attributes by name and by
  value, each rule shown as Apty's builder would hold it (ASSUMPTION D7);
  review rules excluded until ticked; record-specific rules behind the
  "Guides target a specific record" switch; collapsed lists of what Apty's
  defaults already cover, what needs manual review and the rejected rules.
  The settings view shows each value with its basis as text and icon and a
  Copy button, the attribute priority compared with Apty's default order,
  the debounce marked a heuristic, both container score threshold values,
  then "What was not measured" and the open questions.
- **Copy and export.** Copy on each value, "Copy as table" per section
  (tab-separated, for a spreadsheet), and "Export results": Markdown, JSON
  or "Copy all". All of them use `{...report, rules: includedRules}`, so an
  excluded rule appears in no copy and no export. JSON is the engine
  report, not a reference-config format. Re-run analysis calls
  `buildReportFromCapture` on the held capture; it never captures again.
- **Ask about these.** A new chat with a draft question and the Markdown
  export as a removable chip, redacted as a tool result is in the current
  mode (`redactToolOutput`); nothing is sent until Send.
- **Tab lock.** DOM Config and DOM Health take `tab-lock.ts`'s lock for the
  tab they run on; the other page's Start is disabled and says why. Tool
  runs the chat agent starts are not covered.

## Manual capture, import and the held capture (R4b)

The SE's runbook is [`dom-config-runbook.md`](dom-config-runbook.md).

- **One held capture.** The store holds one `ApplicationCapture`
  (`capture`) and the SE's coverage marks (`coverageMarks`); the report is
  always `buildReportFromCapture(capture, { ignoredRoots, coverage })`. The
  crawl's own result (`outcome`: limits, Stop, return to the start page)
  is kept apart as crawl metadata, and its banners show only when a crawl
  is held. A crawl sets the capture; manual capture and import replace it
  with the new capture the engine returns, which adds to it (the engine
  never changes its input). The report phase starts as soon as the capture
  holds a page, with or without a crawl. Manual capture and import are
  offered when nothing runs, never during a crawl.
- **Replace on Start.** A crawl starts from an empty capture. When the held
  capture has a manual or imported page, Start first shows "Starting
  replaces the N pages already captured" and runs only once the SE
  confirms; a capture of crawled pages only is replaced without asking.
  Clear results is the explicit reset; Run again opens setup.
- **Manual capture.** "Capture current state": a page name (typed by the
  SE, at most 80 characters, never prefilled from the page), the run kind
  and the probe. It captures the tab in front (`useCurrentTarget`), not the
  crawl's tab, takes the tab lock for the time it reads, and calls
  `captureCurrentState` with the held capture: it never navigates, clicks
  or reloads. The result, the `duplicate-state` warning (naming the other
  pages) and the engine's error (the 8-run limit included) are read out in
  a polite live region. Without a tab, on a browser page or while DOM
  Health holds the tab, it is disabled and says why. The only prefill is
  "Capture another run" in the Warnings view, which opens it with that
  page's name.
- **Import.** The console script (`DOM_CONFIG_CONSOLE_SCRIPT`, verbatim) is
  one Copy away, with a note on what it cannot do. Runs are pasted or
  loaded from files, each with its run kind, and become one page through
  `buildPageCapture` with `origin: "import"`. Each failing run is listed by
  position with the engine's message, the missing sections and what to do;
  the valid runs of the same page are kept and only the failing ones stay
  in the form. A page name already held appends the runs, up to 8 runs a
  page; the rest are named as left out.
- **Page detail.** A page row opens (a button with `aria-expanded`) to its
  runs (kind, URL shape, element count, partial and different-state
  marks), what changed between each pair of runs as the engine lists it
  (PII-shaped values already hidden), Apty and extension differences in a
  collapsed group, max z-index, shadow hosts and iframe count. "Download
  raw profile" saves one run's profile JSON from the held capture, after
  an inline "This file contains page data" confirmation.
- **Details.** Iframes (by kind, application iframes needing handling
  first), Coverage (each of the 11 kinds with its status and suggested
  pages, and a mark: captured, not applicable or planned; no mark is "not
  captured". A mark re-runs the analysis; the engine does not check it)
  and Warnings (every warning, warn-severity first, the weak selectors and
  the pages not ready). Each row's description gives its count, the
  Warnings row the number to act on.
- **Pages with one run.** No "generate anyway" switch: such a page already
  takes part. In the engine's terms, its values still feed pattern rules
  (value shapes) and record-specific rules, but it shows no value
  changing, so it gives no observed-change rule, and its values are never
  `verified` stable, so they cannot reject a rule (`classify.ts`,
  `generate-rules.ts`). The Warnings view says so.
- **Exports.** Markdown and JSON come from the engine report built with
  the coverage marks, so the Coverage and Iframes sections of the Markdown
  are the engine's own; Copy all adds the Iframes and Coverage tables.

## Kept on the device (K26 C1, D-DOM1, D-DR8)

The held capture is written to the extension's IndexedDB
(`apty-dom-config-db`, `capture-keeper.ts`) each time it or the coverage
marks change, minimised first (`minimise.ts`, B16):

- A value that passes the D3 identifier check (`isSafeLiteral`), or that
  Apty's noise matchers name (an extension `src`, an Apty id), stays.
  Every other attribute value, class token, unsafe mutation-source id or
  class and frame `src` becomes `#h:<fnv1a(salt+value)><fnv1a(value+salt)>:<shape>`,
  shape one of `digits`, `hex`, `guid`, `url`, `text`, `pii`. The salt is
  random per capture, kept with it (`capture.minimised.salt`) and reused
  when the capture grows, so a run added after Resume pairs with the kept
  runs (the store minimises it with the same salt).
- Next to each token the capture keeps what the engine reads from the
  value (`value-lens.ts`): its traits (PII shape, record kind, URL shape,
  framework counter, state class, Apty's `tether` default), a salted hash
  of its skeleton when a piece of it is not identifier-shaped, its query as
  salted hashes (identifier-shaped parameter names kept), its length, and a
  stand-in: digit runs as zeros of the same length; the pieces between
  them kept only when every piece is identifier-shaped (which is when the
  engine itself may write them into a rule), otherwise every letter masked
  by class (`a`/`A` for hex letters, `T` kept, `x`/`X` otherwise), so an
  email, a phone-like phrase or a URL keeps no letter of its name, host or
  userinfo (`jane.doe42@example.com` reads `xaxa.axa00@axaxxxa.axx`);
  identifier-shaped query parameter names kept; punctuation and spaces
  kept. Every rule the engine writes has identifier-shaped literals
  or is a fixed template, so it matches the stand-in exactly when it
  matches the value; analysis of the kept capture gives byte-identical
  rules, rejections, manual items and settings
  (`minimise.test.ts` checks this on the pMD fixture plus values with
  emails, names, GUIDs, timestamps, record URLs and a value past the
  length cap). Runs keep their order through the raw run's sort key.
- The crawl's own result is kept without its report and Markdown, and its
  runs keep only their labels and states (for the page chips); Resume
  analyzes the kept capture again.
- The collector itself keeps a z-index source's id and class tokens only
  when identifier-shaped or named by a noise matcher.
- A page's recorded path keeps its steps (frame key, structural DOM path,
  salted `targetId`, action, fingerprint) and only its start's origin and
  path ([Recorded paths](#recorded-paths)); its labels are never kept.

Known differences on a resumed capture: partial selector conditions are
not proposed from tokens (they have no words left); diffs show tokens; at
a distinct-value or stored-character cap, ties between equally frequent
values break in token order; a user's ignored-root entry that names a
non-identifier id or class no longer matches it; a `Contains` rule on a
parameter name also counts a value of the same attribute that has that
name outside its query only in the raw capture. Nested `iframes` keys are
URL shapes (D11), not tokens.

When the DOM Config page opens with nothing held, it offers **Resume
capture** (the capture is held again and analyzed with today's ignored
roots) or **Discard capture**. **Clear results** deletes it too. A kept
capture older than the policy's `domConfigRetentionDays` (30 by default)
is deleted when the keeper opens, before every write, and when it is read.
`tooling/e2e/dom-config-kept.e2e.test.mjs` checks this in Chromium: a
capture taken in the side panel survives the browser closing and
relaunching on the same profile, keeps only the panel's fields, resumes,
and is gone after Clear results.

## In a case (K26 C4)

When DOM Config holds results while the panel's conversation has an open
case (K25 L1), the case records the run: an id, the page, rule and warning
counts, and, once "Apty DOM config (JSON)" is exported, the export's sha256
and the exported file itself (at most 64 KB, on the device only). A support
bundle prepared for that case (K25 L2) carries a `domConfig` block with the
counts and hash; the settings file goes in only when the SE ticks "Include
the exported DOM Config settings file" in the review dialog. Nothing is
added that the export does not already hold.

## DOM Config v2 (DR1 V2-V4, flag `domReadinessV2`)

Everything in this section is on only when the organization policy sets
`domReadinessV2` (`domReadinessV2Enabled` in `@apty/agent-core`, read by
`hooks/use-dom-readiness-v2.ts`). With it off, the page, the report and
every export are exactly what they were before; a store test and an export
test check the flag-off Apty file against `toAptyDomConfig`.

### Verification (design 5.3, `dom-verify/sweep.ts`)

"Verify rules" on the Complete view runs `runVerifySweep` on the crawl's
tab (it takes the tab lock, like the crawl):

1. `planVerification` admits up to 64 configs per state: the Baseline `B`,
   one `B+k` per candidate (every rule, then every Partial Selector row, in
   report order) and the combined `B+K*`. Candidates past the budget are
   not verified (`budget`).
2. Each state is visited **twice as a fresh document** (`reachState`;
   `chromeSweepDeps`: a navigation, or a reload when only the fragment
   differs). Visit 1 sends `dom-config-verify-capture` to every frame, visit 2
   `dom-config-verify-replay`. Frames are found again by frame key after every
   visit, never by a stale frame id. A visit counts only when the frame's
   navigation facts prove a new document (`classifyRun`): a repeat gives no
   evidence and the state is `repeat`. How each kind of state is reached
   (the held pages become sweep states in `sweepStatesFor`):
   - **A crawled page with a URL** is loaded from it.
   - **A state only a click reaches** carries the crawl's `clickPath` on
     `DomConfigStateVisit` (its `url` stays null): the start URL of its
     nearest URL-addressable ancestor (the seed, or the last state loaded by
     URL on the way), the fingerprint the crawl saw there, the crawl's
     `targetId` salt, and each click's frame key, DOM path, `targetId` and
     the fingerprint it led to. Each visit loads the start fresh, checks its
     fingerprint, then replays the clicks through the crawl's own
     `clickRecorded`: the frame is found again by key (B4), and the frame
     clicks only the one element the path resolves to while it is the same
     control and does not look destructive (B2, B5). After each click the
     state fingerprint (`captureFingerprint`, read once more after the DOM
     settles) must match the recorded one. A refused, missing or ambiguous
     control, or a step that leads elsewhere, ends the visit with nothing
     after it clicked: `click-path-failed`. When the clicks replay but the
     last fingerprint differs, `state-not-confirmed`.
   - **A page added by hand** with a recorded path (`PageCapture.recordedPath`,
     see [Recorded paths](#recorded-paths)) is reached by loading the
     path's start fresh and replaying the SE's clicks, with the same checks
     as a click path; the page's own fingerprint is checked at the end. A
     recorded path that is not replayed (`path-needs-typing`,
     `path-unsafe-step`, `path-start-unknown`) falls back on the page's URL
     when it has one. Otherwise the page keeps the tab's URL when its first
     run was captured (`PageCapture.freshUrl`, only when `keepableUrl`
     keeps it), is loaded from that URL and must show the fingerprint of
     its first run; otherwise, or without a URL, it is not verified with
     `needs-se-steps` (the state needs the SE's own steps: a modal, a form,
     a record).
   - **Anything else** (an imported page, or a click state kept before
     click paths were recorded) is `no-path`.

   Those states are `unreachable` with the reason, are never counted as
   verified, and make the result partial. A rule that changed nothing on
   the verified pages while none of the pages it came from was verified is
   `not-verified` (`states-not-verified`), not rejected. The Verify page
   lists each page's status with its reason.
3. The frame half (`entrypoints/content/dom-verify-responder.ts`, reached
   from the frame responder's `default:` case) records each interactive
   element (`collectElementRecords`, at most 4,000 per state), captures the
   selection 5.x would store under each config (`captureSelections`; a
   config `ruleCanAffect` says cannot touch the element is skipped) and,
   on visit 2, plays them back (`replaySelections`).
4. `verdictRows` joins the two visits by correlation key into
   `ElementVerdictRow`s and `selectRules` decides: **accepted** when the rule
   rescues and harms nothing, **review** when it rescues at least three
   times what it harms, else **rejected** with a reason (`no-effect`,
   `harm-only`, `harm-outweighs-rescue`, `combined-harm`). Rescue and harm
   compare the D1 credit and the anchor quality separately; the anchor
   quality only where both selections find the element (D-DR12), so an
   element moved from not resolved to a positional selector is a rescue.
5. The accepted set is checked together: `B+K*` over every tested rule is
   captured on the first pass; another set `selectRules` asks for is swept
   on demand, at most `maxCombinedPasses` times.

Results are labelled partial when a budget cut elements or configs, or a
state could not be verified. The counters (`configsCheckedPerState`,
computations, plays) are on the sweep result. If no state was verified,
every rule is not verified (`no-fresh-state`).

Each rule and Partial Selector row then carries `verification: {status,
rescued, harmed, reason?, states}`, and the report a `verification`
summary (accepted, review, rejected, not verified, per state). The rules
view shows the verdict next to each rule: accepted rules are ticked,
review and not-verified rules are unticked with their counts, rejected
rules are listed with the reason and cannot be ticked. **Skip
verification** (D-DR5) is a separate switch: every rule stays not verified
and is exported only when ticked.

### Recorded paths

For a page no URL reopens: an application that keeps one URL across
programs (an Infor shell), record numbers or a session in the query, or a
record opened from a grid. In "Capture current state" (flag on) the SE
opens the start screen, presses **Record a path**, clicks their way to the
page, and captures it; Capture stops the recording and attaches the path
to the page captured. Stop holds the path for the next Capture; Cancel or
Discard path drops it.

- **Frames** (`entrypoints/content/path-recorder.ts`): the panel arms
  every frame (`dom-config-path-record-arm`, with a salt) and re-arms them
  every 10 seconds and when a frame finishes loading; an armed frame
  disarms itself 30 seconds after the last arm, so a closed panel leaves
  nothing listening. A passive capture-phase listener reports each trusted
  click and double-click as the control it landed on
  (`recordedControlFor`: structural `buildComposedDomPath`, salted
  `computeTargetId`, whether it looks destructive or submit-like, and a
  label for the panel only), and typing (input, Enter in a field) only as
  "typed". No typed value and no text is ever sent; events in the Agent's
  own UI and untrusted events are ignored; nothing is prevented or
  changed. The second click of a double-click is left to its `dblclick`.
- **Panel** (`dom-config/record-path.ts`, `record-path-chrome.ts`): only
  reports from this extension, this tab and this recording's salt are
  taken. Each click becomes a step with its live frame key, then waits out
  a second click (450 ms) and the DOM settling, and the state fingerprint
  is read; a double-click on the same control turns its click step into a
  double-click. A step clicked again before it settled stays unconfirmed
  (empty fingerprint): the replay then relies on the next control being
  found, unique and the same, and on the page's fingerprint at the end.
- **Replay** (`click-dom-config-recorded-control`): the frame clicks only
  the one element the path resolves to, only while it has the recorded
  `targetId`, and never a destructive-looking or submit-like control,
  whatever was recorded. A path holding a step that looked destructive or
  submit-like when recorded (`path-unsafe-step`) or typing
  (`path-needs-typing`) is never replayed.
- **Kept**: in memory the path keeps its full start URL. On the device
  (`capture-keeper.ts`, `keepableRecordedPath`) only the start's origin
  and path are kept (`keepableStartUrl`), or nothing when they hold a
  record value; a path with a frame key or DOM path that may not be kept is
  not kept at all. After a restart, a start that is not kept is
  `path-start-unknown`: in page detail **Use this as the start** sets the
  tab's URL as the start, only while the tab shows the recorded start
  screen (its fingerprint). Drift keeps the path the same way. Nothing of a
  path goes into the export, the validation bundle or chat; labels are
  never kept.

`tooling/e2e/dom-config-recorded-path.e2e.test.mjs` checks this in
Chromium on an Infor-shaped fixture (one shell URL with a session in its
query, the application in an iframe, an order opened by double-clicking a
grid row): the SE's real clicks are recorded with no text kept, the order
is verified by replaying them, and again from the kept path with the start
cut to `/shell.html`; a Delete button put in a recorded row's place is
never clicked (`click-path-failed`); a path the SE typed in is
`path-needs-typing` and never visited.

### Export v2 (`toAptyDomConfigV2`)

With the flag on, "Apty DOM config (JSON)" holds accepted rules and the
review or not-verified rules the SE ticked, never a rejected one, checked
against what 5.x can express; what it cannot is left out and listed as
`inexpressible` in the merge preview:

- an ignore-element condition on `name` or `selection` (B12, D-DR7);
- in Ignore DOM events, anything but a positive Equals or Regex row on
  `id` or the tag: never `class` (5.x does not map `className`), never a
  negation, list or AND;
- class rules keep their collateral note (the class tokens the whole-value
  test also drops) in the reason.

A setting that was not measured is `null` (or an empty priority list), so
the Baseline keeps its own; `maxZIndex` is never written.

### Baseline, tenant import and `effectiveConfig`

The Baseline is what 5.x would run for the application before the
export: the application type's preset with the tenant's own DOM config
merged over it (`baselineConfig`, F3 `mergeDomConfig`, as apty-dap builds
an application's effective config). The SE sets both in the "Baseline"
section of the Verify page, and in DOM Health's readiness options, which
share the same choice:

- **Application type in Apty**: one of the eleven types apty-dap seeds a
  preset for (`APPLICATION_PRESETS` in `application-presets.ts`, generated
  by `tooling/scripts/apty-application-presets.mjs <apty-dap>`; `--check`
  fails when apty-dap's seed changed). Not set means 5.x's defaults.
  DYNAMICS365 and SERVICE_NOW have no seeded row, so they are not offered.
- **Tenant DOM config JSON**: the `domConfig` JSON, or an application
  configuration holding it, checked field by field by
  `parseTenantDomConfig`; an error names the field, never the input.

`source` says which applied: `defaults`, `preset`, `tenant` or
`preset+tenant`. A Baseline holding functions (Infor presets carry
`ignoreSelector*Function`) shows a warning naming them
(`uninterpretedBaselineFields`): the Agent never runs them, so verdicts
and scores can differ from 5.x there. Changing the type re-analyses the
held capture (the attribute-priority proposal keeps the preset's items,
B18) and drops the last verdicts, as importing another tenant config does.

The JSON report gains `effectiveConfig`: the Baseline merged with the
overrides by F3 `mergeDomConfig`, i.e. what 5.x will run, without
`maxZIndex`. The Verify page shows the overrides and the effective config
side by side and warns when exported Partial Selector rows replace a
partial selectors function the Baseline already had
(`replacesBaselinePartial`).

### Drift (V4, `dom-verify/drift.ts`)

After a sweep, the `B+K*` selections of every element (the Configured
selections) are kept with the capture as `drift` (`driftBaseline`,
persisted by `capture-keeper.ts`), minimised: a frame key that is not
identifier-shaped is hashed with the capture's salt; a selector whose
values are not all identifier-shaped is replaced by its shape token and
the element is marked "drift not checkable"; a state URL is kept only when
it has no query and its fragment parts are identifier-shaped
(`keepableUrl`). A click state keeps its click path only when its start
URL is kept and its frame keys are identifier-shaped
(`keepableClickPath`); the crawl's kept result follows the same rule. A
page added by hand keeps its fingerprint with its URL.

"Check for drift" (shown once a verified proposal exists) loads each
state fresh, the same way the sweep does (`reachState`: a click state by
its kept path, with the same checks; a page added by hand by its recorded
path, or its URL and fingerprint), and replays the kept selections with
`dom-config-verify-replay`, as a `next-build` run. Per state it lists the
elements whose verdict is not stable (direct, recovered or positional),
counts elements no longer on the page apart (not breaking), and names
states it could not check (no kept URL or click path, or no checkable
selector) or reach again (`click-path-failed`, `state-not-confirmed`,
`needs-se-steps`, or a recorded path's `path-*` reason: after a release a
changed menu shows up here). The e2e serves the React + MUI corpus
release A, then release B at the same URL; B rebuilt the Emotion
`css-<hash>` classes, and drift lists every kept class-anchored selector.

## Export in Apty's shape

"Apty DOM config (JSON)" downloads `toAptyDomConfig(report)` with only
the included rules, in the shape of Apty's `domConfig` overrides
(`DOMConfigSchema`). It holds:

- `attributePriority`;
- `ignoreElementSelectionConditions` and `ignoreDomChangeConditions` as
  rules-engine trees (`RuleNode`: one condition, or an OR group);
- `partialSelectorsConditions` as the editor's rows. Apty's server
  compiles `partialSelectorsFunction` from them on save;
- `enableShadowDOMSupport` and `domDebounceTime`, with `null` for what
  was not measured, so Apty keeps its value.

`maxZIndex` is not exported (D-DR6): 5.x stores it but nothing reads it.
The report and the Complete view still show the proposed value, marked
"Information only". With `domReadinessV2` on, the export is
`toAptyDomConfigV2` instead (see "Export v2").

A unit test evaluates the exported tree the way Apty's compiler reads it
and checks it ignores exactly what the engine's rules do.

## Open questions

The report lists those Apty's source does not answer:

- the unconfirmed noise entries;
- persistence across restarts.

**Closed: the max z-index ceiling (DR1 B14, apty-dap `1461e102`).** 5.x
stores `domConfig.maxZIndex` but nothing at run time reads it, so the
ceiling does not matter and DOM Config no longer exports it. Searched
`maxZIndex` (and `zindex`) across apty-dap; every reader is storage,
editing or migration:

- `packages/libs/shared/contracts/src/accounts/application-config/application-config.schema.ts:32`
  (schema, `z.number().nullable().default(null)`);
- `packages/libs/shared/contracts/src/accounts/application-config/dom-config.merge.ts:42`
  (merge, `custom.maxZIndex ?? hard.maxZIndex`);
- `packages/apps/admin/src/components/application-settings/settings/configuration/ConfigurationPanel.tsx:146`
  (admin form);
- `packages/apps/queue-worker-service/src/tasks/migration/application/application-config.mapper.ts:127`
  (4.x `zindex` migration).

The player (`packages/apps/player`), element identification
(`packages/libs/client/element-identification`) and the utilities
(`packages/libs/client/utilities`) never read it; the player layers its UI
with the constant `MAX_Z_INDEX` from `lib-shared-core` instead.

KB-RAG K26 C3 (13 Nov 2026) was to look for each in apty-dap at `4c406d5`
again. **The two above are still open:** apty-dap could not be attached to that
session (no access) and was not checked out next to this repository, so
nothing was searched and no value was set. To finish, check it out
read-only and look for the roots `DEFAULT_IGNORED_ROOTS` marks unconfirmed, and whether the player
keeps its DOM settings across a browser restart; record each with file and
line here, or as still open with what was searched.

```bash
git clone --no-checkout https://github.com/aptyInc/apty-dap ../apty-dap
```

```bash
git -C ../apty-dap checkout 4c406d5 -- player
```

(This is about Apty's own DOM settings. The Agent's held DOM Config
capture is kept across restarts since K26 C1; see "Kept on the device".)

**Rechecked for DOM Config v2 (DR1 V3):** the B14 finding stands;
neither export writes `maxZIndex` and `effectiveConfig` leaves it out.

**For the 5.x owners, raised by DOM Config v2:**

- **`name` key ambiguity.** The rules engine reads `left.key === 'name'`
  as an attribute-name test (D-DR7 below); the export drops such rows as
  inexpressible. Which reading is intended?
- **`maxZIndex` is unused.** It is stored, merged and edited but never
  read (B14 above). Should the field be removed from the schema and the
  admin form, or wired to the player's `MAX_Z_INDEX`?
- **Shadow host fallback to the document.** On playback a closed (or
  unresolved) shadow host makes the lookup fall back to the whole document
  (`apty-selector.ts`, ported as is), which can land on a look-alike
  element outside the component. The verify sweep counts that as
  `HOST_NOT_RESOLVED` unless it lands on the right element. Is the
  fallback intended?
- **Ignore DOM events negations.** 5.x reads only positive Equals and
  Regex rows on `id` and the tag; Not equals, Does not contain, Not in, AND
  groups and `class` rows are stored but skipped. Should the editor refuse
  them, or should 5.x evaluate them?

**For the 5.x owners: a value rule on `name` cannot be stored (D-DR7).**
`convertConditionToConditionCodes` treats `left.key === 'name'` like
`selection`, an attribute-name test (`rule-node-to-snippet.helpers.ts:76,
:115`), so DOM Settings cannot express "ignore the `name` attribute when its
value matches `^j_idt\d+$`", which JSF applications need. DOM Config sends
such attributes to manual review. Storing the Attribute Name row under
`selection` only, and `name` as an ordinary attribute key, would fix it in
5.x; until then a Partial Selector row or an application-type preset
function is the workaround.

The format of rules, the Regex flavor, `In`, Ignore DOM events, the
container score threshold, how DOM Settings combines with the defaults
and the export format are now confirmed.

## Decision record

**DOM Config is a deterministic engine, not a model.** Following the DOM
Health decision, the settings come from a fixed rule engine over captured
profiles, with every value labeled measured, derived or default and every
rule carrying its evidence. It extends the existing noise list
(`DEFAULT_IGNORED_ROOTS`, with two new matcher kinds) rather than keeping a
second one, reports what Apty's reconstructed defaults already cover instead
of repeating it, and never writes page data that fails the identifier check
into a rule. Results were held in memory only (D12); since KB-RAG K26
(D-DOM1, Proposed) the held capture is also kept on the device, as the panel
holds it, so an SE can close the panel or the browser and resume, and is
deleted after `domConfigRetentionDays` or on Discard capture or Clear
results. Deviations from the brief, each
explained above: the console script's lazily written sections are accepted
as absent; `id` precedes `name` in the attribute priority, as in the worked
example.

**The crawl is Audit Application's, not a second one (R3).** The traversal
was extracted from `application-audit.ts` into a driver that takes the
per-state work as a visitor, rather than copied, so discovery, safety
checks, restoration and limits stay one implementation. The audit's tests
pass unchanged. Click-based discovery stays opt-in (`application-deep`),
and a fresh visit is a navigation or a replay of recorded clicks, never a
reload.
