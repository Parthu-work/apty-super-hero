import { describe, expect, it } from "vitest";
import type { AuditFrame } from "../frame-tree";
import { crossOriginFrameUrls } from "./frame-urls";

const frame = (frameId: number, url: string): AuditFrame => ({
  frameId,
  parentFrameId: frameId === 0 ? -1 : 0,
  url,
  origin: (() => {
    try {
      const origin = new URL(url).origin;
      return origin === "null" ? null : origin;
    } catch {
      return null;
    }
  })(),
  depth: frameId === 0 ? 0 : 1,
  frameType: frameId === 0 ? "top" : "child",
  errorOccurred: false,
  isAboutBlank: url === "about:blank",
});

describe("crossOriginFrameUrls", () => {
  it("keeps cross-origin web frames as origin and path, and leaves out same-origin, non-web and Apty frames", () => {
    expect(
      crossOriginFrameUrls([
        frame(0, "https://crm.example.com/leads"),
        frame(1, "https://crm.example.com/inner"),
        frame(2, "https://pay.example.com/checkout?token=secret#x"),
        frame(3, "about:blank"),
        frame(4, "chrome-extension://abc/frame.html"),
        frame(5, "https://cdn.apty.io/isolated.html"),
        frame(6, "https://pay.example.com/checkout?other=1"),
      ]),
    ).toEqual(["https://pay.example.com/checkout"]);
  });
});
