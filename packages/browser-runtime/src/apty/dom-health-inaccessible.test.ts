// @vitest-environment jsdom
import {
  __resetDomHealthRegistryForTests,
  collectDomHealthSnapshot,
} from "@apty/dom-snapshot";
import { afterEach, describe, expect, it } from "vitest";
import { buildDomHealthAuditResult } from "./dom-health-scoring";

const OPEN_CONTROLS = 35;
const CLOSED_CONTROLS = 15;

function renderPage(): void {
  document.body.innerHTML = `<main>${Array.from(
    { length: OPEN_CONTROLS },
    (_, i) => `<button name="open-${i}">Open ${i}</button>`,
  ).join("")}<div id="host"></div></main>`;
  const host = document.getElementById("host")!;
  const closed = host.attachShadow({ mode: "closed" });
  closed.innerHTML = Array.from(
    { length: CLOSED_CONTROLS },
    (_, i) => `<button name="closed-${i}">Closed ${i}</button>`,
  ).join("");
  (globalThis as { chrome?: unknown }).chrome = {
    dom: {
      openOrClosedShadowRoot: (el: Element) =>
        el.shadowRoot ?? (el === host ? closed : null),
    },
  };
}

afterEach(() => {
  delete (globalThis as { chrome?: unknown }).chrome;
  __resetDomHealthRegistryForTests();
});

describe("inaccessible elements (B6)", () => {
  it("counts controls behind a closed shadow root and keeps confidence below HIGH", async () => {
    const snapshots = [];
    for (let round = 0; round < 3; round++) {
      renderPage();
      snapshots.push(
        await collectDomHealthSnapshot(document, { freshAudit: round === 0 }),
      );
    }
    const current = snapshots[2]!;

    expect(current.selectorAnalysis.inaccessible).toBe(CLOSED_CONTROLS);
    expect(current.elementUniverse.inaccessibleElements).toBe(CLOSED_CONTROLS);

    const result = buildDomHealthAuditResult(snapshots, "https://app.test/");

    expect(result.confidence).not.toBe("HIGH");
  });
});
