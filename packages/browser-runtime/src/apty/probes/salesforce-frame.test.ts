// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { salesforceFrameInPage } from "./salesforce-frame";

const USER = {
  createdDate: "2020-01-01",
  lastLoginDate: "2026-01-01",
  department: "Ops",
  division: "North",
  id: "u-1",
  profile: "Standard",
};

const frameWith = (html?: string) => {
  const frame = document.createElement("iframe");
  frame.id = "aptyFrame";
  document.body.appendChild(frame);
  const doc = frame.contentDocument as Document;
  if (html !== undefined) {
    doc.body.innerHTML = `<span data-aura-class="forceOutputText uiOutputText">${html}</span>`;
  }
  return frame;
};

afterEach(() => {
  document.body.innerHTML = "";
});

describe("salesforceFrameInPage (SCR-22/5x)", () => {
  it("no aptyFrame, or one whose document cannot be read", () => {
    expect(salesforceFrameInPage()).toBe("none");
    const frame = frameWith();
    Object.defineProperty(frame, "contentDocument", { value: null });
    Object.defineProperty(frame, "contentWindow", {
      get() {
        throw new Error("cross-origin");
      },
    });
    expect(salesforceFrameInPage()).toBe("unreadable");
  });

  it("the user data element: missing while loading or once loaded, not the six text fields, or complete", () => {
    const frame = frameWith();
    const doc = frame.contentDocument as Document;
    Object.defineProperty(doc, "readyState", {
      value: "loading",
      configurable: true,
    });
    expect(salesforceFrameInPage()).toBe("loading");
    Object.defineProperty(doc, "readyState", { value: "complete" });
    expect(salesforceFrameInPage()).toBe("noData");
    document.body.innerHTML = "";

    frameWith("{not json");
    expect(salesforceFrameInPage()).toBe("notUserData");
    document.body.innerHTML = "";

    frameWith(JSON.stringify({ ...USER, division: null }));
    expect(salesforceFrameInPage()).toBe("notUserData");
    document.body.innerHTML = "";

    frameWith(JSON.stringify({ ...USER, extra: 1 }));
    expect(salesforceFrameInPage()).toBe("ok");
  });
});
