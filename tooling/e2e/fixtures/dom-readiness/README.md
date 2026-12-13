# DOM Readiness calibration corpus (`dr1-corpus-1`)

The fixtures DOM Readiness DR1 is calibrated on (design, section 6;
`FIXES-DR1.md`, K1). There is one small static application per framework
shape, each in a release A and a release B. B makes the changes real
releases make, so a selection captured on A can be replayed on B and each
element labelled "survived" or "broke".

Everything here is synthetic: invented apps, records and people ("Jane
Example", "John Sample"), not extracts of customer pages. Nothing loads from
the network and nothing needs npm. The pages carry their own small inline
scripts and styles.

| Framework | Shape |
|---|---|
| `react-mui` | `Mui*` classes, Emotion `css-<hash>` classes, React `:rN:` ids per load, `data-testid` on some controls |
| `angular-material` | MDC markup, `mat-input-N` / `mat-select-N` ids per load, `_ngcontent-ng-c<hash>` per build, `cdk-overlay-container` |
| `jquery-ui` | `ui-menu` / `ui-tabs` with `ui-id-N` in creation order, `ui-button`, a dialog, a datepicker's `dp<time>` id per load, stable form ids |
| `jsf` | `form:j_idtN` and `form:table:N:j_idtN` ids fixed per build, a few author ids; one HTML file per screen |
| `extjs` | `ext-gen`, `ext-comp-` and `x-auto-` ids per load, table-wrapped `x-btn` buttons, image action icons, text-less paging buttons |
| `lwc-closed-shadow` | Controls in closed shadow roots (two deep in the form), light-DOM controls with a hashed `lwc-` scoping class, `input-N` ids per load |
| `ui5` | `orders---app--…` component ids, `__xmlviewN--…` view ids, `__buttonN` / `__inputN` generated ids that renumber between builds, `sapMBtn` classes |
| `legacy-frameset` | A script-written frameset (banner, nav, content), table layout, controls addressed by `name`, positional `fld_N` ids |

## Layout

- `index.json`: the corpus version and the eight frameworks with their
  element and change counts.
- `<framework>/a/`, `<framework>/b/`: the two releases. Screens are hash
  routes of `index.html`, or one file per screen (`jsf`), or the hash of the
  frameset's `index.html` choosing the content page (`legacy-frameset`).
- `<framework>/manifest.json`:
  - `screens`: `{ id, path }`, the path relative to the release folder.
  - `groundTruth`: one entry per interactive element: `label`, the
    `screens` it is on, the `frame` (by `name`) when it is not in the top
    document, and a CSS locator for it in each release (`a`, `b`). `null`
    means the element is not in that release (B's added field has `a: null`).
    In a locator, ` >>> ` steps into the shadow root, open or closed, of the
    single host matched before it.
  - `expectedChanges`: what differs, by `kind`:
    - `per-load`: the attribute differs between two fresh loads of the same
      release;
    - `build-id`: the attribute is the same on every load of a release and
      differs between A and B;
    - `css-hash`: the hashed class (`classPattern`) or scoping attribute name
      (`attributeNamePattern`), stable within a release, rebuilt in B;
    - `reorder`: the menu order in A and in B;
    - `added`: the field B adds;
    - `wrapper`: the element sits inside the `wrapper` element only in B;
    - `label`: the visible label in A and in B (one translated label per
      app).
  - `notApplicable`: kinds the shape does not have, with the reason.
- `serve.mjs`: `startCorpusServer()` serves this folder over HTTP with the
  e2e harness's `startServer`; `screenUrl()` builds a screen's URL.

## The `data-dr-gt` convention

Every interactive element carries `data-dr-gt="<label>"` in both releases,
with the same label for the same element. It is the ground truth that joins
A to B. It is **test-only**: the calibration script strips every attribute
whose name starts with `data-dr-gt` (including `data-dr-gt-input`, which a
closed-shadow host uses to label the control it renders) before it captures
features, scores or builds a selector, so no score and no proposed rule ever
depends on it.

## Checking the corpus

`tooling/e2e/dom-readiness-corpus.e2e.test.mjs` loads every screen of both
releases in Chromium and reads the whole tree over the DevTools protocol,
closed shadow roots and frames included. It checks that every interactive
element is labelled once, that every manifest locator finds exactly the
element with its label, that per-load ids change between fresh loads, and
that each listed A→B change is really there:

```bash
node --test --test-timeout=180000 --test-concurrency=1 tooling/e2e/dom-readiness-corpus.e2e.test.mjs
```

It needs no extension build. Change the corpus version in `index.json` and
every manifest when a change to the apps would change calibration results.
