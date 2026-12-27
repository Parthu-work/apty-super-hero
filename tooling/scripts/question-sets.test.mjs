/**
 * The questions already read and worked on (`tooling/golden/sets/seen.json`),
 * so what they reach cannot get worse. They say nothing about new wordings:
 * those are measured on sets nobody has read.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, describe, it } from "node:test";
import { scoreSet } from "./question-sets.mjs";

const SEEN = new URL("../golden/sets/seen.json", import.meta.url);

describe("the questions already seen, with no AI key", () => {
  let rows;
  before(async () => {
    rows = await scoreSet(JSON.parse(readFileSync(SEEN, "utf8")));
  });
  const none = (test) =>
    assert.deepEqual(
      rows.filter(test).map((r) => `${r.id} ${r.text}`),
      [],
    );

  it("never state a false cause", () => {
    none((r) => r.causes.some((id) => !id.startsWith("OVR-")));
  });

  it("never call a published item unpublished, nor name an item nobody has", () => {
    none((r) => r.unpublished);
  });

  it("never hand off to the wrong topic", () => {
    none(
      (r) =>
        r.expect.start === "handoff" && r.got.start === "handoff" && !r.right,
    );
  });

  it("start the right check for every item named, and for 98% of the page problems", () => {
    none((r) => r.expect.item && !r.right);
    const page = rows.filter((r) => r.expect.start !== "handoff");
    const right = page.filter((r) => r.right).length;
    assert.ok(right / page.length >= 0.98, `${right} of ${page.length}`);
  });
});
