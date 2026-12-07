import { describe, expect, it } from "vitest";
import { constantScriptResult } from "./constant.js";

describe("constantScriptResult (A-3)", () => {
  it.each([
    ["return true", true],
    ["return true;", true],
    ["  return false ", false],
    ["return 1", true],
    ["return 0", false],
    ["return 'yes'", true],
    ['return ""', false],
    ["return null", false],
    ["return !0", true],
    ["return !1", false],
    ["// all users\nreturn true", true],
  ])("decides %j as the player's !!result: %s", (source, expected) => {
    expect(constantScriptResult(source, "async-5x")).toBe(expected);
    expect(constantScriptResult(source, "sval-4x")).toBe(expected);
    expect(constantScriptResult(source, "native-function")).toBe(expected);
  });

  it.each([
    "return window.role === 'admin'",
    "var a = 1; return true",
    "console.log(1); return true",
    "return",
    "",
    "return /x/",
    "return true; return false",
    "if (x) return true",
    "return !x",
    "return (",
  ])("leaves %j undecided", (source) => {
    expect(constantScriptResult(source, "async-5x")).toBeUndefined();
  });

  it("ignores the 4.x step wrapper's own 'use strict'", () => {
    expect(constantScriptResult("return true", "step-4x")).toBe(true);
  });
});
