import { afterEach, describe, expect, it, vi } from "vitest";
import { compileDomConfig } from "../apty-engine/config-compiler";
import {
  domConfigSchema,
  type RuleNode,
} from "../apty-engine/dom-config-schema";
import { captureSelector } from "../apty-selector";
import { captureFacts, PICKER_HIGHLIGHT_Z_INDEX } from "../capture-facts";
import { testStoredElement } from "../stored-element-test";

const ignore = (key: string, operator: string, value: string): RuleNode =>
  ({
    type: "condition",
    operator,
    left: { kind: "var", source: "attribute", key },
    right: { kind: "literal", value },
  }) as RuleNode;

const schema = domConfigSchema();
const facts = (selector: string, request = {}) =>
  captureFacts(document.querySelector(selector)!, { schema, ...request });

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
  delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
  vi.restoreAllMocks();
});

describe("captureFacts: the selector Studio would capture", () => {
  it("reports position, and whether the stored selector is what Studio would capture now", () => {
    document.body.innerHTML = "<ul><li>a</li><li>b</li></ul>";
    const second = document.querySelectorAll("li")[1]!;
    const now = captureSelector(
      second,
      compileDomConfig(schema).desConfig,
    ).selector;
    const read = captureFacts(second, { schema, stored: now });
    expect(read).toMatchObject({ positional: true, sameAsStored: true });
    expect(
      captureFacts(second, { schema, stored: "li.old" }).sameAsStored,
    ).toBe(false);
    expect(captureFacts(second, { schema }).sameAsStored).toBeNull();
  });

  it("names a unique id with two digits in a row as skipped, not one Studio uses or a repeated one", () => {
    document.body.innerHTML = `
      <button id="btn12">A</button><button id="save">B</button>
      <span id="r22">x</span><span id="r22">y</span>`;
    expect(facts("#btn12").digitIdSkipped).toBe(true);
    expect(facts("#save").digitIdSkipped).toBe(false);
    expect(facts("span").digitIdSkipped).toBe(false);
  });

  it("names the attribute an Ignore condition takes away when Studio would otherwise anchor on it, and whether it looks generated", () => {
    document.body.innerHTML = `
      <div><button data-uid="save">Save</button><button>Open</button></div>
      <div><button data-key="k4821937">Save</button><button>Open</button></div>`;
    const removed = (selector: string, key: string) =>
      captureFacts(document.querySelector(selector)!, {
        schema: domConfigSchema({
          ignoreElementSelectionConditions: ignore(key, "regex", "."),
        }),
      }).ignoreRemoves;
    expect(removed("[data-uid]", "data-uid")).toEqual({
      attribute: "data-uid",
      dynamic: false,
    });
    expect(removed("[data-key]", "data-key")).toEqual({
      attribute: "data-key",
      dynamic: true,
    });
    expect(removed("[data-uid]", "data-other")).toBeNull();
    expect(facts("[data-uid]").ignoreRemoves).toBeNull();
  });
});

describe("captureFacts: whether a click can reach the element", () => {
  it("reads drawings, Apty's own UI by the picker's ignored class, and an input-only pick with no field", () => {
    document.body.innerHTML = `
      <button id="b"><svg><path id="p"></path></svg></button>
      <canvas id="c"></canvas>
      <apty-widget><div><span id="w">W</span></div></apty-widget>
      <div class="apty-player-ignored-element"><a id="u">U</a></div>
      <label><input id="field"></label>`;
    expect(facts("#p").reach.drawing).toBe("svg");
    expect(facts("#c").reach.drawing).toBe("canvas");
    expect(facts("#b").reach.drawing).toBeNull();
    expect(facts("#w").reach.aptyUi).toBe(false);
    expect(facts("#u").reach.aptyUi).toBe(true);
    expect(facts("#b").reach.aptyUi).toBe(false);
    expect(facts("#b", { inputOnly: true }).reach.noInputField).toBe(true);
    expect(facts("#field", { inputOnly: true }).reach.noInputField).toBe(false);
    expect(facts("#b").reach.noInputField).toBe(false);
  });

  it("gives the z-index of the outermost stacking context when it is at or above the picker's highlight", () => {
    document.body.innerHTML = `
      <div style="position:fixed; z-index:2147483647"><div style="position:relative; z-index:1"><button id="top">T</button></div></div>
      <div style="position:relative; z-index:${PICKER_HIGHLIGHT_Z_INDEX}"><button id="tie">T</button></div>
      <div style="opacity:0.5"><div style="position:fixed; z-index:2147483647"><button id="capped">C</button></div></div>
      <div style="isolation:isolate"><div style="position:fixed; z-index:2147483647"><button id="isolated">I</button></div></div>`;
    expect(facts("#top").reach.aboveHighlight).toBe(2147483647);
    expect(facts("#tie").reach.aboveHighlight).toBe(PICKER_HIGHLIGHT_Z_INDEX);
    expect(facts("#capped").reach.aboveHighlight).toBeNull();
    expect(facts("#isolated").reach.aboveHighlight).toBeNull();
  });

  it("hit-tests 9 points as Studio does: its parent's subtree and Apty's hosts count as the element; otherwise it names the cover", () => {
    document.body.innerHTML = `
      <div id="row"><input id="f"><i id="icon"></i></div>
      <div id="overlay"></div><apty-widget id="w"></apty-widget>`;
    const field = document.getElementById("f")!;
    rectOf(field, {
      top: 10,
      left: 10,
      bottom: 30,
      right: 110,
      width: 100,
      height: 20,
    });
    const at = (hits: (string | string[])[]) => {
      let i = 0;
      (
        document as Document & { elementsFromPoint: unknown }
      ).elementsFromPoint = () => {
        const ids = hits[i++ % hits.length]!;
        return [ids].flat().map((id) => document.getElementById(id)!);
      };
    };
    at(["icon", "f", ["w", "f"]]);
    expect(facts("#f").reach).toMatchObject({ hitPoints: 9, coveredBy: null });
    at(["overlay"]);
    expect(facts("#f").reach).toMatchObject({ hitPoints: 0, coveredBy: "div" });
    document.getElementById("overlay")!.innerHTML =
      '<span class="apty-visibility-ignore-element"></span>';
    expect(facts("#f").reach.hitPoints).toBe(9);
    rectOf(field, {
      top: 900,
      left: 10,
      bottom: 920,
      right: 110,
      width: 100,
      height: 20,
    });
    vi.spyOn(window, "innerHeight", "get").mockReturnValue(600);
    expect(facts("#f").reach.hitPoints).toBeNull();
  });

  it("R1-m9: says when every cover is in a fixed or sticky layer, which the player's scroll may clear", () => {
    document.body.innerHTML = `
      <div id="row"><input id="f"></div><header id="bar" style="position: sticky"><span id="logo"></span></header>
      <div id="overlay"></div>`;
    rectOf(document.getElementById("f")!, {
      top: 10,
      left: 10,
      bottom: 30,
      right: 110,
      width: 100,
      height: 20,
    });
    const coveredBy = (id: string) => {
      (
        document as Document & { elementsFromPoint: unknown }
      ).elementsFromPoint = () => [document.getElementById(id)!];
    };
    coveredBy("logo");
    expect(facts("#f").reach).toMatchObject({ hitPoints: 0, coverFixed: true });
    coveredBy("overlay");
    expect(facts("#f").reach).toMatchObject({
      hitPoints: 0,
      coverFixed: false,
    });
  });

  it("R2-m7: a fixed backdrop as tall as the viewport stays over the element, so it is no fixed cover", () => {
    document.body.innerHTML = `
      <div id="row"><input id="f"></div><div id="backdrop" style="position: fixed; inset: 0"></div>`;
    rectOf(document.getElementById("f")!, {
      top: 10,
      left: 10,
      bottom: 30,
      right: 110,
      width: 100,
      height: 20,
    });
    rectOf(document.getElementById("backdrop")!, {
      top: 0,
      left: 0,
      bottom: window.innerHeight,
      right: window.innerWidth,
      width: window.innerWidth,
      height: window.innerHeight,
    });
    (document as Document & { elementsFromPoint: unknown }).elementsFromPoint =
      () => [document.getElementById("backdrop")!];
    expect(facts("#f").reach).toMatchObject({
      hitPoints: 0,
      coverFixed: false,
    });
  });

  it("R1-m10: a click on Apty's UI picks nothing, and a click on a shadow host picks the node inside it", () => {
    document.body.innerHTML = `
      <div id="row"><button id="b">Save</button></div><apty-widget id="w" class="apty-player-ignored-element"></apty-widget>
      <div id="host"></div>`;
    const button = document.getElementById("b")!;
    const box = {
      top: 10,
      left: 10,
      bottom: 30,
      right: 110,
      width: 100,
      height: 20,
    };
    rectOf(button, box);
    const pointsAt = (el: Element) => {
      (
        document as Document & { elementsFromPoint: unknown }
      ).elementsFromPoint = () => [el];
    };
    pointsAt(document.getElementById("w")!);
    expect(facts("#b").reach).toMatchObject({
      pickPoints: 0,
      pickedInstead: null,
    });

    const host = document.getElementById("host")!;
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = '<span id="inner">Save</span>';
    (root as ShadowRoot & { elementsFromPoint: unknown }).elementsFromPoint =
      () => [root.getElementById("inner")!];
    rectOf(host, box);
    pointsAt(host);
    expect(facts("#host").reach).toMatchObject({
      pickPoints: 0,
      pickedInstead: { tag: "span", relation: "inside" },
    });
  });

  it("R2-M8: a click is dropped when any node of its composed path carries Apty's ignored class, as Studio's rule is", () => {
    document.body.innerHTML = `
      <div id="row"><button id="b">Save</button></div>
      <apty-content-items id="tip"></apty-content-items>
      <apty-studio-extension id="panel" class="apty-player-ignored-element"></apty-studio-extension>
      <apty-widget id="bare"></apty-widget>`;
    const button = document.getElementById("b")!;
    rectOf(button, {
      top: 10,
      left: 10,
      bottom: 30,
      right: 110,
      width: 100,
      height: 20,
    });
    const tip = document.getElementById("tip")!;
    const tipRoot = tip.attachShadow({ mode: "open" });
    tipRoot.innerHTML =
      '<div class="apty-player-ignored-element"><p id="bubble">Hint</p></div>';
    (tipRoot as ShadowRoot & { elementsFromPoint: unknown }).elementsFromPoint =
      () => [tipRoot.getElementById("bubble")!];
    const panel = document.getElementById("panel")!;
    const panelRoot = panel.attachShadow({ mode: "open" });
    panelRoot.innerHTML = '<div id="pane">Studio</div>';
    (
      panelRoot as ShadowRoot & { elementsFromPoint: unknown }
    ).elementsFromPoint = () => [panelRoot.getElementById("pane")!];
    const pointsAt = (el: Element) => {
      (
        document as Document & { elementsFromPoint: unknown }
      ).elementsFromPoint = () => [el];
    };
    pointsAt(tip);
    expect(facts("#b").reach).toMatchObject({
      pickPoints: 0,
      pickedInstead: null,
      droppedPoints: 9,
      droppedOn: "apty-content-items",
    });
    pointsAt(panel);
    expect(facts("#b").reach).toMatchObject({
      droppedPoints: 9,
      droppedOn: "apty-studio-extension",
    });
    pointsAt(document.getElementById("bare")!);
    expect(facts("#b").reach).toMatchObject({
      droppedPoints: 0,
      pickedInstead: { tag: "apty-widget", relation: "over" },
    });
  });

  it("tells where a click lands apart from the visibility test: Studio picks the topmost element", () => {
    document.body.innerHTML = `
      <div id="row"><button id="b"><span id="label">Save</span></button><i id="icon"></i></div>`;
    const button = document.getElementById("b")!;
    rectOf(button, {
      top: 10,
      left: 10,
      bottom: 30,
      right: 110,
      width: 100,
      height: 20,
    });
    const at = (id: string) => {
      (
        document as Document & { elementsFromPoint: unknown }
      ).elementsFromPoint = () => [document.getElementById(id)!];
    };
    at("label");
    expect(facts("#b").reach).toMatchObject({
      hitPoints: 9,
      pickPoints: 0,
      pickedInstead: { tag: "span", relation: "inside" },
    });
    at("row");
    expect(facts("#b").reach).toMatchObject({
      hitPoints: 9,
      pickPoints: 0,
      pickedInstead: { tag: "div", relation: "parent" },
    });
    at("icon");
    expect(facts("#b").reach.pickedInstead).toEqual({
      tag: "i",
      relation: "over",
    });
    at("b");
    expect(facts("#b").reach).toMatchObject({
      pickPoints: 9,
      pickedInstead: null,
    });
  });
});

describe("testStoredElement with a capture request", () => {
  it("adds the facts for the element the player takes, and only when asked", () => {
    document.body.innerHTML = '<button id="go">Go</button>';
    const target = {
      language: "css" as const,
      selector: "#go",
      shadowRoots: [],
    };
    expect(testStoredElement(document, target).capture).toBeUndefined();
    expect(
      testStoredElement(document, {
        ...target,
        capture: { schema, stored: "button.old" },
      }).capture,
    ).toMatchObject({ positional: false, sameAsStored: false });
    expect(
      testStoredElement(document, {
        ...target,
        selector: "#none",
        capture: { schema },
      }).capture,
    ).toBeUndefined();
  });
});
