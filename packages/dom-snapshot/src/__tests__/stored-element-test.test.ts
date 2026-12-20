import { afterEach, describe, expect, it, vi } from "vitest";
import { testStoredElement } from "../stored-element-test";

const css = (selector: string, shadowRoots: string[] = []) => ({
  language: "css" as const,
  selector,
  shadowRoots,
});

function rectOf(el: Element, rect: Partial<DOMRect>) {
  vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    bottom: 0,
    right: 0,
    width: 0,
    height: 0,
    toJSON: () => ({}),
    ...rect,
  } as DOMRect);
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("testStoredElement", () => {
  it("takes the first rendered match, as the player does, and counts the others", () => {
    document.body.innerHTML = `
      <button class="save" style="display:none">Save</button>
      <button class="save" id="visible">Save</button>
      <button class="save">Save</button>`;
    rectOf(document.getElementById("visible")!, {
      top: 10,
      left: 10,
      bottom: 30,
      right: 60,
      width: 50,
      height: 20,
    });

    const test = testStoredElement(document, css("button.save"));

    expect(test).toEqual({
      invalid: false,
      matchCount: 3,
      renderedCount: 2,
      brokenHostIndex: null,
      brokenHostCause: null,
      shadowMatches: 0,
      closedShadowMatches: 0,
      chosen: { rendered: true, inViewport: true },
    });
  });

  it("with ancestors, reads the element and every element above it, through shadow hosts as the 5.x player walks", () => {
    document.body.innerHTML = `<main class="app" data-live="1"><x-card id="card"></x-card></main>`;
    const card = document.getElementById("card")!;
    card.attachShadow({
      mode: "open",
    }).innerHTML = `<div class="inner"><button class="go">Go</button></div>`;
    const test = testStoredElement(document, {
      ...css("button.go", ["#card"]),
      ancestors: { attributes: ["class", "data-live"] },
    });
    expect(test.ancestors?.map((a) => a.tag)).toEqual([
      "button",
      "div",
      "x-card",
      "main",
      "body",
      "html",
    ]);
    expect(test.ancestors?.[3]?.attributes).toEqual([
      ["class", "app"],
      ["data-live", "1"],
    ]);
    expect(testStoredElement(document, css("main")).ancestors).toBeUndefined();
  });

  it("R2-M11: sends only the attributes the conditions name, in full, and says when anything was cut", () => {
    const long = `${"x".repeat(2500)} is-loading`;
    document.body.innerHTML = `<section class="${long}"><input id="secret" value="secret" title="t"></section>`;
    const test = testStoredElement(document, {
      ...css("#secret"),
      ancestors: { attributes: ["class"] },
    });
    expect(JSON.stringify(test)).not.toContain("secret");
    expect(test.ancestors?.[0]).toEqual({ tag: "input", attributes: [] });
    expect(test.ancestors?.[1]).toMatchObject({ tag: "section", cut: true });

    const many = Array.from({ length: 210 }, (_, i) => `data-a${i}="1"`);
    document.body.innerHTML = `<div ${many.join(" ")}><b>x</b></div>`;
    const named = testStoredElement(document, {
      ...css("b"),
      ancestors: { attributes: [], names: true },
    });
    expect(named.ancestors?.[1]).toMatchObject({ cut: true });
    expect(named.ancestors?.[1]?.names).toHaveLength(200);
  });

  it("R2-M11: says when the walk stopped before the top", () => {
    document.body.innerHTML = `${"<div>".repeat(205)}<b>x</b>${"</div>".repeat(205)}`;
    const deep = testStoredElement(document, {
      ...css("b"),
      ancestors: { attributes: ["class"] },
    });
    expect(deep.ancestors).toHaveLength(200);
    expect(deep.ancestorsCut).toBe(true);
  });

  it("R2-m21 (guard, the page side): reads an SVG attribute by its exact name, as getAttribute does", () => {
    document.body.innerHTML = `<svg viewBox="0 0 10 10"><rect id="r"></rect></svg>`;
    const test = testStoredElement(document, {
      ...css("#r"),
      ancestors: { attributes: ["viewBox", "viewbox"] },
    });
    expect(test.ancestors?.[1]?.attributes).toEqual([["viewBox", "0 0 10 10"]]);
  });

  it("falls back to the first match when none is rendered, and says it is hidden", () => {
    document.body.innerHTML = `<div style="display:none"><input name="q"></div>`;

    const test = testStoredElement(document, css('input[name="q"]'));

    expect(test.matchCount).toBe(1);
    expect(test.renderedCount).toBe(0);
    expect(test.chosen).toEqual({ rendered: false, inViewport: false });
  });

  it("names a selector that does not parse instead of reporting no match", () => {
    expect(testStoredElement(document, css("button[")).invalid).toBe(true);
    expect(
      testStoredElement(document, {
        language: "xpath",
        selector: "//button[",
        shadowRoots: [],
      }).invalid,
    ).toBe(true);
  });

  it("counts matches the document lookup cannot reach inside open shadow roots", () => {
    document.body.innerHTML = `<x-card></x-card>`;
    const host = document.querySelector("x-card")!;
    host.attachShadow({
      mode: "open",
    }).innerHTML = `<button name="go">Go</button>`;

    const fromDocument = testStoredElement(document, css('button[name="go"]'));
    const throughHost = testStoredElement(
      document,
      css('button[name="go"]', ["x-card"]),
    );

    expect(fromDocument).toMatchObject({ matchCount: 0, shadowMatches: 1 });
    expect(throughHost).toMatchObject({ matchCount: 1, shadowMatches: 0 });
  });

  describe("a shadow host that opens no root", () => {
    const withChromeDom = () =>
      vi.stubGlobal("chrome", {
        dom: {
          openOrClosedShadowRoot: (el: Element) =>
            closedRoots.get(el) ?? el.shadowRoot,
        },
      });
    const closedRoots = new Map<Element, ShadowRoot>();
    afterEach(() => {
      closedRoots.clear();
      vi.unstubAllGlobals();
    });

    it("says the host selector matches nothing, and still counts the element where it now lives", () => {
      document.body.innerHTML = `<x-renamed></x-renamed>`;
      document
        .querySelector("x-renamed")!
        .attachShadow({ mode: "open" }).innerHTML = `<button>Go</button>`;

      const test = testStoredElement(document, css("button", ["x-card"]));

      expect(test).toMatchObject({
        matchCount: 0,
        brokenHostIndex: 0,
        brokenHostCause: "missing",
        shadowMatches: 1,
        closedShadowMatches: 0,
      });
    });

    it("tells a closed root from a missing one, and counts what sits behind it as unreachable", () => {
      withChromeDom();
      document.body.innerHTML = `<x-outer></x-outer>`;
      const outer = document
        .querySelector("x-outer")!
        .attachShadow({ mode: "open" });
      outer.innerHTML = `<x-inner></x-inner>`;
      const inner = outer.querySelector("x-inner")!;
      const closed = inner.attachShadow({ mode: "closed" });
      closed.innerHTML = `<button>Go</button>`;
      closedRoots.set(inner, closed);

      const test = testStoredElement(
        document,
        css("button", ["x-outer", "x-inner"]),
      );

      expect(test).toMatchObject({
        brokenHostIndex: 1,
        brokenHostCause: "closed",
        shadowMatches: 0,
        closedShadowMatches: 1,
      });
    });

    it("says a custom element its page has not defined yet has no root yet", () => {
      withChromeDom();
      document.body.innerHTML = `<x-late></x-late>`;

      expect(
        testStoredElement(document, css("button", ["x-late"])).brokenHostCause,
      ).toBe("notUpgraded");
    });

    it("says a defined element without a root is the wrong host", () => {
      withChromeDom();
      document.body.innerHTML = `<div class="card"></div>`;

      expect(
        testStoredElement(document, css("button", ["div.card"]))
          .brokenHostCause,
      ).toBe("noRoot");
    });
  });

  it("evaluates an XPath against the document and keeps elements only", () => {
    document.body.innerHTML = `<form><label>Name</label><input id="n"></form>`;

    const test = testStoredElement(document, {
      language: "xpath",
      selector: "//form/*",
      shadowRoots: [],
    });

    expect(test).toMatchObject({
      invalid: false,
      matchCount: 2,
      renderedCount: 2,
      chosen: { rendered: true, inViewport: false },
    });
  });

  it("takes the first XPath match even when a later one is rendered, as the player does", () => {
    document.body.innerHTML = `
      <button class="save" style="display:none">Save</button>
      <button class="save">Save</button>`;

    const test = testStoredElement(document, {
      language: "xpath",
      selector: "//button[@class='save']",
      shadowRoots: [],
    });

    expect(test).toMatchObject({
      matchCount: 2,
      renderedCount: 1,
      chosen: { rendered: false, inViewport: false },
    });
  });

  it("drops SVG nodes from an XPath lookup, so an icon is never the element taken", () => {
    document.body.innerHTML = `
      <div class="toolbar">
        <svg class="icon"><title>Save</title></svg>
        <button class="icon">Save</button>
      </div>`;

    const any = testStoredElement(document, {
      language: "xpath",
      selector: "//*[contains(@class, 'icon')]",
      shadowRoots: [],
    });
    const svgOnly = testStoredElement(document, {
      language: "xpath",
      selector: "//div[@class='toolbar']/*[1]",
      shadowRoots: [],
    });

    expect(any).toMatchObject({ matchCount: 1, renderedCount: 1 });
    expect(svgOnly).toMatchObject({
      invalid: false,
      matchCount: 0,
      chosen: null,
    });
  });

  it("reports an element below the screen as outside the viewport", () => {
    document.body.innerHTML = `<button id="far">Far</button>`;
    rectOf(document.getElementById("far")!, {
      top: 5000,
      bottom: 5020,
      left: 0,
      right: 50,
      width: 50,
      height: 20,
    });

    expect(testStoredElement(document, css("#far")).chosen).toEqual({
      rendered: true,
      inViewport: false,
    });
  });

  it("tells whether the frame it runs in is the one the stored frame path leads to (N3)", () => {
    document.body.innerHTML = `<iframe id="a"></iframe><iframe id="b"></iframe>`;
    const [a, b] = [...document.querySelectorAll("iframe")].map(
      (frame) => frame.contentDocument as Document,
    );
    const target = { ...css("button"), framePath: ["#b"] };

    expect(testStoredElement(b as Document, target).onFramePath).toBe(true);
    expect(testStoredElement(a as Document, target).onFramePath).toBe(false);
    expect(
      testStoredElement(b as Document, { ...target, framePath: [] })
        .onFramePath,
    ).toBe(false);
    expect(testStoredElement(document, css("button")).onFramePath).toBe(
      undefined,
    );
  });
});
