// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { scriptLookupsInPage } from "./script-lookups";

const laidOut = (el: Element) => {
  el.getBoundingClientRect = () =>
    ({ width: 80, height: 20, top: 0, left: 0 }) as DOMRect;
};

describe("scriptLookupsInPage (SCR-08)", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("counts each kind of lookup and says whether a match is visible", () => {
    document.body.innerHTML = `
      <button class="save" id="go" name="go">Save</button>
      <button class="save" style="visibility: hidden">Save</button>
      <div id="panel" style="display: none"></div>`;
    for (const el of document.querySelectorAll("button, #panel")) laidOut(el);
    expect(
      scriptLookupsInPage([
        { how: "css", value: ".save" },
        { how: "id", value: "go" },
        { how: "class", value: "save" },
        { how: "tag", value: "button" },
        { how: "name", value: "go" },
        { how: "xpath", value: "//button" },
        { how: "id", value: "panel" },
        { how: "css", value: ".save[style]" },
        { how: "id", value: "gone" },
      ]),
    ).toEqual([
      { state: "found", count: 2, visible: true },
      { state: "found", count: 1, visible: true },
      { state: "found", count: 2, visible: true },
      { state: "found", count: 2, visible: true },
      { state: "found", count: 1, visible: true },
      { state: "found", count: 2, visible: true },
      { state: "found", count: 1, visible: false },
      { state: "found", count: 1, visible: false },
      { state: "found", count: 0, visible: false },
    ]);
  });

  it("an element with no size is not visible, and a selector the browser rejects is invalid", () => {
    document.body.innerHTML = `<span class="tag"></span>`;
    expect(
      scriptLookupsInPage([
        { how: "css", value: ".tag" },
        { how: "css", value: "tr[" },
        { how: "xpath", value: "//[" },
      ]),
    ).toEqual([
      { state: "found", count: 1, visible: false },
      { state: "invalid" },
      { state: "invalid" },
    ]);
  });
});
