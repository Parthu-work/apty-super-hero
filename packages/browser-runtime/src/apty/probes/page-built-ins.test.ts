// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { readBuiltInsInPage } from "./page-built-ins";

const win = window as unknown as Record<string, unknown>;
const nativeBind = Function.prototype.bind;
const NativeSet = window.Set;

afterEach(() => {
  // biome-ignore lint/suspicious/noExplicitAny: restoring a built-in replaced for the test
  (Function.prototype as any).bind = nativeBind;
  win.Set = NativeSet;
  delete win.Prototype;
  delete (Array.prototype as unknown as Record<string, unknown>).toJSON;
});

describe("readBuiltInsInPage", () => {
  it("finds nothing on a page that keeps the browser's built-ins", () => {
    expect(readBuiltInsInPage()).toEqual({ replaced: [] });
  });

  it("finds Prototype.js 1.6's bind and Array toJSON, with its version", () => {
    // biome-ignore lint/complexity/useArrowFunction: a page's ES5 function, as Prototype.js writes it
    (Function.prototype as unknown as Record<string, unknown>).bind =
      function () {
        return this;
      };
    (Array.prototype as unknown as Record<string, unknown>).toJSON = () => "[]";
    win.Prototype = { Version: "1.6.0.3" };
    expect(readBuiltInsInPage()).toEqual({
      replaced: ["Function.prototype.bind", "Array.prototype.toJSON"],
      prototypeJs: "1.6.0.3",
    });
  });

  it("finds a Set the page wrote itself", () => {
    function PageSet() {}
    PageSet.prototype.add = function add() {};
    PageSet.prototype.has = function has() {};
    win.Set = PageSet;
    expect(readBuiltInsInPage().replaced).toEqual(["Set"]);
  });

  it("runs no page getter", () => {
    const pageCode = vi.fn(() => "1.7");
    win.Prototype = {};
    Object.defineProperty(win.Prototype, "Version", { get: pageCode });
    expect(readBuiltInsInPage()).toEqual({ replaced: [] });
    expect(pageCode).not.toHaveBeenCalled();
  });
});
