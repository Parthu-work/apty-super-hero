import { describe, expect, it } from "vitest";
import {
  classifyLogEntry,
  type LogCategory,
  summarizeLogCategories,
} from "./log-classification";

describe("classifyLogEntry", () => {
  it.each<
    [string, { text: string; level?: string; hint?: string }, LogCategory]
  >([
    [
      "a CSP violation message",
      {
        text: "Refused to load the script because it violates the following Content Security Policy directive: \"script-src 'self'\".",
      },
      "csp-violation",
    ],
    [
      "a CDP log entry with source=security even without CSP wording",
      { text: "Mixed content blocked", hint: "security" },
      "csp-violation",
    ],
    [
      "a CORS failure",
      {
        text: "Access to fetch at 'https://api.example.com' from origin 'https://app.example.com' has been blocked by CORS policy: No 'Access-Control-Allow-Origin' header is present",
      },
      "cors-error",
    ],
    [
      "an unhandled promise rejection",
      { text: "Uncaught (in promise) Error: widget init failed" },
      "unhandled-rejection",
    ],
    [
      "a window-error console-bridge entry",
      { text: "Something broke", hint: "window-error" },
      "js-exception",
    ],
    [
      "a TypeError message with no hint",
      {
        text: "TypeError: Cannot read properties of undefined (reading 'init')",
      },
      "js-exception",
    ],
    [
      "a 404 resource failure",
      {
        text: "Failed to load resource: the server responded with a status of 404 (Not Found)",
      },
      "network-resource-error",
    ],
    [
      "a deprecation warning",
      {
        text: "'XMLHttpRequest.open' with insecure scheme is deprecated",
        level: "warn",
      },
      "deprecation-warning",
    ],
    [
      "an Apty-specific message with no other signal",
      {
        text: "Apty widget failed to initialize: missing config",
        level: "error",
      },
      "apty-error",
    ],
    [
      "an Apty-mentioning error wrapped around a real network failure (axios 403 against apty.ai)",
      {
        text: "Request failed with status code 403 (https://client.app.apty.ai/tag.json)",
        level: "error",
      },
      "apty-error",
    ],
    [
      "a routine info-level line that merely mentions Apty — not an error",
      { text: "[apty-debug-bridge] enabled", level: "info" },
      "info",
    ],
    [
      "another routine info-level Apty line",
      { text: "Fetching tenant file for apty widget", level: "info" },
      "info",
    ],
    [
      "a generic error-level entry with no specific signal",
      { text: "Something went wrong", level: "error" },
      "console-error",
    ],
    [
      "a generic warn-level entry with no specific signal",
      { text: "Slow network detected", level: "warn" },
      "console-warning",
    ],
    [
      "a routine info-level entry",
      { text: "Loaded successfully", level: "info" },
      "info",
    ],
  ])("classifies %s as %s", (_label, entry, expected) => {
    expect(classifyLogEntry(entry)).toBe(expected);
  });

  it("prefers CSP/CORS/exception classification over a coincidental Apty mention", () => {
    expect(
      classifyLogEntry({
        text: "TypeError: Cannot read properties of undefined (reading 'render') at Apty.Widget.render",
      }),
    ).toBe("js-exception");
  });

  it("treats an unrecognized hint as a no-op, not a crash", () => {
    expect(
      classifyLogEntry({
        text: "hello",
        level: "log",
        hint: "some-future-cdp-source",
      }),
    ).toBe("info");
  });
});

describe("summarizeLogCategories", () => {
  it("tallies only the categories that occurred", () => {
    expect(
      summarizeLogCategories([
        "js-exception",
        "js-exception",
        "csp-violation",
        "info",
      ]),
    ).toEqual({ "js-exception": 2, "csp-violation": 1, info: 1 });
  });

  it("returns an empty object for no entries", () => {
    expect(summarizeLogCategories([])).toEqual({});
  });
});

describe("the 5.x player's own errors, which name no Apty", () => {
  it.each([
    "[Qs] Workflow step activation failed: Error: Error activating attached step 01a1 in workflow 01a2",
    "[ya] Flow Step Broken: Error: Step 019f in workflow 019e is broken",
  ])("%s", (text) => {
    expect(classifyLogEntry({ text, level: "error" })).toBe("apty-error");
  });

  it("leaves a page's own step wording alone at info level", () => {
    expect(
      classifyLogEntry({
        text: "Step 3 in workflow wizard is broken",
        level: "info",
      }),
    ).toBe("info");
  });
});
