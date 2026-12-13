import { beforeEach, describe, expect, it } from "vitest";
import {
  __resetDomHealthRegistryForTests,
  collectDomHealthSnapshot,
} from "../health-collector";
import {
  computeComposedFingerprint,
  hashFingerprint,
  replayElementRefs,
} from "../health-selector-engine";

function setHtml(html: string) {
  document.body.innerHTML = html;
}

beforeEach(() => {
  document.body.innerHTML = "";
  __resetDomHealthRegistryForTests();
});

describe("collectDomHealthSnapshot — element counts", () => {
  it("counts elements and classifies interactive elements", async () => {
    setHtml(`
      <div>
        <button id="submit">Submit</button>
        <input type="text" />
        <select><option>1</option></select>
        <textarea></textarea>
        <a href="/next">Next</a>
        <a>Not a link (no href)</a>
        <form></form>
        <div contenteditable="true"></div>
        <span role="button">Custom button</span>
      </div>
    `);

    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.counts.buttons).toBe(1);
    expect(snapshot.counts.inputs).toBe(1);
    expect(snapshot.counts.selects).toBe(1);
    expect(snapshot.counts.textareas).toBe(1);
    expect(snapshot.counts.links).toBe(1);
    expect(snapshot.counts.forms).toBe(1);
    expect(snapshot.counts.contentEditable).toBe(1);
    // button, input, select, textarea, a[href], contenteditable div, role=button span
    expect(snapshot.counts.interactiveElements).toBe(7);
    expect(snapshot.elementUniverse.interactiveElements).toBe(7);
  });

  it("never collects input values, only attribute signals", async () => {
    setHtml(
      `<input id="password-field" type="password" value="super-secret" data-testid="pw" />`,
    );

    const snapshot = await collectDomHealthSnapshot(document);
    const el = snapshot.elementReports.find(
      (e) => e.attributes.id === "password-field",
    );

    expect(el).toBeDefined();
    expect(el?.attributes.dataAttributes.testid).toBe("pw");
    expect(JSON.stringify(el)).not.toContain("super-secret");
  });

  it("analyzes the full interactive-element universe by default, without an arbitrary sample cap", async () => {
    // Letter ids keep every selector an id: jsdom evaluates the positional
    // selectors a digit id falls back to tens of times slower than Chrome.
    const letters = (n: number) =>
      n
        .toString(26)
        .replace(/./g, (d) => String.fromCharCode(97 + Number.parseInt(d, 26)));
    const buttons = Array.from(
      { length: 400 },
      (_, i) => `<button id="btn-${letters(i)}">${i}</button>`,
    ).join("");
    setHtml(buttons);

    const snapshot = await collectDomHealthSnapshot(
      document,
      process.env.DOM_SNAPSHOT_INSTRUMENTED ? { timeBudgetMs: 60_000 } : {},
    );

    expect(snapshot.counts.interactiveElements).toBe(400);
    expect(snapshot.elementReports).toHaveLength(400);
    expect(snapshot.analysisCoverage.capped).toBe(false);
    expect(snapshot.analysisCoverage.candidatesFound).toBe(400);
    expect(snapshot.analysisCoverage.candidatesAnalyzed).toBe(400);
    // 400 elements under coverage on a CI runner can pass the default 5 s.
  }, 20_000);

  it("reports an explicit, honest cap when the runaway-safety ceiling is configured low and hit", async () => {
    const buttons = Array.from(
      { length: 10 },
      (_, i) => `<button id="btn-${i}">${i}</button>`,
    ).join("");
    setHtml(buttons);

    const snapshot = await collectDomHealthSnapshot(document, {
      maxInteractiveElements: 3,
    });

    expect(snapshot.counts.interactiveElements).toBe(10);
    expect(snapshot.elementReports).toHaveLength(3);
    expect(snapshot.analysisCoverage.capped).toBe(true);
    expect(snapshot.analysisCoverage.capReason).toMatch(/ceiling/i);
  });
});

describe("collectDomHealthSnapshot — selector resolution", () => {
  it("resolves a uniquely-identified element directly", async () => {
    setHtml(
      `<button id="save-button">Save</button><a href="#" id="help">Help</a>`,
    );
    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.selectorAnalysis.directSuccess).toBe(2);
    const report = snapshot.elementReports[0]!;
    expect(report.outcome).toBe("DIRECT_SUCCESS");
    // The only button on the page: Apty's optimizer drops the id.
    expect(report.bestSelector).toBe("button");
    expect(report.winningAttribute).toBeNull();
  });

  it("does NOT count a shared, non-unique id/class as a successful selector", async () => {
    const rows = Array.from(
      { length: 20 },
      () => `<button id="row" class="item">Row</button>`,
    ).join("");
    setHtml(rows);

    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.selectorAnalysis.directSuccess).toBe(0);
    // Every element is structurally identical with no unique attribute of
    // its own, so recovery must fall back to a positional path, not be
    // silently counted as a direct/ignore/partial success.
    expect(snapshot.selectorAnalysis.positionalOnly).toBeGreaterThan(0);
  });

  it("falls back to a positional selector when the id is excluded by the real default ignore rule (2+ consecutive digits) and no other attribute exists", async () => {
    // Real Apty has no automatic "detect a stable prefix" fallback for an
    // excluded attribute — Partial Selector requires EXPLICIT Studio
    // configuration (see health-selector-engine.test.ts's Partial
    // Selector tests for that path). collectDomHealthSnapshot always
    // resolves with Apty's real DEFAULT configuration, so this id
    // (containing "21", a 2+ digit run) is excluded outright, and with no
    // other attribute on the element, recovery is genuinely positional.
    setHtml(
      `<button id="app-wrapper-4f9a21">Save</button><button id="app-wrapper-7c2e33">Cancel</button>`,
    );
    const snapshot = await collectDomHealthSnapshot(document);

    const report = snapshot.elementReports[0]!;
    expect(report.outcome).toBe("POSITIONAL_ONLY");
  });

  it("recovers via ancestor context when the element itself has no stable attribute", async () => {
    setHtml(`
      <div id="toolbar">
        <button>A</button>
        <button>B</button>
      </div>
    `);
    const snapshot = await collectDomHealthSnapshot(document);

    for (const report of snapshot.elementReports) {
      expect(["RECOVERED_BY_CONTEXT", "POSITIONAL_ONLY"]).toContain(
        report.outcome,
      );
    }
  });
});

describe("collectDomHealthSnapshot — element-path samples for cross-application-state replay", () => {
  it("captures a real document-rooted ElementRef sample for a resolvable interactive element", async () => {
    setHtml(
      `<button id="save-button">Save</button><button id="cancel">Cancel</button>`,
    );
    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.elementPathSamples).toHaveLength(2);
    expect(snapshot.elementPathSamples[0]!.outcome).toBe("DIRECT_SUCCESS");
    expect(snapshot.elementPathSamples[0]!.ref.path.length).toBeGreaterThan(0);
    expect(snapshot.elementPathSamples[0]!.ref.hostChain).toEqual([]);
    expect(snapshot.elementPathSamples[0]!.selector).toBe(
      'button[id="save-button"]',
    );
    expect(snapshot.elementPathSamples[0]!.ref.selection).toEqual({
      selector: 'button[id="save-button"]',
      shadowRoots: [],
      positional: false,
    });
  });

  it("never samples an element whose fingerprint collided with another in the same snapshot", async () => {
    setHtml(`
      <div><button>Ok</button></div>
      <div><button>Ok</button></div>
    `);
    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.elementPathSamples).toHaveLength(0);
  });
});

describe("collectDomHealthSnapshot — cross-STATE stability (real DES replay of a stored ElementPath, not a re-query of a string)", () => {
  it("marks a selector DIRECT_STABLE when the stored path is replayed against the same live element unchanged", async () => {
    setHtml(`<button id="stable-btn">Go</button>`);
    await collectDomHealthSnapshot(document, { freshAudit: true });
    const second = await collectDomHealthSnapshot(document, {
      freshAudit: false,
    });

    expect(second.elementReports[0]!.stability).toBe("DIRECT_STABLE");
    expect(second.stability.directStable).toBe(1);
  });

  it("still recognizes the same logical element after the DOM node object is replaced (fingerprint match)", async () => {
    setHtml(`<button id="save-button" name="save">Save</button>`);
    await collectDomHealthSnapshot(document, { freshAudit: true });

    // Simulate a framework rerender that discards and recreates the node —
    // same logical control (same tag/name/stable attrs), different object.
    document.body.innerHTML = `<button id="save-button" name="save">Save</button>`;
    const second = await collectDomHealthSnapshot(document, {
      freshAudit: false,
    });

    expect(second.elementReports[0]!.stability).toBe("DIRECT_STABLE");
    expect(second.stability.nodeReplacedButLogicallyStable).toBe(1);
  });

  it("reports NOT_RESOLVED when the id the stored selector names changes, as the player would find nothing", async () => {
    // Apty's lookup runs the stored selector as-is; the dynamic fallback
    // that could recover through `name` is off in the 5.x player.
    setHtml(
      `<button id="btn-alpha" name="go">Go</button><button id="other" name="stop">Stop</button>`,
    );
    await collectDomHealthSnapshot(document, { freshAudit: true });

    document.querySelector("button")!.id = "btn-beta";
    const second = await collectDomHealthSnapshot(document, {
      freshAudit: false,
    });

    expect(second.elementReports[0]!.stability).toBe("NOT_RESOLVED");
    expect(second.dynamicAttributes.idsChangedAcrossSnapshots).toBe(1);
  });

  it("keeps a selector that never named the changed id stable", async () => {
    setHtml(`<button id="btn-alpha" name="go">Go</button>`);
    await collectDomHealthSnapshot(document, { freshAudit: true });

    document.querySelector("button")!.id = "btn-beta";
    const second = await collectDomHealthSnapshot(document, {
      freshAudit: false,
    });

    expect(second.elementReports[0]!.stability).toBe("DIRECT_STABLE");
  });

  it("marks a newly-appeared logical element as NEW rather than a stability verdict", async () => {
    setHtml(`<button id="existing" name="existing">A</button>`);
    await collectDomHealthSnapshot(document, { freshAudit: true });

    document.body.innerHTML += `<button id="added" name="added">B</button>`;
    const second = await collectDomHealthSnapshot(document, {
      freshAudit: false,
    });

    const added = second.elementReports.find(
      (r) => r.attributes.id === "added",
    );
    expect(added?.stability).toBe("NEW");
  });

  it("counts a logical element that disappears entirely as DETACHED", async () => {
    setHtml(`
      <button id="stays" name="stays">A</button>
      <button id="leaves" name="leaves">B</button>
    `);
    await collectDomHealthSnapshot(document, { freshAudit: true });

    setHtml(`<button id="stays" name="stays">A</button>`);
    const second = await collectDomHealthSnapshot(document, {
      freshAudit: false,
    });

    expect(second.stability.detached).toBe(1);
  });

  it("reports UNKNOWN stability on the first snapshot of a fresh audit", async () => {
    setHtml(`<button id="btn">Go</button>`);
    const snapshot = await collectDomHealthSnapshot(document, {
      freshAudit: true,
    });

    expect(snapshot.elementReports[0]!.stability).toBe("UNKNOWN");
    expect(snapshot.dynamicAttributes.hasMultiSnapshotEvidence).toBe(false);
  });

  it("reports elements sharing a fingerprint as a group, not as AMBIGUOUS", async () => {
    // Two structurally identical, unlabeled buttons under different parents:
    // same tag, no id/class/aria-label/name, same text — a genuine
    // fingerprint collision. Their order tells them apart (B11).
    setHtml(`
      <div><button>Ok</button></div>
      <div><button>Ok</button></div>
    `);

    const snapshot = await collectDomHealthSnapshot(document, {
      freshAudit: true,
    });

    expect(snapshot.stability.ambiguous).toBe(0);
    for (const report of snapshot.elementReports) {
      expect(report.stability).toBe("UNKNOWN");
    }
  });

  it("gives each member of a fingerprint group its own previous entry, never whichever was registered first", async () => {
    setHtml(`
      <div><button>Ok</button></div>
      <div><button>Ok</button></div>
    `);
    await collectDomHealthSnapshot(document, { freshAudit: true });

    document.querySelectorAll("button")[1]!.setAttribute("name", "other");
    const second = await collectDomHealthSnapshot(document, {
      freshAudit: false,
    });

    const [kept, renamed] = second.elementReports;
    expect(kept?.stability).toBe("POSITIONAL_STABLE");
    expect(renamed?.stability).toBe("NEW");
    expect(second.stability.detached).toBe(1);
  });
});

describe("cross-state replay — B9: absent elements are not broken selectors", () => {
  const header = `<header><input type="search" name="q" aria-label="Search"></header>`;

  it("reports the seed page's form controls ABSENT on a list page and the shared header search DIRECT_STABLE", async () => {
    setHtml(`${header}<main><form>
      <label for="first">First name</label><input id="first" name="first">
      <select name="sex" aria-label="Sex"><option>F</option></select>
      <button name="save">Save</button>
    </form></main>`);
    const seed = await collectDomHealthSnapshot(document);
    const searchKey = hashFingerprint(
      computeComposedFingerprint(document.querySelector('[type="search"]')!),
    );
    const samples = seed.elementPathSamples.map((s) => ({
      fingerprint: s.fingerprint,
      presenceKey: s.presenceKey,
      ref: s.ref,
    }));
    expect(samples).toHaveLength(5);

    setHtml(
      `${header}<main><table><tr><td><a href="/orders/1">Order</a></td></tr></table></main>`,
    );
    const results = replayElementRefs(document, samples);

    const search = samples.findIndex((s) => s.fingerprint === searchKey);
    expect(results[search]?.verdict).toBe("DIRECT_STABLE");
    expect(
      results.filter((_, i) => i !== search).map((r) => r.verdict),
    ).toEqual(["ABSENT", "ABSENT", "ABSENT", "ABSENT"]);
  });

  it("still reports a present element whose stored selector misses it as NOT_RESOLVED", async () => {
    setHtml(
      `<main><button id="go-now">Go</button><button id="stop-now">Stop</button></main>`,
    );
    const seed = await collectDomHealthSnapshot(document);
    const [sample] = seed.elementPathSamples;
    expect(sample?.selector).toContain("go-now");

    setHtml(
      `<main><button id="go-later">Go</button><button id="stop-now">Stop</button></main>`,
    );
    const [result] = replayElementRefs(document, [sample!]);

    expect(result?.verdict).toBe("NOT_RESOLVED");
  });

  it("samples controls in the main region first, then the rest, then page chrome", async () => {
    setHtml(`
      <nav><a href="/a">A</a></nav>
      <div><button name="loose">Loose</button></div>
      <main><button name="primary">Primary</button></main>
    `);
    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.elementPathSamples.map((s) => s.tagName)).toEqual([
      "button",
      "button",
      "a",
    ]);
    expect(snapshot.elementPathSamples.map((s) => s.importance)).toEqual([
      0, 1, 2,
    ]);
  });
});

describe("collectDomHealthSnapshot — B11: the fingerprint carries no position", () => {
  it("reports a swapped pair of positional siblings as WRONG_TARGET, never as stable, new or detached", async () => {
    setHtml(`<div id="bar"><button>Save</button><button>Cancel</button></div>`);
    const first = await collectDomHealthSnapshot(document, {
      freshAudit: true,
    });
    expect(first.elementReports.every((r) => r.usesPositionalSelector)).toBe(
      true,
    );

    const bar = document.getElementById("bar")!;
    bar.insertBefore(bar.children[1]!, bar.children[0]!);
    const second = await collectDomHealthSnapshot(document, {
      freshAudit: false,
    });

    expect(second.stability.new).toBe(0);
    expect(second.stability.detached).toBe(0);
    expect(second.stability.trackedFromPrevious).toBe(2);
    for (const report of second.elementReports) {
      expect(report.stability).toBe("WRONG_TARGET");
    }
  });

  it("keeps a swapped pair of attribute-anchored siblings correlated, not new + detached", async () => {
    setHtml(
      `<div id="bar"><button name="save">Save</button><button name="cancel">Cancel</button></div>`,
    );
    await collectDomHealthSnapshot(document, { freshAudit: true });

    const bar = document.getElementById("bar")!;
    bar.insertBefore(bar.children[1]!, bar.children[0]!);
    const second = await collectDomHealthSnapshot(document, {
      freshAudit: false,
    });

    expect(second.stability.new).toBe(0);
    expect(second.stability.detached).toBe(0);
    expect(second.stability.directStable).toBe(2);
  });

  it("tracks elements sharing a fingerprint as a group by ordinal and keeps them in the denominator", async () => {
    setHtml(`
      <div><button>Ok</button></div>
      <div><button>Ok</button></div>
    `);
    await collectDomHealthSnapshot(document, { freshAudit: true });
    const second = await collectDomHealthSnapshot(document, {
      freshAudit: false,
    });

    expect(second.stability.trackedFromPrevious).toBe(2);
    expect(second.stability.ambiguous).toBe(0);
    expect(second.stability.positionalStable).toBe(2);
  });
});

describe("collectDomHealthSnapshot — iframes and legacy frames", () => {
  it("never reaches into an iframe's contentDocument — only counts it as an owned child frame", async () => {
    setHtml(`<iframe id="frame"></iframe>`);
    const iframe = document.getElementById("frame") as HTMLIFrameElement;
    // Even a same-origin, fully accessible iframe's content must NOT show up
    // in this document's own counts — that content belongs to a separate
    // browsing context, audited independently by frame-audit.ts via its own
    // frameId, never read through the parent's contentDocument.
    iframe.contentDocument!.body.innerHTML = `<button>Inside frame</button>`;

    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.iframes.total).toBe(1);
    expect(snapshot.iframes.byTag).toEqual({ iframe: 1, frame: 0 });
    expect(snapshot.iframes.accessible).toBe(0);
    expect(snapshot.iframes.crossOrigin).toBe(0);
    expect(snapshot.counts.buttons).toBe(0);
  });

  it("counts a legacy <frame> element exactly like an <iframe> — never invisible", async () => {
    // jsdom doesn't implement <frameset>/<frame> as functional browsing
    // contexts, but it does parse the elements themselves, which is all
    // this collector is allowed to look at anyway (see module doc comment).
    document.body.innerHTML = "";
    const frame = document.createElement("frame");
    frame.setAttribute("src", "https://example.com/menu");
    document.body.appendChild(frame);

    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.iframes.total).toBe(1);
    expect(snapshot.iframes.byTag).toEqual({ iframe: 0, frame: 1 });
  });

  it("does not attempt to classify cross-origin accessibility at all — that is the frame-tree layer's job", async () => {
    setHtml(`<iframe id="frame"></iframe>`);
    const iframe = document.getElementById("frame") as HTMLIFrameElement;
    Object.defineProperty(iframe, "contentDocument", {
      get() {
        throw new Error(
          "Blocked a frame with origin from accessing a cross-origin frame",
        );
      },
    });

    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.iframes.total).toBe(1);
    expect(snapshot.iframes.accessible).toBe(0);
    expect(snapshot.iframes.crossOrigin).toBe(0);
  });
});

describe("collectDomHealthSnapshot — Shadow DOM", () => {
  it("traverses an open shadow root", async () => {
    setHtml(`<div id="host"></div>`);
    const host = document.getElementById("host")!;
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<button>Shadow button</button><span>text</span>`;

    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.shadowDom.roots).toBe(1);
    expect(snapshot.shadowDom.elements).toBe(2);
    expect(snapshot.counts.buttons).toBe(1);
  });

  it("leaves the Agent's own injected UI out of the audit", async () => {
    setHtml(
      `<button>page</button><div id="apty-agent-border-overlay"><div><button>x</button></div></div><div id="apty-agent-content-root"></div>`,
    );
    document
      .getElementById("apty-agent-content-root")!
      .attachShadow({ mode: "open" }).innerHTML = "<button>agent</button>";

    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.counts.buttons).toBe(1);
    expect(snapshot.shadowDom.roots).toBe(0);
  });

  it("does not traverse a closed shadow root outside an extension content script", async () => {
    setHtml(`<div id="host"></div>`);
    const host = document.getElementById("host")!;
    host.attachShadow({ mode: "closed" });

    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.shadowDom.roots).toBe(0);
  });

  it("traverses closed shadow roots through chrome.dom.openOrClosedShadowRoot", async () => {
    setHtml(`<div id="host"></div>`);
    const host = document.getElementById("host")!;
    const closed = host.attachShadow({ mode: "closed" });
    closed.innerHTML = `<button>Closed button</button>`;
    const closedRoots = new Map<Element, ShadowRoot>([[host, closed]]);
    (globalThis as any).chrome = {
      dom: {
        openOrClosedShadowRoot: (el: Element) =>
          el.shadowRoot ?? closedRoots.get(el) ?? null,
      },
    };

    try {
      const snapshot = await collectDomHealthSnapshot(document);

      expect(snapshot.shadowDom.roots).toBe(1);
      expect(snapshot.counts.buttons).toBe(1);
    } finally {
      delete (globalThis as any).chrome;
    }
  });
});

describe("collectDomHealthSnapshot — z-index", () => {
  it("records the maximum z-index among positioned elements", async () => {
    setHtml(`
      <div id="a" style="position: absolute; z-index: 10;"></div>
      <div id="b" style="position: fixed; z-index: 5000;"></div>
      <div id="c" style="z-index: 99999;"></div>
    `);

    const snapshot = await collectDomHealthSnapshot(document);

    // "c" is not positioned (static), so its z-index does not apply.
    expect(snapshot.zIndex.maxZIndex).toBe(5000);
    expect(snapshot.zIndex.highZIndexElementCount).toBe(1);
  });

  it("bounds the number of style checks performed", async () => {
    const divs = Array.from(
      { length: 5 },
      (_, i) =>
        `<div style="position: absolute; z-index: ${(i + 1) * 100};"></div>`,
    ).join("");
    setHtml(divs);

    const snapshot = await collectDomHealthSnapshot(document, {
      maxStyleChecks: 2,
    });

    // Only the first 2 elements in document order get checked, so the
    // z-index of later (higher-value) elements must not be observed.
    expect(snapshot.zIndex.maxZIndex).toBe(200);
  });
});

describe("collectDomHealthSnapshot — elements inside shadow roots", () => {
  function identicalShadowItems() {
    setHtml("<x-item></x-item><x-item></x-item>");
    for (const host of Array.from(document.querySelectorAll("x-item"))) {
      host.attachShadow({ mode: "open" }).innerHTML = "<button>Go</button>";
    }
  }

  it("grades a control unique only inside its own shadow root by its weakest host hop", async () => {
    identicalShadowItems();

    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.elementReports).toHaveLength(2);
    for (const report of snapshot.elementReports) {
      expect(report.shadowDepth).toBe(1);
      expect(report.outcome).toBe("POSITIONAL_ONLY");
      expect(report.bestSelector).toMatch(/nth-of-type\(\d\) >>> button$/);
    }
  });

  it("samples each control with its host chain and tells sibling roots apart", async () => {
    // Hosts that differ only by position form one fingerprint group (B11)
    // and are not sampled; these differ by an attribute.
    setHtml('<x-item name="first"></x-item><x-item name="second"></x-item>');
    for (const host of Array.from(document.querySelectorAll("x-item"))) {
      host.attachShadow({ mode: "open" }).innerHTML = "<button>Go</button>";
    }

    const snapshot = await collectDomHealthSnapshot(document);
    const [first, second] = snapshot.elementPathSamples;

    expect(snapshot.elementPathSamples).toHaveLength(2);
    expect(first!.ref.hostChain).toHaveLength(1);
    expect(first!.fingerprint).not.toBe(second!.fingerprint);
  });
});

describe("collectDomHealthSnapshot — B10: the selection profile", () => {
  const matInputs = `<form>${[0, 1, 2, 3]
    .map(
      (i) =>
        `<input id="mat-input-${i}" class="mat-input-element" aria-label="Field ${"abcd"[i]}">`,
    )
    .join("")}</form>`;
  // One digit: Apty's default id rule (2+ digits) keeps it; the assumed
  // configuration drops it as a react-select generated id.
  const reactSelect = (n: number) =>
    `<div><input id="react-select-${n}-input" aria-label="Sex"></div><div><input id="react-select-${n + 1}-input" aria-label="Country"></div>`;

  it("selects on Apty's 5.x defaults unless told otherwise, so mat-input ids are used", async () => {
    setHtml(matInputs);
    const snapshot = await collectDomHealthSnapshot(document);

    expect(snapshot.selectionProfile).toBe("apty-default");
    expect(snapshot.elementReports.map((r) => r.bestSelector)).toEqual(
      Array(4).fill('input[id="mat-input-:id"]'),
    );
    expect(
      snapshot.elementPathSamples.map((s) => s.ref.selectionProfile),
    ).toEqual(Array(4).fill("apty-default"));
  });

  it("selects with the assumed configuration only when asked, and records it", async () => {
    setHtml(reactSelect(5));
    const aptyDefault = await collectDomHealthSnapshot(document);
    const assumed = await collectDomHealthSnapshot(document, {
      selectionProfile: "assumed-configured",
    });

    expect(
      aptyDefault.elementReports.every((r) =>
        r.bestSelector?.includes("react-select"),
      ),
    ).toBe(true);
    expect(assumed.selectionProfile).toBe("assumed-configured");
    expect(
      assumed.elementReports.some((r) =>
        r.bestSelector?.includes("react-select"),
      ),
    ).toBe(false);
    expect(
      assumed.elementPathSamples.map((s) => s.ref.selectionProfile),
    ).toEqual(["assumed-configured", "assumed-configured"]);
  });

  it("replays the selection captured under the round's profile: a renumbering reload breaks only the 5.x-default selectors", async () => {
    const reload = async (
      selectionProfile: "apty-default" | "assumed-configured",
    ) => {
      setHtml(reactSelect(5));
      await collectDomHealthSnapshot(document, {
        freshAudit: true,
        selectionProfile,
      });
      setHtml(reactSelect(7));
      return collectDomHealthSnapshot(document, {
        freshAudit: false,
        selectionProfile,
      });
    };

    const aptyDefault = await reload("apty-default");
    const assumed = await reload("assumed-configured");

    expect(aptyDefault.stability.notResolved).toBe(2);
    expect(assumed.stability.trackedFromPrevious).toBe(2);
    expect(assumed.stability.notResolved).toBe(0);
  });
});
