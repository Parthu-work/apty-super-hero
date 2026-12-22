// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shadowElements4xInPage } from "./shadow-4x";

const closedRoots = new Map<Element, ShadowRoot>();
const docWithHit = document as unknown as {
  elementFromPoint?: (x: number, y: number) => Element | null;
};

function sized(el: Element) {
  vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    bottom: 20,
    right: 50,
    width: 50,
    height: 20,
    toJSON: () => ({}),
  } as DOMRect);
}

/** Every point hits `target` in the root that holds it, and the host chain's outermost host in the document, as a browser retargets it. */
function hitsOn(target: Element) {
  const outermost = (el: Element): Element => {
    const root = el.getRootNode();
    return root instanceof ShadowRoot ? outermost(root.host) : el;
  };
  docWithHit.elementFromPoint = () => outermost(target);
  (
    ShadowRoot.prototype as unknown as {
      elementFromPoint: () => Element | null;
    }
  ).elementFromPoint = function (this: ShadowRoot) {
    return this.contains(target) ? target : null;
  };
}

function shadowOf(host: Element, html: string, mode: "open" | "closed") {
  const root = host.attachShadow({ mode });
  root.innerHTML = html;
  if (mode === "closed") closedRoots.set(host, root);
  return root;
}

beforeEach(() => {
  vi.stubGlobal("chrome", {
    dom: {
      openOrClosedShadowRoot: (el: Element) =>
        el.shadowRoot ?? closedRoots.get(el) ?? null,
    },
  });
});

afterEach(() => {
  document.body.innerHTML = "";
  closedRoots.clear();
  delete docWithHit.elementFromPoint;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const picked = (shadowRoots: string[], selector = "button.go") => [
  { id: "1", selector, shadowRoots },
];

describe("shadowElements4xInPage: a picked step's shadow hosts, opened as the 4.x selectRoot does", () => {
  it("finds the element in the innermost open root, hit-tested there", () => {
    document.body.innerHTML = "<x-shell></x-shell>";
    const shell = shadowOf(
      document.querySelector("x-shell")!,
      "<x-form></x-form>",
      "open",
    );
    const form = shadowOf(
      shell.querySelector("x-form")!,
      '<button class="go">Go</button>',
      "open",
    );
    const button = form.querySelector("button")!;
    sized(button);
    hitsOn(button);

    expect(shadowElements4xInPage(picked(["x-shell", "x-form"]))["1"]).toEqual({
      brokenHost: null,
      state: "present",
      openMatches: 0,
      closedMatches: 0,
    });
  });

  it("runs the next host selector in a rootless host's own children, so the chain can still open", () => {
    document.body.innerHTML = '<div class="wrap"><x-form></x-form></div>';
    const button = shadowOf(
      document.querySelector("x-form")!,
      '<button class="go">Go</button>',
      "open",
    ).querySelector("button")!;
    sized(button);
    hitsOn(button);

    expect(
      shadowElements4xInPage(picked(["div.wrap", "x-form"]))["1"],
    ).toMatchObject({ brokenHost: null, state: "present" });
  });

  it("names a missing host and counts the element where it now lives", () => {
    document.body.innerHTML = "<x-renamed></x-renamed>";
    shadowOf(
      document.querySelector("x-renamed")!,
      '<button class="go">Go</button>',
      "open",
    );

    expect(shadowElements4xInPage(picked(["x-form"]))["1"]).toEqual({
      brokenHost: { index: 0, cause: "missing" },
      state: "absent",
      openMatches: 1,
      closedMatches: 0,
    });
  });

  it("tells a closed root from a missing host, and counts what is behind it as closed", () => {
    document.body.innerHTML = "<x-shell></x-shell>";
    const shell = shadowOf(
      document.querySelector("x-shell")!,
      "<x-form></x-form>",
      "open",
    );
    shadowOf(
      shell.querySelector("x-form")!,
      '<button class="go">Go</button>',
      "closed",
    );

    expect(shadowElements4xInPage(picked(["x-shell", "x-form"]))["1"]).toEqual({
      brokenHost: { index: 1, cause: "closed" },
      state: "absent",
      openMatches: 0,
      closedMatches: 1,
    });
  });

  it("tells a custom element not defined yet from a defined element with no root", () => {
    document.body.innerHTML = '<x-late></x-late><div class="card"></div>';

    expect(shadowElements4xInPage(picked(["x-late"]))["1"]?.brokenHost).toEqual(
      { index: 0, cause: "notUpgraded" },
    );
    expect(
      shadowElements4xInPage(picked(["div.card"]))["1"]?.brokenHost,
    ).toEqual({ index: 0, cause: "noRoot" });
  });

  it("searches the document when the chain opens no root, as the player falls back", () => {
    document.body.innerHTML =
      '<x-other></x-other><button class="go">Outside</button>';
    const outside = document.querySelector("button")!;
    sized(outside);
    hitsOn(outside);

    expect(shadowElements4xInPage(picked(["x-form"]))["1"]).toMatchObject({
      brokenHost: { index: 0, cause: "missing" },
      state: "present",
    });
  });
});

describe("shadowElements4xInPage: a CSS step, which the player looks up in the document", () => {
  it("counts matches inside open shadow roots only when the document has none", () => {
    document.body.innerHTML = "<x-form></x-form>";
    shadowOf(document.querySelector("x-form")!, '<input id="name">', "open");

    expect(
      shadowElements4xInPage([{ id: "7", selector: "#name", shadowRoots: [] }])[
        "7"
      ],
    ).toEqual({
      brokenHost: null,
      state: "absent",
      openMatches: 1,
      closedMatches: 0,
    });
  });

  it("walks the page for shadow roots only once a step's lookup finds nothing", () => {
    document.body.innerHTML = '<button class="go">Go</button><x-a></x-a>';
    shadowOf(document.querySelector("x-a")!, '<i class="far"></i>', "closed");
    sized(document.querySelector("button")!);
    hitsOn(document.querySelector("button")!);
    const open = vi.fn(
      (el: Element) => el.shadowRoot ?? closedRoots.get(el) ?? null,
    );
    vi.stubGlobal("chrome", { dom: { openOrClosedShadowRoot: open } });

    shadowElements4xInPage([
      { id: "1", selector: "button.go", shadowRoots: [] },
    ]);
    expect(open).not.toHaveBeenCalled();

    const read = shadowElements4xInPage([
      { id: "1", selector: "i.far", shadowRoots: [] },
      { id: "2", selector: "i.far", shadowRoots: [] },
    ]);
    expect(read["2"]).toMatchObject({ state: "absent", closedMatches: 1 });
    expect(open.mock.calls.length).toBeLessThanOrEqual(
      document.querySelectorAll("*").length + 1,
    );
  });

  it("reads a selector the browser rejects as unknown, not absent", () => {
    expect(
      shadowElements4xInPage([{ id: "7", selector: "#[", shadowRoots: [] }])[
        "7"
      ]?.state,
    ).toBe("unknown");
  });
});
